// Deploys Bell Vault OS Gói C contracts to Stellar Testnet:
//   - bell_mod_money_pipes v1 (Reactive Money-Pipes with permissionless trigger & capped keeper tip)
//   - bell_mod_social_recovery v1 (2-of-N Guardian quorum recovery + timelock + emergency freeze)
// Registers both as AUDIT_AUDITED in the live BellModuleRegistry and runs live on-chain checks.
//
// Usage: npm run deploy:vault-os-c
import { randomBytes } from "node:crypto";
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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RPC_URL = "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const FEE = "50000000";

const AUDIT_AUDITED = 2;
const CAP_VALIDATE_AUTH = 1 << 0;
const CAP_EXEC_TRANSFER = 1 << 3;
const CAP_EMERGENCY_FREEZE = 1 << 5;

const server = new rpc.Server(RPC_URL);
const labeledTxs = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u32be = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0, 0); return b; };

const scAddr = (a) => Address.fromString(a).toScVal();
const scBytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
const scBool = (v) => xdr.ScVal.scvBool(Boolean(v));
const scSym = (s) => xdr.ScVal.scvSymbol(s);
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

async function submit(kp, ops, label, extraSigners = []) {
  const acc = await server.getAccount(kp.publicKey());
  const tb = new TransactionBuilder(acc, { fee: FEE, networkPassphrase: PASSPHRASE });
  for (const op of ops) tb.addOperation(op);
  const built = tb.setTimeout(180).build();
  const sim = await server.simulateTransaction(built);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${label} sim failed: ${sim.error}`);
  const prep = rpc.assembleTransaction(built, sim).build();
  prep.sign(kp, ...extraSigners);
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
  throw new Error("no deployer key");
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

async function main() {
  const depPath = path.join(root, "deployments.json");
  const dep = JSON.parse(readFileSync(depPath, "utf8"));
  const registryId = dep.vaultOs.registryId;
  const kernelWasmHash = dep.vaultOs.kernelWasmHash;

  const relDir = path.join(root, "target", "wasm32v1-none", "release");
  const mpWasm = readFileSync(path.join(relDir, "bell_mod_money_pipes.wasm"));
  const srWasm = readFileSync(path.join(relDir, "bell_mod_social_recovery.wasm"));
  console.log(`WASMs: money_pipes=${mpWasm.length}B social_recovery=${srWasm.length}B`);

  const owner = loadDeployer();
  const recipient = Keypair.random();
  const keeper = Keypair.random();
  const g1 = Keypair.random();
  const g2 = Keypair.random();
  const g3 = Keypair.random();
  const newOwner = Keypair.random();
  await Promise.all([
    ensureFunded(owner.publicKey()),
    fund(recipient.publicKey()),
    fund(keeper.publicKey()),
    fund(g1.publicKey()),
    fund(g2.publicKey()),
    fund(g3.publicKey()),
  ]);

  const xlmSac = Asset.native().contractId(PASSPHRASE);
  const metaUri = Buffer.from("https://bell.astroteam.site/wallet/plugins/", "utf8");

  // 1. Upload & deploy Money-Pipes + Social Recovery
  const mpDep = await uploadAndDeploy(owner, mpWasm, "vos_moneypipes");
  const srDep = await uploadAndDeploy(owner, srWasm, "vos_socialrec");
  console.log(`MONEY_PIPES_ID=${mpDep.contractId} hash=${mpDep.wasmHash}`);
  console.log(`SOCIAL_RECOVERY_ID=${srDep.contractId} hash=${srDep.wasmHash}`);

  // 2. Register both in BellModuleRegistry as AUDIT_AUDITED (2)
  const reg = new Contract(registryId);
  await submit(owner, [
    reg.call("register_module", scAddr(owner.publicKey()), scAddr(mpDep.contractId), scBytes(Buffer.from(mpDep.wasmHash, "hex")), scU32(AUDIT_AUDITED), scBytes(metaUri)),
  ], "vos_register_moneypipes");
  await submit(owner, [
    reg.call("register_module", scAddr(owner.publicKey()), scAddr(srDep.contractId), scBytes(Buffer.from(srDep.wasmHash, "hex")), scU32(AUDIT_AUDITED), scBytes(metaUri)),
  ], "vos_register_socialrec");

  const entries = await simRead(owner, registryId, "list_entries", [scU32(0), scU32(20)]);
  console.log(`check_ok registry_total=${entries.length} ids=${entries.map((e) => `${e.id}:v${e.version}`).join(",")}`);

  // 3. Spin up fresh C-Sandbox Vault OS and verify both plugins live
  const cr = await submit(owner, [
    Operation.createCustomContract({
      address: new Address(owner.publicKey()),
      wasmHash: Buffer.from(kernelWasmHash, "hex"),
      salt: randomBytes(32),
    }),
  ], "vos_c_sandbox_deploy");
  const rv = cr.returnValue ?? cr.result?.retval;
  const sandboxId = typeof scValToNative(rv) === "string" ? scValToNative(rv) : Address.fromScVal(rv).toString();
  const sandbox = new Contract(sandboxId);
  await submit(owner, [sandbox.call("init", scAddr(owner.publicKey()), scOpt(null), scOpt(scAddr(registryId)), scBool(true))], "vos_c_sandbox_init");
  await submit(owner, [sandbox.call("deposit", scAddr(owner.publicKey()), scAddr(xlmSac), scI128(100_000_000n))], "vos_c_sandbox_deposit_10xlm");

  // Install Money-Pipes (min_interval = 12 ledgers) + 5 XLM cap
  await submit(owner, [
    sandbox.call("install_module", scAddr(mpDep.contractId), scU32(CAP_EXEC_TRANSFER), scBytes(u32be(12)), scOpt(null)),
  ], "vos_c_install_moneypipes");
  await submit(owner, [
    sandbox.call("set_module_spend_cap", scAddr(mpDep.contractId), scAddr(xlmSac), scI128(50_000_000n), scU32(17280), scOpt(null)),
  ], "vos_c_set_moneypipes_cap");

  // Install Social Recovery (2-of-3 guardians, timelock 20 ledgers)
  const srCfg = Buffer.concat([
    u32be(2),
    u32be(20),
    Buffer.from([3]),
    Buffer.from(g1.publicKey(), "utf8"),
    Buffer.from(g2.publicKey(), "utf8"),
    Buffer.from(g3.publicKey(), "utf8"),
  ]);
  await submit(owner, [
    sandbox.call("install_module", scAddr(srDep.contractId), scU32(CAP_EMERGENCY_FREEZE | CAP_VALIDATE_AUTH), scBytes(srCfg), scOpt(null)),
  ], "vos_c_install_socialrec");

  // Create Money-Pipe (1 XLM + 0.05 XLM keeper tip) via sandbox.execute
  const execCreatePipe = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: scSym("args"),
      val: xdr.ScVal.scvVec([
        scAddr(sandboxId),
        scAddr(xlmSac),
        scAddr(recipient.publicKey()),
        scI128(10_000_000n),
        scI128(500_000n),
        scU32(12),
        scU32(4),
        scSym("weekly"),
      ]),
    }),
    new xdr.ScMapEntry({ key: scSym("fn_name"), val: scSym("create_pipe") }),
    new xdr.ScMapEntry({ key: scSym("target"), val: scAddr(mpDep.contractId) }),
  ]);
  await submit(owner, [sandbox.call("execute", execCreatePipe, scOpt(null))], "vos_c_create_pipe_1xlm");

  // Trigger pipe permissionlessly via random keeper!
  const mp = new Contract(mpDep.contractId);
  await submit(keeper, [
    mp.call("trigger_pipe", scAddr(sandboxId), scU64(1), scAddr(keeper.publicKey())),
  ], "vos_c_trigger_pipe_keeper");
  const pipe = await simRead(owner, mpDep.contractId, "get_pipe", [scAddr(sandboxId), scU64(1)]);
  if (!pipe || Number(pipe.runs_completed) !== 1) {
    throw new Error(`Expected pipe runs_completed=1, got ${JSON.stringify(pipe, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
  }
  console.log(`check_ok money_pipe_ran runs=${pipe.runs_completed} amount=${pipe.amount} tip=${pipe.keeper_tip}`);

  // Social Recovery live test: g1 proposes -> g2 approves (quorum 2/3) -> g1 freezes vault!
  const sr = new Contract(srDep.contractId);
  await submit(g1, [
    sr.call("propose_recovery", scAddr(sandboxId), scAddr(g1.publicKey()), scAddr(newOwner.publicKey()), scOpt(null)),
  ], "vos_c_rec_propose");
  await submit(g2, [
    sr.call("approve_recovery", scAddr(sandboxId), scAddr(g2.publicKey())),
  ], "vos_c_rec_approve");
  const prop = await simRead(owner, srDep.contractId, "get_proposal", [scAddr(sandboxId)]);
  if (!prop || !Array.isArray(prop.approvals) || prop.approvals.length !== 2) {
    throw new Error("Expected 2 guardian approvals on-chain");
  }
  console.log(`check_ok social_rec_quorum approvals=${prop.approvals.length}/2 exec_at=${prop.executable_at}`);

  await submit(g1, [
    sr.call("guardian_freeze", scAddr(sandboxId), scAddr(g1.publicKey()), scU32(99)),
  ], "vos_c_guardian_freeze");
  const st = await simRead(owner, sandboxId, "status", []);
  if (!st.frozen) throw new Error("Expected sandbox vault to be frozen after guardian_freeze");
  console.log(`check_ok guardian_frozen=${st.frozen}`);

  // Persist into deployments.json + web/extension/mobile config.js
  dep.vaultOs.modules = {
    ...(dep.vaultOs.modules || {}),
    moneyPipes: { id: mpDep.contractId, wasmHash: mpDep.wasmHash, version: 1 },
    socialRecovery: { id: srDep.contractId, wasmHash: srDep.wasmHash, version: 1 },
  };
  dep.vaultOs.cSandboxId = sandboxId;
  dep.vaultOs.labeledTxs = [...(dep.vaultOs.labeledTxs || []), ...labeledTxs];
  writeFileSync(depPath, `${JSON.stringify(dep, null, 2)}\n`);

  for (const rel of [
    ["web", "config.js"],
    ["extension", "config.js"],
    ["mobile", "www", "config.js"],
  ]) {
    const fp = path.join(root, ...rel);
    if (!existsSync(fp)) continue;
    const cfg = readConfigJsObject(fp);
    cfg.vaultOs = dep.vaultOs;
    writeFileSync(fp, `export const WALLET_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`);
  }
  console.log(`DEPLOY_VOS_C_PASS money_pipes=${mpDep.contractId} social_rec=${srDep.contractId} sandbox=${sandboxId} txs=${labeledTxs.length}`);
}

main().catch((err) => {
  console.error("DEPLOY_VOS_C_FAIL", err);
  process.exit(1);
});
