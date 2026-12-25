import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { WALLET_CONFIG } from "./config.js?v=1.0.0";

const EXPERT_BASE = "https://stellar.expert/explorer/testnet";
const CONTEXT_BYTES = new TextEncoder().encode("bell-wallet-v1");
const SESSION_KEY = "bell_wallet_session_v1";
const DAY_LEDGERS = 17280;
const enc = new TextEncoder();
const dec = new TextDecoder();

const ACT_SEND_PQ = 1;
const ACT_SET_ROOT = 2;
const ACT_SET_LIMIT = 3;
const ACT_SET_SCHEDULE = 4;
const ACT_SET_PASSKEY = 5;
const ACT_UNFREEZE = 6;
const ACT_INSTANT_EXIT = 7;
const ACT_DISABLE_SHIELD = 8;
const ACT_ABORT_INHERIT = 11;
const ACT_PASSKEY_CHECKIN = 20;
const ACT_PASSKEY_SEND = 21;
const ACT_PASSKEY_EXIT = 22;
const ASSET_XLM = 2;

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
    hero_h: "Ví Thông Thường & Két Hậu Lượng Tử Trong Một Ứng Dụng",
    hero_p: "Bắt đầu ngay như ví Stellar bình thường (không rào cản). Bật Chế độ Hậu Lượng Tử ML-DSA-44 bất cứ lúc nào để kích hoạt hạn mức ngày, Passkey 0 gas, rút nhanh toàn bộ 2 lớp và kế thừa tự động.",
    btn_create: "Tạo Bell Wallet Testnet (30 XLM)",
    tab_home: "1 · Ví & Chi tiêu",
    tab_shield: "2 · ⚡ Rút nhanh & Bảo mật PQ",
    tab_inherit: "3 · Kế thừa Passkey",
    tab_verify: "4 · Xác minh & Watchdog",
  },
  en: {
    hero_h: "Standard Wallet & Post-Quantum Vault in One App",
    hero_p: "Start immediately as an everyday Stellar wallet with zero friction. Toggle Post-Quantum Shield (ML-DSA-44) anytime for daily spending limits, 0-gas Passkey check-ins, Dual-Path Fast Full-Exit, and automatic inheritance.",
    btn_create: "Create Testnet Bell Wallet (30 XLM)",
    tab_home: "1 · Wallet & Spend",
    tab_shield: "2 · ⚡ Fast Exit & PQ Shield",
    tab_inherit: "3 · Passkey Inheritance",
    tab_verify: "4 · Verify & Watchdog",
  },
};

const state = {
  walletId: null,
  ownerKp: null,
  demoFriendAddr: null,
  mldsaPk: null,
  mldsaSk: null,
  webauthnCredId: null,
  softP256KeyPair: null,
  lastStatus: null,
  computedRoot: "",
  computedMembers: [],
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
function u32be(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, false); return b; }
function u64be(v) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), false); return b; }
function i128be(v) {
  let n = BigInt(v);
  const out = new Uint8Array(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
}
function toHex(b) { return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); }
function fromHex(h) {
  const c = String(h || "").trim().replace(/^0x/i, "");
  const out = new Uint8Array(c.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(c.slice(i * 2, i * 2 + 2), 16);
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

const scAddr = (a) => getSdk().Address.fromString(a).toScVal();
const scBytes = (b) => getSdk().xdr.ScVal.scvBytes(new Uint8Array(b));
const scU32 = (v) => getSdk().xdr.ScVal.scvU32(v);
const scI128 = (v) => {
  const sdk = getSdk();
  const n = BigInt(v);
  return sdk.xdr.ScVal.scvI128(new sdk.xdr.Int128Parts({
    hi: sdk.xdr.Int64.fromString((n >> 64n).toString()),
    lo: sdk.xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
};

function log(text, hash = null, isErr = false) {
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

async function postApi(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.ok) throw new Error(data.error || `Relayer error (${r.status})`);
  return data;
}

async function submitTx(kp, ops, label) {
  const sdk = getSdk();
  const server = new sdk.rpc.Server(WALLET_CONFIG.rpc);
  const acc = await server.getAccount(kp.publicKey());
  const tb = new sdk.TransactionBuilder(acc, { fee: "25000000", networkPassphrase: WALLET_CONFIG.networkPassphrase });
  for (const op of ops) tb.addOperation(op);
  const built = tb.setTimeout(180).build();
  const sim = await server.simulateTransaction(built);
  if (sdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error || "On-chain simulation reverted");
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
    if (got.status === "SUCCESS") { log(`✓ ${label}`, sent.hash); return got; }
    if (got.status === "FAILED") throw new Error(`Transaction failed (${sent.hash})`);
  }
  throw new Error(`Timeout (${sent.hash})`);
}

async function readStatus(walletId) {
  const sdk = getSdk();
  const server = new sdk.rpc.Server(WALLET_CONFIG.rpc);
  const dummy = new sdk.Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
  const tx = new sdk.TransactionBuilder(dummy, { fee: "100000", networkPassphrase: WALLET_CONFIG.networkPassphrase })
    .addOperation(new sdk.Contract(walletId).call("status"))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (sdk.rpc.Api.isSimulationError(sim)) throw new Error("Không đọc được Bell Wallet status()");
  return sdk.scValToNative(sim.result.retval);
}

function saveSession() {
  try {
    if (!state.walletId || !state.ownerKp) return;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      walletId: state.walletId,
      ownerSecret: state.ownerKp.secret(),
      demoFriendAddr: state.demoFriendAddr,
      mldsaPk: state.mldsaPk ? toHex(state.mldsaPk) : null,
      mldsaSk: state.mldsaSk ? toHex(state.mldsaSk) : null,
    }));
  } catch {}
}

async function encryptJson(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(obj))));
  return { format: "bell-wallet-key-v1", walletId: obj.walletId, createdAt: new Date().toISOString(), salt: toHex(salt), iv: toHex(iv), ciphertext: toHex(cipher) };
}
async function decryptJson(bundle, pass) {
  if (bundle?.format !== "bell-wallet-key-v1") throw new Error("Sai định dạng .bellkey.json");
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: fromHex(bundle.salt), iterations: 100_000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(bundle.iv) }, key, fromHex(bundle.ciphertext));
  return JSON.parse(dec.decode(plain));
}

function renderStatus(st) {
  state.lastStatus = st;
  const isShield = Number(st.mode) === 1;
  const frozen = Boolean(st.frozen);
  const phaseName = PHASES[Number(st.phase)] || "Active";

  const pill = el("mode-pill");
  pill.className = frozen ? "badge frozen" : isShield ? "badge shield" : "badge";
  pill.textContent = frozen ? "FROZEN · KHÓA KHẨN" : isShield ? "QUANTUM SHIELD ON" : "STANDARD WALLET";

  el("m-wallet").textContent = state.walletId ? `${state.walletId.slice(0, 8)}…${state.walletId.slice(-6)}` : `${WALLET_CONFIG.walletId.slice(0, 8)}… (Mẫu)`;
  el("m-mode").textContent = frozen ? "ĐÃ ĐÓNG BĂNG" : isShield ? "Hậu lượng tử (ML-DSA-44)" : "Ví Thường (Tự do)";
  el("m-passkey").textContent = st.passkey_enabled ? `Đang bật (nonce ${st.passkey_nonce})` : "Chưa đăng ký";

  const leftLedgers = Math.max(0, Number(st.last_checkin) + Number(st.period) - Number(st.ledger));
  const leftDays = (leftLedgers / DAY_LEDGERS).toFixed(1);
  el("m-checkin").textContent = isShield
    ? Number(st.period) < DAY_LEDGERS ? `${leftLedgers} ledgers (~${leftLedgers * 5}s)` : `Còn ~${leftDays} ngày`
    : "Tắt (Ví thường)";

  el("phase-badge").textContent = frozen ? "FROZEN" : phaseName;
  el("bal-xlm").textContent = `${fmtXlm(st.balance_xlm)} XLM`;
  el("bal-primary").textContent = `Primary/USDC: ${fmtXlm(st.balance_primary)} · ${st.extra_asset_count} token phụ`;

  if (isShield) {
    const spent = BigInt(st.spent);
    const lim = BigInt(st.daily_limit);
    const pct = lim > 0n ? Math.min(100, Number((spent * 100n) / lim)) : 0;
    el("limit-txt").textContent = `${fmtXlm(spent)} / ${fmtXlm(lim)} XLM`;
    el("limit-bar").style.width = `${pct}%`;
    el("limit-meter").className = pct >= 90 ? "meter warn" : "meter ok";
    el("limit-sub").textContent = `Cửa sổ cố định reset ở ledger ${st.budget_resets_at} · Cooldown rút nhanh: ${st.exit_cooldown} ledgers`;
  } else {
    el("limit-txt").textContent = "Không giới hạn (Ví thường)";
    el("limit-bar").style.width = "0%";
    el("limit-sub").textContent = "Đang ở chế độ Ví Thường — chuyển rút tự do. Bật Quantum Shield ở Tab 2 để bảo vệ két sắt.";
  }

  if (st.pending_exit) {
    const wait = Math.max(0, Number(st.pending_exit_after) - Number(st.ledger));
    el("cooldown-status").textContent = wait > 0
      ? `⏳ Đang chờ lệnh Rút 100%: còn ${wait} ledgers (~${wait * 5}s) tới ledger ${st.pending_exit_after}. Bấm Hủy hoặc Khóa khẩn nếu không phải bạn!`
      : `✓ Đã hết Cooldown! Bạn có thể bấm "2. Hoàn tất Rút 100%" ngay bây giờ.`;
  } else {
    el("cooldown-status").textContent = "Chưa có lệnh rút toàn bộ nào đang chờ. Khi bấm Khởi tạo, Watchdog sẽ cảnh báo ngay.";
  }

  updateButtons();
}

function updateButtons() {
  const hasW = Boolean(state.walletId && state.ownerKp);
  const st = state.lastStatus;
  const isShield = Boolean(st && Number(st.mode) === 1);
  const frozen = Boolean(st && st.frozen);
  const hasPq = Boolean(state.mldsaSk);
  const hasPk = Boolean(state.webauthnCredId || state.softP256KeyPair);
  const hasWa = Boolean(state.webauthnCredId);
  const pending = Boolean(st && st.pending_exit);
  const dis = (id, off) => { const b = el(id); if (b) b.disabled = state.busy || off; };

  dis("btn-create", false);
  dis("btn-import", false);
  dis("btn-export", !hasW);
  dis("btn-deposit", !hasW);
  dis("btn-panic", !hasW || frozen);
  dis("btn-unfreeze", !hasW || !frozen || (isShield && !hasPq));
  dis("btn-send-owner", !hasW || frozen);
  dis("btn-send-passkey", !hasW || frozen || !hasPk);
  dis("btn-send-pq", !hasW || !isShield || frozen || !hasPq);

  dis("btn-enable-shield", !hasW || isShield);
  dis("btn-update-limit", !hasW || !isShield || !hasPq);
  dis("btn-disable-shield", !hasW || !isShield || frozen || !hasPq);

  dis("btn-instant-exit", !hasW || !isShield || !hasPq);
  dis("btn-instant-exit-wa", !hasW || !isShield || !hasPq || !hasWa);
  dis("btn-req-exit", !hasW || !isShield || frozen);
  dis("btn-cancel-exit", !hasW || !pending);
  dis("btn-exec-exit", !hasW || !pending || frozen);

  dis("btn-reg-wa", !hasW || (isShield && !hasPq));
  dis("btn-reg-soft", !hasW || (isShield && !hasPq));
  dis("btn-ci-gasless", !hasW || !hasPk);
  dis("btn-save-schedule", !hasW || !isShield || !hasPq);
  dis("btn-abort-inh", !hasW || !isShield || !hasPq);
  dis("btn-commit-root", !hasW || !isShield || !hasPq || !state.computedRoot);
  dis("btn-reg-watchdog", !hasW);
}

async function guard(fn) {
  if (state.busy) return;
  state.busy = true;
  updateButtons();
  try {
    await fn();
    saveSession();
    if (state.walletId) {
      const st = await readStatus(state.walletId);
      renderStatus(st);
    }
  } catch (err) {
    log(`✗ ${err instanceof Error ? err.message : String(err)}`, null, true);
    toast(err instanceof Error ? err.message.slice(0, 60) : "Lỗi giao dịch");
  } finally {
    state.busy = false;
    updateButtons();
  }
}

// 1. Create Personal Bell Wallet (starts in STANDARD mode!)
el("btn-create").addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  log("1/4 Tạo tài khoản Stellar mới & nhận 10,000 XLM Testnet từ Friendbot…");
  const owner = sdk.Keypair.random();
  const friend = sdk.Keypair.random();
  const fb1 = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(owner.publicKey())}`);
  if (!fb1.ok) throw new Error("Friendbot error");
  await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(friend.publicKey())}`).catch(() => {});

  const server = new sdk.rpc.Server(WALLET_CONFIG.rpc);
  for (let i = 0; i < 15; i += 1) {
    try { await server.getAccount(owner.publicKey()); break; } catch { await sleep(1000); }
  }

  log("2/4 Triển khai hợp đồng Bell Wallet từ Wasm Protocol 30…");
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const cr = await submitTx(
    owner,
    [sdk.Operation.createCustomContract({ address: new sdk.Address(owner.publicKey()), wasmHash: fromHex(WALLET_CONFIG.wasmHash), salt })],
    "Deploy Bell Wallet",
  );
  const rv = cr.returnValue ?? cr.result?.retval;
  const walletId = typeof sdk.scValToNative(rv) === "string" ? sdk.scValToNative(rv) : sdk.Address.fromScVal(rv).toString();

  Object.assign(state, { walletId, ownerKp: owner, demoFriendAddr: friend.publicKey(), mldsaPk: null, mldsaSk: null, webauthnCredId: null, softP256KeyPair: null });
  el("send-to").value = friend.publicKey();
  el("exit-to").value = owner.publicKey();
  el("inspect-id").value = walletId;

  log("3/4 Khởi tạo ở chế độ Ví Thường (STANDARD) & nạp 30 XLM…");
  const wallet = new sdk.Contract(walletId);
  await submitTx(owner, [wallet.call("init", scAddr(owner.publicKey()), scAddr(WALLET_CONFIG.circleUsdcSac), scAddr(WALLET_CONFIG.nativeSac))], "init(STANDARD mode)");
  await submitTx(owner, [wallet.call("deposit", scAddr(owner.publicKey()), scU32(ASSET_XLM), scI128(30_0000000n))], "deposit(30 XLM)");
  log("✓ Ví đã sẵn sàng! Bạn đang ở chế độ Ví Thường — có thể gửi tiền tự do hoặc sang Tab 2 để bật Bảo vệ Hậu Lượng Tử.");
  toast("Bell Wallet đã sẵn sàng!");
}));

// Deposit +10 XLM
el("btn-deposit").addEventListener("click", () => guard(async () => {
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("deposit", scAddr(state.ownerKp.publicKey()), scU32(ASSET_XLM), scI128(10_0000000n))], "deposit(+10 XLM)");
}));

// Panic Freeze & Unfreeze PQ
el("btn-panic").addEventListener("click", () => guard(async () => {
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("panic_freeze")], "panic_freeze(Khóa toàn bộ ví + Hủy lệnh rút!)");
  toast("Đã kích hoạt Khóa Khẩn Cấp!");
}));

el("btn-unfreeze").addEventListener("click", () => guard(async () => {
  const sdk = getSdk();
  const wallet = new sdk.Contract(state.walletId);
  const st = await readStatus(state.walletId);
  if (Number(st.mode) === 1) {
    const msg = await walletMsg(state.walletId, ACT_UNFREEZE, st.nonce, new Uint8Array(0));
    const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
    await submitTx(state.ownerKp, [wallet.call("unfreeze_pq", scBytes(sig))], "unfreeze_pq(Mở khóa bằng ML-DSA-44)");
  } else {
    await submitTx(state.ownerKp, [wallet.call("unfreeze_pq", sdk.xdr.ScVal.scvVoid())], "unfreeze(Standard)");
  }
  toast("Đã mở khóa ví!");
}));

// Send Owner
el("btn-send-owner").addEventListener("click", () => guard(async () => {
  const to = el("send-to").value.trim();
  const amt = xlmToStroops(el("send-amt").value);
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("send", scAddr(to), scU32(ASSET_XLM), scI128(amt))], `send(${fmtXlm(amt)} XLM)`);
}));

// Send Gasless Passkey (0 XLM + Passive Check-In!)
el("btn-send-passkey").addEventListener("click", () => guard(async () => {
  const to = el("send-to").value.trim();
  const amt = xlmToStroops(el("send-amt").value);
  const st = await readStatus(state.walletId);
  const payload = sendPayload(ASSET_XLM, amt, to);
  const msg = await walletMsg(state.walletId, ACT_PASSKEY_SEND, st.passkey_nonce, payload);
  if (state.webauthnCredId) {
    const ch = await sha256(msg);
    log("Xác nhận FaceID / TouchID / Windows Hello cho giao dịch 0 XLM gas…");
    const assertion = await navigator.credentials.get({
      publicKey: { challenge: ch, rpId: location.hostname, allowCredentials: [{ id: state.webauthnCredId, type: "public-key" }], userVerification: "preferred", timeout: 60000 },
    });
    const res = await postApi("/api/wallet/send-passkey-webauthn", {
      walletId: state.walletId, to, asset: ASSET_XLM, amount: amt.toString(),
      authDataHex: toHex(new Uint8Array(assertion.response.authenticatorData)),
      clientDataJsonHex: toHex(new Uint8Array(assertion.response.clientDataJSON)),
      sigHex: toHex(derToCompactLowS(assertion.response.signature)),
    });
    log(`✓ GASLESS WebAuthn Send (${fmtXlm(amt)} XLM · 0 XLM phí + Tự động Check-In!)`, res.hash);
  } else {
    const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, state.softP256KeyPair.privateKey, msg));
    const res = await postApi("/api/wallet/send-passkey-raw", {
      walletId: state.walletId, to, asset: ASSET_XLM, amount: amt.toString(), sigHex: toHex(normalizeLowS(raw)),
    });
    log(`✓ GASLESS Passkey Send (${fmtXlm(amt)} XLM · 0 XLM phí + Tự động Check-In!)`, res.hash);
  }
  toast("Gửi 0 XLM gas + Check-in ngầm thành công!");
}));

// Send from Quantum Vault (ML-DSA-44, bypasses daily limit)
el("btn-send-pq").addEventListener("click", () => guard(async () => {
  const to = el("send-to").value.trim();
  const amt = xlmToStroops(el("send-amt").value);
  const st = await readStatus(state.walletId);
  const payload = sendPayload(ASSET_XLM, amt, to);
  const msg = await walletMsg(state.walletId, ACT_SEND_PQ, st.nonce, payload);
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("send_pq", scAddr(to), scU32(ASSET_XLM), scI128(amt), scBytes(sig))], `send_pq(${fmtXlm(amt)} XLM · ML-DSA-44)`);
}));

// Enable Post-Quantum Shield
el("btn-enable-shield").addEventListener("click", () => guard(async () => {
  const limit = xlmToStroops(el("cfg-limit").value);
  const cooldown = Number(el("cfg-cooldown").value);
  const p = PRESETS[el("inh-preset").value] || PRESETS["90"];
  log("Tạo cặp khóa lạnh hậu lượng tử FIPS 204 ML-DSA-44 cục bộ trên trình duyệt…");
  const kp = ml_dsa44.keygen();
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(
    state.ownerKp,
    [wallet.call("enable_pq_shield", scBytes(kp.publicKey), scI128(limit), scU32(DAY_LEDGERS), scU32(p.period), scU32(p.veto), scU32(p.drip), scU32(cooldown))],
    `enable_pq_shield(Hạn mức ${fmtXlm(limit)} XLM/ngày · ML-DSA-44)`,
  );
  state.mldsaPk = kp.publicKey;
  state.mldsaSk = kp.secretKey;
  toast("Đã bật Chế độ Bảo vệ Hậu Lượng Tử!");
}));

// Update Daily Limit (ML-DSA-44)
el("btn-update-limit").addEventListener("click", () => guard(async () => {
  const limit = xlmToStroops(el("cfg-limit").value);
  const st = await readStatus(state.walletId);
  const payload = concatBytes([i128be(limit), u32be(DAY_LEDGERS)]);
  const msg = await walletMsg(state.walletId, ACT_SET_LIMIT, st.nonce, payload);
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("set_daily_limit", scI128(limit), scU32(DAY_LEDGERS), scBytes(sig))], `set_daily_limit(${fmtXlm(limit)} XLM · ML-DSA-44)`);
}));

// Disable Shield back to Standard Wallet
el("btn-disable-shield").addEventListener("click", () => guard(async () => {
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_DISABLE_SHIELD, st.nonce, new Uint8Array(0));
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("disable_pq_shield", scBytes(sig))], "disable_pq_shield(Về Ví Thường)");
  toast("Đã chuyển về chế độ Ví Thường.");
}));

// Path A1: Instant 2FA Exit All (Owner + ML-DSA-44)
el("btn-instant-exit").addEventListener("click", () => guard(async () => {
  const to = el("exit-to").value.trim() || state.ownerKp.publicKey();
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_INSTANT_EXIT, st.nonce, enc.encode(to));
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("instant_exit_all", scAddr(to), scBytes(sig))], "⚡ instant_exit_all(100% tài sản · 2FA Owner + ML-DSA-44!)");
  toast("Đã quét rút 100% tài sản trong 1 block!");
}));

// Path A2: Gasless Instant 2FA Biometric WebAuthn + ML-DSA-44 Exit All
el("btn-instant-exit-wa").addEventListener("click", () => guard(async () => {
  const to = el("exit-to").value.trim() || state.ownerKp.publicKey();
  const st = await readStatus(state.walletId);
  const payload = enc.encode(to);
  const pkMsg = await walletMsg(state.walletId, ACT_PASSKEY_EXIT, st.passkey_nonce, payload);
  const ch = await sha256(pkMsg);
  log("Yếu tố 1: Quét TouchID/FaceID/Windows Hello để xác nhận rút 100%…");
  const assertion = await navigator.credentials.get({
    publicKey: { challenge: ch, rpId: location.hostname, allowCredentials: [{ id: state.webauthnCredId, type: "public-key" }], userVerification: "preferred", timeout: 60000 },
  });
  log("Yếu tố 2: Ký ML-DSA-44 hậu lượng tử & gửi qua Gasless Relayer…");
  const pqMsg = await walletMsg(state.walletId, ACT_INSTANT_EXIT, st.nonce, payload);
  const mldsaSig = ml_dsa44.sign(pqMsg, state.mldsaSk, { context: CONTEXT_BYTES });
  const res = await postApi("/api/wallet/instant-exit-webauthn", {
    walletId: state.walletId, to,
    authDataHex: toHex(new Uint8Array(assertion.response.authenticatorData)),
    clientDataJsonHex: toHex(new Uint8Array(assertion.response.clientDataJSON)),
    p256SigHex: toHex(derToCompactLowS(assertion.response.signature)),
    mldsaSigHex: toHex(mldsaSig),
  });
  log("✓ ⚡ GASLESS 2FA WebAuthn + ML-DSA-44 Rút 100% thành công (0 XLM phí)!", res.hash);
  toast("Rút 100% tức thì thành công!");
}));

// Path B: Cooldown Exit (Request -> Cancel / Execute)
el("btn-req-exit").addEventListener("click", () => guard(async () => {
  const to = el("exit-to").value.trim() || state.ownerKp.publicKey();
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("request_fast_exit", scAddr(to))], "request_fast_exit(Bắt đầu Cooldown + Cảnh báo Watchdog)");
  toast("Đã khởi tạo lệnh rút chờ Cooldown!");
}));

el("btn-cancel-exit").addEventListener("click", () => guard(async () => {
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("cancel_fast_exit")], "cancel_fast_exit(Đã hủy lệnh rút chờ!)");
  toast("Đã hủy lệnh rút toàn bộ!");
}));

el("btn-exec-exit").addEventListener("click", () => guard(async () => {
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("execute_fast_exit")], "execute_fast_exit(Hoàn tất rút 100% sau Cooldown!)");
  toast("Đã rút 100% tài sản sau Cooldown!");
}));

// Passkey Registration & Gasless Check-In
async function submitSetPasskey(pk65, label) {
  const sdk = getSdk();
  const wallet = new sdk.Contract(state.walletId);
  const st = await readStatus(state.walletId);
  if (Number(st.mode) === 1) {
    const msg = await walletMsg(state.walletId, ACT_SET_PASSKEY, st.nonce, pk65);
    const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
    await submitTx(state.ownerKp, [wallet.call("set_passkey", scBytes(pk65), scBytes(sig))], `${label} (ML-DSA-44)`);
  } else {
    await submitTx(state.ownerKp, [wallet.call("set_passkey", scBytes(pk65), sdk.xdr.ScVal.scvVoid())], `${label} (Standard)`);
  }
}

el("btn-reg-wa").addEventListener("click", () => guard(async () => {
  if (!window.PublicKeyCredential) throw new Error("Trình duyệt không hỗ trợ WebAuthn — dùng Passkey P-256 Nhanh.");
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { name: "Bell Wallet", id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `wallet-${state.walletId.slice(0, 8)}@bell.astroteam.site`, displayName: "Bell Wallet Owner" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { userVerification: "preferred" },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      timeout: 60000,
    },
  });
  const spki = new Uint8Array(cred.response.getPublicKey());
  const pk65 = spki.slice(spki.length - 65);
  await submitSetPasskey(pk65, "set_passkey(WebAuthn FaceID/TouchID)");
  state.webauthnCredId = new Uint8Array(cred.rawId);
  state.softP256KeyPair = null;
  toast("Đã đăng ký Passkey sinh trắc!");
}));

el("btn-reg-soft").addEventListener("click", () => guard(async () => {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pk65 = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  await submitSetPasskey(pk65, "set_passkey(P-256 Nhanh)");
  state.softP256KeyPair = kp;
  state.webauthnCredId = null;
  toast("Đã đăng ký Passkey P-256!");
}));

el("btn-ci-gasless").addEventListener("click", () => guard(async () => {
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_PASSKEY_CHECKIN, st.passkey_nonce, new Uint8Array(0));
  if (state.webauthnCredId) {
    const ch = await sha256(msg);
    const a = await navigator.credentials.get({ publicKey: { challenge: ch, rpId: location.hostname, allowCredentials: [{ id: state.webauthnCredId, type: "public-key" }], userVerification: "preferred", timeout: 60000 } });
    const res = await postApi("/api/wallet/check-in-webauthn", {
      walletId: state.walletId,
      authDataHex: toHex(new Uint8Array(a.response.authenticatorData)),
      clientDataJsonHex: toHex(new Uint8Array(a.response.clientDataJSON)),
      sigHex: toHex(derToCompactLowS(a.response.signature)),
    });
    log("✓ GASLESS WebAuthn Check-In thành công (0 XLM gas)!", res.hash);
  } else {
    const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, state.softP256KeyPair.privateKey, msg));
    const res = await postApi("/api/wallet/check-in-passkey", { walletId: state.walletId, sigHex: toHex(normalizeLowS(raw)) });
    log("✓ GASLESS P-256 Check-In thành công (0 XLM gas)!", res.hash);
  }
  toast("Điểm danh Passkey 0 XLM thành công!");
}));

// Save Inheritance Schedule & Abort
el("btn-save-schedule").addEventListener("click", () => guard(async () => {
  const p = PRESETS[el("inh-preset").value] || PRESETS["90"];
  const cd = Number(el("cfg-cooldown").value);
  const st = await readStatus(state.walletId);
  const payload = concatBytes([u32be(p.period), u32be(p.veto), u32be(p.drip), u32be(cd)]);
  const msg = await walletMsg(state.walletId, ACT_SET_SCHEDULE, st.nonce, payload);
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("set_schedule", scU32(p.period), scU32(p.veto), scU32(p.drip), scU32(cd), scBytes(sig))], `set_schedule(${p.label} · ML-DSA-44)`);
  toast(`Đã lưu chu kỳ kế thừa: ${p.label}`);
}));

el("btn-abort-inh").addEventListener("click", () => guard(async () => {
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_ABORT_INHERIT, st.nonce, new Uint8Array(0));
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("abort_inheritance", scBytes(sig))], "abort_inheritance(ML-DSA-44 · Đã khóa thừa kế!)");
}));

// Merkle Heirs & Claim Kit
const heirListEl = el("heir-list");
function addHeirRow(addr = "", bps = "5000") {
  if (heirListEl.children.length >= 8) return;
  const row = document.createElement("div");
  row.className = "heir-row";
  row.innerHTML = `<input type="text" class="h-a" value="${addr}" placeholder="Ví kế thừa G…" spellcheck="false"><input type="number" class="h-b" value="${bps}" min="1" max="10000"><button type="button" class="btn ghost sm h-x">✕</button>`;
  row.querySelector(".h-x").addEventListener("click", () => { row.remove(); computeMerkle(); });
  row.querySelectorAll("input").forEach((i) => i.addEventListener("input", computeMerkle));
  heirListEl.appendChild(row);
  computeMerkle();
}
async function leafHash(addr, bps) { return sha256(concatBytes([enc.encode("bell-heir-v1"), enc.encode(addr), u32be(bps)])); }
async function parentHash(l, r) { return sha256(concatBytes([enc.encode("bell-node-v1"), l, r])); }
async function computeMerkle() {
  const items = Array.from(heirListEl.querySelectorAll(".heir-row")).map((r) => ({
    heir: r.querySelector(".h-a").value.trim(),
    shareBps: Number(r.querySelector(".h-b").value),
  })).filter((x) => x.heir && x.shareBps > 0);
  if (!items.length) { state.computedRoot = ""; el("heir-out").textContent = "Thêm ít nhất 1 ví kế thừa."; updateButtons(); return; }
  const total = items.reduce((s, x) => s + x.shareBps, 0);
  const sorted = [...items].sort((a, b) => (a.heir < b.heir ? -1 : a.heir > b.heir ? 1 : 0));
  let nodes = [];
  for (const it of sorted) nodes.push({ hash: await leafHash(it.heir, it.shareBps), members: [{ heir: it.heir, share_bps: it.shareBps, siblings: [], sides: 0 }] });
  while (nodes.length > 1) {
    const next = [];
    for (let i = 0; i < nodes.length; i += 2) {
      if (i + 1 === nodes.length) { next.push(nodes[i]); continue; }
      const [L, R] = [nodes[i], nodes[i + 1]];
      L.members.forEach((m) => m.siblings.push(toHex(R.hash)));
      R.members.forEach((m) => { const bit = m.siblings.length; m.siblings.push(toHex(L.hash)); m.sides |= 1 << bit; });
      next.push({ hash: await parentHash(L.hash, R.hash), members: [...L.members, ...R.members] });
    }
    nodes = next;
  }
  state.computedRoot = toHex(nodes[0].hash);
  state.computedMembers = nodes[0].members;
  el("heir-out").textContent = `Tổng: ${total} / 10,000 bps${total > 10000 ? " (VƯỢT QUÁ 100%!)" : ""}\nMerkle Root: ${state.computedRoot}`;
  updateButtons();
}
el("btn-add-heir").addEventListener("click", () => addHeirRow("", "2000"));
el("btn-commit-root").addEventListener("click", () => guard(async () => {
  const rootBytes = fromHex(state.computedRoot);
  const st = await readStatus(state.walletId);
  const msg = await walletMsg(state.walletId, ACT_SET_ROOT, st.nonce, rootBytes);
  const sig = ml_dsa44.sign(msg, state.mldsaSk, { context: CONTEXT_BYTES });
  const wallet = new (getSdk().Contract)(state.walletId);
  await submitTx(state.ownerKp, [wallet.call("set_heir_root", scBytes(rootBytes), scBytes(sig))], "set_heir_root(ML-DSA-44 · Đã khóa danh sách kế thừa)");
}));
el("btn-dl-kit").addEventListener("click", () => {
  if (!state.computedRoot) return toast("Hãy nhập ví kế thừa trước");
  const kit = { format: "bell-wallet-claimkit-v1", walletId: state.walletId || WALLET_CONFIG.walletId, root: state.computedRoot, heirs: state.computedMembers };
  const blob = new Blob([JSON.stringify(kit, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `bell-wallet-${state.computedRoot.slice(0, 8)}.claimkit.json`;
  a.click();
  toast("Đã tải gói thừa kế .claimkit.json!");
});

// Encrypted Backup / Restore
el("btn-export").addEventListener("click", () => guard(async () => {
  const pass = window.prompt("Đặt mật khẩu mã hóa khóa Bell Wallet (AES-256-GCM):");
  if (!pass || pass.length < 4) throw new Error("Mật khẩu tối thiểu 4 ký tự");
  const snap = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
  if (!snap) throw new Error("Chưa có phiên ví");
  const bundle = await encryptJson(snap, pass);
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `bell-wallet-${state.walletId.slice(0, 8)}.bellkey.json`;
  a.click();
  toast("Đã lưu bản sao lưu mã hóa!");
}));
const fileIn = el("file-import");
el("btn-import").addEventListener("click", () => fileIn.click());
fileIn.addEventListener("change", () => guard(async () => {
  const f = fileIn.files?.[0];
  fileIn.value = "";
  if (!f) return;
  const pass = window.prompt(`Nhập mật khẩu giải mã ${f.name}:`);
  if (!pass) return;
  const snap = await decryptJson(JSON.parse(await f.text()), pass);
  state.walletId = snap.walletId;
  state.ownerKp = getSdk().Keypair.fromSecret(snap.ownerSecret);
  state.demoFriendAddr = snap.demoFriendAddr;
  state.mldsaPk = snap.mldsaPk ? fromHex(snap.mldsaPk) : null;
  state.mldsaSk = snap.mldsaSk ? fromHex(snap.mldsaSk) : null;
  el("exit-to").value = state.ownerKp.publicKey();
  el("inspect-id").value = state.walletId;
  log(`✓ Đã khôi phục Bell Wallet ${state.walletId} thành công!`);
}));

// Verify, Relayer & Watchdog
async function refreshRelayer() {
  try {
    const r = await fetch("/api/health");
    const h = await r.json();
    el("relayer-out").textContent = JSON.stringify({
      status: h.ok ? "ONLINE" : "OFFLINE",
      sponsor: h.sponsor,
      balanceXlm: h.balanceXlm,
      gaslessTxsPaid: h.sponsoredCount,
      watchedCount: h.watchedCount,
      latestLedger: h.latestLedger,
    }, null, 2);
  } catch {
    el("relayer-out").textContent = "Chế độ xem local — Relayer chạy live trên https://bell.astroteam.site/api/health";
  }
}
el("btn-refresh-relayer").addEventListener("click", refreshRelayer);
el("btn-reg-watchdog").addEventListener("click", () => guard(async () => {
  await postApi("/api/watchdog/register", { vaultId: state.walletId, label: `Bell Wallet ${state.walletId.slice(0, 6)}`, autoExtend: true });
  log("✓ Đã đăng ký Bell Wallet vào Watchdog 24/7 (tự cảnh báo & gia hạn TTL)!");
  toast("Đã bật Watchdog 24/7!");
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

// Tabs & Language
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === b));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("active", p.id === `pane-${b.dataset.tab}`));
}));
document.querySelectorAll(".lang-btn").forEach((b) => b.addEventListener("click", () => {
  const d = I18N[b.dataset.lang];
  document.querySelectorAll(".lang-btn").forEach((x) => x.classList.toggle("active", x === b));
  document.querySelectorAll("[data-i18n]").forEach((n) => { if (d[n.dataset.i18n]) n.textContent = d[n.dataset.i18n]; });
}));

// Boot
addHeirRow("GC5J2IJJLLJJK3GBLB44EMKDDJ4GF3OVHKSFBT6626VUHDSTZZ2QSQ5R", "6000");
addHeirRow("GCOEXJBLVA4ZDKP2AXISE2254IFFDCHWL3TRJBD2LYU54O7PP37YEXP6", "4000");

const txList = el("verified-txs");
for (const t of WALLET_CONFIG.labeledTxs || []) {
  const li = document.createElement("li");
  li.className = "log-ok";
  li.innerHTML = `<span>${t.step}</span><a href="${EXPERT_BASE}/tx/${encodeURIComponent(t.hash)}" target="_blank" rel="noreferrer">${t.hash.slice(0, 10)}…${t.hash.slice(-6)} ↗</a>`;
  txList.appendChild(li);
}

try {
  const saved = sessionStorage.getItem(SESSION_KEY);
  if (saved) {
    const snap = JSON.parse(saved);
    state.walletId = snap.walletId;
    state.ownerKp = getSdk().Keypair.fromSecret(snap.ownerSecret);
    state.demoFriendAddr = snap.demoFriendAddr;
    state.mldsaPk = snap.mldsaPk ? fromHex(snap.mldsaPk) : null;
    state.mldsaSk = snap.mldsaSk ? fromHex(snap.mldsaSk) : null;
    el("send-to").value = state.demoFriendAddr || "";
    el("exit-to").value = state.ownerKp.publicKey();
    el("inspect-id").value = state.walletId;
  }
} catch {}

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
