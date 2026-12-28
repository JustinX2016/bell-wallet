import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { WALLET_CONFIG } from "./config.js?v=4.6.0";
import {
  decryptPayload,
  encryptClaimKit,
  encryptPayload,
  fromHex,
  hasPinVault,
  hasSecondarySlot,
  isNfcSupported,
  nfcReadText,
  nfcWriteText,
  renderQrSvg,
  savePinVault,
  shamirCombine2of3,
  shamirSplit2of3,
  toHex,
  unlockPinVault,
} from "./crypto-ux.js?v=4.6.0";
import {
  ACT_PASSKEY_SWAP,
  ACT_SET_DURESS_KEY,
  ACT_SET_SWAP_ROUTER,
  ACT_SET_UNDO_DELAY,
  ASSET_PRIMARY,
  MIN_EXIT_COOLDOWN,
  PASSKEY_POLICY_REQUIRED_2FA,
  buildSwapPayload,
  computeMerkleTree,
  getDirectActivity,
  getHorizonBalances,
  getVaultSwapQuote,
  isV45VaultStatus,
} from "./soroban-client.js?v=4.6.0";

const EXPERT_BASE = "https://stellar.expert/explorer/testnet";
const CONTEXT_BYTES = new TextEncoder().encode("bell-wallet-v2");
const SESSION_KEY = "bell_wallet_session_v2";
const DAY_LEDGERS = 17280;
const enc = new TextEncoder();

const ACT_SEND_PQ = 1;
const ACT_SET_ROOT = 2;
const ACT_SET_LIMIT = 3;
const ACT_SET_SCHEDULE = 4;
const ACT_SET_PASSKEY = 5;
const ACT_UNFREEZE = 6;
const ACT_INSTANT_EXIT = 7;
const ACT_DISABLE_SHIELD = 8;
const ACT_ABORT_INHERIT = 11;
const ACT_SET_SUBCARD = 12;
const ACT_SET_YIELD = 13;
const ACT_YIELD_DEPOSIT = 14;
const ACT_ROTATE_OWNER = 15;
const ACT_SET_GUARDIANS = 16;
const ACT_APPROVE_REC = 17;
const ACT_SET_TRUSTED = 18;
const ACT_SET_UNTRUSTED_CAP = 19;
const ACT_PASSKEY_CHECKIN = 20;
const ACT_PASSKEY_SEND = 21;
const ACT_PASSKEY_EXIT = 22;
const ACT_SET_ASSET_LIMIT = 23;
const ASSET_XLM = 2;
const TRAVEL_KEY = "bell_wallet_travel_mode";
const AGENT_CARDS_KEY = "bell_wallet_agent_subcards";

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_HALF_N = P256_N >> 1n;
const PHASES = ["Active", "Veto", "Claimable", "Streaming"];

const PRESETS = {
  demo: { period: 12, veto: 12, drip: 24, label: "Demo (12L)" },
  "14": { period: 14 * DAY_LEDGERS, veto: 3 * DAY_LEDGERS, drip: 30 * DAY_LEDGERS, label: "2 tuần" },
  "30": { period: 30 * DAY_LEDGERS, veto: 7 * DAY_LEDGERS, drip: 60 * DAY_LEDGERS, label: "1 tháng" },
  "90": { period: 90 * DAY_LEDGERS, veto: 14 * DAY_LEDGERS, drip: 90 * DAY_LEDGERS, label: "3 tháng" },
  "180": { period: 180 * DAY_LEDGERS, veto: 21 * DAY_LEDGERS, drip: 120 * DAY_LEDGERS, label: "6 tháng" },
  "365": { period: 365 * DAY_LEDGERS, veto: 30 * DAY_LEDGERS, drip: 180 * DAY_LEDGERS, label: "1 năm" },
};

const I18N = {
  vi: {
    hero_h: "Bell Wallet v2 · Ví Hậu Lượng Tử Phổ Thông",
    hero_p: "Dùng ngay như ví thường hoặc bật Bảo vệ Hậu Lượng Tử ML-DSA-44: mở khóa PIN 6 số cục bộ, Duress PIN chống ép buộc, Khôi phục 2-of-3 & NFC/Shamir, Thẻ phụ Gia đình/AI Agent, Auto-Yield và Kế thừa Passkey 0 gas.",
    btn_create: "Tạo Bell Wallet v2 (30 XLM)",
    tab_home: "1 · Ví, QR & PIN",
    tab_shield: "2 · ⚡ Rút nhanh & Danh bạ",
    tab_rec: "3 · Khôi phục 2-of-3 & NFC",
    tab_sub: "4 · Thẻ Phụ, Yield & Cầu nối",
    tab_inh: "5 · Kế thừa & Watchdog",
  },
  en: {
    hero_h: "Bell Wallet v2 · Everyday Post-Quantum Smart Wallet",
    hero_p: "Start in Standard mode or toggle Post-Quantum Shield (ML-DSA-44): 6-digit IndexedDB PIN, Duress PIN, 2-of-3 Social Recovery & NFC/Shamir, Family/AI Agent Sub-Cards, Auto-Yield & 0-gas Passkey Inheritance.",
    btn_create: "Create Testnet Bell Wallet v2 (30 XLM)",
    tab_home: "1 · Wallet, QR & PIN",
    tab_shield: "2 · ⚡ Fast Exit & Contacts",
    tab_rec: "3 · 2-of-3 Recovery & NFC",
    tab_sub: "4 · Sub-Cards, Yield & CCTP",
    tab_inh: "5 · Inheritance & Watchdog",
  },
};

const state = {
  walletId: null,
  ownerKp: null,
  demoFriendAddr: null,
  mldsaPk: null,
  mldsaSk: null,
  g2Pk: null,
  g2Sk: null,
  g3Pk: null,
  g3Sk: null,
  recPropId: null,
  recPropPayload: null,
  recNewOwnerKp: null,
  subCardKp: null,
  subCardMerchant: null,
  shamirShares: null,
  trustedCache: new Set(),
  webauthnCredId: null,
  softP256KeyPair: null,
  lastStatus: null,
  computedRoot: "",
  computedMembers: [],
  decoyMode: false,
  decoyInfo: null,
  pendingSendObj: null,
  lastAgentSecretMem: "",
  lastAgentHolderMem: "",
  lastAgentLimitXlm: "2.0",
  lastAgentMerchants: "",
  activeSwapRouterId: "",
  sessionTxs: [],
  lastActivityItems: [],
  busy: false,
};

const el = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let toastTimer = null;
function toast(msg) {
  const t = el("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

function getSdk() {
  const sdk = globalThis.StellarSdk;
  if (!sdk?.rpc?.Server) throw new Error("Local Stellar SDK missing.");
  return sdk;
}

function concatBytes(parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}
async function sha256(b) { return new Uint8Array(await crypto.subtle.digest("SHA-256", b)); }
function u16be(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, false); return b; }
function u32be(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, false); return b; }
function u64be(v) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), false); return b; }
function i128be(v) {
  let n = BigInt(v);
  const out = new Uint8Array(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
}
function toBigInt(b) { let v = 0n; for (const x of b) v = (v << 8n) | BigInt(x); return v; }
function bigTo32(v) { const out = new Uint8Array(32); for (let i = 31; i >= 0; i -= 1) { out[i] = Number(v & 0xffn); v >>= 8n; } return out; }
function normalizeLowS(sig64) {
  const r = sig64.slice(0, 32);
  let s = toBigInt(sig64.slice(32, 64));
  if (s > P256_HALF_N) s = P256_N - s;
  return concatBytes([r, bigTo32(s)]);
}
function derToCompactLowS(der) {
  const b = new Uint8Array(der);
  let off = 2 + (b[1] & 0x80 ? b[1] & 0x7f : 0);
  const rLen = b[off + 1];
  const rRaw = b.slice(off + 2, off + 2 + rLen);
  off = off + 2 + rLen;
  const sLen = b[off + 1];
  const sRaw = b.slice(off + 2, off + 2 + sLen);
  let s = toBigInt(sRaw);
  if (s > P256_HALF_N) s = P256_N - s;
  return concatBytes([bigTo32(toBigInt(rRaw)), bigTo32(s)]);
}
function fmtXlm(raw) {
  const n = BigInt(raw ?? 0);
  const w = n / 10_000000n;
  const f = (n % 10_000000n).toString().padStart(7, "0").replace(/0+$/, "");
  return `${w}${f ? `.${f}` : ""}`;
}
function xlmToStroops(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error("Số lượng XLM phải > 0");
  return BigInt(Math.round(n * 10_000000));
}

async function walletMsg(walletId, action, nonce, payload) {
  const netId = await sha256(enc.encode(WALLET_CONFIG.networkPassphrase));
  return concatBytes([netId, enc.encode(walletId), u32be(action), u64be(nonce), payload]);
}
function sendPayload(asset, amount, toStr) {
  return concatBytes([new Uint8Array([asset]), i128be(amount), enc.encode(toStr)]);
}
function guardiansPayload(keys, threshold, timelock) {
  return concatBytes([u32be(threshold), u32be(timelock), u32be(keys.length), ...keys]);
}
function subcardPayload(holderStr, limit, windowLedgers, enabled, recipients = []) {
  const hb = enc.encode(holderStr);
  const parts = [u16be(hb.length), hb, i128be(limit), u32be(windowLedgers), new Uint8Array([enabled ? 1 : 0]), u16be(recipients.length)];
  for (const r of recipients) { const rb = enc.encode(r); parts.push(u16be(rb.length), rb); }
  return concatBytes(parts);
}

const scAddr = (a) => getSdk().Address.fromString(a).toScVal();
const scBytes = (b) => getSdk().xdr.ScVal.scvBytes(new Uint8Array(b));
const scU32 = (v) => getSdk().xdr.ScVal.scvU32(v);
const scU64 = (v) => getSdk().xdr.ScVal.scvU64(getSdk().xdr.Uint64.fromString(BigInt(v).toString()));
const scBool = (v) => getSdk().xdr.ScVal.scvBool(Boolean(v));
const scI128 = (v) => {
  const sdk = getSdk();
  const n = BigInt(v);
  return sdk.xdr.ScVal.scvI128(new sdk.xdr.Int128Parts({
    hi: sdk.xdr.Int64.fromString((n >> 64n).toString()),
    lo: sdk.xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
};

function log(text, hash = null, isErr = false) {
  if (state.decoyMode) return;
  const ul = el("wallet-log");
  const li = document.createElement("li");
  li.className = isErr ? "log-err" : hash ? "log-ok" : "log-info";
  const sp = document.createElement("span");
  sp.textContent = text;
  li.appendChild(sp);
  if (hash) {
    const a = document.createElement("a");
    a.href = `${EXPERT_BASE}/tx/${encodeURIComponent(hash)}`;
    a.target = "_blank";
    a.rel = "noreferrer";
    a.textContent = `${hash.slice(0, 10)}…${hash.slice(-6)} ↗`;
    li.appendChild(a);
  }
  ul.prepend(li);
}

const API_BASE =
  (typeof window !== "undefined" && (
    (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) ||
    location.protocol === "chrome-extension:" ||
    location.protocol === "capacitor:"
  ))
    ? "https://bell.astroteam.site"
    : "";

async function postApi(url, body) {
  const fullUrl = url.startsWith("http") ? url : `${API_BASE}${url}`;
  const r = await fetch(fullUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.ok) throw new Error(data.error || `Relayer error (${r.status})`);
  return data;
}

async function fundTestnet(pub) {
  const sdk = getSdk();
  const r = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(pub)}`);
  if (!r.ok) throw new Error(`Friendbot error ${r.status}`);
  const server = new sdk.rpc.Server(WALLET_CONFIG.rpc);
  for (let i = 0; i < 15; i += 1) {
    try { await server.getAccount(pub); return; } catch { await sleep(1000); }
  }
  throw new Error("Friendbot timeout");
}

async function submitTx(kp, ops, label, silent = false) {
  const sdk = getSdk();
  const server = new sdk.rpc.Server(WALLET_CONFIG.rpc);
  const acc = await server.getAccount(kp.publicKey());
  const tb = new sdk.TransactionBuilder(acc, { fee: "25000000", networkPassphrase: WALLET_CONFIG.networkPassphrase });
  for (const op of ops) tb.addOperation(op);
  const built = tb.setTimeout(180).build();
  const sim = await server.simulateTransaction(built);
  if (sdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error || "Simulation reverted");
  const prep = sdk.rpc.assembleTransaction(built, sim).build();
  prep.sign(kp);
  let sent = await server.sendTransaction(prep);
  for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) {
    await sleep(1200);
    sent = await server.sendTransaction(prep);
  }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") throw new Error(`RPC error: ${sent.status}`);
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") {
      if (!silent && !state.decoyMode) {
        log(`✓ ${label}`, sent.hash);
        const entry = {
          hash: sent.hash,
          label,
          title: label,
          ts: Date.now(),
          source: "vault",
          direction: /send|swap|exit/i.test(label) ? "out" : "self",
          ok: true,
          session: true,
        };
        state.sessionTxs = [entry, ...state.sessionTxs.filter((x) => x.hash !== sent.hash)].slice(0, 25);
        renderWebActivityList(mergeActivityWithSession(state.lastActivityItems, state.sessionTxs), state.ownerKp?.publicKey() || "");
        loadWebActivity(true).catch(() => {});
      }
      return got;
    }
    if (got.status === "FAILED") throw new Error(`TX failed on-chain (${sent.hash})`);
  }
  throw new Error(`Timeout (${sent.hash})`);
}

async function simRead(walletId, method, args = []) {
  const sdk = getSdk();
  const server = new sdk.rpc.Server(WALLET_CONFIG.rpc);
  const dummy = new sdk.Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
  const tx = new sdk.TransactionBuilder(dummy, { fee: "100000", networkPassphrase: WALLET_CONFIG.networkPassphrase })
    .addOperation(new sdk.Contract(walletId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (sdk.rpc.Api.isSimulationError(sim)) throw new Error(`${method}() read failed`);
  return sdk.scValToNative(sim.result.retval);
}
const readStatus = (id) => simRead(id, "status");

function buildSnapshot() {
  if (!state.walletId || !state.ownerKp) return null;
  return {
    walletId: state.walletId,
    ownerSecret: state.ownerKp.secret(),
    demoFriendAddr: state.demoFriendAddr,
    mldsaPk: state.mldsaPk ? toHex(state.mldsaPk) : null,
    mldsaSk: state.mldsaSk ? toHex(state.mldsaSk) : null,
    g2Pk: state.g2Pk ? toHex(state.g2Pk) : null,
    g2Sk: state.g2Sk ? toHex(state.g2Sk) : null,
    g3Pk: state.g3Pk ? toHex(state.g3Pk) : null,
    g3Sk: state.g3Sk ? toHex(state.g3Sk) : null,
  };
}
function applySnapshot(snap) {
  state.walletId = snap.walletId;
  state.ownerKp = getSdk().Keypair.fromSecret(snap.ownerSecret);
  state.demoFriendAddr = snap.demoFriendAddr || "";
  state.mldsaPk = snap.mldsaPk ? fromHex(snap.mldsaPk) : null;
  state.mldsaSk = snap.mldsaSk ? fromHex(snap.mldsaSk) : null;
  state.g2Pk = snap.g2Pk ? fromHex(snap.g2Pk) : null;
  state.g2Sk = snap.g2Sk ? fromHex(snap.g2Sk) : null;
  state.g3Pk = snap.g3Pk ? fromHex(snap.g3Pk) : null;
  state.g3Sk = snap.g3Sk ? fromHex(snap.g3Sk) : null;
  if (state.demoFriendAddr) el("send-to").value = state.demoFriendAddr;
  el("exit-to").value = state.ownerKp.publicKey();
  el("inspect-id").value = state.walletId;
}
function saveSession() {
  try { const s = buildSnapshot(); if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch {}
}

function updateQr(addr) {
  if (!addr) return;
  const uri = `web+stellar:pay?destination=${addr}`;
  el("qr-addr").textContent = addr;
  el("bridge-dest").textContent = addr;
  try {
    const svgStr = renderQrSvg(uri, 108);
    // Safe SVG insertion: generated exclusively by local offline QR encoder from Stellar strkey
    el("qr-box").innerHTML = svgStr;
  } catch {}
}

function updatePreFlight() {
  const vi = typeof document !== "undefined" && document.documentElement.lang === "vi";
  const to = el("send-to").value.trim();
  const amtNum = Number(el("send-amt").value || 0);
  const st = state.lastStatus;
  if (!to || !amtNum) {
    el("pf-title").textContent = vi ? "Pre-Flight Guard: Nhập địa chỉ & số tiền" : "Pre-Flight Guard: Enter recipient & amount";
    el("pf-detail").textContent = vi ? "Tự động kiểm tra danh bạ tin cậy và hạn mức trước khi ký." : "Automatically checks trusted contacts and daily caps before signing.";
    return;
  }
  const isShield = st && Number(st.mode) === 1;
  const trusted = state.trustedCache.has(to);
  const dailyLim = st ? Number(BigInt(st.daily_limit)) / 1e7 : 0;
  const untrustedCap = st ? Number(BigInt(st.untrusted_limit || 0)) / 1e7 : 0;
  if (!isShield) {
    el("pf-title").textContent = vi ? `Pre-Flight · Ví Thường (${amtNum} XLM)` : `Pre-Flight · Standard Mode (${amtNum} XLM)`;
    el("pf-detail").textContent = vi ? `Gửi tới ${to.slice(0, 8)}…${to.slice(-6)} · Không giới hạn ngày.` : `Send to ${to.slice(0, 8)}…${to.slice(-6)} · Unrestricted daily limit.`;
    return;
  }
  if (!trusted && untrustedCap > 0 && amtNum > untrustedCap) {
    el("pf-title").textContent = vi ? `CẢNH BÁO VÍ LẠ: vượt trần ${untrustedCap} XLM` : `UNKNOWN RECIPIENT: exceeds ${untrustedCap} XLM cap`;
    el("pf-detail").textContent = vi ? "Địa chỉ này chưa nằm trong Sổ Tin cậy. Hãy thêm vào Danh bạ hoặc ký ML-DSA-44." : "Address is not in Trusted Contacts. Add to Trusted Contacts or sign with ML-DSA-44.";
    return;
  }
  if (amtNum > dailyLim) {
    el("pf-title").textContent = vi ? `Vượt hạn mức ngày (${dailyLim} XLM) → Cần ML-DSA-44` : `Over daily limit (${dailyLim} XLM) → Requires ML-DSA-44`;
    el("pf-detail").textContent = vi ? `Dùng nút "Rút két PQ" để xác thực hậu lượng tử cho ${amtNum} XLM.` : `Use "PQ Vault Spend" to authorize ${amtNum} XLM with ML-DSA-44.`;
    return;
  }
  el("pf-title").textContent = trusted
    ? (vi ? `Địa chỉ Tin cậy (${amtNum} XLM · Passkey 0 Gas)` : `Trusted Contact (${amtNum} XLM · 0-Gas Passkey)`)
    : (vi ? `Địa chỉ mới trong trần an toàn (${amtNum} XLM)` : `New address within cap (${amtNum} XLM)`);
  el("pf-detail").textContent = vi
    ? `Người nhận: ${to.slice(0, 10)}…${to.slice(-6)} · Giao dịch Passkey tự gia hạn đồng hồ kế thừa.`
    : `Recipient: ${to.slice(0, 10)}…${to.slice(-6)} · Passkey spend silently refreshes inheritance timer.`;
}
el("send-to").addEventListener("input", updatePreFlight);
el("send-amt").addEventListener("input", updatePreFlight);

function renderStatus(st) {
  state.lastStatus = st;
  const isShield = Number(st.mode) === 1;
  const frozen = Boolean(st.frozen);
  const duress = Boolean(st.duress);
  const phaseName = PHASES[Number(st.phase)] || "Active";
  const th = Number(st.threshold || 1);
  const gc = Number(st.guardian_count || 1);

  if (state.decoyMode) {
    const dBal = Number(state.decoyInfo?.decoyBalanceXlm ?? 12.5).toFixed(2);
    const dName = state.decoyInfo?.decoyName || "Daily Wallet";
    const dPub = state.decoyInfo?.decoyPub || "";
    el("duress-decoy-bar").style.display = "block";
    el("bal-xlm").textContent = `${dBal} XLM`;
    el("bal-primary").textContent = `${dName}${dPub ? ` · ${dPub.slice(0, 6)}…${dPub.slice(-4)}` : ""} · Standard`;
    el("mode-pill").className = "badge";
    el("mode-pill").textContent = "STANDARD WALLET";
    el("m-wallet").textContent = "—";
    el("m-mode").textContent = "Standard";
    el("m-passkey").textContent = "—";
    el("m-checkin").textContent = "—";
    el("phase-badge").textContent = "Active";
    el("travel-pill")?.classList.add("hidden");
    el("web-pending-send-bar")?.classList.add("hidden");
    el("swap-router-setup")?.classList.add("hidden");
    if (el("inspect-id")) el("inspect-id").value = "";
    if (el("inspect-out")) el("inspect-out").textContent = "Protocol 30 Inspector…";
    if (el("inspect-link")) el("inspect-link").href = "#";
    if (el("send-to")) el("send-to").value = "";
    if (el("trust-addr")) el("trust-addr").value = "";
    if (el("exit-to")) el("exit-to").value = "";
    if (el("heir-out")) el("heir-out").textContent = "Merkle SHA-256 Root";
    if (el("sc-out")) el("sc-out").textContent = "x402 AI Agent Sub-Card · Ready.";
    if (el("pin-duress-status")) {
      el("pin-duress-status").textContent = "Duress: OFF";
      el("pin-duress-status").className = "badge";
    }
    if (el("btn-open-claim-portal")) el("btn-open-claim-portal").href = "../claim.html";
    if (dPub) {
      updateQr(dPub);
    } else {
      if (el("qr-addr")) el("qr-addr").textContent = "—";
      if (el("bridge-dest")) el("bridge-dest").textContent = "—";
      el("qr-box")?.replaceChildren();
    }
    el("activity-list")?.replaceChildren();
    el("wallet-log")?.replaceChildren();
    el("sc-cards-list")?.replaceChildren();
    el("heir-list")?.replaceChildren();
    updateButtons();
    return;
  }
  el("duress-decoy-bar").style.display = "none";

  const vi = typeof document !== "undefined" && document.documentElement.lang === "vi";
  const pill = el("mode-pill");
  pill.className = frozen ? "badge frozen" : isShield ? "badge shield" : "badge";
  pill.textContent = duress ? "DURESS LOCKED" : frozen ? (vi ? "ĐÃ ĐÓNG BĂNG" : "FROZEN") : isShield ? `PQ SHIELD (${th}/${gc})` : "STANDARD";

  const activeId = state.walletId || WALLET_CONFIG.walletId;
  el("m-wallet").textContent = state.walletId
    ? `${state.walletId.slice(0, 8)}…${state.walletId.slice(-6)}`
    : `${WALLET_CONFIG.walletId.slice(0, 8)}… (${vi ? "Mẫu" : "Demo"})`;
  el("m-mode").textContent = duress ? "DURESS LOCK" : frozen ? (vi ? "ĐÃ ĐÓNG BĂNG" : "FROZEN") : isShield ? `ML-DSA-44 · ${th}-of-${gc}` : (vi ? "Ví Thường" : "Standard");
  el("m-passkey").textContent = st.passkey_enabled ? `Passkey ON (n=${st.passkey_nonce})` : (vi ? "Chưa đăng ký" : "Not registered");

  const leftLedgers = Math.max(0, Number(st.last_checkin) + Number(st.period) - Number(st.ledger));
  const leftDays = (leftLedgers / DAY_LEDGERS).toFixed(1);
  el("m-checkin").textContent = isShield
    ? (Number(st.period) < DAY_LEDGERS ? `${leftLedgers}L` : `~${leftDays}d`) + ` · Yield ${fmtXlm(st.yield_deployed)}`
    : (vi ? "Tắt (Ví thường)" : "Off (Standard)");

  el("phase-badge").textContent = duress ? "DURESS" : frozen ? "FROZEN" : phaseName;
  el("bal-xlm").textContent = `${fmtXlm(st.balance_xlm)} XLM`;
  el("bal-primary").textContent = `Primary/USDC: ${fmtXlm(st.balance_primary)} · Yield: ${fmtXlm(st.yield_deployed)} · ${st.trusted_count || 0} ${vi ? "tin cậy" : "trusted"}`;
  el("yield-state").textContent = st.yield_adapter_set
    ? (vi ? `Adapter ON · Đang gửi ${fmtXlm(st.yield_deployed)} XLM` : `Adapter ON · ${fmtXlm(st.yield_deployed)} XLM deployed`)
    : (vi ? "Chưa kết nối (0 deployed)" : "Not connected (0 deployed)");

  if (isShield) {
    const spent = BigInt(st.spent);
    const lim = BigInt(st.daily_limit);
    const pct = lim > 0n ? Math.min(100, Number((spent * 100n) / lim)) : 0;
    el("limit-txt").textContent = `${fmtXlm(spent)} / ${fmtXlm(lim)} XLM`;
    el("limit-bar").style.width = `${pct}%`;
    el("limit-meter").className = pct >= 90 ? "meter warn" : "meter ok";
    const ucap = BigInt(st.untrusted_limit || 0);
    el("limit-sub").textContent = vi
      ? `Reset @ L${st.budget_resets_at} · Trần ví lạ: ${ucap > 0n ? fmtXlm(ucap) + " XLM" : "Tắt"} · Cooldown: ${st.exit_cooldown}L`
      : `Resets @ L${st.budget_resets_at} · Unknown cap: ${ucap > 0n ? fmtXlm(ucap) + " XLM" : "Off"} · Cooldown: ${st.exit_cooldown}L`;
  } else {
    el("limit-txt").textContent = vi ? "Không giới hạn (Ví thường)" : "Unrestricted (Standard)";
    el("limit-bar").style.width = "0%";
    el("limit-sub").textContent = vi
      ? "Ví Thường — chi tiêu tự do. Bật Quantum Shield để áp dụng hạn mức ngày."
      : "Standard Mode — unrestricted sends. Enable Quantum Shield to enforce daily caps.";
  }

  if (st.pending_exit) {
    const wait = Math.max(0, Number(st.pending_exit_after) - Number(st.ledger));
    el("cooldown-status").textContent = wait > 0
      ? (vi ? `Lệnh rút 100% đang chờ: còn ${wait} ledgers (~${wait * 5}s).` : `100% Exit pending: ${wait} ledgers remaining (~${wait * 5}s).`)
      : (vi ? `Hết Cooldown — bấm "2. Hoàn tất rút" để quét toàn bộ tài sản.` : `Cooldown complete — click "2. Execute Exit" to sweep 100%.`);
  } else {
    el("cooldown-status").textContent = vi ? "Chưa có lệnh rút toàn bộ nào đang chờ." : "No full-exit request pending.";
  }

  // v4.5.0: Sync Undo Send delay selector & PendingSend banner (using canonical st.pending_send)
  if (el("cfg-undo-delay") && st.undo_delay !== undefined && !el("cfg-undo-delay").matches(":focus")) {
    const known = ["0", "6", "12", "60", "120", "720"];
    const val = String(Number(st.undo_delay || 0));
    if (known.includes(val)) el("cfg-undo-delay").value = val;
  }
  const psBar = el("web-pending-send-bar");
  if (psBar) {
    if (st.pending_send) {
      psBar.classList.remove("hidden");
      const waitPs = Math.max(0, Number(st.pending_send_after || 0) - Number(st.ledger || 0));
      el("web-ps-text").textContent = waitPs > 0
        ? (vi ? `Còn ${waitPs} ledgers (~${waitPs * 5}s) trước khi thực thi. Bạn có thể hoàn tác ngay.` : `${waitPs} ledgers (~${waitPs * 5}s) remaining before execution. You can undo now.`)
        : (vi ? `Đã hết thời gian chờ — hoàn tác hoặc thực thi ngay.` : `Grace window elapsed — undo or execute now.`);
      if (state.walletId && !state.pendingSendObj) {
        simRead(state.walletId, "pending_send").then((ps) => {
          state.pendingSendObj = ps || null;
          if (ps && el("web-ps-text")) {
            const toShort = ps.to ? `${String(ps.to).slice(0, 6)}…${String(ps.to).slice(-4)}` : "";
            const assetLbl = Number(ps.asset) === ASSET_PRIMARY ? "USDC" : "XLM";
            el("web-ps-text").textContent = `${fmtXlm(ps.amount)} ${assetLbl} → ${toShort} · ${waitPs > 0 ? `${waitPs}L (~${waitPs * 5}s)` : "Ready"}`;
          }
        }).catch(() => {});
      }
    } else {
      state.pendingSendObj = null;
      psBar.classList.add("hidden");
    }
  }

  // v4.5.0: Sync Claim Portal link with active vault ID
  const portalLink = el("btn-open-claim-portal");
  if (portalLink && activeId) {
    portalLink.href = `../claim.html?vault=${encodeURIComponent(activeId)}`;
  }

  // v4.5.0: Sync Vault Swap source & router setup banner
  syncVaultSwapUi(st);

  // v4.5.0: Sync Duress armed badge & Travel Mode UI
  if (st.duress_key_set && el("pin-duress-status")) {
    el("pin-duress-status").textContent = "Duress: ARMED";
    el("pin-duress-status").className = "badge ok";
  }
  syncTravelUi();
  updateSubcardLimitWarn();

  if (activeId) updateQr(activeId);
  updatePreFlight();
  updateButtons();
}

function updateButtons() {
  const hasW = Boolean(state.walletId && state.ownerKp);
  if (typeof document !== "undefined") {
    document.body.classList.toggle("has-wallet", hasW || Boolean(state.decoyMode));
  }
  const st = state.lastStatus;
  const isShield = Boolean(st && Number(st.mode) === 1);
  const solo = isShield && Number(st?.threshold || 1) === 1;
  const ms = isShield && Number(st?.threshold || 1) >= 2;
  const frozen = Boolean(st && st.frozen);
  const hasPq = Boolean(state.mldsaSk);
  const hasPk = Boolean(state.webauthnCredId || state.softP256KeyPair);
  const hasWa = Boolean(state.webauthnCredId);
  const pending = Boolean(st && st.pending_exit);
  const dis = (id, off) => { const b = el(id); if (b) b.disabled = state.busy || off; };

  dis("btn-create", false);
  dis("btn-import", false);
  dis("btn-export", !hasW);
  dis("btn-copy-addr", !hasW);
  dis("btn-copy-bridge", !hasW);
  dis("btn-deposit", !hasW);
  dis("btn-save-pin", !hasW);
  dis("btn-panic", !hasW || frozen);
  dis("btn-duress", !hasW || frozen);
  dis("btn-unfreeze", !hasW || !frozen || (isShield && (!solo || !hasPq)));
  dis("btn-send-owner", !hasW || frozen);
  dis("btn-send-passkey", !hasW || frozen || !hasPk);
  dis("btn-send-pq", !hasW || !solo || frozen || !hasPq);

  dis("btn-enable-shield", !hasW || isShield);
  dis("btn-update-limit", !hasW || !solo || !hasPq);
  dis("btn-set-untrusted", !hasW || !solo || !hasPq);
  dis("btn-save-undo-delay", !hasW || frozen || (isShield && (!solo || !hasPq)));
  dis("btn-disable-shield", !hasW || !solo || frozen || !hasPq);
  dis("btn-add-trusted", !hasW || (isShield && (!solo || !hasPq)));
  dis("btn-check-trusted", !hasW);
  dis("btn-travel-toggle", !hasW || !isShield || frozen || !solo || !hasPq);
  const isLegacyV = Boolean(st && !isV45VaultStatus(st));
  dis("btn-web-connect-router", !hasW || (!isLegacyV && (frozen || (isShield && (!solo || !hasPq)))));
  dis("btn-web-ps-undo", !hasW || !st?.pending_send);
  dis("btn-web-ps-exec", !hasW || frozen || !st?.pending_send);

  dis("btn-instant-exit", !hasW || !solo || frozen || !hasPq);
  dis("btn-instant-exit-wa", !hasW || !solo || frozen || !hasPq || !hasWa);
  dis("btn-req-exit", !hasW || !isShield || frozen);
  dis("btn-cancel-exit", !hasW || !pending);
  dis("btn-exec-exit", !hasW || !pending || frozen);

  dis("btn-upgrade-2of3", !hasW || !solo || !hasPq);
  dis("btn-rec-propose", !hasW || !ms || !hasPq);
  dis("btn-rec-approve", !hasW || !ms || state.recPropId === null || !state.g2Sk);
  dis("btn-rec-exec", !hasW || !ms || state.recPropId === null);

  dis("btn-shamir-split", !hasW || !hasPq);
  dis("btn-shamir-verify", !state.shamirShares);
  dis("btn-nfc-write", !state.shamirShares);

  dis("btn-x402-run", !hasW || !solo || frozen || !hasPq);
  dis("btn-dex-swap", !hasW || frozen);
  dis("btn-yield-connect", !hasW || (isShield && (!solo || !hasPq)) || !WALLET_CONFIG.yieldPoolId);
  dis("btn-yield-dep", !hasW || frozen || (isShield && (!solo || !hasPq)) || !WALLET_CONFIG.yieldPoolId);
  dis("btn-yield-rec", !hasW || !WALLET_CONFIG.yieldPoolId);
  dis("btn-sc-create", !hasW || (isShield && (!solo || !hasPq)));
  dis("btn-sc-provision", !hasW || frozen || (isShield && (!solo || !hasPq)));
  dis("btn-sc-pay", !hasW || frozen || !state.subCardKp);
  dis("btn-sc-bad", !hasW || frozen || !state.subCardKp);
  dis("btn-sc-revoke", !hasW || !state.subCardKp);

  dis("btn-reg-wa", !hasW || (isShield && (!solo || !hasPq)));
  dis("btn-reg-soft", !hasW || (isShield && (!solo || !hasPq)));
  dis("btn-ci-gasless", !hasW || !hasPk);
  dis("btn-save-schedule", !hasW || !solo || !hasPq);
  dis("btn-abort-inh", !hasW || !solo || !hasPq);
  dis("btn-commit-root", !hasW || !solo || !hasPq || !state.computedRoot);
  dis("btn-reg-watchdog", !hasW);
  if (el("swap-acct-vault")) {
    const canVaultSwap = Boolean(hasW && !frozen && !state.decoyMode);
    el("swap-acct-vault").disabled = !canVaultSwap;
    el("swap-acct-vault").setAttribute("aria-disabled", canVaultSwap ? "false" : "true");
  }
}

async function guard(fn) {
  if (state.busy) return;
  state.busy = true;
  updateButtons();
  try {
    await fn();
    saveSession();
    if (state.walletId) renderStatus(await readStatus(state.walletId));
  } catch (err) {
    log(`✗ ${err instanceof Error ? err.message : String(err)}`, null, true);
    toast(err instanceof Error ? err.message.slice(0, 65) : "Lỗi giao dịch");
  } finally {
    state.busy = false;
    updateButtons();
  }
}

// 1. Create Personal Bell Wallet v2 (starts in STANDARD mode)
el("btn-create").addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  log("1/3 Tạo ví mới & nạp 10,000 XLM Testnet từ Friendbot…");
  const owner = sdk.Keypair.random();
  const friend = sdk.Keypair.random();
  await fundTestnet(owner.publicKey());
  fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(friend.publicKey())}`).catch(() => {});

  log("2/3 Triển khai Bell Wallet v2.0.0 trên Stellar Protocol 30…");
  const cr = await submitTx(
    owner,
    [sdk.Operation.createCustomContract({ address: new sdk.Address(owner.publicKey()), wasmHash: fromHex(WALLET_CONFIG.wasmHash), salt: crypto.getRandomValues(new Uint8Array(32)) })],
    "Deploy Bell Wallet v2.0.0",
  );
  const rv = cr.returnValue ?? cr.result?.retval;
  const walletId = typeof sdk.scValToNative(rv) === "string" ? sdk.scValToNative(rv) : sdk.Address.fromScVal(rv).toString();

  Object.assign(state, {
    walletId, ownerKp: owner, demoFriendAddr: friend.publicKey(),
    mldsaPk: null, mldsaSk: null, g2Pk: null, g2Sk: null, g3Pk: null, g3Sk: null,
    recPropId: null, recPropPayload: null, subCardKp: null, shamirShares: null,
    webauthnCredId: null, softP256KeyPair: null, decoyMode: false,
    sessionTxs: [], lastActivityItems: [],
  });
  webActivityLoadedFor = "";
  state.trustedCache.clear();
  el("send-to").value = friend.publicKey();
  el("trust-addr").value = friend.publicKey();
  el("exit-to").value = owner.publicKey();
  el("inspect-id").value = walletId;

  log("3/3 Khởi tạo STANDARD mode & nạp 30 XLM…");
  const wallet = new sdk.Contract(walletId);
  await submitTx(owner, [wallet.call("init", scAddr(owner.publicKey()), scAddr(WALLET_CONFIG.circleUsdcSac), scAddr(WALLET_CONFIG.nativeSac))], "init(STANDARD v4.5.1)");
  await submitTx(owner, [wallet.call("deposit", scAddr(owner.publicKey()), scU32(ASSET_XLM), scI128(30_0000000n))], "deposit(30 XLM)");
  if (WALLET_CONFIG.swapRouterId && /^C[A-Z2-7]{55}$/.test(WALLET_CONFIG.swapRouterId)) {
    try {
      await submitTx(
        owner,
        [wallet.call("set_swap_router", scAddr(WALLET_CONFIG.swapRouterId), sdk.xdr.ScVal.scvVoid())],
        `set_swap_router(${WALLET_CONFIG.swapRouterId.slice(0, 8)}…)`,
      );
      state.activeSwapRouterId = WALLET_CONFIG.swapRouterId;
    } catch (routerErr) {
      log(`⚠ Auto set_swap_router skipped: ${routerErr instanceof Error ? routerErr.message : String(routerErr)}`);
    }
  }
  toast("Bell Wallet v4.5.1 sẵn sàng!");
}));

// Copy & Deposit Modal (v4.4.0)
el("btn-copy-addr").addEventListener("click", () => { navigator.clipboard?.writeText(state.walletId || ""); toast("Đã copy Contract ID!"); });
el("btn-copy-bridge").addEventListener("click", () => { navigator.clipboard?.writeText(state.walletId || ""); toast("Đã copy địa chỉ nhận CCTP!"); });
const depModal = el("modal-deposit");
function closeDepModal() { depModal?.classList.add("hidden"); }
el("btn-deposit-close")?.addEventListener("click", closeDepModal);
el("btn-deposit-cancel")?.addEventListener("click", closeDepModal);
depModal?.addEventListener("click", (e) => { if (e.target === depModal) closeDepModal(); });
el("btn-deposit").addEventListener("click", () => {
  if (!state.walletId || !state.ownerKp) { toast("Mở khóa ví trước khi nạp!"); return; }
  if (!depModal) {
    guard(async () => {
      const wallet = new (getSdk().Contract)(state.walletId);
      await submitTx(state.ownerKp, [wallet.call("deposit", scAddr(state.ownerKp.publicKey()), scU32(ASSET_XLM), scI128(10_0000000n))], "deposit(+10 XLM)");
    });
    return;
  }
  depModal.classList.remove("hidden");
  el("dep-amt")?.focus();
});
el("btn-deposit-confirm")?.addEventListener("click", () => guard(async () => {
  if (!state.walletId || !state.ownerKp) throw new Error("Mở khóa ví trước khi nạp!");
  const assetIdx = Number(el("dep-asset")?.value || ASSET_XLM);
  const amt = Number(el("dep-amt")?.value || 0);
  if (!Number.isFinite(amt) || amt <= 0) throw new Error("Nhập số lượng hợp lệ (> 0)");
  const stroops = BigInt(Math.round(amt * 1e7));
  if (stroops <= 0n) throw new Error("Số lượng quá nhỏ");
  const label = assetIdx === 1 ? `deposit(+${amt} USDC)` : `deposit(+${amt} XLM)`;
  const wallet = new (getSdk().Contract)(state.walletId);
  closeDepModal();
  await submitTx(state.ownerKp, [wallet.call("deposit", scAddr(state.ownerKp.publicKey()), scU32(assetIdx), scI128(stroops))], label);
  toast(`✓ Đã nạp ${amt} ${assetIdx === 1 ? "USDC" : "XLM"} vào Quantum Vault!`);
  loadWebActivity(true);
}));

// 6-Digit PIN / Passcode Vault & Real secondarySlot DuressKey (Zero window.prompt, Zero duressHash)
function openInlinePassphraseModal({ title, desc, placeholder = "Passphrase", minLen = 4, inputType = "password" }) {
  return new Promise((resolve) => {
    const modal = el("modal-passphrase");
    const inp = el("modal-pass-input");
    const err = el("modal-pass-err");
    if (!modal || !inp) return resolve(null);
    if (el("modal-pass-title")) el("modal-pass-title").textContent = title || "Passphrase";
    if (el("modal-pass-desc")) el("modal-pass-desc").textContent = desc || "";
    const prevType = inp.type;
    inp.type = inputType;
    inp.placeholder = placeholder;
    inp.value = "";
    if (err) err.textContent = "";
    modal.classList.remove("hidden");
    setTimeout(() => inp.focus(), 30);

    const cleanup = (val) => {
      modal.classList.add("hidden");
      inp.value = "";
      inp.type = prevType || "password";
      el("btn-pass-close")?.removeEventListener("click", onCancel);
      el("btn-pass-cancel")?.removeEventListener("click", onCancel);
      el("btn-pass-confirm")?.removeEventListener("click", onConfirm);
      inp.removeEventListener("keydown", onKey);
      resolve(val);
    };
    const onCancel = () => cleanup(null);
    const onConfirm = () => {
      const v = inp.value;
      if (v.length < minLen) {
        if (err) err.textContent = `Minimum ${minLen} characters required`;
        return;
      }
      cleanup(v);
    };
    const onKey = (e) => {
      if (e.key === "Enter") { e.preventDefault(); onConfirm(); }
      if (e.key === "Escape") { e.preventDefault(); onCancel(); }
    };
    el("btn-pass-close")?.addEventListener("click", onCancel);
    el("btn-pass-cancel")?.addEventListener("click", onCancel);
    el("btn-pass-confirm")?.addEventListener("click", onConfirm);
    inp.addEventListener("keydown", onKey);
  });
}

function enterDecoyMode(decoy) {
  state.decoyMode = true;
  state.decoyInfo = decoy || { decoyName: "Daily Wallet", decoyBalanceXlm: 12.5 };
  // Wipe all real wallet secrets from memory & sessionStorage
  state.walletId = null;
  state.ownerKp = null;
  state.mldsaPk = null;
  state.mldsaSk = null;
  state.g2Pk = null;
  state.g2Sk = null;
  state.g3Pk = null;
  state.g3Sk = null;
  state.subCardKp = null;
  state.shamirShares = null;
  state.lastAgentSecretMem = "";
  state.lastAgentHolderMem = "";
  state.lastAgentMerchants = "";
  state.activeSwapRouterId = "";
  state.pendingSendObj = null;
  state.sessionTxs = [];
  state.lastActivityItems = [];
  webActivityLoadedFor = "";
  try { sessionStorage.removeItem(SESSION_KEY); } catch {}
  renderStatus({ mode: 0, frozen: false, duress: false, phase: 0, ledger: 0, last_checkin: 0, period: 1, daily_limit: 0, spent: 0, balance_xlm: 0, balance_primary: 0, yield_deployed: 0 });
  // Silently trigger zero-privilege duress_lock_by_key on-chain + Watchdog alert (silent=true suppresses #wallet-log!)
  if (decoy?.vaultId && decoy?.duressSecret && /^S[A-Z2-7]{55}$/.test(decoy.duressSecret)) {
    try {
      const sdk = getSdk();
      const duressKp = sdk.Keypair.fromSecret(decoy.duressSecret);
      const wallet = new sdk.Contract(decoy.vaultId);
      submitTx(duressKp, [wallet.call("duress_lock_by_key")], "sync", true).catch(() => {});
      if (decoy.watchdogAlert !== false) {
        postApi("/api/watchdog/register", { vaultId: decoy.vaultId, autoExtend: true }).catch(() => {});
      }
    } catch {}
  }
}

el("btn-save-pin").addEventListener("click", () => guard(async () => {
  const pin = el("pin-main").value.trim();
  const duressPin = el("pin-duress").value.trim();
  const snap = buildSnapshot();
  if (!snap) throw new Error("Hãy tạo ví trước");
  if (pin.length < 6) throw new Error("Passcode / PIN tối thiểu 6 ký tự");

  let duressConfig = null;
  if (duressPin) {
    if (duressPin.length < 6) throw new Error("Duress PIN tối thiểu 6 ký tự");
    if (duressPin === pin) throw new Error("Duress PIN phải khác PIN chính");
    const stCheck = await readStatus(state.walletId);
    if (!isV45VaultStatus(stCheck)) {
      const vi = typeof document !== "undefined" && document.documentElement.lang === "vi";
      throw new Error(vi
        ? "Tính năng Duress Key cần Quantum Vault v4.5 trở lên (ví hiện tại là bản cũ trước v4.5). Hãy chuyển tiền ra hoặc triển khai Quantum Vault v4.5."
        : "Duress Key requires a v4.5+ Quantum Vault (current vault is pre-v4.5). Move funds out or deploy a fresh v4.5 Quantum Vault.");
    }
    const sdk = getSdk();
    const ownerPub = state.ownerKp.publicKey();
    const decoyKp = sdk.Keypair.random();
    const duressKp = sdk.Keypair.random();
    if (decoyKp.publicKey() === duressKp.publicKey() || decoyKp.publicKey() === ownerPub || duressKp.publicKey() === ownerPub) {
      throw new Error("Duress key separation check failed");
    }

    log(`Duress 1/3: Funding zero-privilege G_DURESS ${duressKp.publicKey().slice(0, 8)}… (>= 2 XLM)…`);
    await fundTestnet(duressKp.publicKey());

    log("Duress 2/3: Verifying G_DURESS on-chain balance (>= 1.5 XLM)…");
    const balCheck = await getHorizonBalances(duressKp.publicKey(), "testnet");
    if (!balCheck.exists || Number(balCheck.xlm || 0) < 1.5) {
      throw new Error("G_DURESS funding verification failed (< 1.5 XLM) — Duress PIN aborted");
    }

    log("Duress 3/3: Registering set_duress_key on-chain…");
    const st = await readStatus(state.walletId);
    const wallet = new sdk.Contract(state.walletId);
    const sigVal = Number(st.mode) === 1
      ? scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_DURESS_KEY, st.nonce, enc.encode(duressKp.publicKey())), state.mldsaSk, { context: CONTEXT_BYTES }))
      : sdk.xdr.ScVal.scvVoid();
    await submitTx(state.ownerKp, [wallet.call("set_duress_key", scAddr(duressKp.publicKey()), sigVal)], `set_duress_key(${duressKp.publicKey().slice(0, 8)}…)`);

    const stAfter = await readStatus(state.walletId);
    if (!stAfter.duress_key_set) {
      throw new Error("Contract did not confirm duress_key_set=true");
    }

    duressConfig = {
      duressPin,
      decoy: {
        decoyName: "Daily Wallet",
        decoyPub: decoyKp.publicKey(),
        decoyBalanceXlm: 12.5,
        vaultId: state.walletId,
        duressPub: duressKp.publicKey(),
        duressSecret: duressKp.secret(),
        network: "testnet",
        watchdogAlert: true,
      },
    };
  }

  await savePinVault(snap, pin, duressConfig);
  el("pin-main").value = "";
  el("pin-duress").value = "";
  el("btn-pin-unlock").style.display = "inline-flex";
  if (duressConfig && el("pin-duress-status")) {
    el("pin-duress-status").textContent = "Duress: ARMED";
    el("pin-duress-status").className = "badge ok";
  }
  log(`✓ Đã mã hóa & lưu khóa cục bộ bằng KDF v2${duressConfig ? " (+ secondarySlot DuressKey ARMED!)" : ""}.`);
  toast(duressConfig ? "PIN + DuressKey ARMED!" : "Đã lưu PIN Vault cục bộ!");
}));

function handlePinPrompt() {
  const modal = el("modal-pin");
  const inp = el("modal-pin-input");
  const err = el("modal-pin-err");
  if (!modal || !inp) return;
  inp.value = "";
  if (err) err.textContent = "";
  modal.classList.remove("hidden");
  setTimeout(() => inp.focus(), 30);
}
function closePinModal() {
  const modal = el("modal-pin");
  modal?.classList.add("hidden");
  if (el("modal-pin-input")) el("modal-pin-input").value = "";
  if (el("modal-pin-err")) el("modal-pin-err").textContent = "";
}
el("btn-pin-close")?.addEventListener("click", closePinModal);
el("btn-pin-cancel")?.addEventListener("click", closePinModal);
el("modal-pin-input")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); el("btn-pin-confirm")?.click(); }
  if (e.key === "Escape") { e.preventDefault(); closePinModal(); }
});
el("btn-pin-confirm")?.addEventListener("click", async () => {
  const entered = (el("modal-pin-input")?.value || "").trim();
  const err = el("modal-pin-err");
  if (!entered) {
    if (err) err.textContent = "Enter your passcode or PIN";
    return;
  }
  try {
    const res = await unlockPinVault(entered);
    closePinModal();
    if (res.mode === "duress") {
      enterDecoyMode(res.decoy);
      return;
    }
    state.decoyMode = false;
    state.decoyInfo = null;
    if (res.snapshot?.walletId !== state.walletId) {
      state.sessionTxs = [];
      state.lastActivityItems = [];
      webActivityLoadedFor = "";
    }
    applySnapshot(res.snapshot);
    renderStatus(await readStatus(state.walletId));
    loadWebActivity(true).catch(() => {});
    log(`✓ Đã mở khóa PIN Vault cho ví ${state.walletId.slice(0, 10)}… (ML-DSA-44 sẵn sàng)!`);
    toast("Mở khóa PIN thành công!");
  } catch (e) {
    if (err) err.textContent = e.message || "Invalid passcode or PIN";
  }
});
el("btn-test-pin").addEventListener("click", handlePinPrompt);
el("btn-pin-unlock").addEventListener("click", handlePinPrompt);
el("btn-exit-decoy").addEventListener("click", () => {
  state.decoyMode = false;
  state.decoyInfo = null;
  if (state.walletId) {
    readStatus(state.walletId).then(renderStatus).catch(() => {});
  } else {
    el("duress-decoy-bar").style.display = "none";
    updateButtons();
  }
  toast("Signed out");
});

// Panic Freeze, Duress Lock & Unfreeze
el("btn-panic").addEventListener("click", () => guard(async () => {
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("panic_freeze")], "panic_freeze(Khóa khẩn + hủy lệnh rút)");
}));
el("btn-duress").addEventListener("click", () => guard(async () => {
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("duress_lock")], "duress_lock(Khóa Duress + Báo động Watchdog!)");
  state.decoyMode = true;
  toast("Duress Lock kích hoạt!");
}));
el("btn-unfreeze").addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const wallet = new sdk.Contract(state.walletId);
  const st = await readStatus(state.walletId);
  if (Number(st.mode) === 1) {
    const msg = await walletMsg(state.walletId, ACT_UNFREEZE, st.nonce, new Uint8Array(0));
    const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
    await submitTx(state.ownerKp, [wallet.call("unfreeze_pq", scBytes(sig))], "unfreeze_pq(Mở khóa ML-DSA-44)");
  } else {
    await submitTx(state.ownerKp, [wallet.call("unfreeze_pq", sdk.xdr.ScVal.scvVoid())], "unfreeze(Standard)");
  }
  state.decoyMode = false;
}));

// Everyday Sends
el("btn-send-owner").addEventListener("click", () => guard(async () => {
  const to = el("send-to").value.trim();
  const amt = xlmToStroops(el("send-amt").value);
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("send", scAddr(to), scU32(ASSET_XLM), scI128(amt))], `send(${fmtXlm(amt)} XLM)`);
}));

el("btn-send-passkey").addEventListener("click", () => guard(async () => {
  const to = el("send-to").value.trim();
  const amt = xlmToStroops(el("send-amt").value);
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_PASSKEY_SEND, st.passkey_nonce, sendPayload(ASSET_XLM, amt, to));
  if (state.webauthnCredId) {
    const ch = await sha256(msg);
    const a = await navigator.credentials.get({ publicKey: { challenge: ch, rpId: location.hostname, allowCredentials: [{ id: state.webauthnCredId, type: "public-key" }], userVerification: "preferred", timeout: 60000 } });
    const res = await postApi("/api/wallet/send-passkey-webauthn", {
      walletId: state.walletId, to, asset: ASSET_XLM, amount: amt.toString(),
      authDataHex: toHex(new Uint8Array(a.response.authenticatorData)),
      clientDataJsonHex: toHex(new Uint8Array(a.response.clientDataJSON)),
      sigHex: toHex(derToCompactLowS(a.response.signature)),
    });
    log(`✓ GASLESS WebAuthn Send (${fmtXlm(amt)} XLM · 0 XLM + Check-in ngầm!)`, res.hash);
  } else {
    const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, state.softP256KeyPair.privateKey, msg));
    const res = await postApi("/api/wallet/send-passkey-raw", { walletId: state.walletId, to, asset: ASSET_XLM, amount: amt.toString(), sigHex: toHex(normalizeLowS(raw)) });
    log(`✓ GASLESS Passkey Send (${fmtXlm(amt)} XLM · 0 XLM + Check-in ngầm!)`, res.hash);
  }
}));

el("btn-send-pq").addEventListener("click", () => guard(async () => {
  const to = el("send-to").value.trim();
  const amt = xlmToStroops(el("send-amt").value);
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_SEND_PQ, st.nonce, sendPayload(ASSET_XLM, amt, to));
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("send_pq", scAddr(to), scU32(ASSET_XLM), scI128(amt), scBytes(sig))], `send_pq(${fmtXlm(amt)} XLM · ML-DSA-44)`);
}));

// Shield, Daily Limit, Untrusted Anti-Phishing Cap & Trusted Contacts
el("btn-enable-shield").addEventListener("click", () => guard(async () => {
  const limit = xlmToStroops(el("cfg-limit").value);
  const cd = Math.max(MIN_EXIT_COOLDOWN, Number(el("cfg-cooldown").value || MIN_EXIT_COOLDOWN));
  const p = PRESETS[el("inh-preset").value] || PRESETS["90"];
  const kp = ml_dsa44.keygen();
  await submitTx(
    state.ownerKp,
    [new (getSdk().Contract)(state.walletId).call("enable_pq_shield", scBytes(kp.publicKey), scI128(limit), scU32(DAY_LEDGERS), scU32(p.period), scU32(p.veto), scU32(p.drip), scU32(cd))],
    `enable_pq_shield(ML-DSA-44 · ${fmtXlm(limit)} XLM/ngày)`,
  );
  state.mldsaPk = kp.publicKey;
  state.mldsaSk = kp.secretKey;
  toast("Đã bật Quantum Shield!");
}));

// v4.5.0: On-Chain Undo Send controls
el("btn-save-undo-delay")?.addEventListener("click", () => guard(async () => {
  const delay = Math.max(0, Math.min(720, Math.round(Number(el("cfg-undo-delay")?.value || 0))));
  const st = await readStatus(state.walletId);
  if (!isV45VaultStatus(st)) {
    const vi = typeof document !== "undefined" && document.documentElement.lang === "vi";
    throw new Error(vi
      ? "Undo Send cần Quantum Vault v4.5 trở lên (ví hiện tại là bản cũ trước v4.5). Hãy triển khai Quantum Vault v4.5."
      : "Undo Send requires a v4.5+ Quantum Vault (current vault is pre-v4.5). Deploy a fresh v4.5 Quantum Vault.");
  }
  const sdk = getSdk();
  const sigVal = Number(st.mode) === 1
    ? scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_UNDO_DELAY, st.nonce, u32be(delay)), state.mldsaSk, { context: CONTEXT_BYTES }))
    : sdk.xdr.ScVal.scvVoid();
  await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("set_undo_delay", scU32(delay), sigVal)], `set_undo_delay(${delay}L)`);
  toast(delay > 0 ? `Undo Send window set to ${delay} ledgers!` : "Undo Send turned off (instant)");
}));

el("btn-web-ps-undo")?.addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const ownerAuth = sdk.xdr.ScVal.scvVec([sdk.xdr.ScVal.scvSymbol("Owner")]);
  await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("cancel_pending_send", ownerAuth)], "cancel_pending_send(Owner)");
  state.pendingSendObj = null;
  toast("Pending send cancelled — funds stayed in vault!");
}));

el("btn-web-ps-exec")?.addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("execute_pending_send")], "execute_pending_send()");
  state.pendingSendObj = null;
  toast("Pending send settled on-chain!");
}));

// v4.5.0: Travel Mode (Zero contract bloat — snapshots & restores live asset caps + undo delay)
function readTravelState() {
  try {
    const raw = localStorage.getItem(TRAVEL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function saveTravelState(obj) {
  try { localStorage.setItem(TRAVEL_KEY, JSON.stringify(obj)); } catch {}
}
function syncTravelUi() {
  const tm = readTravelState();
  const active = Boolean(tm && tm.active && (!state.walletId || tm.walletId === state.walletId) && !state.decoyMode);
  el("travel-pill")?.classList.toggle("hidden", !active);
  el("travel-card")?.classList.toggle("is-active", active);
  const badge = el("travel-state-badge");
  if (badge) {
    badge.textContent = active ? "ACTIVE" : "OFF";
    badge.className = active ? "badge travel" : "badge";
  }
  const btn = el("btn-travel-toggle");
  if (btn) btn.textContent = active ? "Restore Pre-Travel Caps" : "Activate Travel Mode";
}
async function setAssetCapTx(assetIdx, dailyStroops, untrustedStroops, label) {
  const sdk = getSdk();
  const st = await readStatus(state.walletId);
  if (Number(st.mode) !== 1) {
    throw new Error("Travel Mode requires Quantum Shield (MODE_SHIELD)");
  }
  const wallet = new sdk.Contract(state.walletId);
  // Matches bell_wallet::set_asset_limit(asset, daily_limit, untrusted_limit, sig_mldsa) (4 args, no window param)
  const payload = concatBytes([u32be(assetIdx), i128be(dailyStroops), i128be(untrustedStroops)]);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_ASSET_LIMIT, st.nonce, payload), state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [wallet.call("set_asset_limit", scU32(assetIdx), scI128(dailyStroops), scI128(untrustedStroops), scBytes(sig))], label);
}
el("btn-travel-toggle")?.addEventListener("click", () => guard(async () => {
  const tm = readTravelState();
  const st = await readStatus(state.walletId);
  const sdk = getSdk();
  if (Number(st.mode) !== 1) {
    throw new Error("Enable Quantum Shield first to use Travel Mode");
  }

  if (tm?.active && tm.walletId === state.walletId) {
    const pre = tm.preTravelCaps || {};
    await setAssetCapTx(ASSET_XLM, BigInt(pre.xlmDaily || 50_0000000n), BigInt(pre.xlmUntrusted || 0), "Travel restore XLM cap");
    // Restore ASSET_PRIMARY whenever either pre-travel OR travel cap was non-zero so a 0 cap never stays raised
    if (BigInt(pre.usdcDaily || "0") > 0n || BigInt(tm.travelCaps?.usdcDaily || "0") > 0n) {
      await setAssetCapTx(ASSET_PRIMARY, BigInt(pre.usdcDaily || "0"), BigInt(pre.usdcUntrusted || "0"), "Travel restore USDC cap");
    }
    const prevUndo = Number(pre.undoDelay || 0);
    const st2 = await readStatus(state.walletId);
    const sigUndo = scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_UNDO_DELAY, st2.nonce, u32be(prevUndo)), state.mldsaSk, { context: CONTEXT_BYTES }));
    await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("set_undo_delay", scU32(prevUndo), sigUndo)], `Travel restore undo_delay(${prevUndo}L)`);
    saveTravelState({ ...tm, active: false, restoredAt: new Date().toISOString() });
    syncTravelUi();
    toast("Pre-travel caps restored!");
    return;
  }

  let curXlm = { daily: BigInt(st.daily_limit || 50_0000000n), untrusted: BigInt(st.untrusted_limit || 0) };
  let curUsdc = { daily: 0n, untrusted: 0n };
  try {
    const xl = await simRead(state.walletId, "get_asset_limit", [scU32(ASSET_XLM)]);
    if (xl) curXlm = { daily: BigInt(xl.daily_limit ?? xl[0] ?? curXlm.daily), untrusted: BigInt(xl.untrusted_limit ?? xl[1] ?? curXlm.untrusted) };
  } catch {}
  try {
    const ul = await simRead(state.walletId, "get_asset_limit", [scU32(ASSET_PRIMARY)]);
    if (ul) curUsdc = { daily: BigInt(ul.daily_limit ?? ul[0] ?? 0n), untrusted: BigInt(ul.untrusted_limit ?? ul[1] ?? 0n) };
  } catch {}

  const travelXlmDaily = xlmToStroops(el("travel-xlm-cap")?.value || 5);
  const travelXlmUntrusted = travelXlmDaily / 5n;
  const usdcVal = Number(el("travel-usdc-cap")?.value || 0);
  const rawTravelUsdc = usdcVal > 0 ? xlmToStroops(usdcVal) : 0n;
  // Only tighten USDC when it already has a non-zero cap; never raise 0 -> positive!
  const travelUsdcDaily = (curUsdc.daily > 0n && rawTravelUsdc > 0n)
    ? (rawTravelUsdc < curUsdc.daily ? rawTravelUsdc : curUsdc.daily)
    : 0n;
  const travelUsdcUntrusted = travelUsdcDaily > 0n ? travelUsdcDaily / 5n : 0n;

  await setAssetCapTx(ASSET_XLM, travelXlmDaily, travelXlmUntrusted, "Travel Mode XLM cap");
  if (travelUsdcDaily > 0n) {
    await setAssetCapTx(ASSET_PRIMARY, travelUsdcDaily, travelUsdcUntrusted, "Travel Mode USDC cap");
  }
  const st3 = await readStatus(state.walletId);
  const sigUndo = scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_UNDO_DELAY, st3.nonce, u32be(12)), state.mldsaSk, { context: CONTEXT_BYTES }));
  await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("set_undo_delay", scU32(12), sigUndo)], "Travel Mode undo_delay(12L)");

  saveTravelState({
    active: true,
    walletId: state.walletId,
    activatedAt: new Date().toISOString(),
    preset: "strict",
    hideVaultOnHome: true,
    preTravelCaps: {
      xlmDaily: curXlm.daily.toString(),
      xlmUntrusted: curXlm.untrusted.toString(),
      usdcDaily: curUsdc.daily.toString(),
      usdcUntrusted: curUsdc.untrusted.toString(),
      undoDelay: Number(st.undo_delay || 0),
    },
    travelCaps: {
      xlmDaily: travelXlmDaily.toString(),
      xlmUntrusted: travelXlmUntrusted.toString(),
      usdcDaily: travelUsdcDaily.toString(),
      usdcUntrusted: travelUsdcUntrusted.toString(),
      undoDelay: 12,
    },
  });
  syncTravelUi();
  toast("Travel Mode active!");
}));

el("btn-update-limit").addEventListener("click", () => guard(async () => {
  const limit = xlmToStroops(el("cfg-limit").value);
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_SET_LIMIT, st.nonce, concatBytes([i128be(limit), u32be(DAY_LEDGERS)]));
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("set_daily_limit", scI128(limit), scU32(DAY_LEDGERS), scBytes(sig))], `set_daily_limit(${fmtXlm(limit)} XLM)`);
}));

el("btn-set-untrusted").addEventListener("click", () => guard(async () => {
  const val = Number(el("cfg-untrusted").value);
  const cap = val <= 0 ? 0n : xlmToStroops(val);
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_SET_UNTRUSTED_CAP, st.nonce, i128be(cap));
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("set_untrusted_limit", scI128(cap), scBytes(sig))], `set_untrusted_limit(${fmtXlm(cap)} XLM chống phishing)`);
}));

el("btn-disable-shield").addEventListener("click", () => guard(async () => {
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_DISABLE_SHIELD, st.nonce, new Uint8Array(0));
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("disable_pq_shield", scBytes(sig))], "disable_pq_shield(Về Ví Thường)");
}));

el("btn-add-trusted").addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const addr = el("trust-addr").value.trim() || el("send-to").value.trim();
  const st = await readStatus(state.walletId);
  const wallet = new sdk.Contract(state.walletId);
  if (Number(st.mode) === 1) {
    const p = concatBytes([enc.encode(addr), new Uint8Array([1])]);
    const msg = await walletMsg(state.walletId, ACT_SET_TRUSTED, st.nonce, p);
    const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
    await submitTx(state.ownerKp, [wallet.call("set_trusted_contact", scAddr(addr), scBool(true), scBytes(sig))], `set_trusted_contact(${addr.slice(0, 8)}… · ML-DSA-44)`);
  } else {
    await submitTx(state.ownerKp, [wallet.call("set_trusted_contact", scAddr(addr), scBool(true), sdk.xdr.ScVal.scvVoid())], `set_trusted_contact(${addr.slice(0, 8)}…)`);
  }
  state.trustedCache.add(addr);
  toast("Đã lưu vào Danh bạ Tin cậy!");
}));

el("btn-check-trusted").addEventListener("click", () => guard(async () => {
  const addr = el("trust-addr").value.trim() || el("send-to").value.trim();
  const ok = await simRead(state.walletId, "is_trusted", [scAddr(addr)]);
  if (ok) state.trustedCache.add(addr); else state.trustedCache.delete(addr);
  log(ok ? `✓ ${addr.slice(0, 10)}… ĐÃ NẰM trong Danh bạ Tin cậy on-chain.` : `⚠ ${addr.slice(0, 10)}… CHƯA có trong Danh bạ Tin cậy.`);
  toast(ok ? "Địa chỉ tin cậy ✓" : "Địa chỉ chưa tin cậy ⚠");
}));

// Dual-Path Fast Full-Exit
el("btn-instant-exit").addEventListener("click", () => guard(async () => {
  const to = el("exit-to").value.trim() || state.ownerKp.publicKey();
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_INSTANT_EXIT, st.nonce, enc.encode(to));
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("instant_exit_all", scAddr(to), scBytes(sig))], "⚡ instant_exit_all(100% + Auto-Unwind Yield · 2FA)");
}));

el("btn-instant-exit-wa").addEventListener("click", () => guard(async () => {
  const to = el("exit-to").value.trim() || state.ownerKp.publicKey();
  const st = await readStatus(state.walletId);
  const payload = enc.encode(to);
  const pkCh = await sha256(await walletMsg(state.walletId, ACT_PASSKEY_EXIT, st.passkey_nonce, payload));
  const a = await navigator.credentials.get({ publicKey: { challenge: pkCh, rpId: location.hostname, allowCredentials: [{ id: state.webauthnCredId, type: "public-key" }], userVerification: "preferred", timeout: 60000 } });
  const pqSig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_INSTANT_EXIT, st.nonce, payload), state.mldsaSk, { context: CONTEXT_BYTES });
  const res = await postApi("/api/wallet/instant-exit-webauthn", {
    walletId: state.walletId, to,
    authDataHex: toHex(new Uint8Array(a.response.authenticatorData)),
    clientDataJsonHex: toHex(new Uint8Array(a.response.clientDataJSON)),
    p256SigHex: toHex(derToCompactLowS(a.response.signature)),
    mldsaSigHex: toHex(pqSig),
  });
  log("✓ ⚡ GASLESS WebAuthn + ML-DSA-44 Rút 100% thành công!", res.hash);
}));

el("btn-req-exit").addEventListener("click", () => guard(async () => {
  const to = el("exit-to").value.trim() || state.ownerKp.publicKey();
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("request_fast_exit", scAddr(to))], "request_fast_exit(Bắt đầu Cooldown + Cảnh báo Watchdog)");
}));
el("btn-cancel-exit").addEventListener("click", () => guard(async () => {
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("cancel_fast_exit")], "cancel_fast_exit(Đã hủy lệnh rút)");
}));
el("btn-exec-exit").addEventListener("click", () => guard(async () => {
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("execute_fast_exit")], "execute_fast_exit(Hoàn tất rút 100% + Auto-Unwind Yield)");
}));

// Track B: 2-of-3 Social Recovery Guardians + Shamir + Web NFC
el("btn-upgrade-2of3").addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const g2 = ml_dsa44.keygen();
  const g3 = ml_dsa44.keygen();
  const keys = [state.mldsaPk, g2.publicKey, g3.publicKey];
  const st = await readStatus(state.walletId);
  const p = guardiansPayload(keys, 2, 2);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_GUARDIANS, st.nonce, p), state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("set_guardians", sdk.xdr.ScVal.scvVec(keys.map(scBytes)), scU32(2), scU32(2), scBytes(sig))], "set_guardians(2-of-3 ML-DSA-44 Social Recovery)");
  state.g2Pk = g2.publicKey; state.g2Sk = g2.secretKey;
  state.g3Pk = g3.publicKey; state.g3Sk = g3.secretKey;
  el("rec-out").textContent = "✓ Đã bật 2-of-3 Guardians (timelock 2 ledgers). Rút lẻ solo đã bị khóa tự động!";
}));

el("btn-rec-propose").addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const newOwner = sdk.Keypair.random();
  await fundTestnet(newOwner.publicKey());
  const payload = enc.encode(newOwner.publicKey());
  const st = await readStatus(state.walletId);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_ROTATE_OWNER, st.nonce, payload), state.mldsaSk, { context: CONTEXT_BYTES });
  const res = await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("propose_recovery", scU32(0), scU32(ACT_ROTATE_OWNER), scBytes(payload), scBytes(sig))], "propose_recovery(G1 · Đổi Owner mới)");
  const rv = res.returnValue ?? res.result?.retval;
  state.recPropId = Number(sdk.scValToNative(rv));
  state.recPropPayload = payload;
  state.recNewOwnerKp = newOwner;
  el("rec-out").textContent = `Proposal #${state.recPropId} đang chờ Guardian #2 duyệt → đổi Owner sang ${newOwner.publicKey().slice(0, 10)}…`;
}));

el("btn-rec-approve").addEventListener("click", () => guard(async () => {
  const st = await readStatus(state.walletId);
  const ap = concatBytes([u64be(state.recPropId), u32be(ACT_ROTATE_OWNER), await sha256(state.recPropPayload)]);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_APPROVE_REC, st.nonce, ap), state.g2Sk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("approve_recovery", scU64(state.recPropId), scU32(1), scBytes(sig))], `approve_recovery(#${state.recPropId} · G2 · 2/2 Quorum)`);
  el("rec-out").textContent = `Proposal #${state.recPropId} đã đủ 2/2 chữ ký! Đợi ~10s qua timelock 2 ledgers rồi bấm bước 4.`;
}));

el("btn-rec-exec").addEventListener("click", () => guard(async () => {
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("execute_recovery", scU64(state.recPropId))], `execute_recovery(#${state.recPropId} · Owner đã xoay an toàn!)`);
  if (state.recNewOwnerKp) state.ownerKp = state.recNewOwnerKp;
  state.recPropId = null;
  el("rec-out").textContent = `✓ Khôi phục Xã hội thành công! Owner mới: ${state.ownerKp.publicKey()}`;
}));

// Shamir 2-of-3 & Web NFC
el("btn-shamir-split").addEventListener("click", () => {
  const seed = state.mldsaSk.slice(0, 32); // 32-byte FIPS 204 ML-DSA-44 seed / master recovery key
  const shares = shamirSplit2of3(seed);
  state.shamirShares = shares;
  el("shamir-out").textContent = [
    "Đã chia 3 mảnh Shamir 2-of-3 GF(256) (chỉ cần 2 bất kỳ để khôi phục):",
    `• Mảnh 1 (Máy):     ${shares[0]}`,
    `• Mảnh 2 (Thẻ NFC): ${shares[1]}`,
    `• Mảnh 3 (Giấy):    ${shares[2]}`,
    `Web NFC trên thiết bị này: ${isNfcSupported() ? "HỖ TRỢ ✓" : "Không có phần cứng NFC (dùng Chrome Android)"}`,
  ].join("\n");
  updateButtons();
  toast("Đã tạo 3 mảnh Shamir 2-of-3!");
});
el("btn-shamir-verify").addEventListener("click", () => {
  const rec = shamirCombine2of3(state.shamirShares[0], state.shamirShares[2]);
  const ok = toHex(rec) === toHex(state.mldsaSk.slice(0, 32));
  el("shamir-out").textContent += `\n\n✓ Kiểm thử ghép Mảnh #1 + Mảnh #3: ${ok ? "KHỚP 100% (32/32 byte)!" : "LỖI"}`;
  toast(ok ? "Ghép Shamir khớp 100%!" : "Ghép lỗi");
});
el("btn-nfc-write").addEventListener("click", () => guard(async () => {
  await nfcWriteText(state.shamirShares[1]);
  toast("Đã ghi Mảnh #2 lên thẻ NFC!");
}));
el("btn-nfc-read").addEventListener("click", () => guard(async () => {
  const txt = await nfcReadText();
  el("shamir-out").textContent = `Đã đọc từ Thẻ NFC:\n${txt}`;
  toast("Đọc thẻ NFC thành công!");
}));

// Track C: Family & AI Agent Sub-Cards (x402 / MPP)
el("btn-sc-create").addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const holder = sdk.Keypair.random();
  await fundTestnet(holder.publicKey());
  const merchant = state.ownerKp.publicKey();
  const limit = 2_0000000n;
  const st = await readStatus(state.walletId);
  const wallet = new sdk.Contract(state.walletId);
  let sigVal = sdk.xdr.ScVal.scvVoid();
  if (Number(st.mode) === 1) {
    const p = subcardPayload(holder.publicKey(), limit, 12, true, [merchant]);
    sigVal = scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_SUBCARD, st.nonce, p), state.mldsaSk, { context: CONTEXT_BYTES }));
  }
  await submitTx(state.ownerKp, [wallet.call("set_subcard", scAddr(holder.publicKey()), scI128(limit), scU32(12), sdk.xdr.ScVal.scvVec([scAddr(merchant)]), scBool(true), sigVal)], "set_subcard(AI Agent/Gia đình · 2 XLM + Whitelist)");
  state.subCardKp = holder;
  state.subCardMerchant = merchant;
  el("sc-out").textContent = `Thẻ phụ hoạt động: ${holder.publicKey()}\nHạn mức: 2 XLM / 12 ledgers · Merchant duyệt: ${merchant.slice(0, 10)}…`;
}));

el("btn-sc-pay").addEventListener("click", () => guard(async () => {
  await submitTx(state.subCardKp, [new (getSdk().Contract)(state.walletId).call("subcard_pay", scAddr(state.subCardKp.publicKey()), scAddr(state.subCardMerchant), scU32(ASSET_XLM), scI128(1_0000000n))], "subcard_pay(1 XLM tới Merchant hợp lệ)");
}));

el("btn-sc-bad").addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const bad = sdk.Keypair.random().publicKey();
  const server = new sdk.rpc.Server(WALLET_CONFIG.rpc);
  const acc = await server.getAccount(state.subCardKp.publicKey());
  const tx = new sdk.TransactionBuilder(acc, { fee: "100000", networkPassphrase: WALLET_CONFIG.networkPassphrase })
    .addOperation(new sdk.Contract(state.walletId).call("subcard_pay", scAddr(state.subCardKp.publicKey()), scAddr(bad), scU32(ASSET_XLM), scI128(5000000n)))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (sdk.rpc.Api.isSimulationError(sim)) {
    log(`✓ Chặn thành công! Hợp đồng từ chối merchant lạ ${bad.slice(0, 8)}…`);
    toast("Đã chặn merchant lạ on-chain!");
  } else { throw new Error("Unexpectedly succeeded"); }
}));

el("btn-sc-revoke").addEventListener("click", () => guard(async () => {
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("revoke_subcard", scAddr(state.subCardKp.publicKey()))], "revoke_subcard(Kill-Switch 1 chạm!)");
  state.subCardKp = null;
  el("sc-out").textContent = "✓ Đã khóa thẻ phụ tức thì bằng Kill-Switch!";
}));

// v4.5.0: Custom Agent Sub-Card Provisioning, Active List & Canonical MCP Config JSON (public metadata only!)
function loadAgentCards() {
  try {
    const raw = localStorage.getItem(AGENT_CARDS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function saveAgentCards(list) {
  try { localStorage.setItem(AGENT_CARDS_KEY, JSON.stringify(list.slice(0, 20))); } catch {}
}
function updateSubcardLimitWarn() {
  const warn = el("sc-limit-warn");
  if (!warn) return;
  const st = state.lastStatus;
  const limNum = Number(el("sc-limit")?.value || 0);
  const untrustedNum = st ? Number(BigInt(st.untrusted_limit || 0)) / 1e7 : 0;
  if (st && Number(st.mode) === 1 && untrustedNum > 0 && limNum > untrustedNum) {
    warn.textContent = `Warning: Sub-Card limit (${limNum} XLM) exceeds untrusted_limit (${untrustedNum} XLM). Payments to non-trusted merchants will be capped at ${untrustedNum} XLM.`;
    warn.classList.remove("hidden");
  } else {
    warn.classList.add("hidden");
  }
}
el("sc-limit")?.addEventListener("input", updateSubcardLimitWarn);

function renderAgentCards() {
  const host = el("sc-cards-list");
  if (!host || state.decoyMode) return;
  const cards = loadAgentCards().filter((c) => !state.walletId || !c.walletId || c.walletId === state.walletId);
  host.replaceChildren();
  for (const c of cards) {
    const row = document.createElement("div");
    row.className = "sc-item";
    const meta = document.createElement("div");
    meta.className = "sc-item-meta";
    const title = document.createElement("strong");
    title.textContent = `${c.label || "Agent"} · ${(Number(c.limitStroops || 0) / 1e7).toFixed(2)} XLM / ${c.windowLedgers || 17280}L`;
    const sub = document.createElement("span");
    sub.className = "mono";
    sub.textContent = `${c.holder.slice(0, 8)}…${c.holder.slice(-6)} · ${c.enabled ? "ACTIVE" : "REVOKED"}`;
    meta.append(title, sub);
    row.appendChild(meta);
    if (c.enabled && state.walletId && state.ownerKp) {
      const revBtn = document.createElement("button");
      revBtn.type = "button";
      revBtn.className = "btn danger xs";
      revBtn.textContent = "Revoke";
      revBtn.addEventListener("click", () => guard(async () => {
        await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("revoke_subcard", scAddr(c.holder))], `revoke_subcard(${c.holder.slice(0, 8)}…)`);
        const next = loadAgentCards().map((x) => (x.holder === c.holder ? { ...x, enabled: false } : x));
        saveAgentCards(next);
        renderAgentCards();
        toast("Sub-Card revoked!");
      }));
      row.appendChild(revBtn);
    }
    host.appendChild(row);
  }
}

el("btn-sc-provision")?.addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const label = (el("sc-label")?.value || "Bell Agent").trim().slice(0, 40);
  const limitNum = Number(el("sc-limit")?.value || 2);
  const limit = xlmToStroops(limitNum);
  const winLedgers = Number(el("sc-window")?.value || 17280);
  const merchantRaw = (el("sc-merchant")?.value || "").trim();
  const merchants = merchantRaw
    ? merchantRaw.split(",").map((s) => s.trim()).filter((s) => /^[GC][A-Z2-7]{55}$/.test(s))
    : [];
  const holder = sdk.Keypair.random();
  await fundTestnet(holder.publicKey());
  const st = await readStatus(state.walletId);
  const wallet = new sdk.Contract(state.walletId);
  let sigVal = sdk.xdr.ScVal.scvVoid();
  if (Number(st.mode) === 1) {
    const p = subcardPayload(holder.publicKey(), limit, winLedgers, true, merchants);
    sigVal = scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_SUBCARD, st.nonce, p), state.mldsaSk, { context: CONTEXT_BYTES }));
  }
  await submitTx(
    state.ownerKp,
    [wallet.call("set_subcard", scAddr(holder.publicKey()), scI128(limit), scU32(winLedgers), sdk.xdr.ScVal.scvVec(merchants.map(scAddr)), scBool(true), sigVal)],
    `set_subcard(${label} · ${limitNum} XLM)`,
  );
  // Keep secret strictly in transient memory ONLY for optional MCP copy checkbox
  state.lastAgentSecretMem = holder.secret();
  state.lastAgentHolderMem = holder.publicKey();
  state.lastAgentLimitXlm = limitNum.toFixed(1);
  state.lastAgentMerchants = merchants.join(",");
  // Persist PUBLIC metadata only (NEVER agentSecret!)
  const list = loadAgentCards();
  list.unshift({
    label,
    walletId: state.walletId,
    holder: holder.publicKey(),
    limitStroops: limit.toString(),
    windowLedgers: winLedgers,
    merchants,
    enabled: true,
    createdAt: new Date().toISOString(),
  });
  saveAgentCards(list);
  renderAgentCards();
  if (el("sc-out")) {
    el("sc-out").textContent = [
      `✓ Sub-Card "${label}" provisioned on-chain!`,
      `Holder (public): ${holder.publicKey()}`,
      `Limit: ${limitNum} XLM / ${winLedgers} ledgers`,
      `Merchants: ${merchants.length ? merchants.join(", ") : "Any (subject to untrusted_limit)"}`,
      `Click "Copy MCP Config JSON" below. Secret stays in transient RAM only.`,
    ].join("\n");
  }
  toast("Agent Sub-Card provisioned!");
}));

el("btn-sc-copy-mcp")?.addEventListener("click", async () => {
  const includeSec = Boolean(el("sc-mcp-include-sec")?.checked);
  const secretVal = (includeSec && state.lastAgentSecretMem) ? state.lastAgentSecretMem : "<PASTE_AGENT_SECRET_HERE>";
  const merchantsRaw = (el("sc-merchant")?.value || state.lastAgentMerchants || "").trim();
  const allowedMerchants = merchantsRaw
    ? merchantsRaw.split(",").map((s) => s.trim()).filter((s) => /^[GC][A-Z2-7]{55}$/.test(s)).join(",")
    : "";
  const envObj = {
    BELL_WALLET_ID: state.walletId || WALLET_CONFIG.walletId || "<C...>",
    BELL_AGENT_SECRET: secretVal,
    BELL_NETWORK: "testnet",
    BELL_RPC_URL: WALLET_CONFIG.rpc,
    BELL_AGENT_MAX_PAY_XLM: state.lastAgentLimitXlm || String(Number(el("sc-limit")?.value || 2).toFixed(1)),
  };
  if (allowedMerchants) {
    envObj.BELL_AGENT_ALLOWED_MERCHANTS = allowedMerchants;
  }
  const mcpObj = {
    mcpServers: {
      "bell-agent-wallet": {
        command: "node",
        args: ["packages/bell-agent-mcp/src/mcp-server.mjs"],
        env: envObj,
      },
    },
  };
  const json = JSON.stringify(mcpObj, null, 2);
  try {
    await navigator.clipboard.writeText(json);
    toast(includeSec && state.lastAgentSecretMem ? "Copied MCP Config (with agent secret)!" : "Copied MCP Config JSON (safe placeholder)!");
  } catch {
    if (el("sc-out")) el("sc-out").textContent = json;
    toast("MCP JSON printed in box below");
  }
});

// Passkey & Inheritance
async function submitSetPasskey(pk65, label) {
  const sdk = getSdk();
  const wallet = new sdk.Contract(state.walletId);
  const st = await readStatus(state.walletId);
  const sigVal = Number(st.mode) === 1
    ? scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_PASSKEY, st.nonce, pk65), state.mldsaSk, { context: CONTEXT_BYTES }))
    : sdk.xdr.ScVal.scvVoid();
  await submitTx(state.ownerKp, [wallet.call("set_passkey", scBytes(pk65), sigVal)], label);
}
el("btn-reg-wa").addEventListener("click", () => guard(async () => {
  if (!window.PublicKeyCredential) throw new Error("Trình duyệt không hỗ trợ WebAuthn — dùng P-256 Nhanh.");
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { name: "Bell Wallet", id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `w-${state.walletId.slice(0, 8)}@bell.astroteam.site`, displayName: "Bell Wallet" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { userVerification: "preferred" },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      timeout: 60000,
    },
  });
  const spki = new Uint8Array(cred.response.getPublicKey());
  await submitSetPasskey(spki.slice(spki.length - 65), "set_passkey(WebAuthn)");
  state.webauthnCredId = new Uint8Array(cred.rawId);
  state.softP256KeyPair = null;
}));
el("btn-reg-soft").addEventListener("click", () => guard(async () => {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  await submitSetPasskey(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)), "set_passkey(P-256)");
  state.softP256KeyPair = kp;
  state.webauthnCredId = null;
}));
el("btn-ci-gasless").addEventListener("click", () => guard(async () => {
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_PASSKEY_CHECKIN, st.passkey_nonce, new Uint8Array(0));
  if (state.webauthnCredId) {
    const a = await navigator.credentials.get({ publicKey: { challenge: await sha256(msg), rpId: location.hostname, allowCredentials: [{ id: state.webauthnCredId, type: "public-key" }], userVerification: "preferred", timeout: 60000 } });
    const res = await postApi("/api/wallet/check-in-webauthn", { walletId: state.walletId, authDataHex: toHex(new Uint8Array(a.response.authenticatorData)), clientDataJsonHex: toHex(new Uint8Array(a.response.clientDataJSON)), sigHex: toHex(derToCompactLowS(a.response.signature)) });
    log("✓ GASLESS WebAuthn Check-In (0 XLM)!", res.hash);
  } else {
    const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, state.softP256KeyPair.privateKey, msg));
    const res = await postApi("/api/wallet/check-in-passkey", { walletId: state.walletId, sigHex: toHex(normalizeLowS(raw)) });
    log("✓ GASLESS P-256 Check-In (0 XLM)!", res.hash);
  }
}));
el("btn-save-schedule").addEventListener("click", () => guard(async () => {
  const p = PRESETS[el("inh-preset").value] || PRESETS["90"];
  const cd = Math.max(MIN_EXIT_COOLDOWN, Number(el("cfg-cooldown").value || MIN_EXIT_COOLDOWN));
  const st = await readStatus(state.walletId);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_SCHEDULE, st.nonce, concatBytes([u32be(p.period), u32be(p.veto), u32be(p.drip), u32be(cd)])), state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("set_schedule", scU32(p.period), scU32(p.veto), scU32(p.drip), scU32(cd), scBytes(sig))], `set_schedule(${p.label})`);
}));
el("btn-abort-inh").addEventListener("click", () => guard(async () => {
  const st = await readStatus(state.walletId);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_ABORT_INHERIT, st.nonce, new Uint8Array(0)), state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("abort_inheritance", scBytes(sig))], "abort_inheritance(ML-DSA-44)");
}));

// Merkle Heirs (100% Safe DOM — ZERO innerHTML with user values!)
const heirListEl = el("heir-list");
function addHeirRow(addr = "", bps = "5000") {
  if (heirListEl.children.length >= 8) return;
  const row = document.createElement("div");
  row.className = "heir-row";
  const inA = document.createElement("input");
  inA.type = "text"; inA.className = "h-a"; inA.placeholder = "Ví kế thừa G…"; inA.spellcheck = false; inA.value = addr;
  const inB = document.createElement("input");
  inB.type = "number"; inB.className = "h-b"; inB.min = "1"; inB.max = "10000"; inB.value = bps;
  const btnX = document.createElement("button");
  btnX.type = "button"; btnX.className = "btn ghost sm h-x"; btnX.textContent = "✕";
  btnX.addEventListener("click", () => { row.remove(); computeMerkle(); });
  inA.addEventListener("input", computeMerkle);
  inB.addEventListener("input", computeMerkle);
  row.append(inA, inB, btnX);
  heirListEl.appendChild(row);
  computeMerkle();
}
async function computeMerkle() {
  const items = Array.from(heirListEl.querySelectorAll(".heir-row")).map((r, i) => ({
    label: `Heir ${i + 1}`,
    heir: r.querySelector(".h-a").value.trim(),
    share_bps: Number(r.querySelector(".h-b").value),
  })).filter((x) => x.heir && x.share_bps > 0);
  if (!items.length) { state.computedRoot = ""; state.computedMembers = []; el("heir-out").textContent = "Thêm ít nhất 1 ví kế thừa."; updateButtons(); return; }
  try {
    const tree = await computeMerkleTree(items);
    state.computedRoot = tree.root;
    state.computedMembers = tree.heirs;
    el("heir-out").textContent = `Tổng: ${tree.totalBps} / 10,000 bps\nMerkle Root: ${tree.root}`;
  } catch (e) {
    state.computedRoot = "";
    state.computedMembers = [];
    el("heir-out").textContent = `⚠ ${e.message}`;
  }
  updateButtons();
}
el("btn-add-heir").addEventListener("click", () => addHeirRow("", "2000"));
el("btn-commit-root").addEventListener("click", () => guard(async () => {
  const rb = fromHex(state.computedRoot);
  const st = await readStatus(state.walletId);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_ROOT, st.nonce, rb), state.mldsaSk, { context: CONTEXT_BYTES });
  await submitTx(state.ownerKp, [new (getSdk().Contract)(state.walletId).call("set_heir_root", scBytes(rb), scBytes(sig))], "set_heir_root(ML-DSA-44)");
}));
function downloadJsonFile(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
el("btn-dl-kit").addEventListener("click", () => {
  if (!state.computedRoot) return toast("Nhập ví kế thừa trước");
  downloadJsonFile({
    format: "bell-wallet-claimkit-v2",
    network: "testnet",
    networkPassphrase: WALLET_CONFIG.networkPassphrase,
    rpc: WALLET_CONFIG.rpc,
    walletId: state.walletId || WALLET_CONFIG.walletId,
    root: state.computedRoot,
    createdAt: new Date().toISOString(),
    scope: "all-heirs",
    heirs: state.computedMembers,
  }, `bell-wallet-${state.computedRoot.slice(0, 8)}.claimkit.json`);
  toast("Đã tải .claimkit.json!");
});
el("btn-dl-kit-enc")?.addEventListener("click", async () => {
  if (!state.computedRoot || !state.computedMembers.length) return toast("Add heirs first");
  const pass = (el("kit-enc-pass")?.value || "").trim();
  if (pass.length < 6) return toast("Passphrase must be at least 6 characters");
  try {
    const walletId = state.walletId || WALLET_CONFIG.walletId;
    for (let i = 0; i < state.computedMembers.length; i += 1) {
      const m = state.computedMembers[i];
      const kitObj = {
        format: "bell-wallet-claimkit-v2",
        network: "testnet",
        networkPassphrase: WALLET_CONFIG.networkPassphrase,
        rpc: WALLET_CONFIG.rpc,
        walletId,
        root: state.computedRoot,
        createdAt: new Date().toISOString(),
        scope: "single-heir",
        heirs: [m],
      };
      const encBundle = await encryptClaimKit(kitObj, pass);
      downloadJsonFile(encBundle, `bell-legacy-heir-${i + 1}-${m.heir.slice(0, 6)}.claimkit.json`);
    }
    if (el("kit-enc-pass")) el("kit-enc-pass").value = "";
    toast(`Downloaded ${state.computedMembers.length} encrypted ClaimKit(s)!`);
  } catch (e) {
    toast(e.message || "Encryption failed");
  }
});

// Encrypted Backup / Restore (Zero window.prompt — uses inline passphrase modal)
el("btn-export").addEventListener("click", () => guard(async () => {
  const pass = await openInlinePassphraseModal({
    title: "Encrypt Backup (.bellkey.json)",
    desc: "Set a passphrase to encrypt your wallet snapshot (KDF v2 + AES-256-GCM).",
    placeholder: "Passphrase (min 6 chars)",
    minLen: 6,
  });
  if (!pass) return;
  const snap = buildSnapshot();
  if (!snap) throw new Error("Chưa có phiên ví");
  const bundle = await encryptPayload(snap, pass);
  downloadJsonFile(bundle, `bell-wallet-${state.walletId.slice(0, 8)}.bellkey.json`);
  toast("Đã tải bản backup AES-256-GCM!");
}));
const fileIn = el("file-import");
el("btn-import").addEventListener("click", () => fileIn.click());
fileIn.addEventListener("change", () => guard(async () => {
  const f = fileIn.files?.[0]; fileIn.value = "";
  if (!f) return;
  const pass = await openInlinePassphraseModal({
    title: `Decrypt ${f.name}`,
    desc: "Enter the passphrase that encrypted this .bellkey.json backup.",
    placeholder: "Passphrase",
    minLen: 1,
  });
  if (!pass) return;
  state.sessionTxs = [];
  state.lastActivityItems = [];
  webActivityLoadedFor = "";
  applySnapshot(await decryptPayload(JSON.parse(await f.text()), pass));
  log(`✓ Khôi phục ví ${state.walletId} thành công!`);
  loadWebActivity(true).catch(() => {});
}));

// Relayer, Watchdog & Verify (100% Safe DOM)
async function refreshRelayer() {
  try {
    const h = await (await fetch(`${API_BASE}/api/health`)).json();
    el("relayer-out").textContent = JSON.stringify({ status: h.ok ? "ONLINE" : "OFFLINE", version: h.version, sponsor: h.sponsor, balanceXlm: h.balanceXlm, gaslessTxsPaid: h.sponsoredCount, watchedCount: h.watchedCount, latestLedger: h.latestLedger }, null, 2);
  } catch { el("relayer-out").textContent = "Relayer live tại https://bell.astroteam.site/api/health"; }
}
el("btn-refresh-relayer").addEventListener("click", refreshRelayer);
el("btn-reg-watchdog").addEventListener("click", () => guard(async () => {
  await postApi("/api/watchdog/register", { vaultId: state.walletId, label: `Bell Wallet v2 ${state.walletId.slice(0, 6)}`, autoExtend: true });
  log("✓ Đã đăng ký Bell Wallet vào Watchdog 24/7 (cảnh báo Veto, Fast-Exit & Duress)!");
  refreshRelayer();
}));
el("btn-inspect").addEventListener("click", async () => {
  const id = el("inspect-id").value.trim();
  if (!id.startsWith("C")) return toast("Contract ID phải bắt đầu bằng C");
  el("inspect-link").href = `${EXPERT_BASE}/contract/${encodeURIComponent(id)}`;
  try {
    const st = await readStatus(id);
    const out = {};
    for (const [k, v] of Object.entries(st)) out[k] = typeof v === "bigint" ? v.toString() : v instanceof Uint8Array ? toHex(v) : v;
    el("inspect-out").textContent = JSON.stringify(out, null, 2);
  } catch (e) { el("inspect-out").textContent = e.message; }
});

// Tabs (Language handled cleanly by ./i18n.js with localStorage sync)
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === b));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("active", p.id === `pane-${b.dataset.tab}`));
}));

// Boot
addHeirRow("GC5J2IJJLLJJK3GBLB44EMKDDJ4GF3OVHKSFBT6626VUHDSTZZ2QSQ5R", "6000");
addHeirRow("GCOEXJBLVA4ZDKP2AXISE2254IFFDCHWL3TRJBD2LYU54O7PP37YEXP6", "4000");

const txList = el("verified-txs");
for (const t of WALLET_CONFIG.labeledTxs || []) {
  const li = document.createElement("li");
  li.className = "log-ok";
  const sp = document.createElement("span"); sp.textContent = String(t.step);
  const a = document.createElement("a");
  a.href = `${EXPERT_BASE}/tx/${encodeURIComponent(t.hash)}`; a.target = "_blank"; a.rel = "noreferrer";
  a.textContent = `${t.hash.slice(0, 10)}…${t.hash.slice(-6)} ↗`;
  li.append(sp, a);
  txList.appendChild(li);
}

hasPinVault().then((has) => { if (has) el("btn-pin-unlock").style.display = "inline-flex"; });
hasSecondarySlot().then((armed) => {
  if (armed && el("pin-duress-status")) {
    el("pin-duress-status").textContent = "Duress: ARMED";
    el("pin-duress-status").className = "badge ok";
  }
});
renderAgentCards();
syncTravelUi();
try { const s = sessionStorage.getItem(SESSION_KEY); if (s) applySnapshot(JSON.parse(s)); } catch {}
const initialId = state.walletId || WALLET_CONFIG.walletId;
if (initialId) {
  el("inspect-id").value = initialId;
  el("inspect-link").href = `${EXPERT_BASE}/contract/${encodeURIComponent(initialId)}`;
  readStatus(initialId).then((st) => {
    renderStatus(st);
    const out = {};
    for (const [k, v] of Object.entries(st)) out[k] = typeof v === "bigint" ? v.toString() : v instanceof Uint8Array ? toHex(v) : v;
    el("inspect-out").textContent = JSON.stringify(out, null, 2);
  }).catch(() => {});
}
refreshRelayer();
updateButtons();

// Mobile Native Bridge (Camera QR Scan + Platform Badge + PWA Service Worker)
const btnScanQr = el("btn-scan-qr");
if (btnScanQr) {
  btnScanQr.addEventListener("click", () => guard(async () => {
    if (!window.BellNative || typeof window.BellNative.scanStellarQr !== "function") {
      throw new Error("Module Camera QR chưa sẵn sàng");
    }
    const res = await window.BellNative.scanStellarQr();
    el("send-to").value = res.destination;
    if (res.amount) el("send-amt").value = res.amount;
    if (typeof window.BellNative.triggerHaptic === "function") window.BellNative.triggerHaptic("medium");
    updatePreFlight();
    toast(`Đã quét địa chỉ ${res.destination.slice(0, 6)}…${res.destination.slice(-4)}`);
  }));
}
if (window.BellNative && typeof window.BellNative.getNativeCapabilities === "function") {
  const caps = window.BellNative.getNativeCapabilities();
  const np = el("native-pill");
  if (np && caps.isNative) {
    np.style.display = "inline-flex";
    np.textContent = `${caps.platform.toUpperCase()} NATIVE`;
  }
  if (!caps.isNative && "serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("./sw.js").then((reg) => {
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) {
            el("pwa-update-banner")?.classList.remove("hidden");
          }
        });
      });
    }).catch(() => {});
    el("btn-pwa-reload")?.addEventListener("click", () => location.reload());
  }
}

// Live x402 AI Agent Sub-Card Flow (HTTP 402 -> subcard_pay -> HTTP 200 Receipt -> 409 Anti-Replay)
el("btn-x402-run")?.addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const out = el("sc-out");
  out.textContent = "Bước 1/4: AI Agent gọi GET /api/x402/market-intel (chưa trả phí)…";
  const r1 = await fetch(`${API_BASE}/api/x402/market-intel`);
  const d1 = await r1.json();
  if (r1.status !== 402 || !d1.accepts?.[0]) throw new Error(`Kỳ vọng HTTP 402, nhận ${r1.status}`);
  const inv = d1.accepts[0];
  out.textContent = `Bước 1/4 ✓ Nhận HTTP 402 Payment Required!\n→ Merchant: ${inv.payTo}\n→ Phí: ${inv.amountDisplay}\n\nBước 2/4: Cấp Thẻ AI Agent (trần 2 XLM, whitelist duy nhất Merchant x402)…`;

  const agentKp = sdk.Keypair.random();
  await fundTestnet(agentKp.publicKey());
  const st = await readStatus(state.walletId);
  const amount = BigInt(inv.amountStroops);
  const cap = amount * 2n;
  const payload = subcardPayload(agentKp.publicKey(), cap, DAY_LEDGERS, true, [inv.payTo]);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_SUBCARD, st.nonce, payload), state.mldsaSk, { context: CONTEXT_BYTES });
  const wallet = new sdk.Contract(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("set_subcard", scAddr(agentKp.publicKey()), scI128(cap), scU32(DAY_LEDGERS), sdk.xdr.ScVal.scvVec([scAddr(inv.payTo)]), scBool(true), scBytes(sig))], "x402: Cấp Thẻ AI Agent (whitelist Merchant)");

  out.textContent += `\n\nBước 3/4: AI Agent tự động trả ${inv.amountDisplay} qua subcard_pay…`;
  const payRes = await submitTx(agentKp, [wallet.call("subcard_pay", scAddr(agentKp.publicKey()), scAddr(inv.payTo), scU32(ASSET_XLM), scI128(amount))], `x402: AI Agent subcard_pay (${inv.amountDisplay})`);
  const txHash = payRes.txHash || payRes.hash;

  out.textContent += `\n\nBước 4/4: Gửi lại Paid API kèm X-Payment-Tx: ${txHash.slice(0, 12)}…`;
  const r2 = await fetch(`${API_BASE}/api/x402/market-intel`, { headers: { "x-payment-tx": txHash } });
  const d2 = await r2.json();
  if (r2.status !== 200 || !d2.paid) throw new Error(d2.error || `API trả HTTP ${r2.status}`);
  out.textContent = [
    "✓ HOÀN TẤT LUỒNG AI AGENT x402 THẬT TRÊN STELLAR PROTOCOL 30!",
    `• Bước 1: HTTP 402 Payment Required → Merchant ${inv.payTo.slice(0, 8)}…`,
    `• Bước 2: Cấp Sub-Card giới hạn 2 XLM + Merchant Whitelist (ML-DSA-44)`,
    `• Bước 3: subcard_pay on-chain thành công → TX ${txHash.slice(0, 12)}…`,
    `• Bước 4: HTTP 200 OK · Xác minh on-chain Ledger #${d2.receipt.ledger}`,
    `• Dữ liệu Intel trả về: XLM = $${d2.intelligence.oracle.xlmUsd} · Peg = ${d2.intelligence.oracle.pegStatus} · Khuyến nghị = ${d2.intelligence.quantumReadiness.recommendedAction}`,
  ].join("\n");
  toast("AI Agent thanh toán x402 thành công (402 → Pay → 200)!");
}));

// Oracle Price Guard & Stellar DEX Multi-Asset Quote / Swap (v4.4.0 slippage + shortcut)
let dexSlippageBps = 100;
el("dex-slippage")?.querySelectorAll("[data-slip]").forEach((btn) => {
  btn.addEventListener("click", () => {
    dexSlippageBps = Number(btn.dataset.slip || 100);
    el("dex-slippage").querySelectorAll("[data-slip]").forEach((b) => b.classList.toggle("active", b === btn));
    refreshOracleAndDex();
  });
});
el("btn-swap-to-send")?.addEventListener("click", () => {
  if (state.ownerKp && el("send-to")) el("send-to").value = state.ownerKp.publicKey();
  document.querySelector('.tab[data-tab="home"]')?.click();
  toast("Đã chuyển sang Send — điền sẵn địa chỉ Standard (G…) của bạn");
});
// v4.5.0: Vault Swap (BellSwapRouter AMM) + Standard Horizon DEX Swap
let webSwapFrom = "standard";
try { webSwapFrom = localStorage.getItem("bell_wallet_swap_from") === "vault" ? "vault" : "standard"; } catch {}
let lastVaultQuoteOut = 0n;

function syncVaultSwapUi(st = state.lastStatus) {
  const vi = typeof document !== "undefined" && document.documentElement.lang === "vi";
  const setup = el("swap-router-setup");
  const missingTxt = el("swap-router-missing-txt");
  const connectBtn = el("btn-web-connect-router");
  const noteTxt = el("swap-note-txt");
  const isLegacy = Boolean(st && !isV45VaultStatus(st));
  const routerSet = Boolean(st?.swap_router_set);
  if (webSwapFrom === "vault") {
    if (isLegacy) {
      if (setup) setup.classList.remove("hidden");
      if (missingTxt) {
        missingTxt.textContent = vi
          ? `Quantum Vault này (${state.walletId ? `${state.walletId.slice(0, 6)}…${state.walletId.slice(-4)}` : "C…"}) được triển khai trên phiên bản hợp đồng cũ (trước v4.5) không có set_swap_router / swap_vault. Ví cũ vẫn an toàn để rút tiền; hãy triển khai Quantum Vault v4.5.`
          : `This Quantum Vault (${state.walletId ? `${state.walletId.slice(0, 6)}…${state.walletId.slice(-4)}` : "C…"}) was deployed on an older contract version (pre-v4.5) without set_swap_router / swap_vault. Your existing vault stays safe for withdrawals; deploy a v4.5 Quantum Vault.`;
      }
      if (connectBtn) connectBtn.textContent = vi ? "Triển khai Quantum Vault v4.5" : "Deploy v4.5 Quantum Vault";
      if (noteTxt) {
        noteTxt.textContent = vi
          ? "Vault cũ (trước v4.5) không hỗ trợ Vault Swap on-chain — hãy triển khai Quantum Vault v4.5 mới hoặc rút về Standard (G…)."
          : "Pre-v4.5 vault does not support on-chain Vault Swap — deploy a v4.5 Quantum Vault or withdraw to Standard (G…).";
      }
      return;
    }
    if (missingTxt) {
      missingTxt.textContent = vi
        ? "Quantum Vault chưa kết nối router hoán đổi."
        : "No swap router connected to this Quantum Vault yet.";
    }
    if (connectBtn) connectBtn.textContent = vi ? "Kết nối Swap Router" : "Connect Swap Router";
    if (setup) setup.classList.toggle("hidden", routerSet);
    if (noteTxt) {
      noteTxt.textContent = routerSet
        ? (Number(st?.passkey_policy || 0) === PASSKEY_POLICY_REQUIRED_2FA
          ? "Quantum Vault Swap ready (BellSwapRouter connected). Passkey 2FA verification required."
          : "Quantum Vault Swap ready — atomic on-chain swap via BellSwapRouter with zero lingering allowance.")
        : "Connect BellSwapRouter to enable atomic on-chain swaps directly inside your Quantum Vault.";
    }
  } else {
    if (setup) setup.classList.add("hidden");
    if (noteTxt) {
      noteTxt.textContent = "Swap from Standard (G…) via Horizon DEX, or switch to Quantum Vault (C…) for atomic on-chain swaps via BellSwapRouter.";
    }
  }
}

async function deployV45Vault() {
  const sdk = getSdk();
  const vi = typeof document !== "undefined" && document.documentElement.lang === "vi";
  if (!state.ownerKp) throw new Error(vi ? "Mở khóa ví trước" : "Unlock your wallet first");
  const oldVaultId = state.walletId;
  log(vi
    ? `1/3 Triển khai Quantum Vault v4.5 mới (ví cũ ${oldVaultId ? `${oldVaultId.slice(0, 8)}…` : "—"} vẫn được giữ nguyên)…`
    : `1/3 Deploying fresh v4.5 Quantum Vault (old vault ${oldVaultId ? `${oldVaultId.slice(0, 8)}…` : "—"} preserved)…`);
  const cr = await submitTx(
    state.ownerKp,
    [sdk.Operation.createCustomContract({
      address: new sdk.Address(state.ownerKp.publicKey()),
      wasmHash: fromHex(WALLET_CONFIG.wasmHash),
      salt: crypto.getRandomValues(new Uint8Array(32)),
    })],
    "Deploy Bell Wallet v4.5.1",
  );
  const rv = cr.returnValue ?? cr.result?.retval;
  const newVaultId = typeof sdk.scValToNative(rv) === "string"
    ? sdk.scValToNative(rv)
    : sdk.Address.fromScVal(rv).toString();
  const pqKp = ml_dsa44.keygen();
  const dailyLimit = xlmToStroops(el("cfg-limit")?.value || 5);
  const untrustedVal = Number(el("cfg-untrusted")?.value || 2);
  const untrustedLimit = untrustedVal > 0 ? xlmToStroops(untrustedVal) : 0n;
  const exitCd = Math.max(MIN_EXIT_COOLDOWN, Number(el("cfg-cooldown")?.value || MIN_EXIT_COOLDOWN));
  const wallet = new sdk.Contract(newVaultId);
  log(vi ? "2/3 Khởi tạo init_shielded (ML-DSA-44)…" : "2/3 Initializing init_shielded (ML-DSA-44)…");
  await submitTx(
    state.ownerKp,
    [wallet.call(
      "init_shielded",
      scAddr(state.ownerKp.publicKey()),
      scAddr(WALLET_CONFIG.circleUsdcSac),
      scAddr(WALLET_CONFIG.nativeSac),
      scBytes(pqKp.publicKey),
      scI128(dailyLimit),
      scI128(untrustedLimit),
      scU32(DAY_LEDGERS),
      scU32(exitCd),
    )],
    "init_shielded(v4.5.1 ML-DSA-44)",
  );
  state.walletId = newVaultId;
  state.mldsaPk = pqKp.publicKey;
  state.mldsaSk = pqKp.secretKey;
  state.pendingSendObj = null;
  state.activeSwapRouterId = "";
  state.sessionTxs = [];
  state.lastActivityItems = [];
  webActivityLoadedFor = "";
  if (el("inspect-id")) el("inspect-id").value = newVaultId;
  if (WALLET_CONFIG.swapRouterId && /^C[A-Z2-7]{55}$/.test(WALLET_CONFIG.swapRouterId)) {
    log(vi ? "3/3 Tự động kết nối BellSwapRouter…" : "3/3 Auto-connecting BellSwapRouter…");
    try {
      const stNew = await readStatus(newVaultId);
      const sigVal = scBytes(ml_dsa44.sign(
        await walletMsg(newVaultId, ACT_SET_SWAP_ROUTER, stNew.nonce, enc.encode(WALLET_CONFIG.swapRouterId)),
        pqKp.secretKey,
        { context: CONTEXT_BYTES },
      ));
      await submitTx(
        state.ownerKp,
        [wallet.call("set_swap_router", scAddr(WALLET_CONFIG.swapRouterId), sigVal)],
        `set_swap_router(${WALLET_CONFIG.swapRouterId.slice(0, 8)}…)`,
      );
      state.activeSwapRouterId = WALLET_CONFIG.swapRouterId;
    } catch (routerErr) {
      log(`⚠ Auto set_swap_router skipped: ${routerErr instanceof Error ? routerErr.message : String(routerErr)}`);
    }
  }
  toast(vi ? "Quantum Vault v4.5 sẵn sàng!" : "v4.5 Quantum Vault deployed!");
  loadWebActivity(true).catch(() => {});
}

async function resolveActiveSwapRouter() {
  if (WALLET_CONFIG.swapRouterId && /^C[A-Z2-7]{55}$/.test(WALLET_CONFIG.swapRouterId)) {
    state.activeSwapRouterId = WALLET_CONFIG.swapRouterId;
    return state.activeSwapRouterId;
  }
  if (state.activeSwapRouterId && /^C[A-Z2-7]{55}$/.test(state.activeSwapRouterId)) {
    return state.activeSwapRouterId;
  }
  if (state.walletId) {
    try {
      const r = await simRead(state.walletId, "get_swap_router", []);
      if (typeof r === "string" && /^C[A-Z2-7]{55}$/.test(r)) {
        state.activeSwapRouterId = r;
        return r;
      }
    } catch {}
  }
  return "";
}

el("btn-web-connect-router")?.addEventListener("click", () => guard(async () => {
  const st = await readStatus(state.walletId);
  if (!isV45VaultStatus(st)) {
    await deployV45Vault();
    return;
  }
  let routerId = WALLET_CONFIG.swapRouterId;
  if (!routerId || !/^C[A-Z2-7]{55}$/.test(routerId)) {
    const pasted = await openInlinePassphraseModal({
      title: "Connect Swap Router",
      desc: "Paste the authorized BellSwapRouter contract ID (C…).",
      placeholder: "C…",
      minLen: 56,
      inputType: "text",
    });
    if (!pasted) return;
    routerId = pasted.trim();
  }
  if (!/^C[A-Z2-7]{55}$/.test(routerId)) {
    throw new Error("Invalid Swap Router contract ID (must start with C)");
  }
  const sdk = getSdk();
  const sigVal = Number(st.mode) === 1
    ? scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_SWAP_ROUTER, st.nonce, enc.encode(routerId)), state.mldsaSk, { context: CONTEXT_BYTES }))
    : sdk.xdr.ScVal.scvVoid();
  await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("set_swap_router", scAddr(routerId), sigVal)], `set_swap_router(${routerId.slice(0, 8)}…)`);
  state.activeSwapRouterId = routerId;
  toast("Swap Router connected!");
}));

async function refreshOracleAndDex() {
  try {
    const o = await (await fetch(`${API_BASE}/api/oracle/prices`)).json();
    if (o.ok && el("oracle-title")) {
      el("oracle-title").textContent = `Oracle Price Guard (${o.pegStatus}): 1 XLM = $${o.xlmUsd} · USDC = $${o.usdcUsd} · Spread ${o.spreadBps} bps`;
      el("oracle-title").style.color = o.pegStatus === "HEALTHY" ? "#99f6e4" : "#f87171";
      el("oracle-detail").textContent = o.recommendFastExit
        ? "⚠ PHÁT HIỆN LỆCH PEG! Khuyến nghị mở Tab 2 kích hoạt Rút nhanh 100% (tự động Unwind Yield) ngay lập tức."
        : `Nguồn: ${o.source} · An toàn để giữ Auto-Yield & Swap DEX.`;
    }
  } catch {}
  try {
    const pair = (el("dex-pair")?.value || "XLM:USDC").split(":");
    const amt = Number(el("dex-amt")?.value || 10);
    if (webSwapFrom === "vault") {
      const routerId = await resolveActiveSwapRouter();
      if (!routerId) {
        lastVaultQuoteOut = 0n;
        if (el("dex-quote-out")) el("dex-quote-out").textContent = "Connect BellSwapRouter to quote Vault swaps";
        return;
      }
      const tokenIn = pair[0] === "USDC" ? WALLET_CONFIG.circleUsdcSac : WALLET_CONFIG.nativeSac;
      const tokenOut = pair[1] === "USDC" ? WALLET_CONFIG.circleUsdcSac : WALLET_CONFIG.nativeSac;
      const qv = await getVaultSwapQuote(getSdk(), routerId, tokenIn, tokenOut, xlmToStroops(amt), "testnet");
      if (qv.ok && el("dex-quote-out")) {
        lastVaultQuoteOut = qv.estimatedOut;
        const minOut = (qv.estimatedOut * BigInt(10000 - dexSlippageBps)) / 10000n;
        el("dex-quote-out").textContent = `Vault (C…) · ${amt} ${pair[0]} ≈ ${fmtXlm(qv.estimatedOut)} ${pair[1]} (Min: ${fmtXlm(minOut)} · Slip ${(dexSlippageBps / 100).toFixed(1)}% · BellSwapRouter)`;
      } else if (el("dex-quote-out")) {
        lastVaultQuoteOut = 0n;
        el("dex-quote-out").textContent = qv.error || "Vault swap quote unavailable";
      }
      return;
    }
    const q = await (await fetch(`${API_BASE}/api/dex/quote?from=${encodeURIComponent(pair[0])}&to=${encodeURIComponent(pair[1])}&amount=${encodeURIComponent(amt)}`)).json();
    if (q.ok && el("dex-quote-out")) {
      const est = Number(q.estimatedOut || 0);
      const minAdj = est * (1 - dexSlippageBps / 10000);
      el("dex-quote-out").textContent = `Standard (G…) · ${q.amountIn} ${q.from} ≈ ${q.estimatedOut} ${q.to} (Min: ${minAdj.toFixed(4)} · Slip ${(dexSlippageBps / 100).toFixed(1)}% · ${q.route.join(" → ")})`;
    }
  } catch {}
}
el("btn-dex-quote")?.addEventListener("click", refreshOracleAndDex);
el("dex-pair")?.addEventListener("change", refreshOracleAndDex);
el("dex-amt")?.addEventListener("input", refreshOracleAndDex);
if (typeof document !== "undefined") {
  document.addEventListener("bell:swap-source", (ev) => {
    webSwapFrom = ev?.detail?.from === "vault" ? "vault" : "standard";
    syncVaultSwapUi();
    refreshOracleAndDex();
  });
}

el("btn-dex-swap")?.addEventListener("click", () => guard(async () => {
  const pair = (el("dex-pair").value || "XLM:USDC").split(":");
  const amt = Number(el("dex-amt").value || 10);

  if (webSwapFrom === "vault") {
    const sdk = getSdk();
    const st = await readStatus(state.walletId);
    if (!isV45VaultStatus(st)) {
      const vi = typeof document !== "undefined" && document.documentElement.lang === "vi";
      throw new Error(vi
        ? "Quantum Vault này là bản cũ trước v4.5 (chưa hỗ trợ swap_vault). Hãy bấm \"Triển khai Quantum Vault v4.5\"."
        : "This Quantum Vault is pre-v4.5 (no swap_vault). Click \"Deploy v4.5 Quantum Vault\" first.");
    }
    if (!st.swap_router_set) throw new Error("Connect BellSwapRouter first");
    const assetIn = pair[0] === "USDC" ? ASSET_PRIMARY : ASSET_XLM;
    const assetOut = pair[1] === "USDC" ? ASSET_PRIMARY : ASSET_XLM;
    if (assetIn === assetOut) throw new Error("Select two distinct assets");
    const amtIn = xlmToStroops(amt);
    let estOut = lastVaultQuoteOut;
    if (estOut <= 0n) {
      const routerId = await resolveActiveSwapRouter();
      if (!routerId) throw new Error("Connect BellSwapRouter first");
      const tokenIn = assetIn === ASSET_PRIMARY ? WALLET_CONFIG.circleUsdcSac : WALLET_CONFIG.nativeSac;
      const tokenOut = assetOut === ASSET_PRIMARY ? WALLET_CONFIG.circleUsdcSac : WALLET_CONFIG.nativeSac;
      const qv = await getVaultSwapQuote(sdk, routerId, tokenIn, tokenOut, amtIn, "testnet");
      if (!qv.ok) throw new Error(qv.error || "Vault swap quote failed");
      estOut = qv.estimatedOut;
    }
    const minOut = (estOut * BigInt(10000 - dexSlippageBps)) / 10000n;
    if (minOut <= 0n) throw new Error("Invalid slippage minimum output");
    const deadlineLedger = Number(st.ledger || 0) + 60;

    let webauthnSc = sdk.xdr.ScVal.scvVoid();
    if (Number(st.passkey_policy || 0) === PASSKEY_POLICY_REQUIRED_2FA) {
      if (!state.webauthnCredId) throw new Error("Passkey 2FA is required by vault policy — register WebAuthn Passkey first");
      const payload = buildSwapPayload(assetIn, assetOut, amtIn, minOut, deadlineLedger);
      const ch = await sha256(await walletMsg(state.walletId, ACT_PASSKEY_SWAP, st.passkey_nonce, payload));
      const a = await navigator.credentials.get({ publicKey: { challenge: ch, rpId: location.hostname, allowCredentials: [{ id: state.webauthnCredId, type: "public-key" }], userVerification: "required", timeout: 60000 } });
      webauthnSc = sdk.xdr.ScVal.scvMap([
        new sdk.xdr.ScMapEntry({ key: sdk.xdr.ScVal.scvSymbol("auth_data"), val: scBytes(new Uint8Array(a.response.authenticatorData)) }),
        new sdk.xdr.ScMapEntry({ key: sdk.xdr.ScVal.scvSymbol("client_data_json"), val: scBytes(new Uint8Array(a.response.clientDataJSON)) }),
        new sdk.xdr.ScMapEntry({ key: sdk.xdr.ScVal.scvSymbol("sig"), val: scBytes(derToCompactLowS(a.response.signature)) }),
      ]);
    }

    await submitTx(
      state.ownerKp,
      [new sdk.Contract(state.walletId).call("swap_vault", scU32(assetIn), scU32(assetOut), scI128(amtIn), scI128(minOut), scU32(deadlineLedger), webauthnSc)],
      `swap_vault(${amt} ${pair[0]} → ${pair[1]})`,
    );
    toast(`Vault Swap complete: ${amt} ${pair[0]} → ${pair[1]}!`);
    return;
  }

  const srcShort = state.ownerKp ? `Standard (${state.ownerKp.publicKey().slice(0, 6)}…)` : "Standard (G…)";
  const q = await (await fetch(`${API_BASE}/api/dex/quote?from=${encodeURIComponent(pair[0])}&to=${encodeURIComponent(pair[1])}&amount=${encodeURIComponent(amt)}`)).json();
  if (!q.ok) throw new Error(q.error || "Không lấy được tỷ giá DEX");
  if (q.pegStatus !== "HEALTHY") throw new Error("Oracle Price Guard đang bật cảnh báo lệch peg — đã chặn Swap!");
  const estOut = Number(q.estimatedOut || 0);
  const minOutSlip = Math.max(0, estOut * (1 - dexSlippageBps / 10000));
  if (!q.testnetPoolAvailable) {
    log(`✓ Pre-Flight DEX Swap [${srcShort}]: ${q.amountIn} ${q.from} → ${q.estimatedOut} ${q.to} (Min ${minOutSlip.toFixed(4)} · Slippage ${(dexSlippageBps / 100).toFixed(1)}%)`);
    toast(`Pre-Flight Swap (${srcShort}): ${q.amountIn} ${q.from} ≈ ${q.estimatedOut} ${q.to}`);
    return;
  }
  const sdk = getSdk();
  const usdc = new sdk.Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
  await submitTx(state.ownerKp, [
    sdk.Operation.changeTrust({ asset: usdc }),
    sdk.Operation.pathPaymentStrictSend({
      sendAsset: sdk.Asset.native(),
      sendAmount: amt.toFixed(7),
      destination: state.ownerKp.publicKey(),
      destAsset: usdc,
      destMin: minOutSlip.toFixed(7),
      path: [],
    }),
  ], `Stellar DEX Swap [${srcShort}] ${amt} XLM → USDC`);
  toast(`Swap thành công (${srcShort}): ${amt} XLM → USDC!`);
}));
refreshOracleAndDex();

// v3.0: Simple vs Pro/Lab UX Mode Toggle
function applyUxMode(mode) {
  const m = mode === "pro" ? "pro" : "simple";
  try { localStorage.setItem("bell_wallet_ux_mode", m); } catch {}
  el("btn-ux-simple")?.classList.toggle("active", m === "simple");
  el("btn-ux-pro")?.classList.toggle("active", m === "pro");
  if (typeof document !== "undefined") {
    document.body.classList.toggle("ux-pro", m === "pro");
  }
  document.querySelectorAll(".tab").forEach((t) => {
    const isProTab = ["recovery", "subcards", "inherit"].includes(t.dataset.tab);
    t.style.display = (m === "simple" && isProTab) ? "none" : "";
  });
  if (m === "simple") {
    const activeTab = document.querySelector(".tab.active");
    if (activeTab && ["recovery", "subcards", "inherit"].includes(activeTab.dataset.tab)) {
      document.querySelector('.tab[data-tab="home"]')?.click();
    }
  }
}
el("btn-ux-simple")?.addEventListener("click", () => applyUxMode("simple"));
el("btn-ux-pro")?.addEventListener("click", () => applyUxMode("pro"));
applyUxMode((typeof localStorage !== "undefined" && localStorage.getItem("bell_wallet_ux_mode")) || "simple");

// v3.0 + v4.5.1: Live Persistent On-Chain History (direct Soroban/Horizon + session echo + fallback)
function mergeActivityWithSession(onChainItems = [], sessionItems = []) {
  const byHash = new Map();
  const list = [];
  for (const it of onChainItems) {
    const h = String(it?.hash || "");
    if (h && byHash.has(h)) continue;
    if (h) byHash.set(h, it);
    list.push(it);
  }
  for (const stx of sessionItems) {
    const h = String(stx?.hash || "");
    if (h && byHash.has(h)) {
      const existing = byHash.get(h);
      if (!existing.title && stx.label) existing.title = stx.label;
      continue;
    }
    if (h) byHash.set(h, stx);
    list.push(stx);
  }
  return list;
}

function renderWebActivityList(items, acct) {
  const list = el("activity-list");
  if (!list || state.decoyMode) return false;
  const seen = new Set();
  const rows = [];
  for (const it of items) {
    const hash = String(it.hash || "");
    if (hash && seen.has(hash)) continue;
    if (hash) seen.add(hash);
    const ts = typeof it.ts === "number" && it.ts > 0 ? it.ts : (Date.parse(it.createdAt || it.ts || "") || Date.now());
    const d = new Date(ts);
    const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const rawSrc = String(it.source || "");
    const isVault = rawSrc === "vault" || Boolean(it.contractId || (it.fn && /vault|shield|deposit|yield|subcard|exit|router|undo|duress/i.test(String(it.fn))));
    let dir = "self";
    if (it.direction === "out" || it.direction === "in" || it.direction === "self") {
      dir = it.direction;
    } else if (it.direction === "swap") {
      dir = "out";
    } else if (it.direction === "contract") {
      dir = "self";
    } else {
      const isOut = Boolean(it.from && acct && it.from === acct && (!it.to || it.to !== acct));
      const isIn = Boolean(it.to && acct && it.to === acct && (!it.from || it.from !== acct));
      dir = isVault && it.fn === "deposit" ? "self" : isOut ? "out" : isIn ? "in" : "self";
    }
    const src = isVault ? "vault" : "standard";
    const ok = it.successful !== false && it.ok !== false;
    const amtNum = it.amount !== "" && it.amount != null ? Number(it.amount) : NaN;
    const amtText = Number.isFinite(amtNum) && amtNum > 0
      ? `${dir === "out" ? "−" : dir === "in" ? "+" : ""}${amtNum.toFixed(2)} ${it.asset || "XLM"}`
      : "—";
    const timeText = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const cp = it.counterparty || (it.to && it.to !== acct ? it.to : (it.from && it.from !== acct ? it.from : ""));
    const title = it.title || it.label || it.fn || it.type || "Transaction";
    rows.push({ hash, ts, dayKey, dir, src, ok, title, amtText, timeText, cp });
  }
  rows.sort((a, b) => b.ts - a.ts);
  list.replaceChildren();
  const today = new Date();
  const yest = new Date(today.getTime() - 86400000);
  const fmtKey = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  const todayKey = fmtKey(today);
  const yestKey = fmtKey(yest);
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.dayKey)) groups.set(r.dayKey, []);
    groups.get(r.dayKey).push(r);
  }
  for (const [dayKey, g] of groups) {
    const dayLi = document.createElement("li");
    dayLi.className = "act-day";
    const lbl = document.createElement("span");
    lbl.textContent = dayKey === todayKey ? "Today" : dayKey === yestKey ? "Yesterday" : dayKey;
    const cnt = document.createElement("span");
    cnt.className = "act-day-count";
    cnt.textContent = String(g.length);
    dayLi.append(lbl, cnt);
    list.appendChild(dayLi);
    for (const r of g) {
      const li = document.createElement("li");
      li.className = `act-item is-${r.dir}${r.src === "vault" ? " is-vault" : ""}${r.ok ? "" : " is-err"}`;
      li.dataset.dir = r.dir;
      li.dataset.src = r.src;
      const left = document.createElement("div");
      left.className = "act-left";
      const badge = document.createElement("div");
      badge.className = `act-badge ${r.ok ? "ok" : "err"}`;
      badge.textContent = r.ok ? (r.dir === "in" ? "↓" : r.dir === "out" ? "↑" : "•") : "!";
      const meta = document.createElement("div");
      meta.className = "act-meta";
      const strong = document.createElement("strong");
      strong.textContent = r.title;
      const small = document.createElement("small");
      const srcTag = r.src === "vault" ? "VAULT" : "STANDARD";
      small.textContent = `${srcTag}${r.cp ? ` · ${r.cp.slice(0, 6)}…${r.cp.slice(-4)}` : ""} · ${r.timeText}`;
      meta.append(strong, small);
      if (r.hash) {
        const a = document.createElement("a");
        a.className = "act-hash mono";
        a.href = `${EXPERT_BASE}/tx/${encodeURIComponent(r.hash)}`;
        a.target = "_blank";
        a.rel = "noreferrer";
        a.title = r.hash;
        a.textContent = r.hash;
        meta.appendChild(a);
      }
      left.append(badge, meta);
      const right = document.createElement("div");
      right.className = "act-right";
      const amt = document.createElement("span");
      amt.className = `act-amt tabular${r.amtText === "—" ? " is-muted" : ""}`;
      amt.textContent = r.amtText;
      right.appendChild(amt);
      li.append(left, right);
      list.appendChild(li);
    }
  }
  const activeChip = document.querySelector("#activity-filter [data-filter].active");
  if (activeChip) activeChip.click();
  else {
    const empty = el("activity-empty");
    if (empty) empty.hidden = rows.length > 0;
  }
  return true;
}

let webActivityLoadedFor = "";
async function loadWebActivity(silent = false) {
  if (state.decoyMode) return;
  const acct = state.ownerKp?.publicKey();
  if (!acct) {
    if (!silent) throw new Error("Create or restore a wallet first to query its on-chain history");
    return;
  }
  const list = el("activity-list");
  try {
    let items = [];
    try {
      items = await getDirectActivity(acct, state.walletId, WALLET_CONFIG.network || "testnet", 25);
    } catch {
      items = [];
    }
    if (!items.length) {
      const r = await fetch(`${API_BASE}/api/history?account=${encodeURIComponent(acct)}&limit=15`);
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok && Array.isArray(d.items)) {
        items = d.items;
      }
    }
    if (state.decoyMode) return;
    webActivityLoadedFor = acct;
    state.lastActivityItems = items;
    const merged = mergeActivityWithSession(items, state.sessionTxs);
    if (!merged.length) {
      renderWebActivityList([], acct);
      if (!silent) toast("No on-chain operations yet");
      return;
    }
    if (!renderWebActivityList(merged, acct)) {
      for (const it of merged.reverse()) {
        const lbl = it.title || (it.amount ? `[Horizon] ${it.type} (${Number(it.amount).toFixed(2)} ${it.asset})` : `[Horizon] ${it.fn || it.type}`);
        log(lbl, it.hash);
      }
    }
    if (!silent) toast(`Loaded ${merged.length} persistent on-chain operations!`);
  } catch (err) {
    if (list && !list.querySelector(".act-item")) {
      list.replaceChildren();
      const li = document.createElement("li");
      li.className = "act-item is-error";
      const sp = document.createElement("span");
      sp.textContent = "Activity unavailable — retry";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn ghost xs";
      btn.textContent = "Retry";
      btn.addEventListener("click", () => loadWebActivity(false).catch((e) => toast(e.message || String(e), true)));
      li.append(sp, btn);
      list.appendChild(li);
    }
    if (!silent) throw err;
  }
}
el("btn-load-history")?.addEventListener("click", () => guard(() => loadWebActivity(false)));
// Auto-load Activity once when switching to Home/Activity with an unlocked wallet
setTimeout(() => {
  if (state.ownerKp && webActivityLoadedFor !== state.ownerKp.publicKey()) {
    loadWebActivity(true).catch(() => {});
  }
}, 1200);

// v3.0: Live Testnet Auto-Yield Pool Integration (set_yield_adapter -> yield_deposit -> yield_recall)
if (el("yield-pool-id") && WALLET_CONFIG.yieldPoolId) {
  el("yield-pool-id").textContent = `${WALLET_CONFIG.yieldPoolId.slice(0, 8)}…${WALLET_CONFIG.yieldPoolId.slice(-6)}`;
}
el("btn-yield-connect")?.addEventListener("click", () => guard(async () => {
  const poolId = WALLET_CONFIG.yieldPoolId;
  const sdk = getSdk();
  const st = await readStatus(state.walletId);
  const sig = Number(st.mode) === 1
    ? scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_YIELD, st.nonce, enc.encode(poolId)), state.mldsaSk, { context: CONTEXT_BYTES }))
    : sdk.xdr.ScVal.scvVoid();
  await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("set_yield_adapter", scAddr(poolId), sig)], `Connect Live Yield Pool (${poolId.slice(0, 6)}…)`);
  toast("Live Soroban Yield Pool connected!");
}));
el("btn-yield-dep")?.addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const amt = 40_000_000n; // 4 XLM
  const st = await readStatus(state.walletId);
  const payload = concatBytes([new Uint8Array([ASSET_XLM]), i128be(amt)]);
  const sig = Number(st.mode) === 1
    ? scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_YIELD_DEPOSIT, st.nonce, payload), state.mldsaSk, { context: CONTEXT_BYTES }))
    : sdk.xdr.ScVal.scvVoid();
  await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("yield_deposit", scU32(ASSET_XLM), scI128(amt), sig)], "Deposit 4 XLM into Live Yield Pool");
  toast("Deposited 4 XLM into Live Yield Pool!");
}));
el("btn-yield-rec")?.addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  await submitTx(state.ownerKp, [new sdk.Contract(state.walletId).call("yield_recall", scU32(ASSET_XLM), scI128(40_000_000n))], "Recall 4 XLM from Live Yield Pool");
  toast("Recalled 4 XLM back from Yield Pool!");
}));
