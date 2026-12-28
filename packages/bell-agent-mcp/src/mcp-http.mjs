#!/usr/bin/env node
// Bell Agent Wallet — Zero-Dependency MCP Streamable HTTP Transport (Protocol 2025-03-26)
// Endpoints: POST /mcp (JSON-RPC 2.0), GET /mcp (SSE stream), DELETE /mcp (close session), GET /health.

import http from "node:http";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { createMcpHandler } from "./mcp-server.mjs";

const PROTOCOL_VERSION = "2025-03-26";
const DEFAULT_ALLOWED_ORIGINS = [
  "https://bell.astroteam.site",
  "http://localhost",
  "http://127.0.0.1",
];

function isAllowedOrigin(origin, allowList) {
  if (!origin) return true; // Non-browser MCP clients omit Origin header
  try {
    const parsed = new URL(origin);
    return allowList.some((allowed) => {
      if (allowed === "*") return true;
      const a = new URL(allowed);
      if (a.hostname === "localhost" || a.hostname === "127.0.0.1") {
        return parsed.hostname === a.hostname;
      }
      return parsed.origin === a.origin;
    });
  } catch {
    return false;
  }
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8").trim();
        resolve(text ? JSON.parse(text) : null);
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

export function createMcpHttpServer({
  env = process.env,
  clientFactory,
  serverPath,
  allowedOrigins = DEFAULT_ALLOWED_ORIGINS,
} = {}) {
  const { handleMessage } = createMcpHandler({ env, clientFactory, serverPath });
  const sessions = new Map();

  function setCors(res, origin) {
    if (origin && isAllowedOrigin(origin, allowedOrigins)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "Origin");
    }
    res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type, accept, mcp-session-id, mcp-protocol-version");
    res.setHeader("access-control-expose-headers", "mcp-session-id, mcp-protocol-version");
  }

  const server = http.createServer(async (req, res) => {
    const origin = String(req.headers.origin || "");
    const urlObj = new URL(req.url || "/", "http://127.0.0.1");
    setCors(res, origin);

    if (req.method === "OPTIONS") {
      if (!isAllowedOrigin(origin, allowedOrigins)) {
        res.statusCode = 403;
        return res.end("Forbidden origin");
      }
      res.statusCode = 204;
      return res.end();
    }

    if (!isAllowedOrigin(origin, allowedOrigins)) {
      res.statusCode = 403;
      res.setHeader("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ error: "Origin rejected by MCP Streamable HTTP guard" }));
    }

    if (urlObj.pathname === "/health" && req.method === "GET") {
      res.statusCode = 200;
      res.setHeader("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({
        ok: true,
        transport: "streamable-http",
        protocolVersion: PROTOCOL_VERSION,
        activeSessions: sessions.size,
      }));
    }

    if (urlObj.pathname !== "/mcp") {
      res.statusCode = 404;
      res.setHeader("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ error: "Not found. Use POST/GET/DELETE /mcp or GET /health." }));
    }

    res.setHeader("mcp-protocol-version", PROTOCOL_VERSION);

    if (req.method === "DELETE") {
      const sid = String(req.headers["mcp-session-id"] || "");
      const s = sessions.get(sid);
      if (!s) {
        res.statusCode = 404;
        return res.end(JSON.stringify({ error: "Session not found" }));
      }
      for (const stream of s.streams) {
        try { stream.end(); } catch { /* ignore */ }
      }
      sessions.delete(sid);
      res.statusCode = 204;
      return res.end();
    }

    if (req.method === "GET") {
      const sid = String(req.headers["mcp-session-id"] || "");
      const s = sid ? sessions.get(sid) : null;
      if (!s) {
        res.statusCode = 400;
        res.setHeader("content-type", "application/json; charset=utf-8");
        return res.end(JSON.stringify({ error: "Valid Mcp-Session-Id header required for SSE stream" }));
      }
      res.statusCode = 200;
      res.setHeader("content-type", "text/event-stream; charset=utf-8");
      res.setHeader("cache-control", "no-cache");
      res.setHeader("connection", "keep-alive");
      res.write(`event: ready\ndata: ${JSON.stringify({ sessionId: sid, protocolVersion: PROTOCOL_VERSION })}\n\n`);
      s.streams.add(res);
      req.on("close", () => s.streams.delete(res));
      return;
    }

    if (req.method === "POST") {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        res.statusCode = 400;
        res.setHeader("content-type", "application/json; charset=utf-8");
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } }));
      }
      if (!body || typeof body !== "object") {
        res.statusCode = 400;
        res.setHeader("content-type", "application/json; charset=utf-8");
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } }));
      }

      let sid = String(req.headers["mcp-session-id"] || "");
      if (body.method === "initialize") {
        sid = crypto.randomUUID();
        sessions.set(sid, { createdAt: Date.now(), streams: new Set() });
        res.setHeader("mcp-session-id", sid);
      } else if (sid && !sessions.has(sid)) {
        res.statusCode = 404;
        res.setHeader("content-type", "application/json; charset=utf-8");
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32001, message: "Unknown Mcp-Session-Id" } }));
      }

      const reply = await handleMessage(body);
      if (reply === null || reply === undefined) {
        res.statusCode = 202;
        return res.end();
      }
      const wantsSse = String(req.headers.accept || "").includes("text/event-stream");
      if (wantsSse && !String(req.headers.accept || "").includes("application/json")) {
        res.statusCode = 200;
        res.setHeader("content-type", "text/event-stream; charset=utf-8");
        res.setHeader("cache-control", "no-cache");
        return res.end(`event: message\ndata: ${JSON.stringify(reply)}\n\n`);
      }
      res.statusCode = 200;
      res.setHeader("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify(reply));
    }

    res.statusCode = 405;
    res.setHeader("allow", "GET, POST, DELETE, OPTIONS");
    res.end("Method Not Allowed");
  });

  server.sessions = sessions;
  return server;
}

export async function startMcpHttpServer({
  host = "127.0.0.1",
  port = 8788,
  env = process.env,
  clientFactory,
  allowedOrigins,
} = {}) {
  const server = createMcpHttpServer({ env, clientFactory, allowedOrigins });
  await new Promise((resolve) => server.listen(port, host, resolve));
  const addr = server.address();
  return { server, host, port: typeof addr === "object" && addr ? addr.port : port };
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.MCP_PORT || process.env.PORT || 8788);
  const host = String(process.env.MCP_HOST || "127.0.0.1");
  startMcpHttpServer({ host, port }).then(({ port: p }) => {
    process.stdout.write(`[bell-agent-mcp] Streamable HTTP (${PROTOCOL_VERSION}) listening on http://${host}:${p}/mcp\n`);
  });
}
