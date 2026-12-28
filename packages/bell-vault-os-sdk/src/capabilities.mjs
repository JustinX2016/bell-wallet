// Canonical Bell Vault OS v1.0 constants, capability descriptors, and install validator.
// Strictly mirrors contracts/bell_vault_sdk/src/lib.rs.

export const VAULT_OS_ABI_VERSION = 1;
export const MAX_MODULES = 12;
export const MAX_PENDING_ACTIONS = 8;
export const DAY_LEDGERS = 17_280;
export const MIN_MODULE_TIMELOCK = 17_280;
export const MIN_UPGRADE_TIMELOCK = 34_560;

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

export const AUTH_TIER = Object.freeze({
  MODULE: 1,
  OWNER: 2,
  PASSKEY: 3,
  PQ: 4,
});

export const ACTION_KIND = Object.freeze({
  TRANSFER: 1,
  CALL: 2,
  AUTH_TRANSFER: 3,
});

export const AUDIT_TIER = Object.freeze({
  COMMUNITY: 0,
  VERIFIED: 1,
  AUDITED: 2,
  REVOKED: 3,
});

const CAP_META = Object.freeze([
  {
    bit: CAP.VALIDATE_AUTH,
    key: "VALIDATE_AUTH",
    risk: "high",
    en: "Verify smart-account signatures in __check_auth",
    vi: "Xác thực chữ ký smart-account trong __check_auth",
  },
  {
    bit: CAP.PRE_EXEC_HOOK,
    key: "PRE_EXEC_HOOK",
    risk: "medium",
    en: "Inspect, delay, step-up, or block outgoing actions before execution",
    vi: "Kiểm tra, trì hoãn, yêu cầu nâng bậc bảo mật hoặc chặn giao dịch trước khi chạy",
  },
  {
    bit: CAP.POST_EXEC_HOOK,
    key: "POST_EXEC_HOOK",
    risk: "low",
    en: "Observe completed actions for telemetry or velocity tracking",
    vi: "Ghi nhận giao dịch đã hoàn tất để theo dõi tần suất / rủi ro",
  },
  {
    bit: CAP.EXEC_TRANSFER,
    key: "EXEC_TRANSFER",
    risk: "high",
    en: "Transfer tokens within Kernel-enforced rolling spend caps",
    vi: "Chuyển token trong hạn mức chi tiêu theo chu kỳ do Kernel kiểm soát",
  },
  {
    bit: CAP.EXEC_CALL,
    key: "EXEC_CALL",
    risk: "high",
    en: "Invoke external contracts (cannot target the vault itself or other modules)",
    vi: "Gọi contract bên ngoài (bị cấm gọi lại vault hoặc module khác)",
  },
  {
    bit: CAP.EMERGENCY_FREEZE,
    key: "EMERGENCY_FREEZE",
    risk: "medium",
    en: "Trigger emergency vault freeze (cannot unfreeze or transfer funds)",
    vi: "Kích hoạt đóng băng khẩn cấp vault (không thể mở khóa hoặc rút tiền)",
  },
  {
    bit: CAP.QUEUE_ACTION,
    key: "QUEUE",
    risk: "low",
    en: "Queue delayed actions for owner approval",
    vi: "Đưa hành động vào hàng đợi chờ chủ ví duyệt",
  },
  {
    bit: CAP.RECOVERY,
    key: "RECOVERY",
    risk: "high",
    en: "Unfreeze the vault or rotate owner key via approved recovery quorum",
    vi: "Mở khóa vault hoặc đổi khóa chủ ví qua hội đồng khôi phục hợp lệ",
  },
]);

export function describeCapabilities(mask, lang = "en") {
  const m = Number(mask) >>> 0;
  const items = [];
  for (const entry of CAP_META) {
    if ((m & entry.bit) !== 0) {
      items.push({
        bit: entry.bit,
        key: entry.key,
        risk: entry.risk,
        label: lang === "vi" ? entry.vi : entry.en,
      });
    }
  }
  const unknownBits = m & ~CAP_ALL_KNOWN;
  return {
    mask: m,
    items,
    unknownBits,
    hasHighRisk: items.some((i) => i.risk === "high"),
  };
}

export function validateInstallRequest(manifest, grantedCaps) {
  const errors = [];
  const warnings = [];
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, errors: ["manifest_required"], warnings };
  }
  if (manifest.abi_version !== VAULT_OS_ABI_VERSION) {
    errors.push(`abi_mismatch:expected_${VAULT_OS_ABI_VERSION}_got_${manifest.abi_version}`);
  }
  const req = Number(manifest.requested_caps ?? manifest.requestedCaps ?? 0) >>> 0;
  const granted = Number(grantedCaps) >>> 0;
  if ((req & ~CAP_ALL_KNOWN) !== 0) {
    errors.push("manifest_has_unknown_caps");
  }
  if ((granted & ~CAP_ALL_KNOWN) !== 0) {
    errors.push("granted_has_unknown_caps");
  }
  if ((granted & ~req) !== 0) {
    errors.push("capability_overgrant");
  }
  const desc = describeCapabilities(granted);
  if (desc.hasHighRisk) {
    warnings.push("high_risk_capabilities_granted");
  }
  if ((granted & CAP.EXEC_TRANSFER) !== 0) {
    warnings.push("requires_kernel_spend_cap");
  }
  if (manifest.audit_tier === AUDIT_TIER.REVOKED) {
    errors.push("module_revoked_in_registry");
  }
  return { valid: errors.length === 0, errors, warnings, capabilities: desc };
}
