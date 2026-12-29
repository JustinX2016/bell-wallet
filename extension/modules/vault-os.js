// Bell Vault OS v1.0 — MV3-safe Soroban RPC & ABI client for Bell Wallet Extension.
// Mirrors contracts/bell_vault_sdk/src/lib.rs & packages/bell-vault-os-sdk.

import {
  concatBytes,
  fromHex,
  getNet,
  i128be,
  scAddr,
  scBool,
  scBytes,
  scI128,
  scU32,
  sha256,
  simRead,
  submitSorobanTx,
  u32be,
  u64be,
} from "../soroban-client.js";

const enc = new TextEncoder();

export const VAULT_OS_ABI_VERSION = 1;
export const VAULT_OS_CONTEXT_BYTES = enc.encode("bell-vault-os-v1");

export const MODULE_KIND = Object.freeze({
  VALIDATOR: 1 << 0,
  POLICY_HOOK: 1 << 1,
  EXECUTOR: 1 << 2,
  GUARDIAN: 1 << 3,
});

export const CAP = Object.freeze({
  VALIDATE_AUTH: 1 << 0,
  PRE_EXEC_HOOK: 1 << 1,
  POST_EXEC_HOOK: 1 << 2,
  EXEC_TRANSFER: 1 << 3,
  EXEC_CALL: 1 << 4,
  EMERGENCY_FREEZE: 1 << 5,
  QUEUE_ACTION: 1 << 6,
  RECOVERY: 1 << 7,
});

export const CAP_ALL_KNOWN =
  CAP.VALIDATE_AUTH |
  CAP.PRE_EXEC_HOOK |
  CAP.POST_EXEC_HOOK |
  CAP.EXEC_TRANSFER |
  CAP.EXEC_CALL |
  CAP.EMERGENCY_FREEZE |
  CAP.QUEUE_ACTION |
  CAP.RECOVERY;

export const AUDIT_TIER = Object.freeze({
  COMMUNITY: 0,
  VERIFIED: 1,
  AUDITED: 2,
  REVOKED: 3,
});

export const VOS_ACT = Object.freeze({
  SET_PQ: 1,
  INSTALL_MOD: 2,
  UNINSTALL_MOD: 3,
  SET_MOD_ENABLED: 4,
  SET_MOD_CAP: 5,
  SET_REGISTRY: 6,
  TRANSFER_PQ: 7,
  EXEC_PQ: 8,
  UNFREEZE: 9,
  CANCEL_PENDING: 10,
  PROPOSE_UPGRADE: 11,
  CANCEL_UPGRADE: 12,
  LOCK_UPGRADES: 13,
  ROTATE_OWNER: 14,
  SET_MOD_TIMELOCK: 15,
  CANCEL_MOD_INSTALL: 16,
});

const CAP_LABELS = Object.freeze([
  { bit: CAP.VALIDATE_AUTH, key: "AUTH", risk: "high", en: "Auth Validator", vi: "Xác thực chữ ký" },
  { bit: CAP.PRE_EXEC_HOOK, key: "PRE-HOOK", risk: "med", en: "Pre-Tx Policy", vi: "Kiểm soát trước TX" },
  { bit: CAP.POST_EXEC_HOOK, key: "POST-HOOK", risk: "low", en: "Telemetry", vi: "Ghi nhận sau TX" },
  { bit: CAP.EXEC_TRANSFER, key: "TRANSFER", risk: "high", en: "Budgeted Transfer", vi: "Chuyển theo hạn mức" },
  { bit: CAP.EXEC_CALL, key: "CALL", risk: "high", en: "External Call", vi: "Gọi contract ngoài" },
  { bit: CAP.EMERGENCY_FREEZE, key: "FREEZE", risk: "med", en: "Emergency Freeze", vi: "Đóng băng khẩn cấp" },
  { bit: CAP.QUEUE_ACTION, key: "QUEUE", risk: "low", en: "Queue Action", vi: "Đưa vào hàng đợi" },
  { bit: CAP.RECOVERY, key: "RECOVERY", risk: "high", en: "Owner Recovery", vi: "Khôi phục chủ ví" },
]);

export function describeCapabilities(mask, lang = "en") {
  const m = Number(mask) >>> 0;
  const items = [];
  for (const c of CAP_LABELS) {
    if ((m & c.bit) !== 0) {
      items.push({ bit: c.bit, key: c.key, risk: c.risk, label: lang === "vi" ? c.vi : c.en });
    }
  }
  return {
    mask: m,
    items,
    unknownBits: m & ~CAP_ALL_KNOWN,
    hasHighRisk: items.some((i) => i.risk === "high"),
  };
}

export function validateInstallRequest(manifest, grantedCaps) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, errors: ["manifest_required"] };
  }
  const abi = Number(manifest.abi_version ?? manifest.abiVersion ?? 0);
  if (abi !== VAULT_OS_ABI_VERSION) errors.push(`ABI v${abi} != v${VAULT_OS_ABI_VERSION}`);
  const req = Number(manifest.requested_caps ?? manifest.requestedCaps ?? 0) >>> 0;
  const g = Number(grantedCaps) >>> 0;
  if ((req & ~CAP_ALL_KNOWN) !== 0) errors.push("Unknown requested capability");
  if ((g & ~req) !== 0) errors.push("Capability overgrant");
  if (Number(manifest.audit_tier) === AUDIT_TIER.REVOKED) errors.push("Revoked in registry");
  return { valid: errors.length === 0, errors };
}

export function encodeAdaptivePolicyConfig({ softLimitStroops, hardLimitStroops, cooldownLedgers }) {
  const soft = BigInt(softLimitStroops);
  const hard = BigInt(hardLimitStroops);
  const cool = Number(cooldownLedgers);
  if (soft < 0n || hard < soft) throw new Error("Expected 0 <= soft <= hard limit");
  if (!Number.isInteger(cool) || cool <= 0) throw new Error("Cooldown ledgers must be > 0");
  return concatBytes(i128be(soft), i128be(hard), u32be(cool));
}

export function encodeCanaryConfig(watcherAddr) {
  const clean = String(watcherAddr || "").trim();
  if (!/^[GC][A-Z2-7]{55}$/.test(clean)) {
    throw new Error("Invalid watcher Stellar address (G…/C…)");
  }
  return enc.encode(clean);
}

export function encodeVelocityConfig({ windowLedgers = 17280, maxTxCount = 10, maxVolumeStroops, cooldownLedgers = 360 }) {
  const win = Number(windowLedgers);
  const maxTx = Number(maxTxCount);
  const vol = BigInt(maxVolumeStroops);
  const cool = Number(cooldownLedgers);
  if (!Number.isInteger(win) || win <= 0) throw new Error("Window ledgers must be > 0");
  if (!Number.isInteger(maxTx) || maxTx <= 0) throw new Error("Max tx count must be > 0");
  if (vol <= 0n) throw new Error("Max volume must be > 0");
  if (!Number.isInteger(cool) || cool <= 0) throw new Error("Cooldown ledgers must be > 0");
  return concatBytes(u32be(win), u32be(maxTx), i128be(vol), u32be(cool));
}

export function encodeAgentEscrowConfig({ maxPerTxStroops, disputeWindow = 60 }) {
  const max = BigInt(maxPerTxStroops);
  const win = Number(disputeWindow);
  if (max <= 0n) throw new Error("Max per TX must be > 0");
  if (!Number.isInteger(win) || win <= 0) throw new Error("Dispute window must be > 0");
  return concatBytes(i128be(max), u32be(win));
}

export function encodeGasSponsorConfig(feeTokenAddr, maxFeeStroops) {
  const clean = String(feeTokenAddr || "").trim();
  if (!/^C[A-Z2-7]{55}$/.test(clean)) {
    throw new Error("Fee token must be a valid SAC contract ID (C…)");
  }
  const max = BigInt(maxFeeStroops);
  if (max <= 0n) throw new Error("Max fee per TX must be > 0");
  return concatBytes(enc.encode(clean), i128be(max));
}

export function encodeMoneyPipesConfig({ minIntervalLedgers = 12 } = {}) {
  const v = Number(minIntervalLedgers);
  if (!Number.isInteger(v) || v <= 0) throw new Error("Min interval must be > 0");
  return u32be(v);
}

export function encodeSocialRecoveryConfig({ guardians = [], threshold = 2, timelockLedgers = 20 } = {}) {
  if (!Array.isArray(guardians) || guardians.length === 0) return new Uint8Array(0);
  if (guardians.length > 7) throw new Error("Maximum 7 guardians");
  const th = Number(threshold);
  const tl = Number(timelockLedgers);
  if (!Number.isInteger(th) || th <= 0 || th > guardians.length) throw new Error("Invalid threshold");
  if (!Number.isInteger(tl) || tl <= 0) throw new Error("Invalid timelock");
  const parts = [u32be(th), u32be(tl), new Uint8Array([guardians.length])];
  for (const g of guardians) {
    const clean = String(g || "").trim();
    if (!/^[GC][A-Z2-7]{55}$/.test(clean)) throw new Error("Invalid guardian address");
    parts.push(enc.encode(clean));
  }
  return concatBytes(...parts);
}

export async function readEscrowRecord(S, escrowContractId, escrowId, netId = "testnet") {
  return simRead(S, escrowContractId, "get_escrow", [scU64(S, escrowId)], getNet(netId));
}

export async function readMerchantBond(S, escrowContractId, merchantAddr, tokenAddr, netId = "testnet") {
  return simRead(S, escrowContractId, "get_merchant_bond", [scAddr(merchantAddr, S), scAddr(tokenAddr, S)], getNet(netId));
}

export async function disputeEscrow(S, callerSecret, kernelId, escrowContractId, escrowId, pqSigOrNull = null, netId = "testnet", asAuditor = false) {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(callerSecret);
  if (asAuditor) {
    const c = new S.Contract(escrowContractId);
    return submitSorobanTx(S, kp, [c.call("dispute", scU64(S, escrowId), scAddr(kp.publicKey(), S))], "Dispute Escrow (Auditor)", net);
  }
  const c = new S.Contract(kernelId);
  const execCall = S.xdr.ScVal.scvMap([
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("args"), val: S.xdr.ScVal.scvVec([scU64(S, escrowId), scAddr(kernelId, S)]) }),
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("fn_name"), val: S.xdr.ScVal.scvSymbol("dispute") }),
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("target"), val: scAddr(escrowContractId, S) }),
  ]);
  return submitSorobanTx(S, kp, [c.call("execute", execCall, scOpt(S, pqSigOrNull ? scBytes(pqSigOrNull, S) : null))], "Dispute Escrow", net);
}

export async function settleEscrow(S, callerSecret, escrowContractId, escrowId, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(callerSecret);
  const c = new S.Contract(escrowContractId);
  return submitSorobanTx(S, kp, [c.call("settle", scU64(S, escrowId))], "Settle Escrow", net);
}

export async function killEscrowAgent(S, ownerSecret, kernelId, escrowContractId, agentAddr, pqSigOrNull = null, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(ownerSecret);
  const c = new S.Contract(kernelId);
  const execCall = S.xdr.ScVal.scvMap([
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("args"), val: S.xdr.ScVal.scvVec([scAddr(kernelId, S), scAddr(agentAddr, S)]) }),
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("fn_name"), val: S.xdr.ScVal.scvSymbol("kill_agent") }),
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("target"), val: scAddr(escrowContractId, S) }),
  ]);
  return submitSorobanTx(S, kp, [c.call("execute", execCall, scOpt(S, pqSigOrNull ? scBytes(pqSigOrNull, S) : null))], "Kill Escrow Agent", net);
}

export async function setVaultOsModuleCap(S, ownerSecret, kernelId, moduleId, tokenAddr, perPeriodLimitStroops, periodLedgers = 17280, pqSigOrNull = null, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(ownerSecret);
  const c = new S.Contract(kernelId);
  return submitSorobanTx(
    S,
    kp,
    [c.call(
      "set_module_spend_cap",
      scAddr(moduleId, S),
      scAddr(tokenAddr, S),
      scI128(BigInt(perPeriodLimitStroops), S),
      scU32(Number(periodLedgers), S),
      scOpt(S, pqSigOrNull ? scBytes(pqSigOrNull, S) : null),
    )],
    "Set Plugin Spend Cap",
    net,
  );
}

export async function depositVaultOs(S, fromSecret, kernelId, tokenContractId, amountStroops, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(fromSecret);
  const tok = new S.Contract(tokenContractId);
  return submitSorobanTx(
    S,
    kp,
    [tok.call("transfer", scAddr(kp.publicKey(), S), scAddr(kernelId, S), scI128(BigInt(amountStroops), S))],
    "Deposit to Vault OS",
    net,
  );
}

export async function approveSocialRecovery(S, guardianSecret, recoveryContractId, kernelId, proposalId, expectedNewOwner, expectedDigestOrNull = null, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(guardianSecret);
  const c = new S.Contract(recoveryContractId);
  return submitSorobanTx(
    S,
    kp,
    [c.call(
      "approve_recovery",
      scAddr(kernelId, S),
      scU64(S, proposalId),
      scAddr(kp.publicKey(), S),
      scAddr(expectedNewOwner, S),
      scOpt(S, expectedDigestOrNull ? scBytes(expectedDigestOrNull, S) : null),
    )],
    "Approve Recovery",
    net,
  );
}

export async function finalizeSocialRecovery(S, callerSecret, recoveryContractId, kernelId, proposalId, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(callerSecret);
  const c = new S.Contract(recoveryContractId);
  return submitSorobanTx(
    S,
    kp,
    [c.call("finalize_recovery", scAddr(kernelId, S), scU64(S, proposalId))],
    "Finalize Recovery",
    net,
  );
}

function scU64(S, v) {
  return S.xdr.ScVal.scvU64(S.xdr.Uint64.fromString(BigInt(v).toString()));
}

function scOpt(S, val) {
  return val === null || val === undefined ? S.xdr.ScVal.scvVoid() : val;
}

export async function vaultOsMsg(netPassphrase, contractId, action, nonce, payload = new Uint8Array(0)) {
  const netId = await sha256(enc.encode(netPassphrase));
  return concatBytes(netId, enc.encode(contractId), u32be(action), u64be(nonce), payload);
}

export async function buildVaultOsPqSig(mlDsa, pqSkBytes, netPassphrase, kernelId, action, nonce, payload) {
  const msg = await vaultOsMsg(netPassphrase, kernelId, action, nonce, payload);
  return mlDsa.sign(msg, pqSkBytes, { context: VAULT_OS_CONTEXT_BYTES });
}

export async function readVaultOsStatus(S, kernelId, netId = "testnet") {
  return simRead(S, kernelId, "status", [], getNet(netId));
}

export async function readVaultOsModules(S, kernelId, netId = "testnet") {
  const list = await simRead(S, kernelId, "list_modules", [], getNet(netId));
  return Array.isArray(list) ? list : [];
}

export async function readVaultOsPending(S, kernelId, netId = "testnet") {
  const list = await simRead(S, kernelId, "get_pending_actions", [], getNet(netId));
  return Array.isArray(list) ? list : [];
}

export async function readRegistryModules(S, registryId, netId = "testnet") {
  const list = await simRead(S, registryId, "list_entries", [scU32(0, S), scU32(20, S)], getNet(netId));
  return Array.isArray(list) ? list : [];
}

export async function readPluginManifest(S, moduleId, netId = "testnet") {
  return simRead(S, moduleId, "manifest", [], getNet(netId));
}

export async function deployPersonalVaultOs(S, ownerSecret, pqPkBytes, kernelWasmHashHex, registryId, requireRegistry, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(ownerSecret);
  const salt = new Uint8Array(32);
  crypto.getRandomValues(salt);
  const hashBytes = fromHex(kernelWasmHashHex);
  const createRes = await submitSorobanTx(
    S,
    kp,
    [S.Operation.createCustomContract({ address: new S.Address(kp.publicKey()), wasmHash: hashBytes, salt })],
    "Deploy Vault OS",
    net,
  );
  const rv = createRes.returnValue ?? createRes.result?.retval;
  const kernelId = typeof S.scValToNative(rv) === "string"
    ? S.scValToNative(rv)
    : S.Address.fromScVal(rv).toString();
  const c = new S.Contract(kernelId);
  const initRes = await submitSorobanTx(
    S,
    kp,
    [c.call(
      "init",
      scAddr(kp.publicKey(), S),
      scOpt(S, pqPkBytes ? scBytes(pqPkBytes, S) : null),
      scOpt(S, registryId ? scAddr(registryId, S) : null),
      scBool(Boolean(requireRegistry && registryId), S),
    )],
    "Init Vault OS",
    net,
  );
  return { kernelId, hash: initRes.hash || createRes.hash || "" };
}

export async function installVaultOsModule(S, ownerSecret, kernelId, moduleId, grantedCaps, configBytes, pqSigOrNull, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(ownerSecret);
  const c = new S.Contract(kernelId);
  return submitSorobanTx(
    S,
    kp,
    [c.call(
      "install_module",
      scAddr(moduleId, S),
      scU32(grantedCaps >>> 0, S),
      scBytes(configBytes || new Uint8Array(0), S),
      scOpt(S, pqSigOrNull ? scBytes(pqSigOrNull, S) : null),
    )],
    "Install Plugin",
    net,
  );
}

export async function setVaultOsModuleEnabled(S, ownerSecret, kernelId, moduleId, enabled, pqSigOrNull, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(ownerSecret);
  const c = new S.Contract(kernelId);
  return submitSorobanTx(
    S,
    kp,
    [c.call(
      "set_module_enabled",
      scAddr(moduleId, S),
      scBool(enabled, S),
      scOpt(S, pqSigOrNull ? scBytes(pqSigOrNull, S) : null),
    )],
    enabled ? "Enable Plugin" : "Pause Plugin",
    net,
  );
}

export async function uninstallVaultOsModule(S, ownerSecret, kernelId, moduleId, emergency, pqSigOrNull, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(ownerSecret);
  const c = new S.Contract(kernelId);
  const fn = emergency ? "emergency_uninstall_module" : "uninstall_module";
  return submitSorobanTx(
    S,
    kp,
    [c.call(fn, scAddr(moduleId, S), scOpt(S, pqSigOrNull ? scBytes(pqSigOrNull, S) : null))],
    emergency ? "Emergency Uninstall Plugin" : "Uninstall Plugin",
    net,
  );
}

export async function unfreezeVaultOs(S, ownerSecret, kernelId, pqSigOrNull, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(ownerSecret);
  const c = new S.Contract(kernelId);
  return submitSorobanTx(
    S,
    kp,
    [c.call("unfreeze", scOpt(S, pqSigOrNull ? scBytes(pqSigOrNull, S) : null))],
    "Unfreeze Vault OS",
    net,
  );
}

export async function cancelVaultOsPending(S, ownerSecret, kernelId, actionId, pqSigOrNull = null, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(ownerSecret);
  const c = new S.Contract(kernelId);
  return submitSorobanTx(
    S,
    kp,
    [c.call("cancel_pending", scU64(S, actionId), scOpt(S, pqSigOrNull ? scBytes(pqSigOrNull, S) : null))],
    "Cancel Pending Action",
    net,
  );
}

export async function executeVaultOsPending(S, ownerSecret, kernelId, actionId, netId = "testnet") {
  const net = getNet(netId);
  const kp = S.Keypair.fromSecret(ownerSecret);
  const c = new S.Contract(kernelId);
  return submitSorobanTx(
    S,
    kp,
    [c.call("execute_pending", scU64(S, actionId))],
    "Execute Pending Action",
    net,
  );
}
