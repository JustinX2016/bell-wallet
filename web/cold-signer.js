// Bell Air-Gapped Quantum Cold Signer (Zero Network, RAM-Only Keys, Low-S P-256 + ML-DSA-44)
import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { fromHex, renderQrSvg, toHex } from "./crypto-ux.js";
import { concatBytes, sha256, u32be, u64be } from "./soroban-client.js";

const enc = new TextEncoder();
const el = (id) => document.getElementById(id);

const P256_ORDER = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
const P256_HALF = P256_ORDER >> 1n;
const VOS_CONTEXT = enc.encode("bell-vault-os-v1");
const RAW_P256_DOMAIN = enc.encode("bell-passkey-raw-v1");
const NET_PASSPHRASE = {
  testnet: "Test SDF Network ; September 2015",
  mainnet: "Public Global Stellar Network ; September 2015",
};

const QR_CHUNK_SIZE = 92; // header "bcs2:01/40:12345678:" (20B) + 92B = 112B <= QR v6-L 134B cap
const QR_FRAME_MS = 650;
const ACTION_NAMES = {
  1: "SET_PQ",
  2: "INSTALL_MOD",
  3: "UNINSTALL_MOD",
  4: "SET_MOD_ENABLED",
  5: "SET_MOD_CAP",
  6: "SET_REGISTRY",
  7: "TRANSFER_PQ",
  8: "EXEC_PQ",
  9: "UNFREEZE",
  10: "CANCEL_PENDING",
  11: "PROPOSE_UPGRADE",
  12: "CANCEL_UPGRADE",
  13: "LOCK_UPGRADES",
  14: "ROTATE_OWNER",
  15: "SET_MOD_TIMELOCK",
  16: "CANCEL_MOD_INSTALL",
};

const I18N = {
  vi: {
    cs_sub: "Chế độ phần cứng hậu lượng tử ngoại tuyến",
    cs_offline_badge: "NGOẠI TUYẾN: connect-src 'none'",
    cs_h1: "Biến điện thoại cũ thành Ví Lạnh Hậu Lượng Tử $0",
    cs_lead: "Chạy trong sandbox trình duyệt cấm hoàn toàn kết nối mạng. Tạo khóa ML-DSA-44 & P-256 trong RAM, kiểm tra yêu cầu Vault OS và xuất chuỗi mã QR động đầy đủ.",
    cs_keys_h: "1. Kho khóa ngoại tuyến (Chỉ lưu trong RAM)",
    cs_no_keys: "Chưa tạo khóa",
    cs_seed_lbl: "Seed ML-DSA-44 (64 ký tự hex, tùy chọn)",
    cs_seed_ph: "Để trống để sinh seed ngẫu nhiên CSPRNG",
    cs_btn_gen: "Tạo khóa PQ + P-256",
    cs_btn_wipe: "Xóa sạch RAM",
    cs_pq_fp: "Vân tay khóa công khai ML-DSA-44",
    cs_p256_pk: "Khóa công khai P-256 (65 B uncompressed, hex)",
    cs_ram_warn: "Khóa chỉ nằm trong RAM của tab này và tự xóa khi đóng. Không máy chủ, không theo dõi.",
    cs_sign_h: "2. Kiểm tra & Ký yêu cầu",
    cs_btn_sample: "Nạp mẫu",
    cs_mode_lbl: "Giao thức chữ ký",
    cs_req_lbl: "JSON yêu cầu chưa ký",
    cs_btn_review: "Xem tóm tắt",
    cs_btn_sign: "Ký ngoại tuyến",
    cs_out_h: "3. Mã QR chữ ký đầy đủ (Quét từ máy online)",
    cs_sig_digest: "SHA-256 thông điệp đã ký",
    cs_sig_len: "Kích thước chữ ký",
    cs_btn_copy: "Sao chép JSON chữ ký",
    cs_btn_dl: "Tải JSON",
    cs_foot: "Ví lạnh hậu lượng tử ngoại tuyến",
    nav_home: "Trang chủ",
    nav_x402: "x402 & ATP",
    nav_docs: "Tài liệu",
  },
  en: {
    cs_sub: "Air-Gapped Post-Quantum Hardware Mode",
    cs_offline_badge: "OFFLINE: connect-src 'none'",
    cs_h1: "Turn any phone into a $0 Quantum Cold Signer",
    cs_lead: "Strict browser-enforced offline sandbox (zero network access). Generate ML-DSA-44 and P-256 keys in RAM, review Vault OS requests, and export full animated QR signatures.",
    cs_keys_h: "1. Offline Key Vault (RAM Only)",
    cs_no_keys: "No keys loaded",
    cs_seed_lbl: "ML-DSA-44 Seed (64 hex chars, optional)",
    cs_seed_ph: "Leave blank to generate fresh CSPRNG seed",
    cs_btn_gen: "Generate PQ + P-256 Keys",
    cs_btn_wipe: "Wipe RAM",
    cs_pq_fp: "ML-DSA-44 Public Key Fingerprint",
    cs_p256_pk: "P-256 Public Key (65 B uncompressed, hex)",
    cs_ram_warn: "Keys stay strictly inside browser RAM and are erased when this tab closes. Zero servers, zero telemetry.",
    cs_sign_h: "2. Review & Sign Request",
    cs_btn_sample: "Load Sample",
    cs_mode_lbl: "Signature Protocol",
    cs_req_lbl: "Unsigned Request JSON",
    cs_btn_review: "Review Summary",
    cs_btn_sign: "Sign Offline",
    cs_out_h: "3. Full Signed QR Payload (Scan from Online Device)",
    cs_sig_digest: "Signed Envelope SHA-256",
    cs_sig_len: "Signature Size",
    cs_btn_copy: "Copy Signed JSON",
    cs_btn_dl: "Download JSON",
    cs_foot: "Air-Gapped Quantum Cold Signer",
    nav_home: "Homepage",
    nav_x402: "x402 & ATP",
    nav_docs: "Docs",
  },
};

let lang = "en";
let keys = null; // { pqPk, pqSk, p256Priv, p256PubHex }
let lastSignedJson = "";
let qrFrames = [];
let qrIdx = 0;
let qrTimer = null;
let qrPlaying = true;

function applyLang(next) {
  lang = next === "vi" ? "vi" : "en";
  document.documentElement.lang = lang;
  const dict = I18N[lang];
  document.querySelectorAll("[data-i18n]").forEach((n) => {
    const v = dict[n.dataset.i18n];
    if (v) n.textContent = v;
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((n) => {
    const v = dict[n.dataset.i18nPh];
    if (v) n.placeholder = v;
  });
  if (el("btn-cs-lang")) el("btn-cs-lang").textContent = lang === "en" ? "VI" : "EN";
}

function normalizeLowS(sig64) {
  const out = new Uint8Array(sig64);
  let s = 0n;
  for (let i = 32; i < 64; i++) s = (s << 8n) | BigInt(out[i]);
  if (s > P256_HALF) {
    let low = P256_ORDER - s;
    for (let i = 63; i >= 32; i--) {
      out[i] = Number(low & 0xffn);
      low >>= 8n;
    }
  }
  return out;
}

function renderSvgSafe(target, svgString) {
  const doc = new DOMParser().parseFromString(svgString, "image/svg+xml");
  target.replaceChildren(document.importNode(doc.documentElement, true));
}

function showError(msg) {
  const e = el("cs-err");
  if (!e) return;
  if (!msg) {
    e.classList.add("hidden");
    e.textContent = "";
  } else {
    e.textContent = msg;
    e.classList.remove("hidden");
  }
}

function toBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function stopQrLoop() {
  if (qrTimer) {
    clearInterval(qrTimer);
    qrTimer = null;
  }
}

function showQrFrame(index) {
  if (!qrFrames.length) return;
  qrIdx = ((index % qrFrames.length) + qrFrames.length) % qrFrames.length;
  const wrap = el("cs-qr-wrap");
  if (wrap) renderSvgSafe(wrap, renderQrSvg(qrFrames[qrIdx], 210));
  const lbl = el("cs-qr-frame-lbl");
  if (lbl) lbl.textContent = `${qrIdx + 1}/${qrFrames.length}`;
}

function startQrLoop() {
  stopQrLoop();
  if (qrFrames.length > 1 && qrPlaying) {
    qrTimer = setInterval(() => showQrFrame(qrIdx + 1), QR_FRAME_MS);
  }
}

function wipeKeysAndUi() {
  stopQrLoop();
  qrFrames = [];
  qrIdx = 0;
  if (keys) {
    try { keys.pqSk?.fill?.(0); } catch { /* ignore */ }
    try { keys.pqPk?.fill?.(0); } catch { /* ignore */ }
  }
  keys = null;
  lastSignedJson = "";
  if (el("cs-seed-in")) el("cs-seed-in").value = "";
  if (el("cs-pq-fp")) el("cs-pq-fp").textContent = "—";
  if (el("cs-p256-pk")) el("cs-p256-pk").textContent = "—";
  const chip = el("cs-key-status");
  if (chip) {
    chip.textContent = I18N[lang].cs_no_keys;
    chip.className = "cs-chip";
  }
  if (el("btn-cs-sign")) el("btn-cs-sign").disabled = true;
  if (el("btn-cs-review")) el("btn-cs-review").disabled = true;
  el("cs-pre-review")?.classList.add("hidden");
  el("cs-out-card")?.classList.add("hidden");
  showError("");
}

function parseAndValidateRequest() {
  const req = JSON.parse(String(el("cs-req-json")?.value || "{}"));
  const mode = el("cs-mode")?.value || "mldsa-vault-os";
  const netKey = String(req.network || "").trim().toLowerCase();
  if (!NET_PASSPHRASE[netKey]) {
    throw new Error('Request must specify explicit "network": "testnet" or "mainnet".');
  }
  if (!/^C[A-Z2-7]{55}$/.test(String(req.vaultId || ""))) {
    throw new Error("vaultId must be a valid Stellar contract ID (C…).");
  }
  if (mode === "p256-raw-tag1") {
    if (!/^[0-9a-f]{64}$/i.test(String(req.digestHex || ""))) {
      throw new Error("digestHex must be 64 hex chars (32 bytes).");
    }
    return {
      mode,
      network: netKey,
      passphrase: NET_PASSPHRASE[netKey],
      vaultId: req.vaultId,
      digestHex: String(req.digestHex).toLowerCase(),
    };
  }
  const action = Number(req.action);
  if (!Number.isInteger(action) || action <= 0 || action > 0xffff) {
    throw new Error("action must be a positive integer (e.g. 9 for UNFREEZE).");
  }
  if (req.nonce === undefined || req.nonce === null || !/^\d+$/.test(String(req.nonce))) {
    throw new Error("nonce must be a non-negative integer string or number.");
  }
  const nonce = BigInt(req.nonce);
  if (nonce < 0n || nonce > 0xffffffffffffffffn) {
    throw new Error("nonce exceeds 64-bit unsigned integer range.");
  }
  const payloadHex = String(req.payloadHex || "").trim().toLowerCase();
  if (payloadHex && (payloadHex.length % 2 !== 0 || payloadHex.length > 16384 || !/^[0-9a-f]+$/.test(payloadHex))) {
    throw new Error("payloadHex must be valid even-length hex (max 8,192 bytes).");
  }
  return {
    mode,
    network: netKey,
    passphrase: NET_PASSPHRASE[netKey],
    vaultId: req.vaultId,
    action,
    actionLabel: ACTION_NAMES[action] || `ACTION_${action}`,
    nonce,
    payloadHex,
  };
}

const HIGH_RISK_ACTIONS = new Set([2, 3, 7, 8, 11, 13, 14]);
function formatColdReviewSummary(p) {
  if (p.mode === "p256-raw-tag1") {
    return `REVIEW P-256 Tag 0x01 | ${p.network.toUpperCase()} | Vault ${p.vaultId.slice(0, 6)}…${p.vaultId.slice(-6)} | digest ${p.digestHex.slice(0, 16)}…`;
  }
  const riskTag = HIGH_RISK_ACTIONS.has(p.action) ? " [HIGH-PRIVILEGE]" : "";
  return `REVIEW ML-DSA-44${riskTag} | ${p.network.toUpperCase()} | Vault ${p.vaultId.slice(0, 6)}…${p.vaultId.slice(-6)} | ${p.actionLabel} (#${p.action}) | nonce ${p.nonce.toString()}${p.payloadHex ? ` | payload ${p.payloadHex.length / 2}B` : ""}`;
}

el("btn-cs-lang")?.addEventListener("click", () => applyLang(lang === "en" ? "vi" : "en"));
window.addEventListener("pagehide", wipeKeysAndUi);
window.addEventListener("beforeunload", wipeKeysAndUi);

el("btn-cs-gen")?.addEventListener("click", async () => {
  showError("");
  let seed = null;
  try {
    const seedHex = String(el("cs-seed-in")?.value || "").trim();
    if (seedHex) {
      if (!/^[0-9a-f]{64}$/i.test(seedHex)) throw new Error("Seed must be exactly 64 hex characters (32 bytes).");
      seed = fromHex(seedHex);
    } else {
      seed = new Uint8Array(32);
      crypto.getRandomValues(seed);
    }
    const pq = ml_dsa44.keygen(seed);
    const fp = toHex(await sha256(pq.publicKey));
    const ecPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
    const rawPub = new Uint8Array(await crypto.subtle.exportKey("raw", ecPair.publicKey));
    keys = { pqPk: pq.publicKey, pqSk: pq.secretKey, p256Priv: ecPair.privateKey, p256PubHex: toHex(rawPub) };
    if (el("cs-seed-in")) el("cs-seed-in").value = "";

    if (el("cs-pq-fp")) el("cs-pq-fp").textContent = fp;
    if (el("cs-p256-pk")) el("cs-p256-pk").textContent = keys.p256PubHex;
    const chip = el("cs-key-status");
    if (chip) {
      chip.textContent = "READY (RAM)";
      chip.className = "cs-chip is-ok";
    }
    if (el("btn-cs-sign")) el("btn-cs-sign").disabled = false;
    if (el("btn-cs-review")) el("btn-cs-review").disabled = false;
  } catch (err) {
    showError(err?.message || "Key generation failed.");
  } finally {
    if (seed) seed.fill(0);
  }
});

el("btn-cs-wipe")?.addEventListener("click", wipeKeysAndUi);

el("btn-cs-sample")?.addEventListener("click", () => {
  const mode = el("cs-mode")?.value || "mldsa-vault-os";
  const sample = mode === "p256-raw-tag1"
    ? {
        network: "testnet",
        vaultId: "CBIJR25ECCD3QXLBXW34I4BRYMPTAHSOLG46QGBWRWWAYVYV2IHDD72U",
        digestHex: "aa".repeat(32),
      }
    : {
        network: "testnet",
        vaultId: "CBIJR25ECCD3QXLBXW34I4BRYMPTAHSOLG46QGBWRWWAYVYV2IHDD72U",
        action: 9,
        actionLabel: "UNFREEZE",
        nonce: "5",
        payloadHex: "",
      };
  if (el("cs-req-json")) el("cs-req-json").value = JSON.stringify(sample, null, 2);
});

el("btn-cs-review")?.addEventListener("click", () => {
  showError("");
  const box = el("cs-pre-review");
  try {
    const p = parseAndValidateRequest();
    if (box) {
      box.textContent = formatColdReviewSummary(p);
      box.classList.remove("hidden");
    }
  } catch (err) {
    box?.classList.add("hidden");
    showError(err?.message || "Invalid request JSON.");
  }
});

el("btn-cs-sign")?.addEventListener("click", async () => {
  showError("");
  try {
    if (!keys) throw new Error("Generate offline keys first.");
    const parsed = parseAndValidateRequest();
    const preBox = el("cs-pre-review");
    if (preBox) {
      preBox.textContent = formatColdReviewSummary(parsed);
      preBox.classList.remove("hidden");
    }
    const netId = await sha256(enc.encode(parsed.passphrase));

    let envelopeHashHex = "";
    let outObj = null;
    if (parsed.mode === "p256-raw-tag1") {
      const msg = concatBytes(RAW_P256_DOMAIN, netId, enc.encode(parsed.vaultId), fromHex(parsed.digestHex));
      envelopeHashHex = toHex(await sha256(msg));
      const rawSig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.p256Priv, msg));
      const lowS = normalizeLowS(rawSig);
      const wire = concatBytes(new Uint8Array([0x01]), lowS);
      outObj = {
        protocol: "bell-passkey-raw-v1",
        tag: 1,
        network: parsed.network,
        vaultId: parsed.vaultId,
        digestHex: parsed.digestHex,
        p256PkHex: keys.p256PubHex,
        wireHex: toHex(wire),
      };
      if (el("cs-alg-badge")) el("cs-alg-badge").textContent = "P-256 TAG 0x01";
      if (el("cs-sig-len")) el("cs-sig-len").textContent = `${wire.length} bytes (1 + 64 low-S)`;
    } else {
      const payload = parsed.payloadHex ? fromHex(parsed.payloadHex) : new Uint8Array(0);
      const msg = concatBytes(netId, enc.encode(parsed.vaultId), u32be(parsed.action), u64be(parsed.nonce), payload);
      envelopeHashHex = toHex(await sha256(msg));
      const sig = ml_dsa44.sign(msg, keys.pqSk, { context: VOS_CONTEXT });
      outObj = {
        protocol: "bell-vault-os-v1",
        network: parsed.network,
        vaultId: parsed.vaultId,
        action: parsed.action,
        nonce: parsed.nonce.toString(),
        payloadHex: parsed.payloadHex,
        sigHex: toHex(sig),
      };
      if (el("cs-alg-badge")) el("cs-alg-badge").textContent = "ML-DSA-44";
      if (el("cs-sig-len")) el("cs-sig-len").textContent = `${sig.length} bytes`;
    }

    const rev = el("cs-review-box");
    if (rev) {
      rev.textContent = `Signed ${outObj.protocol} (${parsed.network}) for ${parsed.vaultId.slice(0, 6)}…${parsed.vaultId.slice(-6)} (SHA-256 ${envelopeHashHex.slice(0, 16)}…)`;
      rev.classList.remove("hidden");
    }

    lastSignedJson = JSON.stringify(outObj, null, 2);
    if (el("cs-sig-digest")) el("cs-sig-digest").textContent = envelopeHashHex;
    if (el("cs-sig-json")) el("cs-sig-json").textContent = lastSignedJson;

    // Animated multi-part QR frames carrying 100% of the signed JSON (Version 6-L safe <= 134B/frame)
    const compactBytes = enc.encode(JSON.stringify(outObj));
    const b64 = toBase64Url(compactBytes);
    const sha8 = toHex(await sha256(compactBytes)).slice(0, 8);
    qrFrames = [];
    for (let i = 0; i < b64.length; i += QR_CHUNK_SIZE) {
      qrFrames.push(b64.slice(i, i + QR_CHUNK_SIZE));
    }
    const total = qrFrames.length;
    qrFrames = qrFrames.map((chunk, i) => `bcs2:${i + 1}/${total}:${sha8}:${chunk}`);
    qrPlaying = total > 1;
    const controls = el("cs-qr-controls");
    if (controls) controls.classList.toggle("hidden", total <= 1);
    if (el("btn-cs-qr-play")) el("btn-cs-qr-play").textContent = lang === "vi" ? "Tạm dừng" : "Pause";
    const hint = el("cs-qr-hint");
    if (hint) {
      hint.textContent = total > 1
        ? (lang === "vi" ? `Chuỗi QR động ${total} khung (100% chữ ký đầy đủ).` : `Animated ${total}-frame QR carrying 100% of the signature.`)
        : (lang === "vi" ? "QR đơn khung chứa 100% chữ ký." : "Single QR frame carrying 100% of the signature.");
    }
    showQrFrame(0);
    startQrLoop();
    el("cs-out-card")?.classList.remove("hidden");
  } catch (err) {
    showError(err?.message || "Offline signing failed.");
  }
});

el("btn-cs-qr-prev")?.addEventListener("click", () => {
  qrPlaying = false;
  stopQrLoop();
  if (el("btn-cs-qr-play")) el("btn-cs-qr-play").textContent = lang === "vi" ? "Chạy" : "Play";
  showQrFrame(qrIdx - 1);
});

el("btn-cs-qr-next")?.addEventListener("click", () => {
  qrPlaying = false;
  stopQrLoop();
  if (el("btn-cs-qr-play")) el("btn-cs-qr-play").textContent = lang === "vi" ? "Chạy" : "Play";
  showQrFrame(qrIdx + 1);
});

el("btn-cs-qr-play")?.addEventListener("click", () => {
  qrPlaying = !qrPlaying;
  if (el("btn-cs-qr-play")) el("btn-cs-qr-play").textContent = qrPlaying ? (lang === "vi" ? "Tạm dừng" : "Pause") : (lang === "vi" ? "Chạy" : "Play");
  if (qrPlaying) startQrLoop(); else stopQrLoop();
});

el("btn-cs-dl")?.addEventListener("click", () => {
  if (!lastSignedJson) return;
  const blob = new Blob([lastSignedJson], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "bell-cold-signature.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

el("btn-cs-copy")?.addEventListener("click", async () => {
  if (!lastSignedJson) return;
  await navigator.clipboard.writeText(lastSignedJson);
  const btn = el("btn-cs-copy");
  if (btn) {
    const old = btn.textContent;
    btn.textContent = lang === "vi" ? "Đã sao chép!" : "Copied!";
    setTimeout(() => { btn.textContent = old; }, 1200);
  }
});

applyLang("en");
