// Deploys Bell Vault OS v1.0 (Registry + AdaptivePolicy + CanaryGuard + Micro-Kernel)
// to Stellar Testnet and runs live on-chain verification tests.
//
// Usage: npm run deploy:vault-os   (or: node scripts/deploy-vault-os.mjs)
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
const CONTEXT = new TextEncoder().encode("bell-vault-os-v1");
const FEE = "50000000";

const CAP_PRE_EXEC_HOOK = 1 << 1;
const CAP_POST_EXEC_HOOK = 1 << 2;
const CAP_EXEC_TRANSFER = 1 << 3;
const CAP_EMERGENCY_FREEZE = 1 << 5;

const AUDIT_AUDITED = 2;

const ACT_INSTALL_MOD = 2;
const ACT_UNFREEZE = 9;
const ACT_PROPOSE_UPGRADE = 11;
const ACT_CANCEL_UPGRADE = 12;

const server = new rpc.Server(RPC_URL);
const labeledTxs = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => createHash("sha256").update(b).digest();
const networkId = sha256(Buffer.from(PASSPHRASE, "utf8"));

function u32be(v) { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0, 0); return b; }
function u64be(v) { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v), 0); return b; }
function i128be(v) {
  let n = BigInt(v);
  const out = Buffer.alloc(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
}

function vaultOsMsg(contractId, action, nonce, payload) {
  return Buffer.concat([
    networkId,
    Buffer.from(contractId, "utf8"),
    u32be(action),
    u64be(nonce),
    Buffer.from(payload),
  ]);
}

function encodeAdaptivePolicyConfig(softLimit, hardLimit, cooldownLedgers) {
  return Buffer.concat([i128be(softLimit), i128be(hardLimit), u32be(cooldownLedgers)]);
}

const scAddr = (a) => Address.fromString(a).toScVal();
const scBytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
const scBool = (v) => xdr.ScVal.scvBool(Boolean(v));
const scU32 = (v) => xdr.ScVal.scvU32(v >>> 0);
const scU64 = (v) => xdr.ScVal.scvU64(xdr.Uint64.fromString(BigInt(v).toString()));
const scOpt = (val) => (val === null || val === undefined ? xdr.ScVal.scvVoid() : val);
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

async function expectRevert(kp, ops, label) {
  const acc = await server.getAccount(kp.publicKey());
  const tb = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASSPHRASE });
  for (const op of ops) tb.addOperation(op);
  const sim = await server.simulateTransaction(tb.setTimeout(30).build());
  if (!rpc.Api.isSimulationError(sim)) throw new Error(`SECURITY FAIL: ${label} did NOT revert!`);
  const short = String(sim.error || "(reverted)").replace(/\s+/g, " ").slice(0, 180);
  console.log(`security_ok [${label}] reverted (${short})`);
}

async function simRead(kp, id, method, args = []) {
  const acc = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(id).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}(${id}) failed: ${sim.error}`);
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

async function uploadAndDeploy(owner, wasmBytes, labelPrefix) {
  const up = await submit(owner, [Operation.uploadContractWasm({ wasm: wasmBytes })], `${labelPrefix}_upload`);
  const wasmHashBuf = Buffer.from(scValToNative(up.returnValue ?? up.result?.retval));
  const cr = await submit(owner, [
    Operation.createCustomContract({
      address: new Address(owner.publicKey()),
      wasmHash: wasmHashBuf,
      salt: randomBytes(32),
    }),
  ], `${labelPrefix}_deploy`);
  const rv = cr.returnValue ?? cr.result?.retval;
  const contractId = typeof scValToNative(rv) === "string" ? scValToNative(rv) : Address.fromScVal(rv).toString();
  return { contractId, wasmHash: wasmHashBuf.toString("hex") };
}

function readConfigJsObject(filePath) {
  const raw = readFileSync(filePath, "utf8");
  const idx = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (idx < 0 || end < idx) throw new Error(`Invalid config.js at ${filePath}`);
  return JSON.parse(raw.slice(idx, end + 1));
}

function mergeVaultOsConfig(vaultOsObj) {
  const depPath = path.join(root, "deployments.json");
  const dep = JSON.parse(readFileSync(depPath, "utf8"));
  dep.vaultOs = vaultOsObj;
  writeFileSync(depPath, `${JSON.stringify(dep, null, 2)}\n`);

  for (const rel of [
    ["web", "config.js"],
    ["extension", "config.js"],
    ["mobile", "www", "config.js"],
  ]) {
    const fp = path.join(root, ...rel);
    if (!existsSync(fp)) continue;
    const cfg = readConfigJsObject(fp);
    cfg.vaultOs = vaultOsObj;
    writeFileSync(fp, `export const WALLET_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`);
  }
}

async function main() {
  const relDir = path.join(root, "target", "wasm32v1-none", "release");
  const regWasm = readFileSync(path.join(relDir, "bell_module_registry.wasm"));
  const adWasm = readFileSync(path.join(relDir, "bell_mod_adaptive_policy.wasm"));
  const canWasm = readFileSync(path.join(relDir, "bell_mod_canary_guard.wasm"));
  const osWasm = readFileSync(path.join(relDir, "bell_vault_os.wasm"));

  console.log(`WASMs: kernel=${osWasm.length}B registry=${regWasm.length}B adaptive=${adWasm.length}B canary=${canWasm.length}B`);

  const owner = loadDeployer();
  const watcher = Keypair.random();
  const recipient = Keypair.random();
  console.log(`deployer=${owner.publicKey()}`);
  await Promise.all([ensureFunded(owner.publicKey()), fund(watcher.publicKey()), fund(recipient.publicKey())]);

  const xlmSac = Asset.native().contractId(PASSPHRASE);
  const metaUri = Buffer.from("https://bell.astroteam.site/wallet/docs/#vault-os", "utf8");

  // 1. Deploy Registry, AdaptivePolicy, CanaryGuard, and Kernel
  const regDep = await uploadAndDeploy(owner, regWasm, "vos_registry");
  const adDep = await uploadAndDeploy(owner, adWasm, "vos_adaptive");
  const canDep = await uploadAndDeploy(owner, canWasm, "vos_canary");
  const osDep = await uploadAndDeploy(owner, osWasm, "vos_kernel");

  console.log(`REGISTRY_ID=${regDep.contractId} hash=${regDep.wasmHash}`);
  console.log(`ADAPTIVE_ID=${adDep.contractId} hash=${adDep.wasmHash}`);
  console.log(`CANARY_ID=${canDep.contractId} hash=${canDep.wasmHash}`);
  console.log(`KERNEL_ID=${osDep.contractId} hash=${osDep.wasmHash}`);

  const reg = new Contract(regDep.contractId);
  const can = new Contract(canDep.contractId);
  const vault = new Contract(osDep.contractId);

  // 2. Initialize Registry & register reference plugins as AUDIT_AUDITED (2)
  await submit(owner, [reg.call("init", scAddr(owner.publicKey()))], "vos_registry_init");
  await submit(owner, [
    reg.call(
      "register_module",
      scAddr(owner.publicKey()),
      scAddr(adDep.contractId),
      scBytes(Buffer.from(adDep.wasmHash, "hex")),
      scU32(AUDIT_AUDITED),
      scBytes(metaUri),
    ),
  ], "vos_register_adaptive");
  await submit(owner, [
    reg.call(
      "register_module",
      scAddr(owner.publicKey()),
      scAddr(canDep.contractId),
      scBytes(Buffer.from(canDep.wasmHash, "hex")),
      scU32(AUDIT_AUDITED),
      scBytes(metaUri),
    ),
  ], "vos_register_canary");

  const regEntries = await simRead(owner, regDep.contractId, "list_entries", [scU32(0), scU32(10)]);
  if (!Array.isArray(regEntries) || regEntries.length !== 2) {
    throw new Error(`Expected 2 registry entries, got ${regEntries?.length}`);
  }
  console.log(`check_ok registry_entries=${regEntries.length}`);

  // 3. Initialize BellVaultOs (ML-DSA-44 PQ enabled + registry-gated)
  const pq = ml_dsa44.keygen(randomBytes(32));
  await submit(owner, [
    vault.call(
      "init",
      scAddr(owner.publicKey()),
      scOpt(scBytes(pq.publicKey)),
      scOpt(scAddr(regDep.contractId)),
      scBool(true),
    ),
  ], "vos_kernel_init");

  // 4. Deposit 20 XLM into demo Vault OS
  await submit(owner, [
    vault.call("deposit", scAddr(owner.publicKey()), scAddr(xlmSac), scI128(200_000_000n)),
  ], "vos_deposit_20_xlm");

  // 5. Install AdaptivePolicy (soft=5 XLM, hard=15 XLM, cooldown=6 ledgers)
  let st = await simRead(owner, osDep.contractId, "status");
  const adCaps = CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK;
  const adCfg = encodeAdaptivePolicyConfig(50_000_000n, 150_000_000n, 6);
  const adPayload = Buffer.concat([Buffer.from(adDep.contractId, "utf8"), u32be(adCaps), adCfg]);
  const adSig = ml_dsa44.sign(vaultOsMsg(osDep.contractId, ACT_INSTALL_MOD, Number(st.nonce), adPayload), pq.secretKey, { context: CONTEXT });
  await submit(owner, [
    vault.call("install_module", scAddr(adDep.contractId), scU32(adCaps), scBytes(adCfg), scOpt(scBytes(adSig))),
  ], "vos_install_adaptive");

  // 6. Install CanaryGuard (watcher = random funded account)
  st = await simRead(owner, osDep.contractId, "status");
  const canCfg = Buffer.from(watcher.publicKey(), "utf8");
  const canPayload = Buffer.concat([Buffer.from(canDep.contractId, "utf8"), u32be(CAP_EMERGENCY_FREEZE), canCfg]);
  const canSig = ml_dsa44.sign(vaultOsMsg(osDep.contractId, ACT_INSTALL_MOD, Number(st.nonce), canPayload), pq.secretKey, { context: CONTEXT });
  await submit(owner, [
    vault.call("install_module", scAddr(canDep.contractId), scU32(CAP_EMERGENCY_FREEZE), scBytes(canCfg), scOpt(scBytes(canSig))),
  ], "vos_install_canary");

  const mods = await simRead(owner, osDep.contractId, "list_modules");
  if (!Array.isArray(mods) || mods.length !== 2) {
    throw new Error(`Expected 2 installed modules, got ${mods?.length}`);
  }
  console.log(`check_ok installed_modules=${mods.length}`);

  // 7. Live negative security checks
  st = await simRead(owner, osDep.contractId, "status");
  const badCaps = CAP_PRE_EXEC_HOOK | CAP_EXEC_TRANSFER;
  const badPayload = Buffer.concat([Buffer.from(adDep.contractId, "utf8"), u32be(badCaps)]);
  const badSig = ml_dsa44.sign(vaultOsMsg(osDep.contractId, ACT_INSTALL_MOD, Number(st.nonce), badPayload), pq.secretKey, { context: CONTEXT });
  await expectRevert(owner, [
    vault.call("install_module", scAddr(adDep.contractId), scU32(badCaps), scBytes(Buffer.alloc(0)), scOpt(scBytes(badSig))),
  ], "vos_overgrant_rejected");

  await expectRevert(owner, [
    vault.call("transfer", scAddr(xlmSac), scAddr(recipient.publicKey()), scI128(160_000_000n), scOpt(null)),
  ], "vos_hard_limit_stepup_required");

  // 8. Live Adaptive Policy delay queue (6 XLM > softLimit 5 XLM) -> cancel
  const qTx = await submit(owner, [
    vault.call("transfer", scAddr(xlmSac), scAddr(recipient.publicKey()), scI128(60_000_000n), scOpt(null)),
  ], "vos_queue_6_xlm");
  const actionId = BigInt(scValToNative(qTx.returnValue ?? qTx.result?.retval));
  if (actionId <= 0n) throw new Error(`Expected queued actionId > 0, got ${actionId}`);
  let pend = await simRead(owner, osDep.contractId, "get_pending_actions");
  if (!Array.isArray(pend) || pend.length !== 1) throw new Error("Expected 1 pending action");
  await submit(owner, [vault.call("cancel_pending", scU64(actionId), scOpt(null))], "vos_cancel_pending");
  pend = await simRead(owner, osDep.contractId, "get_pending_actions");
  if (!Array.isArray(pend) || pend.length !== 0) throw new Error("Expected 0 pending actions after cancel");
  console.log(`check_ok adaptive_queue_cancel actionId=${actionId}`);

  // 9. Live Canary Guard freeze -> blocked transfer -> PQ unfreeze
  await submit(watcher, [can.call("trigger_canary", scAddr(osDep.contractId), scU32(77))], "vos_trigger_canary");
  st = await simRead(owner, osDep.contractId, "status");
  if (!st.frozen) throw new Error("Expected vault frozen after trigger_canary");
  await expectRevert(owner, [
    vault.call("transfer", scAddr(xlmSac), scAddr(recipient.publicKey()), scI128(10_000_000n), scOpt(null)),
  ], "vos_frozen_blocks_transfer");
  const unfSig = ml_dsa44.sign(vaultOsMsg(osDep.contractId, ACT_UNFREEZE, Number(st.nonce), Buffer.alloc(0)), pq.secretKey, { context: CONTEXT });
  await submit(owner, [vault.call("unfreeze", scOpt(scBytes(unfSig)))], "vos_unfreeze_pq");
  st = await simRead(owner, osDep.contractId, "status");
  if (st.frozen) throw new Error("Expected vault unfrozen after unfreeze");
  console.log("check_ok canary_freeze_and_pq_unfreeze");

  // 10. Live timelocked WASM upgrade propose + cancel
  const upPayload = Buffer.concat([Buffer.from(osDep.wasmHash, "hex"), u32be(2)]);
  const propSig = ml_dsa44.sign(vaultOsMsg(osDep.contractId, ACT_PROPOSE_UPGRADE, Number(st.nonce), upPayload), pq.secretKey, { context: CONTEXT });
  await submit(owner, [
    vault.call("propose_upgrade", scBytes(Buffer.from(osDep.wasmHash, "hex")), scU32(2), scOpt(scBytes(propSig))),
  ], "vos_propose_upgrade");
  const pu = await simRead(owner, osDep.contractId, "get_pending_upgrade");
  if (!pu) throw new Error("Expected pending upgrade");
  st = await simRead(owner, osDep.contractId, "status");
  const canUpSig = ml_dsa44.sign(vaultOsMsg(osDep.contractId, ACT_CANCEL_UPGRADE, Number(st.nonce), Buffer.alloc(0)), pq.secretKey, { context: CONTEXT });
  await submit(owner, [vault.call("cancel_upgrade", scOpt(scBytes(canUpSig)))], "vos_cancel_upgrade");
  const puAfter = await simRead(owner, osDep.contractId, "get_pending_upgrade");
  if (puAfter !== null && puAfter !== undefined) throw new Error("Expected pending upgrade cleared");
  console.log("check_ok upgrade_propose_cancel");

  // 11. Persist into deployments.json + web/extension/mobile config.js
  const vaultOsObj = {
    version: "1.0.0",
    abiVersion: 1,
    kernelId: osDep.contractId,
    kernelWasmHash: osDep.wasmHash,
    registryId: regDep.contractId,
    registryWasmHash: regDep.wasmHash,
    modules: {
      adaptivePolicy: { id: adDep.contractId, wasmHash: adDep.wasmHash },
      canaryGuard: { id: canDep.contractId, wasmHash: canDep.wasmHash },
    },
    labeledTxs,
  };
  mergeVaultOsConfig(vaultOsObj);
  console.log(`DEPLOY_VAULT_OS_PASS kernel=${osDep.contractId} registry=${regDep.contractId} txs=${labeledTxs.length}`);
}

main().catch((err) => {
  console.error("DEPLOY_VAULT_OS_FAIL", err);
  process.exit(1);
});
