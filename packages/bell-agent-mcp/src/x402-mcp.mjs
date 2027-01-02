// Bell Agent Wallet - Paid MCP Tool Wrapper (x402 V2 + MCP Streamable HTTP 2025-03-26)
// Keeps `tools/list` free with `_meta.x402` pricing metadata while gating paid `tools/call`.

import { Networks } from "@stellar/stellar-sdk";
import {
  DEFAULT_ESCROW_ID,
  decimalToStroops,
  normalizeX402Network,
  redactSecrets,
  resolveTokenSac,
  stroopsToDecimal,
  toCaip2Network,
} from "./soroban-subcard.mjs";
import { createBellX402Middleware } from "./x402-middleware.mjs";

const SUPPORTED_PROTOCOLS = new Set(["2025-03-26", "2024-11-05"]);

/**
 * Define a paid MCP tool with x402 V2 pricing and Soroban verification metadata.
 *
 * Example:
 *   const auditTool = paidTool({
 *     name: "soroban_audit",
 *     description: "Quick security check for a Soroban contract or Stellar account",
 *     inputSchema: { type: "object", properties: { target: { type: "string" } }, required: ["target"] },
 *     price: "0.10",
 *     asset: "XLM",
 *     payTo: "G...",
 *     network: "testnet",
 *   }, async (args, { receipt }) => ({ ok: true, receipt }));
 */
export function paidTool(spec, handler) {
  if (!spec || typeof spec.name !== "string" || !spec.name.trim()) {
    throw new Error("paidTool requires a non-empty tool name");
  }
  if (typeof handler !== "function") {
    throw new Error(`paidTool("${spec.name}") requires a handler function`);
  }
  const asset = String(spec.asset || "XLM").toUpperCase();
  const net = normalizeX402Network(spec.network || "testnet") || "testnet";
  const networkPassphrase = net === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
  const amountStroops = spec.amountStroops
    ? BigInt(spec.amountStroops)
    : decimalToStroops(String(spec.price ?? "0.01"));
  const escrow = Boolean(spec.escrow);
  const escrowContract = spec.escrowContract || DEFAULT_ESCROW_ID;
  const caip2 = toCaip2Network(net);
  const assetContractId = spec.assetContractId || resolveTokenSac(asset, networkPassphrase) || null;
  const scheme = escrow ? "stellar-atp-escrow-x402" : "stellar-subcard-x402";
  const amountDisplay = `${stroopsToDecimal(amountStroops)} ${asset}`;

  const middleware = createBellX402Middleware({
    payTo: spec.payTo,
    amountStroops,
    asset,
    assetContractId,
    networkPassphrase,
    network: `stellar-${net}`,
    mode: escrow ? "atp-escrow" : spec.mode || "direct",
    escrowContract,
    facilitatorUrl: spec.facilitatorUrl,
    rpcUrl: spec.rpcUrl,
    verifyPayment: spec.verifyPayment,
    replayStore: spec.replayStore,
    persistFile: spec.persistFile,
    requireSubcard: Boolean(spec.requireSubcard),
    allowedWalletIds: spec.allowedWalletIds,
    requireInvoiceBinding: Boolean(spec.requireInvoiceBinding),
    invoiceSecret: spec.invoiceSecret,
    maxAgeLedgers: spec.maxAgeLedgers,
    maxTrackedInvoices: spec.maxTrackedInvoices,
    description: spec.description || `Paid MCP tool ${spec.name} (${amountDisplay})`,
  });

  const descriptor = {
    name: spec.name,
    description: spec.description || `Paid MCP tool (${amountDisplay})`,
    inputSchema: spec.inputSchema || { type: "object", properties: {} },
    _meta: {
      x402: {
        version: 2,
        scheme,
        network: caip2,
        asset,
        ...(assetContractId ? { assetContractId } : {}),
        amountStroops: amountStroops.toString(),
        amountDisplay,
        payTo: spec.payTo,
        escrow,
        ...(escrow ? { escrowContract } : {}),
      },
    },
  };

  return {
    name: spec.name,
    isPaid: true,
    descriptor,
    middleware,
    handler,
  };
}

/**
 * Define a free MCP tool compatible with `withBellX402Mcp`.
 */
export function freeTool(spec, handler) {
  return {
    name: spec.name,
    isPaid: false,
    descriptor: {
      name: spec.name,
      description: spec.description || "",
      inputSchema: spec.inputSchema || { type: "object", properties: {} },
    },
    handler,
  };
}

/**
 * Wrap a list of free/paid MCP tools into a JSON-RPC 2.0 handler returning HTTP status & x402 headers.
 * `handleRpc(msg, httpHeaders)` -> `{ httpStatus, headers, body } | null` (for notifications).
 */
export function withBellX402Mcp({
  tools = [],
  serverName = "bell-x402-mcp-server",
  serverVersion = "2.0.0",
  fallbackHandler,
} = {}) {
  const toolMap = new Map();
  for (const t of tools) {
    if (t && t.name) toolMap.set(t.name, t);
  }

  async function handleRpc(msg, httpHeaders = {}) {
    if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      return {
        httpStatus: 400,
        headers: {},
        body: { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" } },
      };
    }
    if (msg.id === null) {
      return {
        httpStatus: 400,
        headers: {},
        body: { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: id must not be null" } },
      };
    }
    if (msg.id === undefined || msg.method.startsWith("notifications/")) {
      return null;
    }

    const { id, method, params = {} } = msg;

    if (method === "initialize") {
      const requested = String(params?.protocolVersion || "");
      const protocolVersion = SUPPORTED_PROTOCOLS.has(requested) ? requested : "2025-03-26";
      return {
        httpStatus: 200,
        headers: {},
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: serverName, version: serverVersion },
          },
        },
      };
    }

    if (method === "ping") {
      return { httpStatus: 200, headers: {}, body: { jsonrpc: "2.0", id, result: {} } };
    }

    if (method === "tools/list") {
      const listed = Array.from(toolMap.values()).map((t) => t.descriptor);
      if (typeof fallbackHandler === "function") {
        const fb = await fallbackHandler(msg);
        const fbTools = fb?.result?.tools || [];
        for (const ft of fbTools) {
          if (!toolMap.has(ft.name)) listed.push(ft);
        }
      }
      return {
        httpStatus: 200,
        headers: {},
        body: { jsonrpc: "2.0", id, result: { tools: listed } },
      };
    }

    if (method === "tools/call") {
      const toolName = String(params?.name || "");
      const tool = toolMap.get(toolName);
      if (!tool) {
        if (typeof fallbackHandler === "function") {
          const fb = await fallbackHandler(msg);
          return { httpStatus: 200, headers: {}, body: fb };
        }
        return {
          httpStatus: 404,
          headers: {},
          body: { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } },
        };
      }

      const args = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
      if (!tool.isPaid) {
        try {
          const data = await tool.handler(args, { headers: httpHeaders, receipt: null });
          return {
            httpStatus: 200,
            headers: {},
            body: {
              jsonrpc: "2.0",
              id,
              result: {
                content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }],
              },
            },
          };
        } catch (err) {
          return {
            httpStatus: 200,
            headers: {},
            body: {
              jsonrpc: "2.0",
              id,
              result: {
                isError: true,
                content: [{ type: "text", text: JSON.stringify({ ok: false, error: redactSecrets(err?.message || String(err)) }) }],
              },
            },
          };
        }
      }

      // Paid tool: merge payment metadata from HTTP headers or MCP params._meta.x402Payment
      const mergedHeaders = { ...httpHeaders };
      const metaPay = params?._meta?.x402Payment;
      if (metaPay && typeof metaPay === "object") {
        if (metaPay.paymentSignature && !mergedHeaders["payment-signature"]) {
          mergedHeaders["payment-signature"] = String(metaPay.paymentSignature);
        }
        if (metaPay.txHash && !mergedHeaders["x-payment-tx"]) {
          mergedHeaders["x-payment-tx"] = String(metaPay.txHash);
        }
        if (metaPay.xPayment && !mergedHeaders["x-payment"]) {
          mergedHeaders["x-payment"] = String(metaPay.xPayment);
        }
        if (metaPay.invoiceId && !mergedHeaders["x-payment-invoice"]) {
          mergedHeaders["x-payment-invoice"] = String(metaPay.invoiceId);
        }
      }

      const verify = await tool.middleware.verifyRequest({
        url: `/mcp/tools/${encodeURIComponent(toolName)}`,
        method: "POST",
        headers: mergedHeaders,
      });
      if (!verify.ok) {
        return {
          httpStatus: verify.status,
          headers: verify.headers || {},
          body: {
            jsonrpc: "2.0",
            id,
            error: {
              code: verify.status === 402 ? -32002 : -32003,
              message: verify.body?.error || "Payment Required",
              data: verify.body,
            },
          },
        };
      }

      try {
        const data = await tool.handler(args, { headers: mergedHeaders, receipt: verify.receipt });
        return {
          httpStatus: 200,
          headers: verify.headers || {},
          body: {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }],
              _meta: { x402Receipt: verify.receipt },
            },
          },
        };
      } catch (err) {
        return {
          httpStatus: 200,
          headers: verify.headers || {},
          body: {
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    ok: false,
                    error: redactSecrets(err?.message || String(err)),
                    disputeRecommended: Boolean(tool.descriptor?._meta?.x402?.escrow),
                  }),
                },
              ],
              _meta: { x402Receipt: verify.receipt },
            },
          },
        };
      }
    }

    if (typeof fallbackHandler === "function") {
      const fb = await fallbackHandler(msg);
      return { httpStatus: 200, headers: {}, body: fb };
    }
    return {
      httpStatus: 404,
      headers: {},
      body: { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } },
    };
  }

  return {
    tools: Array.from(toolMap.values()),
    handleRpc,
  };
}
