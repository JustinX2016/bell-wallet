import { WALLET_CONFIG } from "./config.js?v=4.7.1";

const el = (id) => document.getElementById(id);
const EXPERT_BASE = "https://stellar.expert/explorer/testnet";
const LANG_KEY = "bell_wallet_lang";
const WALLET_VERSION = "4.7.1";

let currentLang = (() => {
  try {
    const v = localStorage.getItem(LANG_KEY) || localStorage.getItem("bell_lang");
    return v === "vi" ? "vi" : "en";
  } catch {
    return "en";
  }
})();
let currentPreview = "vault";

const I18N = {
  vi: {
    page_title: "Bell Wallet v4.7.1 - Ví Stellar Modular Quantum Vault OS",
    nav_plugins: "Plugin Store",
    nav_scanner: "Quét ví",
    nav_x402: "x402",
    nav_claim: "Thừa kế",
    nav_cold: "Cold Signer",
    nav_docs: "Tài liệu",
    nav_cta: "Thêm vào Chrome",
    hero_kicker: "Bell Wallet v4.7.1: Modular Quantum Vault OS",
    hero_h1_a: "Ví Stellar có khiên bảo vệ,",
    hero_h1_b: "vững trước kỷ nguyên lượng tử.",
    hero_sub: "Tốc độ Standard (G…) cho chi tiêu hằng ngày, kết hợp Quantum Vault OS (C…) dạng module với chữ ký hậu lượng tử ML-DSA-44, 10 plugin Vault OS, Vault Swap nguyên tử và kế thừa không cần niềm tin.",
    cta_ext: "Thêm vào Chrome (v4.7.1)",
    cta_ext_zip: "Tải bản ZIP (v4.7.1)",
    cta_plugins: "Khám phá Plugin Store",
    cta_scan: "Quét sức khoẻ ví",
    hero_trust: "Vault tham chiếu đang chạy trên Testnet",
    tel_1: "Block Testnet mới nhất",
    tel_plugins: "Registry Vault OS",
    tel_2: "Mật mã Hậu Lượng Tử",
    tel_4: "Kiến trúc Bảo mật",
    vos_tag: "BELL VAULT OS v1.1 - MICRO-KERNEL DẠNG MODULE",
    vos_h2: "Một nhân 33.6 KB. 10 plugin dạng module.",
    vos_lead: "Lắp hoặc tháo plugin Soroban quyền tối thiểu mà không cần đổi địa chỉ ví, từ Escrow AI Agent và trả phí gas bằng USDC tới Money-Pipes tự động và khôi phục xã hội.",
    vp1_t: "Adaptive Policy",
    vp1_d: "Ngưỡng chi tiêu động soft/hard kèm chờ cooldown và nâng mức PQ.",
    vp2_t: "Canary Guard",
    vp2_d: "Bẫy Honeypot tự đóng băng toàn bộ két khi phát hiện xâm nhập.",
    vp3_t: "Agent Escrow v2",
    vp3_d: "Merchant bond, phạt slash 20%, đồng thuận 2 Agent & kill-switch.",
    vp4_t: "Passkey Validator",
    vp4_d: "WebAuthn P-256 (0x02) + Raw Cold Signer Tag 0x01.",
    vp5_t: "Velocity Guard",
    vp5_d: "Cửa sổ trượt giới hạn số TX và khối lượng chống rút rỉa.",
    vp6_t: "Gas Sponsor",
    vp6_d: "Trả phí gas bằng USDC/XLM, trải nghiệm không cần XLM.",
    vp7_t: "Money-Pipes",
    vp7_d: "Chuyển tiền định kỳ permissionless kèm tip keeper (≤5%).",
    vp8_t: "Social Recovery",
    vp8_d: "Khôi phục M-of-N guardian không cần seed, timelock & đóng băng.",
    vp9_t: "Time Capsule",
    vp9_d: "Mở khóa tuyến tính, nhịp tim check-in & thừa kế theo lịch.",
    vp10_t: "Team Treasury",
    vp10_d: "Đồng thuận M-of-N chữ ký kèm khóa auto-limit fail-closed.",
    vos_cta_store: "Mở Plugin Store →",
    vos_cta_scan: "Quét sức khoẻ ví →",
    vos_cta_docs: "Kiến trúc Vault OS ↗",
    feat_tag: "CÁCH BELL WALLET HOẠT ĐỘNG",
    feat_h2: "Mượt mà khi sử dụng. Vững chắc ở tầng hợp đồng.",
    feat_lead: "Một cụm 12 từ dùng cho tất cả. Bạn có thể chuyển qua lại giữa ví chi tiêu hằng ngày và két hậu lượng tử bất cứ lúc nào.",
    s1_h3: "Standard (G…) & Quantum Vault (C…)",
    s1_p: "Dùng Standard để giao dịch Mainnet, nạp sàn CEX và kết nối dApp chuẩn Freighter. Bật Quantum Vault khi tài sản lớn hơn để áp dụng ML-DSA-44 và hạn mức ngày riêng từng tài sản.",
    mode_1: "Standard",
    mode_2: "Quantum Vault",
    mode_3: "Cold-PQ",
    s2_h3: "Vault Swap nguyên tử (XLM ⇄ USDC)",
    s2_p: "Swap trực tiếp từ Standard qua 1-TX Horizon DEX, hoặc đổi ngay trong Quantum Vault qua BellSwapRouter. Không để lại allowance và luôn kiểm tra trượt giá.",
    s2_li1: "Đối chiếu số dư thực sau swap, bảo đảm mức nhận tối thiểu (min_out)",
    s2_li2: "Tự động áp dụng Panic Freeze, hạn mức ngày & Passkey 2FA",
    s2_li3: "Không phụ thuộc relayer, truy vấn trực tiếp RPC & Horizon",
    s3_h3: "Undo Send, Duress & Chế độ Du lịch",
    s3_p: "Các công tắc an toàn chạy thẳng trên hợp đồng Soroban, giúp hoàn tác giao dịch nhầm trước khi chốt và bảo vệ bạn khi bị ép buộc hay đang di chuyển.",
    s3_li1: "Cửa sổ Undo Send on-chain lên tới 720 block (~1 giờ)",
    s3_li2: "PIN Duress mở ví mồi vô hại không chứa bất kỳ khóa thật nào",
    s3_li3: "Chế độ Du lịch tạm hạ hạn mức ngày và khôi phục bằng 1 chạm",
    s4_h3: "Passkey 0-Gas, Kế thừa & Thẻ AI Agent",
    s4_p: "Duyệt giao dịch bằng sinh trắc điện thoại (0 XLM gas), xuất ClaimKit mã hóa cho người thừa kế và cấp thẻ phụ x402/MCP giới hạn hạn mức cho AI Agent.",
    s4_btn_claim: "Mở Cổng thừa kế →",
    s4_btn_pk: "Tài liệu Passkey 0-Gas ↗",
    chk_tag: "BẢO MẬT PROTOCOL 30",
    chk_h2: "Năm lớp kiểm duyệt on-chain, không đường tắt.",
    chk_lead: "Mọi thao tác trên Quantum Vault đều đi qua 5 bước kiểm tra Soroban. Chỉ cần 1 bước không đạt, giao dịch sẽ hoàn nguyên và không có tiền nào rời két.",
    c1_t: "ML-DSA-44 (CAP-87)",
    c1_d: "Chữ ký hậu lượng tử tách ngữ cảnh chống phát lại xuyên chuỗi.",
    c2_t: "WebAuthn UV (CAP-51)",
    c2_d: "Bắt buộc cờ sinh trắc UV on-chain kèm xác minh PoP cục bộ.",
    c3_t: "Panic Freeze (BW-01)",
    c3_d: "Chặn toàn bộ dòng tiền ra cho tới khi mở khóa bằng ML-DSA-44.",
    c4_t: "Hạn mức từng coin (BW-07)",
    c4_d: "Tách riêng hạn mức ngày và trần địa chỉ lạ cho XLM & USDC.",
    c5_t: "Sàn 24h & Quorum 2/3",
    c5_d: "Bắt buộc chờ tối thiểu 24 giờ và bảo vệ đồng thuận Guardians.",
    chk_docs: "Đọc Kiến trúc Bảo mật →",
    lab_audit: "Báo cáo Kiểm toán ↗",
    dl_tag: "TẢI BELL WALLET v4.7.1",
    dl_h2: "Cài đặt Extension trong 30 giây.",
    dl_lead: "Extension Manifest V3 chủ lực cho Chrome, Brave và Edge. Không tracker, không code từ xa, tự quản 100%.",
    dl1_s1: "Mở trang Bell Wallet trên Chrome Web Store.",
    dl1_s2: "Bấm Thêm vào Chrome và xác nhận cài đặt.",
    dl1_s3: "Ghim Bell Wallet lên thanh công cụ rồi tạo hoặc khôi phục ví.",
    dl1_b1: "Thêm vào Chrome",
    dl1_b2: "Kết nối thử",
    cp_plug_t: "Chợ Plugin Vault OS",
    cp_plug_s: "Xem 10 module live & bytes cấu hình →",
    cp_scan_t: "Quét Sức Khoẻ Lượng Tử",
    cp_scan_s: "Kiểm toán bất kỳ địa chỉ G… / C… trên RPC →",
    cp_cold_t: "Ví Lạnh Ngoại Tuyến (QR)",
    cp_cold_s: "Ký PQ & P-256 offline chuẩn connect-src 'none' →",
    cp_x402_t: "Sandbox x402 & ATP",
    cp_x402_s: "Thử HTTP 402, Escrow v2 & cấu hình MCP →",
    cp_claim_t: "Cổng Nhận Thừa Kế",
    cp_claim_s: "Kiểm chứng Merkle & nhận thừa kế bằng Extension →",
    cp_docs_t: "Tài liệu hướng dẫn",
    cp_docs_s: "Hướng dẫn, chuẩn Vault OS & tham chiếu hợp đồng →",
    foot_tag: "Ví Stellar có khiên bảo vệ",
    ft_docs: "Tài liệu",
    ft_priv: "Quyền riêng tư",
    ext_idle: "Cài Extension v4.7.1 rồi bấm \"Kết nối thử\" để mở hộp thoại duyệt.",
    ext_found: "Đã phát hiện Bell Wallet Extension v{v}. Bấm \"Kết nối thử\" để kiểm tra.",
    ext_missing: "Chưa phát hiện Extension. Cài Bell Wallet từ Chrome Web Store rồi tải lại trang.",
    ext_opening: "Đang mở hộp thoại duyệt trên Bell Wallet Extension…",
    ext_ok: "ĐÃ KẾT NỐI:\n",
  },
  en: {
    page_title: "Bell Wallet v4.7.1 - Modular Quantum Vault OS on Stellar",
    nav_plugins: "Plugins",
    nav_scanner: "Scanner",
    nav_x402: "x402",
    nav_claim: "Claim",
    nav_cold: "Cold Signer",
    nav_docs: "Docs",
    nav_cta: "Add to Chrome",
    hero_kicker: "Bell Wallet v4.7.1: Modular Quantum Vault OS",
    hero_h1_a: "The Guarded Stellar Wallet,",
    hero_h1_b: "built for the quantum era.",
    hero_sub: "Everyday Standard (G…) speed paired with a modular Quantum Vault OS (C…) enforcing post-quantum ML-DSA-44, 10 Vault OS plugins, atomic Vault Swap, and zero-trust inheritance.",
    cta_ext: "Add to Chrome (v4.7.1)",
    cta_ext_zip: "Download ZIP (v4.7.1)",
    cta_plugins: "Explore Plugin Store",
    cta_scan: "Scan Wallet Health",
    hero_trust: "Reference vault live on Testnet",
    tel_1: "Latest Testnet Ledger",
    tel_plugins: "Vault OS Registry",
    tel_2: "Quantum Crypto",
    tel_4: "Security Audit",
    vos_tag: "BELL VAULT OS v1.1 - MODULAR MICRO-KERNEL",
    vos_h2: "One 33.6 KB kernel. Ten modular plugins.",
    vos_lead: "Add or remove least-privilege Soroban plugins without changing your vault address, from AI Agent Escrow and Gasless USDC Paymaster to Reactive Money-Pipes and Social Recovery.",
    vp1_t: "Adaptive Policy",
    vp1_d: "Dynamic soft/hard caps with cooldown delay and PQ step-up.",
    vp2_t: "Canary Guard",
    vp2_d: "Honeypot tripwire that freezes the entire vault on intrusion.",
    vp3_t: "Agent Escrow v2",
    vp3_d: "Merchant bond, 20% fraud slash, Dual-Agent Consensus & kill-switch.",
    vp4_t: "Passkey Validator",
    vp4_d: "WebAuthn P-256 (0x02) + Raw Cold Signer Tag 0x01.",
    vp5_t: "Velocity Guard",
    vp5_d: "Rolling-window TX count and volume cap blocking micro-drains.",
    vp6_t: "Gas Sponsor",
    vp6_d: "Zero-XLM UX paymaster reimbursing relayers in USDC/XLM.",
    vp7_t: "Money-Pipes",
    vp7_d: "Permissionless recurring transfers with capped keeper tips (≤5%).",
    vp8_t: "Social Recovery",
    vp8_d: "Seedless M-of-N guardian quorum, timelock & instant freeze.",
    vp9_t: "Time Capsule",
    vp9_d: "Linear vesting, dead-man heartbeat & delayed heir payouts.",
    vp10_t: "Team Treasury",
    vp10_d: "M-of-N signer quorum with fail-closed auto-limit guards.",
    vos_cta_store: "Open Plugin Store →",
    vos_cta_scan: "Quantum Health Scanner →",
    vos_cta_docs: "Vault OS Architecture ↗",
    feat_tag: "HOW BELL WALLET WORKS",
    feat_h2: "Built to feel effortless. Engineered to stay unbreakable.",
    feat_lead: "One 12-word recovery phrase unlocks everything. Switch between everyday speed and post-quantum protection whenever you want.",
    s1_h3: "Standard (G…) & Quantum Vault (C…)",
    s1_p: "Use Standard for instant Mainnet payments, CEX deposits, and Freighter dApps. Switch to Quantum Vault whenever balances grow for ML-DSA-44 verification and per-asset daily caps.",
    mode_1: "Standard",
    mode_2: "Quantum Vault",
    mode_3: "Cold-PQ",
    s2_h3: "Atomic Vault Swap (XLM ⇄ USDC)",
    s2_p: "Trade directly from Standard via 1-TX Horizon DEX, or swap inside your Quantum Vault through BellSwapRouter with no lingering token allowance and built-in slippage checks.",
    s2_li1: "Direct balance-delta check guarantees min_out on every swap",
    s2_li2: "Auto-enforces Panic Freeze, daily caps & Passkey 2FA",
    s2_li3: "No relayer SPOF: direct Stellar RPC & Horizon quotes",
    s3_h3: "Undo Send, Duress & Travel Mode",
    s3_p: "Safety switches enforced directly by the Soroban contract. Stop mistakes before they settle, and stay protected under coercion or while traveling.",
    s3_li1: "On-chain Undo Send grace window up to 720 ledgers (~1 hour)",
    s3_li2: "Duress PIN opens a harmless decoy wallet with zero real secrets",
    s3_li3: "Travel Mode temporarily clamps daily caps and restores cleanly",
    s4_h3: "Passkey, Legacy & AI Agent Cards",
    s4_p: "Approve daily transfers with phone biometrics (0 XLM gas), hand heirs encrypted ClaimKits for trustless recovery, and issue scoped x402/MCP Sub-Cards for AI agents.",
    s4_btn_claim: "Open Claim Portal →",
    s4_btn_pk: "0-Gas Passkey Docs ↗",
    chk_tag: "PROTOCOL 30 SECURITY",
    chk_h2: "Five on-chain gates, zero shortcuts.",
    chk_lead: "Every Quantum Vault action has to pass five Soroban checks. If any check fails, the transaction reverts and nothing leaves your vault.",
    c1_t: "ML-DSA-44 (CAP-87)",
    c1_d: "Domain-separated post-quantum signature with replay protection.",
    c2_t: "WebAuthn UV (CAP-51)",
    c2_d: "Requires biometric User Verified flag and local PoP check.",
    c3_t: "Panic Freeze (BW-01)",
    c3_d: "Blocks every outflow until unlocked with ML-DSA-44.",
    c4_t: "Per-Asset Caps (BW-07)",
    c4_d: "Independent daily and unknown-recipient limits for XLM & USDC.",
    c5_t: "24h Floor & Quorum",
    c5_d: "Minimum 24h exit cooldown and 2-of-3 Guardian protection.",
    chk_docs: "Read Security Architecture →",
    lab_audit: "Security Audit Report ↗",
    dl_tag: "GET BELL WALLET v4.7.1",
    dl_h2: "Install the Extension in 30 seconds.",
    dl_lead: "Flagship Manifest V3 extension for Chrome, Brave, and Edge. Zero trackers, zero remote code, 100% self-custodial.",
    dl1_s1: "Open Bell Wallet on the Chrome Web Store.",
    dl1_s2: "Click Add to Chrome and confirm installation.",
    dl1_s3: "Pin Bell Wallet to your toolbar and create or restore your wallet.",
    dl1_b1: "Add to Chrome",
    dl1_b2: "Test Connect",
    cp_plug_t: "Vault OS Plugin Store",
    cp_plug_s: "Inspect 10 live modules & config bytes →",
    cp_scan_t: "Quantum Health Scanner",
    cp_scan_s: "Audit any G… or C… address on live RPC →",
    cp_cold_t: "Air-Gapped Cold Signer",
    cp_cold_s: "Offline connect-src 'none' PQ & P-256 QR signer →",
    cp_x402_t: "x402 & ATP Sandbox",
    cp_x402_s: "Probe HTTP 402, Escrow v2 bonds & MCP configs →",
    cp_claim_t: "Heir Claim Portal",
    cp_claim_s: "Verify Merkle proofs & claim with Extension →",
    cp_docs_t: "Documentation",
    cp_docs_s: "Guides, Vault OS spec & contract reference →",
    foot_tag: "The Guarded Stellar Wallet",
    ft_docs: "Docs",
    ft_priv: "Privacy",
    ext_idle: "Install Extension v4.7.1, then click \"Test Connect\" to trigger the live approval dialog.",
    ext_found: "Bell Wallet Extension v{v} detected. Click \"Test Connect\" to test dApp signing.",
    ext_missing: "Extension not detected in this browser. Install Bell Wallet from the Chrome Web Store, then refresh.",
    ext_opening: "Opening Bell Wallet approval dialog…",
    ext_ok: "CONNECTED:\n",
  },
};

const PREVIEWS = {
  vi: {
    checking: {
      addr: "GDGJZJ…HA2J",
      badge: "HOT (MAINNET / TESTNET)",
      badgeClass: "wd-badge std",
      rows: [
        ["Khởi tạo", "12 từ BIP-39 (0 TX)", "tag-ok"],
        ["DEX Swap", "1-TX Horizon XLM ⇄ USDC", "tag-blue"],
        ["Tương thích", "CEX & Freighter dApps", "tag-ok"],
      ],
    },
    vault: {
      addr: "CCOGKP…CO6M",
      badge: "PQ SHIELD (ML-DSA-44)",
      badgeClass: "wd-badge",
      rows: [
        ["Chữ ký hậu lượng tử", "CAP-87 / FIPS 204", "tag-ok"],
        ["Hạn mức XLM / USDC", "Tách riêng từng tài sản", "tag-blue"],
        ["Khôi phục tất định", "12 từ tìm lại G… & C…", "tag-ok"],
      ],
    },
    coldpq: {
      addr: "CCOGKP…CO6M",
      badge: "COLD-PQ (ISOLATED)",
      badgeClass: "wd-badge",
      rows: [
        ["Khóa PQ trên Chrome", "Đã gỡ khỏi trình duyệt", "tag-ok"],
        ["Giao dịch vượt trần", "Cần .bellkey.json offline", "tag-blue"],
        ["Sàn rút hẹn giờ", "Tối thiểu 24 giờ", "tag-ok"],
      ],
    },
  },
  en: {
    checking: {
      addr: "GDGJZJ…HA2J",
      badge: "HOT (MAINNET / TESTNET)",
      badgeClass: "wd-badge std",
      rows: [
        ["Onboarding", "12-Word BIP-39 (0 TX)", "tag-ok"],
        ["DEX Swap", "1-TX Horizon XLM ⇄ USDC", "tag-blue"],
        ["Compatibility", "CEX & Freighter dApps", "tag-ok"],
      ],
    },
    vault: {
      addr: "CCOGKP…CO6M",
      badge: "PQ SHIELD (ML-DSA-44)",
      badgeClass: "wd-badge",
      rows: [
        ["Post-Quantum Sig", "CAP-87 / FIPS 204", "tag-ok"],
        ["XLM / USDC Caps", "Independent per asset", "tag-blue"],
        ["Deterministic Salt", "12 words recover G… & C…", "tag-ok"],
      ],
    },
    coldpq: {
      addr: "CCOGKP…CO6M",
      badge: "COLD-PQ (ISOLATED)",
      badgeClass: "wd-badge",
      rows: [
        ["PQ Key in Chrome", "Removed (public only)", "tag-ok"],
        ["Over-Cap Changes", "Offline .bellkey.json required", "tag-blue"],
        ["Exit Cooldown", "24h minimum floor", "tag-ok"],
      ],
    },
  },
};

function t(key) {
  return (I18N[currentLang] && I18N[currentLang][key]) || I18N.en[key] || key;
}

function updatePreviewMode(key) {
  currentPreview = PREVIEWS[currentLang][key] ? key : "vault";
  const p = PREVIEWS[currentLang][currentPreview];
  document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.preview === currentPreview));
  if (el("pv-addr")) el("pv-addr").textContent = p.addr;
  if (el("pv-badge")) {
    el("pv-badge").textContent = p.badge;
    el("pv-badge").className = p.badgeClass;
  }
  const rowsHost = el("pv-rows");
  if (!rowsHost) return;
  rowsHost.replaceChildren();
  for (const [left, right, cls] of p.rows) {
    const d = document.createElement("div");
    d.className = "mp-row";
    const s = document.createElement("span"); s.textContent = left;
    const b = document.createElement("b"); b.className = cls; b.textContent = right;
    d.append(s, b);
    rowsHost.appendChild(d);
  }
}

function updateExtensionIdleText() {
  const out = el("ext-demo-out");
  if (!out) return;
  if (window.bellWallet && window.bellWallet.isBellWallet) {
    out.textContent = t("ext_found").replace("{v}", window.bellWallet.version || WALLET_VERSION);
  } else {
    out.textContent = t("ext_idle");
  }
}

function applyLanguage(lang) {
  currentLang = lang === "vi" ? "vi" : "en";
  try { localStorage.setItem(LANG_KEY, currentLang); } catch {}
  document.documentElement.lang = currentLang;
  document.title = t("page_title");
  document.querySelectorAll(".lang-btn").forEach((x) => x.classList.toggle("active", x.dataset.lang === currentLang));
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const val = t(node.dataset.i18n);
    if (val) node.textContent = val;
  });
  updatePreviewMode(currentPreview);
  updateExtensionIdleText();
}

async function hydrateTelemetry() {
  const trust = el("hero-trust");
  if (trust && WALLET_CONFIG?.walletId) {
    trust.href = `${EXPERT_BASE}/contract/${encodeURIComponent(WALLET_CONFIG.walletId)}`;
    const idEl = el("hero-trust-id");
    if (idEl) idEl.textContent = `${WALLET_CONFIG.walletId.slice(0, 6)}…${WALLET_CONFIG.walletId.slice(-5)}`;
  }
  if (el("tel-ledger")) {
    try {
      const r = await fetch(WALLET_CONFIG?.rpc || "https://soroban-testnet.stellar.org", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestLedger" }),
      });
      const j = await r.json();
      if (j?.result?.sequence) el("tel-ledger").textContent = `#${j.result.sequence}`;
    } catch {}
  }
  if (el("tel-x402")) el("tel-x402").textContent = `v${WALLET_VERSION} (Hardened)`;
}

// Floating nav scroll state
const navEl = el("site-nav");
if (navEl) {
  const onScroll = () => navEl.classList.toggle("scrolled", window.scrollY > 24);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

document.querySelectorAll(".lang-btn").forEach((b) => b.addEventListener("click", () => applyLanguage(b.dataset.lang)));
document.querySelectorAll(".mode-btn").forEach((b) => b.addEventListener("click", () => updatePreviewMode(b.dataset.preview)));

window.addEventListener("bellWallet#initialized", updateExtensionIdleText);
el("btn-test-ext")?.addEventListener("click", async () => {
  const out = el("ext-demo-out");
  if (!window.bellWallet?.isBellWallet) {
    if (out) out.textContent = t("ext_missing");
    return;
  }
  try {
    if (out) out.textContent = t("ext_opening");
    const res = await window.bellWallet.requestAccess();
    if (out) out.textContent = t("ext_ok") + JSON.stringify(res, null, 2);
  } catch (e) {
    if (out) out.textContent = `Error: ${e.message || e}`;
  }
});

applyLanguage(currentLang);
hydrateTelemetry();
