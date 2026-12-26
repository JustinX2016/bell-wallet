import { createHash, generateKeyPairSync, randomBytes, sign as nodeSign } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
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
const FEE = "40000000";

const ACT_UNFREEZE = 6;
const ACT_INSTANT_EXIT = 7;
const ACT_SET_SUBCARD = 12;
const ACT_ROTATE_OWNER = 15;
const ACT_SET_GUARDIANS = 16;
const ACT_APPROVE_REC = 17;
const ACT_SET_TRUSTED = 18;
const ACT_SET_UNTRUSTED_CAP = 19;
const ACT_PASSKEY_SEND = 21;
const ASSET_XLM = 2;

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_HALF_N = P256_N >> 1n;

const server = new rpc.Server(RPC_URL);
const labeledTxs = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => createHash("sha256").update(b).digest();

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
  return Buffer.concat([sha256(Buffer.from(PASSPHRASE, "utf8")), Buffer.from(walletId, "utf8"), u32be(action), u64be(nonce), Buffer.from(payload)]);
}
function sendPayload(asset, amount, to) {
  return Buffer.concat([Buffer.from([asset]), i128be(amount), Buffer.from(to, "utf8")]);
}
function subcardPayload(holder, limit, win, enabled, recipients) {
  const hb = Buffer.from(holder, "utf8");
  const parts = [u16be(hb.length), hb, i128be(limit), u32be(win), Buffer.from([enabled ? 1 : 0]), u16be(recipients.length)];
  for (const r of recipients) { const rb = Buffer.from(r, "utf8"); parts.push(u16be(rb.length), rb); }
  return Buffer.concat(parts);
}
function guardiansPayload(keys, th, tl) {
  return Buffer.concat([u32be(th), u32be(tl), u32be(keys.length), ...keys.map((k) => Buffer.from(k))]);
}
function normalizeLowS(sig64) {
  const r = sig64.subarray(0, 32);
  let s = BigInt("0x" + sig64.subarray(32, 64).toString("hex"));
  if (s > P256_HALF_N) s = P256_N - s;
  return Buffer.concat([r, Buffer.from(s.toString(16).padStart(64, "0"), "hex")]);
}
function makePasskey() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const spki = publicKey.export({ type: "spki", format: "der" });
  return { pk65: spki.subarray(spki.length - 65), privateKey };
}

const scAddr = (a) => Address.fromString(a).toScVal();
const scBytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
const scU32 = (v) => xdr.ScVal.scvU32(v);
const scU64 = (v) => xdr.ScVal.scvU64(xdr.Uint64.fromString(BigInt(v).toString()));
const scBool = (v) => xdr.ScVal.scvBool(Boolean(v));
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
  for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) { await sleep(1200); sent = await server.sendTransaction(prep); }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") throw new Error(`${label}: ${sent.status}`);
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") { labeledTxs.push({ step: label, hash: sent.hash }); console.log(`tx [${label}] ${sent.hash}`); return got; }
    if (got.status === "FAILED") throw new Error(`${label} failed on-chain`);
  }
  throw new Error(`${label} timeout`);
}

async function expectRevert(kp, ops, label) {
  const acc = await server.getAccount(kp.publicKey());
  const tb = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASSPHRASE });
  for (const op of ops) tb.addOperation(op);
  const sim = await server.simulateTransaction(tb.setTimeout(30).build());
  if (!rpc.Api.isSimulationError(sim)) throw new Error(`SECURITY FAIL: ${label} did NOT revert!`);
  console.log(`security_ok [${label}] reverted as expected`);
}

async function statusOf(kp, id) {
  const acc = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(id).call("status"))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error("status failed");
  return scValToNative(sim.result.retval);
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
  const wasm = readFileSync(path.join(root, "target", "wasm32v1-none", "release", "bell_wallet.wasm"));
  const wasmHashHex = sha256(wasm).toString("hex");
  console.log(`bell_wallet v2.0.0 wasm=${wasm.length}B sha256=${wasmHashHex}`);

  const owner = loadDeployer();
  console.log(`deployer=${owner.publicKey()}`);
  const friend = Keypair.random();
  const subAgent = Keypair.random();
  const newOwner = Keypair.random();
  await Promise.all([ensureFunded(owner.publicKey()), fund(friend.publicKey()), fund(subAgent.publicKey()), fund(newOwner.publicKey())]);

  const xlmSac = Asset.native().contractId(PASSPHRASE);
  const usdcSac = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

  const up = await submit(owner, [Operation.uploadContractWasm({ wasm })], "upload_wallet_v2_wasm");
  const uploadedHash = Buffer.from(scValToNative(up.returnValue ?? up.result?.retval));
  const cr = await submit(owner, [Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: uploadedHash, salt: randomBytes(32) })], "deploy_bell_wallet_v2");
  const rv = cr.returnValue ?? cr.result?.retval;
  const walletId = typeof scValToNative(rv) === "string" ? scValToNative(rv) : Address.fromScVal(rv).toString();
  console.log(`wallet v2 contract ${walletId}`);

  const wallet = new Contract(walletId);
  await submit(owner, [wallet.call("init", scAddr(owner.publicKey()), scAddr(usdcSac), scAddr(xlmSac))], "init_standard_v2");
  await submit(owner, [wallet.call("deposit", scAddr(owner.publicKey()), scU32(ASSET_XLM), scI128(35_0000000n))], "deposit_35_xlm");
  await submit(owner, [wallet.call("send", scAddr(friend.publicKey()), scU32(ASSET_XLM), scI128(3_0000000n))], "send_standard_mode");

  // Register Passkey + Upgrade to Quantum Shield v2
  const passkey = makePasskey();
  await submit(owner, [wallet.call("set_passkey", scBytes(passkey.pk65), xdr.ScVal.scvVoid())], "set_passkey_p256");
  const pq = ml_dsa44.keygen();
  await submit(owner, [wallet.call("enable_pq_shield", scBytes(pq.publicKey), scI128(8_0000000n), scU32(17280), scU32(90 * 17280), scU32(14 * 17280), scU32(90 * 17280), scU32(4))], "enable_pq_shield_v2");

  // Track A: Anti-Phishing untrusted cap (2 XLM) + Trusted Contact
  let st = await statusOf(owner, walletId);
  const capSig = ml_dsa44.sign(walletMsg(walletId, ACT_SET_UNTRUSTED_CAP, Number(st.nonce), i128be(2_0000000n)), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("set_untrusted_limit", scI128(2_0000000n), scBytes(capSig))], "set_untrusted_phishing_cap");
  await expectRevert(owner, [wallet.call("send", scAddr(friend.publicKey()), scU32(ASSET_XLM), scI128(3_0000000n))], "untrusted_send_above_cap");

  st = await statusOf(owner, walletId);
  const tPayload = Buffer.concat([Buffer.from(friend.publicKey(), "utf8"), Buffer.from([1])]);
  const tSig = ml_dsa44.sign(walletMsg(walletId, ACT_SET_TRUSTED, Number(st.nonce), tPayload), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("set_trusted_contact", scAddr(friend.publicKey()), scBool(true), scBytes(tSig))], "add_trusted_contact");

  // Passkey spend (3 XLM to trusted friend -> PASS + passive check-in!)
  st = await statusOf(owner, walletId);
  const spMsg = walletMsg(walletId, ACT_PASSKEY_SEND, Number(st.passkey_nonce), sendPayload(ASSET_XLM, 3_0000000n, friend.publicKey()));
  const spSig = normalizeLowS(nodeSign("sha256", spMsg, { key: passkey.privateKey, dsaEncoding: "ieee-p1363" }));
  await submit(owner, [wallet.call("send_passkey_raw", scAddr(friend.publicKey()), scU32(ASSET_XLM), scI128(3_0000000n), scBytes(spSig))], "send_passkey_passive_checkin");

  // Track C: Family / AI Agent Sub-Card + Kill-Switch
  st = await statusOf(owner, walletId);
  const scP = subcardPayload(subAgent.publicKey(), 2_0000000n, 12, true, [friend.publicKey()]);
  const scSig = ml_dsa44.sign(walletMsg(walletId, ACT_SET_SUBCARD, Number(st.nonce), scP), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("set_subcard", scAddr(subAgent.publicKey()), scI128(2_0000000n), scU32(12), xdr.ScVal.scvVec([scAddr(friend.publicKey())]), scBool(true), scBytes(scSig))], "set_subcard_ai_agent");
  await submit(subAgent, [wallet.call("subcard_pay", scAddr(subAgent.publicKey()), scAddr(friend.publicKey()), scU32(ASSET_XLM), scI128(1_0000000n))], "subcard_pay_approved");
  await expectRevert(subAgent, [wallet.call("subcard_pay", scAddr(subAgent.publicKey()), scAddr(newOwner.publicKey()), scU32(ASSET_XLM), scI128(5000000n))], "subcard_unapproved_merchant");
  await submit(owner, [wallet.call("revoke_subcard", scAddr(subAgent.publicKey()))], "revoke_subcard_killswitch");

  // Track B: Duress Lock blocks instant_exit_all (Security Audit check!) -> Unfreeze PQ -> Instant 2FA Exit -> Re-deposit -> 2-of-3 Social Recovery!
  await submit(owner, [wallet.call("duress_lock")], "duress_lock_alarm");
  st = await statusOf(owner, walletId);
  const blockedExit = ml_dsa44.sign(walletMsg(walletId, ACT_INSTANT_EXIT, Number(st.nonce), Buffer.from(owner.publicKey(), "utf8")), pq.secretKey, { context: CONTEXT });
  await expectRevert(owner, [wallet.call("instant_exit_all", scAddr(owner.publicKey()), scBytes(blockedExit))], "instant_exit_blocked_under_duress");

  const unfSig = ml_dsa44.sign(walletMsg(walletId, ACT_UNFREEZE, Number(st.nonce), Buffer.alloc(0)), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("unfreeze_pq", scBytes(unfSig))], "unfreeze_mldsa44");

  st = await statusOf(owner, walletId);
  const exitSig = ml_dsa44.sign(walletMsg(walletId, ACT_INSTANT_EXIT, Number(st.nonce), Buffer.from(owner.publicKey(), "utf8")), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("instant_exit_all", scAddr(owner.publicKey()), scBytes(exitSig))], "instant_exit_all_2fa_100pct");

  // Upgrade to 2-of-3 Social Recovery + Rotate Owner with timelock!
  const g2 = ml_dsa44.keygen();
  const g3 = ml_dsa44.keygen();
  const gKeys = [pq.publicKey, g2.publicKey, g3.publicKey];
  st = await statusOf(owner, walletId);
  const govSig = ml_dsa44.sign(walletMsg(walletId, ACT_SET_GUARDIANS, Number(st.nonce), guardiansPayload(gKeys, 2, 1)), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("set_guardians", xdr.ScVal.scvVec(gKeys.map(scBytes)), scU32(2), scU32(1), scBytes(govSig))], "set_guardians_2of3_recovery");

  st = await statusOf(owner, walletId);
  const rotPayload = Buffer.from(newOwner.publicKey(), "utf8");
  const pSig = ml_dsa44.sign(walletMsg(walletId, ACT_ROTATE_OWNER, Number(st.nonce), rotPayload), pq.secretKey, { context: CONTEXT });
  const pRes = await submit(owner, [wallet.call("propose_recovery", scU32(0), scU32(ACT_ROTATE_OWNER), scBytes(rotPayload), scBytes(pSig))], "propose_recovery_g1");
  const propId = Number(scValToNative(pRes.returnValue ?? pRes.result?.retval));

  st = await statusOf(owner, walletId);
  const apPayload = Buffer.concat([u64be(propId), u32be(ACT_ROTATE_OWNER), sha256(rotPayload)]);
  const aSig = ml_dsa44.sign(walletMsg(walletId, ACT_APPROVE_REC, Number(st.nonce), apPayload), g2.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("approve_recovery", scU64(propId), scU32(1), scBytes(aSig))], "approve_recovery_g2");
  await sleep(6000);
  await submit(owner, [wallet.call("execute_recovery", scU64(propId))], "execute_recovery_2of3_owner_rotated");

  const finalSt = await statusOf(newOwner, walletId);
  console.log(`FINAL v2 owner_rotated=${finalSt.owner === newOwner.publicKey()} threshold=${finalSt.threshold}/${finalSt.guardian_count} trusted=${finalSt.trusted_count}`);

  const deployment = { product: "Bell Wallet", version: "2.0.0", network: "testnet", networkPassphrase: PASSPHRASE, rpc: RPC_URL, walletId, wasmHash: wasmHashHex, nativeSac: xlmSac, circleUsdcSac: usdcSac, labeledTxs };
  writeFileSync(path.join(root, "deployments.json"), `${JSON.stringify(deployment, null, 2)}\n`);
  mkdirSync(path.join(root, "web"), { recursive: true });
  writeFileSync(path.join(root, "web", "config.js"), `export const WALLET_CONFIG = ${JSON.stringify({ rpc: RPC_URL, networkPassphrase: PASSPHRASE, walletId, wasmHash: wasmHashHex, nativeSac: xlmSac, circleUsdcSac: usdcSac, labeledTxs }, null, 2)};\n`);
  console.log(`BELL_WALLET_V2_DEPLOY_OK ${walletId}`);
}

main().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
