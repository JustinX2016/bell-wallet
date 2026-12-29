#!/usr/bin/env node
// Bell 402 Gateway Server (Paywall-as-a-Service + x402 V2 Facilitator + Marketplace + Hosted Paid MCP)

import http from "node:http";
import { pathToFileURL } from "node:url";
import { issueOwnerChallenge } from "./auth.mjs";
import { createDemoApis } from "./demo-apis.mjs";
import { createFacilitator } from "./facilitator.mjs";
import { createMarketplaceService } from "./marketplace.mjs";
import { createPaywallService } from "./paywall.mjs";
import { createStore } from "./store.mjs";

const ALLOWED_ORIGINS = new Set([
  "https://bell.astroteam.site",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:8790",
  "http://127.0.0.1:8790",
]);

function setCors(res, origin) {
  if (origin && (ALLOWED_ORIGINS.has(origin) || /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin))) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
    res.setHeader("access-control-allow-credentials", "true");
  }
  res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader(
    "access-control-allow-headers",
    "content-type, accept, authorization, payment-signature, x-payment-tx, x-payment, x-payment-invoice, mcp-session-id, mcp-protocol-version",
  );
  res.setHeader(
    "access-control-expose-headers",
    "payment-required, payment-response, x-payment-receipt, www-authenticate, mcp-session-id",
  );
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        req.resume();
        reject(Object.assign(new Error("Request payload too large"), { statusCode: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

export async function createGatewayServer(options = {}) {
  const store = options.store || (await createStore({ dataDir: options.dataDir }));
  const publicBaseUrl = options.publicBaseUrl || process.env.PUBLIC_BASE_URL || "https://bell.astroteam.site/402";
  const allowPrivateHosts = Boolean(options.allowPrivateHosts || process.env.BELL_402_ALLOW_PRIVATE_HOSTS === "1");
  const demoApis = createDemoApis({
    store,
    publicBaseUrl,
    verifyPayment: options.verifyPayment,
    fetchImpl: options.fetchImpl,
    allowPrivateHosts,
  });
  demoApis.verifyPaymentHook = options.verifyPayment;

  const facilitator = createFacilitator({ store, rpcServers: options.rpcServers });
  const paywall = createPaywallService({
    store,
    publicBaseUrl,
    verifyPayment: options.verifyPayment,
    fetchImpl: options.fetchImpl,
    allowPrivateHosts,
  });
  const marketplace = createMarketplaceService({
    store,
    demoApis,
    allowPrivateHosts,
    fetchImpl: options.fetchImpl,
    bondReader: options.bondReader,
  });

  const server = http.createServer(async (req, res) => {
    const origin = String(req.headers.origin || "");
    setCors(res, origin);
    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    const u = new URL(req.url || "/", "http://127.0.0.1");
    // Strip optional /402 prefix when proxied from Nginx
    let routePath = u.pathname;
    if (routePath === "/402") routePath = "/";
    else if (routePath.startsWith("/402/")) routePath = routePath.slice(4);

    try {
      // Health & metadata
      if (routePath === "/health" && req.method === "GET") {
        return sendJson(res, 200, {
          ok: true,
          service: "bell-402-gateway",
          version: "1.0.0",
          x402Version: 2,
          storage: store.backend,
          stats: store.stats(),
        });
      }

      if (routePath === "/supported" && req.method === "GET") {
        return sendJson(res, 200, facilitator.getSupported());
      }

      if (routePath === "/auth/challenge" && req.method === "GET") {
        try {
          const ch = issueOwnerChallenge(store, u.searchParams.get("address"));
          return sendJson(res, 200, { ok: true, ...ch });
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      // Facilitator
      if (routePath === "/verify" && req.method === "POST") {
        const body = await readJsonBody(req);
        const out = await facilitator.verify(body);
        return sendJson(res, out.status, out.body);
      }
      if (routePath === "/settle" && req.method === "POST") {
        const body = await readJsonBody(req);
        const out = await facilitator.settle(body);
        return sendJson(res, out.status, out.body);
      }

      // Demo APIs
      if (routePath === "/demo/catalog" && req.method === "GET") {
        return sendJson(res, 200, { ok: true, demos: demoApis.catalog });
      }
      if (routePath === "/demo/soroban-audit" && req.method === "GET") {
        const ok = await demoApis.middlewares.get("soroban-audit")(req, res);
        if (!ok) return;
        store.incrementToolCalls("soroban-audit");
        const data = await demoApis.runSorobanAudit(u.searchParams.get("target"));
        return sendJson(res, 200, data);
      }
      if (routePath === "/demo/web-reader" && req.method === "POST") {
        const body = await readJsonBody(req);
        const ok = await demoApis.middlewares.get("web-reader")(req, res);
        if (!ok) return;
        store.incrementToolCalls("web-reader");
        const data = await demoApis.runWebReader(body);
        return sendJson(res, 200, data);
      }
      if (routePath === "/demo/market-quote" && req.method === "GET") {
        const ok = await demoApis.middlewares.get("market-quote")(req, res);
        if (!ok) return;
        store.incrementToolCalls("market-quote");
        const data = await demoApis.runMarketQuote(u.searchParams.get("base"), u.searchParams.get("quote"));
        return sendJson(res, 200, data);
      }

      // Paywall-as-a-Service
      if (routePath === "/paywalls" && req.method === "GET") {
        const out = paywall.list();
        return sendJson(res, out.status, out.body);
      }
      if (routePath === "/paywalls" && req.method === "POST") {
        const body = await readJsonBody(req);
        const out = await paywall.create(body, req.headers);
        return sendJson(res, out.status, out.body);
      }
      const pwDelMatch = routePath.match(/^\/paywalls\/([a-z0-9-]+)$/);
      if (pwDelMatch && req.method === "DELETE") {
        const body = await readJsonBody(req).catch(() => ({}));
        const out = paywall.remove(pwDelMatch[1], body, req.headers);
        return sendJson(res, out.status, out.body);
      }
      const pwAccessMatch = routePath.match(/^\/p\/([a-z0-9-]+)$/);
      if (pwAccessMatch && (req.method === "GET" || req.method === "POST")) {
        await paywall.access(pwAccessMatch[1], req, res);
        return;
      }

      // Marketplace API
      if (routePath === "/market/tools" && req.method === "GET") {
        const q = Object.fromEntries(u.searchParams.entries());
        const out = await marketplace.listTools(q);
        return sendJson(res, out.status, out.body);
      }
      if (routePath === "/market/register" && req.method === "POST") {
        const body = await readJsonBody(req);
        const out = await marketplace.registerTool(body, req.headers);
        return sendJson(res, out.status, out.body);
      }
      const probeMatch = routePath.match(/^\/market\/tools\/([a-z0-9-]+)\/probe$/);
      if (probeMatch && req.method === "POST") {
        const out = await marketplace.probeToolById(probeMatch[1]);
        return sendJson(res, out.status, out.body);
      }
      const toolMatch = routePath.match(/^\/market\/tools\/([a-z0-9-]+)$/);
      if (toolMatch && req.method === "GET") {
        const out = await marketplace.getTool(toolMatch[1]);
        return sendJson(res, out.status, out.body);
      }
      if (toolMatch && req.method === "DELETE") {
        const body = await readJsonBody(req).catch(() => ({}));
        const out = marketplace.removeTool(toolMatch[1], body, req.headers);
        return sendJson(res, out.status, out.body);
      }

      // Hosted Paid MCP Endpoint (Streamable HTTP 2025-03-26)
      if (routePath === "/mcp" && req.method === "POST") {
        const body = await readJsonBody(req);
        const out = await marketplace.hostedMcp.handleRpc(body, req.headers);
        if (out === null) {
          res.statusCode = 202;
          res.end();
          return;
        }
        for (const [k, v] of Object.entries(out.headers || {})) {
          res.setHeader(k, v);
        }
        return sendJson(res, out.httpStatus || 200, out.body);
      }

      return sendJson(res, 404, {
        ok: false,
        error: "Not found",
        endpoints: [
          "GET /402/health",
          "GET /402/supported",
          "POST /402/verify",
          "POST /402/settle",
          "GET /402/demo/catalog",
          "GET /402/paywalls",
          "POST /402/paywalls",
          "GET /402/p/:slug",
          "GET /402/market/tools",
          "POST /402/market/register",
          "POST /402/mcp",
        ],
      });
    } catch (err) {
      const code = Number(err?.statusCode || 500);
      return sendJson(res, code, { ok: false, error: err?.message || "Internal server error" });
    }
  });

  server.store = store;
  return server;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.PORT || 8790);
  const host = String(process.env.HOST || "127.0.0.1");
  createGatewayServer().then((server) => {
    server.listen(port, host, () => {
      process.stdout.write(`[bell-402-gateway] listening on http://${host}:${port} (storage=${server.store.backend})\n`);
    });
    const shutdown = () => {
      server.close(() => {
        try { server.store.close(); } catch {}
        process.exit(0);
      });
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
  });
}
