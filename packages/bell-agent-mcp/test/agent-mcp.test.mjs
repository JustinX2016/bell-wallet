// Bell Agent Wallet — Automated Test Suite (node:test)
// Covers: MCP stdio JSON-RPC 2.0, safety ceiling, merchant whitelist, owner-key collision block,
// dry-run, secret redaction, end-to-end HTTP 402 -> middleware -> 200 -> 409 anti-replay,
// concurrent TOCTOU anti-replay, persisted anti-replay, and real XDR payment verification.

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  Account,
  Asset,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { createMcpHttpServer } from "../src/mcp-http.mjs";
import {
  buildX402PaymentHeaders,
  budgetEpoch,
  createBellAgentClient,
  evaluatePreflightChecks,
  extractPaidStroopsFromTx,
  loadAgentConfig,
  normalizeX402Network,
  parsePositiveStroops,
  parseX402Challenge,
  redactSecrets,
} from "../src/soroban-subcard.mjs";
import { createBellX402Middleware, bellX402Web } from "../src/x402-middleware.mjs";
import { paidTool, freeTool, withBellX402Mcp } from "../src/x402-mcp.mjs";
import { createMcpHandler } from "../src/mcp-server.mjs";
import { extractEscrowOpenedFromTx, toCaip2Network, resolveTokenSac } from "../src/soroban-subcard.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_SERVER_PATH = path.resolve(__dirname, "../src/mcp-server.mjs");

function makeFakeTxHash(seedChar = "a") {
  return seedChar.repeat(64);
}

function makeMockServerClient({
  agentKp,
  ownerPub,
  merchantPub,
  limitStroops = 50_000_000n,
  spentStroops = 0n,
  allowedMerchants = [merchantPub],
  enabled = true,
  frozen = false,
  duress = false,
  maxPayXlm = "2.0",
  localAllowedMerchants = [],
  onSubmit,
  fetchImpl,
}) {
  const config = loadAgentConfig({
    BELL_WALLET_ID: "CDKJLBESP3BZFXWAP4TWW3UBFX2VOWE7GSM6BM2N2F2Y44ZXGOJAQB7K",
    BELL_AGENT_SECRET: agentKp.secret(),
    BELL_NETWORK: "testnet",
    BELL_AGENT_MAX_PAY_XLM: maxPayXlm,
    ...(localAllowedMerchants.length ? { BELL_AGENT_ALLOWED_MERCHANTS: localAllowedMerchants.join(",") } : {}),
  });

  const mockRpcServer = {
    async getLatestLedger() {
      return { sequence: 1000 };
    },
    async simulateTransaction(tx) {
      // Inspect which contract method was called in Stellar SDK 17.5.0 Operation shape
      const op = tx.operations[0];
      const fnName = String(op.func.invokeContract.functionName);
      const { xdr, Address } = await import("@stellar/stellar-sdk");
      if (fnName === "status") {
        const scMap = xdr.ScVal.scvMap([
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("mode"), val: xdr.ScVal.scvU32(1) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("phase"), val: xdr.ScVal.scvU32(0) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("frozen"), val: xdr.ScVal.scvBool(frozen) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("duress"), val: xdr.ScVal.scvBool(duress) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("ledger"), val: xdr.ScVal.scvU32(1000) }),
          new xdr.ScMapEntry({
            key: xdr.ScVal.scvSymbol("owner"),
            val: Address.fromString(ownerPub).toScVal(),
          }),
        ]);
        return { result: { retval: scMap } };
      }
      if (fnName === "get_subcard") {
        const toI128 = (v) =>
          xdr.ScVal.scvI128(
            new xdr.Int128Parts({
              hi: xdr.Int64.fromString((v >> 64n).toString()),
              lo: xdr.Uint64.fromString((v & ((1n << 64n) - 1n)).toString()),
            }),
          );
        const scMap = xdr.ScVal.scvMap([
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("limit"), val: toI128(limitStroops) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("window_ledgers"), val: xdr.ScVal.scvU32(17280) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("start_ledger"), val: xdr.ScVal.scvU32(900) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("spent"), val: toI128(spentStroops) }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("spent_epoch"), val: xdr.ScVal.scvU32(0) }),
          new xdr.ScMapEntry({
            key: xdr.ScVal.scvSymbol("allowed_recipients"),
            val: xdr.ScVal.scvVec(allowedMerchants.map((m) => Address.fromString(m).toScVal())),
          }),
          new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("enabled"), val: xdr.ScVal.scvBool(enabled) }),
        ]);
        return { result: { retval: scMap } };
      }
      throw new Error(`Unexpected mock method: ${fnName}`);
    },
  };

  return createBellAgentClient(config, {
    rpcServer: mockRpcServer,
    fetch: fetchImpl || globalThis.fetch,
    submitSubcardPay: onSubmit,
  });
}

test("MCP stdio server: initialize, ping, tools/list, and secret-free mcp_config", async () => {
  const testAgent = Keypair.random();
  const child = spawn(process.execPath, [MCP_SERVER_PATH], {
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      ...process.env,
      BELL_WALLET_ID: "CDKJLBESP3BZFXWAP4TWW3UBFX2VOWE7GSM6BM2N2F2Y44ZXGOJAQB7K",
      BELL_AGENT_SECRET: testAgent.secret(),
      BELL_NETWORK: "testnet",
      BELL_AGENT_MAX_PAY_XLM: "1.5",
    },
  });

  const responses = [];
  let buf = "";
  const waiters = new Map();

  child.stdout.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let nl;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      responses.push(msg);
      if (msg.id !== undefined && waiters.has(msg.id)) {
        waiters.get(msg.id)(msg);
        waiters.delete(msg.id);
      }
    }
  });

  const sendRpc = (obj) => {
    const p =
      obj.id !== undefined
        ? new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error(`RPC timeout for id=${obj.id}`)), 5000);
            waiters.set(obj.id, (res) => {
              clearTimeout(t);
              resolve(res);
            });
          })
        : Promise.resolve(null);
    child.stdin.write(`${JSON.stringify(obj)}\n`);
    return p;
  };

  try {
    const initRes = await sendRpc({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    });
    assert.equal(initRes.result.protocolVersion, "2025-03-26");
    assert.equal(initRes.result.serverInfo.name, "bell-agent-wallet");

    await sendRpc({ jsonrpc: "2.0", method: "notifications/initialized" });

    const pingRes = await sendRpc({ jsonrpc: "2.0", id: 2, method: "ping" });
    assert.deepEqual(pingRes.result, {});

    const listRes = await sendRpc({ jsonrpc: "2.0", id: 3, method: "tools/list" });
    const names = listRes.result.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      "bell_agent_fetch_x402",
      "bell_agent_mcp_config",
      "bell_agent_pay_subcard",
      "bell_agent_status",
      "bell_escrow_status",
      "bell_market_call",
      "bell_market_search",
      "bell_merchant_reputation",
    ]);

    const cfgRes = await sendRpc({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "bell_agent_mcp_config", arguments: { client: "cursor" } },
    });
    const text = cfgRes.result.content[0].text;
    assert.equal(text.includes(testAgent.secret()), false, "MCP config must NEVER leak BELL_AGENT_SECRET");
    assert.equal(/S[A-Z2-7]{55}/.test(text), false, "MCP config must NEVER contain any raw Stellar secret");
    const parsedCfg = JSON.parse(text);
    assert.equal(parsedCfg.client, "cursor");
    assert.equal(parsedCfg.mcpServers["bell-agent-wallet"].env.BELL_AGENT_MAX_PAY_XLM, "1.5");
    assert.equal(
      parsedCfg.mcpServers["bell-agent-wallet"].env.BELL_AGENT_SECRET,
      "<S..._SCOPED_SUBCARD_HOLDER_KEY_ONLY>",
    );

    const unknownRes = await sendRpc({ jsonrpc: "2.0", id: 5, method: "nonexistent/method" });
    assert.equal(unknownRes.error.code, -32601);

    const nullIdRes = await sendRpc({ jsonrpc: "2.0", id: null, method: "ping" });
    assert.equal(nullIdRes.error.code, -32600);
  } finally {
    child.kill();
  }
});

test("Pre-flight guards: ceiling, whitelist (on-chain + local), owner collision, duress, and dry-run", async () => {
  const owner = Keypair.random();
  const agent = Keypair.random();
  const goodMerchant = Keypair.random().publicKey();
  const badMerchant = Keypair.random().publicKey();

  // 1) Safety ceiling rejection
  let submitCalled = false;
  const clientCeiling = makeMockServerClient({
    agentKp: agent,
    ownerPub: owner.publicKey(),
    merchantPub: goodMerchant,
    maxPayXlm: "1.0",
    onSubmit: async () => {
      submitCalled = true;
      return { txHash: makeFakeTxHash("1"), ledger: 1001 };
    },
  });
  await assert.rejects(
    () => clientCeiling.paySubCard({ merchant: goodMerchant, amountDisplay: "1.5" }),
    /SAFETY_CEILING_EXCEEDED/,
  );
  assert.equal(submitCalled, false);

  // 2) On-chain merchant whitelist rejection
  await assert.rejects(
    () => clientCeiling.paySubCard({ merchant: badMerchant, amountDisplay: "0.5" }),
    /MERCHANT_NOT_WHITELISTED/,
  );

  // 3) Local allowlist narrowing rejection
  const otherAllowed = Keypair.random().publicKey();
  const clientLocal = makeMockServerClient({
    agentKp: agent,
    ownerPub: owner.publicKey(),
    merchantPub: goodMerchant,
    allowedMerchants: [goodMerchant, otherAllowed],
    localAllowedMerchants: [goodMerchant],
  });
  await assert.rejects(
    () => clientLocal.paySubCard({ merchant: otherAllowed, amountDisplay: "0.5" }),
    /MERCHANT_NOT_ALLOWED_LOCAL/,
  );

  // 4) Owner key collision block (agent key MUST NOT equal vault owner key)
  const ownerCollisionClient = makeMockServerClient({
    agentKp: owner,
    ownerPub: owner.publicKey(),
    merchantPub: goodMerchant,
  });
  await assert.rejects(
    () => ownerCollisionClient.paySubCard({ merchant: goodMerchant, amountDisplay: "0.1" }),
    /SECURITY_BLOCK/,
  );

  // 5) Duress-locked vault blocks payment
  const duressClient = makeMockServerClient({
    agentKp: agent,
    ownerPub: owner.publicKey(),
    merchantPub: goodMerchant,
    duress: true,
  });
  await assert.rejects(
    () => duressClient.paySubCard({ merchant: goodMerchant, amountDisplay: "0.1" }),
    /VAULT_DURESS_LOCKED/,
  );

  // 6) Dry-run succeeds without submitting
  const dryRes = await clientCeiling.paySubCard({
    merchant: goodMerchant,
    amountDisplay: "0.5",
    dryRun: true,
  });
  assert.equal(dryRes.ok, true);
  assert.equal(dryRes.dryRun, true);
  assert.equal(submitCalled, false);
});

test("Secret redaction scrubs explicit and pattern-matched Stellar S... keys", () => {
  const kp = Keypair.random();
  const leaked = `RPC failed using key_${kp.secret()} and also SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
  const clean = redactSecrets(leaked, kp.secret());
  assert.equal(clean.includes(kp.secret()), false);
  assert.equal(clean.includes("key_[REDACTED_SECRET]"), true);
});

test("Budget epoch rollover resets remaining Sub-Card budget accurately", () => {
  assert.equal(budgetEpoch(900, 900, 100), 0);
  assert.equal(budgetEpoch(999, 900, 100), 0);
  assert.equal(budgetEpoch(1000, 900, 100), 1);

  const agent = Keypair.random();
  const merchant = Keypair.random().publicKey();
  const config = loadAgentConfig({
    BELL_AGENT_SECRET: agent.secret(),
    BELL_AGENT_MAX_PAY_XLM: "5.0",
  });
  const res = evaluatePreflightChecks({
    config,
    merchant,
    assetIndex: 2,
    amountStroops: 10_000_000n,
    currentLedger: 1000,
    agentPublicKey: agent.publicKey(),
    vaultStatus: { owner: Keypair.random().publicKey(), mode: 1, phase: 0, frozen: false, duress: false },
    subcard: {
      enabled: true,
      allowedRecipients: [merchant],
      remainingStroops: "50000000",
    },
  });
  assert.equal(res.ok, true);
});

test("End-to-end HTTP 402 -> middleware -> 200 -> 409 anti-replay (plus TOCTOU & persistence)", async () => {
  const owner = Keypair.random();
  const agent = Keypair.random();
  const merchant = Keypair.random().publicKey();
  const goodTx = makeFakeTxHash("c");
  const lowTx = makeFakeTxHash("d");
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "bell-x402-test-"));
  const persistFile = path.join(tmpDir, "used-txs.json");

  const mockVerify = async (txHash) => {
    await new Promise((r) => setTimeout(r, 25)); // widen async window to prove TOCTOU lock
    if (txHash === goodTx) {
      return {
        ok: true,
        status: "SUCCESS",
        ledger: 123456,
        paidStroops: 10_000_000n,
        hasSubcardEvent: true,
        subcardMeta: { holder: agent.publicKey(), to: merchant, assetIndex: 2, amountStroops: "10000000" },
      };
    }
    if (txHash === lowTx) {
      return { ok: true, status: "SUCCESS", ledger: 123457, paidStroops: 5_000_000n, hasSubcardEvent: true };
    }
    return { ok: false, status: "NOT_FOUND", paidStroops: 0n };
  };

  const guard = createBellX402Middleware({
    payTo: merchant,
    amountStroops: 10_000_000n,
    asset: "XLM",
    requireSubcard: true,
    persistFile,
    verifyPayment: mockVerify,
  });

  const server = http.createServer(async (req, res) => {
    await guard(req, res, () => {
      res.statusCode = 200;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: true, paid: true, intel: "quantum-safe", receipt: req.x402Receipt }));
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/x402/intel`;

  try {
    const client = makeMockServerClient({
      agentKp: agent,
      ownerPub: owner.publicKey(),
      merchantPub: merchant,
      maxPayXlm: "2.0",
      onSubmit: async () => ({ txHash: goodTx, ledger: 123456 }),
    });

    // 1) autoPay=false stops at 402 and returns parsed invoice
    const probe = await client.fetchX402({ url: baseUrl, autoPay: false, allowPrivateHosts: true });
    assert.equal(probe.status, 402);
    assert.equal(probe.paymentRequired, true);
    assert.equal(probe.invoice.payTo, merchant);
    assert.equal(probe.invoice.amountStroops, "10000000");

    // 2) autoPay=true pays via subcard_pay, retries with X-Payment-Tx + X-PAYMENT, gets HTTP 200
    const paid = await client.fetchX402({
      url: baseUrl,
      autoPay: true,
      allowPrivateHosts: true,
      allowInsecureHttp: true,
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.paid, true);
    assert.equal(paid.data.intel, "quantum-safe");
    assert.equal(paid.paymentReceiptHeader, `${goodTx}:123456`);

    // 3) Replay same txHash -> HTTP 409
    const replayHeaders = buildX402PaymentHeaders({
      txHash: goodTx,
      payTo: merchant,
      amountStroops: "10000000",
    });
    const rReplay = await fetch(baseUrl, { headers: replayHeaders });
    assert.equal(rReplay.status, 409);

    // 4) Insufficient payment -> HTTP 402
    const rLow = await fetch(baseUrl, { headers: { "X-Payment-Tx": lowTx } });
    assert.equal(rLow.status, 402);

    // 5) Malformed hash -> HTTP 400
    const rBad = await fetch(baseUrl, { headers: { "X-Payment-Tx": "not-a-hash" } });
    assert.equal(rBad.status, 400);

    // 6) Concurrent TOCTOU anti-replay race: fresh tx submitted twice simultaneously -> one 200, one 409
    const raceTx = makeFakeTxHash("e");
    const raceGuard = createBellX402Middleware({
      payTo: merchant,
      amountStroops: 10_000_000n,
      verifyPayment: async (h) => {
        await new Promise((r) => setTimeout(r, 40));
        return h === raceTx
          ? { ok: true, status: "SUCCESS", ledger: 99, paidStroops: 10_000_000n, hasSubcardEvent: true }
          : { ok: false, status: "NOT_FOUND" };
      },
    });
    const raceServer = http.createServer(async (req, res) => {
      await raceGuard(req, res, () => {
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true }));
      });
    });
    await new Promise((resolve) => raceServer.listen(0, "127.0.0.1", resolve));
    const raceUrl = `http://127.0.0.1:${raceServer.address().port}/race`;
    try {
      const [a, b] = await Promise.all([
        fetch(raceUrl, { headers: { "X-Payment-Tx": raceTx } }),
        fetch(raceUrl, { headers: { "X-Payment-Tx": raceTx } }),
      ]);
      const statuses = [a.status, b.status].sort();
      assert.deepEqual(statuses, [200, 409]);
    } finally {
      raceServer.close();
    }

    // 7) Persisted anti-replay survives fresh middleware instance reload
    const reloadedGuard = createBellX402Middleware({
      payTo: merchant,
      amountStroops: 10_000_000n,
      persistFile,
      verifyPayment: mockVerify,
    });
    assert.equal(reloadedGuard.usedTxs.has(goodTx), true);
  } finally {
    server.close();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Real XDR payment verification & WWW-Authenticate header parsing", () => {
  const buyer = Keypair.random();
  const merchant = Keypair.random();
  const stranger = Keypair.random();

  const tx = new TransactionBuilder(new Account(buyer.publicKey(), "1"), {
    fee: "100",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: merchant.publicKey(),
        asset: Asset.native(),
        amount: "1.2500000",
      }),
    )
    .setTimeout(30)
    .build();
  const envelopeXdr = tx.toXDR();

  const okRes = extractPaidStroopsFromTx({ envelopeXdr }, merchant.publicKey(), {
    asset: "XLM",
    networkPassphrase: Networks.TESTNET,
  });
  assert.equal(okRes.totalPaid, 12_500_000n);

  const wrongDest = extractPaidStroopsFromTx({ envelopeXdr }, stranger.publicKey(), {
    asset: "XLM",
    networkPassphrase: Networks.TESTNET,
  });
  assert.equal(wrongDest.totalPaid, 0n);

  const parsedHeader = parseX402Challenge(
    402,
    new Headers({
      "www-authenticate": `x402 realm="intel", network="stellar-testnet", payTo="${merchant.publicKey()}", amount="10000000"`,
    }),
    null,
  );
  assert.equal(parsedHeader.payTo, merchant.publicKey());
  assert.equal(parsedHeader.amountStroops, "10000000");
  assert.equal(parsedHeader.asset, "XLM");
});

test("Audit regressions: CAP-67 no double-count, subcard binding, cross-network, timeout/redirect, threshold, strict ints, USDC cap", async () => {
  const buyer = Keypair.random();
  const merchant = Keypair.random();
  const owner = Keypair.random();
  const agent = Keypair.random();
  const walletId = "CDKJLBESP3BZFXWAP4TWW3UBFX2VOWE7GSM6BM2N2F2Y44ZXGOJAQB7K";
  const fakeWalletId = "CCFLU4YXKQ3C7ZPKJOAFTMRD4P7BQCIKOCOIJ73KI6OXTRTDEKDMXZYE";
  const nativeSacId = Asset.native().contractId(Networks.TESTNET);

  const mkI128 = (v) =>
    xdr.ScVal.scvI128(
      new xdr.Int128Parts({
        hi: xdr.Int64.fromString((v >> 64n).toString()),
        lo: xdr.Uint64.fromString((v & ((1n << 64n) - 1n)).toString()),
      }),
    );

  const mkContractEvent = (contractId, topics, data) => ({
    type: { name: "contract" },
    contractId: { value: StrKey.decodeContract(contractId) },
    body: { v0: { topics, data } },
  });

  // 1) CAP-67: classic 0.50 XLM payment + emitted 0.50 XLM SAC transfer event MUST NOT sum to 1.00 XLM
  const classicTx = new TransactionBuilder(new Account(buyer.publicKey(), "1"), {
    fee: "100",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: merchant.publicKey(),
        asset: Asset.native(),
        amount: "0.5000000",
      }),
    )
    .setTimeout(30)
    .build();
  const cap67Events = [
    mkContractEvent(
      nativeSacId,
      [
        xdr.ScVal.scvSymbol("transfer"),
        Address.fromString(buyer.publicKey()).toScVal(),
        Address.fromString(merchant.publicKey()).toScVal(),
        xdr.ScVal.scvString("native"),
      ],
      mkI128(5_000_000n),
    ),
  ];
  const cap67Res = extractPaidStroopsFromTx(
    { envelopeXdr: classicTx.toXDR(), events: { contractEventsXdr: [cap67Events] } },
    merchant.publicKey(),
    { asset: "XLM", networkPassphrase: Networks.TESTNET },
  );
  assert.equal(cap67Res.classicPaid, 5_000_000n);
  assert.equal(cap67Res.eventPaid, 5_000_000n);
  assert.equal(cap67Res.totalPaid, 5_000_000n, "CAP-67 must never double-count classic + SAC event");

  // 2) Sub-Card binding: spoofed `subcard_paid` from fakeWalletId MUST NOT claim buyer's SAC transfer
  const spoofEvents = [
    mkContractEvent(
      nativeSacId,
      [
        xdr.ScVal.scvSymbol("transfer"),
        Address.fromString(buyer.publicKey()).toScVal(),
        Address.fromString(merchant.publicKey()).toScVal(),
      ],
      mkI128(10_000_000n),
    ),
    mkContractEvent(
      fakeWalletId,
      [xdr.ScVal.scvSymbol("subcard_paid")],
      xdr.ScVal.scvVec([
        Address.fromString(agent.publicKey()).toScVal(),
        Address.fromString(merchant.publicKey()).toScVal(),
        xdr.ScVal.scvU32(2),
        mkI128(10_000_000n),
      ]),
    ),
  ];
  const spoofRes = extractPaidStroopsFromTx(
    { events: { contractEventsXdr: [spoofEvents] } },
    merchant.publicKey(),
    { asset: "XLM", networkPassphrase: Networks.TESTNET },
  );
  assert.equal(spoofRes.totalPaid, 10_000_000n);
  assert.equal(spoofRes.subcardPaidStroops, 0n);
  assert.equal(spoofRes.hasSubcardEvent, false);

  // Legitimate `subcard_paid` from walletId matching SAC `transfer.from === walletId` succeeds
  const legitEvents = [
    mkContractEvent(
      nativeSacId,
      [
        xdr.ScVal.scvSymbol("transfer"),
        Address.fromString(walletId).toScVal(),
        Address.fromString(merchant.publicKey()).toScVal(),
      ],
      mkI128(10_000_000n),
    ),
    mkContractEvent(
      walletId,
      [xdr.ScVal.scvSymbol("subcard_paid")],
      xdr.ScVal.scvVec([
        Address.fromString(agent.publicKey()).toScVal(),
        Address.fromString(merchant.publicKey()).toScVal(),
        xdr.ScVal.scvU32(2),
        mkI128(10_000_000n),
      ]),
    ),
  ];
  const legitRes = extractPaidStroopsFromTx(
    { events: { contractEventsXdr: [legitEvents] } },
    merchant.publicKey(),
    { asset: "XLM", networkPassphrase: Networks.TESTNET, allowedWalletIds: [walletId] },
  );
  assert.equal(legitRes.subcardPaidStroops, 10_000_000n);
  assert.equal(legitRes.hasSubcardEvent, true);

  // 3) Middleware fails fast when asset !== XLM and assetContractId is missing
  assert.throws(
    () =>
      createBellX402Middleware({
        payTo: merchant.publicKey(),
        amountStroops: 10_000_000n,
        asset: "USDC",
      }),
    /assetContractId is required/,
  );

  // 4) Cross-network invoice rejection + fresh AbortSignal & redirect:"error" on retry
  assert.equal(normalizeX402Network("stellar-testnet"), "testnet");
  assert.equal(normalizeX402Network("stellar-public"), "mainnet");
  assert.equal(normalizeX402Network("solana-mainnet"), null);

  let paidOnBadNet = false;
  const badNetClient = makeMockServerClient({
    agentKp: agent,
    ownerPub: owner.publicKey(),
    merchantPub: merchant.publicKey(),
    onSubmit: async () => {
      paidOnBadNet = true;
      return { txHash: makeFakeTxHash("9"), ledger: 1 };
    },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          x402Version: 1,
          accepts: [
            {
              scheme: "stellar-subcard-x402",
              network: "stellar-mainnet",
              asset: "XLM",
              amountStroops: "1000000",
              payTo: merchant.publicKey(),
            },
          ],
        }),
        { status: 402, headers: { "content-type": "application/json" } },
      ),
  });
  await assert.rejects(
    () => badNetClient.fetchX402({ url: "http://169.254.169.254/latest/meta-data/", autoPay: false }),
    /SSRF_BLOCK/,
  );
  await assert.rejects(
    () => badNetClient.fetchX402({ url: "https://example.com/paid", autoPay: true }),
    /NETWORK_MISMATCH/,
  );
  assert.equal(paidOnBadNet, false);

  const seenInits = [];
  const goodNetClient = makeMockServerClient({
    agentKp: agent,
    ownerPub: owner.publicKey(),
    merchantPub: merchant.publicKey(),
    onSubmit: async () => ({ txHash: makeFakeTxHash("8"), ledger: 2 }),
    fetchImpl: async (_url, init) => {
      seenInits.push(init);
      if (seenInits.length === 1) {
        return new Response(
          JSON.stringify({
            x402Version: 1,
            accepts: [
              {
                scheme: "stellar-subcard-x402",
                network: "stellar-testnet",
                asset: "XLM",
                amountStroops: "1000000",
                payTo: merchant.publicKey(),
              },
            ],
          }),
          { status: 402, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });
  const okRetry = await goodNetClient.fetchX402({ url: "https://example.com/paid", autoPay: true });
  assert.equal(okRetry.status, 200);
  assert.equal(seenInits.length, 2);
  assert.notEqual(seenInits[0].signal, seenInits[1].signal, "retry must use a fresh AbortSignal");
  assert.equal(seenInits[1].redirect, "error", "retry carrying payment proof must block redirects");

  // 5) Multisig threshold > 1 rejected in Shield mode
  const cfgHigh = loadAgentConfig({
    BELL_AGENT_SECRET: agent.secret(),
    BELL_AGENT_MAX_PAY_XLM: "50",
  });
  assert.equal(cfgHigh.maxPayUsdcStroops, 10_000_000n, "USDC cap must default conservatively to 1.0 USDC");

  const multiRes = evaluatePreflightChecks({
    config: cfgHigh,
    merchant: merchant.publicKey(),
    assetIndex: 2,
    amountStroops: 1_000_000n,
    agentPublicKey: agent.publicKey(),
    vaultStatus: { owner: owner.publicKey(), mode: 1, phase: 0, threshold: 2, frozen: false, duress: false },
    subcard: { enabled: true, allowedRecipients: [merchant.publicKey()], remainingStroops: "50000000" },
  });
  assert.equal(multiRes.ok, false);
  assert.equal(multiRes.errors.some((e) => e.includes("MULTISIG_ACTIVE")), true);

  // 6) Strict integer parsing rejects hex/blank/zero
  assert.throws(() => parsePositiveStroops("0x10"), /Invalid/);
  assert.throws(() => parsePositiveStroops(""), /Invalid/);
  assert.throws(() => parsePositiveStroops("0"), /greater than 0/);
  assert.throws(
    () => loadAgentConfig({ BELL_AGENT_MAX_PAY_STROOPS: "0x10" }),
    /BELL_AGENT_MAX_PAY_STROOPS/,
  );
});

test("v1.1.0 Streamable HTTP (2025-03-26) MCP server & Origin guard + v4.7b subcard multisig compat", async () => {
  const agent = Keypair.random();
  const owner = Keypair.random();
  const merchant = Keypair.random();
  const mockClient = makeMockServerClient({
    agentKp: agent,
    ownerPub: owner.publicKey(),
    merchantPub: merchant.publicKey(),
  });
  const httpServer = createMcpHttpServer({
    clientFactory: () => mockClient,
    allowedOrigins: ["https://bell.astroteam.site", "http://127.0.0.1:8788"],
    authToken: "test-bearer-secret-token-2026",
  });
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const { port } = httpServer.address();
  const base = `http://127.0.0.1:${port}`;
  const authHdr = { authorization: `Bearer ${httpServer.authToken}` };
  try {
    // 1. Health endpoint
    const health = await fetch(`${base}/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.protocolVersion, "2025-03-26");
    assert.equal(health.authRequired, true);

    // 1b. Missing Bearer token rejected (401)
    const unauth = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    assert.equal(unauth.status, 401);

    // 2. Untrusted Origin rejected (403)
    const evil = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHdr, origin: "https://evil.example" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    assert.equal(evil.status, 403);

    // 2b. Wildcard port on 127.0.0.1 rejected (403)
    const wrongPort = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHdr, origin: "http://127.0.0.1:9999" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    assert.equal(wrongPort.status, 403);

    // 3. Initialize returns Mcp-Session-Id & Mcp-Protocol-Version
    const initRes = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHdr, origin: "http://127.0.0.1:8788" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-03-26", clientInfo: { name: "test", version: "1.0" } },
      }),
    });
    assert.equal(initRes.status, 200);
    assert.equal(initRes.headers.get("mcp-protocol-version"), "2025-03-26");
    const sid = initRes.headers.get("mcp-session-id");
    assert.ok(sid && sid.length > 8, "Mcp-Session-Id must be returned on initialize");
    const initJson = await initRes.json();
    assert.equal(initJson.result.protocolVersion, "2025-03-26");

    // 3b. Missing Mcp-Session-Id on non-initialize POST rejected (400)
    const noSid = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHdr },
      body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list" }),
    });
    assert.equal(noSid.status, 400);

    // 4. tools/list and bell_agent_mcp_config streamable-http
    const listRes = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHdr, "mcp-session-id": sid },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    }).then((r) => r.json());
    assert.ok(listRes.result.tools.some((t) => t.name === "bell_agent_mcp_config"));

    const cfgRes = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHdr, "mcp-session-id": sid },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "bell_agent_mcp_config",
          arguments: { transport: "streamable-http", http_url: "https://bell.astroteam.site/mcp" },
        },
      }),
    }).then((r) => r.json());
    const parsedCfg = JSON.parse(cfgRes.result.content[0].text);
    assert.equal(parsedCfg.transport, "streamable-http");
    assert.equal(parsedCfg.protocolVersion, "2025-03-26");
    assert.equal(parsedCfg.mcpServers["bell-agent-wallet"].url, "https://bell.astroteam.site/mcp");

    // 5. GET /mcp SSE stream emits ready event
    const sseAbort = new AbortController();
    const sseRes = await fetch(`${base}/mcp`, {
      headers: { accept: "text/event-stream", ...authHdr, "mcp-session-id": sid },
      signal: sseAbort.signal,
    });
    assert.equal(sseRes.status, 200);
    assert.ok(String(sseRes.headers.get("content-type")).includes("text/event-stream"));
    const reader = sseRes.body.getReader();
    const first = await reader.read();
    const chunk = new TextDecoder().decode(first.value);
    assert.ok(chunk.includes("event: ready") && chunk.includes(sid));
    sseAbort.abort();

    // 6. DELETE /mcp tears down session cleanly
    const delRes = await fetch(`${base}/mcp`, { method: "DELETE", headers: { ...authHdr, "mcp-session-id": sid } });
    assert.equal(delRes.status, 204);
    const delAgain = await fetch(`${base}/mcp`, { method: "DELETE", headers: { ...authHdr, "mcp-session-id": sid } });
    assert.equal(delAgain.status, 404);

    // 7. v4.7b pre-authorized Sub-Card with get_subcard_spent allows threshold >= 2
    const cfg = loadAgentConfig({ BELL_AGENT_SECRET: agent.secret(), BELL_AGENT_MAX_PAY_XLM: "5" });
    const v47Multi = evaluatePreflightChecks({
      config: cfg,
      merchant: merchant.publicKey(),
      assetIndex: 2,
      amountStroops: 1_000_000n,
      agentPublicKey: agent.publicKey(),
      vaultStatus: { owner: owner.publicKey(), mode: 1, phase: 0, threshold: 2, frozen: false, duress: false },
      subcard: {
        enabled: true,
        allowedRecipients: [merchant.publicKey()],
        remainingStroops: "50000000",
        assetSpentSource: "get_subcard_spent",
      },
    });
    assert.equal(v47Multi.ok, true, "v4.7b get_subcard_spent sub-cards must work under threshold >= 2");
  } finally {
    httpServer.closeAllConnections?.();
    await new Promise((resolve) => httpServer.close(resolve));
  }
});

test("ATP v2 tools: bell_escrow_status & bell_merchant_reputation exposed and structured", async () => {
  const { readEscrowRecord, readMerchantBond } = await import("../src/soroban-subcard.mjs");
  const { createMcpHandler } = await import("../src/mcp-server.mjs");
  const { handleMessage } = createMcpHandler({ env: {} });
  const listRes = await handleMessage({ jsonrpc: "2.0", id: 99, method: "tools/list" });
  const names = listRes.result.tools.map((t) => t.name);
  assert.ok(names.includes("bell_escrow_status"), "tools/list must include bell_escrow_status");
  assert.ok(names.includes("bell_merchant_reputation"), "tools/list must include bell_merchant_reputation");

  const merchant = Keypair.random().publicKey();
  const mockBondServer = {
    async simulateTransaction() {
      return {
        result: {
          retval: xdr.ScVal.scvMap([
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("disputed_count"), val: xdr.ScVal.scvU32(1) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("locked"), val: xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: xdr.Int64.fromString("0"), lo: xdr.Uint64.fromString("0") })) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("settled_count"), val: xdr.ScVal.scvU32(3) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("slashed_total"), val: xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: xdr.Int64.fromString("0"), lo: xdr.Uint64.fromString("24000000") })) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("staked"), val: xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: xdr.Int64.fromString("0"), lo: xdr.Uint64.fromString("26000000") })) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("total_volume"), val: xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: xdr.Int64.fromString("0"), lo: xdr.Uint64.fromString("60000000") })) }),
          ]),
        },
      };
    },
  };
  const rep = await readMerchantBond(merchant, null, { server: mockBondServer });
  assert.equal(rep.settledCount, 3);
  assert.equal(rep.disputedCount, 1);
  assert.equal(rep.reputationBps, 7500);
  assert.equal(rep.slashedTotalStroops, "24000000");

  const { Address } = await import("@stellar/stellar-sdk");
  const mockEscrowServer = {
    async simulateTransaction() {
      return {
        result: {
          retval: xdr.ScVal.scvMap([
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("agent"), val: Address.fromString(Keypair.random().publicKey()).toScVal() }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("amount"), val: xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: xdr.Int64.fromString("0"), lo: xdr.Uint64.fromString("20000000") })) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("bonded_instant"), val: xdr.ScVal.scvBool(true) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("id"), val: xdr.ScVal.scvU64(xdr.Uint64.fromString("1")) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("merchant"), val: Address.fromString(merchant).toScVal() }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("settle_after"), val: xdr.ScVal.scvU32(500) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("status"), val: xdr.ScVal.scvU32(3) }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("token"), val: Address.fromString(Keypair.random().publicKey()).toScVal() }),
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("vault"), val: Address.fromString(Keypair.random().publicKey()).toScVal() }),
          ]),
        },
      };
    },
  };
  const esc = await readEscrowRecord("1", { server: mockEscrowServer });
  assert.equal(esc.status, "DISPUTED");
  assert.equal(esc.bondedInstant, true);
  assert.equal(esc.amount, "2.00");
});

test("P0-C: IPv6 hex-normalized SSRF bypasses blocked & x402 invoice HMAC binding", async () => {
  const { assertSafePublicUrl } = await import("../src/soroban-subcard.mjs");
  const blockedUrls = [
    "http://[::ffff:127.0.0.1]/",
    "http://[::ffff:169.254.169.254]/latest/meta-data/",
    "http://[fe81::1]/",
    "http://[64:ff9b::127.0.0.1]/",
    "http://[::1]/",
    "http://[fc00::1]/",
    "http://198.18.0.1/",
    "http://192.0.2.1/",
  ];
  for (const u of blockedUrls) {
    await assert.rejects(() => assertSafePublicUrl(u), /SSRF_BLOCK/, `Expected SSRF_BLOCK for ${u}`);
  }

  // Invoice HMAC binding + replay protection
  const merchant = Keypair.random().publicKey();
  const tx1 = makeFakeTxHash("1");
  const tx2 = makeFakeTxHash("2");
  const guard = createBellX402Middleware({
    payTo: merchant,
    amountStroops: 10_000_000n,
    requireInvoiceBinding: true,
    verifyPayment: async (h) => ({ ok: true, status: "SUCCESS", ledger: 100, paidStroops: 10_000_000n, hasSubcardEvent: true, txHash: h }),
  });
  const srv = http.createServer(async (req, res) => {
    await guard(req, res, () => {
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${srv.address().port}/paid`;
  try {
    // 1) Initial 402 mints signed invoiceId
    const r402 = await fetch(url);
    assert.equal(r402.status, 402);
    const j402 = await r402.json();
    const inv = j402.accepts[0].invoiceId;
    assert.ok(inv && inv.split(".").length === 3, "402 must emit signed invoiceId");
    // 2) Missing invoice rejected when requireInvoiceBinding=true
    const rNoInv = await fetch(url, { headers: { "X-Payment-Tx": tx1 } });
    assert.equal(rNoInv.status, 402);
    // 3) Valid invoice + payment succeeds
    const rOk = await fetch(url, { headers: { "X-Payment-Tx": tx1, "X-Payment-Invoice": inv } });
    assert.equal(rOk.status, 200);
    // 4) Reusing the same invoiceId with a different tx is rejected
    const rReuse = await fetch(url, { headers: { "X-Payment-Tx": tx2, "X-Payment-Invoice": inv } });
    assert.equal(rReuse.status, 402);
  } finally {
    srv.close();
  }
});

test("v2.0.0: x402 V2 PAYMENT-REQUIRED / PAYMENT-SIGNATURE / PAYMENT-RESPONSE + CAIP-2", async () => {
  const merchant = Keypair.random().publicKey();
  const txHash = makeFakeTxHash("c");
  assert.equal(toCaip2Network("testnet"), "stellar:testnet");
  assert.equal(toCaip2Network("mainnet"), "stellar:pubnet");
  assert.equal(toCaip2Network("stellar:pubnet"), "stellar:pubnet");
  assert.ok(resolveTokenSac("USDC", Networks.TESTNET).startsWith("C"));

  const webHandler = bellX402Web({
    payTo: merchant,
    amountStroops: 1_000_000n,
    asset: "XLM",
    network: "stellar-testnet",
    verifyPayment: async (hash) => ({ ok: hash === txHash, ledger: 999, paidStroops: 1_000_000n }),
  })(async (_req, { receipt }) => Response.json({ ok: true, unlocked: true, tx: receipt.txHash }));

  // 1) Unpaid -> 402 with V2 PAYMENT-REQUIRED header
  const r1 = await webHandler(new Request("https://example.test/api/data"));
  assert.equal(r1.status, 402);
  const prB64 = r1.headers.get("payment-required");
  assert.ok(prB64);
  const prDecoded = JSON.parse(Buffer.from(prB64, "base64").toString("utf8"));
  assert.equal(prDecoded.x402Version, 2);
  assert.equal(prDecoded.accepts[0].network, "stellar:testnet");

  const parsedChallenge = parseX402Challenge(r1.status, r1.headers, await r1.json());
  assert.equal(parsedChallenge.x402Version, 2);
  assert.equal(parsedChallenge.network, "stellar:testnet");
  assert.ok(parsedChallenge.invoiceId);

  // 2) Paid with V2 PAYMENT-SIGNATURE -> 200 with PAYMENT-RESPONSE header
  const payHeaders = buildX402PaymentHeaders({
    txHash,
    payTo: merchant,
    amountStroops: "1000000",
    asset: "XLM",
    network: "testnet",
    invoiceId: parsedChallenge.invoiceId,
  });
  const r2 = await webHandler(new Request("https://example.test/api/data", { headers: payHeaders }));
  assert.equal(r2.status, 200);
  const prResB64 = r2.headers.get("payment-response");
  assert.ok(prResB64);
  const prRes = JSON.parse(Buffer.from(prResB64, "base64").toString("utf8"));
  assert.equal(prRes.success, true);
  assert.equal(prRes.txHash, txHash);
  const j2 = await r2.json();
  assert.equal(j2.unlocked, true);

  // 3) Replay same tx -> 409 Conflict
  const r3 = await webHandler(new Request("https://example.test/api/data", { headers: payHeaders }));
  assert.equal(r3.status, 409);
});

test("v2.0.0: paidTool() + withBellX402Mcp() (tools/list free, tools/call 402 -> 200)", async () => {
  const merchant = Keypair.random().publicKey();
  const txHash = makeFakeTxHash("d");
  const server = withBellX402Mcp({
    tools: [
      freeTool({ name: "ping_free", description: "Free health tool" }, async () => ({ pong: true })),
      paidTool(
        {
          name: "audit_paid",
          description: "Paid audit tool",
          price: "0.05",
          asset: "XLM",
          payTo: merchant,
          network: "testnet",
          verifyPayment: async (h) => ({ ok: h === txHash, ledger: 500, paidStroops: 500_000n }),
        },
        async (args, { receipt }) => ({ score: 95, target: args.target, txHash: receipt.txHash }),
      ),
    ],
  });

  // tools/list is free and includes _meta.x402 pricing
  const listRes = await server.handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.equal(listRes.httpStatus, 200);
  const paidDesc = listRes.body.result.tools.find((t) => t.name === "audit_paid");
  assert.equal(paidDesc._meta.x402.amountStroops, "500000");
  assert.equal(paidDesc._meta.x402.network, "stellar:testnet");

  // Unpaid tools/call -> HTTP 402 + PAYMENT-REQUIRED
  const unpaid = await server.handleRpc({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "audit_paid", arguments: { target: "CABC" } },
  });
  assert.equal(unpaid.httpStatus, 402);
  assert.ok(unpaid.headers["payment-required"]);
  assert.equal(unpaid.body.error.code, -32002);

  // Paid tools/call -> HTTP 200 + PAYMENT-RESPONSE
  const payHeaders = buildX402PaymentHeaders({
    txHash,
    payTo: merchant,
    amountStroops: "500000",
    asset: "XLM",
    network: "testnet",
  });
  const paid = await server.handleRpc(
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "audit_paid", arguments: { target: "CABC" } },
    },
    { "payment-signature": payHeaders["PAYMENT-SIGNATURE"] },
  );
  assert.equal(paid.httpStatus, 200);
  assert.ok(paid.headers["payment-response"]);
  const out = JSON.parse(paid.body.result.content[0].text);
  assert.equal(out.score, 95);
  assert.equal(out.txHash, txHash);
});

test("v2.0.0: extractEscrowOpenedFromTx parses esc_open ATP v2 event", () => {
  const escrowContract = "CDQH37F6UGZ3ZGKVRZVW7GP5RO4YYOUKW3HUEWCIO2UGNW7PISUVILMC";
  const vaultAddr = Keypair.random().publicKey();
  const agentAddr = Keypair.random().publicKey();
  const merchantAddr = Keypair.random().publicKey();
  const cidBuf = StrKey.decodeContract(escrowContract);
  const ev = {
    type: { name: "contract" },
    contractId: { value: cidBuf },
    body: {
      v0: {
        topics: [xdr.ScVal.scvSymbol("esc_open")],
        data: xdr.ScVal.scvVec([
          xdr.ScVal.scvU64(xdr.Uint64.fromString("7")),
          Address.fromString(vaultAddr).toScVal(),
          Address.fromString(agentAddr).toScVal(),
          Address.fromString(merchantAddr).toScVal(),
          xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: xdr.Int64.fromString("0"), lo: xdr.Uint64.fromString("1000000") })),
          xdr.ScVal.scvU32(1200),
          xdr.ScVal.scvU32(1),
          xdr.ScVal.scvBool(true),
        ]),
      },
    },
  };
  const matches = extractEscrowOpenedFromTx(
    { events: { contractEventsXdr: [[ev]] } },
    { escrowContract, merchant: merchantAddr, minAmountStroops: 1_000_000n },
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, "7");
  assert.equal(matches[0].bondedInstant, true);
  assert.equal(matches[0].amountStroops, "1000000");
});

test("v2.0.0: bell_market_search & bell_market_call enforce require_bonded and auto_pay", async () => {
  const agentKp = Keypair.random();
  const ownerPub = Keypair.random().publicKey();
  const merchantPub = Keypair.random().publicKey();
  const fakeTool = {
    id: "market-quote",
    name: "Stellar DEX Quote",
    endpoint: "https://example.test/402/demo/market-quote",
    method: "GET",
    priceDisplay: "0.01 XLM",
    payTo: merchantPub,
    reputation: { bonded: false, trustTier: "UNBONDED", reputationBps: 10000 },
  };
  const mockFetch = async (url) => {
    if (String(url).includes("/market/tools/market-quote")) {
      return Response.json({ ok: true, tool: fakeTool });
    }
    if (String(url).includes("/market/tools")) {
      return Response.json({ ok: true, tools: [fakeTool] });
    }
    return Response.json({ ok: true, bid: "0.111" });
  };
  const client = makeMockServerClient({ agentKp, ownerPub, merchantPub, fetchImpl: mockFetch });
  const handler = createMcpHandler({
    env: { BELL_NETWORK: "testnet", BELL_MARKETPLACE_URL: "https://example.test/402" },
    clientFactory: () => client,
    fetchImpl: mockFetch,
  });

  const searchRes = await handler.callTool("bell_market_search", { query: "quote" });
  const searchJson = JSON.parse(searchRes.content[0].text);
  assert.equal(searchJson.ok, true);
  assert.equal(searchJson.count, 1);

  const blockedRes = await handler.callTool("bell_market_call", {
    tool_id: "market-quote",
    require_bonded: true,
  });
  const blockedJson = JSON.parse(blockedRes.content[0].text);
  assert.equal(blockedRes.isError, true);
  assert.equal(blockedJson.code, "UNBONDED_MERCHANT");

  const okRes = await handler.callTool("bell_market_call", {
    tool_id: "market-quote",
    arguments: { base: "XLM" },
  });
  const okJson = JSON.parse(okRes.content[0].text);
  assert.equal(okJson.ok, true);
  assert.equal(okJson.data.bid, "0.111");
});
