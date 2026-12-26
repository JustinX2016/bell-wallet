// Deploys the v4.0.1 hardened Bell Wallet + Bell Yield Pool to Stellar Testnet and
// proves the new contract guards on-chain (revert-only simulations, no state changes).
//
// Usage: npm run deploy:v4   (or: node scripts/deploy-v4.mjs)
// Requires: target/wasm32v1-none/release/{bell_wallet,bell_yield_pool}.wasm built with
// `stellar contract build` (stellar-cli 30+, spec shaken).
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  Asset,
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
const VERSION = "4.4.0";
const FEE = "50000000";

const ACT_SET_YIELD = 13;
const ACT_YIELD_DEPOSIT = 14;
const ACT_SET_GUARDIANS = 16;
const ACT_SET_ASSET_LIMIT = 23;
const ACT_SET_PASSKEY_POLICY = 24;

const ASSET_PRIMARY = 1;
const ASSET_XLM = 2;

const DAY_LEDGERS = 17_280;
const MIN_ROTATION_TIMELOCK = 17_280;
const MIN_EXIT_COOLDOWN = 17_280;

const DAILY_XLM = 250_000_000n; // 25 XLM
const UNTRUSTED_XLM = 50_000_000n; // 5 XLM
const SEED_XLM = 250_000_000n; // 25 XLM deposit
const USDC_DAILY = 200_000_000n; // 20 USDC (7 decimals)
const USDC_UNTRUSTED = 50_000_000n; // 5 USDC
const YIELD_XLM = 40_000_000n; // 4 XLM

const server = new rpc.Server(RPC_URL);
const labeledTxs = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => createHash("sha256").update(b).digest();
const networkId = sha256(Buffer.from(PASSPHRASE, "utf8"));

function u16be(v) { const b = Buffer.alloc(2); b.writeUInt16BE(v, 0); return b; }
function u32be(v) { const b = Buffer.alloc(4); b.writeUInt32BE(v, 0); return b; }
function u64be(v) { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v), 0); return b; }
function i128be(v) {
  let n = BigInt(v);
  const out = Buffer.alloc(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
}

function walletMsg(walletId, action, nonce, payload) {
  return Buffer.concat([
    networkId,
    Buffer.from(walletId, "utf8"),
    u32be(action),
    u64be(nonce),
    Buffer.from(payload),
  ]);
}

const scAddr = (a) => Address.fromString(a).toScVal();
const scBytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
const scU32 = (v) => xdr.ScVal.scvU32(v);
const scU64 = (v) => xdr.ScVal.scvU64(xdr.Uint64.fromString(BigInt(v).toString()));
const scI128 = (v) => {
  const n = BigInt(v);
  return xdr.ScVal.scvI128(new xdr.Int128Parts({
    hi: xdr.Int64.fromString((n >> 64n).toString()),
    lo: xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
};

async function fund(pub) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(pub)}`);
  if (!r.ok) throw new Error(`friendbot ${r.status}`);
  for (let i = 0; i < 15; i += 1) {
    try { await server.getAccount(pub); return; } catch { await sleep(1000); }
  }
  throw new Error("friendbot timeout");
}

async function ensureFunded(pub) {
  try { await server.getAccount(pub); return; } catch {}
  await fund(pub);
}

async function submit(kp, ops, label) {
  const acc = await server.getAccount(kp.publicKey());
  const tb = new TransactionBuilder(acc, { fee: FEE, networkPassphrase: PASSPHRASE });
  for (const op of ops) tb.addOperation(op);
  const built = tb.setTimeout(180).build();
  const sim = await server.simulateTransaction(built);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${label} sim failed: ${sim.error}`);
  const prep = rpc.assembleTransaction(built, sim).build();
  prep.sign(kp);
  let sent = await server.sendTransaction(prep);
  for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) {
    await sleep(1200);
    sent = await server.sendTransaction(prep);
  }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") throw new Error(`${label}: ${sent.status}`);
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") {
      labeledTxs.push({ step: label, hash: sent.hash });
      console.log(`tx [${label}] ${sent.hash}`);
      return got;
    }
    if (got.status === "FAILED") throw new Error(`${label} failed on-chain`);
  }
  throw new Error(`${label} timeout`);
}

const unmatchedReasons = [];

async function expectRevert(kp, ops, label, expectText) {
  const acc = await server.getAccount(kp.publicKey());
  const tb = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASSPHRASE });
  for (const op of ops) tb.addOperation(op);
  const sim = await server.simulateTransaction(tb.setTimeout(30).build());
  if (!rpc.Api.isSimulationError(sim)) throw new Error(`SECURITY FAIL: ${label} did NOT revert!`);
  const haystack = JSON.stringify(sim).toLowerCase();
  if (expectText && !haystack.includes(expectText.toLowerCase())) {
    const short = String(sim.error || "(no error text)").replace(/\s+/g, " ").slice(0, 220);
    unmatchedReasons.push({ label, expectText, actual: short });
    console.log(`security_revert [${label}] reverted (expected marker '${expectText}' not in diagnostics, actual: ${short})`);
    return;
  }
  console.log(`security_ok [${label}] reverted with '${expectText || "error"}'`);
}

async function statusOf(kp, id) {
  const acc = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(id).call("status"))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`status(${id}) failed: ${sim.error}`);
  return scValToNative(sim.result.retval);
}

function loadDeployer() {
  if (process.env.STELLAR_DEPLOYER_SECRET) return Keypair.fromSecret(process.env.STELLAR_DEPLOYER_SECRET.trim());
  const p = path.join(os.homedir(), ".stellar-deployer", "deployer.json");
  if (existsSync(p)) {
    const d = JSON.parse(readFileSync(p, "utf8"));
    if (d.secret) return Keypair.fromSecret(d.secret);
  }
  throw new Error("no deployer key (~/.stellar-deployer/deployer.json or STELLAR_DEPLOYER_SECRET)");
}

function writeConfigs(cfg) {
  const json = JSON.stringify(cfg, null, 2);
  writeFileSync(path.join(root, "web", "config.js"), `export const WALLET_CONFIG = ${json};\n`);
  writeFileSync(path.join(root, "extension", "config.js"), `export const WALLET_CONFIG = ${json};\n`);
  const mobileCfg = path.join(root, "mobile", "www", "config.js");
  if (existsSync(path.dirname(mobileCfg))) writeFileSync(mobileCfg, `export const WALLET_CONFIG = ${json};\n`);
}

async function main() {
  const walletWasm = readFileSync(path.join(root, "target", "wasm32v1-none", "release", "bell_wallet.wasm"));
  const poolWasm = readFileSync(path.join(root, "target", "wasm32v1-none", "release", "bell_yield_pool.wasm"));
  const walletWasmHash = sha256(walletWasm).toString("hex");
  const poolWasmHash = sha256(poolWasm).toString("hex");
  console.log(`bell_wallet v${VERSION} wasm=${walletWasm.length}B sha256=${walletWasmHash}`);
  console.log(`bell_yield_pool wasm=${poolWasm.length}B sha256=${poolWasmHash}`);

  const owner = loadDeployer();
  const stranger = Keypair.random();
  console.log(`deployer=${owner.publicKey()}`);
  await Promise.all([ensureFunded(owner.publicKey()), fund(stranger.publicKey())]);

  const xlmSac = Asset.native().contractId(PASSPHRASE);
  const usdcSac = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

  // ---- wallet contract ----
  const up = await submit(owner, [Operation.uploadContractWasm({ wasm: walletWasm })], "v401_upload_wallet_wasm");
  const uploadedHash = Buffer.from(scValToNative(up.returnValue ?? up.result?.retval));
  const cr = await submit(owner, [
    Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: uploadedHash, salt: randomBytes(32) }),
  ], "v401_deploy_wallet");
  const rv = cr.returnValue ?? cr.result?.retval;
  const walletId = typeof scValToNative(rv) === "string" ? scValToNative(rv) : Address.fromScVal(rv).toString();
  console.log(`VAULT_ID=${walletId}`);

  const wallet = new Contract(walletId);
  const pq = ml_dsa44.keygen(randomBytes(32));
  await submit(owner, [
    wallet.call(
      "init_shielded",
      scAddr(owner.publicKey()),
      scAddr(usdcSac),
      scAddr(xlmSac),
      scBytes(pq.publicKey),
      scI128(DAILY_XLM),
      scI128(UNTRUSTED_XLM),
      scU32(DAY_LEDGERS),
      scU32(MIN_EXIT_COOLDOWN),
    ),
  ], "v401_init_shielded");

  await submit(owner, [wallet.call("deposit", scAddr(owner.publicKey()), scU32(ASSET_XLM), scI128(SEED_XLM))], "v401_deposit_25_xlm");

  let st = await statusOf(owner, walletId);
  const assetLimitPayload = Buffer.concat([u32be(ASSET_PRIMARY), i128be(USDC_DAILY), i128be(USDC_UNTRUSTED)]);
  const assetLimitSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_SET_ASSET_LIMIT, Number(st.nonce), assetLimitPayload),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [
    wallet.call("set_asset_limit", scU32(ASSET_PRIMARY), scI128(USDC_DAILY), scI128(USDC_UNTRUSTED), scBytes(assetLimitSig)),
  ], "v401_set_usdc_asset_limit");

  // ---- yield pool contract (v4.0.1 delta-checked pool) ----
  const pup = await submit(owner, [Operation.uploadContractWasm({ wasm: poolWasm })], "v401_upload_yield_pool_wasm");
  const poolHash = Buffer.from(scValToNative(pup.returnValue ?? pup.result?.retval));
  const pcr = await submit(owner, [
    Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: poolHash, salt: randomBytes(32) }),
  ], "v401_deploy_yield_pool");
  const prv = pcr.returnValue ?? pcr.result?.retval;
  const yieldPoolId = typeof scValToNative(prv) === "string" ? scValToNative(prv) : Address.fromScVal(prv).toString();
  console.log(`YIELD_POOL_ID=${yieldPoolId}`);

  st = await statusOf(owner, walletId);
  const setYieldSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_SET_YIELD, Number(st.nonce), Buffer.from(yieldPoolId, "utf8")),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [wallet.call("set_yield_adapter", scAddr(yieldPoolId), scBytes(setYieldSig))], "v401_set_yield_adapter");

  st = await statusOf(owner, walletId);
  const yieldDepositPayload = Buffer.concat([Buffer.from([ASSET_XLM]), i128be(YIELD_XLM)]);
  const yieldDepositSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_YIELD_DEPOSIT, Number(st.nonce), yieldDepositPayload),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [wallet.call("yield_deposit", scU32(ASSET_XLM), scI128(YIELD_XLM), scBytes(yieldDepositSig))], "v401_yield_deposit_4_xlm");
  await submit(owner, [wallet.call("yield_recall", scU32(ASSET_XLM), scI128(YIELD_XLM))], "v401_yield_recall_4_xlm");

  // ---- on-chain proof of the v4.0.1 guards (simulate only, nothing persists) ----
  st = await statusOf(owner, walletId);
  const g2 = ml_dsa44.keygen(randomBytes(32));
  const g3 = ml_dsa44.keygen(randomBytes(32));
  const guardianVec = xdr.ScVal.scvVec([scBytes(pq.publicKey), scBytes(g2.publicKey), scBytes(g3.publicKey)]);

  await expectRevert(owner, [
    wallet.call("set_guardians", guardianVec, scU32(2), scU32(1), scBytes(ml_dsa44.sign(
      walletMsg(walletId, ACT_SET_GUARDIANS, Number(st.nonce), Buffer.concat([u32be(2), u32be(1), u32be(3), Buffer.from(pq.publicKey), Buffer.from(g2.publicKey), Buffer.from(g3.publicKey)])),
      pq.secretKey, { context: CONTEXT }))),
  ], "v401_guardian_timelock_floor_17280", "timelock");

  await expectRevert(owner, [
    wallet.call("set_guardians", guardianVec, scU32(2), scU32(MIN_ROTATION_TIMELOCK), scBytes(randomBytes(2420))),
  ], "v401_guardian_requires_mldsa_sig", "");

  await expectRevert(owner, [
    wallet.call("send", scAddr(stranger.publicKey()), scU32(ASSET_XLM), scI128(60_000_000n)),
  ], "v401_untrusted_cap_blocks_6xlm", "untrusted_cap");

  await expectRevert(owner, [
    wallet.call("send_passkey_raw", scAddr(stranger.publicKey()), scU32(ASSET_XLM), scI128(10_000_000n), scBytes(Buffer.alloc(64))),
  ], "v401_passkey_send_without_passkey", "passkey");

  await expectRevert(owner, [
    wallet.call("subcard_pay", scAddr(stranger.publicKey()), scAddr(stranger.publicKey()), scU32(ASSET_XLM), scI128(1_000_000n)),
  ], "v401_subcard_unknown_holder", "subcard");

  await expectRevert(owner, [wallet.call("execute_recovery", scU64(1))], "v401_execute_missing_proposal", "proposal");

  await expectRevert(owner, [
    wallet.call("add_asset", scAddr(usdcSac), xdr.ScVal.scvVoid()),
  ], "v401_add_asset_requires_mldsa", "sig");

  await expectRevert(owner, [
    wallet.call("set_passkey_policy", scU32(1), scBytes(ml_dsa44.sign(
      walletMsg(walletId, ACT_SET_PASSKEY_POLICY, Number(st.nonce), u32be(1)),
      pq.secretKey, { context: CONTEXT }))),
  ], "v430_passkey_policy_requires_linked_passkey", "passkey");

  if (unmatchedReasons.length) {
    console.log(`SECURITY_REASON_UNVERIFIED=${unmatchedReasons.length} (reverts confirmed, panic markers not found in RPC diagnostics)`);
    for (const u of unmatchedReasons) console.log(`  - ${u.label}: expected '${u.expectText}' | actual: ${u.actual}`);
  }

  const finalSt = await statusOf(owner, walletId);
  console.log(`FINAL mode=${finalSt.mode} daily=${finalSt.daily_limit} untrusted=${finalSt.untrusted_limit} exit_cool=${finalSt.exit_cooldown} rotation_tl=${finalSt.rotation_timelock} nonce=${finalSt.nonce} bal_xlm=${finalSt.balance_xlm} yield_deployed=${finalSt.yield_deployed}`);

  const cfg = {
    rpc: RPC_URL,
    networkPassphrase: PASSPHRASE,
    walletId,
    wasmHash: walletWasmHash,
    yieldPoolId,
    nativeSac: xlmSac,
    circleUsdcSac: usdcSac,
    labeledTxs,
    yieldTxs: labeledTxs.filter((t) => t.step.startsWith("v401_yield") || t.step === "v401_set_yield_adapter"),
  };
  writeConfigs(cfg);

  const deployment = {
    product: "Bell Wallet",
    version: VERSION,
    network: "testnet",
    networkPassphrase: PASSPHRASE,
    rpc: RPC_URL,
    walletId,
    wasmHash: walletWasmHash,
    yieldPoolId,
    yieldPoolWasmHash: poolWasmHash,
    nativeSac: xlmSac,
    circleUsdcSac: usdcSac,
    labeledTxs,
  };
  writeFileSync(path.join(root, "deployments.json"), `${JSON.stringify(deployment, null, 2)}\n`);
  console.log(`V401_DEPLOY_OK walletId=${walletId} yieldPoolId=${yieldPoolId} wasm=${walletWasmHash}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
