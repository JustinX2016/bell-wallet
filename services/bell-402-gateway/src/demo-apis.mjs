// Bell 402 Gateway - 3 Live Paid Demo APIs (Testnet XLM, real Soroban/Horizon/Web data)

import { Networks, rpc } from "@stellar/stellar-sdk";
import {
  ACCOUNT_ID_RE,
  CONTRACT_ID_RE,
  DEFAULT_TESTNET_RPC,
  assertSafePublicUrl,
  decimalToStroops,
} from "bell-agent-mcp/soroban-subcard";
import { createBellX402Middleware } from "bell-agent-mcp/x402-middleware";

export const DEFAULT_DEMO_MERCHANT = "GDGJZJMI36MZQ4VW6XSRJNMJVECBFEZIVOPXKYO6OUHJZH537GDBHA2J";

function htmlToCleanMarkdown(html, maxChars = 16_000) {
  let s = String(html || "");
  const titleMatch = s.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";
  s = s.replace(/<(script|style|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n");
  s = s.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n");
  s = s.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n");
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1");
  s = s.replace(/<(p|div|br|tr)[^>]*>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  const lines = s.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const text = lines.join("\n").slice(0, maxChars);
  return { title, markdown: text, charCount: text.length };
}

export function createDemoApis({
  store,
  payTo = process.env.BELL_402_DEMO_PAY_TO || DEFAULT_DEMO_MERCHANT,
  publicBaseUrl = process.env.PUBLIC_BASE_URL || "https://bell.astroteam.site/402",
  rpcUrl = process.env.BELL_RPC_URL || DEFAULT_TESTNET_RPC,
  horizonUrl = process.env.BELL_HORIZON_URL || "https://horizon-testnet.stellar.org",
  verifyPayment,
  fetchImpl = globalThis.fetch,
  allowPrivateHosts = false,
} = {}) {
  const rpcServer = new rpc.Server(rpcUrl);

  const catalog = [
    {
      id: "soroban-audit",
      name: "Soroban Account & Contract Inspector",
      description: "Live Stellar Testnet audit returning signer count, balances, trustlines, and quantum-readiness score.",
      category: "Security",
      method: "GET",
      path: "/demo/soroban-audit",
      endpoint: `${publicBaseUrl.replace(/\/+$/, "")}/demo/soroban-audit`,
      price: "0.10",
      asset: "XLM",
      amountStroops: decimalToStroops("0.10").toString(),
      priceDisplay: "0.10 XLM",
      network: "testnet",
      payTo,
      escrowSupported: true,
      inputSchema: {
        type: "object",
        properties: { target: { type: "string", description: "Stellar G... account or C... contract ID" } },
        required: ["target"],
      },
      sampleArgs: { target: "GDGJZJMI36MZQ4VW6XSRJNMJVECBFEZIVOPXKYO6OUHJZH537GDBHA2J" },
    },
    {
      id: "web-reader",
      name: "Clean Web-to-Markdown Reader",
      description: "SSRF-guarded HTTPS webpage extractor converting HTML into clean Markdown for AI agents.",
      category: "Web/AI",
      method: "POST",
      path: "/demo/web-reader",
      endpoint: `${publicBaseUrl.replace(/\/+$/, "")}/demo/web-reader`,
      price: "0.05",
      asset: "XLM",
      amountStroops: decimalToStroops("0.05").toString(),
      priceDisplay: "0.05 XLM",
      network: "testnet",
      payTo,
      escrowSupported: true,
      inputSchema: {
        type: "object",
        properties: { url: { type: "string", description: "Public HTTPS URL to extract" } },
        required: ["url"],
      },
      sampleArgs: { url: "https://bell.astroteam.site/wallet/" },
    },
    {
      id: "market-quote",
      name: "Stellar DEX Orderbook Quote",
      description: "Live Stellar Horizon orderbook snapshot returning best bid, ask, mid price, and spread bps.",
      category: "DeFi",
      method: "GET",
      path: "/demo/market-quote",
      endpoint: `${publicBaseUrl.replace(/\/+$/, "")}/demo/market-quote`,
      price: "0.01",
      asset: "XLM",
      amountStroops: decimalToStroops("0.01").toString(),
      priceDisplay: "0.01 XLM",
      network: "testnet",
      payTo,
      escrowSupported: false,
      inputSchema: {
        type: "object",
        properties: {
          base: { type: "string", default: "XLM" },
          quote: { type: "string", default: "USDC" },
        },
      },
      sampleArgs: { base: "XLM", quote: "USDC" },
    },
  ];

  const middlewares = new Map();
  for (const item of catalog) {
    middlewares.set(
      item.id,
      createBellX402Middleware({
        payTo,
        amountStroops: item.amountStroops,
        asset: item.asset,
        networkPassphrase: Networks.TESTNET,
        network: "stellar-testnet",
        rpcUrl,
        replayStore: store?.replayStore,
        verifyPayment,
        description: item.description,
      }),
    );
  }

  async function runSorobanAudit(targetRaw) {
    const target = String(targetRaw || payTo).trim();
    if (!ACCOUNT_ID_RE.test(target) && !CONTRACT_ID_RE.test(target)) {
      throw Object.assign(new Error("target must be a valid Stellar G... or C... address"), { statusCode: 400 });
    }
    const latest = await rpcServer.getLatestLedger().catch(() => ({ sequence: null }));
    if (CONTRACT_ID_RE.test(target)) {
      const ledgerInfo = await fetchImpl(`${horizonUrl.replace(/\/+$/, "")}/ledgers?limit=1&order=desc`, {
        signal: AbortSignal.timeout(8_000),
      }).then((r) => r.json()).catch(() => null);
      return {
        ok: true,
        kind: "soroban_contract",
        target,
        network: "stellar-testnet",
        latestLedger: latest.sequence || ledgerInfo?._embedded?.records?.[0]?.sequence || null,
        quantumReadiness: {
          score: 90,
          note: "Soroban smart contracts support custom __check_auth post-quantum verifiers (e.g. ML-DSA-44).",
        },
        checkedAt: new Date().toISOString(),
      };
    }
    const accResp = await fetchImpl(`${horizonUrl.replace(/\/+$/, "")}/accounts/${target}`, {
      signal: AbortSignal.timeout(8_000),
    });
    if (!accResp.ok) {
      return {
        ok: true,
        kind: "stellar_account",
        target,
        funded: false,
        network: "stellar-testnet",
        latestLedger: latest.sequence,
        quantumReadiness: { score: 25, warnings: ["Account not funded on Testnet or inactive."] },
        checkedAt: new Date().toISOString(),
      };
    }
    const acc = await accResp.json();
    const signers = Array.isArray(acc.signers) ? acc.signers : [];
    const balances = (acc.balances || []).map((b) => ({
      asset: b.asset_type === "native" ? "XLM" : `${b.asset_code}:${String(b.asset_issuer || "").slice(0, 6)}...`,
      balance: b.balance,
    }));
    const warnings = [];
    let score = 70;
    if (signers.length <= 1) {
      warnings.push("Single Ed25519 key controls 100% of account funds (no multisig or PQ Vault).");
      score -= 30;
    } else {
      score += 15;
    }
    if ((acc.thresholds?.high_threshold || 0) === 0) {
      warnings.push("Zero high threshold configured.");
      score -= 10;
    }
    return {
      ok: true,
      kind: "stellar_account",
      target,
      funded: true,
      network: "stellar-testnet",
      latestLedger: latest.sequence,
      signerCount: signers.length,
      trustlineCount: balances.length,
      balances,
      quantumReadiness: {
        score: Math.max(0, Math.min(100, score)),
        recommendation: "Move treasury funds into a Bell Quantum Vault (C...) with ML-DSA-44 and Velocity Guard.",
        warnings,
      },
      checkedAt: new Date().toISOString(),
    };
  }

  async function runWebReader(body = {}) {
    const rawUrl = String(body.url || "").trim();
    if (!rawUrl) throw Object.assign(new Error("url is required in JSON body"), { statusCode: 400 });
    await assertSafePublicUrl(rawUrl, { allowPrivateHosts, requireHttps: !allowPrivateHosts });
    const resp = await fetchImpl(rawUrl, {
      headers: { "user-agent": "Bell-402-WebReader/1.0", accept: "text/html,text/plain,application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      throw Object.assign(new Error(`Upstream returned HTTP ${resp.status}`), { statusCode: 502 });
    }
    const text = (await resp.text()).slice(0, 512_000);
    const cleaned = htmlToCleanMarkdown(text);
    return {
      ok: true,
      url: rawUrl,
      contentType: resp.headers.get("content-type") || "text/html",
      ...cleaned,
      extractedAt: new Date().toISOString(),
    };
  }

  async function runMarketQuote(baseRaw, quoteRaw) {
    const base = String(baseRaw || "XLM").toUpperCase();
    const quote = String(quoteRaw || "USDC").toUpperCase();
    const params = new URLSearchParams({
      selling_asset_type: base === "XLM" ? "native" : "credit_alphanum4",
      buying_asset_type: "credit_alphanum4",
      buying_asset_code: quote,
      buying_asset_issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
      limit: "5",
    });
    const resp = await fetchImpl(`${horizonUrl.replace(/\/+$/, "")}/order_book?${params.toString()}`, {
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
    const ob = resp && resp.ok ? await resp.json().catch(() => null) : null;
    const bestBid = ob?.bids?.[0]?.price ? Number(ob.bids[0].price) : null;
    const bestAsk = ob?.asks?.[0]?.price ? Number(ob.asks[0].price) : null;
    const mid = bestBid && bestAsk ? Number(((bestBid + bestAsk) / 2).toFixed(6)) : null;
    const spreadBps = bestBid && bestAsk && mid ? Math.round(((bestAsk - bestBid) / mid) * 10000) : null;
    return {
      ok: true,
      pair: `${base}/${quote}`,
      network: "stellar-testnet",
      source: ob ? "horizon-orderbook" : "fallback-unavailable",
      bestBid,
      bestAsk,
      midPrice: mid,
      spreadBps,
      bidDepth: ob?.bids?.length || 0,
      askDepth: ob?.asks?.length || 0,
      quotedAt: new Date().toISOString(),
    };
  }

  return {
    catalog,
    middlewares,
    runSorobanAudit,
    runWebReader,
    runMarketQuote,
  };
}
