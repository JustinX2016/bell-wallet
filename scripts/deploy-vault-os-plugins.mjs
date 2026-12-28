// Deploys Bell Vault OS round-1 plugins (x402escrow, passkey, velocity) to Stellar Testnet,
// registers them as AUDIT_AUDITED in the live BellModuleRegistry, verifies on-chain escrow
// propose -> dispute refund + plugin install, and merges addresses into deployments.json & configs.
//
// Usage: npm run deploy:vault-os-plugins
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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RPC_URL = "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const FEE = "50000000";

const AUDIT_AUDITED = 2;
const CAP_VALIDATE_AUTH = 1 << 0;
const CAP_PRE_EXEC_HOOK = 1 << 1;
const CAP_POST_EXEC_HOOK = 1 << 2;
const CAP_EXEC_TRANSFER = 1 << 3;

const server = new rpc.Server(RPC_URL);
const labeledTxs = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u32be = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0, 0); return b; };
const i128be = (v) => {
  let n = BigInt(v);
  const out = Buffer.alloc(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
};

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

async function main() {
  const depPath = path.join(root, "deployments.json");
  const dep = JSON.parse(readFileSync(depPath, "utf8"));
  if (!dep.vaultOs?.registryId || !dep.vaultOs?.kernelWasmHash) {
    throw new Error("Missing base vaultOs deployment in deployments.json");
  }
  const registryId = dep.vaultOs.registryId;
  const kernelWasmHash = dep.vaultOs.kernelWasmHash;

  const relDir = path.join(root, "target", "wasm32v1-none", "release");
  const escWasm = readFileSync(path.join(relDir, "bell_mod_agent_escrow.wasm"));
  const pkWasm = readFileSync(path.join(relDir, "bell_mod_passkey_validator.wasm"));
  const velWasm = readFileSync(path.join(relDir, "bell_mod_velocity_guard.wasm"));
  console.log(`WASMs: escrow=${escWasm.length}B passkey=${pkWasm.length}B velocity=${velWasm.length}B`);

  const owner = loadDeployer();
  const agent = Keypair.random();
  const auditor = Keypair.random();
  const merchant = Keypair.random();
  await Promise.all([
    ensureFunded(owner.publicKey()),
    fund(agent.publicKey()),
    fund(auditor.publicKey()),
    fund(merchant.publicKey()),
  ]);

  const xlmSac = Asset.native().contractId(PASSPHRASE);
  const metaUri = Buffer.from("https://bell.astroteam.site/wallet/docs/#vault-os", "utf8");

  // 1. Deploy 3 new multi-tenant plugin singletons
  const escDep = await uploadAndDeploy(owner, escWasm, "vos_escrow");
  const pkDep = await uploadAndDeploy(owner, pkWasm, "vos_passkey");
  const velDep = await uploadAndDeploy(owner, velWasm, "vos_velocity");

  console.log(`ESCROW_ID=${escDep.contractId} hash=${escDep.wasmHash}`);
  console.log(`PASSKEY_ID=${pkDep.contractId} hash=${pkDep.wasmHash}`);
  console.log(`VELOCITY_ID=${velDep.contractId} hash=${velDep.wasmHash}`);

  // 2. Register all 3 in live BellModuleRegistry as AUDIT_AUDITED (2)
  const reg = new Contract(registryId);
  await submit(owner, [
    reg.call("register_module", scAddr(owner.publicKey()), scAddr(escDep.contractId), scBytes(Buffer.from(escDep.wasmHash, "hex")), scU32(AUDIT_AUDITED), scBytes(metaUri)),
  ], "vos_register_escrow");
  await submit(owner, [
    reg.call("register_module", scAddr(owner.publicKey()), scAddr(pkDep.contractId), scBytes(Buffer.from(pkDep.wasmHash, "hex")), scU32(AUDIT_AUDITED), scBytes(metaUri)),
  ], "vos_register_passkey");
  await submit(owner, [
    reg.call("register_module", scAddr(owner.publicKey()), scAddr(velDep.contractId), scBytes(Buffer.from(velDep.wasmHash, "hex")), scU32(AUDIT_AUDITED), scBytes(metaUri)),
  ], "vos_register_velocity");

  const entries = await simRead(owner, registryId, "list_entries", [scU32(0), scU32(20)]);
  if (!Array.isArray(entries) || entries.length !== 5) {
    throw new Error(`Expected 5 registry entries, got ${entries?.length}`);
  }
  console.log(`check_ok registry_entries=${entries.length} ids=${entries.map((e) => e.id).join(",")}`);

  // 3. Spin up a lightweight owner-mode Testnet Vault OS sandbox to test live escrow open -> dispute refund + passkey + velocity
  const cr = await submit(owner, [
    Operation.createCustomContract({
      address: new Address(owner.publicKey()),
      wasmHash: Buffer.from(kernelWasmHash, "hex"),
      salt: randomBytes(32),
    }),
  ], "vos_plugin_sandbox_deploy");
  const rv = cr.returnValue ?? cr.result?.retval;
  const sandboxId = typeof scValToNative(rv) === "string" ? scValToNative(rv) : Address.fromScVal(rv).toString();
  const sandbox = new Contract(sandboxId);
  await submit(owner, [sandbox.call("init", scAddr(owner.publicKey()), scOpt(null), scOpt(scAddr(registryId)), scBool(true))], "vos_plugin_sandbox_init");
  await submit(owner, [sandbox.call("deposit", scAddr(owner.publicKey()), scAddr(xlmSac), scI128(100_000_000n))], "vos_plugin_sandbox_deposit_10xlm");

  // Install velocity (window=17280, maxTx=10, maxVol=500 XLM, cool=6)
  const velCfg = Buffer.concat([u32be(17280), u32be(10), i128be(5_000_000_000n), u32be(6)]);
  await submit(owner, [sandbox.call("install_module", scAddr(velDep.contractId), scU32(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK), scBytes(velCfg), scOpt(null))], "vos_sandbox_install_velocity");

  // Install passkey validator (unbound ready for set_passkey)
  await submit(owner, [sandbox.call("install_module", scAddr(pkDep.contractId), scU32(CAP_VALIDATE_AUTH), scBytes(Buffer.alloc(0)), scOpt(null))], "vos_sandbox_install_passkey");

  // Install agent escrow (maxPerTx=5 XLM, disputeWindow=60 ledgers) + set Kernel spend cap 10 XLM
  const escCfg = Buffer.concat([i128be(50_000_000n), u32be(60)]);
  await submit(owner, [sandbox.call("install_module", scAddr(escDep.contractId), scU32(CAP_EXEC_TRANSFER | CAP_PRE_EXEC_HOOK), scBytes(escCfg), scOpt(null))], "vos_sandbox_install_escrow");
  await submit(owner, [sandbox.call("set_module_spend_cap", scAddr(escDep.contractId), scAddr(xlmSac), scI128(100_000_000n), scU32(17280), scOpt(null))], "vos_sandbox_set_escrow_cap");

  // Configure agent via sandbox.execute(set_agent) and run live propose_payment -> auditor dispute refund
  const esc = new Contract(escDep.contractId);
  const execSetAgent = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("args"),
      val: xdr.ScVal.scvVec([
        scAddr(sandboxId),
        scAddr(agent.publicKey()),
        scI128(50_000_000n),
        scU32(60),
        scOpt(scAddr(auditor.publicKey())),
        xdr.ScVal.scvVec([scAddr(merchant.publicKey())]),
        scBool(true),
      ]),
    }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("fn_name"), val: xdr.ScVal.scvSymbol("set_agent") }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("target"), val: scAddr(escDep.contractId) }),
  ]);
  await submit(owner, [sandbox.call("execute", execSetAgent, scOpt(null))], "vos_sandbox_set_agent");

  const memo = createHash("sha256").update("x402-demo-invoice").digest();
  const propTx = await submit(agent, [
    esc.call("propose_payment", scAddr(sandboxId), scAddr(agent.publicKey()), scAddr(xlmSac), scAddr(merchant.publicKey()), scI128(20_000_000n), scBytes(memo)),
  ], "vos_escrow_propose_2xlm");
  const escId = BigInt(scValToNative(propTx.returnValue ?? propTx.result?.retval));
  await submit(auditor, [esc.call("dispute", scU64(escId), scAddr(auditor.publicKey()))], "vos_escrow_dispute_refund");
  const rec = await simRead(owner, escDep.contractId, "get_escrow", [scU64(escId)]);
  if (Number(rec.status) !== 3) throw new Error(`Expected STATUS_DISPUTED (3), got ${rec.status}`);
  console.log(`check_ok escrow_dispute_refund escrowId=${escId} sandbox=${sandboxId}`);

  // 4. Persist into deployments.json + web/extension/mobile config.js
  dep.vaultOs.modules = {
    ...(dep.vaultOs.modules || {}),
    agentEscrow: { id: escDep.contractId, wasmHash: escDep.wasmHash },
    passkeyValidator: { id: pkDep.contractId, wasmHash: pkDep.wasmHash },
    velocityGuard: { id: velDep.contractId, wasmHash: velDep.wasmHash },
  };
  dep.vaultOs.pluginSandboxId = sandboxId;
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

  console.log(`DEPLOY_VOS_PLUGINS_PASS registry_total=5 sandbox=${sandboxId} txs=${labeledTxs.length}`);
}

main().catch((err) => {
  console.error("DEPLOY_VOS_PLUGINS_FAIL", err);
  process.exit(1);
});
