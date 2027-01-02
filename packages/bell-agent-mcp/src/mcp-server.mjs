#!/usr/bin/env node
// Bell Agent Wallet — Zero-Dependency JSON-RPC 2.0 Stdio MCP Server
// Supports MCP protocol revisions 2024-11-05 and 2025-03-26.
// SECURITY INVARIANT: Uses ONLY BELL_AGENT_SECRET (scoped Sub-Card holder key).
// NEVER accepts or outputs Vault owner keys, ML-DSA-44 keys, or mnemonics.

import readline from "node:readline";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  DEFAULT_MAINNET_RPC,
  DEFAULT_TESTNET_RPC,
  assertSafePublicUrl,
  buildMcpConfig,
  createBellAgentClient,
  loadAgentConfig,
  readEscrowRecord,
  readMerchantBond,
  redactSecrets,
} from "./soroban-subcard.mjs";

const DEFAULT_MARKETPLACE_URL = "https://bell.astroteam.site/402";

const SUPPORTED_PROTOCOLS = new Set(["2025-03-26", "2024-11-05"]);
const DEFAULT_PROTOCOL = "2024-11-05";

export const MCP_TOOLS = [
  {
    name: "bell_agent_status",
    description:
      "Inspect the Bell Agent Wallet status: scoped agent public key, bound Bell Vault contract (C...), network, live on-chain Sub-Card budget/remaining/window/merchant whitelist/enabled state, vault frozen/duress flags, and XLM gas balance.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "bell_agent_pay_subcard",
    description:
      "Pay a whitelisted merchant via the bound Bell Wallet's on-chain `subcard_pay` entrypoint. Enforces local ceiling (BELL_AGENT_MAX_PAY_XLM), merchant allowlist, owner-key collision block, and on-chain Sub-Card budget checks before signing. Supports dry_run=true.",
    inputSchema: {
      type: "object",
      properties: {
        merchant: {
          type: "string",
          description: "Whitelisted merchant Stellar address (G... or C...).",
        },
        amount: {
          type: "string",
          description: "Decimal amount to pay (e.g. '1.0' or '0.25').",
        },
        amount_stroops: {
          type: "string",
          description: "Optional exact integer amount in stroops (overrides amount).",
        },
        asset: {
          type: "string",
          description: "Asset symbol or index: 'XLM' (default, index 2), 'USDC' (index 1), or '1'..'6'.",
          default: "XLM",
        },
        dry_run: {
          type: "boolean",
          description: "If true, runs all pre-flight checks without signing or broadcasting.",
          default: false,
        },
      },
      required: ["merchant"],
      additionalProperties: false,
    },
  },
  {
    name: "bell_agent_fetch_x402",
    description:
      "Fetch an HTTP/HTTPS URL. If the endpoint replies HTTP 402 (x402), parses the invoice and verifies merchant & amount against the local ceiling and on-chain Sub-Card budget. When auto_pay=true, settles via `subcard_pay` and retries with X-Payment-Tx and X-PAYMENT proof headers.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Target HTTP or HTTPS endpoint URL.",
        },
        method: {
          type: "string",
          description: "HTTP method (default GET).",
          default: "GET",
        },
        headers: {
          type: "object",
          description: "Optional HTTP headers to include.",
          additionalProperties: { type: "string" },
        },
        body: {
          description: "Optional JSON or string request body for POST/PUT requests.",
        },
        auto_pay: {
          type: "boolean",
          description: "Set true to automatically sign and submit subcard_pay when HTTP 402 is returned.",
          default: false,
        },
        dry_run: {
          type: "boolean",
          description: "When auto_pay=true, validate pre-flight checks without broadcasting payment.",
          default: false,
        },
      },
      required: ["url"],
      additionalProperties: false,
    },
  },
  {
    name: "bell_agent_mcp_config",
    description:
      "Generate ready-to-paste MCP configuration JSON for Claude Desktop, Cursor, or Antigravity using safe env var placeholders (NEVER leaks real secret keys).",
    inputSchema: {
      type: "object",
      properties: {
        client: {
          type: "string",
          enum: ["claude-desktop", "cursor", "antigravity", "generic"],
          default: "generic",
        },
        wallet_id: {
          type: "string",
          description: "Optional Bell Wallet contract ID (C...). Defaults to configured BELL_WALLET_ID.",
        },
        network: {
          type: "string",
          enum: ["testnet", "mainnet"],
          description: "Optional network override.",
        },
        max_pay_xlm: {
          type: "string",
          description: "Optional per-request safety ceiling placeholder (e.g. '2.0').",
        },
        transport: {
          type: "string",
          enum: ["stdio", "streamable-http"],
          default: "stdio",
          description: "MCP transport mode (stdio or Streamable HTTP 2025-03-26).",
        },
        http_url: {
          type: "string",
          description: "Streamable HTTP MCP endpoint URL when transport='streamable-http'.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "bell_escrow_status",
    description: "Inspect an Agent Trust Protocol (ATP) x402 escrow record (OPEN, SETTLED, DISPUTED, PENDING_AUDITOR) on Stellar Soroban.",
    inputSchema: {
      type: "object",
      properties: {
        escrow_id: { type: "string", description: "Numeric escrow record ID." },
        escrow_contract: { type: "string", description: "Optional x402escrow contract ID (C...)." },
      },
      required: ["escrow_id"],
      additionalProperties: false,
    },
  },
  {
    name: "bell_merchant_reputation",
    description: "Read a merchant's on-chain ATP bond stake, locked balance, settled/disputed counts, slashed total, and reputationBps score (0..10000).",
    inputSchema: {
      type: "object",
      properties: {
        merchant: { type: "string", description: "Merchant Stellar address (G... or C...)." },
        token: { type: "string", description: "Optional token SAC address (defaults to native XLM SAC)." },
        escrow_contract: { type: "string", description: "Optional x402escrow contract ID (C...)." },
      },
      required: ["merchant"],
      additionalProperties: false,
    },
  },
  {
    name: "bell_market_search",
    description: "Search the Bell 402 Pay-per-Tool AI Agent Marketplace for live x402 APIs and paid MCP tools, enriched with on-chain ATP Merchant Bond reputation.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Optional search keyword (e.g. 'audit', 'quote', 'reader')." },
        category: { type: "string", description: "Optional category filter (Security, Data, Web/AI, DeFi, Utilities)." },
        asset: { type: "string", description: "Optional asset filter ('XLM' or 'USDC')." },
        max_price: { type: "string", description: "Optional maximum price filter in decimal units (e.g. '0.1')." },
        bonded_only: { type: "boolean", description: "If true, return only merchants with active ATP bond stake.", default: false },
        marketplace_url: { type: "string", description: "Optional Marketplace base URL (defaults to BELL_MARKETPLACE_URL)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "bell_market_call",
    description: "Call a paid tool from the Bell 402 Marketplace. Checks ATP Bond requirement if requested, negotiates HTTP 402 (V2/V1), runs Sub-Card preflight guards, pays when auto_pay=true, and returns the tool output plus dispute recommendations if HTTP 5xx occurs.",
    inputSchema: {
      type: "object",
      properties: {
        tool_id: { type: "string", description: "Marketplace tool ID/slug (from bell_market_search)." },
        arguments: { type: "object", description: "Tool query parameters (GET) or JSON body (POST)." },
        auto_pay: { type: "boolean", description: "Set true to automatically settle HTTP 402 via Sub-Card.", default: false },
        dry_run: { type: "boolean", description: "Run all preflight guards without broadcasting payment.", default: false },
        require_bonded: { type: "boolean", description: "Refuse to call unless merchant has active ATP Bond stake.", default: false },
        marketplace_url: { type: "string", description: "Optional Marketplace base URL (defaults to BELL_MARKETPLACE_URL)." },
      },
      required: ["tool_id"],
      additionalProperties: false,
    },
  },
];

function toolJson(payload, isError = false, redactFn = redactSecrets) {
  const safeText = redactFn(JSON.stringify(payload, null, 2));
  return {
    content: [{ type: "text", text: safeText }],
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * Create a reusable JSON-RPC 2.0 MCP message handler.
 */
export function createMcpHandler({ env = process.env, clientFactory, serverPath, fetchImpl = globalThis.fetch } = {}) {
  const defaultServerPath =
    serverPath || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "mcp-server.mjs");
  const rawSecret = String(env.BELL_AGENT_SECRET || "").trim();
  const safeRedact = (s) => redactSecrets(s, rawSecret);

  function getClient() {
    if (clientFactory) return clientFactory();
    const config = loadAgentConfig(env);
    return createBellAgentClient(config);
  }

  async function callTool(name, args = {}) {
    try {
      if (name === "bell_agent_mcp_config") {
        let walletId = args.wallet_id || env.BELL_WALLET_ID;
        let network = args.network || env.BELL_NETWORK || "testnet";
        let maxPayXlm = args.max_pay_xlm || env.BELL_AGENT_MAX_PAY_XLM || "2.0";
        let rpcUrl = env.BELL_RPC_URL;
        const allowedMerchants = String(env.BELL_AGENT_ALLOWED_MERCHANTS || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const cfg = buildMcpConfig({
          walletId,
          network,
          rpcUrl,
          maxPayXlm,
          allowedMerchants,
          serverPath: defaultServerPath,
          client: args.client || "generic",
          transport: args.transport || "stdio",
          httpUrl: args.http_url,
        });
        return toolJson(cfg, false, safeRedact);
      }

      const client = getClient();

      if (name === "bell_agent_status") {
        const status = await client.getStatus();
        return toolJson(status, false, client.config.redact);
      }

      if (name === "bell_agent_pay_subcard") {
        if (!args.merchant) {
          return toolJson({ ok: false, error: "Missing required argument: merchant" }, true, client.config.redact);
        }
        if (args.amount === undefined && args.amount_stroops === undefined) {
          return toolJson(
            { ok: false, error: "Provide either 'amount' (decimal) or 'amount_stroops' (integer string)." },
            true,
            client.config.redact,
          );
        }
        const result = await client.paySubCard({
          merchant: String(args.merchant).trim(),
          asset: args.asset || "XLM",
          amountDisplay: args.amount,
          amountStroops: args.amount_stroops,
          dryRun: Boolean(args.dry_run),
        });
        return toolJson(result, false, client.config.redact);
      }

      if (name === "bell_agent_fetch_x402") {
        if (!args.url) {
          return toolJson({ ok: false, error: "Missing required argument: url" }, true, client.config.redact);
        }
        const result = await client.fetchX402({
          url: String(args.url),
          method: args.method || "GET",
          headers: args.headers || {},
          body: args.body,
          autoPay: Boolean(args.auto_pay),
          dryRun: Boolean(args.dry_run),
        });
        return toolJson(result, false, client.config.redact);
      }

      if (name === "bell_escrow_status") {
        const netName = String(env.BELL_NETWORK || "testnet").toLowerCase();
        const defaultRpc = netName === "mainnet" ? DEFAULT_MAINNET_RPC : DEFAULT_TESTNET_RPC;
        const rec = await readEscrowRecord(args.escrow_id, {
          ...(args.escrow_contract ? { escrowContract: String(args.escrow_contract) } : {}),
          network: netName,
          rpcUrl: String(env.BELL_RPC_URL || defaultRpc),
        });
        return toolJson({ ok: true, escrow: rec }, false, safeRedact);
      }

      if (name === "bell_market_search") {
        const base = String(args.marketplace_url || env.BELL_MARKETPLACE_URL || DEFAULT_MARKETPLACE_URL).replace(/\/+$/, "");
        const isMockFetch = fetchImpl !== globalThis.fetch;
        const allowPriv = String(env.BELL_ALLOW_PRIVATE_HOSTS || "") === "1";
        await assertSafePublicUrl(base, { allowPrivateHosts: allowPriv, skipDnsLookup: isMockFetch });
        const qs = new URLSearchParams();
        if (args.query) qs.set("q", String(args.query));
        if (args.category) qs.set("category", String(args.category));
        if (args.asset) qs.set("asset", String(args.asset));
        if (args.max_price !== undefined) qs.set("max_price", String(args.max_price));
        if (args.bonded_only) qs.set("bonded_only", "1");
        const url = `${base}/market/tools${qs.toString() ? `?${qs.toString()}` : ""}`;
        const resp = await fetchImpl(url, {
          headers: { accept: "application/json" },
          redirect: "error",
          signal: AbortSignal.timeout(12_000),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          return toolJson({ ok: false, status: resp.status, error: data.error || "Marketplace search failed" }, true, safeRedact);
        }
        return toolJson({ ok: true, marketplace: base, count: (data.tools || []).length, tools: data.tools || [] }, false, safeRedact);
      }

      if (name === "bell_market_call") {
        if (!args.tool_id) {
          return toolJson({ ok: false, error: "Missing required argument: tool_id" }, true, safeRedact);
        }
        const base = String(args.marketplace_url || env.BELL_MARKETPLACE_URL || DEFAULT_MARKETPLACE_URL).replace(/\/+$/, "");
        const isMockFetch = fetchImpl !== globalThis.fetch;
        const allowPriv = String(env.BELL_ALLOW_PRIVATE_HOSTS || "") === "1";
        await assertSafePublicUrl(base, { allowPrivateHosts: allowPriv, skipDnsLookup: isMockFetch });
        const detailResp = await fetchImpl(`${base}/market/tools/${encodeURIComponent(String(args.tool_id))}`, {
          headers: { accept: "application/json" },
          redirect: "error",
          signal: AbortSignal.timeout(12_000),
        });
        const detailJson = await detailResp.json().catch(() => ({}));
        if (!detailResp.ok || !detailJson.tool) {
          return toolJson({ ok: false, status: detailResp.status, error: detailJson.error || `Tool not found: ${args.tool_id}` }, true, safeRedact);
        }
        const tool = detailJson.tool;
        if (args.require_bonded && !tool.reputation?.bonded) {
          return toolJson(
            {
              ok: false,
              code: "UNBONDED_MERCHANT",
              error: `Tool "${tool.name}" merchant is not ATP Bonded (require_bonded=true).`,
              tool: { id: tool.id, name: tool.name, payTo: tool.payTo, reputation: tool.reputation || null },
            },
            true,
            safeRedact,
          );
        }
        const method = String(tool.method || "GET").toUpperCase();
        const toolArgs = args.arguments && typeof args.arguments === "object" ? args.arguments : {};
        let targetUrl = String(tool.endpoint);
        if (method === "GET" && Object.keys(toolArgs).length > 0) {
          const u = new URL(targetUrl);
          for (const [k, v] of Object.entries(toolArgs)) {
            if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
          }
          targetUrl = u.toString();
        }
        const res = await client.fetchX402({
          url: targetUrl,
          method,
          ...(method !== "GET" ? { body: toolArgs } : {}),
          autoPay: Boolean(args.auto_pay),
          dryRun: Boolean(args.dry_run),
          allowPrivateHosts: allowPriv,
          allowInsecureHttp: allowPriv,
          expectedPayTo: tool.payTo || undefined,
          expectedAsset: tool.asset || undefined,
          maxInvoiceStroops: tool.amountStroops || undefined,
        });
        const disputeRecommended = Boolean(res.paid || res.txHash) && Number(res.status) >= 500;
        return toolJson(
          {
            ...res,
            tool: { id: tool.id, name: tool.name, priceDisplay: tool.priceDisplay, trustTier: tool.reputation?.trustTier || "UNBONDED" },
            ...(disputeRecommended
              ? {
                  disputeRecommended: true,
                  escrowHint: "Tool returned HTTP 5xx after payment. If paid via ATP Escrow (bell_mod_agent_escrow), trigger dispute to recover principal + 20% merchant bond slash.",
                }
              : {}),
          },
          !res.ok && res.status !== 402,
          client.config.redact,
        );
      }

      if (name === "bell_merchant_reputation") {
        const netName = String(env.BELL_NETWORK || "testnet").toLowerCase();
        const defaultRpc = netName === "mainnet" ? DEFAULT_MAINNET_RPC : DEFAULT_TESTNET_RPC;
        const rep = await readMerchantBond(args.merchant, args.token, {
          ...(args.escrow_contract ? { escrowContract: String(args.escrow_contract) } : {}),
          network: netName,
          rpcUrl: String(env.BELL_RPC_URL || defaultRpc),
        });
        return toolJson({ ok: true, reputation: rep }, false, safeRedact);
      }

      return toolJson({ ok: false, error: `Unknown tool: ${name}` }, true, safeRedact);
    } catch (err) {
      const msg = safeRedact(err instanceof Error ? err.message : String(err));
      const payload = {
        ok: false,
        error: msg,
        ...(err?.code ? { code: err.code } : {}),
        ...(err?.preflight ? { preflight: err.preflight } : {}),
      };
      return toolJson(payload, true, safeRedact);
    }
  }

  /**
   * Handle a single parsed JSON-RPC 2.0 request object.
   * Returns a response object, or `null` for notifications.
   */
  async function handleMessage(msg) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      return {
        jsonrpc: "2.0",
        id: msg?.id ?? null,
        error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
      };
    }

    if (msg.id === null) {
      return {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid Request: id must not be null" },
      };
    }

    const isNotification = msg.id === undefined;
    const { id, method, params = {} } = msg;

    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      return null;
    }

    if (isNotification) {
      return null;
    }

    if (method === "initialize") {
      const requested = String(params?.protocolVersion || "");
      const protocolVersion = SUPPORTED_PROTOCOLS.has(requested) ? requested : DEFAULT_PROTOCOL;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: "bell-agent-wallet",
            version: "2.0.0",
          },
        },
      };
    }

    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: MCP_TOOLS },
      };
    }

    if (method === "tools/call") {
      const toolName = String(params?.name || "");
      const toolArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
      const result = await callTool(toolName, toolArgs);
      return {
        jsonrpc: "2.0",
        id,
        result,
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  }

  return { handleMessage, callTool };
}

function startStdioServer() {
  const { handleMessage } = createMcpHandler();
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  const writeResponse = (obj) => {
    if (obj) {
      process.stdout.write(`${JSON.stringify(obj)}\n`);
    }
  };

  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      writeResponse({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      return;
    }
    try {
      const res = await handleMessage(parsed);
      writeResponse(res);
    } catch (err) {
      const rawSecret = String(process.env.BELL_AGENT_SECRET || "");
      writeResponse({
        jsonrpc: "2.0",
        id: parsed?.id ?? null,
        error: { code: -32603, message: redactSecrets(err?.message || "Internal error", rawSecret) },
      });
    }
  });
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  startStdioServer();
}
