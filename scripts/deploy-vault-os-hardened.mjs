// Deploys hardened Bell Vault OS v1.1 (Wave 1 security fixes) to Stellar Testnet:
//   - BellModuleRegistry (admin-protected overwrite, VERIFIED/AUDITED strict approval, capped Index)
//   - BellVaultOs Kernel (canonical XDR exec_payload, PQ enforcement, SEP-41 module_execute block,
//     cumulative __check_auth reservation + post_check, CAP_RECOVERY syscalls, ModuleGen caps, freeze guards)
//   - All 8 hardened plugins (adaptive, canary, agent_escrow v2, passkey, velocity, gassponsor, moneypipes, socialrec)
// Registers all 8 plugins as AUDIT_VERIFIED via admin, runs live smoke tests on Testnet,
// and updates deployments.json, web/config.js, extension/config.js, and soroban-subcard.mjs.
//
// Usage: node scripts/deploy-vault-os-hardened.mjs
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
const CAP_VALIDATE_AUTH = 1 << 0;
const CAP_PRE_EXEC_HOOK = 1 << 1;
const CAP_POST_EXEC_HOOK = 1 << 2;
const CAP_EXEC_TRANSFER = 1 << 3;
const CAP_EMERGENCY_FREEZE = 1 << 5;
const CAP_RECOVERY = 1 << 7;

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

async function main() {
  const depPath = path.join(root, "deployments.json");
  const dep = JSON.parse(readFileSync(depPath, "utf8"));
  const relDir = path.join(root, "target", "wasm32v1-none", "release");

  const owner = loadDeployer();
  console.log(`Deployer: ${owner.publicKey()}`);
  await ensureFunded(owner.publicKey());

  const nativeSac = Asset.native().contractId(PASSPHRASE);

  // 1. Deploy hardened Registry & Kernel
  const reg = await uploadAndDeploy(owner, readFileSync(path.join(relDir, "bell_module_registry.wasm")), "w1_registry");
  const kernel = await uploadAndDeploy(owner, readFileSync(path.join(relDir, "bell_vault_os.wasm")), "w1_kernel");
  await submit(owner, [new Contract(reg.contractId).call("init", scAddr(owner.publicKey()))], "w1_registry_init");

  // 2. Deploy all 8 hardened plugins
  const specs = [
    ["adaptivePolicy", "bell_mod_adaptive_policy.wasm", "w1_adaptive", "https://bell.astroteam.site/wallet/plugins/#adaptive", 1],
    ["canaryGuard", "bell_mod_canary_guard.wasm", "w1_canary", "https://bell.astroteam.site/wallet/plugins/#canary", 1],
    ["agentEscrow", "bell_mod_agent_escrow.wasm", "w1_escrow_v2", "https://bell.astroteam.site/wallet/plugins/#x402escrow", 2],
    ["passkeyValidator", "bell_mod_passkey_validator.wasm", "w1_passkey", "https://bell.astroteam.site/wallet/plugins/#passkey", 1],
    ["velocityGuard", "bell_mod_velocity_guard.wasm", "w1_velocity", "https://bell.astroteam.site/wallet/plugins/#velocity", 1],
    ["gasSponsor", "bell_mod_gas_sponsor.wasm", "w1_gassponsor", "https://bell.astroteam.site/wallet/plugins/#gassponsor", 1],
    ["moneyPipes", "bell_mod_money_pipes.wasm", "w1_moneypipes", "https://bell.astroteam.site/wallet/plugins/#moneypipes", 1],
    ["socialRecovery", "bell_mod_social_recovery.wasm", "w1_socialrec", "https://bell.astroteam.site/wallet/plugins/#socialrec", 2],
  ];

  const deployedMods = {};
  for (const [key, wasmFile, label, uri, ver] of specs) {
    const res = await uploadAndDeploy(owner, readFileSync(path.join(relDir, wasmFile)), label);
    deployedMods[key] = { id: res.contractId, wasmHash: res.wasmHash, version: ver };
    await submit(
      owner,
      [new Contract(reg.contractId).call(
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
  deployedMods.agentEscrowV2 = { ...deployedMods.agentEscrow };

  // 3. Init hardened Kernel & run live smoke checks (strict registry-gated install + escrow + socialrec)
  await submit(
    owner,
    [new Contract(kernel.contractId).call(
      "init",
      scAddr(owner.publicKey()),
      scOpt(null),
      scOpt(scAddr(reg.contractId)),
      scBool(true),
    )],
    "w1_kernel_init",
  );
  await submit(
    owner,
    [new Contract(kernel.contractId).call("deposit", scAddr(owner.publicKey()), scAddr(nativeSac), scI128(10_000_000n))],
    "w1_kernel_deposit_1xlm",
  );

  // Verify strict registry approval works live
  const okApproved = await simRead(owner, reg.contractId, "is_approved", [scAddr(deployedMods.agentEscrow.id)]);
  if (!okApproved) throw new Error("Expected agentEscrow to be approved in hardened registry");

  // Install velocity, escrow, moneypipes, socialrec on hardened kernel
  await submit(
    owner,
    [new Contract(kernel.contractId).call(
      "install_module",
      scAddr(deployedMods.velocityGuard.id),
      scU32(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK),
      scBytes(Buffer.alloc(0)),
      scOpt(null),
    )],
    "w1_install_velocity",
  );
  await submit(
    owner,
    [new Contract(kernel.contractId).call(
      "install_module",
      scAddr(deployedMods.moneyPipes.id),
      scU32(CAP_EXEC_TRANSFER),
      scBytes(u32be(10)),
      scOpt(null),
    )],
    "w1_install_moneypipes",
  );
  await submit(
    owner,
    [new Contract(kernel.contractId).call(
      "install_module",
      scAddr(deployedMods.agentEscrow.id),
      scU32(CAP_EXEC_TRANSFER | CAP_PRE_EXEC_HOOK),
      scBytes(Buffer.alloc(0)),
      scOpt(null),
    )],
    "w1_install_escrow",
  );
  await submit(
    owner,
    [new Contract(kernel.contractId).call(
      "set_module_spend_cap",
      scAddr(deployedMods.moneyPipes.id),
      scAddr(nativeSac),
      scI128(5_000_000n),
      scU32(17_280),
      scOpt(null),
    )],
    "w1_cap_moneypipes",
  );
  await submit(
    owner,
    [new Contract(kernel.contractId).call(
      "install_module",
      scAddr(deployedMods.socialRecovery.id),
      scU32(CAP_EMERGENCY_FREEZE | CAP_VALIDATE_AUTH | CAP_RECOVERY),
      scBytes(Buffer.alloc(0)),
      scOpt(null),
    )],
    "w1_install_socialrec",
  );

  // Verify live kernel status
  const status = await simRead(owner, kernel.contractId, "status", []);
  console.log("Hardened Vault OS live status:", status);

  // 4. Persist updated deployments & config.js files
  const prevEscrowV1 = dep.vaultOs?.modules?.agentEscrowV1 || null;
  const nextVaultOs = {
    version: "1.1.0",
    abiVersion: 1,
    kernelId: kernel.contractId,
    kernelWasmHash: kernel.wasmHash,
    registryId: reg.contractId,
    registryWasmHash: reg.wasmHash,
    modules: {
      ...deployedMods,
      ...(prevEscrowV1 ? { agentEscrowV1: prevEscrowV1 } : {}),
    },
    labeledTxs: [...(dep.vaultOs?.labeledTxs || []), ...labeledTxs],
    hardenedSandboxId: kernel.contractId,
    pluginSandboxId: dep.vaultOs?.pluginSandboxId || kernel.contractId,
    abSandboxId: dep.vaultOs?.abSandboxId || kernel.contractId,
    cSandboxId: dep.vaultOs?.cSandboxId || kernel.contractId,
  };
  dep.vaultOs = nextVaultOs;
  writeFileSync(depPath, `${JSON.stringify(dep, null, 2)}\n`);

  for (const cfgPath of [path.join(root, "web", "config.js"), path.join(root, "extension", "config.js")]) {
    if (!existsSync(cfgPath)) continue;
    const obj = readConfigJsObject(cfgPath);
    obj.vaultOs = {
      version: nextVaultOs.version,
      abiVersion: nextVaultOs.abiVersion,
      kernelId: nextVaultOs.kernelId,
      kernelWasmHash: nextVaultOs.kernelWasmHash,
      registryId: nextVaultOs.registryId,
      registryWasmHash: nextVaultOs.registryWasmHash,
      modules: nextVaultOs.modules,
      labeledTxs: nextVaultOs.labeledTxs,
      pluginSandboxId: nextVaultOs.pluginSandboxId,
      abSandboxId: nextVaultOs.abSandboxId,
      cSandboxId: nextVaultOs.cSandboxId,
    };
    writeFileSync(cfgPath, `export const WALLET_CONFIG = ${JSON.stringify(obj, null, 2)};\n`);
  }

  // Update default escrow ID in bell-agent-mcp
  const mcpSubPath = path.join(root, "packages", "bell-agent-mcp", "src", "soroban-subcard.mjs");
  if (existsSync(mcpSubPath)) {
    const src = readFileSync(mcpSubPath, "utf8");
    const updated = src.replace(
      /export const DEFAULT_ESCROW_ID = "[^"]+";/,
      `export const DEFAULT_ESCROW_ID = "${deployedMods.agentEscrow.id}";`,
    );
    writeFileSync(mcpSubPath, updated);
  }

  console.log("WAVE1_DEPLOY_OK");
  console.log(`  Registry: ${reg.contractId}`);
  console.log(`  Kernel:   ${kernel.contractId}`);
  console.log(`  EscrowV2: ${deployedMods.agentEscrow.id}`);
  console.log(`  SocialRc: ${deployedMods.socialRecovery.id}`);
}

main().catch((err) => {
  console.error("WAVE1_DEPLOY_FAILED:", err?.message || err);
  process.exit(1);
});
