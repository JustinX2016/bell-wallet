#!/usr/bin/env node
// Bell Agent Wallet — Developer & AI Agent CLI
// Usage: bell-agent <status | pay | fetch | mcp-config | serve-demo> [options]

import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import {
  DEFAULT_MAX_PAY_XLM,
  DEFAULT_WALLET_ID,
  buildMcpConfig,
  createBellAgentClient,
  loadAgentConfig,
  redactSecrets,
} from "./soroban-subcard.mjs";
import { createBellX402Middleware } from "./x402-middleware.mjs";
import { startMcpHttpServer } from "./mcp-http.mjs";

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function printJson(obj) {
  const secret = String(process.env.BELL_AGENT_SECRET || "");
  process.stdout.write(`${redactSecrets(JSON.stringify(obj, null, 2), secret)}\n`);
}

function printHelp() {
  process.stdout.write(
    `Bell Agent Wallet CLI (scoped Sub-Card holder key ONLY)

Commands:
  status                                  Show agent key, vault state, Sub-Card budget & gas balance
  pay --merchant <G|C> --amount <decimal> [--asset XLM|USDC] [--dry-run]
                                          Pay a whitelisted merchant via subcard_pay
  fetch <url> [--auto-pay] [--dry-run] [--method GET|POST]
                                          Fetch a URL with automatic HTTP 402 (x402) handling
  mcp-config [--client claude-desktop|cursor|antigravity|generic] [--wallet-id C...] [--network testnet|mainnet] [--max-pay-xlm 2.0]
                                          Output ready-to-paste MCP JSON config (placeholders only)
  serve-mcp-http [--host 127.0.0.1] [--port 8788]
                                          Run MCP Streamable HTTP (2025-03-26) server (/mcp, /health)
  serve-demo [--port 8799] [--pay-to G...] [--amount-stroops 10000000] [--asset XLM]
                                          Run a local demo HTTP 402 x402-protected API server

Environment:
  BELL_WALLET_ID                          Bound Bell Wallet contract (default: Testnet v4.4.0)
  BELL_AGENT_SECRET                       Scoped Sub-Card holder secret (NEVER owner/ML-DSA/mnemonic)
  BELL_NETWORK                            testnet (default) | mainnet
  BELL_RPC_URL                            Optional Soroban RPC override
  BELL_AGENT_MAX_PAY_XLM                  Local per-request safety ceiling (default: ${DEFAULT_MAX_PAY_XLM})
  BELL_AGENT_ALLOWED_MERCHANTS            Optional comma-separated local merchant allowlist
`,
  );
}

async function runCli(argv = process.argv.slice(2)) {
  const { positionals, flags } = parseArgs(argv);
  const cmd = positionals[0] || "help";

  if (cmd === "help" || cmd === "--help" || cmd === "-h" || flags.help) {
    printHelp();
    return 0;
  }

  if (cmd === "mcp-config") {
    const serverPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "mcp-server.mjs");
    const cfg = buildMcpConfig({
      walletId: flags["wallet-id"] || process.env.BELL_WALLET_ID || DEFAULT_WALLET_ID,
      network: flags.network || process.env.BELL_NETWORK || "testnet",
      rpcUrl: flags["rpc-url"] || process.env.BELL_RPC_URL,
      maxPayXlm: flags["max-pay-xlm"] || process.env.BELL_AGENT_MAX_PAY_XLM || DEFAULT_MAX_PAY_XLM,
      allowedMerchants: String(process.env.BELL_AGENT_ALLOWED_MERCHANTS || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      serverPath,
      client: flags.client || "generic",
    });
    printJson(cfg);
    return 0;
  }

  if (cmd === "serve-mcp-http") {
    const host = String(flags.host || process.env.MCP_HOST || "127.0.0.1");
    const port = Number(flags.port || process.env.MCP_PORT || 8788);
    const { port: boundPort } = await startMcpHttpServer({ host, port });
    process.stdout.write(`[bell-agent serve-mcp-http] http://${host}:${boundPort}/mcp (protocol 2025-03-26)\n`);
    return 0;
  }

  if (cmd === "serve-demo") {
    const port = Number(flags.port || process.env.PORT || 8799);
    const payTo = String(flags["pay-to"] || process.env.BELL_DEMO_PAY_TO || Keypair.random().publicKey());
    const amountStroops = BigInt(flags["amount-stroops"] || process.env.BELL_DEMO_AMOUNT_STROOPS || "10000000");
    const asset = String(flags.asset || "XLM").toUpperCase();
    const x402Guard = createBellX402Middleware({
      payTo,
      amountStroops,
      asset,
      realm: "bell-agent-demo",
      description: "Demo Paid API powered by Bell Wallet AI Agent Sub-Cards",
    });

    const server = http.createServer(async (req, res) => {
      if (req.url === "/health") {
        res.statusCode = 200;
        res.setHeader("content-type", "application/json; charset=utf-8");
        return res.end(JSON.stringify({ ok: true, payTo, amountStroops: amountStroops.toString(), asset }));
      }
      if (req.url?.startsWith("/api/x402/demo")) {
        const ok = await x402Guard(req, res, () => {
          res.statusCode = 200;
          res.setHeader("content-type", "application/json; charset=utf-8");
          res.end(
            JSON.stringify({
              ok: true,
              paid: true,
              message: "Payment verified on Stellar Soroban — here is your gated intel!",
              receipt: req.x402Receipt,
            }),
          );
        });
        return ok;
      }
      res.statusCode = 404;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: false, error: "Not found. Try GET /api/x402/demo" }));
    });

    await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
    process.stdout.write(
      `[bell-agent serve-demo] http://127.0.0.1:${port}/api/x402/demo | payTo=${payTo} | amountStroops=${amountStroops} ${asset}\n`,
    );
    return 0;
  }

  const config = loadAgentConfig(process.env, {
    walletId: flags["wallet-id"],
    network: flags.network,
    rpcUrl: flags["rpc-url"],
    maxPayXlm: flags["max-pay-xlm"],
  });
  const client = createBellAgentClient(config);

  if (cmd === "status") {
    const status = await client.getStatus();
    printJson(status);
    return status.ok ? 0 : 1;
  }

  if (cmd === "pay") {
    const merchant = String(flags.merchant || positionals[1] || "").trim();
    if (!merchant) throw new Error("Missing --merchant <G|C>");
    const amountDisplay = flags.amount;
    const amountStroops = flags["amount-stroops"];
    if (!amountDisplay && !amountStroops) {
      throw new Error("Missing --amount <decimal> or --amount-stroops <int>");
    }
    const res = await client.paySubCard({
      merchant,
      asset: flags.asset || "XLM",
      amountDisplay,
      amountStroops,
      dryRun: Boolean(flags["dry-run"]),
    });
    printJson(res);
    return 0;
  }

  if (cmd === "fetch") {
    const url = String(positionals[1] || flags.url || "").trim();
    if (!url) throw new Error("Missing URL: bell-agent fetch <url> [--auto-pay]");
    const res = await client.fetchX402({
      url,
      method: flags.method || "GET",
      autoPay: Boolean(flags["auto-pay"]),
      dryRun: Boolean(flags["dry-run"]),
    });
    printJson(res);
    return res.ok || res.status === 402 ? 0 : 1;
  }

  throw new Error(`Unknown command: "${cmd}". Run "bell-agent help".`);
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  runCli().then(
    (code) => {
      if (code && code !== 0) process.exitCode = code;
    },
    (err) => {
      const secret = String(process.env.BELL_AGENT_SECRET || "");
      process.stderr.write(`Error: ${redactSecrets(err?.message || String(err), secret)}\n`);
      process.exitCode = 1;
    },
  );
}
