import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { WALLET_CONFIG } from "./config.js";
import {
  decryptPayload,
  encryptPayload,
  fromHex,
  hasPinVault,
  renderQrSvg,
  savePinVault,
  shamirSplit2of3,
  toHex,
  unlockPinVault,
} from "./crypto-ux.js";

const API_BASE = "https://bell.astroteam.site";
const FULL_APP_URL = "https://bell.astroteam.site/wallet/app/";
const EXPERT_BASE = "https://stellar.expert/explorer/testnet";
const CONTEXT_BYTES = new TextEncoder().encode("bell-wallet-v2");
const enc = new TextEncoder();

const ACT_SEND_PQ = 1;
const ACT_UNFREEZE = 6;
const ACT_INSTANT_EXIT = 7;
const ACT_SET_TRUSTED = 18;
const ACT_SET_UNTRUSTED_CAP = 19;
const ASSET_XLM = 2;

const el = (id) => document.getElementById(id);
const sdk = () => window.StellarSdk;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const formatXlm = (stroops) => `${(Number(stroops || 0) / 1e7).toFixed(2)} XLM`;

const state = {
  walletId: "",
  ownerSecret: "",
  ownerPub: "",
  pqPkHex: "",
  pqSkHex: "",
  pqSeedHex: "",
  status: null,
  decoyMode: false,
  trustedCache: new Set(),
};

let toastTimer;
function toast(msg) {
  const t = el("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

function logTx(msg, hash = "") {
  const ul = el("tx-log");
  const li = document.createElement("li");
  const sp = document.createElement("span");
  sp.textContent = msg;
  li.appendChild(sp);
  if (hash) {
    const a = document.createElement("a");
    a.href = `${EXPERT_BASE}/tx/${encodeURIComponent(hash)}`;
    a.target = "_blank";
    a.rel = "noreferrer";
    a.textContent = `${hash.slice(0, 8)}…${hash.slice(-5)} ↗`;
    li.appendChild(a);
  }
  ul.prepend(li);
  while (ul.children.length > 8) ul.lastElementChild.remove();
}

function renderSafeQr(container, text) {
  const svgStr = renderQrSvg(text);
  const doc = new DOMParser().parseFromString(svgStr, "image/svg+xml");
  const svgEl = doc.documentElement;
  container.replaceChildren(document.importNode(svgEl, true));
}

function concatBytes(...arrs) {
  const total = arrs.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
}
function u32be(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, Number(v), false); return b; }
function u64be(v) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), false); return b; }
function i128be(v) {
  let n = BigInt(v);
  const out = new Uint8Array(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
}
async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}
async function walletMsg(walletId, action, nonce, payload) {
  const net = await sha256(enc.encode(WALLET_CONFIG.networkPassphrase));
  return concatBytes(net, enc.encode(walletId), u32be(action), u64be(nonce), payload);
}
function scAddr(a) { return sdk().Address.fromString(a).toScVal(); }
function scBytes(u8) { return sdk().xdr.ScVal.scvBytes(u8); }
function scU32(v) { return sdk().xdr.ScVal.scvU32(Number(v)); }
function scBool(v) { return sdk().xdr.ScVal.scvBool(Boolean(v)); }
function scI128(v) {
  const n = BigInt(v);
  return sdk().xdr.ScVal.scvI128(new sdk().xdr.Int128Parts({
    hi: sdk().xdr.Int64.fromString((n >> 64n).toString()),
    lo: sdk().xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
}

async function syncBackgroundSession() {
  const wallet = state.walletId ? {
    walletId: state.walletId,
    ownerSecret: state.ownerSecret,
    ownerPub: state.ownerPub,
    pqPkHex: state.pqPkHex,
    pqSkHex: state.pqSkHex,
    pqSeedHex: state.pqSeedHex,
    mode: state.status ? Number(state.status.mode) : 0,
    frozen: state.status ? Boolean(state.status.frozen) : false,
    duress: state.status ? Boolean(state.status.duress) : false,
  } : null;
  await chrome.runtime.sendMessage({ type: "EXT_SET_SESSION", wallet, decoyMode: state.decoyMode });
}

async function simRead(walletId, method, args = []) {
  const S = sdk();
  const server = new S.rpc.Server(WALLET_CONFIG.rpc);
  const dummy = new S.Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
  const tx = new S.TransactionBuilder(dummy, { fee: "100000", networkPassphrase: WALLET_CONFIG.networkPassphrase })
    .addOperation(new S.Contract(walletId).call(method, ...args))
    .setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  if (S.rpc.Api.isSimulationError(sim) || !sim.result) throw new Error(sim.error || "Read failed");
  return S.scValToNative(sim.result.retval);
}

async function submitTx(kp, ops, label) {
  const S = sdk();
  const server = new S.rpc.Server(WALLET_CONFIG.rpc);
  const acc = await server.getAccount(kp.publicKey());
  const tb = new S.TransactionBuilder(acc, { fee: "25000000", networkPassphrase: WALLET_CONFIG.networkPassphrase });
  for (const op of ops) tb.addOperation(op);
  const built = tb.setTimeout(180).build();
  const sim = await server.simulateTransaction(built);
  if (S.rpc.Api.isSimulationError(sim)) throw new Error(sim.error || "Simulation reverted");
  const prep = S.rpc.assembleTransaction(built, sim).build();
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
    if (got.status === "SUCCESS") { logTx(`✓ ${label}`, sent.hash); return got; }
    if (got.status === "FAILED") throw new Error(`TX failed (${sent.hash})`);
  }
  throw new Error(`Timeout (${sent.hash})`);
}

async function fundTestnet(pub) {
  const S = sdk();
  const r = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(pub)}`);
  if (!r.ok) throw new Error(`Friendbot error ${r.status}`);
  const server = new S.rpc.Server(WALLET_CONFIG.rpc);
  for (let i = 0; i < 15; i += 1) {
    try { await server.getAccount(pub); return; } catch { await sleep(1000); }
  }
  throw new Error("Friendbot timeout");
}

function updateButtons() {
  const has = Boolean(state.walletId) && !state.decoyMode;
  const st = state.status;
  const shield = Boolean(st && Number(st.mode) === 1);
  const frozen = Boolean(st && st.frozen);
  const hasPq = Boolean(state.pqSkHex);

  el("setup-card").classList.toggle("hidden", Boolean(state.walletId));
  el("decoy-bar").classList.toggle("hidden", !state.decoyMode);

  el("btn-copy").disabled = !state.walletId;
  el("btn-deposit").disabled = !has;
  el("btn-export").disabled = !has;
  el("btn-send").disabled = !has || frozen;
  el("btn-send-pq").disabled = !has || !shield || !hasPq || frozen;
  el("btn-enable-shield").disabled = !has || shield;
  el("btn-panic").disabled = !has || !shield || frozen;
  el("btn-duress").disabled = !has || !shield || frozen;
  el("btn-unfreeze").disabled = !has || !frozen || !hasPq;
  el("btn-add-trusted").disabled = !has || !shield || !hasPq;
  el("btn-instant-exit").disabled = !has || !shield || !hasPq || frozen;
  el("btn-save-pin").disabled = !has;
  el("btn-shamir").disabled = !has || !state.pqSeedHex;
  el("btn-watchdog").disabled = !has;
  if (el("btn-swap-exec")) el("btn-swap-exec").disabled = !has || frozen;
}

function renderStatus(st) {
  state.status = st;
  if (state.decoyMode) {
    el("bal-xlm").textContent = "12.50 XLM";
    el("mode-pill").textContent = "STANDARD";
    el("mode-pill").className = "pill";
    el("phase-pill").textContent = "Active";
    el("limit-txt").textContent = "Không giới hạn";
    el("limit-bar").style.width = "0%";
    updateButtons();
    return;
  }

  const shield = Number(st.mode) === 1;
  const frozen = Boolean(st.frozen);
  const duress = Boolean(st.duress);
  const pill = el("mode-pill");
  pill.textContent = duress ? "DURESS LOCK" : frozen ? "FROZEN" : shield ? "PQ SHIELD" : "STANDARD";
  pill.className = `pill ${frozen ? "frozen" : shield ? "shield" : ""}`;
  el("phase-pill").textContent = ["Active", "Veto", "Claimable", "Streaming"][Number(st.phase)] || "Active";
  el("bal-xlm").textContent = formatXlm(st.bal_xlm);

  const lim = Number(st.daily_limit || 0);
  const spent = Number(st.spent_today || 0);
  if (!shield || lim === 0) {
    el("limit-txt").textContent = "Không giới hạn";
    el("limit-bar").style.width = "0%";
  } else {
    el("limit-txt").textContent = `${(spent / 1e7).toFixed(2)} / ${(lim / 1e7).toFixed(2)} XLM`;
    el("limit-bar").style.width = `${Math.min(100, (spent / lim) * 100)}%`;
  }

  if (state.walletId) {
    el("wallet-addr").textContent = state.walletId;
    el("expert-link").href = `${EXPERT_BASE}/contract/${encodeURIComponent(state.walletId)}`;
    renderSafeQr(el("qr-box"), `web+stellar:pay?destination=${state.walletId}`);
  }
  const ma = el("multi-asset-strip");
  if (ma) {
    const xlmNum = Number(st.bal_xlm || 0) / 1e7;
    const priNum = Number(st.bal_primary || 0) / 1e7;
    const yldNum = Number(st.yield_deployed || 0) / 1e7;
    const usdStr = state.oraclePrice ? ` · ~$${(xlmNum * state.oraclePrice).toFixed(2)} USD (${state.pegStatus || "OK"})` : "";
    ma.textContent = `Primary: ${priNum.toFixed(2)} · Yield: ${yldNum.toFixed(2)}${usdStr}`;
  }
  updateButtons();
  updatePreflight();
}

async function refreshStatus() {
  const id = state.walletId || WALLET_CONFIG.walletId;
  if (!id) return;
  try {
    const st = await simRead(id, "status");
    renderStatus(st);
    await syncBackgroundSession();
  } catch (e) {
    toast(e.message || "Không đọc được status");
  }
}

function updatePreflight() {
  const to = el("send-to").value.trim();
  const amt = Number(el("send-amt").value || 0);
  const st = state.status;
  const title = el("pf-title");
  const detail = el("pf-detail");
  if (!to || !/^[GC][A-Z2-7]{55}$/.test(to)) {
    title.textContent = "Pre-Flight Guard: Chờ địa chỉ hợp lệ";
    title.style.color = "#93c5fd";
    detail.textContent = "Nhập địa chỉ G… hoặc C… để kiểm tra danh bạ & hạn mức.";
    return;
  }
  if (!st || Number(st.mode) === 0) {
    title.textContent = `✓ Standard Mode · Gửi ${amt} XLM`;
    title.style.color = "#99f6e4";
    detail.textContent = "Bật Quantum Shield ở tab Bảo mật để bảo vệ bằng ML-DSA-44.";
    return;
  }
  const lim = Number(st.daily_limit || 0) / 1e7;
  const spent = Number(st.spent_today || 0) / 1e7;
  const rem = Math.max(0, lim - spent);
  const untrusted = Number(st.untrusted_limit || 0) / 1e7;
  const trusted = state.trustedCache.has(to);
  if (st.frozen) {
    title.textContent = "⛔ CHẶN · Ví đang khóa khẩn / Duress";
    title.style.color = "#f87171";
    detail.textContent = "Cần mở khóa bằng chữ ký hậu lượng tử ML-DSA-44.";
  } else if (amt > rem) {
    title.textContent = `⚠ Vượt hạn mức ngày (còn ${rem.toFixed(2)} XLM)`;
    title.style.color = "#fbbf24";
    detail.textContent = "Dùng nút 'Rút Két ML-DSA' nếu cần vượt trần ngày.";
  } else if (!trusted && untrusted > 0 && amt > untrusted) {
    title.textContent = `⛔ CHẶN PHISHING · Ví lạ vượt trần ${untrusted.toFixed(2)} XLM`;
    title.style.color = "#f87171";
    detail.textContent = "Thêm địa chỉ vào Danh bạ tin cậy (tab Bảo mật) hoặc giảm số lượng.";
  } else {
    title.textContent = trusted ? `✓ An toàn · Địa chỉ Tin cậy (${amt} XLM)` : `✓ Hợp lệ · Ví mới trong trần (${amt} XLM)`;
    title.style.color = "#99f6e4";
    detail.textContent = `Còn lại hôm nay: ${rem.toFixed(2)} / ${lim.toFixed(2)} XLM.`;
  }
}

async function guard(fn) {
  try { await fn(); } catch (e) { toast(e.message || String(e)); logTx(`✗ ${e.message || e}`); }
}

// Create Bell Wallet v2 directly inside Extension
el("btn-create").addEventListener("click", () => guard(async () => {
  toast("Đang tạo ví Testnet & cấp 30 XLM…");
  const S = sdk();
  const kp = S.Keypair.random();
  await fundTestnet(kp.publicKey());

  const salt = crypto.getRandomValues(new Uint8Array(32));
  const createOp = S.Operation.createCustomContract({
    address: new S.Address(kp.publicKey()),
    wasmHash: fromHex(WALLET_CONFIG.wasmHash),
    salt,
  });
  const got = await submitTx(kp, [createOp], "Triển khai Bell Wallet v2");
  const created = got.returnValue ?? (got.resultMetaXdr?.v4 ? got.resultMetaXdr.v4().sorobanMeta().returnValue() : got.resultMetaXdr.v3().sorobanMeta().returnValue());
  const walletId = S.Address.fromScVal(created).toString();

  const c = new S.Contract(walletId);
  await submitTx(kp, [c.call("init", scAddr(kp.publicKey()), scAddr(WALLET_CONFIG.circleUsdcSac), scAddr(WALLET_CONFIG.nativeSac))], "Khởi tạo Standard Mode");
  await submitTx(kp, [c.call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(300_000_000n))], "Nạp 30 XLM vào Bell Wallet");

  state.walletId = walletId;
  state.ownerSecret = kp.secret();
  state.ownerPub = kp.publicKey();
  state.pqPkHex = "";
  state.pqSkHex = "";
  state.pqSeedHex = "";
  state.decoyMode = false;
  await refreshStatus();
  toast("Đã tạo Bell Wallet v2 thành công!");
}));

el("btn-deposit").addEventListener("click", () => guard(async () => {
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(100_000_000n))], "Nạp +10 XLM");
  await refreshStatus();
}));

el("btn-copy").addEventListener("click", async () => {
  if (!state.walletId) return;
  await navigator.clipboard.writeText(state.walletId);
  toast("Đã copy Contract ID Bell Wallet!");
});

el("btn-send").addEventListener("click", () => guard(async () => {
  const to = el("send-to").value.trim();
  const amt = BigInt(Math.round(Number(el("send-amt").value || 0) * 1e7));
  if (!/^[GC][A-Z2-7]{55}$/.test(to) || amt <= 0n) throw new Error("Nhập địa chỉ và số lượng hợp lệ");
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("send", scAddr(to), scU32(ASSET_XLM), scI128(amt))], `Gửi ${(Number(amt) / 1e7).toFixed(2)} XLM`);
  await refreshStatus();
}));

el("btn-send-pq").addEventListener("click", () => guard(async () => {
  const to = el("send-to").value.trim();
  const amt = BigInt(Math.round(Number(el("send-amt").value || 0) * 1e7));
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  const nonce = BigInt(state.status.nonce);
  const payload = concatBytes(new Uint8Array([ASSET_XLM]), i128be(amt), enc.encode(to));
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SEND_PQ, nonce, payload), fromHex(state.pqSkHex), { context: CONTEXT_BYTES });
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("send_pq", scAddr(to), scU32(ASSET_XLM), scI128(amt), scBytes(sig))], `Rút Két PQ ${(Number(amt) / 1e7).toFixed(2)} XLM`);
  await refreshStatus();
}));

el("btn-enable-shield").addEventListener("click", () => guard(async () => {
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const pq = ml_dsa44.keygen(seed);
  const limit = BigInt(Math.round(Number(el("cfg-limit").value || 5) * 1e7));
  const untrusted = BigInt(Math.round(Number(el("cfg-untrusted").value || 2) * 1e7));
  const c = new (sdk().Contract)(state.walletId);
  await submitTx(kp, [c.call("enable_pq_shield", scBytes(pq.publicKey), scI128(limit), scU32(17280), scU32(90 * 17280), scU32(14 * 17280), scU32(90 * 17280), scU32(4))], "Bật Quantum Shield (ML-DSA-44)");
  state.pqSeedHex = toHex(seed);
  state.pqPkHex = toHex(pq.publicKey);
  state.pqSkHex = toHex(pq.secretKey);
  await refreshStatus();
  if (untrusted > 0n && untrusted <= limit) {
    const nonce = BigInt(state.status.nonce);
    const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_UNTRUSTED_CAP, nonce, i128be(untrusted)), pq.secretKey, { context: CONTEXT_BYTES });
    await submitTx(kp, [c.call("set_untrusted_limit", scI128(untrusted), scBytes(sig))], `Đặt trần ví lạ ${(Number(untrusted) / 1e7).toFixed(2)} XLM`);
    await refreshStatus();
  }
  toast("Đã bật Quantum Shield ML-DSA-44!");
}));

el("btn-panic").addEventListener("click", () => guard(async () => {
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("panic_freeze")], "Khóa khẩn (Panic Freeze)");
  await refreshStatus();
}));

el("btn-duress").addEventListener("click", () => guard(async () => {
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("duress_lock")], "Kích hoạt Duress Lock");
  await refreshStatus();
}));

el("btn-unfreeze").addEventListener("click", () => guard(async () => {
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  const nonce = BigInt(state.status.nonce);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_UNFREEZE, nonce, new Uint8Array(0)), fromHex(state.pqSkHex), { context: CONTEXT_BYTES });
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("unfreeze_pq", scBytes(sig))], "Mở khóa bằng ML-DSA-44");
  await refreshStatus();
}));

el("btn-add-trusted").addEventListener("click", () => guard(async () => {
  const addr = el("trust-addr").value.trim();
  if (!/^[GC][A-Z2-7]{55}$/.test(addr)) throw new Error("Địa chỉ Stellar không hợp lệ");
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  const nonce = BigInt(state.status.nonce);
  const payload = concatBytes(enc.encode(addr), new Uint8Array([1]));
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_TRUSTED, nonce, payload), fromHex(state.pqSkHex), { context: CONTEXT_BYTES });
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("set_trusted_contact", scAddr(addr), scBool(true), scBytes(sig))], `Thêm tin cậy ${addr.slice(0, 6)}…`);
  state.trustedCache.add(addr);
  await refreshStatus();
}));

el("btn-instant-exit").addEventListener("click", () => guard(async () => {
  const to = el("exit-to").value.trim();
  if (!/^[GC][A-Z2-7]{55}$/.test(to)) throw new Error("Nhập địa chỉ ví an toàn hợp lệ");
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  const nonce = BigInt(state.status.nonce);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_INSTANT_EXIT, nonce, enc.encode(to)), fromHex(state.pqSkHex), { context: CONTEXT_BYTES });
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("instant_exit_all", scAddr(to), scBytes(sig))], "⚡ Rút 100% Tức thì (2FA)");
  await refreshStatus();
}));

// Export / Import .bellkey.json
el("btn-export").addEventListener("click", () => guard(async () => {
  const pass = window.prompt("Đặt mật khẩu mã hóa .bellkey.json (AES-256-GCM):");
  if (!pass || pass.length < 6) throw new Error("Mật khẩu tối thiểu 6 ký tự");
  const bundle = await encryptPayload({
    version: 2,
    walletId: state.walletId,
    ownerSecret: state.ownerSecret,
    ownerPub: state.ownerPub,
    pqPkHex: state.pqPkHex,
    pqSkHex: state.pqSkHex,
    pqSeedHex: state.pqSeedHex,
  }, pass);
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `bell-wallet-${state.walletId.slice(0, 6)}.bellkey.json`;
  a.click();
  toast("Đã tải file backup .bellkey.json!");
}));

el("btn-import").addEventListener("click", () => el("file-import").click());
el("file-import").addEventListener("change", () => guard(async () => {
  const f = el("file-import").files?.[0]; el("file-import").value = "";
  if (!f) return;
  const pass = window.prompt(`Nhập mật khẩu giải mã ${f.name}:`);
  if (!pass) return;
  const snap = await decryptPayload(JSON.parse(await f.text()), pass);
  Object.assign(state, {
    walletId: snap.walletId || "",
    ownerSecret: snap.ownerSecret || "",
    ownerPub: snap.ownerPub || "",
    pqPkHex: snap.pqPkHex || "",
    pqSkHex: snap.pqSkHex || "",
    pqSeedHex: snap.pqSeedHex || "",
    decoyMode: false,
  });
  await refreshStatus();
  toast("Khôi phục Bell Wallet thành công!");
}));

// PIN & Duress Vault
el("btn-save-pin").addEventListener("click", () => guard(async () => {
  const pin = el("pin-main").value.trim();
  const duress = el("pin-duress").value.trim();
  if (!/^\d{6}$/.test(pin)) throw new Error("PIN chính phải đúng 6 chữ số");
  if (duress && (!/^\d{6}$/.test(duress) || duress === pin)) throw new Error("Duress PIN phải là 6 chữ số khác PIN chính");
  await savePinVault({
    walletId: state.walletId,
    ownerSecret: state.ownerSecret,
    ownerPub: state.ownerPub,
    pqPkHex: state.pqPkHex,
    pqSkHex: state.pqSkHex,
    pqSeedHex: state.pqSeedHex,
  }, pin, duress);
  el("pin-main").value = "";
  el("pin-duress").value = "";
  toast(duress ? "Đã lưu PIN 6 số + Duress PIN!" : "Đã lưu PIN 6 số cục bộ!");
}));

el("btn-unlock-go").addEventListener("click", () => guard(async () => {
  const pin = el("unlock-pin").value.trim();
  el("unlock-err").textContent = "";
  try {
    const res = await unlockPinVault(pin);
    el("unlock-pin").value = "";
    el("view-lock").classList.add("hidden");
    el("view-main").classList.remove("hidden");
    if (res.mode === "duress") {
      state.decoyMode = true;
      state.walletId = state.walletId || WALLET_CONFIG.walletId;
      state.ownerPub = state.ownerPub || "GDECOYSTANDARDWALLETBELLV2";
      await syncBackgroundSession();
      renderStatus({ mode: 0, phase: 0, bal_xlm: 125_000_000n });
      return;
    }
    const snap = res.payload;
    Object.assign(state, {
      walletId: snap.walletId || "",
      ownerSecret: snap.ownerSecret || "",
      ownerPub: snap.ownerPub || "",
      pqPkHex: snap.pqPkHex || "",
      pqSkHex: snap.pqSkHex || "",
      pqSeedHex: snap.pqSeedHex || "",
      decoyMode: false,
    });
    await refreshStatus();
  } catch (e) {
    el("unlock-err").textContent = e.message || "Sai mã PIN";
  }
}));

async function lockWallet() {
  state.decoyMode = false;
  await chrome.runtime.sendMessage({ type: "EXT_LOCK_SESSION" });
  if (await hasPinVault()) {
    el("view-main").classList.add("hidden");
    el("view-lock").classList.remove("hidden");
    el("unlock-pin").focus();
  } else {
    state.walletId = "";
    state.ownerSecret = "";
    updateButtons();
  }
  toast("Đã khóa Bell Wallet");
}
el("btn-lock").addEventListener("click", lockWallet);
el("btn-decoy-exit").addEventListener("click", lockWallet);

// Shamir 2-of-3
el("btn-shamir").addEventListener("click", () => guard(async () => {
  const shares = shamirSplit2of3(fromHex(state.pqSeedHex));
  el("shamir-out").textContent = [
    "MẢNH #1 (Thiết bị chính): " + shares[0],
    "MẢNH #2 (Thẻ NFC / USB):  " + shares[1],
    "MẢNH #3 (Giấy / Người thân): " + shares[2],
  ].join("\n\n");
  toast("Đã chia 3 mảnh Shamir 2-of-3 offline!");
}));

// Connected dApps & Watchdog
async function renderDapps() {
  const data = await chrome.storage.local.get(["approvedOrigins"]);
  const map = data.approvedOrigins || {};
  const ul = el("dapp-list");
  ul.replaceChildren();
  const entries = Object.values(map);
  if (!entries.length) {
    const li = document.createElement("li");
    const sp = document.createElement("span");
    sp.className = "muted";
    sp.textContent = "Chưa có website / dApp nào kết nối.";
    li.appendChild(sp);
    ul.appendChild(li);
    return;
  }
  for (const item of entries) {
    const li = document.createElement("li");
    const info = document.createElement("span");
    info.className = "mono";
    info.textContent = item.origin;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn danger";
    btn.style.padding = "4px 8px";
    btn.textContent = "Thu hồi";
    btn.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "EXT_REVOKE_ORIGIN", origin: item.origin });
      renderDapps();
      toast(`Đã ngắt kết nối ${item.origin}`);
    });
    li.append(info, btn);
    ul.appendChild(li);
  }
}

async function refreshRelayer() {
  try {
    const h = await (await fetch(`${API_BASE}/api/health`)).json();
    el("relayer-out").textContent = JSON.stringify({
      status: h.ok ? "ONLINE" : "OFFLINE",
      version: h.version,
      sponsorXlm: h.balanceXlm,
      watched: h.watchedCount,
      ledger: h.latestLedger,
    }, null, 2);
  } catch {
    el("relayer-out").textContent = "Relayer live: https://bell.astroteam.site/api/health";
  }
}

el("btn-watchdog").addEventListener("click", () => guard(async () => {
  const r = await fetch(`${API_BASE}/api/watchdog/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ vaultId: state.walletId, label: `Bell Extension ${state.walletId.slice(0, 6)}`, autoExtend: true }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || "Đăng ký Watchdog thất bại");
  toast("Đã đăng ký Watchdog 24/7!");
  refreshRelayer();
}));

// Navigation & Open Full App
const openFull = () => chrome.tabs.create({ url: FULL_APP_URL });
el("btn-open-full").addEventListener("click", openFull);
el("btn-open-full-2").addEventListener("click", openFull);
el("send-to").addEventListener("input", updatePreflight);
el("send-amt").addEventListener("input", updatePreflight);

document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === b));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("active", p.id === `pane-${b.dataset.tab}`));
  if (b.dataset.tab === "dapps") { renderDapps(); refreshRelayer(); }
}));

// Multi-Asset Oracle Price Guard + Stellar DEX Swap + x402 API Probe
async function refreshOracleAndQuote() {
  try {
    const o = await (await fetch(`${API_BASE}/api/oracle/prices`)).json();
    if (o.ok) {
      state.oraclePrice = o.xlmUsd;
      state.pegStatus = o.pegStatus;
      if (state.status) renderStatus(state.status);
    }
    const pair = (el("swap-pair")?.value || "XLM:USDC").split(":");
    const amt = Number(el("swap-amt")?.value || 10);
    const q = await (await fetch(`${API_BASE}/api/dex/quote?from=${encodeURIComponent(pair[0])}&to=${encodeURIComponent(pair[1])}&amount=${encodeURIComponent(amt)}`)).json();
    if (q.ok) {
      el("swap-quote-title").textContent = `${q.amountIn} ${q.from} ≈ ${q.estimatedOut} ${q.to} (Min: ${q.minOut})`;
      el("swap-quote-detail").textContent = `Tỷ giá ${q.rate} · Peg: ${q.pegStatus} · Slippage 1%`;
    }
  } catch {
    if (el("swap-quote-title")) el("swap-quote-title").textContent = "Tỷ giá DEX: bấm Cập nhật để thử lại";
  }
}

el("btn-swap-quote")?.addEventListener("click", refreshOracleAndQuote);
el("swap-pair")?.addEventListener("change", refreshOracleAndQuote);
el("swap-amt")?.addEventListener("input", refreshOracleAndQuote);
el("btn-swap-exec")?.addEventListener("click", () => guard(async () => {
  const pair = (el("swap-pair").value || "XLM:USDC").split(":");
  const amt = Number(el("swap-amt").value || 10);
  const q = await (await fetch(`${API_BASE}/api/dex/quote?from=${encodeURIComponent(pair[0])}&to=${encodeURIComponent(pair[1])}&amount=${encodeURIComponent(amt)}`)).json();
  if (!q.ok) throw new Error(q.error || "Quote failed");
  if (q.pegStatus !== "HEALTHY") throw new Error("Oracle Price Guard: phát hiện lệch peg, đã tạm chặn Swap!");
  if (!q.testnetPoolAvailable) {
    toast(`Đã mô phỏng Pre-Flight Swap: ${q.amountIn} ${q.from} → ${q.estimatedOut} ${q.to} (Min ${q.minOut} · cần pool thanh khoản DEX Testnet cho cặp này)`);
    logTx(`✓ Swap Pre-Flight: ${q.amountIn} ${q.from} → ${q.estimatedOut} ${q.to}`);
    return;
  }
  const S = sdk();
  const kp = S.Keypair.fromSecret(state.ownerSecret);
  const usdc = new S.Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
  await submitTx(kp, [
    S.Operation.changeTrust({ asset: usdc }),
    S.Operation.pathPaymentStrictSend({
      sendAsset: S.Asset.native(),
      sendAmount: amt.toFixed(7),
      destination: kp.publicKey(),
      destAsset: usdc,
      destMin: q.minOut.toFixed(7),
      path: [],
    }),
  ], `DEX Swap ${amt} XLM → USDC`);
  await refreshStatus();
}));

el("btn-x402-probe")?.addEventListener("click", () => guard(async () => {
  const out = el("x402-ext-out");
  out.classList.remove("hidden");
  out.textContent = "Đang gọi GET /api/x402/market-intel…";
  const r = await fetch(`${API_BASE}/api/x402/market-intel`);
  const d = await r.json().catch(() => ({}));
  out.textContent = `HTTP ${r.status} ${r.status === 402 ? "(Payment Required — Chuẩn x402!)" : ""}\n` + JSON.stringify(d.accepts?.[0] || d, null, 2);
}));

// Boot
async function boot() {
  const sess = await chrome.storage.session.get(["activeWallet", "decoyMode"]);
  if (sess.activeWallet) {
    Object.assign(state, sess.activeWallet, { decoyMode: Boolean(sess.decoyMode) });
    await refreshStatus();
  } else if (await hasPinVault()) {
    el("view-main").classList.add("hidden");
    el("view-lock").classList.remove("hidden");
  } else {
    await refreshStatus();
  }
  renderDapps();
  refreshRelayer();
  refreshOracleAndQuote();
}
boot();
