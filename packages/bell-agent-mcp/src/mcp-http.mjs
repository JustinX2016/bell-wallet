#!/usr/bin/env node
// Bell Agent Wallet — Zero-Dependency MCP Streamable HTTP Transport (Protocol 2025-03-26)
// Endpoints: POST /mcp (JSON-RPC 2.0), GET /mcp (SSE stream), DELETE /mcp (close session), GET /health.

import http from "node:http";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { createMcpHandler } from "./mcp-server.mjs";
import { withBellX402Mcp } from "./x402-mcp.mjs";

const PROTOCOL_VERSION = "2025-03-26";
const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 128;
const DEFAULT_ALLOWED_ORIGINS = [
  "https://bell.astroteam.site",
  "http://localhost:8788",
  "http://127.0.0.1:8788",
];
const DEFAULT_ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "bell.astroteam.site"]);

function isAllowedOrigin(origin, allowList) {
  if (!origin) return true; // Non-browser MCP clients omit Origin header
  try {
    const parsed = new URL(origin);
    return allowList.some((allowed) => {
      if (allowed === "*") return true;
      const a = new URL(allowed);
      return parsed.origin === a.origin;
    });
  } catch {
    return false;
  }
}

function isAllowedHost(hostHeader, allowedHosts) {
  if (!hostHeader) return false;
  const raw = String(hostHeader).trim().toLowerCase();
  // Extract hostname without port (handling IPv6 bracket notation)
  const hostname = raw.startsWith("[")
    ? raw.slice(0, raw.indexOf("]") + 1)
    : raw.split(":")[0];
  return allowedHosts.has(hostname) || allowedHosts.has(raw);
}

function checkBearerToken(req, expectedToken) {
  if (!expectedToken) return true;
  const auth = String(req.headers.authorization || "");
  if (!auth.startsWith("Bearer ")) return false;
  const got = Buffer.from(auth.slice(7).trim(), "utf8");
  const exp = Buffer.from(expectedToken, "utf8");
  if (got.length !== exp.length || got.length === 0) return false;
  return crypto.timingSafeEqual(got, exp);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let settled = false;
    const chunks = [];
    const fail = (err) => {
      if (settled) return;
      settled = true;
      req.resume(); // Drain gracefully so response writes aren't reset by req.destroy()
      reject(err);
    };
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error("Payload too large");
        err.statusCode = 413;
        fail(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const text = Buffer.concat(chunks).toString("utf8").trim();
        resolve(text ? JSON.parse(text) : null);
      } catch {
        const err = new Error("Invalid JSON");
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on("error", (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

export function createMcpHttpServer({
  env = process.env,
  clientFactory,
  serverPath,
  paidTools,
  allowedOrigins = DEFAULT_ALLOWED_ORIGINS,
  allowedHosts = DEFAULT_ALLOWED_HOSTS,
  authToken = env.MCP_AUTH_TOKEN || "",
  requireAuth = true,
  sessionTtlMs = SESSION_TTL_MS,
  maxSessions = MAX_SESSIONS,
} = {}) {
  const { handleMessage } = createMcpHandler({ env, clientFactory, serverPath });
  const x402Mcp = Array.isArray(paidTools) && paidTools.length > 0
    ? withBellX402Mcp({ tools: paidTools, fallbackHandler: handleMessage })
    : null;
  const effectiveToken = requireAuth
    ? (String(authToken || "").trim() || crypto.randomBytes(32).toString("hex"))
    : "";
  const sessions = new Map();

  function pruneSessions() {
    const now = Date.now();
    for (const [id, s] of sessions.entries()) {
      if (now - Number(s.lastSeenAt || s.createdAt || 0) > sessionTtlMs) {
        for (const stream of s.streams) {
          try { stream.end(); } catch { /* ignore */ }
        }
        sessions.delete(id);
      }
    }
  }

  function setCors(res, origin) {
    if (origin && isAllowedOrigin(origin, allowedOrigins)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "Origin");
    }
    res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type, accept, authorization, mcp-session-id, mcp-protocol-version, payment-signature, x-payment-tx, x-payment, x-payment-invoice");
    res.setHeader("access-control-expose-headers", "mcp-session-id, mcp-protocol-version, payment-required, payment-response, x-payment-receipt");
  }

  const server = http.createServer(async (req, res) => {
    const origin = String(req.headers.origin || "");
    const urlObj = new URL(req.url || "/", "http://127.0.0.1");
    setCors(res, origin);

    if (!isAllowedHost(req.headers.host, allowedHosts)) {
      res.statusCode = 403;
      res.setHeader("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ error: "Host rejected by DNS-rebinding guard" }));
    }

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
      pruneSessions();
      res.statusCode = 200;
      res.setHeader("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({
        ok: true,
        transport: "streamable-http",
        protocolVersion: PROTOCOL_VERSION,
        authRequired: Boolean(effectiveToken),
        activeSessions: sessions.size,
      }));
    }

    if (urlObj.pathname !== "/mcp") {
      res.statusCode = 404;
      res.setHeader("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ error: "Not found. Use POST/GET/DELETE /mcp or GET /health." }));
    }

    if (!checkBearerToken(req, effectiveToken)) {
      res.statusCode = 401;
      res.setHeader("www-authenticate", 'Bearer realm="bell-agent-mcp"');
      res.setHeader("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ error: "Unauthorized: valid Bearer token required" }));
    }

    pruneSessions();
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
      s.lastSeenAt = Date.now();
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
        res.statusCode = err?.statusCode === 413 ? 413 : 400;
        res.setHeader("content-type", "application/json; charset=utf-8");
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: res.statusCode === 413 ? -32600 : -32700, message: err.message } }));
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.statusCode = 400;
        res.setHeader("content-type", "application/json; charset=utf-8");
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } }));
      }

      let sid = String(req.headers["mcp-session-id"] || "");
      if (body.method === "initialize") {
        if (sessions.size >= maxSessions) {
          res.statusCode = 503;
          res.setHeader("content-type", "application/json; charset=utf-8");
          return res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32000, message: "Too many active MCP sessions" } }));
        }
        sid = crypto.randomUUID();
        const now = Date.now();
        sessions.set(sid, { createdAt: now, lastSeenAt: now, streams: new Set() });
        res.setHeader("mcp-session-id", sid);
      } else {
        const s = sid ? sessions.get(sid) : null;
        if (!s) {
          res.statusCode = sid ? 404 : 400;
          res.setHeader("content-type", "application/json; charset=utf-8");
          return res.end(JSON.stringify({
            jsonrpc: "2.0",
            id: body.id ?? null,
            error: { code: -32001, message: sid ? "Unknown Mcp-Session-Id" : "Missing Mcp-Session-Id header — call initialize first" },
          }));
        }
        s.lastSeenAt = Date.now();
      }

      let statusCode = 200;
      let reply;
      if (x402Mcp) {
        const resObj = await x402Mcp.handleRpc(body, req.headers);
        if (resObj === null) {
          res.statusCode = 202;
          return res.end();
        }
        statusCode = resObj.httpStatus || 200;
        for (const [hk, hv] of Object.entries(resObj.headers || {})) {
          res.setHeader(hk, hv);
        }
        reply = resObj.body;
      } else {
        reply = await handleMessage(body);
      }
      if (reply === null || reply === undefined) {
        res.statusCode = 202;
        return res.end();
      }
      const wantsSse = String(req.headers.accept || "").includes("text/event-stream");
      if (statusCode === 200 && wantsSse && !String(req.headers.accept || "").includes("application/json")) {
        res.statusCode = 200;
        res.setHeader("content-type", "text/event-stream; charset=utf-8");
        res.setHeader("cache-control", "no-cache");
        return res.end(`event: message\ndata: ${JSON.stringify(reply)}\n\n`);
      }
      res.statusCode = statusCode;
      res.setHeader("content-type", "application/json; charset=utf-8");
      return res.end(JSON.stringify(reply));
    }

    res.statusCode = 405;
    res.setHeader("allow", "GET, POST, DELETE, OPTIONS");
    res.end("Method Not Allowed");
  });

  server.sessions = sessions;
  server.authToken = effectiveToken;
  return server;
}

export async function startMcpHttpServer({
  host = "127.0.0.1",
  port = 8788,
  env = process.env,
  clientFactory,
  allowedOrigins,
  allowedHosts,
  authToken,
  requireAuth = true,
} = {}) {
  const server = createMcpHttpServer({ env, clientFactory, allowedOrigins, allowedHosts, authToken, requireAuth });
  await new Promise((resolve) => server.listen(port, host, resolve));
  const addr = server.address();
  return { server, host, port: typeof addr === "object" && addr ? addr.port : port, authToken: server.authToken };
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.MCP_PORT || process.env.PORT || 8788);
  const host = String(process.env.MCP_HOST || "127.0.0.1");
  startMcpHttpServer({ host, port }).then(({ port: p, authToken: tok }) => {
    process.stdout.write(`[bell-agent-mcp] Streamable HTTP (${PROTOCOL_VERSION}) listening on http://${host}:${p}/mcp\n`);
    if (!process.env.MCP_AUTH_TOKEN && tok) {
      process.stderr.write(`[bell-agent-mcp] Generated ephemeral Bearer token (set MCP_AUTH_TOKEN to persist): ${tok}\n`);
    }
  });
}
