// Bell 402 Gateway - Automated Integration Tests (node:test)

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { buildX402PaymentHeaders } from "bell-agent-mcp/soroban-subcard";
import { createGatewayServer } from "../src/server.mjs";

async function startTestGateway(extra = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "bell402-"));
  const paidSet = new Set();
  const server = await createGatewayServer({
    dataDir: dir,
    verifyPayment: async (txHash) => ({
      ok: paidSet.has(txHash),
      ledger: 12345,
      paidStroops: 1_000_000_000n,
      status: paidSet.has(txHash) ? "SUCCESS" : "NOT_FOUND",
    }),
    bondReader: async () => ({
      stakedStroops: "500000000",
      lockedStroops: "0",
      settledCount: 12,
      disputedCount: 0,
      slashedTotalStroops: "0",
      reputationBps: 10000,
    }),
    fetchImpl: async () =>
      new Response(JSON.stringify({ bids: [{ price: "0.112" }], asks: [{ price: "0.114" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ...extra,
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    dir,
    paidSet,
    close: () =>
      new Promise((r) => {
        server.close(() => {
          server.store.close();
          rmSync(dir, { recursive: true, force: true });
          r();
        });
      }),
  };
}

test("Health, Facilitator /supported, and 3 seeded Marketplace tools with ATP Bond", async () => {
  const gw = await startTestGateway();
  try {
    const health = await fetch(`${gw.baseUrl}/402/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.x402Version, 2);

    const sup = await fetch(`${gw.baseUrl}/402/supported`).then((r) => r.json());
    assert.equal(sup.ok, true);
    assert.ok(sup.assets["stellar:testnet"].USDC.startsWith("C"));

    const mkt = await fetch(`${gw.baseUrl}/402/market/tools?bonded_only=1`).then((r) => r.json());
    assert.equal(mkt.ok, true);
    assert.equal(mkt.count, 3);
    assert.equal(mkt.tools[0].reputation.trustTier, "ATP_BONDED");
  } finally {
    await gw.close();
  }
});

test("Paywall AES-256-GCM encryption at rest, SSRF guard, 402 -> 200 -> cookie reuse -> 409 replay", async () => {
  const gw = await startTestGateway();
  try {
    const merchant = Keypair.random().publicKey();

    // 1) Block SSRF targets
    for (const bad of ["http://127.0.0.1:8080/secret", "http://169.254.169.254/latest", "http://[::ffff:127.0.0.1]/"]) {
      const badRes = await fetch(`${gw.baseUrl}/402/paywalls`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Bad", kind: "url_proxy", targetUrl: bad, price: "0.1", payTo: merchant }),
      });
      assert.equal(badRes.status, 400, `Expected SSRF block for ${bad}`);
    }

    // 2) Create encrypted secret_note paywall
    const secretVal = "SUPER_SECRET_BELL_ALPHA_KEY_42";
    const createRes = await fetch(`${gw.baseUrl}/402/paywalls`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Alpha Research Note",
        slug: "alpha-note",
        kind: "secret_note",
        secretContent: secretVal,
        price: "0.2",
        asset: "XLM",
        network: "testnet",
        payTo: merchant,
        ttlHours: 24,
      }),
    });
    assert.equal(createRes.status, 201);

    // Ensure plaintext secret NEVER appears in persisted storage file
    const storageBuf = readFileSync(
      path.join(gw.dir, gw.dir && (await fetch(`${gw.baseUrl}/402/health`).then((r) => r.json())).storage === "sqlite" ? "bell402.sqlite" : "bell402.json"),
    );
    assert.equal(storageBuf.toString("latin1").includes(secretVal), false);

    // 3) Unpaid JSON -> 402 V2 header
    const r402 = await fetch(`${gw.baseUrl}/402/p/alpha-note`, { headers: { accept: "application/json" } });
    assert.equal(r402.status, 402);
    assert.ok(r402.headers.get("payment-required"));

    // 4) Unpaid browser -> 402 Checkout HTML
    const rHtml = await fetch(`${gw.baseUrl}/402/p/alpha-note`, { headers: { accept: "text/html" } });
    assert.equal(rHtml.status, 402);
    const html = await rHtml.text();
    assert.ok(html.includes("Pay with Bell Wallet Extension"));

    // 5) Paid V2 -> 200 unlocked + Set-Cookie
    const txHash = "b".repeat(64);
    gw.paidSet.add(txHash);
    const payHeaders = buildX402PaymentHeaders({ txHash, payTo: merchant, amountStroops: "2000000", asset: "XLM", network: "testnet" });
    const rOk = await fetch(`${gw.baseUrl}/402/p/alpha-note`, { headers: { accept: "application/json", ...payHeaders } });
    assert.equal(rOk.status, 200);
    const cookie = rOk.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const okJson = await rOk.json();
    assert.equal(okJson.content, secretVal);

    // 6) Cookie reuse -> 200 without paying again
    const rCookie = await fetch(`${gw.baseUrl}/402/p/alpha-note`, { headers: { accept: "application/json", cookie } });
    assert.equal(rCookie.status, 200);

    // 7) Replaying txHash without cookie -> 409 Conflict
    const rReplay = await fetch(`${gw.baseUrl}/402/p/alpha-note`, { headers: { accept: "application/json", ...payHeaders } });
    assert.equal(rReplay.status, 409);
  } finally {
    await gw.close();
  }
});

test("Hosted Paid MCP endpoint (/402/mcp) & Ed25519 owner auth", async () => {
  const gw = await startTestGateway();
  try {
    // Hosted MCP tools/list free
    const listRes = await fetch(`${gw.baseUrl}/402/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }).then((r) => r.json());
    assert.equal(listRes.result.tools.length, 3);
    assert.ok(listRes.result.tools[0]._meta.x402);

    // Hosted MCP paid tool call unpaid -> 402
    const unpaid = await fetch(`${gw.baseUrl}/402/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "market_quote", arguments: { base: "XLM" } } }),
    });
    assert.equal(unpaid.status, 402);
    assert.ok(unpaid.headers.get("payment-required"));

    // Hosted MCP paid tool call paid -> 200
    const txHash = "e".repeat(64);
    gw.paidSet.add(txHash);
    const paid = await fetch(`${gw.baseUrl}/402/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-payment-tx": txHash },
      body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "market_quote", arguments: { base: "XLM" } } }),
    });
    assert.equal(paid.status, 200);
    assert.ok(paid.headers.get("payment-response"));

    // Mainnet paywall requires valid Ed25519 challenge signature
    const ownerKp = Keypair.random();
    const rej = await fetch(`${gw.baseUrl}/402/paywalls`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Mainnet", kind: "secret_note", secretContent: "hi", price: "0.5", network: "mainnet", payTo: ownerKp.publicKey() }),
    });
    assert.equal(rej.status, 401);

    const ch = await fetch(`${gw.baseUrl}/402/auth/challenge?address=${ownerKp.publicKey()}`).then((r) => r.json());
    const sig = Buffer.from(ownerKp.sign(Buffer.from(ch.message, "utf8"))).toString("base64");
    const ok = await fetch(`${gw.baseUrl}/402/paywalls`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Mainnet Signed",
        kind: "secret_note",
        secretContent: "verified-mainnet",
        price: "0.5",
        network: "mainnet",
        payTo: ownerKp.publicKey(),
        owner: ownerKp.publicKey(),
        nonce: ch.nonce,
        signatureBase64: sig,
      }),
    });
    assert.equal(ok.status, 201);
  } finally {
    await gw.close();
  }
});
