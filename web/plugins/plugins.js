// Bell Vault OS - Live On-Chain Plugin Store & Config Simulator
// Zero CDN, zero inline scripts, zero .innerHTML, 100% EN/VI parity.
import { WALLET_CONFIG } from "../config.js?v=4.7.0";

const RPC_URL = WALLET_CONFIG?.rpc || "https://soroban-testnet.stellar.org";
const PASSPHRASE = WALLET_CONFIG?.networkPassphrase || "Test SDF Network ; September 2015";
const EXPERT_CONTRACT = "https://stellar.expert/explorer/testnet/contract/";
const LANG_KEY = "bell_wallet_lang";

const KIND = { VALIDATOR: 1, POLICY: 2, EXECUTOR: 4, GUARDIAN: 8 };
const CAP = {
  VALIDATE_AUTH: 1,
  PRE_EXEC_HOOK: 2,
  POST_EXEC_HOOK: 4,
  EXEC_TRANSFER: 8,
  EXEC_CALL: 16,
  EMERGENCY_FREEZE: 32,
  QUEUE_ACTION: 64,
  RECOVERY: 128,
};

const CAP_META = [
  { bit: CAP.VALIDATE_AUTH, key: "AUTH", high: true },
  { bit: CAP.PRE_EXEC_HOOK, key: "PRE-HOOK", high: false },
  { bit: CAP.POST_EXEC_HOOK, key: "POST-HOOK", high: false },
  { bit: CAP.EXEC_TRANSFER, key: "TRANSFER", high: true },
  { bit: CAP.EXEC_CALL, key: "CALL", high: true },
  { bit: CAP.EMERGENCY_FREEZE, key: "FREEZE", high: false },
  { bit: CAP.QUEUE_ACTION, key: "QUEUE", high: false },
  { bit: CAP.RECOVERY, key: "RECOVERY", high: true },
];

const PLUGIN_COPY = {
  adaptive: {
    name: "Adaptive Policy",
    en: "Dynamic soft/hard spending thresholds: small payments pass instantly, medium transfers enter cooldown delay, large moves require ML-DSA-44 step-up.",
    vi: "Ngưỡng chi tiêu động soft/hard: khoản nhỏ đi ngay, khoản vừa chờ cooldown, khoản lớn bắt buộc nâng mức chữ ký ML-DSA-44.",
    wasmSize: "6,130 B",
    fields: [
      { key: "soft", labelEn: "Soft Limit (XLM)", labelVi: "Ngưỡng mềm (XLM)", value: "5" },
      { key: "hard", labelEn: "Hard Limit (XLM)", labelVi: "Ngưỡng cứng (XLM)", value: "15" },
      { key: "cool", labelEn: "Cooldown (ledgers)", labelVi: "Chờ (ledger)", value: "6" },
    ],
  },
  canary: {
    name: "Canary Guard",
    en: "Honeypot tripwire guardian. If a designated watcher detects compromise on a decoy account, it immediately freezes the entire vault.",
    vi: "Lính canh bẫy Canary. Khi tài khoản mồi phát hiện dấu hiệu xâm nhập, plugin lập tức đóng băng toàn bộ két.",
    wasmSize: "3,337 B",
    fields: [
      { key: "watcher", labelEn: "Watcher Address (G…/C…)", labelVi: "Địa chỉ canh (G…/C…)", value: "GDGJZJMI36MZQ4VW6XSRJNMJVECBFEZIVOPXKYO6OUHJZH537GDBHA2J" },
    ],
  },
  x402escrow: {
    name: "Agent Escrow (ATP)",
    en: "Agent Trust Protocol v2: optimistic AI x402 payments with merchant bonds, 20% fraud slashing, Dual-Agent Consensus, reputation, and 1-tap kill-switch.",
    vi: "Giao thức Tín nhiệm Agent v2: thanh toán AI x402 kèm ký quỹ Merchant Bond, phạt slash 20%, đồng thuận 2 Agent, điểm uy tín và nút cắt khẩn cấp.",
    wasmSize: "17,588 B",
    fields: [
      { key: "maxTx", labelEn: "Max per TX (XLM)", labelVi: "Trần mỗi TX (XLM)", value: "10" },
      { key: "dispute", labelEn: "Dispute Window (ledgers)", labelVi: "Cửa sổ khiếu nại (ledger)", value: "60" },
    ],
  },
  passkey: {
    name: "Passkey Validator",
    en: "Verifies WebAuthn P-256 (Tag 0x02 with strict JSON + signCount anti-replay) and domain-separated raw P-256 (Tag 0x01 for Air-Gapped Cold Signer).",
    vi: "Xác thực WebAuthn P-256 (Tag 0x02 kiểm soát JSON + signCount chống replay) và Raw P-256 tách domain (Tag 0x01 cho Ví Lạnh ngoại tuyến).",
    wasmSize: "9,547 B",
    fields: [
      { key: "pkHex", labelEn: "P-256 Public Key (65B 04… hex)", labelVi: "Khóa công khai P-256 (65B 04… hex)", value: "" },
      { key: "rpId", labelEn: "Relying Party ID", labelVi: "Tên miền RP ID", value: "bell.astroteam.site" },
    ],
  },
  velocity: {
    name: "Velocity Guard",
    en: "Rolling-window anti-micro-drain guard limiting both total transaction count and cumulative outflow volume before attackers can split drains.",
    vi: "Khiên chống rút rỉa theo cửa sổ trượt: giới hạn đồng thời số lượng giao dịch và tổng khối lượng rút.",
    wasmSize: "6,660 B",
    fields: [
      { key: "window", labelEn: "Window (ledgers)", labelVi: "Cửa sổ (ledger)", value: "17280" },
      { key: "maxTx", labelEn: "Max TX Count", labelVi: "Số TX tối đa", value: "10" },
      { key: "maxVol", labelEn: "Max Volume (XLM)", labelVi: "Tổng tối đa (XLM)", value: "500" },
    ],
  },
  gassponsor: {
    name: "Gas Sponsor Paymaster",
    en: "Zero-XLM UX paymaster: reimburses gas-sponsoring relayers in USDC/XLM bounded by max_fee_per_tx, replay-safe nonce, and Kernel ModuleSpendCap.",
    vi: "Trạm trả phí gas không cần XLM: hoàn phí cho relayer bằng USDC/XLM có trần max_fee_per_tx, nonce chống replay và hạn mức Kernel.",
    wasmSize: "5,820 B",
    fields: [
      { key: "token", labelEn: "Fee Token SAC (C…)", labelVi: "Token trả phí SAC (C…)", value: WALLET_CONFIG?.circleUsdcSac || "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA" },
      { key: "maxFee", labelEn: "Max Fee / TX (units)", labelVi: "Phí tối đa / TX (đơn vị)", value: "1" },
    ],
  },
  moneypipes: {
    name: "Reactive Money-Pipes",
    en: "Permissionless recurring transfers, allowances, and treasury sweeps with capped keeper tips (<= 5%) and strict interval enforcement.",
    vi: "Đường ống dòng tiền tự động: thanh toán định kỳ, trợ cấp và quét ngân quỹ do bất kỳ keeper nào kích hoạt (tip <= 5%).",
    wasmSize: "7,940 B",
    fields: [
      { key: "minInt", labelEn: "Min Interval (ledgers)", labelVi: "Chu kỳ tối thiểu (ledger)", value: "12" },
    ],
  },
  socialrec: {
    name: "Social Recovery",
    en: "Seedless M-of-N guardian quorum recovery with timelock, single-use validator digest authorization, owner cancel, and instant guardian emergency freeze.",
    vi: "Khôi phục xã hội M-of-N guardian không cần seed phrase kèm timelock, xác thực digest dùng 1 lần, quyền huỷ và đóng băng khẩn cấp.",
    wasmSize: "10,832 B",
    fields: [
      { key: "guardians", labelEn: "Guardian Addresses (comma-separated G…)", labelVi: "Địa chỉ Guardian (cách nhau dấu phẩy G…)", value: "" },
      { key: "threshold", labelEn: "Quorum Threshold", labelVi: "Ngưỡng đồng thuận", value: "1" },
      { key: "timelock", labelEn: "Timelock (ledgers)", labelVi: "Thời gian khoá (ledger)", value: "20" },
    ],
  },
  timecap: {
    name: "Time Capsule",
    en: "Dead-man-switch inheritance vault with optional cliff and linear vesting. Owner heartbeat resets countdown before claims begin; CEI-hardened claim payout.",
    vi: "Két thừa kế hẹn giờ kèm cliff và giải ngân tuyến tính (linear vesting). Nhịp tim chủ ví đặt lại bộ đếm trước khi người thừa kế rút tiền.",
    wasmSize: "8,596 B",
    fields: [
      { key: "minInactivity", labelEn: "Min Inactivity (ledgers)", labelVi: "Ngưỡng bất hoạt tối thiểu (ledger)", value: "17280" },
    ],
  },
  treasury: {
    name: "Team Treasury",
    en: "M-of-N multi-signer treasury with recipient/amount-bound approvals, permissionless quorum execution, and optional auto-limit policy hook blocking oversized direct spends.",
    vi: "Ngân quỹ nhóm M-of-N với phê duyệt ràng buộc người nhận/số lượng, thực thi không cần quyền khi đủ chữ ký và hook hạn mức chi tự động.",
    wasmSize: "11,196 B",
    fields: [
      { key: "signers", labelEn: "Signer Addresses (comma-separated G…)", labelVi: "Địa chỉ thành viên (cách nhau dấu phẩy G…)", value: "" },
      { key: "threshold", labelEn: "Quorum Threshold", labelVi: "Ngưỡng đồng thuận", value: "2" },
      { key: "autoLimit", labelEn: "Direct Auto-Limit (XLM)", labelVi: "Hạn mức chi trực tiếp (XLM)", value: "10" },
    ],
  },
};

const I18N = {
  vi: {
    nav_home: "Trang chủ",
    nav_plugins: "Plugin Store",
    nav_scanner: "Quét ví",
    nav_x402: "x402",
    nav_claim: "Thừa kế",
    nav_cold: "Cold Signer",
    nav_docs: "Tài liệu",
    nav_cta: "Tải Extension",
    ps_kicker: "BELL VAULT OS - SỔ ĐĂNG KÝ MODULE ON-CHAIN",
    ps_h1: "Chợ Plugin cho Tài Khoản Stellar Dạng Module",
    ps_sub: "Đọc trực tiếp từ BellModuleRegistry trên Stellar Testnet. Mọi plugin đều giới hạn quyền tối thiểu, kiểm thử nội bộ và tháo lắp không cần đổi địa chỉ ví.",
    ps_kpi_reg: "Hợp đồng Registry",
    ps_kpi_count: "Plugin đã đăng ký",
    ps_kpi_abi: "ABI / Mạng",
    ps_kpi_abi_v: "ABI v1 (Protocol 30)",
    ps_kpi_kernel: "Micro-Kernel",
    ps_sync_init: "Đang tải từ snapshot xác thực, đang đồng bộ RPC…",
    ps_btn_refresh: "Làm mới Registry",
    ps_btn_connect: "Kết nối Extension",
    ps_f_all: "Tất cả",
    ps_f_val: "Xác thực",
    ps_f_pol: "Chính sách",
    ps_f_exec: "Thực thi",
    ps_f_guard: "Canh gác",
    ps_search_ph: "Tìm plugin, quyền hạn, contract ID…",
    ps_empty: "Không có plugin nào khớp bộ lọc hiện tại.",
    ps_ins_tag: "MÔ PHỎNG CẤU HÌNH & LỆNH CLI",
    ps_ins_h: "Chọn một plugin phía trên để kiểm tra",
    ps_ins_p: "Xem payload nhị phân on_install, mặt nạ quyền hạn và sao chép lệnh Soroban CLI sẵn dùng.",
    ps_btn_hex: "Chép Hex cấu hình",
    ps_btn_cli: "Chép lệnh CLI",
    ps_btn_exp: "Explorer ↗",
    ps_lbl_hex: "Bytes cấu hình on_install (hex)",
    ps_lbl_cli: "Lệnh cài đặt Soroban CLI (Testnet)",
    ps_dev_tag: "CHUẨN MODULE MỞ",
    ps_dev_h: "Viết Plugin Vault OS chỉ với 3 hàm",
    ps_dev_p: "Mọi hợp đồng Soroban triển khai manifest, on_install và on_uninstall đều gắn vào Bell Vault OS với quyền tối thiểu mà không cần sửa Kernel.",
    ps_dev_docs: "Đọc chuẩn Vault OS →",
    ps_dev_scan: "Quét sức khoẻ ví →",
    foot_tag: "Ví Stellar Modular Quantum Vault OS",
    ft_priv: "Quyền riêng tư",
  },
  en: {
    nav_home: "Homepage",
    nav_plugins: "Plugins",
    nav_scanner: "Scanner",
    nav_x402: "x402",
    nav_claim: "Claim",
    nav_cold: "Cold Signer",
    nav_docs: "Docs",
    nav_cta: "Download Extension",
    ps_kicker: "BELL VAULT OS - ON-CHAIN MODULE REGISTRY",
    ps_h1: "Plugin Store for Modular Stellar Accounts",
    ps_sub: "Read-only view of BellModuleRegistry on Stellar Testnet. Every plugin is capability-scoped, internally tested, and hot-swappable without replacing your vault address.",
    ps_kpi_reg: "Registry Contract",
    ps_kpi_count: "Registered Modules",
    ps_kpi_abi: "ABI / Network",
    ps_kpi_abi_v: "ABI v1 (Protocol 30)",
    ps_kpi_kernel: "Micro-Kernel",
    ps_sync_init: "Hydrated from verified snapshot, syncing RPC…",
    ps_btn_refresh: "Refresh Registry",
    ps_btn_connect: "Connect Extension",
    ps_f_all: "All",
    ps_f_val: "Validator",
    ps_f_pol: "Policy",
    ps_f_exec: "Executor",
    ps_f_guard: "Guardian",
    ps_search_ph: "Search plugins, capabilities, contract ID…",
    ps_empty: "No plugin matches the selected filter.",
    ps_ins_tag: "CONFIG SIMULATOR & CLI SNIPPET",
    ps_ins_h: "Select any plugin above to inspect",
    ps_ins_p: "Inspect binary on_install configuration payloads, requested capability masks, and copy a ready-to-run Soroban CLI invoke command.",
    ps_btn_hex: "Copy Config Hex",
    ps_btn_cli: "Copy CLI Command",
    ps_btn_exp: "Explorer ↗",
    ps_lbl_hex: "Encoded on_install Config Bytes (hex)",
    ps_lbl_cli: "Soroban Install Command (Testnet)",
    ps_dev_tag: "OPEN MODULAR STANDARD",
    ps_dev_h: "Build a Vault OS Plugin in 3 Functions",
    ps_dev_p: "Any Soroban contract exposing manifest, on_install, and on_uninstall can plug into Bell Vault OS with least-privilege capability bitmasks and zero kernel changes.",
    ps_dev_docs: "Read Vault OS Spec →",
    ps_dev_scan: "Scan a Vault →",
    foot_tag: "Modular Quantum Vault OS on Stellar",
    ft_priv: "Privacy",
  },
};

const el = (id) => document.getElementById(id);
let lang = (() => {
  try {
    const v = localStorage.getItem(LANG_KEY) || localStorage.getItem("bell_lang");
    return v === "vi" ? "vi" : "en";
  } catch {
    return "en";
  }
})();
let activeKind = "all";
let searchQuery = "";
let plugins = [];
let selectedModule = "";
let configState = {};

const shortAddr = (a) => (a && a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a || "—");
const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const u32be = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, false); return b; };
const i128be = (v) => {
  let n = BigInt(v);
  if (n < 0n) n = 0n;
  const b = new Uint8Array(16);
  for (let i = 15; i >= 0; i -= 1) { b[i] = Number(n & 0xffn); n >>= 8n; }
  return b;
};
const concat = (...arrs) => {
  const len = arrs.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(len);
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
};

function buildSnapshotFallback() {
  const m = WALLET_CONFIG?.vaultOs?.modules || {};
  const list = [];
  if (m.adaptivePolicy) list.push({ id: "adaptive", version: 1, module: m.adaptivePolicy.id, wasm_hash: m.adaptivePolicy.wasmHash, kind_mask: KIND.POLICY, requested_caps: CAP.PRE_EXEC_HOOK | CAP.POST_EXEC_HOOK, audit_tier: 2 });
  if (m.canaryGuard) list.push({ id: "canary", version: 1, module: m.canaryGuard.id, wasm_hash: m.canaryGuard.wasmHash, kind_mask: KIND.GUARDIAN, requested_caps: CAP.EMERGENCY_FREEZE, audit_tier: 2 });
  if (m.agentEscrowV2 || m.agentEscrow) {
    const a = m.agentEscrowV2 || m.agentEscrow;
    list.push({ id: "x402escrow", version: a.version || 2, module: a.id, wasm_hash: a.wasmHash, kind_mask: KIND.EXECUTOR | KIND.POLICY, requested_caps: CAP.EXEC_TRANSFER | CAP.PRE_EXEC_HOOK, audit_tier: 2 });
  }
  if (m.passkeyValidator) list.push({ id: "passkey", version: m.passkeyValidator.version || 2, module: m.passkeyValidator.id, wasm_hash: m.passkeyValidator.wasmHash, kind_mask: KIND.VALIDATOR, requested_caps: CAP.VALIDATE_AUTH, audit_tier: 1 });
  if (m.velocityGuard) list.push({ id: "velocity", version: 1, module: m.velocityGuard.id, wasm_hash: m.velocityGuard.wasmHash, kind_mask: KIND.POLICY, requested_caps: CAP.PRE_EXEC_HOOK | CAP.POST_EXEC_HOOK, audit_tier: 2 });
  if (m.gasSponsor) list.push({ id: "gassponsor", version: 1, module: m.gasSponsor.id, wasm_hash: m.gasSponsor.wasmHash, kind_mask: KIND.EXECUTOR, requested_caps: CAP.EXEC_TRANSFER, audit_tier: 2 });
  if (m.moneyPipes) list.push({ id: "moneypipes", version: 1, module: m.moneyPipes.id, wasm_hash: m.moneyPipes.wasmHash, kind_mask: KIND.EXECUTOR, requested_caps: CAP.EXEC_TRANSFER, audit_tier: 2 });
  if (m.socialRecovery) list.push({ id: "socialrec", version: m.socialRecovery.version || 2, module: m.socialRecovery.id, wasm_hash: m.socialRecovery.wasmHash, kind_mask: KIND.GUARDIAN | KIND.VALIDATOR, requested_caps: CAP.EMERGENCY_FREEZE | CAP.VALIDATE_AUTH | CAP.RECOVERY, audit_tier: 1 });
  if (m.timeCapsule) list.push({ id: "timecap", version: m.timeCapsule.version || 1, module: m.timeCapsule.id, wasm_hash: m.timeCapsule.wasmHash, kind_mask: KIND.EXECUTOR, requested_caps: CAP.EXEC_TRANSFER, audit_tier: 1 });
  if (m.teamTreasury) list.push({ id: "treasury", version: m.teamTreasury.version || 1, module: m.teamTreasury.id, wasm_hash: m.teamTreasury.wasmHash, kind_mask: KIND.EXECUTOR | KIND.POLICY, requested_caps: CAP.EXEC_TRANSFER | CAP.PRE_EXEC_HOOK, audit_tier: 1 });
  if (m.agentEscrowV1) list.push({ id: "x402escrow", version: 1, module: m.agentEscrowV1.id, wasm_hash: m.agentEscrowV1.wasmHash, kind_mask: KIND.EXECUTOR | KIND.POLICY, requested_caps: CAP.EXEC_TRANSFER | CAP.PRE_EXEC_HOOK, audit_tier: 2 });
  return list;
}

function tierInfo(tier) {
  const t = Number(tier);
  if (t === 2) return { label: "INTERNAL", cls: "ps-tier-2" };
  if (t === 1) return { label: "VERIFIED", cls: "ps-tier-1" };
  if (t === 3) return { label: "REVOKED", cls: "ps-tier-3" };
  return { label: "COMMUNITY", cls: "ps-tier-0" };
}

function matchesKind(entry, filter) {
  if (filter === "all") return true;
  const km = Number(entry.kind_mask || 0);
  if (filter === "validator") return (km & KIND.VALIDATOR) !== 0;
  if (filter === "policy") return (km & KIND.POLICY) !== 0;
  if (filter === "executor") return (km & KIND.EXECUTOR) !== 0;
  if (filter === "guardian") return (km & KIND.GUARDIAN) !== 0;
  return true;
}

function encodeConfigFor(entry) {
  const id = String(entry.id || "");
  const te = new TextEncoder();
  const s = configState[id] || {};
  if (id === "adaptive") {
    const soft = BigInt(Math.round(Math.max(0, Number(s.soft ?? 5)) * 1e7));
    const hard = BigInt(Math.round(Math.max(Number(s.soft ?? 5), Number(s.hard ?? 15)) * 1e7));
    return concat(i128be(soft), i128be(hard), u32be(Math.max(1, Number(s.cool ?? 6))));
  }
  if (id === "canary") {
    return te.encode(String(s.watcher || "GDGJZJMI36MZQ4VW6XSRJNMJVECBFEZIVOPXKYO6OUHJZH537GDBHA2J").trim());
  }
  if (id === "x402escrow") {
    const maxTx = BigInt(Math.round(Math.max(0.1, Number(s.maxTx ?? 10)) * 1e7));
    return concat(i128be(maxTx), u32be(Math.max(1, Number(s.dispute ?? 60))));
  }
  if (id === "velocity") {
    const vol = BigInt(Math.round(Math.max(1, Number(s.maxVol ?? 500)) * 1e7));
    return concat(u32be(Math.max(1, Number(s.window ?? 17280))), u32be(Math.max(1, Number(s.maxTx ?? 10))), i128be(vol), u32be(360));
  }
  if (id === "passkey") {
    const pkHex = String(s.pkHex || "").trim().replace(/^0x/i, "").toLowerCase();
    const rpId = String(s.rpId || "bell.astroteam.site").trim().toLowerCase();
    if (!/^04[0-9a-f]{128}$/.test(pkHex)) return { bytes: null, error: lang === "vi" ? "Khóa P-256 phải là 65 bytes hex bắt đầu bằng 04." : "Enter a valid 65-byte uncompressed P-256 key hex (04…)." };
    if (!rpId || !/^[a-z0-9.-]+$/.test(rpId)) return { bytes: null, error: lang === "vi" ? "RP ID không hợp lệ." : "Invalid RP ID." };
    const pk = new Uint8Array(65);
    for (let i = 0; i < 65; i += 1) pk[i] = parseInt(pkHex.slice(i * 2, i * 2 + 2), 16);
    return { bytes: concat(pk, te.encode(rpId)), error: "" };
  }
  if (id === "gassponsor") {
    const tok = String(s.token || WALLET_CONFIG?.circleUsdcSac || "").trim();
    if (!/^C[A-Z2-7]{55}$/.test(tok)) return { bytes: null, error: lang === "vi" ? "Token trả phí phải là mã SAC C… (56 ký tự)." : "Fee token must be a valid 56-char SAC contract ID (C…)." };
    const maxFee = BigInt(Math.round(Math.max(0.01, Number(s.maxFee ?? 1)) * 1e7));
    return { bytes: concat(te.encode(tok), i128be(maxFee)), error: "" };
  }
  if (id === "moneypipes") {
    return { bytes: u32be(Math.max(1, Number(s.minInt ?? 12))), error: "" };
  }
  if (id === "socialrec") {
    const rawList = String(s.guardians || "").split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
    const valid = rawList.filter((x) => /^G[A-Z2-7]{55}$/.test(x));
    const unique = Array.from(new Set(valid));
    if (unique.length === 0) return { bytes: null, error: lang === "vi" ? "Cần ít nhất 1 địa chỉ Guardian G… hợp lệ (56 ký tự)." : "Provide at least 1 valid 56-char Guardian address (G…)." };
    if (unique.length > 7) return { bytes: null, error: lang === "vi" ? "Tối đa 7 Guardian." : "Maximum 7 guardians." };
    if (valid.length !== rawList.length) return { bytes: null, error: lang === "vi" ? "Một số địa chỉ Guardian không hợp lệ." : "One or more guardian addresses are invalid." };
    const th = Math.max(1, Number(s.threshold ?? 1));
    if (!Number.isInteger(th) || th > unique.length) return { bytes: null, error: lang === "vi" ? `Ngưỡng phải nằm trong 1..${unique.length}.` : `Threshold must be between 1 and ${unique.length}.` };
    const tl = Math.max(1, Number(s.timelock ?? 20));
    const parts = [u32be(th), u32be(tl), new Uint8Array([unique.length])];
    for (const g of unique) parts.push(te.encode(g));
    return { bytes: concat(...parts), error: "" };
  }
  if (id === "timecap") {
    return { bytes: u32be(Math.max(1, Number(s.minInactivity ?? 17280))), error: "" };
  }
  if (id === "treasury") {
    const rawList = String(s.signers || "").split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
    if (rawList.length === 0) return { bytes: new Uint8Array(0), error: "" };
    const valid = rawList.filter((x) => /^[GC][A-Z2-7]{55}$/.test(x));
    const unique = Array.from(new Set(valid));
    if (unique.length > 7) return { bytes: null, error: lang === "vi" ? "Tối đa 7 thành viên." : "Maximum 7 signers." };
    if (valid.length !== rawList.length) return { bytes: null, error: lang === "vi" ? "Một số địa chỉ thành viên không hợp lệ." : "One or more signer addresses are invalid." };
    const th = Math.max(1, Number(s.threshold ?? 2));
    if (!Number.isInteger(th) || th > unique.length) return { bytes: null, error: lang === "vi" ? `Ngưỡng phải nằm trong 1..${unique.length}.` : `Threshold must be between 1 and ${unique.length}.` };
    const lim = BigInt(Math.round(Math.max(0, Number(s.autoLimit ?? 10)) * 1e7));
    const parts = [u32be(th), i128be(lim), new Uint8Array([unique.length])];
    for (const addr of unique) parts.push(te.encode(addr));
    return { bytes: concat(...parts), error: "" };
  }
  return { bytes: new Uint8Array(0), error: "" };
}

function renderInspector() {
  const entry = plugins.find((p) => p.module === selectedModule) || plugins[0];
  if (!entry) return;
  selectedModule = entry.module;
  const meta = PLUGIN_COPY[entry.id] || { name: entry.id, en: "Vault OS module.", vi: "Module Vault OS.", fields: [] };
  const ti = tierInfo(entry.audit_tier);
  el("ps-ins-title").textContent = `${meta.name} (${entry.id} v${entry.version})`;
  el("ps-ins-tier").textContent = ti.label;
  el("ps-ins-tier").className = `ps-tier ${ti.cls}`;
  el("ps-ins-desc").textContent = lang === "vi" ? meta.vi : meta.en;
  el("ps-ins-explorer").href = `${EXPERT_CONTRACT}${entry.module}`;

  const fieldsHost = el("ps-ins-fields");
  fieldsHost.replaceChildren();
  const s = (configState[entry.id] ||= {});
  for (const f of meta.fields || []) {
    if (s[f.key] === undefined) s[f.key] = f.value;
    const wrap = document.createElement("div");
    wrap.className = "ps-field";
    const fid = `ps-cfg-${entry.id}-${f.key}`;
    const lbl = document.createElement("label");
    lbl.htmlFor = fid;
    lbl.textContent = lang === "vi" ? f.labelVi : f.labelEn;
    const inp = document.createElement("input");
    inp.id = fid;
    inp.className = "ps-input";
    inp.value = String(s[f.key]);
    inp.addEventListener("input", () => {
      s[f.key] = inp.value;
      updateInspectorCode(entry);
    });
    wrap.append(lbl, inp);
    fieldsHost.appendChild(wrap);
  }
  updateInspectorCode(entry);
}

function updateInspectorCode(entry) {
  const res = encodeConfigFor(entry);
  if (res && typeof res === "object" && "error" in res) {
    if (res.error) {
      el("ps-out-hex").textContent = `⚠ ${res.error}`;
      el("ps-out-cli").textContent = `# Fix config error above before invoking CLI:\n# ${res.error}`;
      return;
    }
    const hex = toHex(res.bytes);
    el("ps-out-hex").textContent = hex || "(empty: configure after install)";
    const kernelId = WALLET_CONFIG?.vaultOs?.kernelId || "<KERNEL_ID>";
    el("ps-out-cli").textContent = [
      "stellar contract invoke \\",
      `  --id ${kernelId} \\`,
      "  --network testnet \\",
      "  -- install_module \\",
      `  --module ${entry.module} \\`,
      `  --granted_caps ${Number(entry.requested_caps || 0)} \\`,
      `  --config "${hex}"`,
    ].join("\n");
    return;
  }
  const hex = toHex(res);
  el("ps-out-hex").textContent = hex || "(empty: configure after install)";
  const kernelId = WALLET_CONFIG?.vaultOs?.kernelId || "<KERNEL_ID>";
  el("ps-out-cli").textContent = [
    "stellar contract invoke \\",
    `  --id ${kernelId} \\`,
    "  --network testnet \\",
    "  -- install_module \\",
    `  --module ${entry.module} \\`,
    `  --granted_caps ${Number(entry.requested_caps || 0)} \\`,
    `  --config "${hex}"`,
  ].join("\n");
}

function renderGrid() {
  const grid = el("ps-grid");
  const q = searchQuery.trim().toLowerCase();
  const filtered = plugins.filter((p) => {
    if (!matchesKind(p, activeKind)) return false;
    if (!q) return true;
    const meta = PLUGIN_COPY[p.id];
    const hay = `${p.id} ${p.module} ${meta?.name || ""} ${meta?.en || ""} ${meta?.vi || ""}`.toLowerCase();
    return hay.includes(q);
  });

  grid.replaceChildren();
  el("ps-empty").classList.toggle("hidden", filtered.length > 0);
  const activeCount = plugins.filter((p) => Number(p.audit_tier) !== 3).length;
  el("ps-kpi-count").textContent = lang === "vi" ? `${activeCount} Module` : `${activeCount} Modules`;

  for (const p of filtered) {
    const meta = PLUGIN_COPY[p.id] || { name: p.id, en: "Registered Vault OS plugin.", vi: "Plugin Vault OS đã đăng ký.", wasmSize: "—" };
    const ti = tierInfo(p.audit_tier);
    const card = document.createElement("article");
    card.className = `ps-card is-plugin${p.module === selectedModule ? " is-selected" : ""}`;

    const top = document.createElement("div");
    top.className = "ps-card-top";
    const tWrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "ps-card-title";
    h3.textContent = meta.name;
    const idSub = document.createElement("span");
    idSub.className = "ps-card-id";
    idSub.textContent = `${p.id} v${p.version} (${meta.wasmSize || "on-chain"})`;
    tWrap.append(h3, idSub);
    const pill = document.createElement("span");
    pill.className = `ps-tier ${ti.cls}`;
    pill.textContent = ti.label;
    top.append(tWrap, pill);

    const desc = document.createElement("p");
    desc.className = "ps-desc";
    desc.textContent = lang === "vi" ? meta.vi : meta.en;

    const caps = document.createElement("div");
    caps.className = "ps-caps";
    for (const c of CAP_META) {
      if ((Number(p.requested_caps || 0) & c.bit) !== 0) {
        const cp = document.createElement("span");
        cp.className = `ps-cap-pill${c.high ? " is-high" : ""}`;
        cp.textContent = c.key;
        caps.appendChild(cp);
      }
    }

    const metaRow = document.createElement("div");
    metaRow.className = "ps-meta-row";
    const cLink = document.createElement("a");
    cLink.href = `${EXPERT_CONTRACT}${p.module}`;
    cLink.target = "_blank";
    cLink.rel = "noopener noreferrer";
    cLink.textContent = `${shortAddr(p.module)} ↗`;
    const hashSpan = document.createElement("span");
    hashSpan.textContent = p.wasm_hash ? `wasm ${String(p.wasm_hash).slice(0, 8)}…` : "ABI v1";
    metaRow.append(cLink, hashSpan);

    const actions = document.createElement("div");
    actions.className = "ps-card-actions";
    const btnIns = document.createElement("button");
    btnIns.type = "button";
    btnIns.className = "btn secondary sm";
    btnIns.textContent = lang === "vi" ? "Kiểm tra & Cấu hình" : "Inspect & Configure";
    btnIns.addEventListener("click", () => {
      selectedModule = p.module;
      renderGrid();
      renderInspector();
      el("ps-inspector")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    const btnCopy = document.createElement("button");
    btnCopy.type = "button";
    btnCopy.className = "btn ghost sm";
    btnCopy.textContent = lang === "vi" ? "Chép ID" : "Copy ID";
    btnCopy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(p.module);
        btnCopy.textContent = "✓";
        setTimeout(() => { btnCopy.textContent = lang === "vi" ? "Chép ID" : "Copy ID"; }, 1200);
      } catch { /* ignore */ }
    });
    actions.append(btnIns, btnCopy);

    card.append(top, desc, caps, metaRow, actions);
    grid.appendChild(card);
  }
}

async function syncLiveRegistry() {
  const statusEl = el("ps-live-status");
  const regId = WALLET_CONFIG?.vaultOs?.registryId;
  const sdk = globalThis.StellarSdk;
  if (!regId || !sdk?.rpc?.Server) {
    statusEl.textContent = lang === "vi" ? "Hiển thị dữ liệu snapshot đã kiểm chứng." : "Showing verified registry snapshot.";
    statusEl.className = "ps-chip is-warn";
    return;
  }
  statusEl.textContent = lang === "vi" ? "Đang truy vấn BellModuleRegistry trên Testnet…" : "Querying live BellModuleRegistry on Testnet…";
  statusEl.className = "ps-chip";
  try {
    const server = new sdk.rpc.Server(RPC_URL);
    const dummy = new sdk.Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
    const tx = new sdk.TransactionBuilder(dummy, { fee: "100", networkPassphrase: PASSPHRASE })
      .addOperation(new sdk.Contract(regId).call("list_entries", sdk.xdr.ScVal.scvU32(0), sdk.xdr.ScVal.scvU32(20)))
      .setTimeout(30)
      .build();
    const sim = await server.simulateTransaction(tx);
    if (sdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
    const entries = sdk.scValToNative(sim.result.retval);
    if (Array.isArray(entries) && entries.length > 0) {
      plugins = entries.map((e) => ({
        id: String(e.id || "plugin"),
        version: Number(e.version || 1),
        module: String(e.module || ""),
        wasm_hash: e.wasm_hash instanceof Uint8Array ? toHex(e.wasm_hash) : String(e.wasm_hash || ""),
        kind_mask: Number(e.kind_mask || 0),
        requested_caps: Number(e.requested_caps || 0),
        audit_tier: Number(e.audit_tier ?? 0),
      }));
      // Put latest audited entries first (v2 before v1)
      plugins.sort((a, b) => (Number(a.audit_tier) === 3 ? 1 : 0) - (Number(b.audit_tier) === 3 ? 1 : 0) || (b.version - a.version) || a.id.localeCompare(b.id));
      const activeCount = plugins.filter((p) => Number(p.audit_tier) !== 3).length;
      statusEl.textContent = lang === "vi"
        ? `Trực tiếp từ Soroban Testnet (${activeCount} plugin đang hoạt động)`
        : `Live from Soroban Testnet (${activeCount} active modules)`;
      statusEl.className = "ps-chip is-ok";
      renderGrid();
      renderInspector();
    }
  } catch (err) {
    statusEl.textContent = lang === "vi"
      ? `Dùng snapshot xác thực (RPC: ${err?.message || "offline"})`
      : `Using verified snapshot (RPC: ${err?.message || "offline"})`;
    statusEl.className = "ps-chip is-warn";
  }
}

function applyLang(next) {
  lang = next === "vi" ? "vi" : "en";
  document.documentElement.lang = lang;
  const dict = I18N[lang];
  document.querySelectorAll("[data-i18n]").forEach((n) => {
    const k = n.getAttribute("data-i18n");
    if (k && dict[k]) n.textContent = dict[k];
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((n) => {
    const k = n.getAttribute("data-i18n-ph");
    if (k && dict[k]) n.setAttribute("placeholder", dict[k]);
  });
  document.querySelectorAll(".lang-btn").forEach((b) => b.classList.toggle("active", b.dataset.lang === lang));
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* ignore */ }
  renderGrid();
  renderInspector();
}

const navEl = el("site-nav");
if (navEl) {
  const onScroll = () => navEl.classList.toggle("scrolled", window.scrollY > 24);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

document.querySelectorAll(".lang-btn").forEach((b) => b.addEventListener("click", () => applyLang(b.dataset.lang)));
document.querySelectorAll(".ps-filter").forEach((b) => {
  b.addEventListener("click", () => {
    activeKind = b.dataset.kind || "all";
    document.querySelectorAll(".ps-filter").forEach((x) => x.classList.toggle("active", x === b));
    renderGrid();
  });
});
el("ps-search")?.addEventListener("input", (e) => {
  searchQuery = e.target.value || "";
  renderGrid();
});
el("btn-ps-refresh")?.addEventListener("click", () => syncLiveRegistry());
el("btn-ps-connect")?.addEventListener("click", async () => {
  const btn = el("btn-ps-connect");
  if (!window.bellWallet?.isBellWallet) {
    btn.textContent = lang === "vi" ? "Chưa cài Extension" : "Extension not found";
    return;
  }
  try {
    const acc = await window.bellWallet.requestAccess();
    btn.textContent = `${shortAddr(acc.address || "")} ✓`;
  } catch {
    btn.textContent = lang === "vi" ? "Đã huỷ kết nối" : "Rejected";
  }
});
el("btn-ps-copy-hex")?.addEventListener("click", async () => {
  const txt = el("ps-out-hex").textContent || "";
  try { await navigator.clipboard.writeText(txt); } catch { /* ignore */ }
  const b = el("btn-ps-copy-hex");
  const prev = b.textContent;
  b.textContent = "✓ Copied";
  setTimeout(() => { b.textContent = prev; }, 1200);
});
el("btn-ps-copy-cli")?.addEventListener("click", async () => {
  const txt = el("ps-out-cli").textContent || "";
  try { await navigator.clipboard.writeText(txt); } catch { /* ignore */ }
  const b = el("btn-ps-copy-cli");
  const prev = b.textContent;
  b.textContent = "✓ Copied";
  setTimeout(() => { b.textContent = prev; }, 1200);
});

const regId = WALLET_CONFIG?.vaultOs?.registryId;
if (regId && el("ps-reg-link")) {
  el("ps-reg-link").href = `${EXPERT_CONTRACT}${regId}`;
  el("ps-reg-link").textContent = `${shortAddr(regId)} ↗`;
}

plugins = buildSnapshotFallback();
selectedModule = plugins[0]?.module || "";
applyLang(lang);
syncLiveRegistry();
