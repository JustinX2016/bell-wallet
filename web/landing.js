import { WALLET_CONFIG } from "./config.js?v=2.1.0";
import { renderQrSvg } from "./crypto-ux.js?v=2.1.0";

const el = (id) => document.getElementById(id);
const EXPERT_BASE = "https://stellar.expert/explorer/testnet";

// Safely inject offline QR SVG via DOMParser (zero .innerHTML)
function setQr(targetId, text) {
  const host = el(targetId);
  if (!host) return;
  const svgStr = renderQrSvg(text);
  const doc = new DOMParser().parseFromString(svgStr, "image/svg+xml");
  host.replaceChildren(document.importNode(doc.documentElement, true));
}

// Hydrate live contract & relayer telemetry
async function hydrateLiveTelemetry() {
  const cid = WALLET_CONFIG.walletId;
  const cidEl = el("live-contract");
  if (cidEl && cid) {
    cidEl.textContent = cid;
    cidEl.href = `${EXPERT_BASE}/contract/${encodeURIComponent(cid)}`;
  }

  const txUl = el("live-tx-preview");
  if (txUl && Array.isArray(WALLET_CONFIG.labeledTxs)) {
    txUl.replaceChildren();
    const highlights = WALLET_CONFIG.labeledTxs.filter((t) =>
      ["enable_pq_shield_v2", "set_untrusted_phishing_cap", "send_passkey_passive_checkin", "set_subcard_ai_agent", "duress_lock_alarm", "instant_exit_all_2fa_100pct", "execute_recovery_2of3_owner_rotated"].includes(t.step)
    );
    for (const item of highlights) {
      const a = document.createElement("a");
      a.className = "chip";
      a.style.textDecoration = "none";
      a.href = `${EXPERT_BASE}/tx/${encodeURIComponent(item.hash)}`;
      a.target = "_blank";
      a.rel = "noreferrer";
      a.textContent = `✓ ${item.step} (${item.hash.slice(0, 6)}…) ↗`;
      txUl.appendChild(a);
    }
  }

  try {
    const res = await fetch("/api/health");
    const h = await res.json();
    const box = el("live-relayer-pill");
    if (box && h.ok) {
      box.textContent = `Relayer v${h.version} ONLINE · Ledger #${h.latestLedger} · ${h.balanceXlm} XLM Sponsor`;
    }
  } catch { /* keep static fallback */ }
}

// Live Chrome Extension Connector Tester (detects window.bellWallet from extension/inpage.js)
function initExtensionTester() {
  const btnConnect = el("btn-test-ext");
  const btnSign = el("btn-test-ext-sign");
  const out = el("ext-demo-out");
  if (!btnConnect || !out) return;

  function detect() {
    if (window.bellWallet && window.bellWallet.isBellWallet) {
      out.textContent = `✓ Phát hiện Bell Wallet Extension v${window.bellWallet.version} đang cài trên trình duyệt! Bấm "Kết nối Extension" để thử hộp thoại duyệt Pre-Flight.`;
      if (btnSign) btnSign.disabled = false;
    }
  }
  detect();
  window.addEventListener("bellWallet#initialized", detect);

  btnConnect.addEventListener("click", async () => {
    if (!window.bellWallet || !window.bellWallet.isBellWallet) {
      out.textContent = "Chưa phát hiện Bell Wallet Extension trên trình duyệt này.\n→ Bấm 'Tải Extension (.zip)' ở trên, giải nén, mở chrome://extensions (bật Developer Mode) → Load unpacked rồi tải lại trang để thử kết nối trực tiếp!";
      return;
    }
    try {
      out.textContent = "Đang mở hộp thoại xác nhận trên Bell Wallet Extension…";
      const res = await window.bellWallet.requestAccess();
      out.textContent = "✓ KẾT NỐI THÀNH CÔNG:\n" + JSON.stringify(res, null, 2);
      if (btnSign) btnSign.disabled = false;
    } catch (e) {
      out.textContent = `✗ ${e.message || e}`;
    }
  });

  if (btnSign) {
    btnSign.addEventListener("click", async () => {
      if (!window.bellWallet) return;
      try {
        out.textContent = "Đang yêu cầu ký thử thách Post-Quantum ML-DSA-44…";
        const sig = await window.bellWallet.signMessage(`Bell Wallet Auth Challenge @ ${new Date().toISOString()}`);
        out.textContent = "✓ CHỮ KÝ ĐƯỢC DUYỆT:\n" + JSON.stringify({
          algorithm: sig.algorithm,
          context: sig.context || "ed25519",
          sigPreview: `${String(sig.signatureHex || "").slice(0, 48)}… (${String(sig.signatureHex || "").length / 2} bytes)`,
        }, null, 2);
      } catch (e) {
        out.textContent = `✗ ${e.message || e}`;
      }
    });
  }
}

// Bilingual VI / EN Switcher
const I18N = {
  vi: {
    nav_feat: "Tính năng",
    nav_tech: "Công nghệ",
    nav_sec: "Bảo mật",
    nav_dl: "Extension & Mobile",
    nav_open: "Mở Web Wallet →",
    hero_badge: "STELLAR PROTOCOL 30 · ML-DSA-44 LIVE ON TESTNET",
    hero_h1_a: "Ví Hậu Lượng Tử ",
    hero_h1_b: "cho mọi người",
    hero_p: "Dùng mượt như ví thường hoặc bật khiên NIST FIPS 204 ML-DSA-44 chỉ với 1 chạm: hạn mức chi tiêu theo ngày, chống lừa đảo ví lạ, rút nhanh 100% hai lộ trình, Duress PIN ví mồi, thẻ phụ AI Agent và kế thừa Passkey 0 gas.",
    cta_web: "Mở Web Wallet App →",
    cta_ext: "Tải Chrome Extension (.zip)",
    cta_mob: "Tải Mobile App (Android / iOS)",
  },
  en: {
    nav_feat: "Features",
    nav_tech: "Technology",
    nav_sec: "Security",
    nav_dl: "Extension & Mobile",
    nav_open: "Launch Web App →",
    hero_badge: "STELLAR PROTOCOL 30 · ML-DSA-44 LIVE ON TESTNET",
    hero_h1_a: "Post-Quantum Smart Wallet ",
    hero_h1_b: "built for everyday life",
    hero_p: "Start zero-friction like a normal wallet or toggle NIST FIPS 204 ML-DSA-44 protection anytime: daily spending caps, anti-phishing Trusted Contacts, Dual-Path 100% Fast Exit, Duress Decoy PIN, AI Agent Sub-Cards, and 0-gas Passkey Inheritance.",
    cta_web: "Launch Web Wallet App →",
    cta_ext: "Download Chrome Extension (.zip)",
    cta_mob: "Get Mobile App (Android / iOS)",
  },
};

document.querySelectorAll(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const lang = btn.dataset.lang;
    const dict = I18N[lang];
    if (!dict) return;
    document.querySelectorAll(".lang-btn").forEach((x) => x.classList.toggle("active", x === btn));
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      const k = node.dataset.i18n;
      if (dict[k]) node.textContent = dict[k];
    });
  });
});

// Boot
setQr("mobile-qr", "https://bell.astroteam.site/wallet/app/");
hydrateLiveTelemetry();
initExtensionTester();
