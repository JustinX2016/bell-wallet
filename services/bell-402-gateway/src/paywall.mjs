// Bell 402 Gateway - Paywall-as-a-Service (CRUD + Unified HTML/JSON 402 + SSRF-safe Proxy)

import crypto from "node:crypto";
import { Networks } from "@stellar/stellar-sdk";
import {
  ADDRESS_RE,
  CONTRACT_ID_RE,
  DEFAULT_MAINNET_RPC,
  DEFAULT_TESTNET_RPC,
  assertSafePublicUrl,
  decimalToStroops,
  normalizeX402Network,
  resolveTokenSac,
  stroopsToDecimal,
  toCaip2Network,
} from "bell-agent-mcp/soroban-subcard";
import { createBellX402Middleware } from "bell-agent-mcp/x402-middleware";
import { verifyOwnerSignature } from "./auth.mjs";

const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,40}$/;

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function buildPassCookiePayload(pw, txHash, exp) {
  const secretTag = crypto
    .createHash("sha256")
    .update(String(pw.encryptedSecret || ""))
    .digest("base64url")
    .slice(0, 16);
  return `${pw.slug}|${pw.payTo}|${pw.amountStroops}|${pw.asset}|${pw.network || ""}|${pw.createdAt || ""}|${secretTag}|${txHash}|${exp}`;
}

function mintPassCookie(pw, txHash, ttlHours, secretKey) {
  const maxAge = Math.max(1, Number(ttlHours || 24)) * 3600;
  const exp = Math.floor(Date.now() / 1000) + maxAge;
  const payload = buildPassCookiePayload(pw, txHash, exp);
  const mac = crypto.createHmac("sha256", secretKey).update(payload).digest("base64url").slice(0, 32);
  return { value: `${txHash}.${exp}.${mac}`, maxAge };
}

function verifyPassCookie(cookieVal, pw, secretKey) {
  const parts = String(cookieVal || "").split(".");
  if (parts.length !== 3) return false;
  const [txHash, expStr, mac] = parts;
  const exp = Number(expStr);
  if (!/^[0-9a-f]{64}$/.test(txHash) || !Number.isFinite(exp)) return false;
  if (Math.floor(Date.now() / 1000) > exp) return false;
  const expected = crypto
    .createHmac("sha256", secretKey)
    .update(buildPassCookiePayload(pw, txHash, exp))
    .digest("base64url")
    .slice(0, 32);
  const a = Buffer.from(mac, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function renderCheckoutHtml({ pw, challenge, publicBaseUrl }) {
  const accept = challenge.body.accepts[0];
  const splitNote = pw.revenueSplitContract
    ? `<div class="co-kv"><span>Revenue Split</span><code class="mono">${escHtml(pw.revenueSplitContract)}</code></div>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://bell.astroteam.site https://soroban-testnet.stellar.org https://horizon-testnet.stellar.org https://mainnet.sorobanrpc.com https://horizon.stellar.org http://127.0.0.1:* http://localhost:*; object-src 'none'; base-uri 'self'">
  <title>Bell 402 Checkout - ${escHtml(pw.title)}</title>
  <link rel="icon" type="image/png" sizes="32x32" href="/wallet/assets/icon-32.png">
  <link rel="stylesheet" href="/wallet/tokens.css?v=4.7.0">
  <link rel="stylesheet" href="/wallet/paywall.css?v=4.7.0">
</head>
<body class="co-body"
  data-slug="${escHtml(pw.slug)}"
  data-base="${escHtml(publicBaseUrl)}"
  data-pay-to="${escHtml(accept.payTo)}"
  data-amount-stroops="${escHtml(accept.amountStroops)}"
  data-price-display="${escHtml(accept.amountDisplay)}"
  data-asset="${escHtml(accept.asset)}"
  data-network="${escHtml(accept.network)}"
  data-invoice="${escHtml(accept.invoiceId || "")}">
  <main class="co-wrap">
    <article class="co-card">
      <div class="co-head">
        <img src="/wallet/assets/logo.svg" alt="Bell Wallet" width="32" height="32">
        <span class="pw-badge">HTTP 402 PAYMENT REQUIRED</span>
      </div>
      <h1>${escHtml(pw.title)}</h1>
      <p class="co-desc">${escHtml(pw.description || "Unlock this protected resource with a single Stellar micro-payment.")}</p>
      <div class="co-price-box">
        <span class="co-price-lbl">Access Price</span>
        <strong class="co-price tabular">${escHtml(accept.amountDisplay)}</strong>
        <span class="co-net">${escHtml(toCaip2Network(pw.network))}</span>
      </div>
      <div class="co-kv"><span>Recipient</span><code class="mono">${escHtml(accept.payTo)}</code></div>
      <div class="co-kv"><span>Access Window</span><span>${pw.ttlHours > 0 ? `${escHtml(pw.ttlHours)} hours cookie pass` : "Single request"}</span></div>
      ${splitNote}
      <div class="co-actions">
        <button type="button" id="btn-co-pay" class="btn primary full">Pay with Bell Wallet Extension</button>
      </div>
      <div class="co-divider"><span>or submit confirmed Stellar tx hash</span></div>
      <form id="co-tx-form" class="co-form">
        <input id="co-tx-input" type="text" placeholder="64-character hex transaction hash" autocomplete="off" spellcheck="false">
        <button type="submit" class="btn secondary">Unlock Content</button>
      </form>
      <div id="co-status" class="pw-status">Waiting for payment proof.</div>
      <div id="co-unlocked" class="co-unlocked hidden">
        <h2>Unlocked Content</h2>
        <pre id="co-content" class="pw-pre"></pre>
      </div>
      <p class="co-agent-hint">AI Agents: send Accept: application/json to receive the raw x402 V2 PAYMENT-REQUIRED header.</p>
    </article>
  </main>
  <script type="module" src="/wallet/paywall-checkout.js?v=4.7.0"></script>
</body>
</html>`;
}

function renderUnlockedHtml(pw, text, contentType) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escHtml(pw.title)} - Unlocked</title>
  <link rel="stylesheet" href="/wallet/tokens.css?v=4.7.0">
  <link rel="stylesheet" href="/wallet/paywall.css?v=4.7.0">
</head>
<body class="co-body">
  <main class="co-wrap">
    <article class="co-card">
      <div class="co-head">
        <img src="/wallet/assets/logo.svg" alt="Bell Wallet" width="28" height="28">
        <span class="pw-badge is-ok">UNLOCKED</span>
      </div>
      <h1>${escHtml(pw.title)}</h1>
      <p class="co-desc">${escHtml(contentType)}</p>
      <pre class="pw-pre">${escHtml(text)}</pre>
      <p class="co-agent-hint"><a href="/wallet/paywall.html">Back to Bell 402 Paywall Studio</a></p>
    </article>
  </main>
</body>
</html>`;
}

export function createPaywallService({
  store,
  publicBaseUrl = process.env.PUBLIC_BASE_URL || "https://bell.astroteam.site/402",
  adminToken = process.env.BELL_402_ADMIN_TOKEN || "",
  allowTestnetDemoCreate = process.env.BELL_402_ALLOW_TESTNET_DEMO_CREATE !== "0",
  allowPrivateHosts = false,
  verifyPayment,
  fetchImpl = globalThis.fetch,
} = {}) {
  const cleanBase = publicBaseUrl.replace(/\/+$/, "");

  function toPublic(pw) {
    return {
      slug: pw.slug,
      publicUrl: `${cleanBase}/p/${pw.slug}`,
      owner: pw.owner,
      payTo: pw.payTo,
      title: pw.title,
      description: pw.description,
      kind: pw.kind,
      amountStroops: pw.amountStroops,
      priceDisplay: pw.priceDisplay,
      asset: pw.asset,
      network: pw.network,
      caip2Network: toCaip2Network(pw.network),
      ttlHours: pw.ttlHours,
      revenueSplitContract: pw.revenueSplitContract || null,
      hits: pw.hits,
      demoMode: Boolean(pw.demoMode),
      createdAt: pw.createdAt,
    };
  }

  async function create(body = {}, headers = {}) {
    const title = String(body.title || "").trim().slice(0, 120);
    const description = String(body.description || "").trim().slice(0, 400);
    const kind = body.kind === "secret_note" ? "secret_note" : "url_proxy";
    const asset = String(body.asset || "XLM").toUpperCase();
    if (asset !== "XLM" && asset !== "USDC") {
      return { status: 400, body: { ok: false, error: "asset must be XLM or USDC" } };
    }
    const net = normalizeX402Network(body.network || "testnet") || "testnet";
    const payTo = String(body.payTo || "").trim();
    if (!title) return { status: 400, body: { ok: false, error: "title is required" } };
    if (!ADDRESS_RE.test(payTo)) {
      return { status: 400, body: { ok: false, error: "payTo must be a valid Stellar G... or C... address" } };
    }

    let amountStroops;
    try {
      amountStroops = decimalToStroops(String(body.price ?? body.amount ?? "0.05"));
      if (amountStroops <= 0n) throw new Error("must be > 0");
    } catch {
      return { status: 400, body: { ok: false, error: "Invalid price (expected positive decimal, max 7 decimals)" } };
    }

    const rawTtl = Number(body.ttlHours ?? 24);
    const ttlHours = Number.isFinite(rawTtl) ? Math.min(168, Math.max(0, Math.floor(rawTtl))) : 24;
    const revenueSplitContract = body.revenueSplitContract ? String(body.revenueSplitContract).trim() : null;
    if (revenueSplitContract && !CONTRACT_ID_RE.test(revenueSplitContract)) {
      return { status: 400, body: { ok: false, error: "revenueSplitContract must be a valid C... contract ID" } };
    }

    // Auth check: Mainnet strictly requires Ed25519 signature or admin token.
    // Testnet optionally permits unsigned creation marked demoMode=true when enabled.
    const authHeader = String(headers.authorization || "");
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    let owner = String(body.owner || (payTo.startsWith("G") ? payTo : "")).trim();
    let demoMode = false;

    if (body.signatureBase64 || bearer) {
      const auth = verifyOwnerSignature(store, {
        address: owner || payTo,
        nonce: body.nonce,
        signatureBase64: body.signatureBase64,
        adminToken: bearer,
        expectedAdminToken: adminToken,
      });
      if (!auth.ok) return { status: 401, body: { ok: false, error: auth.error } };
      owner = auth.address;
    } else if (net === "testnet" && allowTestnetDemoCreate) {
      demoMode = true;
      owner = owner || payTo;
    } else {
      return { status: 401, body: { ok: false, error: "Mainnet paywalls require signed Stellar Ed25519 auth challenge" } };
    }

    let secretPlain = "";
    if (kind === "url_proxy") {
      secretPlain = String(body.targetUrl || "").trim();
      if (!secretPlain) return { status: 400, body: { ok: false, error: "targetUrl is required for url_proxy" } };
      try {
        await assertSafePublicUrl(secretPlain, { allowPrivateHosts, requireHttps: !allowPrivateHosts });
      } catch (err) {
        return { status: 400, body: { ok: false, error: err?.message || "Invalid or unsafe targetUrl" } };
      }
    } else {
      secretPlain = String(body.secretContent || "");
      if (!secretPlain.trim()) return { status: 400, body: { ok: false, error: "secretContent is required for secret_note" } };
      if (secretPlain.length > 32_000) return { status: 400, body: { ok: false, error: "secretContent exceeds 32KB limit" } };
    }

    let slug = String(body.slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
    if (!slug) slug = `p-${crypto.randomBytes(4).toString("hex")}`;
    if (!SLUG_RE.test(slug)) {
      return { status: 400, body: { ok: false, error: "slug must be 3-41 lowercase alphanumeric/hyphen chars" } };
    }
    if (store.getPaywall(slug)) {
      return { status: 409, body: { ok: false, error: `Slug "${slug}" already exists` } };
    }

    const encryptedSecret = store.encrypt(secretPlain);
    const saved = store.createPaywall({
      slug,
      owner,
      payTo,
      title,
      description,
      kind,
      encryptedSecret,
      amountStroops: amountStroops.toString(),
      priceDisplay: `${stroopsToDecimal(amountStroops)} ${asset}`,
      asset,
      network: net,
      ttlHours,
      revenueSplitContract,
      demoMode,
    });
    return { status: 201, body: { ok: true, paywall: toPublic(saved) } };
  }

  function list() {
    return { status: 200, body: { ok: true, paywalls: store.listPaywalls().map(toPublic) } };
  }

  function remove(slug, body = {}, headers = {}) {
    const pw = store.getPaywall(slug);
    if (!pw) return { status: 404, body: { ok: false, error: "Paywall not found" } };
    const authHeader = String(headers.authorization || "");
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const auth = verifyOwnerSignature(store, {
      address: pw.owner,
      nonce: body.nonce,
      signatureBase64: body.signatureBase64,
      adminToken: bearer,
      expectedAdminToken: adminToken,
    });
    if (!auth.ok) return { status: 401, body: { ok: false, error: auth.error } };
    store.deletePaywall(slug);
    return { status: 200, body: { ok: true, deleted: slug } };
  }

  async function access(slug, req, res) {
    const pw = store.getPaywall(slug);
    if (!pw) {
      res.statusCode = 404;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: false, error: "Paywall link not found" }));
      return;
    }

    const acceptHeader = String(req.headers?.accept || "");
    const wantsHtml = acceptHeader.includes("text/html") && !acceptHeader.includes("application/json");
    const cookies = parseCookies(req.headers?.cookie);
    const cookieName = `bell402_pass_${pw.slug}`;
    let unlockedViaCookie = false;
    let extraHeaders = {};

    if (pw.ttlHours > 0 && cookies[cookieName] && verifyPassCookie(cookies[cookieName], pw, store.masterKey)) {
      unlockedViaCookie = true;
    } else {
      const passphrase = pw.network === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
      const rpcUrl = pw.network === "mainnet"
        ? (process.env.BELL_MAINNET_RPC_URL || DEFAULT_MAINNET_RPC)
        : (process.env.BELL_RPC_URL || DEFAULT_TESTNET_RPC);
      const assetContractId = resolveTokenSac(pw.asset, passphrase);
      const mw = createBellX402Middleware({
        payTo: pw.payTo,
        amountStroops: pw.amountStroops,
        asset: pw.asset,
        assetContractId,
        networkPassphrase: passphrase,
        network: `stellar-${pw.network}`,
        rpcUrl,
        replayStore: store.replayStore,
        verifyPayment,
        description: pw.description || pw.title,
      });

      const verified = await mw.verifyRequest(req);
      if (!verified.ok) {
        for (const [k, v] of Object.entries(verified.headers || {})) {
          res.setHeader(k, v);
        }
        res.setHeader("cache-control", "no-store");
        if (verified.status === 402 && wantsHtml) {
          res.statusCode = 402;
          res.setHeader("content-type", "text/html; charset=utf-8");
          res.end(renderCheckoutHtml({ pw, challenge: verified, publicBaseUrl: cleanBase }));
          return;
        }
        res.statusCode = verified.status;
        res.setHeader("content-type", "application/json; charset=utf-8");
        res.end(JSON.stringify(verified.body));
        return;
      }

      extraHeaders = verified.headers || {};
      store.incrementPaywallHit(pw.slug);
      if (pw.ttlHours > 0) {
        const cookie = mintPassCookie(pw, verified.receipt.txHash, pw.ttlHours, store.masterKey);
        const isSecure = String(req.headers?.["x-forwarded-proto"] || "").includes("https") || cleanBase.startsWith("https://");
        res.setHeader(
          "set-cookie",
          `${cookieName}=${encodeURIComponent(cookie.value)}; Path=/402/p/${pw.slug}; Max-Age=${cookie.maxAge}; HttpOnly; SameSite=Lax${isSecure ? "; Secure" : ""}`,
        );
      }
    }

    let plain;
    try {
      plain = store.decrypt(pw.encryptedSecret);
    } catch {
      res.statusCode = 500;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: false, error: "Could not decrypt paywall payload" }));
      return;
    }

    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
    res.setHeader("cache-control", "no-store");

    if (pw.kind === "secret_note") {
      if (wantsHtml) {
        res.statusCode = 200;
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(renderUnlockedHtml(pw, plain, "Decrypted Secret Note"));
        return;
      }
      res.statusCode = 200;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: true, slug: pw.slug, title: pw.title, unlockedViaCookie, content: plain }));
      return;
    }

    // url_proxy: re-check SSRF immediately before fetch (DNS rebinding guard)
    try {
      await assertSafePublicUrl(plain, { allowPrivateHosts, requireHttps: !allowPrivateHosts });
      const upstream = await fetchImpl(plain, {
        method: "GET",
        headers: { "user-agent": "Bell-402-Paywall-Proxy/1.0", accept: acceptHeader || "*/*" },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      const buf = Buffer.from(await upstream.arrayBuffer());
      const capped = buf.subarray(0, 2 * 1024 * 1024);
      const ct = upstream.headers.get("content-type") || "text/plain; charset=utf-8";
      if (wantsHtml && !ct.includes("text/html")) {
        res.statusCode = 200;
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(renderUnlockedHtml(pw, capped.toString("utf8"), ct));
        return;
      }
      res.statusCode = upstream.status;
      res.setHeader("content-type", ct);
      res.end(capped);
    } catch (err) {
      res.statusCode = 502;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: false, error: `Upstream proxy failed: ${err?.message || err}` }));
    }
  }

  return { create, list, remove, access };
}
