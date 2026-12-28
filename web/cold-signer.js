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

const I18N = {
  vi: {
    cs_sub: "Chế độ phần cứng hậu lượng tử ngoại tuyến",
    cs_offline_badge: "NGOẠI TUYẾN · connect-src 'none'",
    cs_h1: "Biến điện thoại cũ thành Ví Lạnh Hậu Lượng Tử $0",
    cs_lead: "Chạy trong sandbox trình duyệt cấm hoàn toàn kết nối mạng. Tạo khóa ML-DSA-44 & P-256 trong RAM, kiểm tra yêu cầu Vault OS và xuất mã QR chữ ký.",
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
    cs_btn_sign: "Ký ngoại tuyến",
    cs_out_h: "3. Mã QR chữ ký (Quét từ máy online)",
    cs_sig_digest: "SHA-256 thông điệp đã ký",
    cs_sig_len: "Kích thước chữ ký",
    cs_btn_copy: "Sao chép JSON chữ ký",
    cs_foot: "Ví lạnh hậu lượng tử ngoại tuyến",
    nav_home: "Trang chủ",
    nav_x402: "x402 & ATP",
    nav_docs: "Tài liệu",
  },
  en: {
    cs_sub: "Air-Gapped Post-Quantum Hardware Mode",
    cs_offline_badge: "OFFLINE · connect-src 'none'",
    cs_h1: "Turn any phone into a $0 Quantum Cold Signer",
    cs_lead: "Strict browser-enforced offline sandbox (zero network access). Generate ML-DSA-44 and P-256 keys in RAM, review Vault OS requests, and export QR signatures.",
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
    cs_btn_sign: "Sign Offline",
    cs_out_h: "3. Signed QR Payload (Scan from Online Device)",
    cs_sig_digest: "Signed Envelope SHA-256",
    cs_sig_len: "Signature Size",
    cs_btn_copy: "Copy Signed JSON",
    cs_foot: "Air-Gapped Quantum Cold Signer",
    nav_home: "Homepage",
    nav_x402: "x402 & ATP",
    nav_docs: "Docs",
  },
};

let lang = "en";
let keys = null; // { pqPk, pqSk, p256Priv, p256PubHex }
let lastSignedJson = "";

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

el("btn-cs-lang")?.addEventListener("click", () => applyLang(lang === "en" ? "vi" : "en"));

el("btn-cs-gen")?.addEventListener("click", async () => {
  showError("");
  try {
    const seedHex = String(el("cs-seed-in")?.value || "").trim();
    let seed;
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

    if (el("cs-pq-fp")) el("cs-pq-fp").textContent = fp;
    if (el("cs-p256-pk")) el("cs-p256-pk").textContent = keys.p256PubHex;
    const chip = el("cs-key-status");
    if (chip) {
      chip.textContent = "READY (RAM)";
      chip.className = "cs-chip is-ok";
    }
    if (el("btn-cs-sign")) el("btn-cs-sign").disabled = false;
  } catch (err) {
    showError(err?.message || "Key generation failed.");
  }
});

el("btn-cs-wipe")?.addEventListener("click", () => {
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
  el("cs-out-card")?.classList.add("hidden");
  showError("");
});

el("btn-cs-sample")?.addEventListener("click", () => {
  const mode = el("cs-mode")?.value || "mldsa-vault-os";
  const sample = mode === "p256-raw-tag1"
    ? {
        vaultId: "CBDWC5FDHXTFRCU2D2ZBT56KNWPUFYLJUFN2GOLY3B3MF6EGCCTYUU53",
        digestHex: "aa".repeat(32),
      }
    : {
        network: "testnet",
        vaultId: "CBDWC5FDHXTFRCU2D2ZBT56KNWPUFYLJUFN2GOLY3B3MF6EGCCTYUU53",
        action: 9,
        actionLabel: "UNFREEZE",
        nonce: 5,
        payloadHex: "",
      };
  if (el("cs-req-json")) el("cs-req-json").value = JSON.stringify(sample, null, 2);
});

el("btn-cs-sign")?.addEventListener("click", async () => {
  showError("");
  try {
    if (!keys) throw new Error("Generate offline keys first.");
    const req = JSON.parse(String(el("cs-req-json")?.value || "{}"));
    const mode = el("cs-mode")?.value || "mldsa-vault-os";
    if (!/^C[A-Z2-7]{55}$/.test(String(req.vaultId || ""))) {
      throw new Error("vaultId must be a valid Stellar contract ID (C…).");
    }

    let envelopeHashHex = "";
    let outObj = null;
    if (mode === "p256-raw-tag1") {
      if (!/^[0-9a-f]{64}$/i.test(String(req.digestHex || ""))) {
        throw new Error("digestHex must be 64 hex chars (32 bytes).");
      }
      const msg = concatBytes(RAW_P256_DOMAIN, enc.encode(req.vaultId), fromHex(req.digestHex));
      envelopeHashHex = toHex(await sha256(msg));
      const rawSig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.p256Priv, msg));
      const lowS = normalizeLowS(rawSig);
      const wire = concatBytes(new Uint8Array([0x01]), lowS);
      outObj = {
        protocol: "bell-passkey-raw-v1",
        tag: 1,
        vaultId: req.vaultId,
        digestHex: req.digestHex.toLowerCase(),
        p256PkHex: keys.p256PubHex,
        wireHex: toHex(wire),
      };
      if (el("cs-alg-badge")) el("cs-alg-badge").textContent = "P-256 TAG 0x01";
      if (el("cs-sig-len")) el("cs-sig-len").textContent = `${wire.length} bytes (1 + 64 low-S)`;
    } else {
      const pass = NET_PASSPHRASE[String(req.network || "testnet").toLowerCase()] || NET_PASSPHRASE.testnet;
      const netId = await sha256(enc.encode(pass));
      const payload = req.payloadHex ? fromHex(req.payloadHex) : new Uint8Array(0);
      const msg = concatBytes(netId, enc.encode(req.vaultId), u32be(Number(req.action || 0)), u64be(req.nonce || 0), payload);
      envelopeHashHex = toHex(await sha256(msg));
      const sig = ml_dsa44.sign(msg, keys.pqSk, { context: VOS_CONTEXT });
      outObj = {
        protocol: "bell-vault-os-v1",
        network: req.network || "testnet",
        vaultId: req.vaultId,
        action: Number(req.action || 0),
        nonce: Number(req.nonce || 0),
        sigHex: toHex(sig),
      };
      if (el("cs-alg-badge")) el("cs-alg-badge").textContent = "ML-DSA-44";
      if (el("cs-sig-len")) el("cs-sig-len").textContent = `${sig.length} bytes`;
    }

    const rev = el("cs-review-box");
    if (rev) {
      rev.textContent = `Signed ${outObj.protocol} for ${req.vaultId.slice(0, 6)}…${req.vaultId.slice(-6)} · SHA-256 ${envelopeHashHex.slice(0, 16)}…`;
      rev.classList.remove("hidden");
    }

    lastSignedJson = JSON.stringify(outObj, null, 2);
    if (el("cs-sig-digest")) el("cs-sig-digest").textContent = envelopeHashHex;
    if (el("cs-sig-json")) el("cs-sig-json").textContent = lastSignedJson;
    // Render compact QR envelope (<= 134B for pure-JS Version 6-L QR; full JSON stays in Copy box)
    const qrPayload = mode === "p256-raw-tag1"
      ? `bcs:p1:${req.vaultId.slice(0, 8)}:${req.digestHex.slice(0, 16)}:${btoa(String.fromCharCode(...fromHex(outObj.wireHex))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`
      : `bcs:m1:${req.vaultId.slice(0, 8)}:${outObj.action}:${outObj.nonce}:${envelopeHashHex.slice(0, 24)}:${outObj.sigHex.slice(0, 48)}`;
    if (el("cs-qr-wrap")) renderSvgSafe(el("cs-qr-wrap"), renderQrSvg(qrPayload.slice(0, 132), 200));
    el("cs-out-card")?.classList.remove("hidden");
  } catch (err) {
    showError(err?.message || "Offline signing failed.");
  }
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
