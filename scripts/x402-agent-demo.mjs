// Bell Wallet AI Agent x402 End-to-End Live Testnet Demo
// Demonstrates: HTTP 402 Challenge -> Bell Wallet Sub-Card Merchant Whitelist Payment (subcard_pay) -> HTTP 200 Receipt -> Anti-Replay 409 Proof
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API_BASE = process.env.BELL_API_BASE || "https://bell.astroteam.site";
const RPC_URL = "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const CONTEXT = new TextEncoder().encode("bell-wallet-v2");
const ACT_SET_SUBCARD = 12;
const ASSET_XLM = 2;

const dep = JSON.parse(readFileSync(path.join(root, "deployments.json"), "utf8"));
const server = new rpc.Server(RPC_URL);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => createHash("sha256").update(b).digest();
const u16be = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v, 0); return b; };
const u32be = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v, 0); return b; };
const u64be = (v) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v), 0); return b; };
const i128be = (v) => {
  let n = BigInt(v);
  const out = Buffer.alloc(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
};
const scAddr = (a) => Address.fromString(a).toScVal();
const scBytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
const scU32 = (v) => xdr.ScVal.scvU32(v);
const scBool = (v) => xdr.ScVal.scvBool(Boolean(v));
const scI128 = (v) => {
  const n = BigInt(v);
  return xdr.ScVal.scvI128(new xdr.Int128Parts({
    hi: xdr.Int64.fromString((n >> 64n).toString()),
    lo: xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
};

async function fund(kp) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error(`Friendbot ${r.status}`);
  for (let i = 0; i < 15; i += 1) {
    try { await server.getAccount(kp.publicKey()); return; } catch { await sleep(1000); }
  }
  throw new Error("Friendbot timeout");
}

async function sendTx(kp, ops, label) {
  const acc = await server.getAccount(kp.publicKey());
  const tb = new TransactionBuilder(acc, { fee: "35000000", networkPassphrase: PASSPHRASE });
  for (const op of ops) tb.addOperation(op);
  const built = tb.setTimeout(180).build();
  const sim = await server.simulateTransaction(built);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${label}: ${sim.error}`);
  const prep = rpc.assembleTransaction(built, sim).build();
  prep.sign(kp);
  const sent = await server.sendTransaction(prep);
  if (sent.status === "ERROR") throw new Error(`${label}: RPC ERROR`);
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") { console.log(`tx [${label}] ${sent.hash}`); return { hash: sent.hash, got }; }
    if (got.status === "FAILED") throw new Error(`${label} FAILED (${sent.hash})`);
  }
  throw new Error(`${label} timeout`);
}

async function main() {
  console.log("=== 1. AI Agent calls Paid API without payment -> expects HTTP 402 ===");
  const r1 = await fetch(`${API_BASE}/api/x402/market-intel`);
  const d1 = await r1.json();
  if (r1.status !== 402) throw new Error(`Expected HTTP 402, got ${r1.status}`);
  const invoice = d1.accepts[0];
  console.log(`HTTP 402 received: pay ${invoice.amountDisplay} to merchant ${invoice.payTo}`);

  console.log("=== 2. Deploy fresh Bell Wallet & issue AI Agent Sub-Card whitelisted ONLY to x402 merchant ===");
  const owner = Keypair.random();
  const agent = Keypair.random();
  await Promise.all([fund(owner), fund(agent)]);

  const salt = randomBytes(32);
  const { got: createGot } = await sendTx(owner, [
    Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: Buffer.from(dep.wasmHash, "hex"), salt }),
  ], "deploy_agent_wallet");
  const rv = createGot.returnValue ?? (createGot.resultMetaXdr?.v4 ? createGot.resultMetaXdr.v4().sorobanMeta().returnValue() : createGot.resultMetaXdr.v3().sorobanMeta().returnValue());
  const walletId = Address.fromScVal(rv).toString();
  const c = new Contract(walletId);
  await sendTx(owner, [c.call("init", scAddr(owner.publicKey()), scAddr(dep.circleUsdcSac), scAddr(dep.nativeSac))], "init_wallet");
  await sendTx(owner, [c.call("deposit", scAddr(owner.publicKey()), scU32(ASSET_XLM), scI128(100_000_000n))], "deposit_10_xlm");

  const pq = ml_dsa44.keygen(randomBytes(32));
  await sendTx(owner, [c.call("enable_pq_shield", scBytes(pq.publicKey), scI128(50_000_000n), scU32(17280), scU32(90 * 17280), scU32(14 * 17280), scU32(90 * 17280), scU32(4))], "enable_pq_shield");

  const amount = BigInt(invoice.amountStroops);
  const subLimit = amount * 2n; // 2 XLM cap
  const hb = Buffer.from(agent.publicKey(), "utf8");
  const mb = Buffer.from(invoice.payTo, "utf8");
  const subPayload = Buffer.concat([u16be(hb.length), hb, i128be(subLimit), u32be(17280), Buffer.from([1]), u16be(1), u16be(mb.length), mb]);
  const msg = Buffer.concat([sha256(Buffer.from(PASSPHRASE, "utf8")), Buffer.from(walletId, "utf8"), u32be(ACT_SET_SUBCARD), u64be(0n), subPayload]);
  const sig = ml_dsa44.sign(msg, pq.secretKey, { context: CONTEXT });
  await sendTx(owner, [c.call("set_subcard", scAddr(agent.publicKey()), scI128(subLimit), scU32(17280), xdr.ScVal.scvVec([scAddr(invoice.payTo)]), scBool(true), scBytes(sig))], "issue_x402_subcard");

  console.log("=== 3. AI Agent settles HTTP 402 invoice autonomously via subcard_pay ===");
  const { hash: payHash } = await sendTx(agent, [c.call("subcard_pay", scAddr(agent.publicKey()), scAddr(invoice.payTo), scU32(ASSET_XLM), scI128(amount))], "agent_x402_subcard_pay");

  console.log("=== 4. AI Agent retries Paid API with X-Payment-Tx -> expects HTTP 200 + Intel ===");
  const r2 = await fetch(`${API_BASE}/api/x402/market-intel`, { headers: { "x-payment-tx": payHash } });
  const d2 = await r2.json();
  if (r2.status !== 200 || !d2.paid) throw new Error(`Expected HTTP 200 paid, got ${r2.status}: ${JSON.stringify(d2)}`);
  console.log("HTTP 200 PAID RECEIPT:", JSON.stringify({ txHash: d2.receipt.txHash, ledger: d2.receipt.ledger, xlmUsd: d2.intelligence.oracle.xlmUsd, pegStatus: d2.intelligence.oracle.pegStatus }));

  console.log("=== 5. Anti-Replay Check: reusing same TX hash -> expects HTTP 409 ===");
  const r3 = await fetch(`${API_BASE}/api/x402/market-intel`, { headers: { "x-payment-tx": payHash } });
  if (r3.status !== 409) throw new Error(`Expected HTTP 409 anti-replay, got ${r3.status}`);
  console.log("HTTP 409 ANTI-REPLAY PASS!");
  console.log(`X402_E2E_SUCCESS wallet=${walletId} payTx=${payHash}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
