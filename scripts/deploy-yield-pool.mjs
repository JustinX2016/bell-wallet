// Deploys live Bell Testnet Yield Pool (bell_yield_pool.wasm) and verifies live set_yield_adapter -> yield_deposit -> yield_recall on Protocol 30 Testnet
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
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
const RPC_URL = "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const CONTEXT = new TextEncoder().encode("bell-wallet-v2");
const ACT_SET_YIELD = 13;
const ACT_YIELD_DEPOSIT = 14;
const ASSET_XLM = 2;

const server = new rpc.Server(RPC_URL);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => createHash("sha256").update(b).digest();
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
const scI128 = (v) => {
  const n = BigInt(v);
  return xdr.ScVal.scvI128(new xdr.Int128Parts({
    hi: xdr.Int64.fromString((n >> 64n).toString()),
    lo: xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
};

async function fund(pub) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${pub}`);
  if (!r.ok) throw new Error(`Friendbot ${r.status}`);
  for (let i = 0; i < 15; i += 1) {
    try { await server.getAccount(pub); return; } catch { await sleep(1000); }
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

function loadDeployer() {
  if (process.env.STELLAR_DEPLOYER_SECRET) return Keypair.fromSecret(process.env.STELLAR_DEPLOYER_SECRET.trim());
  const p = path.join(os.homedir(), ".stellar-deployer", "deployer.json");
  if (existsSync(p)) {
    const d = JSON.parse(readFileSync(p, "utf8"));
    if (d.secret) return Keypair.fromSecret(d.secret);
  }
  return Keypair.random();
}

async function ensureFunded(pub) {
  try { await server.getAccount(pub); return; } catch {}
  await fund(pub);
}

async function main() {
  const dep = JSON.parse(readFileSync(path.join(root, "deployments.json"), "utf8"));
  const wasmPath = path.join(root, "target", "wasm32v1-none", "release", "bell_yield_pool.wasm");
  const wasm = readFileSync(wasmPath);
  console.log(`bell_yield_pool wasm=${wasm.length}B sha256=${sha256(wasm).toString("hex")}`);

  const owner = loadDeployer();
  console.log(`deployer=${owner.publicKey()}`);
  await ensureFunded(owner.publicKey());

  const { got: upGot } = await sendTx(owner, [Operation.uploadContractWasm({ wasm })], "upload_yield_pool_wasm");
  const poolHash = Buffer.from(scValToNative(upGot.returnValue ?? upGot.result?.retval));
  const { got: crGot } = await sendTx(owner, [
    Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: poolHash, salt: randomBytes(32) }),
  ], "deploy_bell_yield_pool");
  const rv = crGot.returnValue ?? crGot.result?.retval;
  const yieldPoolId = typeof scValToNative(rv) === "string" ? scValToNative(rv) : Address.fromScVal(rv).toString();
  console.log(`LIVE_YIELD_POOL_ID=${yieldPoolId}`);

  // Verify live end-to-end Bell Wallet -> Yield Pool deposit & recall!
  const { got: wCr } = await sendTx(owner, [
    Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: Buffer.from(dep.wasmHash, "hex"), salt: randomBytes(32) }),
  ], "deploy_yield_test_wallet");
  const wRv = wCr.returnValue ?? wCr.result?.retval;
  const testWalletId = typeof scValToNative(wRv) === "string" ? scValToNative(wRv) : Address.fromScVal(wRv).toString();
  const wc = new Contract(testWalletId);
  await sendTx(owner, [wc.call("init", scAddr(owner.publicKey()), scAddr(dep.circleUsdcSac), scAddr(dep.nativeSac))], "init_yield_test_wallet");
  await sendTx(owner, [wc.call("deposit", scAddr(owner.publicKey()), scU32(ASSET_XLM), scI128(100_000_000n))], "fund_yield_test_wallet");
  const pq = ml_dsa44.keygen(randomBytes(32));
  await sendTx(owner, [wc.call("enable_pq_shield", scBytes(pq.publicKey), scI128(50_000_000n), scU32(17280), scU32(90 * 17280), scU32(14 * 17280), scU32(90 * 17280), scU32(4))], "enable_shield_yield_test");

  const netId = sha256(Buffer.from(PASSPHRASE, "utf8"));
  const setMsg = Buffer.concat([netId, Buffer.from(testWalletId, "utf8"), u32be(ACT_SET_YIELD), u64be(0n), Buffer.from(yieldPoolId, "utf8")]);
  const setSig = ml_dsa44.sign(setMsg, pq.secretKey, { context: CONTEXT });
  const { hash: setHash } = await sendTx(owner, [wc.call("admin_exec", scU32(ACT_SET_YIELD), scBytes(Buffer.from(yieldPoolId, "utf8")), scBytes(setSig), xdr.ScVal.scvVoid())], "set_yield_adapter_live");

  const depAmt = 40_000_000n; // 4 XLM
  const depPayload = Buffer.concat([Buffer.from([ASSET_XLM]), i128be(depAmt)]);
  const depMsg = Buffer.concat([netId, Buffer.from(testWalletId, "utf8"), u32be(ACT_YIELD_DEPOSIT), u64be(1n), depPayload]);
  const depSig = ml_dsa44.sign(depMsg, pq.secretKey, { context: CONTEXT });
  const { hash: depHash } = await sendTx(owner, [wc.call("yield_deposit", scU32(ASSET_XLM), scI128(depAmt), scBytes(depSig))], "yield_deposit_4_xlm_live");

  const { hash: recHash } = await sendTx(owner, [wc.call("yield_recall", scU32(ASSET_XLM), scI128(depAmt), xdr.ScVal.scvVoid())], "yield_recall_4_xlm_live");

  // Save yieldPoolId into deployments.json & web/config.js
  dep.version = "3.0.0";
  dep.yieldPoolId = yieldPoolId;
  dep.yieldTxs = [
    { step: "set_yield_adapter_live", hash: setHash },
    { step: "yield_deposit_4_xlm_live", hash: depHash },
    { step: "yield_recall_4_xlm_live", hash: recHash },
  ];
  writeFileSync(path.join(root, "deployments.json"), JSON.stringify(dep, null, 2) + "\n");
  const webCfg = {
    rpc: dep.rpc,
    networkPassphrase: dep.networkPassphrase,
    walletId: dep.walletId,
    wasmHash: dep.wasmHash,
    yieldPoolId: dep.yieldPoolId,
    nativeSac: dep.nativeSac,
    circleUsdcSac: dep.circleUsdcSac,
    labeledTxs: dep.labeledTxs,
    yieldTxs: dep.yieldTxs,
  };
  writeFileSync(path.join(root, "web", "config.js"), `export const WALLET_CONFIG = ${JSON.stringify(webCfg, null, 2)};\n`);
  console.log(`YIELD_POOL_VERIFIED_OK yieldPoolId=${yieldPoolId} setTx=${setHash} depTx=${depHash} recTx=${recHash}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
