import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { WALLET_CONFIG } from "./config.js";
import {
  decryptPayload,
  encryptPayload,
  estimatePasscodeStrength,
  fromHex,
  hasPinVault,
  hydrateAddressBook,
  loadAddressBook,
  mergeVaultAccounts,
  normalizeVaultSnapshot,
  removeAddressBookEntry,
  renderQrSvg,
  resolveLabelForAddress,
  saveAddressBookEntry,
  savePinVault,
  shamirSplit2of3,
  toHex,
  unlockPinVault,
  verifyPinVaultPasscode,
} from "./crypto-ux.js";
import { getExtLang, setExtLang, te } from "./ext-i18n.js";
import { derivePqSeedFromMnemonic } from "./bip39-stellar.js";

const API_BASE = "https://bell.astroteam.site";
const HORIZON_TESTNET = "https://horizon-testnet.stellar.org";
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const FULL_APP_URL = "https://bell.astroteam.site/wallet/app/";
const EXPERT_BASE = "https://stellar.expert/explorer/testnet";
const CONTEXT_BYTES = new TextEncoder().encode("bell-wallet-v2");
const enc = new TextEncoder();

const ACT_SEND_PQ = 1;
const ACT_SET_PASSKEY = 5;
const ACT_UNFREEZE = 6;
const ACT_INSTANT_EXIT = 7;
const ACT_SET_TRUSTED = 18;
const ACT_SET_UNTRUSTED_CAP = 19;
const ACT_PASSKEY_CHECKIN = 20;
const ACT_PASSKEY_SEND = 21;
const ASSET_PRIMARY = 1;
const ASSET_XLM = 2;

const el = (id) => document.getElementById(id);
const sdk = () => window.StellarSdk;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SVG_NS = "http://www.w3.org/2000/svg";

function makeSvg(paths, size = 18) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

function makeTokenIcon(sym) {
  const wrap = document.createElement("div");
  const key = String(sym || "").toUpperCase();
  if (key === "XLM") {
    wrap.className = "tok-icon xlm";
    wrap.appendChild(makeSvg(["M5 16.5L19 9.5", "M5 13.5L19 6.5", "M8 18a7 7 0 009.5-9.5", "M16 6a7 7 0 00-9.5 9.5"], 18));
  } else if (key === "USDC") {
    wrap.className = "tok-icon usdc";
    wrap.appendChild(makeSvg(["M12 6v12", "M14.8 9.2c0-1.1-1.2-1.9-2.8-1.9s-2.8.8-2.8 1.9c0 2.4 5.6 1.2 5.6 3.7 0 1.2-1.2 2-2.8 2s-2.8-.8-2.8-2", "M7.2 5.8a7.8 7.8 0 000 12.4", "M16.8 5.8a7.8 7.8 0 010 12.4"], 18));
  } else if (key === "YLD") {
    wrap.className = "tok-icon yld";
    wrap.appendChild(makeSvg(["M5 16l5-5 3.5 3.5L19 9", "M15 9h4v4"], 17));
  } else {
    wrap.className = "tok-icon custom";
    wrap.textContent = key.slice(0, 3) || "TOK";
  }
  return wrap;
}

function setSplitBalance(node, amount, sym) {
  const [intPart, decPart] = Number(amount || 0).toFixed(2).split(".");
  const iEl = document.createElement("span");
  iEl.className = "bal-int";
  iEl.textContent = Number(intPart).toLocaleString("en-US");
  const dEl = document.createElement("span");
  dEl.className = "bal-dec";
  dEl.textContent = `.${decPart}`;
  const sEl = document.createElement("span");
  sEl.className = "bal-sym";
  sEl.textContent = sym;
  node.replaceChildren(iEl, dEl, sEl);
}

function makeSplitAmount(amount, sym) {
  const span = document.createElement("span");
  span.className = "tok-bal";
  const [intPart, decPart] = Number(amount || 0).toFixed(2).split(".");
  span.append(document.createTextNode(Number(intPart).toLocaleString("en-US")));
  const dec = document.createElement("span");
  dec.className = "tok-dec";
  dec.textContent = `.${decPart} ${sym}`;
  span.appendChild(dec);
  return span;
}

const state = {
  accounts: [],
  activeWalletId: "",
  name: "Bell Wallet",
  walletId: "",
  ownerSecret: "",
  ownerPub: "",
  pqPkHex: "",
  pqSkHex: "",
  pqSeedHex: "",
  mnemonic: "",
  passkeyCredId: "",
  passkeyLabel: "",
  status: null,
  decoyMode: false,
  oraclePrice: 0.1205,
  usdcUsd: 1.0,
  eurcUsd: 1.085,
  pegStatus: "HEALTHY",
  swapSlippageBps: 100,
  lastQuote: null,
  customTokens: [],
  sessionTxs: [],
  trustedCache: new Set(),
};

// Short-lived in-memory unlock passcode (never written to storage; cleared on lock/popup close)
let sessionPasscode = "";

let toastTimer;
function toast(msg) {
  const t = el("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

function showView(name) {
  if (name !== "set-recovery") hideRecoverySecrets();
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `v-${name}`));
  const vp = el("view-main");
  if (vp) vp.scrollTop = 0;
  const dockRoot = name.startsWith("set-") ? "settings" : (["send", "recv", "exit"].includes(name) ? "home" : name);
  document.querySelectorAll(".dock-btn").forEach((b) => b.classList.toggle("active", b.dataset.dock === dockRoot));
  if (name === "activity") refreshActivity();
  if (name === "swap") refreshOracleAndQuote();
  if (name === "set-dapps") { renderDapps(); refreshRelayer(); }
  if (name === "set-contacts") renderContacts();
  if (name === "set-accounts") renderAccountsList();
  if (name === "set-recovery") updateRecoveryPolicyHint();
  if (name === "send") renderSendContactChips();
}

function renderSafeQr(container, text) {
  const doc = new DOMParser().parseFromString(renderQrSvg(text), "image/svg+xml");
  container.replaceChildren(document.importNode(doc.documentElement, true));
}

function concatBytes(...arrs) {
  const out = new Uint8Array(arrs.reduce((s, a) => s + a.length, 0));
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
async function sha256(bytes) { return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)); }
async function walletMsg(walletId, action, nonce, payload) {
  const net = await sha256(enc.encode(WALLET_CONFIG.networkPassphrase));
  return concatBytes(net, enc.encode(walletId), u32be(action), u64be(nonce), payload);
}
function scAddr(a) { return sdk().Address.fromString(a).toScVal(); }
function scBytes(u8) { return sdk().xdr.ScVal.scvBytes(u8); }
function scU32(v) { return sdk().xdr.ScVal.scvU32(Number(v)); }
function scBool(v) { return sdk().xdr.ScVal.scvBool(Boolean(v)); }
function scI128(v) {
  const S = sdk();
  const n = BigInt(v);
  return S.xdr.ScVal.scvI128(new S.xdr.Int128Parts({
    hi: S.xdr.Int64.fromString((n >> 64n).toString()),
    lo: S.xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
}

function activeAccountObj() {
  if (!state.walletId) return null;
  return {
    name: state.name || "Main Wallet",
    walletId: state.walletId,
    ownerSecret: state.ownerSecret,
    ownerPub: state.ownerPub,
    pqPkHex: state.pqPkHex,
    pqSkHex: state.pqSkHex,
    pqSeedHex: state.pqSeedHex,
    mnemonic: state.mnemonic,
    passkeyCredId: state.passkeyCredId,
    passkeyLabel: state.passkeyLabel,
    mode: state.status ? Number(state.status.mode) : (state.pqSkHex ? 1 : 0),
    frozen: state.status ? Boolean(state.status.frozen) : false,
    duress: state.status ? Boolean(state.status.duress) : false,
  };
}

function applyAccount(acc) {
  state.name = acc.name || "Main Wallet";
  state.walletId = acc.walletId || "";
  state.activeWalletId = state.walletId;
  state.ownerSecret = acc.ownerSecret || "";
  state.ownerPub = acc.ownerPub || "";
  state.pqPkHex = acc.pqPkHex || "";
  state.pqSkHex = acc.pqSkHex || "";
  state.pqSeedHex = acc.pqSeedHex || "";
  state.mnemonic = acc.mnemonic || "";
  state.passkeyCredId = acc.passkeyCredId || "";
  state.passkeyLabel = acc.passkeyLabel || "";
  if (state.walletId) {
    state.accounts = mergeVaultAccounts(state.accounts, [{ ...acc, name: state.name, walletId: state.walletId }]);
  }
}

async function syncBackgroundSession() {
  const wallet = activeAccountObj();
  if (wallet) state.accounts = mergeVaultAccounts(state.accounts, [wallet]);
  await chrome.runtime.sendMessage({ type: "EXT_SET_SESSION", wallet, accounts: state.accounts, decoyMode: state.decoyMode });
  if (wallet && !state.decoyMode) {
    try {
      const meta = state.accounts.map((a) => ({ name: a.name, walletId: a.walletId, ownerPub: a.ownerPub, mode: a.mode }));
      await chrome.storage.local.set({ bellAccountsMeta: meta, activeWalletId: wallet.walletId });
    } catch {}
  }
}

async function persistActiveVault(reasonText = "Save wallet changes securely") {
  const active = activeAccountObj();
  if (!active || state.decoyMode) return false;
  state.accounts = mergeVaultAccounts(state.accounts, [active]);
  let pass = sessionPasscode;
  const vaultExists = await hasPinVault();
  if (!pass) {
    const entered = await openModal({
      title: vaultExists ? "Confirm Wallet Passcode" : "Set Browser Passcode",
      desc: reasonText,
      label1: vaultExists ? "Your Bell Wallet Passcode / PIN" : "Create Passcode or 6-Digit PIN",
      type1: "password",
      ph1: "Enter passcode…",
      okLabel: "Save to Vault",
    });
    if (!entered || entered.length < 6) return false;
    pass = entered.trim();
  }
  let merged = state.accounts;
  if (vaultExists) {
    try {
      const existing = await unlockPinVault(pass);
      if (existing.mode === "normal" && Array.isArray(existing.snapshot?.accounts)) {
        merged = mergeVaultAccounts(existing.snapshot.accounts, state.accounts);
        state.accounts = merged;
      }
    } catch {
      toast("Wrong passcode — changes kept in session only");
      return false;
    }
  }
  await savePinVault({ accounts: merged, activeWalletId: active.walletId, ...active }, pass, "", { preserveDuress: true });
  sessionPasscode = pass;
  await syncBackgroundSession();
  return true;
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
  for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) { await sleep(1200); sent = await server.sendTransaction(prep); }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") throw new Error(`RPC error: ${sent.status}`);
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") {
      state.sessionTxs.unshift({ label, hash: sent.hash, ts: new Date().toISOString() });
      toast(`✓ ${label}`);
      return got;
    }
    if (got.status === "FAILED") throw new Error(`TX failed (${sent.hash})`);
  }
  throw new Error(`Timeout (${sent.hash})`);
}

async function getHorizonBalances(pub) {
  try {
    const r = await fetch(`${HORIZON_TESTNET}/accounts/${encodeURIComponent(pub)}`);
    if (!r.ok) return { xlm: 0, usdc: 0, hasUsdcTrust: false };
    const d = await r.json();
    let xlm = 0;
    let usdc = 0;
    let hasUsdcTrust = false;
    for (const b of (d.balances || [])) {
      if (b.asset_type === "native") xlm = Number(b.balance || 0);
      if (b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER) {
        usdc = Number(b.balance || 0);
        hasUsdcTrust = true;
      }
    }
    return { xlm, usdc, hasUsdcTrust };
  } catch {
    return { xlm: 0, usdc: 0, hasUsdcTrust: false };
  }
}

async function submitClassicHorizonTx(kp, ops, label) {
  const S = sdk();
  const horizon = new S.Horizon.Server(HORIZON_TESTNET);
  const acc = await horizon.loadAccount(kp.publicKey());
  const tb = new S.TransactionBuilder(acc, { fee: "100000", networkPassphrase: WALLET_CONFIG.networkPassphrase });
  for (const op of ops) tb.addOperation(op);
  const tx = tb.setTimeout(90).build();
  tx.sign(kp);
  const res = await horizon.submitTransaction(tx);
  const hash = res?.hash || "";
  if (hash) state.sessionTxs.unshift({ label, hash, ts: new Date().toISOString() });
  toast(`✓ ${label}`);
  return res;
}

async function resolveInputAddress(raw) {
  const v = String(raw || "").trim();
  if (/^[GC][A-Z2-7]{55}$/.test(v)) return v;
  if (v.includes("*")) {
    const r = await fetch(`${API_BASE}/api/federation?q=${encodeURIComponent(v)}`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || "Federation lookup failed");
    return d.account_id;
  }
  throw new Error("Enter a valid Stellar G… / C… address or user*domain.com");
}

function updateButtons() {
  const has = Boolean(state.walletId) && !state.decoyMode;
  const st = state.status;
  const shield = Boolean(st && Number(st.mode) === 1);
  const frozen = Boolean(st && st.frozen);
  const hasPq = Boolean(state.pqSkHex);
  const pkEnabled = Boolean(st && st.passkey_enabled);

  el("welcome-card").classList.toggle("hidden", Boolean(state.walletId));
  el("home-active").classList.toggle("hidden", !state.walletId);
  el("decoy-bar").classList.toggle("hidden", !state.decoyMode);
  el("acc-name-label").textContent = state.walletId ? (state.name || "Main Wallet") : "Bell Wallet";
  const copyQuick = el("btn-copy-quick");
  const qrQuick = el("btn-qr-quick");
  if (copyQuick) copyQuick.disabled = !state.walletId;
  if (qrQuick) qrQuick.disabled = !state.walletId;

  const pkJump = el("btn-pk-jump");
  if (pkJump) pkJump.classList.toggle("hidden", !pkEnabled);
  const pkBadge = el("set-pk-badge");
  if (pkBadge) {
    pkBadge.textContent = pkEnabled ? "ON" : "Setup";
    pkBadge.className = `row-badge ${pkEnabled ? "on" : ""}`.trim();
  }
  const pkTitle = el("pk-state-title");
  const pkSub = el("pk-state-sub");
  const pkPill = el("pk-state-pill");
  if (pkTitle && pkSub && pkPill) {
    pkTitle.textContent = pkEnabled ? (state.passkeyLabel || "Mobile Passkey Active") : "Not linked yet";
    pkSub.textContent = pkEnabled ? `On-chain secp256r1 · Nonce #${Number(st.passkey_nonce || 0)}` : "Scan QR on iPhone or Android to bind biometrics";
    pkPill.textContent = pkEnabled ? "ACTIVE" : "OFF";
    pkPill.className = `row-badge ${pkEnabled ? "on" : ""}`.trim();
  }

  el("qa-send").disabled = !has || frozen;
  el("qa-recv").disabled = !state.walletId;
  el("qa-swap").disabled = !has || frozen;
  el("qa-exit").disabled = !has || !shield || !hasPq || frozen;
  el("btn-send-owner").disabled = !has || frozen;
  const sendPk = el("btn-send-passkey");
  if (sendPk) {
    sendPk.classList.toggle("hidden", !pkEnabled);
    sendPk.disabled = !has || frozen || !pkEnabled;
  }
  el("btn-send-pq").disabled = !has || !shield || !hasPq || frozen;
  el("btn-exec-exit").disabled = !has || !shield || !hasPq || frozen;
  el("btn-swap-exec").disabled = !has || frozen || (state.lastQuote && (!state.lastQuote.testnetPoolAvailable || state.lastQuote.pegStatus !== "HEALTHY"));
  el("btn-enable-shield").disabled = !has || shield;
  el("btn-panic").disabled = !has || !shield || frozen;
  el("btn-duress").disabled = !has || !shield || frozen;
  el("btn-unfreeze").disabled = !has || !frozen || !hasPq;
  el("btn-save-pin").disabled = !has;
  el("btn-shamir").disabled = !has || !state.pqSeedHex;
  if (el("btn-rec-reveal")) el("btn-rec-reveal").disabled = !has;
  el("btn-pk-link-qr").disabled = !has || frozen || (shield && !hasPq);
  el("btn-pk-link-hybrid").disabled = !has || frozen || (shield && !hasPq);
  el("btn-pk-checkin").disabled = !has || frozen || !pkEnabled;
  el("btn-pk-verify").disabled = !has || !pkEnabled;
  el("btn-add-trusted").disabled = !has;
  el("btn-watchdog").disabled = !has;
  updateRecoveryPolicyHint();
}

function renderTokens(st) {
  const host = el("token-list");
  host.replaceChildren();
  const xlm = Number(st?.balance_xlm ?? st?.bal_xlm ?? 0) / 1e7;
  const usdc = Number(st?.balance_primary ?? st?.bal_primary ?? 0) / 1e7;
  const yld = Number(st?.yield_deployed ?? 0) / 1e7;
  const items = [
    { sym: "XLM", name: "Stellar Lumens", meta: "Native · Testnet", amount: xlm, sub: `≈ $${(xlm * state.oraclePrice).toFixed(2)}`, yieldTone: false },
    { sym: "USDC", name: "USD Coin", meta: `Circle SAC · ${state.pegStatus}`, amount: usdc, sub: `≈ $${usdc.toFixed(2)}`, yieldTone: false },
    { sym: "YLD", name: "Auto-Yield Vault", meta: "Auto-unwinds on Exit", amount: yld, sub: "+5.4% APY", yieldTone: true },
    ...state.customTokens.map((t) => ({ sym: t.symbol, name: t.symbol, meta: `${t.contract.slice(0, 8)}…${t.contract.slice(-4)}`, amount: null, sub: "SEP-41", yieldTone: false })),
  ];
  for (const it of items) {
    const row = document.createElement("div");
    row.className = "token-row";
    const left = document.createElement("div");
    left.className = "tok-left";
    const icon = makeTokenIcon(it.sym);
    const meta = document.createElement("div");
    meta.className = "tok-meta";
    const stg = document.createElement("strong");
    stg.textContent = it.name;
    const sm = document.createElement("small");
    sm.textContent = it.meta;
    meta.append(stg, sm);
    left.append(icon, meta);

    const right = document.createElement("div");
    right.className = "tok-right";
    if (it.amount === null) {
      const sp = document.createElement("span");
      sp.className = "tok-bal";
      sp.textContent = "Tracked";
      right.appendChild(sp);
    } else {
      right.appendChild(makeSplitAmount(it.amount, it.sym === "YLD" ? "XLM" : it.sym));
    }
    const rsm = document.createElement("span");
    rsm.className = it.yieldTone ? "tok-sub is-yield" : "tok-sub";
    rsm.textContent = it.sub;
    right.appendChild(rsm);
    row.append(left, right);
    host.appendChild(row);
  }
}

function renderStatus(st) {
  state.status = st;
  const dot = el("mode-dot");
  if (state.decoyMode) {
    setSplitBalance(el("bal-xlm"), 12.5, "XLM");
    el("bal-usd").textContent = `≈ $${(12.5 * state.oraclePrice).toFixed(2)} USD`;
    el("mode-pill").textContent = "STANDARD";
    el("mode-pill").className = "pill";
    if (dot) dot.className = "status-dot";
    el("phase-pill").textContent = "Active";
    el("phase-pill").classList.add("hidden");
    el("limit-txt").textContent = te("limit_none");
    el("limit-bar").style.width = "0%";
    const av = el("send-avail");
    if (av) av.textContent = "12.50 XLM";
    renderTokens({ balance_xlm: 125_000_000n, balance_primary: 0n, yield_deployed: 0n });
    updateButtons();
    return;
  }

  const shield = Number(st.mode) === 1;
  const frozen = Boolean(st.frozen);
  const duress = Boolean(st.duress);
  const pill = el("mode-pill");
  pill.textContent = duress ? "DURESS" : frozen ? "FROZEN" : shield ? "PQ SHIELD" : "STANDARD";
  pill.className = `pill ${frozen ? "frozen" : shield ? "shield" : ""}`;
  if (dot) dot.className = `status-dot ${frozen ? "frozen" : shield ? "shield" : ""}`;

  const phaseName = ["Active", "Veto", "Claimable", "Streaming"][Number(st.phase)] || "Active";
  el("phase-pill").textContent = phaseName;
  el("phase-pill").classList.toggle("hidden", phaseName === "Active");

  const xlmRaw = st.balance_xlm ?? st.bal_xlm ?? 0;
  const xlm = Number(xlmRaw) / 1e7;
  setSplitBalance(el("bal-xlm"), xlm, "XLM");
  el("bal-usd").textContent = `≈ $${(xlm * state.oraclePrice).toFixed(2)} USD · Oracle ${state.pegStatus}`;
  const av = el("send-avail");
  if (av) av.textContent = `${xlm.toFixed(2)} XLM`;

  const lim = Number(st.daily_limit || 0);
  const spent = Number(st.spent ?? st.spent_today ?? 0);
  if (!shield || lim === 0) {
    el("limit-txt").textContent = te("limit_none");
    el("limit-bar").style.width = "0%";
  } else {
    el("limit-txt").textContent = `${(spent / 1e7).toFixed(2)} / ${(lim / 1e7).toFixed(2)} XLM`;
    el("limit-bar").style.width = `${Math.min(100, (spent / lim) * 100)}%`;
  }

  if (state.walletId) {
    el("recv-cid").textContent = state.walletId;
    el("expert-link").href = `${EXPERT_BASE}/contract/${encodeURIComponent(state.walletId)}`;
    renderSafeQr(el("qr-box"), `web+stellar:pay?destination=${state.walletId}`);
  }
  renderTokens(st);
  updateButtons();
  updatePreflight();
}

async function refreshStatus() {
  if (!state.walletId) { updateButtons(); return; }
  try {
    const st = await simRead(state.walletId, "status");
    renderStatus(st);
    await syncBackgroundSession();
  } catch (e) {
    toast(e.message || "Could not read wallet status");
  }
}

function updatePreflight() {
  const to = el("send-to").value.trim();
  const amt = Number(el("send-amt").value || 0);
  const st = state.status;
  const title = el("pf-title");
  const detail = el("pf-detail");
  if (!to) { title.textContent = te("pf_ready"); title.className = "is-info"; detail.textContent = te("pf_hint"); return; }
  if (to.includes("*")) {
    title.textContent = `Federation lookup: ${to}`;
    title.className = "is-info";
    detail.textContent = "Will resolve via HTTPS SEP-2 Federation before signing.";
    return;
  }
  if (!/^[GC][A-Z2-7]{55}$/.test(to)) {
    title.textContent = "Invalid Stellar address";
    title.className = "is-warn";
    detail.textContent = "Address must start with G… or C… (56 chars) or user*domain.com.";
    return;
  }
  const label = resolveLabelForAddress(to);
  if (!st || Number(st.mode) === 0) {
    title.textContent = `Standard Mode · Send ${amt} XLM${label ? ` to ${label}` : ""}`;
    title.className = "is-ok";
    detail.textContent = "Enable Quantum Shield in Settings to enforce daily & unknown-recipient caps.";
    return;
  }
  const lim = Number(st.daily_limit || 0) / 1e7;
  const spent = Number(st.spent ?? st.spent_today ?? 0) / 1e7;
  const rem = Math.max(0, lim - spent);
  const untrusted = Number(st.untrusted_limit || 0) / 1e7;
  const trusted = state.trustedCache.has(to) || Boolean(label);
  if (st.frozen) {
    title.textContent = "BLOCKED · Wallet is Frozen / Duress Locked";
    title.className = "is-danger";
    detail.textContent = "Unlock with ML-DSA-44 inside Settings → Quantum Shield.";
  } else if (amt > rem) {
    title.textContent = `Exceeds daily cap (${rem.toFixed(2)} XLM left)`;
    title.className = "is-warn";
    detail.textContent = "Use 'PQ Vault Spend (ML-DSA-44)' to authorize above daily budget.";
  } else if (!trusted && untrusted > 0 && amt > untrusted) {
    title.textContent = `BLOCKED · Unknown recipient exceeds ${untrusted.toFixed(2)} XLM cap`;
    title.className = "is-danger";
    detail.textContent = "Add to Trusted Contacts in Settings → Address Book or reduce amount.";
  } else {
    title.textContent = trusted ? `Safe · Trusted ${label || to.slice(0, 6)} (${amt} XLM)` : `Valid · New address within cap (${amt} XLM)`;
    title.className = "is-ok";
    detail.textContent = `Remaining today: ${rem.toFixed(2)} / ${lim.toFixed(2)} XLM.`;
  }
}

async function guard(fn) {
  try { await fn(); } catch (e) { toast(e.message || String(e)); }
}

function formatActivityLabel(it) {
  if (it.amount) {
    const kind = String(it.type || "Transfer").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return `${kind} · ${Number(it.amount).toFixed(2)} ${it.asset || "XLM"}`;
  }
  const fn = String(it.fn || it.type || "Transaction");
  if (/InvokeContract/i.test(fn)) return "Smart Wallet Call";
  if (/UploadContractWasm/i.test(fn)) return "Upload Contract WASM";
  if (/CreateContract/i.test(fn)) return "Deploy Smart Wallet";
  const clean = fn.replace(/^(HostFunctionType)+/gi, "").replace(/_/g, " ").trim();
  return clean ? clean.replace(/\b\w/g, (c) => c.toUpperCase()) : "On-Chain Action";
}

// Persistent On-Chain Activity Feed (Adena History Cards + Loading Skeleton)
async function refreshActivity() {
  const ul = el("activity-list");
  ul.replaceChildren();
  for (let i = 0; i < 2; i += 1) {
    const sk = document.createElement("li");
    sk.className = "skel skel-row";
    ul.appendChild(sk);
  }
  const rows = [];
  for (const s of state.sessionTxs) rows.push({ title: s.label, hash: s.hash, ok: true, sub: "Just now · Session" });
  if (state.ownerPub && !state.decoyMode) {
    try {
      const r = await fetch(`${API_BASE}/api/history?account=${encodeURIComponent(state.ownerPub)}&limit=12`);
      const d = await r.json();
      if (d.ok && Array.isArray(d.items)) {
        for (const it of d.items) {
          if (rows.some((x) => x.hash === it.hash)) continue;
          rows.push({ title: formatActivityLabel(it), hash: it.hash, ok: it.successful, sub: (it.createdAt || "").slice(0, 16).replace("T", " ") });
        }
      }
    } catch {}
  }
  ul.replaceChildren();
  if (!rows.length) {
    const li = document.createElement("li");
    li.className = "empty-state";
    const sp = document.createElement("span");
    sp.className = "muted";
    sp.textContent = te("act_empty");
    li.appendChild(sp);
    ul.appendChild(li);
    return;
  }
  for (const item of rows.slice(0, 15)) {
    const li = document.createElement("li");
    li.className = "act-item";
    const left = document.createElement("div");
    left.className = "act-left";
    const badge = document.createElement("div");
    badge.className = `act-badge ${item.ok ? "ok" : "err"}`;
    badge.appendChild(makeSvg(item.ok ? ["M5 13l4 4L19 7"] : ["M18 6L6 18", "M6 6l12 12"], 15));
    const meta = document.createElement("div");
    meta.className = "act-meta";
    const st = document.createElement("strong");
    st.textContent = item.title;
    const sm = document.createElement("small");
    sm.textContent = item.sub || "Stellar Testnet";
    meta.append(st, sm);
    left.append(badge, meta);

    const a = document.createElement("a");
    a.className = "act-link";
    a.href = `${EXPERT_BASE}/tx/${encodeURIComponent(item.hash)}`;
    a.target = "_blank";
    a.rel = "noreferrer";
    a.textContent = `${item.hash.slice(0, 6)}… ↗`;
    li.append(left, a);
    ul.appendChild(li);
  }
}

// Address Book UI
function renderContacts() {
  const ul = el("contact-list");
  ul.replaceChildren();
  const list = loadAddressBook();
  if (!list.length) {
    const li = document.createElement("li");
    const sp = document.createElement("span"); sp.className = "muted"; sp.textContent = "No named contacts saved yet.";
    li.appendChild(sp); ul.appendChild(li); return;
  }
  for (const c of list) {
    const li = document.createElement("li");
    const left = document.createElement("div");
    const st = document.createElement("strong"); st.className = "list-title"; st.textContent = c.label;
    const sm = document.createElement("small"); sm.className = "mono list-sub"; sm.textContent = `${c.address.slice(0, 8)}…${c.address.slice(-6)}`;
    left.append(st, sm);
    const rm = document.createElement("button"); rm.type = "button"; rm.className = "btn danger sm"; rm.textContent = "×";
    rm.addEventListener("click", () => { removeAddressBookEntry(c.address); renderContacts(); });
    li.append(left, rm);
    ul.appendChild(li);
  }
}

function renderSendContactChips() {
  const host = el("send-contact-chips");
  host.replaceChildren();
  for (const c of loadAddressBook().slice(0, 4)) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn ghost sm"; b.textContent = c.label;
    b.addEventListener("click", () => { el("send-to").value = c.address; updatePreflight(); });
    host.appendChild(b);
  }
}

function renderAccountsList() {
  const ul = el("accounts-list");
  ul.replaceChildren();
  if (!state.accounts.length) {
    const li = document.createElement("li");
    const sp = document.createElement("span"); sp.className = "muted"; sp.textContent = "No accounts loaded yet.";
    li.appendChild(sp); ul.appendChild(li); return;
  }
  for (const acc of state.accounts) {
    const li = document.createElement("li");
    const left = document.createElement("div");
    const st = document.createElement("strong"); st.className = "list-title";
    st.textContent = `${acc.name || "Wallet"}${acc.walletId === state.walletId ? " (Active)" : ""}`;
    const sm = document.createElement("small"); sm.className = "mono list-sub"; sm.textContent = `${acc.walletId.slice(0, 10)}…${acc.walletId.slice(-6)}`;
    left.append(st, sm);
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "btn xs " + (acc.walletId === state.walletId ? "ok" : "ghost");
    btn.textContent = acc.walletId === state.walletId ? "Active" : "Switch";
    btn.addEventListener("click", async () => {
      applyAccount(acc);
      await refreshStatus();
      showView("home");
      toast(`Switched to ${acc.name}`);
    });
    li.append(left, btn);
    ul.appendChild(li);
  }
}

function syncSwapMetaUi() {
  const from = el("swap-from")?.value || "XLM";
  const to = el("swap-to")?.value || "USDC";
  const fDot = el("swap-from-dot");
  const tDot = el("swap-to-dot");
  if (fDot) fDot.className = `swap-tok-dot ${from.toLowerCase()}`;
  if (tDot) tDot.className = `swap-tok-dot ${to.toLowerCase()}`;
  const xlm = Number(state.status?.balance_xlm ?? state.status?.bal_xlm ?? 0) / 1e7;
  const usdc = Number(state.status?.balance_primary ?? state.status?.bal_primary ?? 0) / 1e7;
  const fromBal = from === "XLM" ? xlm : from === "USDC" ? usdc : 0;
  const balEl = el("swap-from-bal");
  if (balEl) balEl.textContent = `Bal: ${fromBal.toFixed(2)} ${from}`;
  const amt = Number(el("swap-amt")?.value || 0);
  const px = from === "XLM" ? state.oraclePrice : from === "USDC" ? state.usdcUsd : state.eurcUsd;
  const payUsd = el("swap-pay-usd");
  if (payUsd) payUsd.textContent = `≈ $${(amt * px).toFixed(2)}`;
}

// Oracle + Live Bidirectional Horizon DEX Quote
async function refreshOracleAndQuote() {
  syncSwapMetaUi();
  try {
    const o = await (await fetch(`${API_BASE}/api/oracle/prices`)).json();
    if (o.ok) {
      state.oraclePrice = o.xlmUsd;
      state.usdcUsd = o.usdcUsd || 1.0;
      state.eurcUsd = o.eurcUsd || 1.085;
      state.pegStatus = o.pegStatus;
      if (state.status) renderStatus(state.status);
    }
    const from = el("swap-from")?.value || "XLM";
    const to = el("swap-to")?.value || "USDC";
    if (from === to) return;
    const amt = Math.max(0.1, Number(el("swap-amt")?.value || 10));
    syncSwapMetaUi();
    const url = `${API_BASE}/api/dex/quote?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&amount=${encodeURIComponent(amt)}&slippageBps=${state.swapSlippageBps}`;
    const q = await (await fetch(url)).json();
    if (q.ok) {
      state.lastQuote = q;
      const outEl = el("swap-out-num");
      if (outEl) outEl.textContent = Number(q.estimatedOut).toFixed(4);
      const toPx = to === "XLM" ? state.oraclePrice : to === "USDC" ? state.usdcUsd : state.eurcUsd;
      const rUsd = el("swap-recv-usd");
      if (rUsd) rUsd.textContent = `≈ $${(Number(q.estimatedOut) * toPx).toFixed(2)}`;
      const minEl = el("swap-min-out");
      if (minEl) minEl.textContent = `Min: ${q.minOut} ${q.to}`;
      el("swap-quote-title").textContent = `1 ${q.from} ≈ ${Number(q.rate).toFixed(4)} ${q.to}`;
      const det = el("swap-quote-detail");
      det.textContent = q.testnetPoolAvailable ? `${q.pegStatus} · Fee 0.0001 XLM` : "No Testnet DEX Pool (use XLM ⇄ USDC)";
      det.className = q.testnetPoolAvailable && q.pegStatus === "HEALTHY" ? "is-ok" : "is-warn";
      const dexPill = el("swap-dex-pill");
      if (dexPill) {
        dexPill.textContent = q.testnetPoolAvailable ? "Horizon DEX" : "No Testnet Pool";
        dexPill.className = `dex-pill ${q.testnetPoolAvailable ? "" : "is-warn"}`.trim();
      }
      const routeTag = el("swap-route-tag");
      if (routeTag) routeTag.textContent = q.testnetPoolAvailable ? "Strict-Send Live" : "Oracle Ref Only";
      updateButtons();
    }
  } catch {}
}

// Mobile Phone & CTAP2 Hybrid Passkey Bridge Modal
function requestMobilePasskey({ action, challengeHex, summary, openHybridImmediately = false }) {
  return new Promise(async (resolve, reject) => {
    const bd = el("pk-modal");
    const statusTxt = el("pkm-status-txt");
    const openBtn = el("pkm-open-hybrid");
    const cancelBtn = el("pkm-cancel");
    let stopped = false;
    let pollTimer = null;
    let sid = "";

    const cleanup = () => {
      stopped = true;
      if (pollTimer) clearInterval(pollTimer);
      bd.classList.add("hidden");
      cancelBtn.removeEventListener("click", onCancel);
      openBtn.removeEventListener("click", onOpenHybrid);
      window.removeEventListener("keydown", onKey);
    };
    const onCancel = async () => {
      cleanup();
      if (sid) fetch(`${API_BASE}/api/passkey-bridge/${encodeURIComponent(sid)}/cancel`, { method: "POST" }).catch(() => {});
      reject(new Error("Passkey verification cancelled"));
    };
    const onKey = (ev) => { if (ev.key === "Escape") onCancel(); };
    let hybridUrl = "";
    const onOpenHybrid = () => {
      if (hybridUrl) chrome.tabs.create({ url: hybridUrl });
    };

    try {
      const r = await fetch(`${API_BASE}/api/passkey-bridge/create`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          walletId: state.walletId,
          challengeHex,
          credIdHex: state.passkeyCredId || "",
          label: state.name || "Bell Wallet",
          summary,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || "Could not start Passkey session");
      sid = d.sid;
      hybridUrl = `${d.url}&hybrid=1`;

      const titles = {
        register: "Link Mobile Phone Passkey",
        checkin: "Mobile 0-Gas Check-In",
        send: "Approve 0-Gas Send on Phone",
        verify: "Verify Phone Biometrics",
      };
      el("pkm-title").textContent = titles[action] || "Mobile Passkey";
      el("pkm-badge").textContent = action === "register" ? "NEW PASSKEY · QR" : "MOBILE 2FA · P-256";
      renderSafeQr(el("pkm-qr"), d.url);
      statusTxt.textContent = "Scan QR on iPhone/Android & confirm Face ID…";
      bd.classList.remove("hidden");

      cancelBtn.addEventListener("click", onCancel);
      openBtn.addEventListener("click", onOpenHybrid);
      window.addEventListener("keydown", onKey);
      if (openHybridImmediately) onOpenHybrid();

      pollTimer = setInterval(async () => {
        if (stopped) return;
        try {
          const pr = await fetch(`${API_BASE}/api/passkey-bridge/${encodeURIComponent(sid)}`);
          const pd = await pr.json().catch(() => ({}));
          if (!pr.ok || pd.status === "expired") {
            cleanup();
            reject(new Error("Passkey QR session expired — please try again."));
            return;
          }
          if (pd.status === "rejected") {
            cleanup();
            reject(new Error("Cancelled on mobile device."));
            return;
          }
          if (pd.status === "completed" && pd.result) {
            cleanup();
            resolve(pd.result);
            return;
          }
          const leftSec = Math.max(0, Math.ceil((Number(pd.expiresAt || 0) - Date.now()) / 1000));
          statusTxt.textContent = `Waiting for phone approval… (${leftSec}s)`;
        } catch {}
      }, 1200);
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}

// Actions
const openOnboarding = () => chrome.runtime.sendMessage({ type: "EXT_OPEN_ONBOARDING" });
el("btn-start-onboarding").addEventListener("click", openOnboarding);
el("btn-lock-onboard").addEventListener("click", openOnboarding);
el("btn-add-account").addEventListener("click", openOnboarding);
el("btn-acc-pill").addEventListener("click", () => showView(state.walletId ? "set-accounts" : "home"));
el("btn-mode-jump")?.addEventListener("click", () => showView(state.walletId ? "set-shield" : "home"));
el("btn-pk-jump")?.addEventListener("click", () => showView(state.walletId ? "set-passkey" : "home"));
el("btn-copy-quick")?.addEventListener("click", async () => {
  if (!state.walletId) return;
  await navigator.clipboard.writeText(state.walletId);
  toast(te("copied"));
});
el("btn-qr-quick")?.addEventListener("click", () => { if (state.walletId) showView("recv"); });
el("btn-send-max")?.addEventListener("click", () => {
  const xlmRaw = state.status?.balance_xlm ?? state.status?.bal_xlm ?? 0;
  const maxVal = Math.max(0, Math.floor((Number(xlmRaw) / 1e7) * 100) / 100);
  el("send-amt").value = String(maxVal);
  updatePreflight();
});
el("menu-open-full").addEventListener("click", () => chrome.tabs.create({ url: FULL_APP_URL }));

el("qa-send").addEventListener("click", () => showView("send"));
el("qa-recv").addEventListener("click", () => showView("recv"));
el("qa-swap").addEventListener("click", () => showView("swap"));
el("qa-exit").addEventListener("click", () => showView("exit"));

document.querySelectorAll("[data-dock]").forEach((b) => b.addEventListener("click", () => showView(b.dataset.dock)));
document.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => showView(b.dataset.nav)));

el("btn-copy-cid").addEventListener("click", async () => { await navigator.clipboard.writeText(state.walletId); toast(te("copied")); });
el("btn-copy-pub").addEventListener("click", async () => { await navigator.clipboard.writeText(state.ownerPub); toast(te("copied")); });
el("btn-faucet").addEventListener("click", () => guard(async () => {
  await authorizeTx({
    badge: "DEPOSIT · SMART WALLET",
    title: "Deposit +10 XLM into Smart Wallet",
    rows: [
      ["From Owner", `${state.ownerPub.slice(0, 8)}…${state.ownerPub.slice(-6)}`],
      ["To Smart Wallet", `${state.walletId.slice(0, 8)}…${state.walletId.slice(-6)}`],
      ["Amount", "+10.00 XLM (Testnet)"],
    ],
    skipPasskey: true,
    requirePasscode: false,
    okLabel: "Deposit +10 XLM",
  });
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(100_000_000n))], "Deposit +10 XLM");
  await refreshStatus();
}));
function openModal({ title, desc = "", label1, type1 = "password", ph1 = "", val1 = "", label2 = "", type2 = "text", ph2 = "", val2 = "", okLabel = "Confirm" }) {
  return new Promise((resolve) => {
    const bd = el("ext-modal");
    const form = el("modal-form");
    const in1 = el("modal-in1");
    const in2 = el("modal-in2");
    el("modal-title").textContent = title;
    el("modal-desc").textContent = desc;
    el("modal-desc").classList.toggle("hidden", !desc);
    el("modal-lbl1").textContent = label1;
    in1.type = type1; in1.placeholder = ph1; in1.value = val1;
    el("modal-f2").classList.toggle("hidden", !label2);
    if (label2) { el("modal-lbl2").textContent = label2; in2.type = type2; in2.placeholder = ph2; in2.value = val2; }
    el("modal-ok").textContent = okLabel;
    bd.classList.remove("hidden");
    setTimeout(() => in1.focus(), 20);

    const done = (val) => {
      bd.classList.add("hidden");
      form.removeEventListener("submit", onSubmit);
      el("modal-cancel").removeEventListener("click", onCancel);
      window.removeEventListener("keydown", onKey);
      in1.value = ""; in2.value = "";
      resolve(val);
    };
    const onSubmit = (ev) => { ev.preventDefault(); done(label2 ? [in1.value, in2.value] : in1.value); };
    const onCancel = () => done(null);
    const onKey = (ev) => { if (ev.key === "Escape") done(null); };
    form.addEventListener("submit", onSubmit);
    el("modal-cancel").addEventListener("click", onCancel);
    window.addEventListener("keydown", onKey);
  });
}

el("btn-add-token").addEventListener("click", async () => {
  const res = await openModal({
    title: "Add Custom SEP-41 Token",
    desc: "Track any Stellar Soroban token contract inside Assets & Yield.",
    label1: "Token Contract ID (C…)",
    type1: "text",
    ph1: "C…",
    label2: "Token Symbol",
    type2: "text",
    ph2: "e.g. EURC, BENJI",
    val2: "TOKEN",
    okLabel: "Add Token",
  });
  if (!res) return;
  const [rawContract, rawSym] = res;
  const contract = String(rawContract || "").trim();
  if (!/^C[A-Z2-7]{55}$/.test(contract)) return toast("Invalid Contract ID (must start with C)");
  const symbol = (String(rawSym || "TOKEN").trim() || "TOKEN").slice(0, 8).toUpperCase();
  state.customTokens.push({ contract, symbol });
  await chrome.storage.local.set({ customTokens: state.customTokens });
  if (state.status) renderTokens(state.status);
  toast(`Added ${symbol}`);
});

function getActiveSecurityPolicy() {
  const st = state.status;
  const pkEnabled = Boolean(st && st.passkey_enabled);
  const shield = Boolean(st && Number(st.mode) === 1);
  if (pkEnabled && shield) {
    return {
      pkEnabled,
      shield,
      cls: "is-pk",
      title: "Mobile Passkey + Quantum Shield (ML-DSA-44)",
      desc: "Protected by hardware phone biometrics (secp256r1) and NIST FIPS 204 post-quantum vault rules.",
    };
  }
  if (pkEnabled) {
    return {
      pkEnabled,
      shield,
      cls: "is-pk",
      title: "Mobile Passkey Biometric Auth",
      desc: "Requires Face ID / Fingerprint approval from your linked phone before broadcasting.",
    };
  }
  if (shield) {
    return {
      pkEnabled,
      shield,
      cls: "",
      title: "Quantum Shield (ML-DSA-44 + Passcode)",
      desc: "Requires your local Wallet Passcode and post-quantum signature enforcement.",
    };
  }
  return {
    pkEnabled,
    shield,
    cls: "",
    title: "Standard Mode · Passcode Verification",
    desc: "Confirm transaction details and verify your Wallet Passcode before signing.",
  };
}

// Unified Policy-Aware Transaction Review & Security Auth Gate
async function authorizeTx({
  badge = "CONFIRM TX",
  title = "Confirm Transaction",
  rows = [],
  danger = false,
  skipPasskey = false,
  passkeyOnlyOk = false,
  requirePasscode = true,
  passkeyAction = "verify",
  passkeyChallengeHex = "",
  passkeySummary = "",
  okLabel = "",
} = {}) {
  const pol = getActiveSecurityPolicy();
  const hasVault = await hasPinVault();
  const needPasskey = Boolean(pol.pkEnabled && !skipPasskey);
  const needPasscode = Boolean(hasVault && requirePasscode && !(needPasskey && passkeyOnlyOk && !danger && !pol.shield));

  const confirmed = await new Promise((resolve) => {
    const bd = el("tx-auth-modal");
    const form = el("txa-form");
    const passWrap = el("txa-pass-wrap");
    const passIn = el("txa-pass");
    const errEl = el("txa-err");
    const okBtn = el("txa-ok");
    const cancelBtn = el("txa-cancel");

    el("txa-badge").textContent = badge;
    el("txa-title").textContent = title;
    const rowsHost = el("txa-rows");
    rowsHost.replaceChildren();
    for (const [k, v] of rows) {
      const r = document.createElement("div");
      r.className = "txa-row";
      const sp = document.createElement("span");
      sp.textContent = k;
      const st = document.createElement("strong");
      st.textContent = String(v);
      r.append(sp, st);
      rowsHost.appendChild(r);
    }

    const polBox = el("txa-policy");
    polBox.className = `txa-policy ${danger ? "is-danger" : pol.cls}`.trim();
    el("txa-pol-title").textContent = pol.title;
    if (needPasskey && needPasscode) {
      el("txa-pol-desc").textContent = "Step 1: Verify Wallet Passcode here · Step 2: Approve with Mobile Phone Passkey (Face ID / Fingerprint).";
    } else if (needPasskey) {
      el("txa-pol-desc").textContent = "Next step opens Mobile Passkey QR / Bluetooth Hybrid for Face ID / Fingerprint confirmation.";
    } else if (needPasscode) {
      el("txa-pol-desc").textContent = pol.desc;
    } else {
      el("txa-pol-desc").textContent = "Review every detail carefully before signing on Stellar Testnet.";
    }

    passWrap.classList.toggle("hidden", !needPasscode);
    passIn.value = "";
    errEl.textContent = "";
    errEl.classList.add("hidden");
    okBtn.textContent = okLabel || (needPasskey ? "Verify on Phone" : "Confirm & Sign");
    okBtn.disabled = false;
    bd.classList.remove("hidden");
    if (needPasscode) setTimeout(() => passIn.focus(), 30);

    const cleanup = () => {
      bd.classList.add("hidden");
      form.removeEventListener("submit", onSubmit);
      cancelBtn.removeEventListener("click", onCancel);
      window.removeEventListener("keydown", onKey);
      passIn.value = "";
    };
    const onCancel = () => { cleanup(); resolve(false); };
    const onKey = (ev) => { if (ev.key === "Escape") onCancel(); };
    const onSubmit = async (ev) => {
      ev.preventDefault();
      if (needPasscode) {
        const entered = passIn.value.trim();
        if (!entered) {
          errEl.textContent = "Please enter your Wallet Passcode.";
          errEl.classList.remove("hidden");
          passIn.focus();
          return;
        }
        okBtn.disabled = true;
        errEl.classList.add("hidden");
        let valid = false;
        if (sessionPasscode && entered === sessionPasscode) {
          valid = true;
        } else {
          valid = await verifyPinVaultPasscode(entered);
          if (valid) sessionPasscode = entered;
        }
        if (!valid) {
          okBtn.disabled = false;
          errEl.textContent = "Incorrect passcode — transaction blocked.";
          errEl.classList.remove("hidden");
          passIn.select();
          return;
        }
      }
      cleanup();
      resolve(true);
    };
    form.addEventListener("submit", onSubmit);
    cancelBtn.addEventListener("click", onCancel);
    window.addEventListener("keydown", onKey);
  });

  if (!confirmed) throw new Error("Transaction cancelled");

  let passkeyProof = null;
  if (needPasskey) {
    const chHex = passkeyChallengeHex || toHex(await sha256(enc.encode(`bell-auth:${state.walletId}:${title}:${Date.now()}`)));
    passkeyProof = await requestMobilePasskey({
      action: passkeyAction,
      challengeHex: chHex,
      summary: passkeySummary || title,
    });
  }
  return { policy: pol, passkeyProof };
}

// Recovery Phrase & Secret Keys View (Auto-hides after 30s or on tab switch)
let recCountdown = null;
function hideRecoverySecrets() {
  if (recCountdown) { clearInterval(recCountdown); recCountdown = null; }
  const locked = el("rec-locked");
  const revealed = el("rec-revealed");
  if (locked) locked.classList.remove("hidden");
  if (revealed) revealed.classList.add("hidden");
  if (el("rec-seed-grid")) el("rec-seed-grid").replaceChildren();
  if (el("rec-owner-sk")) el("rec-owner-sk").textContent = "—";
  if (el("rec-contract-id")) el("rec-contract-id").textContent = "—";
  if (el("rec-pq-seed")) el("rec-pq-seed").textContent = "—";
}

function updateRecoveryPolicyHint() {
  const t = el("rec-pol-title");
  const d = el("rec-pol-desc");
  if (!t || !d) return;
  const pol = getActiveSecurityPolicy();
  t.textContent = pol.title;
  d.textContent = pol.pkEnabled
    ? "Requires Wallet Passcode + Mobile Phone Passkey (Face ID / Fingerprint) before revealing secrets."
    : "Requires your local Wallet Passcode to reveal recovery secrets (auto-hides after 30s).";
}

function revealRecoverySecretsUi() {
  el("rec-locked").classList.add("hidden");
  el("rec-revealed").classList.remove("hidden");
  const hasSeed = Boolean(state.mnemonic && state.mnemonic.split(/\s+/).length >= 12);
  el("rec-seed-wrap").classList.toggle("hidden", !hasSeed);
  el("rec-legacy-note").classList.toggle("hidden", hasSeed);

  if (hasSeed) {
    const grid = el("rec-seed-grid");
    grid.replaceChildren();
    state.mnemonic.split(/\s+/).forEach((word, idx) => {
      const cell = document.createElement("div");
      cell.className = "seed-word";
      const num = document.createElement("i");
      num.textContent = String(idx + 1);
      const txt = document.createElement("span");
      txt.textContent = word;
      cell.append(num, txt);
      grid.appendChild(cell);
    });
  }

  el("rec-owner-sk").textContent = state.ownerSecret || "—";
  el("rec-contract-id").textContent = state.walletId || "—";
  const hasPqSeed = Boolean(state.pqSeedHex);
  el("rec-pq-wrap").classList.toggle("hidden", !hasPqSeed);
  if (hasPqSeed) el("rec-pq-seed").textContent = state.pqSeedHex;

  let left = 30;
  el("rec-timer").textContent = `${left}s`;
  if (recCountdown) clearInterval(recCountdown);
  recCountdown = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      hideRecoverySecrets();
      toast("Recovery secrets auto-hidden for safety");
    } else if (el("rec-timer")) {
      el("rec-timer").textContent = `${left}s`;
    }
  }, 1000);
}

el("btn-send-owner").addEventListener("click", () => guard(async () => {
  const to = await resolveInputAddress(el("send-to").value);
  const amtNum = Number(el("send-amt").value || 0);
  const amt = BigInt(Math.round(amtNum * 1e7));
  if (amt <= 0n) throw new Error("Amount must be > 0");
  const st = await simRead(state.walletId, "status");
  state.status = st;
  const availXlm = Number(st.balance_xlm ?? 0) / 1e7;
  if (amtNum > availXlm) throw new Error(`Insufficient Smart Wallet balance (${availXlm.toFixed(2)} XLM available)`);
  const label = resolveLabelForAddress(to);
  const pkEnabled = Boolean(st.passkey_enabled);

  if (pkEnabled) {
    const payload = concatBytes(new Uint8Array([ASSET_XLM]), i128be(amt), enc.encode(to));
    const msg = await walletMsg(state.walletId, ACT_PASSKEY_SEND, BigInt(st.passkey_nonce || 0), payload);
    const chHex = toHex(await sha256(msg));
    const { passkeyProof } = await authorizeTx({
      badge: "0-GAS PASSKEY SEND",
      title: `Send ${amtNum.toFixed(2)} XLM`,
      rows: [
        ["Recipient", label ? `${label} (${to.slice(0, 6)}…${to.slice(-4)})` : `${to.slice(0, 8)}…${to.slice(-6)}`],
        ["Amount", `${amtNum.toFixed(2)} XLM`],
        ["Network Fee", "0 XLM (Sponsored WebAuthn)"],
        ["Auth Channel", "Mobile Passkey (secp256r1)"],
      ],
      passkeyOnlyOk: true,
      passkeyAction: "send",
      passkeyChallengeHex: chHex,
      passkeySummary: `Send ${amtNum.toFixed(2)} XLM to ${label || to.slice(0, 6) + "…"} (0 XLM Gas)`,
    });
    const r = await fetch(`${API_BASE}/api/wallet/send-passkey-webauthn`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        walletId: state.walletId,
        to,
        asset: ASSET_XLM,
        amount: amt.toString(),
        authDataHex: passkeyProof.authDataHex,
        clientDataJsonHex: passkeyProof.clientDataJsonHex,
        sigHex: passkeyProof.sigHex,
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || "Gasless Passkey send failed");
    if (d.hash) state.sessionTxs.unshift({ label: `Mobile Passkey Send ${amtNum.toFixed(2)} XLM`, hash: d.hash, ts: new Date().toISOString() });
    toast(`✓ 0-Gas Passkey Send via ${passkeyProof.deviceLabel || "Phone"}!`);
  } else {
    await authorizeTx({
      badge: "SMART WALLET SEND",
      title: `Send ${amtNum.toFixed(2)} XLM`,
      rows: [
        ["Recipient", label ? `${label} (${to.slice(0, 6)}…${to.slice(-4)})` : `${to.slice(0, 8)}…${to.slice(-6)}`],
        ["Amount", `${amtNum.toFixed(2)} XLM`],
        ["Smart Wallet", `${state.walletId.slice(0, 8)}…${state.walletId.slice(-6)}`],
        ["Est. Fee", "~0.001 XLM"],
      ],
    });
    const kp = sdk().Keypair.fromSecret(state.ownerSecret);
    await submitTx(kp, [new (sdk().Contract)(state.walletId).call("send", scAddr(to), scU32(ASSET_XLM), scI128(amt))], `Send ${amtNum.toFixed(2)} XLM`);
  }
  await refreshStatus();
  showView("home");
}));

el("btn-send-passkey")?.addEventListener("click", () => guard(async () => {
  const to = await resolveInputAddress(el("send-to").value);
  const amtNum = Number(el("send-amt").value || 0);
  const amt = BigInt(Math.round(amtNum * 1e7));
  if (amt <= 0n) throw new Error("Amount must be > 0");
  const st = await simRead(state.walletId, "status");
  state.status = st;
  const availXlm = Number(st.balance_xlm ?? 0) / 1e7;
  if (amtNum > availXlm) throw new Error(`Insufficient Smart Wallet balance (${availXlm.toFixed(2)} XLM available)`);
  const label = resolveLabelForAddress(to);
  const payload = concatBytes(new Uint8Array([ASSET_XLM]), i128be(amt), enc.encode(to));
  const msg = await walletMsg(state.walletId, ACT_PASSKEY_SEND, BigInt(st.passkey_nonce || 0), payload);
  const chHex = toHex(await sha256(msg));
  const { passkeyProof } = await authorizeTx({
    badge: "0-GAS PASSKEY SEND",
    title: `Send ${amtNum.toFixed(2)} XLM`,
    rows: [
      ["Recipient", label ? `${label} (${to.slice(0, 6)}…${to.slice(-4)})` : `${to.slice(0, 8)}…${to.slice(-6)}`],
      ["Amount", `${amtNum.toFixed(2)} XLM`],
      ["Network Fee", "0 XLM (Sponsored WebAuthn)"],
    ],
    passkeyOnlyOk: true,
    passkeyAction: "send",
    passkeyChallengeHex: chHex,
    passkeySummary: `Send ${amtNum.toFixed(2)} XLM to ${label || to.slice(0, 6) + "…"} (0 XLM Gas)`,
  });
  const r = await fetch(`${API_BASE}/api/wallet/send-passkey-webauthn`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      walletId: state.walletId,
      to,
      asset: ASSET_XLM,
      amount: amt.toString(),
      authDataHex: passkeyProof.authDataHex,
      clientDataJsonHex: passkeyProof.clientDataJsonHex,
      sigHex: passkeyProof.sigHex,
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || "Gasless Passkey send failed");
  if (d.hash) state.sessionTxs.unshift({ label: `Mobile Passkey Send ${amtNum.toFixed(2)} XLM`, hash: d.hash, ts: new Date().toISOString() });
  toast(`✓ 0-Gas Passkey Send via ${passkeyProof.deviceLabel || "Phone"}!`);
  await refreshStatus();
  showView("home");
}));

el("btn-send-pq").addEventListener("click", () => guard(async () => {
  const to = await resolveInputAddress(el("send-to").value);
  const amtNum = Number(el("send-amt").value || 0);
  const amt = BigInt(Math.round(amtNum * 1e7));
  if (amt <= 0n) throw new Error("Amount must be > 0");
  const st = await simRead(state.walletId, "status");
  state.status = st;
  const label = resolveLabelForAddress(to);
  await authorizeTx({
    badge: "PQ VAULT SPEND · ML-DSA-44",
    title: `PQ Vault Spend ${amtNum.toFixed(2)} XLM`,
    rows: [
      ["Recipient", label ? `${label} (${to.slice(0, 6)}…${to.slice(-4)})` : `${to.slice(0, 8)}…${to.slice(-6)}`],
      ["Amount", `${amtNum.toFixed(2)} XLM (Bypasses Daily Cap)`],
      ["Signature", "NIST FIPS 204 ML-DSA-44 (2,420 B)"],
    ],
    requirePasscode: true,
    passkeySummary: `Authorize PQ Vault Spend ${amtNum.toFixed(2)} XLM to ${label || to.slice(0, 6) + "…"}`,
  });
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  const nonce = BigInt(st.nonce);
  const payload = concatBytes(new Uint8Array([ASSET_XLM]), i128be(amt), enc.encode(to));
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SEND_PQ, nonce, payload), fromHex(state.pqSkHex), { context: CONTEXT_BYTES });
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("send_pq", scAddr(to), scU32(ASSET_XLM), scI128(amt), scBytes(sig))], `PQ Spend ${amtNum.toFixed(2)} XLM`);
  await refreshStatus();
  showView("home");
}));

el("btn-exec-exit").addEventListener("click", () => guard(async () => {
  const to = await resolveInputAddress(el("exit-to").value);
  const st = await simRead(state.walletId, "status");
  state.status = st;
  const xlm = Number(st.balance_xlm ?? 0) / 1e7;
  const usdc = Number(st.balance_primary ?? 0) / 1e7;
  await authorizeTx({
    badge: "2FA FAST EXIT · 100%",
    title: "Confirm 100% Full-Exit",
    danger: true,
    rows: [
      ["Destination", `${to.slice(0, 8)}…${to.slice(-6)}`],
      ["Full Balance", `${xlm.toFixed(2)} XLM + ${usdc.toFixed(2)} USDC`],
      ["Authorization", "Owner + ML-DSA-44 2FA"],
    ],
    requirePasscode: true,
    passkeySummary: `Confirm 100% Fast Exit (${xlm.toFixed(2)} XLM) to ${to.slice(0, 6)}…`,
    okLabel: "Authorize 100% Exit",
  });
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  const nonce = BigInt(st.nonce);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_INSTANT_EXIT, nonce, enc.encode(to)), fromHex(state.pqSkHex), { context: CONTEXT_BYTES });
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("instant_exit_all", scAddr(to), scBytes(sig))], "⚡ Instant 100% Exit (2FA)");
  await refreshStatus();
  showView("home");
}));

el("btn-swap-quote").addEventListener("click", refreshOracleAndQuote);
el("swap-from").addEventListener("change", () => {
  if (el("swap-from").value === el("swap-to").value) {
    el("swap-to").value = el("swap-from").value === "XLM" ? "USDC" : "XLM";
  }
  refreshOracleAndQuote();
});
el("swap-to").addEventListener("change", () => {
  if (el("swap-to").value === el("swap-from").value) {
    el("swap-from").value = el("swap-to").value === "XLM" ? "USDC" : "XLM";
  }
  refreshOracleAndQuote();
});
el("btn-swap-flip").addEventListener("click", () => {
  const btn = el("btn-swap-flip");
  btn.classList.toggle("flipped");
  const prevFrom = el("swap-from").value;
  el("swap-from").value = el("swap-to").value;
  el("swap-to").value = prevFrom;
  refreshOracleAndQuote();
});
document.querySelectorAll("[data-swap-pct]").forEach((b) => {
  b.addEventListener("click", () => {
    const pct = Number(b.dataset.swapPct || 100);
    const from = el("swap-from").value;
    const raw = from === "XLM"
      ? Number(state.status?.balance_xlm ?? state.status?.bal_xlm ?? 0) / 1e7
      : from === "USDC" ? Number(state.status?.balance_primary ?? state.status?.bal_primary ?? 0) / 1e7 : 0;
    const chosen = Math.min(raw, Math.floor((raw * (pct / 100)) * 100) / 100);
    if (raw > 0) el("swap-amt").value = String(chosen > 0 ? chosen : Number(raw.toFixed(4)));
    refreshOracleAndQuote();
  });
});
document.querySelectorAll("[data-slip]").forEach((b) => {
  b.addEventListener("click", () => {
    state.swapSlippageBps = Number(b.dataset.slip || 100);
    document.querySelectorAll("[data-slip]").forEach((x) => x.classList.toggle("active", x === b));
    refreshOracleAndQuote();
  });
});
el("swap-amt").addEventListener("input", refreshOracleAndQuote);

el("btn-swap-exec").addEventListener("click", () => guard(async () => {
  const from = el("swap-from").value;
  const to = el("swap-to").value;
  const amt = Number(el("swap-amt").value || 0);
  if (!Number.isFinite(amt) || amt <= 0) throw new Error("Enter a valid swap amount > 0");
  if (!((from === "XLM" && to === "USDC") || (from === "USDC" && to === "XLM"))) {
    throw new Error(`Pair ${from} → ${to} has no active Testnet DEX pool yet. Use XLM ⇄ USDC.`);
  }

  // 1. Verify live Smart Wallet Contract balance so displayed balance ALWAYS deducts 1:1
  const st0 = await simRead(state.walletId, "status");
  state.status = st0;
  const smartXlm = Number(st0.balance_xlm ?? 0) / 1e7;
  const smartUsdc = Number(st0.balance_primary ?? 0) / 1e7;
  const smartAvail = from === "XLM" ? smartXlm : smartUsdc;
  if (amt > smartAvail + 1e-7) {
    throw new Error(`Insufficient Smart Wallet ${from} balance (${smartAvail.toFixed(2)} ${from} available)`);
  }

  // 2. Fetch fresh live Horizon quote BEFORE asking user confirmation
  const qUrl = `${API_BASE}/api/dex/quote?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&amount=${encodeURIComponent(amt)}&slippageBps=${state.swapSlippageBps}`;
  const q = await (await fetch(qUrl)).json();
  if (!q.ok) throw new Error(q.error || "Quote failed");
  if (q.pegStatus !== "HEALTHY") throw new Error("Oracle Price Guard blocked Swap due to peg alert");
  if (!q.testnetPoolAvailable) throw new Error(`No Testnet DEX liquidity for ${from} → ${to}. Switch to XLM ⇄ USDC.`);

  // 3. Policy-aware Transaction Confirmation & Auth Gate (Passcode + Mobile Passkey if enabled)
  await authorizeTx({
    badge: "DEX SWAP · HORIZON",
    title: `Swap ${amt} ${from} → ${to}`,
    rows: [
      ["You Pay (Smart Wallet)", `-${amt.toFixed(2)} ${from}`],
      ["Est. Receive", `~${Number(q.estimatedOut).toFixed(4)} ${to}`],
      ["Min Receive", `${q.minOut} ${to} (${(state.swapSlippageBps / 100).toFixed(1)}% slip)`],
      ["Oracle & DEX Fee", `${q.pegStatus} · 0.0001 XLM`],
    ],
    passkeyOnlyOk: true,
    passkeySummary: `Confirm Swap ${amt} ${from} → ~${Number(q.estimatedOut).toFixed(2)} ${to} on Stellar DEX`,
  });

  const prog = el("swap-progress");
  const progTxt = el("swap-progress-txt");
  const execBtn = el("btn-swap-exec");
  execBtn.disabled = true;
  prog.classList.remove("hidden");
  try {
    const S = sdk();
    const kp = S.Keypair.fromSecret(state.ownerSecret);
    const usdc = new S.Asset("USDC", USDC_ISSUER);
    const pathAssets = (Array.isArray(q.rawPath) ? q.rawPath : []).map((p) => (
      p.asset_type === "native" ? S.Asset.native() : new S.Asset(p.asset_code, p.asset_issuer)
    ));
    const destMinStr = Math.max(0.0000001, Number(q.minOut)).toFixed(7);
    const walletContract = new S.Contract(state.walletId);
    const amtStroops = BigInt(Math.round(amt * 1e7));

    async function withdrawForDex(assetId, needStroops, label) {
      const stNow = await simRead(state.walletId, "status");
      if (Number(stNow.mode) === 1 && state.pqSkHex) {
        const payload = concatBytes(new Uint8Array([assetId]), i128be(needStroops), enc.encode(kp.publicKey()));
        const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SEND_PQ, BigInt(stNow.nonce), payload), fromHex(state.pqSkHex), { context: CONTEXT_BYTES });
        await submitTx(kp, [walletContract.call("send_pq", scAddr(kp.publicKey()), scU32(assetId), scI128(needStroops), scBytes(sig))], label);
      } else {
        await submitTx(kp, [walletContract.call("send", scAddr(kp.publicKey()), scU32(assetId), scI128(needStroops))], label);
      }
    }

    if (from === "XLM" && to === "USDC") {
      // Step 1/3: ALWAYS deduct exact swapped XLM from Smart Wallet Contract first!
      progTxt.textContent = `1/3 Debiting ${amt.toFixed(2)} XLM from Smart Wallet…`;
      await withdrawForDex(ASSET_XLM, amtStroops, `Debit ${amt.toFixed(2)} XLM for Swap`);

      // Step 2/3: Execute classic Horizon pathPaymentStrictSend (XLM -> USDC)
      const beforeSwap = await getHorizonBalances(kp.publicKey());
      progTxt.textContent = "2/3 Executing XLM → USDC on Stellar Horizon DEX…";
      const ops = [];
      if (!beforeSwap.hasUsdcTrust) ops.push(S.Operation.changeTrust({ asset: usdc }));
      ops.push(S.Operation.pathPaymentStrictSend({
        sendAsset: S.Asset.native(),
        sendAmount: amt.toFixed(7),
        destination: kp.publicKey(),
        destAsset: usdc,
        destMin: destMinStr,
        path: pathAssets,
      }));
      await submitClassicHorizonTx(kp, ops, `DEX Swap ${amt} XLM → USDC`);

      // Step 3/3: Settle exact gained USDC into Smart Wallet Contract
      const afterSwap = await getHorizonBalances(kp.publicKey());
      const gained = Math.max(0, afterSwap.usdc - beforeSwap.usdc);
      const settleAmt = gained > 0.0001 ? gained : Number(q.minOut);
      if (settleAmt > 0) {
        progTxt.textContent = `3/3 Crediting +${settleAmt.toFixed(2)} USDC into Smart Wallet…`;
        await submitTx(kp, [walletContract.call("deposit", scAddr(kp.publicKey()), scU32(ASSET_PRIMARY), scI128(BigInt(Math.floor(settleAmt * 1e7))))], `Settle +${settleAmt.toFixed(2)} USDC`);
      }
    } else if (from === "USDC" && to === "XLM") {
      // Ensure USDC trustline exists on owner router before withdrawing USDC SAC
      const preCheck = await getHorizonBalances(kp.publicKey());
      if (!preCheck.hasUsdcTrust) {
        progTxt.textContent = "1/3 Enabling USDC trustline on owner router…";
        await submitClassicHorizonTx(kp, [S.Operation.changeTrust({ asset: usdc })], "Enable USDC Trustline");
      }
      // Step 1/3: ALWAYS deduct exact swapped USDC from Smart Wallet Contract first!
      progTxt.textContent = `1/3 Debiting ${amt.toFixed(2)} USDC from Smart Wallet…`;
      await withdrawForDex(ASSET_PRIMARY, amtStroops, `Debit ${amt.toFixed(2)} USDC for Swap`);

      // Step 2/3: Execute classic Horizon pathPaymentStrictSend (USDC -> XLM)
      const beforeSwap = await getHorizonBalances(kp.publicKey());
      progTxt.textContent = "2/3 Executing USDC → XLM on Stellar Horizon DEX…";
      await submitClassicHorizonTx(kp, [
        S.Operation.pathPaymentStrictSend({
          sendAsset: usdc,
          sendAmount: amt.toFixed(7),
          destination: kp.publicKey(),
          destAsset: S.Asset.native(),
          destMin: destMinStr,
          path: pathAssets,
        }),
      ], `DEX Swap ${amt} USDC → XLM`);

      // Step 3/3: Settle exact gained XLM into Smart Wallet Contract
      const afterSwap = await getHorizonBalances(kp.publicKey());
      const gained = Math.max(0, afterSwap.xlm - beforeSwap.xlm);
      const settleAmt = gained > 0.0001 ? gained : Number(q.minOut);
      if (settleAmt > 0) {
        progTxt.textContent = `3/3 Crediting +${settleAmt.toFixed(2)} XLM into Smart Wallet…`;
        await submitTx(kp, [walletContract.call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(BigInt(Math.floor(settleAmt * 1e7))))], `Settle +${settleAmt.toFixed(2)} XLM`);
      }
    }
    await refreshStatus();
    await refreshOracleAndQuote();
  } finally {
    prog.classList.add("hidden");
    updateButtons();
  }
}));

// Mobile Phone Passkey Linking, 0-Gas Check-In & Verification
async function linkMobilePasskeyFlow(openHybridImmediately) {
  const st0 = await simRead(state.walletId, "status");
  state.status = st0;
  await authorizeTx({
    badge: "SECURITY · PASSKEY",
    title: st0.passkey_enabled ? "Replace Linked Mobile Passkey" : "Link Mobile Phone Passkey",
    rows: [
      ["Smart Wallet", `${state.walletId.slice(0, 8)}…${state.walletId.slice(-6)}`],
      ["Action", "Register secp256r1 hardware key on-chain"],
      ["Method", openHybridImmediately ? "Bluetooth Hybrid / PC" : "Mobile Camera QR"],
    ],
    skipPasskey: true, // Allow linking/replacing even if old phone was lost; gated by Passcode + ML-DSA-44
    requirePasscode: true,
    okLabel: "Authorize & Show QR",
  });
  const chHex = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const res = await requestMobilePasskey({
    action: "register",
    challengeHex: chHex,
    summary: `Bind mobile biometrics to ${state.name || "Bell Wallet"}`,
    openHybridImmediately,
  });
  const pk65 = fromHex(res.pk65Hex);
  const st = await simRead(state.walletId, "status");
  const S = sdk();
  const kp = S.Keypair.fromSecret(state.ownerSecret);
  const sigVal = Number(st.mode) === 1
    ? scBytes(ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_PASSKEY, BigInt(st.nonce), pk65), fromHex(state.pqSkHex), { context: CONTEXT_BYTES }))
    : S.xdr.ScVal.scvVoid();
  await submitTx(kp, [new S.Contract(state.walletId).call("set_passkey", scBytes(pk65), sigVal)], `Link Passkey (${res.deviceLabel || "Mobile"})`);
  state.passkeyCredId = res.credIdHex;
  state.passkeyLabel = res.deviceLabel || "Mobile Passkey";
  await refreshStatus();
  await persistActiveVault("Save linked mobile Passkey credential into your encrypted Bell Wallet vault.");
}

el("btn-pk-link-qr").addEventListener("click", () => guard(() => linkMobilePasskeyFlow(false)));
el("btn-pk-link-hybrid").addEventListener("click", () => guard(() => linkMobilePasskeyFlow(true)));

el("btn-pk-checkin").addEventListener("click", () => guard(async () => {
  const st = await simRead(state.walletId, "status");
  state.status = st;
  const msg = await walletMsg(state.walletId, ACT_PASSKEY_CHECKIN, BigInt(st.passkey_nonce || 0), new Uint8Array(0));
  const chHex = toHex(await sha256(msg));
  const { passkeyProof } = await authorizeTx({
    badge: "0-GAS CHECK-IN",
    title: "Mobile Passkey Check-In",
    rows: [
      ["Action", "Refresh Inheritance & Dead-Man Clock"],
      ["Network Fee", "0 XLM (Sponsored WebAuthn)"],
    ],
    passkeyOnlyOk: true,
    passkeyAction: "checkin",
    passkeyChallengeHex: chHex,
    passkeySummary: "0-Gas Mobile Passkey Check-In (refreshes inheritance clock)",
  });
  const r = await fetch(`${API_BASE}/api/wallet/check-in-webauthn`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      walletId: state.walletId,
      authDataHex: passkeyProof.authDataHex,
      clientDataJsonHex: passkeyProof.clientDataJsonHex,
      sigHex: passkeyProof.sigHex,
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || "Gasless Passkey check-in failed");
  if (d.hash) state.sessionTxs.unshift({ label: "0-Gas Mobile Passkey Check-In", hash: d.hash, ts: new Date().toISOString() });
  toast(`✓ 0-Gas Check-In via ${passkeyProof.deviceLabel || "Phone"}!`);
  await refreshStatus();
}));

el("btn-pk-verify").addEventListener("click", () => guard(async () => {
  const chHex = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const proof = await requestMobilePasskey({
    action: "verify",
    challengeHex: chHex,
    summary: "Confirm ownership with your mobile Face ID / Fingerprint",
  });
  toast(`✓ Verified via ${proof.deviceLabel || "Mobile Passkey"}`);
}));

// Recovery Phrase & Secret Keys Authentication + Copy Handlers
el("btn-rec-reveal")?.addEventListener("click", () => guard(async () => {
  await authorizeTx({
    badge: "SENSITIVE SECRETS",
    title: "Reveal Recovery Phrase & Keys",
    danger: true,
    rows: [
      ["Account", state.name || "Main Wallet"],
      ["Exposes", state.mnemonic ? "12-Word BIP-39 Seed + Secret Keys" : "Stellar Secret (S…) + PQ Seed"],
      ["Auto-Hide", "30 seconds"],
    ],
    requirePasscode: true,
    passkeySummary: "Authorize revealing Bell Wallet Recovery Phrase & Secret Keys",
    okLabel: "Reveal Secrets",
  });
  revealRecoverySecretsUi();
}));
el("btn-rec-hide")?.addEventListener("click", hideRecoverySecrets);
el("btn-rec-copy-seed")?.addEventListener("click", async () => {
  if (!state.mnemonic) return;
  await navigator.clipboard.writeText(state.mnemonic);
  toast("Copied 12-word Recovery Phrase (keep offline!)");
});
el("btn-rec-copy-sk")?.addEventListener("click", async () => {
  if (!state.ownerSecret) return;
  await navigator.clipboard.writeText(state.ownerSecret);
  toast("Copied Stellar Secret Key (S…)");
});
el("btn-rec-copy-cid")?.addEventListener("click", async () => {
  if (!state.walletId) return;
  await navigator.clipboard.writeText(state.walletId);
  toast(te("copied"));
});
el("btn-rec-copy-pq")?.addEventListener("click", async () => {
  if (!state.pqSeedHex) return;
  await navigator.clipboard.writeText(state.pqSeedHex);
  toast("Copied ML-DSA-44 Quantum Seed");
});

el("btn-enable-shield").addEventListener("click", () => guard(async () => {
  const limitNum = Number(el("cfg-limit").value || 5);
  const untrustedNum = Number(el("cfg-untrusted").value || 2);
  await authorizeTx({
    badge: "UPGRADE · QUANTUM SHIELD",
    title: "Enable Post-Quantum Shield",
    rows: [
      ["Algorithm", "NIST FIPS 204 ML-DSA-44"],
      ["Daily Cap", `${limitNum} XLM / day`],
      ["Unknown Cap", `${untrustedNum} XLM`],
    ],
    requirePasscode: true,
    passkeySummary: `Enable ML-DSA-44 Quantum Shield (${limitNum} XLM/day cap)`,
  });
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  const seed = state.mnemonic ? await derivePqSeedFromMnemonic(state.mnemonic, 0) : crypto.getRandomValues(new Uint8Array(32));
  const pq = ml_dsa44.keygen(seed);
  const limit = BigInt(Math.round(limitNum * 1e7));
  const untrusted = BigInt(Math.round(untrustedNum * 1e7));
  const c = new (sdk().Contract)(state.walletId);
  await submitTx(kp, [c.call("enable_pq_shield", scBytes(pq.publicKey), scI128(limit), scU32(17280), scU32(90 * 17280), scU32(14 * 17280), scU32(90 * 17280), scU32(4))], "Enable Quantum Shield");
  state.pqSeedHex = toHex(seed); state.pqPkHex = toHex(pq.publicKey); state.pqSkHex = toHex(pq.secretKey);
  await refreshStatus();
  if (untrusted > 0n && untrusted <= limit) {
    const nonce = BigInt(state.status.nonce);
    const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_UNTRUSTED_CAP, nonce, i128be(untrusted)), pq.secretKey, { context: CONTEXT_BYTES });
    await submitTx(kp, [c.call("set_untrusted_limit", scI128(untrusted), scBytes(sig))], "Set Unknown Cap");
    await refreshStatus();
  }
  await persistActiveVault("Encrypt & save your new ML-DSA-44 post-quantum key into your local vault.");
}));

el("btn-panic").addEventListener("click", () => guard(async () => {
  await authorizeTx({
    badge: "EMERGENCY · FREEZE",
    title: "Panic Freeze Vault Now?",
    danger: true,
    rows: [
      ["Effect", "Blocks all outgoing sends & swaps immediately"],
      ["Unlock", "Requires ML-DSA-44 post-quantum unfreeze"],
    ],
    skipPasskey: true,
    requirePasscode: false,
    okLabel: "Freeze Vault Now",
  });
  await submitTx(sdk().Keypair.fromSecret(state.ownerSecret), [new (sdk().Contract)(state.walletId).call("panic_freeze")], "Panic Freeze");
  await refreshStatus();
}));
el("btn-duress").addEventListener("click", () => guard(async () => {
  await authorizeTx({
    badge: "EMERGENCY · DURESS",
    title: "Activate Duress Lock?",
    danger: true,
    rows: [
      ["Effect", "Locks vault on-chain & blocks 100% Fast Exit"],
      ["Unlock", "Requires ML-DSA-44 unfreeze"],
    ],
    skipPasskey: true,
    requirePasscode: false,
    okLabel: "Activate Duress Lock",
  });
  await submitTx(sdk().Keypair.fromSecret(state.ownerSecret), [new (sdk().Contract)(state.walletId).call("duress_lock")], "Duress Lock");
  await refreshStatus();
}));
el("btn-unfreeze").addEventListener("click", () => guard(async () => {
  await authorizeTx({
    badge: "ML-DSA-44 UNFREEZE",
    title: "Unfreeze Smart Wallet",
    rows: [
      ["Smart Wallet", `${state.walletId.slice(0, 8)}…${state.walletId.slice(-6)}`],
      ["Signature", "NIST FIPS 204 ML-DSA-44"],
    ],
    skipPasskey: true,
    requirePasscode: true,
    okLabel: "Sign Unfreeze",
  });
  const kp = sdk().Keypair.fromSecret(state.ownerSecret);
  const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_UNFREEZE, BigInt(state.status.nonce), new Uint8Array(0)), fromHex(state.pqSkHex), { context: CONTEXT_BYTES });
  await submitTx(kp, [new (sdk().Contract)(state.walletId).call("unfreeze_pq", scBytes(sig))], "Unfreeze (ML-DSA-44)");
  await refreshStatus();
}));

el("btn-add-trusted").addEventListener("click", () => guard(async () => {
  const addr = await resolveInputAddress(el("trust-addr").value);
  const label = el("trust-label").value.trim() || `${addr.slice(0, 6)}…`;
  if (state.status && Number(state.status.mode) === 1 && state.pqSkHex) {
    await authorizeTx({
      badge: "TRUSTED WHITELIST",
      title: `Trust ${label} On-Chain`,
      rows: [
        ["Contact", label],
        ["Address", `${addr.slice(0, 8)}…${addr.slice(-6)}`],
        ["Signature", "ML-DSA-44 On-Chain Whitelist"],
      ],
      requirePasscode: true,
      passkeySummary: `Whitelist trusted contact ${label} on-chain`,
    });
  }
  saveAddressBookEntry(label, addr, true);
  if (state.status && Number(state.status.mode) === 1 && state.pqSkHex) {
    const kp = sdk().Keypair.fromSecret(state.ownerSecret);
    const payload = concatBytes(enc.encode(addr), new Uint8Array([1]));
    const sig = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_TRUSTED, BigInt(state.status.nonce), payload), fromHex(state.pqSkHex), { context: CONTEXT_BYTES });
    await submitTx(kp, [new (sdk().Contract)(state.walletId).call("set_trusted_contact", scAddr(addr), scBool(true), scBytes(sig))], `Trust ${label}`);
  }
  state.trustedCache.add(addr);
  el("trust-label").value = ""; el("trust-addr").value = "";
  renderContacts();
  toast(`Saved contact ${label}`);
}));

el("pin-main").addEventListener("input", () => {
  const st = estimatePasscodeStrength(el("pin-main").value);
  const node = el("pin-strength");
  node.textContent = st.label;
  node.className = "strength-msg mono " + (st.score >= 3 ? "is-ok" : st.score === 2 ? "is-warn" : "is-danger");
});
el("btn-save-pin").addEventListener("click", () => guard(async () => {
  const p = el("pin-main").value.trim();
  const d = el("pin-duress").value.trim();
  const active = activeAccountObj();
  const list = mergeVaultAccounts(state.accounts, [active]);
  state.accounts = list;
  await savePinVault({ accounts: list, activeWalletId: active.walletId, ...active }, p, d, { preserveDuress: !d });
  sessionPasscode = p;
  el("pin-main").value = ""; el("pin-duress").value = "";
  toast("Saved hardened KDF v3 vault locally!");
}));

el("btn-shamir").addEventListener("click", () => guard(async () => {
  const shares = shamirSplit2of3(fromHex(state.pqSeedHex));
  el("shamir-out").textContent = [`SHARE #1 (Device): ${shares[0]}`, `SHARE #2 (NFC Card): ${shares[1]}`, `SHARE #3 (Paper / Family): ${shares[2]}`].join("\n\n");
  toast("Generated 3 offline Shamir shares!");
}));

// Backup / Import (Policy-Aware Auth + Inline Masked Password Modal — Zero window.prompt)
el("menu-export").addEventListener("click", () => guard(async () => {
  const active = activeAccountObj();
  if (!active) throw new Error("No active wallet to export");
  if (state.status?.passkey_enabled) {
    await authorizeTx({
      badge: "EXPORT BACKUP",
      title: "Authorize Encrypted Backup Export",
      danger: true,
      rows: [
        ["Account", active.name],
        ["File", `bell-wallet-${active.walletId.slice(0, 6)}.bellkey.json`],
      ],
      requirePasscode: false,
      passkeySummary: `Authorize exporting encrypted backup for ${active.name}`,
      okLabel: "Verify with Mobile Passkey",
    });
  }
  const pass = await openModal({
    title: "Export Encrypted Backup",
    desc: "Protected locally with Memory-Hard 4MB + 600k PBKDF2-SHA256 & AES-256-GCM.",
    label1: "Backup Password (min 6 chars)",
    type1: "password",
    ph1: "Enter password…",
    okLabel: "Export .bellkey.json",
  });
  if (pass === null) return;
  if (pass.length < 6) throw new Error("Password must be at least 6 characters");
  const allAccounts = mergeVaultAccounts(state.accounts, [active]);
  const bundle = await encryptPayload({ version: 3, schemaVersion: 3, activeWalletId: active.walletId, accounts: allAccounts, ...active }, pass);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }));
  a.download = `bell-wallet-${active.walletId.slice(0, 6)}.bellkey.json`;
  a.click();
  toast("Exported encrypted .bellkey.json!");
}));
el("btn-import-quick").addEventListener("click", () => el("file-import").click());
el("btn-import-acc").addEventListener("click", () => el("file-import").click());
el("file-import").addEventListener("change", () => guard(async () => {
  const f = el("file-import").files?.[0]; el("file-import").value = "";
  if (!f) return;
  const rawText = await f.text();
  const pass = await openModal({
    title: "Restore Backup",
    desc: `Decrypt ${f.name} locally on this device.`,
    label1: "Backup Password",
    type1: "password",
    ph1: "Enter backup password…",
    okLabel: "Decrypt & Restore",
  });
  if (!pass) return;
  const rawSnap = await decryptPayload(JSON.parse(rawText), pass);
  const norm = normalizeVaultSnapshot(rawSnap);
  state.accounts = mergeVaultAccounts(state.accounts, norm.accounts);
  const chosen = norm.accounts.find((a) => a.walletId === norm.activeWalletId) || norm.accounts[0];
  applyAccount({ ...chosen, name: chosen.name || "Restored Wallet" });
  state.decoyMode = false;
  await refreshStatus();
  if (!await hasPinVault() && pass.length >= 6) sessionPasscode = pass;
  const saved = await persistActiveVault("Save imported wallet permanently into your encrypted Bell Wallet vault.");
  showView("home");
  toast(saved ? `Restored & saved (${state.accounts.length} wallet${state.accounts.length > 1 ? "s" : ""})` : "Wallet restored to session!");
}));

// Lock / Unlock
el("btn-unlock-go").addEventListener("click", () => guard(async () => {
  const pin = el("unlock-pin").value.trim();
  el("unlock-err").textContent = "";
  try {
    const res = await unlockPinVault(pin);
    el("unlock-pin").value = "";
    el("view-lock").classList.add("hidden");
    el("view-main").classList.remove("hidden");
    el("bottom-dock").classList.remove("hidden");
    if (res.mode === "duress") {
      sessionPasscode = "";
      state.decoyMode = true;
      state.walletId = state.walletId || WALLET_CONFIG.walletId;
      state.ownerPub = state.ownerPub || "GDECOYSTANDARDWALLETBELLV3";
      await syncBackgroundSession();
      renderStatus({ mode: 0, phase: 0, balance_xlm: 125_000_000n });
      showView("home");
      return;
    }
    sessionPasscode = pin;
    const snap = normalizeVaultSnapshot(res.snapshot || res.payload);
    state.accounts = snap.accounts;
    const chosen = snap.accounts.find((a) => a.walletId === snap.activeWalletId) || snap.accounts[0];
    applyAccount(chosen);
    state.decoyMode = false;
    await refreshStatus();
    showView("home");
  } catch (e) {
    el("unlock-err").textContent = e.message || "Invalid passcode";
  }
}));

async function lockWallet() {
  sessionPasscode = "";
  state.decoyMode = false;
  await chrome.runtime.sendMessage({ type: "EXT_LOCK_SESSION" });
  if (await hasPinVault()) {
    el("view-main").classList.add("hidden");
    el("bottom-dock").classList.add("hidden");
    el("view-lock").classList.remove("hidden");
    el("unlock-pin").focus();
  } else {
    state.walletId = ""; state.ownerSecret = "";
    updateButtons();
  }
  toast("Bell Wallet locked");
}
el("btn-lock").addEventListener("click", lockWallet);
el("btn-decoy-exit").addEventListener("click", lockWallet);

// dApps, Relayer, Preferences
async function renderDapps() {
  const map = (await chrome.storage.local.get(["approvedOrigins"])).approvedOrigins || {};
  const ul = el("dapp-list");
  ul.replaceChildren();
  const entries = Object.values(map);
  if (!entries.length) {
    const li = document.createElement("li"); const sp = document.createElement("span"); sp.className = "muted"; sp.textContent = te("dp_none");
    li.appendChild(sp); ul.appendChild(li); return;
  }
  for (const item of entries) {
    const li = document.createElement("li");
    const info = document.createElement("span"); info.className = "mono"; info.textContent = item.origin;
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn danger sm"; btn.textContent = "Revoke";
    btn.addEventListener("click", async () => { await chrome.runtime.sendMessage({ type: "EXT_REVOKE_ORIGIN", origin: item.origin }); renderDapps(); });
    li.append(info, btn); ul.appendChild(li);
  }
}

async function refreshRelayer() {
  try {
    const h = await (await fetch(`${API_BASE}/api/health`)).json();
    el("relayer-out").textContent = JSON.stringify({ status: h.ok ? "ONLINE" : "OFFLINE", version: h.version, quotaPerDay: h.perWalletDailyQuota, sponsorXlm: h.balanceXlm, ledger: h.latestLedger }, null, 2);
  } catch { el("relayer-out").textContent = "Relayer: https://bell.astroteam.site/api/health"; }
}
el("btn-watchdog").addEventListener("click", () => guard(async () => {
  const r = await fetch(`${API_BASE}/api/watchdog/register`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ vaultId: state.walletId, label: `${state.name} ${state.walletId.slice(0, 6)}`, autoExtend: true }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || "Watchdog failed");
  toast("Registered in 24/7 Watchdog!");
  refreshRelayer();
}));
el("btn-x402-probe").addEventListener("click", () => guard(async () => {
  const out = el("x402-ext-out"); out.classList.remove("hidden");
  const r = await fetch(`${API_BASE}/api/x402/market-intel`);
  const d = await r.json().catch(() => ({}));
  out.textContent = `HTTP ${r.status} Payment Required\n` + JSON.stringify(d.accepts?.[0] || d, null, 2);
}));
el("btn-refresh-act").addEventListener("click", refreshActivity);
el("send-to").addEventListener("input", updatePreflight);
el("send-amt").addEventListener("input", updatePreflight);

document.querySelectorAll(".lang-opt").forEach((b) => b.addEventListener("click", () => {
  const code = setExtLang(b.dataset.lang);
  document.querySelectorAll(".lang-opt").forEach((x) => x.classList.toggle("primary", x.dataset.lang === code));
  if (state.status) renderStatus(state.status);
}));
el("pref-autolock").addEventListener("change", async () => {
  await chrome.storage.local.set({ autoLockMinutes: Number(el("pref-autolock").value || 15) });
  toast(`Auto-lock set to ${el("pref-autolock").value} min`);
});

// Boot
async function boot() {
  const code = setExtLang(getExtLang());
  document.querySelectorAll(".lang-opt").forEach((x) => x.classList.toggle("primary", x.dataset.lang === code));
  await hydrateAddressBook();
  const loc = await chrome.storage.local.get(["customTokens", "autoLockMinutes"]);
  if (Array.isArray(loc.customTokens)) state.customTokens = loc.customTokens;
  if (loc.autoLockMinutes) el("pref-autolock").value = String(loc.autoLockMinutes);

  const sess = await chrome.storage.session.get(["activeWallet", "sessionAccounts", "decoyMode"]);
  if (Array.isArray(sess.sessionAccounts) && sess.sessionAccounts.length) {
    state.accounts = mergeVaultAccounts([], sess.sessionAccounts);
  }
  if (sess.activeWallet) {
    applyAccount(sess.activeWallet);
    state.decoyMode = Boolean(sess.decoyMode);
    await refreshStatus();
  } else if (await hasPinVault()) {
    el("view-main").classList.add("hidden");
    el("bottom-dock").classList.add("hidden");
    el("view-lock").classList.remove("hidden");
  } else {
    updateButtons();
  }
  refreshOracleAndQuote();
}
boot();
