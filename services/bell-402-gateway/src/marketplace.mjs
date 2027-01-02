// Bell 402 Gateway - Pay-per-Tool AI Agent Marketplace + ATP Reputation Cache + Hosted Paid MCP

import { Networks } from "@stellar/stellar-sdk";
import {
  ADDRESS_RE,
  DEFAULT_ESCROW_ID,
  DEFAULT_MAINNET_RPC,
  DEFAULT_TESTNET_RPC,
  assertSafePublicUrl,
  decimalToStroops,
  normalizeX402Network,
  readMerchantBond,
  resolveTokenSac,
  stroopsToDecimal,
} from "bell-agent-mcp/soroban-subcard";
import { paidTool, withBellX402Mcp } from "bell-agent-mcp/x402-mcp";
import { verifyOwnerSignature } from "./auth.mjs";

const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,48}$/;
const CATEGORIES = new Set(["Security", "Data", "Web/AI", "DeFi", "Utilities"]);

export function createMarketplaceService({
  store,
  demoApis,
  adminToken = process.env.BELL_402_ADMIN_TOKEN || "",
  allowTestnetDemoRegister = process.env.BELL_402_ALLOW_TESTNET_DEMO_REGISTER !== "0",
  allowPrivateHosts = false,
  fetchImpl = globalThis.fetch,
  bondReader = readMerchantBond,
} = {}) {
  // Seed the 3 live demo paid tools into the registry
  if (demoApis?.catalog) {
    for (const item of demoApis.catalog) {
      const existing = store.getMarketTool(item.id);
      if (!existing) {
        store.upsertMarketTool({
          id: item.id,
          name: item.name,
          description: item.description,
          category: item.category,
          endpoint: item.endpoint,
          method: item.method,
          payTo: item.payTo,
          owner: item.payTo,
          amountStroops: item.amountStroops,
          priceDisplay: item.priceDisplay,
          asset: item.asset,
          network: item.network,
          inputSchema: item.inputSchema,
          sampleArgs: item.sampleArgs,
          escrowSupported: item.escrowSupported,
          isDemo: true,
          lastProbeOk: true,
          lastProbeAt: new Date().toISOString(),
        });
      }
    }
  }

  // ATP Merchant Bond Reputation cache (60s TTL)
  const bondCache = new Map();
  async function getReputation(merchant, asset = "XLM", network = "testnet") {
    const key = `${network}:${asset}:${merchant}`;
    const hit = bondCache.get(key);
    if (hit && Date.now() - hit.ts < 60_000) return hit.value;
    const passphrase = network === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
    const tokenSac = resolveTokenSac(asset, passphrase);
    const rpcUrl = network === "mainnet"
      ? (process.env.BELL_MAINNET_RPC_URL || DEFAULT_MAINNET_RPC)
      : (process.env.BELL_RPC_URL || DEFAULT_TESTNET_RPC);
    try {
      const raw = await bondReader(merchant, tokenSac, {
        escrowContract: DEFAULT_ESCROW_ID,
        rpcUrl,
        network,
      });
      const staked = BigInt(raw.stakedStroops || "0");
      const bonded = staked > 0n;
      const val = {
        bonded,
        stakedStroops: raw.stakedStroops,
        stakedDisplay: `${stroopsToDecimal(raw.stakedStroops)} ${asset}`,
        settledCount: raw.settledCount,
        disputedCount: raw.disputedCount,
        slashedTotalDisplay: `${stroopsToDecimal(raw.slashedTotalStroops)} ${asset}`,
        reputationBps: raw.reputationBps,
        trustTier: bonded ? "ATP_BONDED" : raw.settledCount > 0 ? "VERIFIED" : "UNBONDED",
      };
      bondCache.set(key, { ts: Date.now(), value: val });
      return val;
    } catch {
      const fallback = {
        bonded: false,
        stakedStroops: "0",
        stakedDisplay: `0.00 ${asset}`,
        settledCount: 0,
        disputedCount: 0,
        slashedTotalDisplay: `0.00 ${asset}`,
        reputationBps: 10000,
        trustTier: "UNBONDED",
      };
      bondCache.set(key, { ts: Date.now(), value: fallback });
      return fallback;
    }
  }

  async function enrich(tool) {
    const reputation = await getReputation(tool.payTo, tool.asset, tool.network);
    return { ...tool, reputation };
  }

  async function listTools(query = {}) {
    const q = String(query.q || "").trim().toLowerCase();
    const cat = String(query.category || "").trim();
    const asset = String(query.asset || "").trim().toUpperCase();
    const net = query.network ? normalizeX402Network(query.network) : null;
    const bondedOnly = query.bonded_only === "1" || query.bonded_only === "true";
    const maxPrice = query.max_price !== undefined && query.max_price !== "" ? Number(query.max_price) : null;

    let rows = store.listMarketTools();
    if (cat && cat !== "All") rows = rows.filter((t) => t.category.toLowerCase() === cat.toLowerCase());
    if (asset) rows = rows.filter((t) => t.asset.toUpperCase() === asset);
    if (net) rows = rows.filter((t) => t.network === net);
    if (q) {
      rows = rows.filter((t) =>
        `${t.id} ${t.name} ${t.description} ${t.category}`.toLowerCase().includes(q),
      );
    }
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      rows = rows.filter((t) => Number(BigInt(t.amountStroops)) / 1e7 <= maxPrice);
    }

    const enriched = await Promise.all(rows.map(enrich));
    const filtered = bondedOnly ? enriched.filter((t) => t.reputation.bonded) : enriched;
    return { status: 200, body: { ok: true, count: filtered.length, tools: filtered } };
  }

  async function getTool(id) {
    const tool = store.getMarketTool(String(id || "").trim());
    if (!tool) return { status: 404, body: { ok: false, error: "Tool not found" } };
    return { status: 200, body: { ok: true, tool: await enrich(tool) } };
  }

  async function probeEndpoint(endpoint, method = "GET") {
    try {
      await assertSafePublicUrl(endpoint, { allowPrivateHosts, requireHttps: !allowPrivateHosts });
      const res = await fetchImpl(endpoint, {
        method,
        headers: { accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      });
      const has402Header = Boolean(res.headers.get("payment-required") || res.headers.get("www-authenticate"));
      return { ok: res.status === 402 || res.ok, status: res.status, x402Detected: res.status === 402 && has402Header };
    } catch (err) {
      return { ok: false, status: 0, x402Detected: false, error: err?.message || "Probe failed" };
    }
  }

  async function registerTool(body = {}, headers = {}) {
    const id = String(body.id || body.name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    if (!SLUG_RE.test(id)) {
      return { status: 400, body: { ok: false, error: "Valid tool id/name (3-48 chars) is required" } };
    }
    const name = String(body.name || id).trim().slice(0, 80);
    const description = String(body.description || "").trim().slice(0, 400);
    const category = CATEGORIES.has(String(body.category || "")) ? String(body.category) : "Utilities";
    const endpoint = String(body.endpoint || "").trim();
    const method = String(body.method || "GET").toUpperCase() === "POST" ? "POST" : "GET";
    const payTo = String(body.payTo || "").trim();
    const asset = String(body.asset || "XLM").toUpperCase();
    const network = normalizeX402Network(body.network || "testnet") || "testnet";

    if (!ADDRESS_RE.test(payTo)) {
      return { status: 400, body: { ok: false, error: "payTo must be a valid Stellar G... or C... address" } };
    }
    if (asset !== "XLM" && asset !== "USDC") {
      return { status: 400, body: { ok: false, error: "asset must be XLM or USDC" } };
    }
    let amountStroops;
    try {
      amountStroops = decimalToStroops(String(body.price ?? "0.05"));
      if (amountStroops <= 0n) throw new Error("must be > 0");
    } catch {
      return { status: 400, body: { ok: false, error: "Invalid price (expected positive decimal)" } };
    }
    try {
      await assertSafePublicUrl(endpoint, { allowPrivateHosts, requireHttps: !allowPrivateHosts });
    } catch (err) {
      return { status: 400, body: { ok: false, error: err?.message || "Invalid or unsafe endpoint URL" } };
    }

    const existing = store.getMarketTool(id);
    if (existing?.isDemo) {
      return { status: 403, body: { ok: false, error: "Built-in demo tools cannot be overwritten" } };
    }

    const authHeader = String(headers.authorization || "");
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    let owner = String(body.owner || (payTo.startsWith("G") ? payTo : "")).trim();
    if (existing) {
      const claimedOwner = body.owner ? String(body.owner).trim() : "";
      const auth = verifyOwnerSignature(store, {
        address: existing.owner,
        nonce: body.nonce,
        signatureBase64: body.signatureBase64,
        adminToken: bearer,
        expectedAdminToken: adminToken,
      });
      if (!auth.ok) {
        const status = claimedOwner && claimedOwner !== existing.owner && (body.signatureBase64 || bearer) ? 403 : 401;
        return {
          status,
          body: { ok: false, error: `Existing tool "${id}" requires owner Ed25519 signature auth (${auth.error})` },
        };
      }
      if (auth.mode !== "admin" && claimedOwner && claimedOwner !== existing.owner) {
        return { status: 403, body: { ok: false, error: "Tool owner cannot be reassigned" } };
      }
      owner = existing.owner;
    } else if (body.signatureBase64 || bearer) {
      const auth = verifyOwnerSignature(store, {
        address: owner || payTo,
        nonce: body.nonce,
        signatureBase64: body.signatureBase64,
        adminToken: bearer,
        expectedAdminToken: adminToken,
      });
      if (!auth.ok) return { status: 401, body: { ok: false, error: auth.error } };
      owner = auth.address;
    } else if (!(network === "testnet" && allowTestnetDemoRegister)) {
      return { status: 401, body: { ok: false, error: "Mainnet tool registration requires Ed25519 signature auth" } };
    }

    let probe = { ok: true, status: 402, x402Detected: true };
    if (!body.skipProbe) {
      probe = await probeEndpoint(endpoint, method);
    }

    const saved = store.upsertMarketTool({
      id,
      name,
      description,
      category,
      endpoint,
      method,
      payTo,
      owner: owner || payTo,
      amountStroops: amountStroops.toString(),
      priceDisplay: `${stroopsToDecimal(amountStroops)} ${asset}`,
      asset,
      network,
      inputSchema: body.inputSchema || { type: "object", properties: {} },
      sampleArgs: body.sampleArgs || {},
      escrowSupported: Boolean(body.escrowSupported),
      isDemo: false,
      lastProbeOk: probe.ok,
      lastProbeAt: new Date().toISOString(),
    });
    return { status: 201, body: { ok: true, tool: await enrich(saved), probe } };
  }

  async function probeToolById(id) {
    const tool = store.getMarketTool(String(id || "").trim());
    if (!tool) return { status: 404, body: { ok: false, error: "Tool not found" } };
    const probe = await probeEndpoint(tool.endpoint, tool.method);
    store.updateToolProbe(tool.id, probe.ok);
    return { status: 200, body: { ok: true, id: tool.id, probe } };
  }

  function removeTool(id, body = {}, headers = {}) {
    const tool = store.getMarketTool(String(id || "").trim());
    if (!tool) return { status: 404, body: { ok: false, error: "Tool not found" } };
    if (tool.isDemo) return { status: 403, body: { ok: false, error: "Built-in demo tools cannot be deleted" } };
    const authHeader = String(headers.authorization || "");
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const auth = verifyOwnerSignature(store, {
      address: tool.owner,
      nonce: body.nonce,
      signatureBase64: body.signatureBase64,
      adminToken: bearer,
      expectedAdminToken: adminToken,
    });
    if (!auth.ok) return { status: 401, body: { ok: false, error: auth.error } };
    store.deleteMarketTool(tool.id);
    return { status: 200, body: { ok: true, deleted: tool.id } };
  }

  // Hosted Paid MCP Server exposing the 3 live demo tools over Streamable HTTP (2025-03-26)
  const hostedTools = [];
  if (demoApis?.catalog) {
    for (const item of demoApis.catalog) {
      hostedTools.push(
        paidTool(
          {
            name: item.id.replace(/-/g, "_"),
            description: item.description,
            inputSchema: item.inputSchema,
            price: item.price,
            asset: item.asset,
            payTo: item.payTo,
            network: item.network,
            replayStore: store.replayStore,
            escrow: item.escrowSupported,
            verifyPayment: demoApis.verifyPaymentHook,
          },
          async (args) => {
            store.incrementToolCalls(item.id);
            if (item.id === "soroban-audit") return demoApis.runSorobanAudit(args?.target);
            if (item.id === "web-reader") return demoApis.runWebReader(args);
            return demoApis.runMarketQuote(args?.base, args?.quote);
          },
        ),
      );
    }
  }
  const hostedMcp = withBellX402Mcp({
    tools: hostedTools,
    serverName: "bell-402-marketplace",
    serverVersion: "2.0.0",
  });

  return {
    listTools,
    getTool,
    registerTool,
    probeToolById,
    removeTool,
    hostedMcp,
  };
}
