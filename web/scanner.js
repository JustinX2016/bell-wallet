// Bell Wallet — Quantum-Readiness & Wallet Health Scanner (Direct Horizon + Soroban RPC)
// Zero CDN, zero inline scripts, zero .innerHTML, 100% EN/VI parity.
import { WALLET_CONFIG } from "./config.js?v=4.7.0";

const LANG_KEY = "bell_wallet_lang";
const NETS = {
  testnet: {
    rpc: WALLET_CONFIG?.rpc || "https://soroban-testnet.stellar.org",
    horizon: "https://horizon-testnet.stellar.org",
    passphrase: WALLET_CONFIG?.networkPassphrase || "Test SDF Network ; September 2015",
    expert: "https://stellar.expert/explorer/testnet",
  },
  mainnet: {
    rpc: "https://mainnet.sorobanrpc.com",
    horizon: "https://horizon.stellar.org",
    passphrase: "Public Global Stellar Network ; September 2015",
    expert: "https://stellar.expert/explorer/public",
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
    nav_cta: "Thêm vào Chrome",
    sc_kicker: "KIỂM TOÁN ON-CHAIN CHỈ ĐỌC · KHÔNG CẦN KHOÁ BÍ MẬT",
    sc_h1: "Quét Sức Khoẻ & Độ Sẵn Sàng Hậu Lượng Tử",
    sc_sub: "Dán bất kỳ địa chỉ Stellar (G…) hoặc két Soroban (C…) để chấm điểm bảo mật hậu lượng tử, hạn mức chi tiêu, khôi phục và an toàn AI Agent trực tiếp từ RPC.",
    sc_addr_ph: "Nhập địa chỉ Stellar G… hoặc Soroban C…",
    sc_btn_scan: "Quét ngay",
    sc_btn_conn: "Dùng Extension",
    sc_presets_lbl: "Mẫu nhanh:",
    sc_p_v470: "Bell Vault v4.7.0",
    sc_p_kernel: "Vault OS Kernel",
    sc_p_ab: "ATP Escrow Sandbox",
    sc_p_c: "Package C Sandbox",
    sc_idle: "Chọn một mẫu nhanh hoặc nhập địa chỉ Stellar bất kỳ để quét trực tiếp.",
    sc_view_exp: "Xem trên Stellar Expert ↗",
    sc_pillars_h: "Sáu trụ cột bảo mật",
    sc_findings_h: "Kết quả kiểm toán trực tiếp",
    sc_upg_tag: "BƯỚC KHUYẾN NGHỊ TIẾP THEO",
    sc_upg_h: "Nâng cấp lên Bell Vault OS",
    sc_upg_p: "Kích hoạt chữ ký hậu lượng tử ML-DSA-44, Velocity Guard, Passkey 2FA và Social Recovery trong vài phút mà vẫn giữ nguyên tương thích.",
    sc_btn_plugins: "Mở Plugin Store →",
    sc_btn_dl: "Tải Extension",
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
    nav_cta: "Add to Chrome",
    sc_kicker: "READ-ONLY ON-CHAIN AUDIT · ZERO KEYS REQUIRED",
    sc_h1: "Quantum-Readiness & Wallet Health Scanner",
    sc_sub: "Paste any Stellar address (G…) or Soroban vault (C…) to evaluate post-quantum safety, spending guards, recovery coverage, and AI agent exposure directly against live RPC.",
    sc_addr_ph: "Enter Stellar G… or Soroban C… address",
    sc_btn_scan: "Scan Now",
    sc_btn_conn: "Use Extension",
    sc_presets_lbl: "Quick presets:",
    sc_p_v470: "Bell Vault v4.7.0",
    sc_p_kernel: "Vault OS Kernel",
    sc_p_ab: "ATP Escrow Sandbox",
    sc_p_c: "Package C Sandbox",
    sc_idle: "Choose a preset or enter any Stellar address to run a live scan.",
    sc_view_exp: "View on Stellar Expert ↗",
    sc_pillars_h: "Six Security Pillars",
    sc_findings_h: "Live Audit Findings",
    sc_upg_tag: "RECOMMENDED NEXT STEP",
    sc_upg_h: "Upgrade to Bell Vault OS",
    sc_upg_p: "Install post-quantum ML-DSA-44 verification, Velocity Guard, Passkey 2FA, and Social Recovery in minutes with zero loss of compatibility.",
    sc_btn_plugins: "Open Plugin Store →",
    sc_btn_dl: "Download Extension",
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
let lastReport = null;

const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
const shortAddr = (a) => (a && a.length > 16 ? `${a.slice(0, 7)}…${a.slice(-5)}` : a || "—");

function gradeFor(score) {
  if (score >= 90) return { label: "GRADE A+ · QUANTUM HARDENED", cls: "is-good", color: "var(--ok)" };
  if (score >= 75) return { label: "GRADE A · GUARDED", cls: "is-good", color: "var(--ok)" };
  if (score >= 55) return { label: "GRADE B · MODERATE", cls: "is-warn", color: "var(--warn)" };
  if (score >= 35) return { label: "GRADE C · BASIC HOT KEY", cls: "is-warn", color: "var(--warn)" };
  return { label: "GRADE D · QUANTUM EXPOSED", cls: "is-bad", color: "var(--danger)" };
}

function addFinding(list, status, titleEn, titleVi, descEn, descVi) {
  list.push({ status, titleEn, titleVi, descEn, descVi });
}

async function scanClassicAccount(addr, netId) {
  const net = NETS[netId];
  const res = await fetch(`${net.horizon}/accounts/${encodeURIComponent(addr)}`);
  if (!res.ok) throw new Error(`Horizon HTTP ${res.status} — account not funded on ${netId}`);
  const acct = await res.json();
  const signers = Array.isArray(acct.signers) ? acct.signers.filter((s) => Number(s.weight) > 0) : [];
  const thresholds = acct.thresholds || {};
  const highTh = Number(thresholds.high_threshold || 0);
  const hasMultisig = signers.length > 1 || highTh >= 2;
  const xlmBal = (acct.balances || []).find((b) => b.asset_type === "native")?.balance || "0";
  const trustlines = (acct.balances || []).filter((b) => b.asset_type !== "native").length;

  const findings = [];
  addFinding(
    findings,
    "risk",
    "Ed25519 Single-Curve Exposure",
    "Phơi nhiễm khoá đơn Ed25519",
    "Classic G… accounts rely solely on Ed25519 without post-quantum ML-DSA-44 verification.",
    "Tài khoản G… thuần chỉ dựa vào Ed25519, chưa có lớp xác thực hậu lượng tử ML-DSA-44.",
  );
  addFinding(
    findings,
    hasMultisig ? "pass" : "warn",
    hasMultisig ? `Multisig Active (${signers.length} signers)` : "Single Signer (No Quorum)",
    hasMultisig ? `Đa chữ ký đang bật (${signers.length} khoá)` : "Một khoá ký duy nhất",
    hasMultisig ? `Account requires weight >= ${highTh} for high-threshold ops.` : "Anyone obtaining the hot secret key can drain all funds instantly.",
    hasMultisig ? `Tài khoản yêu cầu trọng số >= ${highTh} cho thao tác nhạy cảm.` : "Nếu lộ khoá bí mật, kẻ tấn công có thể rút sạch số dư tức thì.",
  );
  addFinding(
    findings,
    "warn",
    "No On-Chain Daily Spend Caps / Velocity Guard",
    "Chưa có hạn mức chi tiêu / Velocity Guard on-chain",
    "Classic accounts lack native daily XLM/USDC limits, Undo Send grace periods, or Panic Freeze.",
    "Tài khoản classic thiếu hạn mức ngày XLM/USDC, cửa sổ Undo Send và Panic Freeze.",
  );
  addFinding(
    findings,
    "pass",
    `Active Account · ${Number(xlmBal).toFixed(2)} XLM`,
    `Tài khoản đang hoạt động · ${Number(xlmBal).toFixed(2)} XLM`,
    `Detected ${trustlines} asset trustline(s) on Stellar ${netId}.`,
    `Phát hiện ${trustlines} trustline tài sản trên Stellar ${netId}.`,
  );

  const pillars = [
    { en: "Post-Quantum (ML-DSA-44)", vi: "Hậu lượng tử (ML-DSA-44)", score: 10 },
    { en: "Passkey / Biometric 2FA", vi: "Passkey / Sinh trắc 2FA", score: 15 },
    { en: "Spend & Velocity Guards", vi: "Hạn mức & Velocity Guard", score: hasMultisig ? 45 : 20 },
    { en: "Recovery & Emergency", vi: "Khôi phục & Khẩn cấp", score: hasMultisig ? 55 : 20 },
    { en: "AI Agent Safety", vi: "An toàn AI Agent", score: 15 },
    { en: "Gasless & Automation", vi: "Gasless & Tự động hoá", score: 30 },
  ];
  const score = clamp(pillars.reduce((s, p) => s + p.score, 0) / pillars.length);
  return { kind: "Classic Stellar Account (G…)", kindVi: "Tài khoản Stellar Classic (G…)", addr, netId, score, pillars, findings, explorerUrl: `${net.expert}/account/${addr}` };
}

async function simContractRead(server, sdk, net, contractId, method, args = []) {
  const dummy = new sdk.Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
  const tx = new sdk.TransactionBuilder(dummy, { fee: "100", networkPassphrase: net.passphrase })
    .addOperation(new sdk.Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (sdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return sdk.scValToNative(sim.result.retval);
}

async function scanContractVault(addr, netId) {
  const net = NETS[netId];
  const sdk = globalThis.StellarSdk;
  if (!sdk?.rpc?.Server) throw new Error("Stellar SDK failed to load");
  const server = new sdk.rpc.Server(net.rpc);
  const st = await simContractRead(server, sdk, net, addr, "status", []);

  const findings = [];
  // Detect BellVaultOs (has module_count + require_registry) vs BellWallet v4.7.0
  const isVaultOs = st && typeof st === "object" && "module_count" in st && "require_registry" in st;
  if (isVaultOs) {
    let mods = [];
    try {
      const m = await simContractRead(server, sdk, net, addr, "list_modules", []);
      if (Array.isArray(m)) mods = m;
    } catch { /* ignore */ }
    const modIds = mods.map((m) => String(m.id || "").toLowerCase());
    const has = (id) => modIds.includes(id);
    const pq = Boolean(st.pq_enabled);
    const frozen = Boolean(st.frozen);
    const regGated = Boolean(st.require_registry);
    const hasPolicy = has("adaptive") || has("velocity");
    const hasPasskey = has("passkey");
    const hasRecovery = has("socialrec") || has("canary");
    const hasAgent = has("x402escrow");
    const hasAuto = has("gassponsor") || has("moneypipes");

    addFinding(findings, pq ? "pass" : "warn", pq ? "ML-DSA-44 Post-Quantum Root Active" : "Owner-Only Mode (ML-DSA-44 Not Set)", pq ? "Gốc hậu lượng tử ML-DSA-44 đang bật" : "Chưa bật ML-DSA-44 trên Kernel", pq ? "Governance changes & unfreeze require CAP-87 post-quantum signatures." : "Add an ML-DSA-44 public key to harden against quantum threats.", pq ? "Thay đổi quản trị & mở khoá yêu cầu chữ ký CAP-87." : "Nên gắn khoá ML-DSA-44 để chống rủi ro lượng tử.");
    addFinding(findings, regGated ? "pass" : "warn", regGated ? "Registry-Gated Module Installs" : "Unrestricted Registry Mode", regGated ? "Chỉ cho phép plugin từ Registry" : "Không khoá theo Registry", regGated ? "Only approved ABI v1 contracts listed in BellModuleRegistry can install." : "Enable require_registry to prevent unverified plugin installs.", regGated ? "Chỉ hợp đồng ABI v1 trong BellModuleRegistry mới được cài." : "Nên bật require_registry để chặn plugin chưa kiểm duyệt.");
    addFinding(findings, mods.length > 0 ? "pass" : "warn", `${mods.length} Installed Plugin(s)`, `${mods.length} plugin đang cài đặt`, mods.length > 0 ? `Active IDs: ${modIds.join(", ")}` : "No modular plugins installed yet.", mods.length > 0 ? `Danh sách: ${modIds.join(", ")}` : "Chưa cài đặt plugin mở rộng nào.");
    if (frozen) {
      addFinding(findings, "warn", "Vault Currently Frozen", "Két đang ở trạng thái đóng băng", "All outflows are blocked until unlocked by owner / PQ root.", "Mọi lệnh rút đều bị chặn cho tới khi chủ két mở khoá.");
    }
    if (hasAgent) {
      addFinding(findings, "pass", "Agent Trust Protocol (ATP Escrow) Installed", "Đã cài Agent Trust Protocol (ATP Escrow)", "AI agent spending is bounded by escrow dispute window, Merchant Bond, and kill-switch.", "Chi tiêu AI Agent được bảo vệ bởi escrow, Merchant Bond và kill-switch.");
    }
    if (hasRecovery) {
      addFinding(findings, "pass", "Guardian / Recovery Protection Active", "Đã bật Guardian / Social Recovery", "Installed canary_guard or social_recovery for instant freeze and seedless recovery.", "Đã gắn canary_guard hoặc social_recovery bảo vệ khẩn cấp.");
    }
    if (hasAuto) {
      addFinding(findings, "pass", "Gasless / Money-Pipes Automation Enabled", "Đã bật Gas Sponsor / Money-Pipes", "Supports USDC gas reimbursement or permissionless recurring allowances.", "Hỗ trợ trả phí gas bằng USDC hoặc dòng tiền tự động định kỳ.");
    }

    const pillars = [
      { en: "Post-Quantum (ML-DSA-44)", vi: "Hậu lượng tử (ML-DSA-44)", score: pq ? 100 : 45 },
      { en: "Passkey / Biometric 2FA", vi: "Passkey / Sinh trắc 2FA", score: hasPasskey ? 95 : 35 },
      { en: "Spend & Velocity Guards", vi: "Hạn mức & Velocity Guard", score: hasPolicy ? 95 : (regGated ? 65 : 40) },
      { en: "Recovery & Emergency", vi: "Khôi phục & Khẩn cấp", score: hasRecovery ? 95 : 55 },
      { en: "AI Agent Safety", vi: "An toàn AI Agent", score: hasAgent ? 95 : 40 },
      { en: "Gasless & Automation", vi: "Gasless & Tự động hoá", score: hasAuto ? 95 : 40 },
    ];
    const score = clamp(pillars.reduce((s, p) => s + p.score, 0) / pillars.length);
    return { kind: "Bell Vault OS Micro-Kernel (C…)", kindVi: "Két Bell Vault OS Micro-Kernel (C…)", addr, netId, score, pillars, findings, explorerUrl: `${net.expert}/contract/${addr}` };
  }

  // Classic monolithic BellWallet v4.x check
  const pqOn = Boolean(st?.mldsa_pk_hash) || Number(st?.mode || 0) >= 1;
  const passkeyOn = Boolean(st?.passkey_set);
  const swapOn = Boolean(st?.swap_router_set);
  const heirOn = Boolean(st?.heir_root_set);
  const undoOn = Number(st?.undo_delay || 0) > 0;

  addFinding(findings, pqOn ? "pass" : "warn", pqOn ? "ML-DSA-44 Quantum Shield Active" : "Standard Mode (Quantum Shield Off)", pqOn ? "Khiên ML-DSA-44 đang bật" : "Chế độ Standard (chưa bật khiên PQ)", pqOn ? "Protected by Bell Wallet v4.7.0 CAP-87 post-quantum verification." : "Activate Quantum Shield in Extension to enable ML-DSA-44.", pqOn ? "Được bảo vệ bởi xác thực CAP-87 trên Bell Wallet v4.7.0." : "Hãy bật Khiên Lượng Tử trong Extension.");
  addFinding(findings, passkeyOn ? "pass" : "warn", passkeyOn ? "0-Gas Passkey 2FA Linked" : "Passkey 2FA Not Linked", passkeyOn ? "Đã liên kết Passkey 2FA" : "Chưa liên kết Passkey 2FA", passkeyOn ? "Biometric WebAuthn P-256 verification active." : "Link phone biometrics for hardware-bound transaction approval.", passkeyOn ? "Xác thực sinh trắc WebAuthn P-256 đã bật." : "Nên liên kết sinh trắc điện thoại.");
  addFinding(findings, swapOn ? "pass" : "warn", swapOn ? "Atomic Vault Swap Router Connected" : "No Swap Router Connected", swapOn ? "Đã kết nối Vault Swap Router" : "Chưa kết nối Swap Router", swapOn ? "Supports 0-allowance atomic XLM ⇄ USDC swaps." : "Connect BellSwapRouter for atomic in-vault swaps.", swapOn ? "Hỗ trợ swap XLM ⇄ USDC nguyên tử 0-allowance." : "Kết nối BellSwapRouter để swap an toàn trong két.");
  addFinding(findings, heirOn ? "pass" : "warn", heirOn ? "Bell Legacy Inheritance Armed" : "No Heir Merkle Root Set", heirOn ? "Đã cài đặt Bell Legacy thừa kế" : "Chưa cài người thừa kế", heirOn ? "Encrypted ClaimKit recovery root recorded on-chain." : "Configure heirs so assets are never permanently lost.", heirOn ? "Đã ghi Merkle root thừa kế trên chuỗi." : "Nên cài ClaimKit để phòng ngừa mất khoá.");
  addFinding(findings, undoOn ? "pass" : "warn", undoOn ? `Undo Send Active (${st.undo_delay} ledgers)` : "Undo Send Delay Disabled", undoOn ? `Undo Send đang bật (${st.undo_delay} ledger)` : "Chưa bật độ trễ Undo Send", undoOn ? "Mistaken transfers can be cancelled before settlement." : "Set an Undo Send grace period for added protection.", undoOn ? "Có thể huỷ giao dịch nhầm trước khi tất toán." : "Nên đặt độ trễ Undo Send.");

  const pillars = [
    { en: "Post-Quantum (ML-DSA-44)", vi: "Hậu lượng tử (ML-DSA-44)", score: pqOn ? 100 : 25 },
    { en: "Passkey / Biometric 2FA", vi: "Passkey / Sinh trắc 2FA", score: passkeyOn ? 95 : 30 },
    { en: "Spend & Velocity Guards", vi: "Hạn mức & Velocity Guard", score: pqOn ? 85 : 40 },
    { en: "Recovery & Emergency", vi: "Khôi phục & Khẩn cấp", score: heirOn ? 90 : 50 },
    { en: "AI Agent Safety", vi: "An toàn AI Agent", score: pqOn ? 75 : 30 },
    { en: "Gasless & Automation", vi: "Gasless & Tự động hoá", score: swapOn ? 75 : 40 },
  ];
  const score = clamp(pillars.reduce((s, p) => s + p.score, 0) / pillars.length);
  return { kind: "Bell Wallet Contract (C…)", kindVi: "Hợp đồng Bell Wallet (C…)", addr, netId, score, pillars, findings, explorerUrl: `${net.expert}/contract/${addr}` };
}

function renderReport(rep) {
  lastReport = rep;
  el("sc-results").classList.remove("hidden");
  const g = gradeFor(rep.score);
  const ring = el("sc-ring");
  ring.style.setProperty("--score-deg", `${Math.round(rep.score * 3.6)}deg`);
  ring.style.setProperty("--score-color", g.color);
  el("sc-score-val").textContent = String(rep.score);
  const gp = el("sc-grade-pill");
  gp.textContent = g.label;
  gp.className = `sc-grade ${g.cls}`;
  el("sc-target-type").textContent = lang === "vi" ? rep.kindVi : rep.kind;
  el("sc-target-addr").textContent = `${shortAddr(rep.addr)} · ${rep.netId.toUpperCase()}`;
  el("sc-explorer-link").href = rep.explorerUrl;

  const pHost = el("sc-pillars");
  pHost.replaceChildren();
  for (const p of rep.pillars) {
    const row = document.createElement("div");
    const top = document.createElement("div");
    top.className = "sc-pillar-top";
    const lbl = document.createElement("span");
    lbl.textContent = lang === "vi" ? p.vi : p.en;
    const val = document.createElement("strong");
    val.className = "tabular";
    val.textContent = `${p.score}%`;
    top.append(lbl, val);
    const bar = document.createElement("div");
    bar.className = "sc-bar";
    const fill = document.createElement("div");
    fill.className = `sc-bar-fill${p.score >= 75 ? " is-ok" : p.score >= 45 ? " is-warn" : " is-danger"}`;
    fill.style.width = `${p.score}%`;
    bar.appendChild(fill);
    row.append(top, bar);
    pHost.appendChild(row);
  }

  const fHost = el("sc-findings");
  fHost.replaceChildren();
  let passCnt = 0;
  let warnCnt = 0;
  let riskCnt = 0;
  for (const f of rep.findings) {
    if (f.status === "pass") passCnt += 1;
    else if (f.status === "warn") warnCnt += 1;
    else riskCnt += 1;
    const li = document.createElement("li");
    li.className = "sc-finding";
    const txt = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = lang === "vi" ? f.titleVi : f.titleEn;
    const desc = document.createElement("span");
    desc.textContent = lang === "vi" ? f.descVi : f.descEn;
    txt.append(strong, desc);
    const badge = document.createElement("span");
    badge.className = `sc-badge ${f.status}`;
    badge.textContent = f.status.toUpperCase();
    li.append(txt, badge);
    fHost.appendChild(li);
  }
  el("sc-summary-chip").textContent = `${passCnt} PASS · ${warnCnt} WARN · ${riskCnt} RISK`;
}

async function runScan() {
  const addr = String(el("sc-addr").value || "").trim();
  const netId = el("sc-net").value === "mainnet" ? "mainnet" : "testnet";
  const st = el("sc-status");
  if (!/^[GC][A-Z2-7]{55}$/.test(addr)) {
    st.textContent = lang === "vi" ? "Địa chỉ không hợp lệ (cần G… hoặc C… đủ 56 ký tự)." : "Invalid Stellar address (expected 56-char G… or C…).";
    st.className = "sc-status is-err";
    return;
  }
  st.textContent = lang === "vi" ? "Đang truy vấn dữ liệu on-chain trực tiếp…" : "Scanning live on-chain state…";
  st.className = "sc-status";
  try {
    const rep = addr.startsWith("G") ? await scanClassicAccount(addr, netId) : await scanContractVault(addr, netId);
    renderReport(rep);
    st.textContent = lang === "vi" ? `Hoàn tất kiểm toán · Điểm: ${rep.score}/100` : `Scan complete · Health Score: ${rep.score}/100`;
    st.className = "sc-status is-ok";
  } catch (err) {
    st.textContent = lang === "vi" ? `Lỗi quét: ${err?.message || err}` : `Scan error: ${err?.message || err}`;
    st.className = "sc-status is-err";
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
  if (lastReport) renderReport(lastReport);
}

const navEl = el("site-nav");
if (navEl) {
  const onScroll = () => navEl.classList.toggle("scrolled", window.scrollY > 24);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

document.querySelectorAll(".lang-btn").forEach((b) => b.addEventListener("click", () => applyLang(b.dataset.lang)));
el("btn-sc-scan")?.addEventListener("click", () => runScan());
el("sc-addr")?.addEventListener("keydown", (e) => { if (e.key === "Enter") runScan(); });
el("btn-sc-connect")?.addEventListener("click", async () => {
  const st = el("sc-status");
  if (!window.bellWallet?.isBellWallet) {
    st.textContent = lang === "vi" ? "Chưa phát hiện Bell Wallet Extension." : "Bell Wallet Extension not detected.";
    st.className = "sc-status is-warn";
    return;
  }
  try {
    const acc = await window.bellWallet.requestAccess();
    const target = acc.walletId || acc.address || "";
    if (target) {
      el("sc-addr").value = target;
      await runScan();
    }
  } catch (e) {
    st.textContent = e?.message || "Connection cancelled";
    st.className = "sc-status is-err";
  }
});

const PRESETS = {
  wallet470: () => WALLET_CONFIG?.walletId || "",
  kernel: () => WALLET_CONFIG?.vaultOs?.kernelId || "",
  abSandbox: () => WALLET_CONFIG?.vaultOs?.abSandboxId || "",
  cSandbox: () => WALLET_CONFIG?.vaultOs?.cSandboxId || WALLET_CONFIG?.vaultOs?.pluginSandboxId || "",
};

document.querySelectorAll(".sc-preset").forEach((btn) => {
  btn.addEventListener("click", () => {
    const fn = PRESETS[btn.dataset.preset];
    const addr = fn ? fn() : "";
    if (addr) {
      el("sc-net").value = "testnet";
      el("sc-addr").value = addr;
      runScan();
    }
  });
});

applyLang(lang);
// Pre-fill default preset from URL query (?addr=...) if supplied
try {
  const qp = new URLSearchParams(window.location.search).get("addr");
  if (qp && /^[GC][A-Z2-7]{55}$/.test(qp)) {
    el("sc-addr").value = qp;
    runScan();
  }
} catch { /* ignore */ }
