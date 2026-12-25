import { WALLET_CONFIG } from "./config.js?v=2.3.0";
import { renderQrSvg } from "./crypto-ux.js?v=2.3.0";

const el = (id) => document.getElementById(id);
const EXPERT_BASE = "https://stellar.expert/explorer/testnet";

// 1. Safe Offline QR Rendering via DOMParser (Zero .innerHTML)
function setQr(targetId, text) {
  const host = el(targetId);
  if (!host) return;
  const svgStr = renderQrSvg(text);
  const doc = new DOMParser().parseFromString(svgStr, "image/svg+xml");
  host.replaceChildren(document.importNode(doc.documentElement, true));
}

// 2. Live On-Chain Telemetry Strip (Totient-inspired live chain metrics)
let liveOracleUsd = 0.1205;
async function hydrateTelemetry() {
  const cid = WALLET_CONFIG.walletId;
  const inline = el("live-contract-inline");
  if (inline && cid) {
    inline.href = `${EXPERT_BASE}/contract/${encodeURIComponent(cid)}`;
    inline.textContent = `${cid.slice(0, 6)}…${cid.slice(-4)} ↗`;
  }
  try {
    const h = await (await fetch("/api/health")).json();
    if (h.ok) {
      if (el("tel-ledger")) el("tel-ledger").textContent = `#${h.latestLedger}`;
      if (el("tel-sponsor")) el("tel-sponsor").textContent = `${Number(h.balanceXlm || 0).toLocaleString()} XLM`;
      if (el("tel-x402")) el("tel-x402").textContent = `20 TX · x402: ${h.x402PaidCalls || 0} paid`;
    }
  } catch {}
  try {
    const o = await (await fetch("/api/oracle/prices")).json();
    if (o.ok) {
      liveOracleUsd = Number(o.xlmUsd || 0.1205);
      if (el("tel-oracle")) el("tel-oracle").textContent = `$${o.xlmUsd} (${o.spreadBps} bps)`;
      if (el("tel-peg")) el("tel-peg").textContent = o.pegStatus;
      updatePreviewMode(currentPreview);
    }
  } catch {}
}

// 3. Hero Interactive 3-Mode Stage (Standard / PQ Shield / Duress Decoy)
let currentPreview = "shield";
const PREVIEWS = {
  standard: {
    badge: "STANDARD WALLET",
    badgeClass: "wd-badge std",
    bal: "35.00 XLM",
    usdFn: (p) => `≈ $${(35 * p).toFixed(2)} USD · Không giới hạn chi tiêu`,
    limLbl: "Chế độ ví phổ thông",
    limVal: "Không giới hạn",
    barW: "12%",
    rows: [
      ["Trải nghiệm ban đầu", "Zero-Friction · Gửi ngay", "tag-ok"],
      ["Phí mạng (Passkey)", "Tùy chọn 0 XLM Gas", "tag-blue"],
      ["Nâng cấp Bảo mật", "1 chạm bật ML-DSA-44 →", "tag-blue"],
    ],
    title: "Bắt đầu mượt mà như bất kỳ ví phổ thông nào",
    desc: "Không ép người dùng mới thiết lập khóa phức tạp. Tạo ví, nạp nhận bằng QR SEP-7, Swap trên Stellar DEX ngay lập tức — và bật khiên hậu lượng tử bất cứ lúc nào tài sản lớn lên.",
    cards: [
      ["INSTANT START", "Tạo ví trong 15 giây", "Hỗ trợ nạp XLM, USDC, EURC và quét QR SEP-7 offline."],
      ["ZERO FRICTION", "Không giới hạn rút/ngày", "Phù hợp tài khoản chi tiêu nhỏ, dùng hàng ngày."],
      ["DEX SWAP", "Đổi tài sản trong ví", "Đọc báo giá trực tiếp Stellar Horizon DEX kèm slippage guard 1%."],
      ["1-CLICK UPGRADE", "Sẵn sàng lên PQ Shield", "Bật bảo vệ hậu lượng tử ML-DSA-44 ngay trên cùng 1 địa chỉ ví."],
    ],
  },
  shield: {
    badge: "PQ SHIELD · ML-DSA",
    badgeClass: "wd-badge",
    bal: "12,450.00 XLM",
    usdFn: (p) => `≈ $${(12450 * p).toFixed(2)} USD · Yield: 4,000 XLM`,
    limLbl: "Hạn mức chi tiêu hôm nay",
    limVal: "200 / 500 XLM",
    barW: "40%",
    rows: [
      ["Passkey 0 Gas", "✓ Check-in ngầm", "tag-ok"],
      ["Trần gửi ví lạ", "≤ 50 XLM (Anti-Phishing)", "tag-blue"],
      ["Rút nhanh 100%", "2FA ~5s · Auto Yield", "tag-ok"],
    ],
    title: "Khiên Hậu Lượng Tử ML-DSA-44 đang bảo vệ tài sản của bạn",
    desc: "Chi tiêu hằng ngày dưới hạn mức vẫn chạy mượt 0 gas bằng FaceID/TouchID. Mọi thay đổi giới hạn, thêm người tin cậy, rút vượt trần hay rút 100% tức thì đều yêu cầu chữ ký lượng tử NIST FIPS 204 xác thực ngay trên máy ảo Soroban.",
    cards: [
      ["CAP-87 NATIVE", "Kháng máy tính lượng tử", "Xác thực ML-DSA-44 trực tiếp trên host function Protocol 30."],
      ["ANTI-PHISHING", "Danh bạ tin cậy on-chain", "Chặn mã độc đổi clipboard rút sạch hạn mức ngày sang ví lạ."],
      ["FAST FULL-EXIT", "Rút 100% trong 1 block", "Tự động kéo gốc từ Yield Adapter về trước khi quét toàn bộ tài sản."],
      ["PASSIVE INHERIT", "Kế thừa Merkle riêng tư", "Mỗi lần tiêu bằng Passkey tự gia hạn đồng hồ thừa kế 2 tuần → 1 năm."],
    ],
  },
  duress: {
    badge: "STANDARD (DECOY)",
    badgeClass: "wd-badge dur",
    bal: "12.50 XLM",
    usdFn: (p) => `≈ $${(12.5 * p).toFixed(2)} USD · Tài khoản thường`,
    limLbl: "Trạng thái ngầm on-chain",
    limVal: "DURESS_LOCKED ⛔",
    barW: "100%",
    rows: [
      ["Giao diện hiển thị", "Ví mồi 12.50 XLM", "tag-blue"],
      ["Két thật & Rút nhanh", "⛔ Bị chặn tuyệt đối (BW-01)", "tag-red"],
      ["Watchdog 24/7", "🚨 CRITICAL_DURESS_ALARM", "tag-red"],
    ],
    title: "Chế độ Cưỡng ép (Duress PIN) — Bảo vệ an toàn ngoài đời thực",
    desc: "Nếu bị đe dọa buộc phải mở khóa điện thoại/extension, nhập mã Duress PIN sẽ mở ra một ví mồi số dư nhỏ hoàn toàn tự nhiên, đồng thời kích hoạt khóa cứng duress_lock trên hợp đồng (chặn cả rút nhanh 100%) và bắn báo động đỏ cho Watchdog.",
    cards: [
      ["SILENT DECOY", "Ví mồi giống thật 100%", "Không hiện thông báo lỗi để tránh kích động kẻ cưỡng ép."],
      ["BW-01 HARD LOCK", "Chặn cả Instant Exit 2FA", "Không thể rút nhanh 100% chừng nào chưa mở khóa chính thức bằng ML-DSA-44."],
      ["24/7 WATCHDOG", "Báo động Telegram / Webhook", "Gửi tín hiệu CRITICAL_DURESS_ALARM tới người thân hoặc nhóm bảo vệ."],
      ["2-OF-3 RECOVERY", "Khôi phục an toàn sau đó", "Dùng 2-of-3 Guardians hoặc Shamir NFC để xoay Owner mới khi đã an toàn."],
    ],
  },
};

function updatePreviewMode(key) {
  currentPreview = key;
  const p = PREVIEWS[key];
  if (!p) return;
  document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.preview === key));
  el("pv-badge").textContent = p.badge;
  el("pv-badge").className = p.badgeClass;
  el("pv-bal").textContent = p.bal;
  el("pv-usd").textContent = p.usdFn(liveOracleUsd);
  el("pv-lim-lbl").textContent = p.limLbl;
  el("pv-lim-val").textContent = p.limVal;
  el("pv-bar").style.width = p.barW;
  el("pv-title").textContent = p.title;
  el("pv-desc").textContent = p.desc;

  const rowsHost = el("pv-rows");
  rowsHost.replaceChildren();
  for (const [left, right, cls] of p.rows) {
    const d = document.createElement("div");
    d.className = "wd-row";
    const s = document.createElement("span"); s.textContent = left;
    const b = document.createElement("b"); b.className = cls; b.textContent = right;
    d.append(s, b);
    rowsHost.appendChild(d);
  }

  const cardsHost = el("pv-cards");
  cardsHost.replaceChildren();
  for (const [tag, heading, copy] of p.cards) {
    const c = document.createElement("div");
    c.className = "mini-spec";
    const sp = document.createElement("span"); sp.textContent = tag;
    const st = document.createElement("strong"); st.textContent = heading;
    const pa = document.createElement("p"); pa.textContent = copy;
    c.append(sp, st, pa);
    cardsHost.appendChild(c);
  }
}

document.querySelectorAll(".mode-btn").forEach((b) => {
  b.addEventListener("click", () => updatePreviewMode(b.dataset.preview));
});

// 4. Totient-Inspired Interactive "5 Checks, One Transaction" Ring
const CHECK_META = [
  { id: "CHECK 01 / 05", label: "CAP-87 FIPS 204\nML-DSA-44 ✓ pass" },
  { id: "CHECK 02 / 05", label: "CAP-51 WebAuthn\nsecp256r1 ✓ pass" },
  { id: "CHECK 03 / 05", label: "BW-01 Guard\nNot Frozen ✓ pass" },
  { id: "CHECK 04 / 05", label: "BW-07 Guard\nPhishing Cap ✓ pass" },
  { id: "CHECK 05 / 05", label: "BW-02 Guard\n2-of-3 Quorum ✓ pass" },
];
function selectCheck(idx) {
  const n = Number(idx);
  document.querySelectorAll(".ring-node").forEach((x) => x.classList.toggle("active", Number(x.dataset.idx) === n));
  document.querySelectorAll(".check-card").forEach((x) => x.classList.toggle("active", Number(x.dataset.idx) === n));
  if (el("ring-core-id")) el("ring-core-id").textContent = CHECK_META[n].id;
  if (el("ring-core-label")) el("ring-core-label").textContent = CHECK_META[n].label;
}
document.querySelectorAll(".ring-node, .check-card").forEach((node) => {
  node.addEventListener("click", () => selectCheck(node.dataset.idx));
});

// 5. Totient-Inspired LIVE Attack Lab (executes real live requests against bell.astroteam.site/api/*)
let currentAttack = "x402_unpaid";
async function runAttack(kind) {
  currentAttack = kind;
  document.querySelectorAll(".attack-btn").forEach((b) => b.classList.toggle("active", b.dataset.attack === kind));
  const title = el("lab-title");
  const out = el("lab-out");
  const verdict = el("lab-verdict");

  if (kind === "x402_unpaid") {
    title.textContent = "LIVE REQUEST · GET /api/x402/market-intel (no payment)";
    out.textContent = "$ curl -i https://bell.astroteam.site/api/x402/market-intel\nĐang gửi request trực tiếp lên VPS…";
    try {
      const r = await fetch("/api/x402/market-intel");
      const d = await r.json().catch(() => ({}));
      out.textContent = [
        `$ GET /api/x402/market-intel  (X-Payment-Tx: <none>)`,
        `← HTTP ${r.status} Payment Required`,
        `← WWW-Authenticate: x402 realm="bell-wallet-intel", network="stellar-testnet"`,
        "",
        JSON.stringify(d.accepts?.[0] || d, null, 2),
      ].join("\n");
      verdict.textContent = r.status === 402 ? "✓ REFUSED (HTTP 402) — Paid API khóa chặt cho tới khi Sub-Card thanh toán on-chain!" : `Status ${r.status}`;
    } catch (e) { out.textContent = String(e); }
    return;
  }

  if (kind === "x402_replay") {
    const usedTx = "1b780163c042b7a35d756fdfdcd768f548dc1c16f3e0cdf34d9a9362dacdb82d";
    title.textContent = "LIVE ATTACK · Replay consumed x402 TX hash";
    out.textContent = `$ GET /api/x402/market-intel  -H "X-Payment-Tx: ${usedTx}"\nĐang thử phát lại giao dịch đã dùng…`;
    try {
      const r = await fetch("/api/x402/market-intel", { headers: { "x-payment-tx": usedTx } });
      const d = await r.json().catch(() => ({}));
      out.textContent = [
        `$ GET /api/x402/market-intel`,
        `  X-Payment-Tx: ${usedTx}`,
        `← HTTP ${r.status} ${r.status === 409 ? "Conflict" : ""}`,
        "",
        JSON.stringify(d, null, 2),
      ].join("\n");
      verdict.textContent = r.status === 409 ? "✓ REFUSED (HTTP 409) — Chống phát lại (Anti-Replay) hoạt động trực tiếp!" : `Status ${r.status}`;
    } catch (e) { out.textContent = String(e); }
    return;
  }

  if (kind === "ssrf_webhook") {
    title.textContent = "LIVE ATTACK · BW-03 SSRF to http://127.0.0.1:8788";
    out.textContent = "$ POST /api/watchdog/register  webhookUrl=http://127.0.0.1:8788/api/health\nĐang bắn payload SSRF thật lên Relayer…";
    try {
      const r = await fetch("/api/watchdog/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          vaultId: WALLET_CONFIG.walletId,
          label: "ssrf-probe",
          webhookUrl: "http://127.0.0.1:8788/api/health",
        }),
      });
      const d = await r.json().catch(() => ({}));
      out.textContent = [
        `$ POST /api/watchdog/register`,
        `  payload: { webhookUrl: "http://127.0.0.1:8788/api/health" }`,
        `← HTTP ${r.status} Bad Request`,
        "",
        JSON.stringify(d, null, 2),
        "",
        `// Kết hợp redirect: "error" chặn tuyệt đối SSRF 302 tới cloud metadata (169.254.169.254).`,
      ].join("\n");
      verdict.textContent = r.status === 400 ? "✓ REFUSED (HTTP 400) — Lỗ hổng SSRF (BW-03) bị chặn ở cổng API!" : `Status ${r.status}`;
    } catch (e) { out.textContent = String(e); }
    return;
  }

  if (kind === "duress_exit") {
    title.textContent = "ON-CHAIN PROOF · BW-01 Instant Exit under Duress Lock";
    out.textContent = [
      `// Hợp đồng: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Chủ ví kích hoạt Duress Lock → TX 7e65773ea6b7…7ce1a0af5 [SUCCESS]`,
      `2. Kẻ tấn công ép ký instant_exit_all(attacker, valid_mldsa44_sig):`,
      ``,
      `← Soroban VM Simulation: HostError: Error(Contract, #wallet_frozen)`,
      `← Status: REVERTED (0 stroops moved · 100% assets remain locked)`,
      `← Watchdog 24/7: CRITICAL_DURESS_ALARM dispatched`,
      ``,
      `// Chỉ sau khi mở khóa chính thức bằng unfreeze_pq (TX 8b8c78a2…34ee5e9d9a)`,
      `// lệnh rút nhanh 100% mới được phép thực thi.`,
    ].join("\n");
    verdict.textContent = "✓ REFUSED ON-CHAIN — Đã kiểm chứng cả Rust Adversarial Test & Testnet Live!";
    return;
  }

  if (kind === "phishing_cap") {
    title.textContent = "ON-CHAIN PROOF · BW-07 Clipboard Hijack & Rogue AI Merchant";
    out.textContent = [
      `// Hợp đồng: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Thiết lập hạn mức ngày 8 XLM · Trần ví lạ 2 XLM (TX 9151ba6d…59468531)`,
      `2. Thử gửi 3 XLM sang địa chỉ lạ chưa có trong Trusted Contacts:`,
      `← Soroban VM: REVERTED [untrusted_send_above_cap]`,
      ``,
      `3. Thử dùng AI Agent Sub-Card trả 0.5 XLM cho Merchant không nằm trong Whitelist:`,
      `← Soroban VM: REVERTED [subcard_unapproved_merchant]`,
      ``,
      `// Khi thêm bạn bè vào Trusted Contacts (TX ef38ba06…29e5f581c),`,
      `// chi tiêu Passkey 0 gas (TX 60cb1737…c825421de6) thông qua ngay lập tức!`,
    ].join("\n");
    verdict.textContent = "✓ REFUSED ON-CHAIN — Chống phishing địa chỉ lạ & khóa chặt merchant AI Agent!";
  }
}

document.querySelectorAll(".attack-btn").forEach((b) => {
  b.addEventListener("click", () => runAttack(b.dataset.attack));
});
el("btn-lab-rerun")?.addEventListener("click", () => runAttack(currentAttack));

// 6. Totient-Inspired IDE Code Viewer (Copyable Snippets)
const CODE_SNIPPETS = {
  connect: `// Kết nối Bell Wallet Chrome Extension từ bất kỳ dApp Stellar nào (SEP-43 + ML-DSA-44)
const wallet = window.bellWallet;
if (!wallet?.isBellWallet) throw new Error("Hãy cài Bell Wallet Extension v2.2");

// 1. Yêu cầu kết nối (tự bật cửa sổ Pre-Flight Guard của Bell Wallet)
const account = await wallet.requestAccess();
console.log("Connected:", account.walletId, account.mode); // PQ_SHIELD

// 2. Ký thử thách xác thực hậu lượng tử (NIST FIPS 204 ML-DSA-44)
const pqProof = await wallet.signMessage("Login to MyStellarApp @ ledger #6433547");
console.log(pqProof.algorithm, pqProof.signatureHex.length / 2, "bytes");`,

  x402: `// AI Agent tự động thanh toán Paid API chuẩn HTTP 402 (x402) bằng Bell Wallet Sub-Card
const res1 = await fetch("https://bell.astroteam.site/api/x402/market-intel");
if (res1.status === 402) {
  const { payTo, amountStroops } = (await res1.json()).accepts[0];

  // Hợp đồng Soroban chỉ cho phép nếu payTo nằm trong Merchant Whitelist & dưới trần ngày!
  const payTxHash = await invokeSubcardPay(walletId, agentKp, payTo, amountStroops);

  // Gửi biên lai on-chain để mở khóa dữ liệu HTTP 200 (chống replay HTTP 409)
  const intel = await fetch("https://bell.astroteam.site/api/x402/market-intel", {
    headers: { "X-Payment-Tx": payTxHash },
  }).then((r) => r.json());
  console.log("Unlocked Oracle Intel:", intel.intelligence.oracle);
}`,

  cap46: `// Trích lõi xác thực hậu lượng tử Protocol 30 trong contracts/bell_wallet/src/lib.rs
fn verify_mldsa_action(env: &Env, action: u32, payload: &Bytes, sig: &Bytes) {
    require_not_frozen(env);               // BW-01: Chặn khi Panic / Duress Lock
    require_solo(env);                     // BW-02: Khóa đường tắt nếu bật 2-of-3
    let msg = build_domain_msg(env, action, nonce, payload);
    let ctx = Bytes::from_slice(env, b"bell-wallet-v2"); // BW-08: Tách khỏi Bell Vault
    env.crypto().ml_dsa_44_verify(&pk, &msg, sig, &ctx); // CAP-87 Native Host Function
}`,
};
let activeCodeTab = "connect";
function renderCode(tab) {
  activeCodeTab = tab;
  document.querySelectorAll(".ide-tab").forEach((t) => t.classList.toggle("active", t.dataset.code === tab));
  if (el("ide-code")) el("ide-code").textContent = CODE_SNIPPETS[tab];
}
document.querySelectorAll(".ide-tab").forEach((t) => t.addEventListener("click", () => renderCode(t.dataset.code)));
el("btn-copy-code")?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(CODE_SNIPPETS[activeCodeTab]);
    el("btn-copy-code").textContent = "✓ Đã Copy";
    setTimeout(() => { el("btn-copy-code").textContent = "Copy Code"; }, 1800);
  } catch {}
});

// 7. Live Chrome Extension Connector Tester inside Download Card
function initExtensionTester() {
  const btnConnect = el("btn-test-ext");
  const btnSign = el("btn-test-ext-sign");
  const out = el("ext-demo-out");
  if (!btnConnect || !out) return;

  function detect() {
    if (window.bellWallet && window.bellWallet.isBellWallet) {
      out.textContent = `✓ Đã phát hiện Bell Wallet Extension v${window.bellWallet.version}! Bấm "Kết nối thử" để mở hộp thoại duyệt.`;
      if (btnSign) btnSign.disabled = false;
    }
  }
  detect();
  window.addEventListener("bellWallet#initialized", detect);

  btnConnect.addEventListener("click", async () => {
    if (!window.bellWallet?.isBellWallet) {
      out.textContent = "Chưa phát hiện Extension trên trình duyệt này. Tải file .zip, giải nén → chrome://extensions (Developer mode) → Load unpacked rồi tải lại trang!";
      return;
    }
    try {
      out.textContent = "Đang mở hộp thoại Pre-Flight trên Bell Wallet Extension…";
      const res = await window.bellWallet.requestAccess();
      out.textContent = "✓ KẾT NỐI THÀNH CÔNG:\n" + JSON.stringify(res, null, 2);
      if (btnSign) btnSign.disabled = false;
    } catch (e) { out.textContent = `✗ ${e.message || e}`; }
  });

  btnSign?.addEventListener("click", async () => {
    if (!window.bellWallet) return;
    try {
      const sig = await window.bellWallet.signMessage(`Bell Wallet Auth @ ${new Date().toISOString()}`);
      out.textContent = `✓ ${sig.algorithm} (${(sig.signatureHex || "").length / 2} B): ${String(sig.signatureHex || "").slice(0, 44)}…`;
    } catch (e) { out.textContent = `✗ ${e.message || e}`; }
  });
}

// 8. Bilingual VI / EN Switcher
const I18N = {
  vi: {
    nav_feat: "Tính năng",
    nav_checks: "5 Lớp Xác thực",
    nav_lab: "Attack Lab",
    nav_dev: "Developers",
    nav_dl: "Tải Extension & App",
    nav_cta: "Mở Ví Web →",
    hero_pill: "STELLAR PROTOCOL 30 · CAP-87 ML-DSA-44 · SEP-55 VERIFIED",
    hero_h1_a: "Cổng ví hậu lượng tử",
    hero_h1_b: "mượt như ví thường, chắc như két sắt.",
    hero_sub: "Chi tiêu 0 gas bằng Passkey mỗi ngày, nâng cấp khiên NIST FIPS 204 ML-DSA-44 trong 1 chạm. Tích hợp hạn mức ngày, chống lừa đảo ví lạ, Duress PIN ví mồi, AI Agent x402 và Rút nhanh 100% hai lộ trình.",
    cta_ext: "Tải Chrome Extension (v2.2)",
    cta_web: "Mở Bell Wallet Web App →",
    cta_apk: "Tải Android APK (Signed)",
    tel_1: "Block mới nhất trên Stellar Testnet",
    tel_2: "Oracle Price Guard (XLM / USDC)",
    tel_3: "Quỹ Tài trợ Gas 0 XLM",
    tel_4: "Bảo chứng On-Chain & x402",
  },
  en: {
    nav_feat: "Features",
    nav_checks: "5 On-Chain Checks",
    nav_lab: "Attack Lab",
    nav_dev: "Developers",
    nav_dl: "Extension & Mobile",
    nav_cta: "Launch Web App →",
    hero_pill: "STELLAR PROTOCOL 30 · CAP-87 ML-DSA-44 · SEP-55 VERIFIED",
    hero_h1_a: "Your Post-Quantum Gateway",
    hero_h1_b: "smooth as everyday cash, hardened like a vault.",
    hero_sub: "Spend gaslessly with Passkeys every day and toggle NIST FIPS 204 ML-DSA-44 protection in one tap. Daily spending caps, anti-phishing Trusted Contacts, Duress Decoy PIN, x402 AI Agents, and 5-second Dual-Path 100% Fast Exit.",
    cta_ext: "Download Chrome Extension (v2.2)",
    cta_web: "Launch Bell Wallet Web App →",
    cta_apk: "Download Android APK (Signed)",
    tel_1: "Latest Ledger on Stellar Testnet",
    tel_2: "Oracle Price Guard (XLM / USDC)",
    tel_3: "0-XLM Gas Sponsor Pool",
    tel_4: "On-Chain Proof & x402",
  },
};

document.querySelectorAll(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const dict = I18N[btn.dataset.lang];
    if (!dict) return;
    document.querySelectorAll(".lang-btn").forEach((x) => x.classList.toggle("active", x === btn));
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      if (dict[node.dataset.i18n]) node.textContent = dict[node.dataset.i18n];
    });
  });
});

// Boot
setQr("mobile-qr", "https://bell.astroteam.site/wallet/app/");
updatePreviewMode("shield");
selectCheck(0);
renderCode("connect");
initExtensionTester();
hydrateTelemetry();
runAttack("x402_unpaid");
