// Deploys Phase 3 Bell Vault OS plugins to Stellar Testnet:
//   - bell_mod_time_capsule (timecap, v1)
//   - bell_mod_team_treasury (treasury, v1)
//   - bell_mod_passkey_validator (passkey, v2 — hardened strict JSON skip_unknown parser)
// Registers all 3 on the existing Vault OS v1.1 Registry as AUDIT_VERIFIED,
// runs live Testnet smoke tests on a dedicated sandbox kernel,
// and updates deployments.json, web/config.js, and extension/config.js.
//
// Usage: node scripts/deploy-vault-os-phase3.mjs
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

const AUDIT_VERIFIED = 1;
const AUDIT_REVOKED = 3;
const CAP_EXEC_TRANSFER = 1 << 3;
const CAP_PRE_EXEC_HOOK = 1 << 1;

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
  for (let i = 0; i < 5 && sent.status === "TRY_AGAIN_LATER"; i += 1) {
    await sleep(1500);
    sent = await server.sendTransaction(prep);
  }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") {
    throw new Error(`${label}: ${sent.status} ${JSON.stringify(sent.errorResult || "")}`);
  }
  for (let i = 0; i < 45; i += 1) {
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
  throw new Error("no deployer key at ~/.stellar-deployer/deployer.json");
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
  return JSON.parse(raw.slice(idx, end + 1));
}

const scExec = (target, fnName, args) => xdr.ScVal.scvMap([
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("args"), val: xdr.ScVal.scvVec(args) }),
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("fn_name"), val: scSym(fnName) }),
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("target"), val: scAddr(target) }),
]);

async function main() {
  const reuse = process.argv.includes("--reuse");
  const depPath = path.join(root, "deployments.json");
  const dep = JSON.parse(readFileSync(depPath, "utf8"));
  const relDir = path.join(root, "target", "wasm32v1-none", "release");

  const registryId = dep.vaultOs?.registryId;
  const kernelWasmHash = dep.vaultOs?.kernelWasmHash;
  if (!registryId || !kernelWasmHash) {
    throw new Error("Missing existing vaultOs.registryId or kernelWasmHash in deployments.json");
  }

  const owner = loadDeployer();
  console.log(`Deployer: ${owner.publicKey()}`);
  console.log(`Registry: ${registryId}`);

  const specs = [
    ["timeCapsule", "timecap", "bell_mod_time_capsule.wasm", "p3_timecap", "https://bell.astroteam.site/wallet/plugins/#timecap", 1],
    ["teamTreasury", "treasury", "bell_mod_team_treasury.wasm", "p3_treasury", "https://bell.astroteam.site/wallet/plugins/#treasury", 1],
    ["passkeyValidator", "passkey", "bell_mod_passkey_validator.wasm", "p3_passkey_v2", "https://bell.astroteam.site/wallet/plugins/#passkey", 2],
  ];

  const existingEntries = reuse ? await simRead(owner, registryId, "list_entries", [scU32(0), scU32(20)]) : [];
  const deployed = {};
  const prevPasskeyId = dep.vaultOs?.modules?.passkeyValidator?.id || null;
  for (const [key, modId, wasmFile, label, uri, ver] of specs) {
    if (reuse) {
      const found = existingEntries.find((e) => String(e.id) === modId && Number(e.version) === ver && Number(e.audit_tier) !== AUDIT_REVOKED);
      if (found) {
        deployed[key] = {
          id: String(found.module),
          wasmHash: Buffer.from(found.wasm_hash).toString("hex"),
          version: ver,
        };
        console.log(`Reusing ${key} v${ver}: ${deployed[key].id}`);
        continue;
      }
    }
    const wasmBytes = readFileSync(path.join(relDir, wasmFile));
    const res = await uploadAndDeploy(owner, wasmBytes, label);
    deployed[key] = { id: res.contractId, wasmHash: res.wasmHash, version: ver };
    await submit(
      owner,
      [new Contract(registryId).call(
        "register_module",
        scAddr(owner.publicKey()),
        scAddr(res.contractId),
        scBytes(Buffer.from(res.wasmHash, "hex")),
        scU32(AUDIT_VERIFIED),
        scBytes(Buffer.from(uri, "utf8")),
      )],
      `${label}_register`,
    );
  }

  // Revoke superseded passkeyValidator v1 (pre-fuzz-fix JSON parser) in registry
  if (!reuse && prevPasskeyId && prevPasskeyId !== deployed.passkeyValidator.id) {
    await submit(
      owner,
      [new Contract(registryId).call(
        "set_audit_tier",
        scAddr(prevPasskeyId),
        scU32(AUDIT_REVOKED),
      )],
      "p3_passkey_v1_revoke",
    );
    console.log(`Revoked superseded passkey v1: ${prevPasskeyId}`);
  }

  // Live smoke test on a dedicated Phase 3 sandbox kernel
  let sandboxId = reuse ? (process.env.P3_SANDBOX_ID || "") : "";
  const nativeSac = Asset.native().contractId(PASSPHRASE);
  const heir = Keypair.random();

  if (!sandboxId) {
    const cr = await submit(owner, [
      Operation.createCustomContract({
        address: new Address(owner.publicKey()),
        wasmHash: Buffer.from(kernelWasmHash, "hex"),
        salt: randomBytes(32),
      }),
    ], "p3_sandbox_deploy");
    const rv = cr.returnValue ?? cr.result?.retval;
    sandboxId = typeof scValToNative(rv) === "string" ? scValToNative(rv) : Address.fromScVal(rv).toString();

    await submit(owner, [new Contract(sandboxId).call(
      "init",
      scAddr(owner.publicKey()),
      scOpt(null),
      scOpt(scAddr(registryId)),
      scBool(true),
    )], "p3_sandbox_init");

    await submit(owner, [new Contract(sandboxId).call(
      "deposit",
      scAddr(owner.publicKey()),
      scAddr(nativeSac),
      scI128(5_000_000n),
    )], "p3_sandbox_deposit");

    await submit(owner, [new Contract(sandboxId).call(
      "install_module",
      scAddr(deployed.timeCapsule.id),
      scU32(CAP_EXEC_TRANSFER),
      scBytes(u32be(10)),
      scOpt(null),
    )], "p3_install_timecap");

    await submit(owner, [new Contract(sandboxId).call(
      "install_module",
      scAddr(deployed.teamTreasury.id),
      scU32(CAP_EXEC_TRANSFER | CAP_PRE_EXEC_HOOK),
      scBytes(Buffer.alloc(0)),
      scOpt(null),
    )], "p3_install_treasury");
  } else {
    console.log(`Reusing sandbox kernel: ${sandboxId}`);
  }

  await submit(owner, [new Contract(sandboxId).call(
    "execute",
    scExec(deployed.timeCapsule.id, "configure_plan", [
      scAddr(sandboxId),
      scAddr(nativeSac),
      scAddr(heir.publicKey()),
      scI128(1_000_000n),
      scU32(20),
      scU32(0),
      scU32(0),
    ]),
    scOpt(null),
  )], "p3_timecap_configure");

  const signer2 = Keypair.random();
  await submit(owner, [new Contract(sandboxId).call(
    "execute",
    scExec(deployed.teamTreasury.id, "configure_treasury", [
      scAddr(sandboxId),
      xdr.ScVal.scvVec([scAddr(owner.publicKey()), scAddr(signer2.publicKey())]),
      scU32(2),
      scI128(2_000_000n),
    ]),
    scOpt(null),
  )], "p3_treasury_configure");

  await submit(owner, [new Contract(deployed.teamTreasury.id).call(
    "propose_spend",
    scAddr(sandboxId),
    scAddr(owner.publicKey()),
    scAddr(nativeSac),
    scAddr(heir.publicKey()),
    scI128(500_000n),
    scSym("p3smoke"),
  )], "p3_treasury_propose");

  const tcPlan = await simRead(owner, deployed.timeCapsule.id, "get_plan", [scAddr(sandboxId)]);
  const trCfg = await simRead(owner, deployed.teamTreasury.id, "get_treasury", [scAddr(sandboxId)]);
  const trProp = await simRead(owner, deployed.teamTreasury.id, "get_proposal", [scAddr(sandboxId), scU64(1)]);
  console.log("TimeCapsule live plan:", Boolean(tcPlan?.active));
  console.log("TeamTreasury live quorum:", trCfg?.threshold, "proposal #1:", Boolean(trProp));

  // Persist to deployments.json, web/config.js, extension/config.js
  dep.vaultOs.modules = {
    ...dep.vaultOs.modules,
    timeCapsule: deployed.timeCapsule,
    teamTreasury: deployed.teamTreasury,
    passkeyValidatorV1: dep.vaultOs.modules.passkeyValidator,
    passkeyValidator: deployed.passkeyValidator,
  };
  dep.vaultOs.p3SandboxId = sandboxId;
  dep.vaultOs.labeledTxs = [...(dep.vaultOs.labeledTxs || []), ...labeledTxs];
  writeFileSync(depPath, `${JSON.stringify(dep, null, 2)}\n`);

  for (const cfgPath of [path.join(root, "web", "config.js"), path.join(root, "extension", "config.js")]) {
    if (!existsSync(cfgPath)) continue;
    const obj = readConfigJsObject(cfgPath);
    obj.vaultOs = {
      ...obj.vaultOs,
      modules: dep.vaultOs.modules,
      p3SandboxId: sandboxId,
      labeledTxs: dep.vaultOs.labeledTxs,
    };
    writeFileSync(cfgPath, `export const WALLET_CONFIG = ${JSON.stringify(obj, null, 2)};\n`);
  }

  console.log("PHASE3_DEPLOY_OK");
  console.log(`  TimeCapsule:  ${deployed.timeCapsule.id}`);
  console.log(`  TeamTreasury: ${deployed.teamTreasury.id}`);
  console.log(`  PasskeyV2:    ${deployed.passkeyValidator.id}`);
  console.log(`  P3Sandbox:    ${sandboxId}`);
}

main().catch((err) => {
  console.error("PHASE3_DEPLOY_FAILED:", err?.message || err);
  process.exit(1);
});
