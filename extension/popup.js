import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { WALLET_CONFIG } from "./config.js";
import {
  decryptPayload,
  decryptPqSecret,
  encryptPayload,
  estimatePasscodeStrength,
  fromHex,
  getAccountKey,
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
  stripColdPqKey,
  toHex,
  unlockPinVault,
  verifyPinVaultPasscode,
} from "./crypto-ux.js";
import {
  ACT_DISABLE_SHIELD,
  ACT_INSTANT_EXIT,
  ACT_PASSKEY_CHECKIN,
  ACT_PASSKEY_SEND,
  ACT_ROTATE_MLDSA,
  ACT_SEND_PQ,
  ACT_SET_ASSET_LIMIT,
  ACT_SET_LIMIT,
  ACT_SET_PASSKEY,
  ACT_SET_TRUSTED,
  ACT_SET_UNTRUSTED_CAP,
  ACT_UNFREEZE,
  ASSET_PRIMARY,
  ASSET_XLM,
  CONTEXT_BYTES,
  MIN_EXIT_COOLDOWN,
  NETWORKS,
  concatBytes,
  deriveDeterministicVaultSalt,
  discoverVaultsForOwner,
  fetchLiveXlmUsd,
  fundTestnetAccount,
  getDirectActivity,
  getHorizonBalances,
  getHorizonDexQuote,
  getNet,
  i128be,
  predictContractId,
  scAddr,
  scBool,
  scBytes,
  scI128,
  scU32,
  sha256,
  simRead,
  submitClassicHorizonTx,
  submitSorobanTx,
  u32be,
  verifyWebAuthnAssertionLocal,
  walletMsg,
} from "./soroban-client.js";
import { getExtLang, setExtLang, te } from "./ext-i18n.js";
import {
  derivePqSeedFromMnemonic,
  deriveStellarSecretFromMnemonic,
} from "./bip39-stellar.js";

const API_BASE = "https://bell.astroteam.site";
const FULL_APP_URL = "https://bell.astroteam.site/wallet/";
const enc = new TextEncoder();
const el = (id) => document.getElementById(id);
const sdk = () => window.StellarSdk;
const SVG_NS = "http://www.w3.org/2000/svg";

function makeSvg(paths, size = 16) {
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

function setSplitUsd(node, amountUsd) {
  const safe = Number.isFinite(amountUsd) ? Math.max(0, amountUsd) : 0;
  const [intPart, decPart] = safe.toFixed(2).split(".");
  const cEl = document.createElement("span");
  cEl.className = "bal-cur";
  cEl.textContent = "$";
  const iEl = document.createElement("span");
  iEl.className = "bal-int";
  iEl.textContent = Number(intPart).toLocaleString("en-US");
  const dEl = document.createElement("span");
  dEl.className = "bal-dec";
  dEl.textContent = `.${decPart}`;
  node.replaceChildren(cEl, iEl, dEl);
}

function shortAddr(addr) {
  const s = String(addr || "").trim();
  return s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-6)}` : (s || "—");
}

function statusBytesToHex(raw) {
  if (!raw) return "";
  if (typeof raw === "string") return raw.replace(/^0x/i, "").toLowerCase();
  return toHex(new Uint8Array(raw)).toLowerCase();
}

const state = {
  accounts: [],
  activeAccountKey: "",
  networkId: "testnet",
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
  coldPqMode: false,
  vaultIndex: 0,
  hasMnemonic: false,
  hasPqKey: false,
  checking: { exists: false, xlm: 0, usdc: 0, hasUsdcTrust: false, assets: [] },
  status: null,
  assetLimits: {
    [ASSET_XLM]: { daily: 0, untrusted: 0, spent: 0 },
    [ASSET_PRIMARY]: { daily: 0, untrusted: 0, spent: 0 },
  },
  sendFrom: "checking",
  sendAsset: "XLM",
  sendRoute: { kind: "checking", blocked: false, label: "Checking Direct", btnLabel: "Send", btnClass: "primary" },
  xlmUsd: 0.28,
  usdcUsd: 1.0,
  priceSource: "",
  swapSlippageBps: 100,
  lastQuote: null,
  sessionTxs: [],
  trustedCache: new Set(),
};

// Short-lived in-memory unlock passcode (never written to storage; wiped on lock)
let sessionPasscode = "";

function activeNet() {
  return getNet(state.networkId);
}

let toastTimer;
function toast(msg) {
  const t = el("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3400);
}

function renderSafeQr(container, text) {
  if (!container) return;
  const doc = new DOMParser().parseFromString(renderQrSvg(text), "image/svg+xml");
  container.replaceChildren(document.importNode(doc.documentElement, true));
}

function showView(name) {
  if (name !== "set-recovery") hideRecoverySecrets();
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `v-${name}`));
  const vp = el("view-main");
  if (vp) vp.scrollTop = 0;
  const dockRoot = name.startsWith("set-") ? "settings" : (["send", "recv"].includes(name) ? "home" : name);
  document.querySelectorAll(".dock-btn").forEach((b) => b.classList.toggle("active", b.dataset.dock === dockRoot));
  if (name === "activity") refreshActivity();
  if (name === "swap") refreshSwapQuote();
  if (name === "set-dapps") renderDapps();
  if (name === "set-contacts") renderContacts();
  if (name === "set-accounts") renderAccountsList();
  if (name === "set-shield") renderShieldSettings();
  if (name === "set-passkey") syncPasskeyBgBanner();
  if (name === "send") {
    renderSendContactChips();
    syncSendSelectorsUi();
    updatePreflight();
  }
}

function activeAccountObj() {
  if (!state.ownerPub && !state.walletId) return null;
  return {
    name: state.name || "Main Wallet",
    walletId: state.walletId || "",
    ownerSecret: state.ownerSecret,
    ownerPub: state.ownerPub,
    pqPkHex: state.pqPkHex,
    pqSkHex: state.coldPqMode ? "" : state.pqSkHex,
    pqSeedHex: state.coldPqMode ? "" : state.pqSeedHex,
    mnemonic: state.mnemonic,
    passkeyCredId: state.passkeyCredId,
    passkeyLabel: state.passkeyLabel,
    mode: state.status ? Number(state.status.mode) : (state.walletId && state.pqPkHex ? 1 : 0),
    frozen: state.status ? Boolean(state.status.frozen) : false,
    coldPqMode: Boolean(state.coldPqMode),
    network: state.networkId,
    vaultIndex: Number(state.vaultIndex ?? 0),
    hasMnemonic: Boolean(state.hasMnemonic || state.mnemonic),
    hasPqKey: Boolean(!state.coldPqMode && (state.hasPqKey || state.pqSkHex)),
  };
}

function applyAccount(acc) {
  state.name = acc.name || "Main Wallet";
  state.walletId = acc.walletId || "";
  state.ownerSecret = acc.ownerSecret || "";
  state.ownerPub = acc.ownerPub || "";
  state.pqPkHex = acc.pqPkHex || "";
  state.pqSkHex = acc.coldPqMode ? "" : (acc.pqSkHex || "");
  state.pqSeedHex = acc.coldPqMode ? "" : (acc.pqSeedHex || "");
  state.mnemonic = acc.mnemonic || "";
  state.passkeyCredId = acc.passkeyCredId || "";
  state.passkeyLabel = acc.passkeyLabel || "";
  state.coldPqMode = Boolean(acc.coldPqMode);
  state.vaultIndex = Number(acc.vaultIndex ?? 0);
  state.hasMnemonic = Boolean(acc.hasMnemonic || acc.mnemonic);
  state.hasPqKey = Boolean(!state.coldPqMode && (acc.hasPqKey || acc.pqSkHex));
  state.activeAccountKey = getAccountKey(acc);
  state.status = null;
  if (state.ownerPub || state.walletId) {
    state.accounts = mergeVaultAccounts(state.accounts, [{ ...acc, name: state.name }]);
  }
}

async function syncBackgroundSession() {
  const wallet = activeAccountObj();
  if (wallet) state.accounts = mergeVaultAccounts(state.accounts, [wallet]);
  // v4.1.1: never broadcast an empty ownerSecret — a secret-stripped payload must not look like
  // "this wallet has no key" to background.js (which keeps live RAM secrets instead of wiping them).
  const scrub = (a) => (a && typeof a === "object" && !a.ownerSecret
    ? Object.fromEntries(Object.entries(a).filter(([k]) => k !== "ownerSecret"))
    : a);
  const payloadWallet = wallet ? scrub(wallet) : wallet;
  const payloadAccounts = Array.isArray(state.accounts) ? state.accounts.map(scrub) : state.accounts;
  await chrome.runtime.sendMessage({ type: "EXT_SET_SESSION", wallet: payloadWallet, accounts: payloadAccounts });
  if (wallet) {
    try {
      const meta = state.accounts.map((a) => ({
        name: a.name,
        walletId: a.walletId || "",
        ownerPub: a.ownerPub,
        mode: Number(a.mode || 0),
      }));
      await chrome.storage.local.set({
        bellAccountsMeta: meta,
        activeWalletId: wallet.walletId || "",
        activeAccountKey: getAccountKey(wallet),
      });
    } catch {}
  }
}

// Always unlocks local vault on demand to read/preserve mnemonic & pqSkHex (never in chrome.storage.session)
async function unlockAccountSecretFromVault(passcode) {
  const unlocked = await unlockPinVault(passcode);
  const accounts = Array.isArray(unlocked.snapshot?.accounts) ? unlocked.snapshot.accounts : [];
  const match = accounts.find(
    (a) => getAccountKey(a) === state.activeAccountKey
      || (state.walletId && a.walletId === state.walletId)
      || (state.ownerPub && a.ownerPub === state.ownerPub),
  ) || unlocked.snapshot;
  return { unlocked, account: match };
}

// ---------- v4.1.1: Signer hydration (the popup must never sign with an empty secret) ----------
// chrome.storage.session never carries the Ed25519 secret (background.js strips it); the worker
// keeps it in RAM. Ask the worker first; if the worker is cold, unlock the local encrypted vault.
function isStellarSecret(v) {
  return /^S[A-Z2-7]{55}$/.test(String(v || ""));
}

async function hydrateOwnerSecretSilently() {
  if (isStellarSecret(state.ownerSecret)) return true;
  if (!state.ownerPub) return false;
  try {
    const res = await chrome.runtime.sendMessage({ type: "EXT_GET_SESSION_SECRET" });
    const secret = String(res?.secret || "");
    if (res?.ok && isStellarSecret(secret)) {
      state.ownerSecret = secret;
      return true;
    }
  } catch { /* worker cold or message failed — fall back to the local encrypted vault */ }
  return false;
}

async function ownerKeypair(passcode = "") {
  const S = sdk();
  const finish = (secret) => {
    const kp = S.Keypair.fromSecret(secret);
    if (state.ownerPub && kp.publicKey() !== state.ownerPub) {
      throw new Error("Signing key does not match the account on screen — lock & unlock Bell Wallet to resync.");
    }
    return kp;
  };
  if (!isStellarSecret(state.ownerSecret)) await hydrateOwnerSecretSilently();
  if (isStellarSecret(state.ownerSecret)) return finish(state.ownerSecret);

  let pass = String(passcode || sessionPasscode || "");
  if (!pass) {
    if (!(await hasPinVault())) {
      throw new Error("No local signing key — restore your 12-word phrase or .bellkey.json backup first.");
    }
    pass = String(await openModal({
      title: "Unlock Signing Key",
      desc: "Your Checking key is not in this popup's memory. Enter your Bell Wallet passcode to unlock it locally for this action.",
      label1: "Bell Wallet Passcode / PIN",
      type1: "password",
      ph1: "Enter passcode…",
      okLabel: "Unlock & Sign",
    }) || "");
    if (!pass) throw new Error("Unlock cancelled — nothing was signed.");
    sessionPasscode = pass;
  }
  const { account } = await unlockAccountSecretFromVault(pass);
  if (!account || !isStellarSecret(account.ownerSecret)) {
    throw new Error("Encrypted vault has no signing key — restore your 12-word phrase or .bellkey.json backup.");
  }
  state.ownerSecret = account.ownerSecret;
  state.ownerPub = state.ownerPub || account.ownerPub || "";
  return finish(state.ownerSecret);
}

async function resolvePqSecretKey(passcode) {
  if (state.coldPqMode) {
    throw new Error("Cold-PQ Mode is active — restore your ML-DSA-44 key from seed in Settings → Quantum Shield first.");
  }
  if (state.pqSkHex) return state.pqSkHex;
  const pass = passcode || sessionPasscode;
  if (pass && await hasPinVault()) {
    const { account } = await unlockAccountSecretFromVault(pass);
    if (account?.pqSkHex) return account.pqSkHex;
    if (account?.pqEncryptedVault) {
      const vp = await openModal({
        title: "Vault Passphrase Required",
        desc: "Decrypt your protected ML-DSA-44 signing key.",
        label1: "Vault Passphrase",
        type1: "password",
        ph1: "Enter vault passphrase…",
        okLabel: "Unlock PQ Key",
      });
      if (!vp) throw new Error("PQ key unlock cancelled");
      return decryptPqSecret(account.pqEncryptedVault, vp);
    }
  }
  throw new Error("ML-DSA-44 signing key unavailable — enter your passcode or restore from seed.");
}

async function persistActiveVault(reasonText = "Save wallet changes securely", explicitAccount = null, explicitPass = "") {
  const active = explicitAccount || activeAccountObj();
  if (!active) return false;
  let pass = explicitPass || sessionPasscode;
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

  let baseAccounts = state.accounts;
  if (vaultExists) {
    try {
      const existing = await unlockPinVault(pass);
      if (existing.mode === "normal" && Array.isArray(existing.snapshot?.accounts)) {
        baseAccounts = existing.snapshot.accounts;
      }
    } catch {
      toast("Wrong passcode — changes kept in session only");
      return false;
    }
  }

  const merged = mergeVaultAccounts(baseAccounts, [active]);
  state.accounts = merged;
  const activeKey = getAccountKey(active);
  await savePinVault(
    { accounts: merged, activeWalletId: active.walletId || "", activeAccountKey: activeKey, ...active },
    pass,
  );
  sessionPasscode = pass;
  await syncBackgroundSession();
  return true;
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

function recordSessionTx(label, hash) {
  if (!hash) return;
  state.sessionTxs.unshift({
    label,
    hash,
    network: state.networkId,
    ts: Date.now(),
  });
}

// ---------- UI Rendering: Topbar, Unified Net Worth, Dual-Bucket Cards ----------

function renderNetworkPill() {
  const net = activeNet();
  const btn = el("btn-net-toggle");
  const lbl = el("net-label");
  if (btn) {
    btn.classList.toggle("is-mainnet", net.id === "mainnet");
    btn.classList.toggle("is-testnet", net.id !== "mainnet");
  }
  if (lbl) lbl.textContent = net.label;
  const txaNet = el("txa-net");
  if (txaNet) txaNet.textContent = net.label;
}

function updateButtons() {
  const hasOwner = Boolean(state.ownerPub);
  const net = activeNet();
  const hasVault = Boolean(net.supportsQuantumVault && state.walletId);
  const st = state.status;
  const shield = Boolean(hasVault && st && Number(st.mode) === 1);
  const frozen = Boolean(hasVault && st && st.frozen);
  const pkEnabled = Boolean(hasVault && st && st.passkey_enabled);
  const canPqSign = Boolean(shield && !state.coldPqMode && (state.pqSkHex || state.hasPqKey));

  el("welcome-card").classList.toggle("hidden", hasOwner);
  el("home-active").classList.toggle("hidden", !hasOwner);
  el("acc-name-label").textContent = hasOwner ? (state.name || "Main Wallet") : "Bell Wallet";
  if (el("btn-copy-quick")) el("btn-copy-quick").disabled = !hasOwner;
  if (el("btn-qr-quick")) el("btn-qr-quick").disabled = !hasOwner;

  const pkJump = el("btn-pk-jump");
  if (pkJump) pkJump.classList.toggle("hidden", !pkEnabled);
  const pkBadge = el("set-pk-badge");
  if (pkBadge) {
    pkBadge.textContent = pkEnabled ? "ON" : "Optional";
    pkBadge.className = `row-badge ${pkEnabled ? "on" : ""}`.trim();
  }
  const pkTitle = el("pk-state-title");
  const pkSub = el("pk-state-sub");
  const pkPill = el("pk-state-pill");
  if (pkTitle && pkSub && pkPill) {
    pkTitle.textContent = pkEnabled ? (state.passkeyLabel || "Mobile Passkey Active") : "Not linked yet";
    pkSub.textContent = pkEnabled
      ? `On-chain secp256r1 · Nonce #${Number(st.passkey_nonce || 0)}`
      : hasVault
        ? "Optional 0-Gas daily spend & check-in convenience"
        : "Activate Quantum Vault on Testnet first";
    pkPill.textContent = pkEnabled ? "ACTIVE" : "OFF";
    pkPill.className = `row-badge ${pkEnabled ? "on" : ""}`.trim();
  }

  el("qa-send").disabled = !hasOwner;
  el("qa-recv").disabled = !hasOwner;
  el("qa-swap").disabled = !hasOwner;
  el("qa-vault").disabled = !hasOwner;

  const poolOk = !state.lastQuote || Boolean(state.lastQuote.poolAvailable);
  el("btn-swap-exec").disabled = !hasOwner || !poolOk;

  el("btn-save-pin").disabled = !hasOwner;
  if (el("btn-rec-reveal")) el("btn-rec-reveal").disabled = !hasOwner;
  el("btn-pk-link-qr").disabled = !hasVault || frozen || (shield && !canPqSign);
  el("btn-pk-link-hybrid").disabled = !hasVault || frozen || (shield && !canPqSign);
  el("btn-pk-checkin").disabled = !hasVault || frozen || !pkEnabled;
  el("btn-add-trusted").disabled = !hasOwner;

  if (el("btn-enable-shield")) el("btn-enable-shield").disabled = !hasVault || shield || frozen;
  if (el("btn-save-xlm-caps")) el("btn-save-xlm-caps").disabled = !canPqSign || frozen;
  if (el("btn-save-usdc-caps")) el("btn-save-usdc-caps").disabled = !canPqSign || frozen;
  if (el("btn-cold-pq-toggle")) el("btn-cold-pq-toggle").disabled = !shield;
  if (el("btn-rotate-mldsa")) el("btn-rotate-mldsa").disabled = !canPqSign || frozen;
  if (el("btn-disable-shield")) el("btn-disable-shield").disabled = !canPqSign || frozen;
  if (el("btn-exec-exit")) el("btn-exec-exit").disabled = !canPqSign || frozen;
  if (el("btn-panic")) el("btn-panic").disabled = !hasVault || !shield || frozen;
  if (el("btn-unfreeze")) el("btn-unfreeze").disabled = !hasVault || !frozen || state.coldPqMode;

  renderShieldSettings();
}

// v4.1.1 (fix 4): the deposit affordance stays on screen even when status() simulation fails.
function renderVaultDepositAvailability(online) {
  const btn = el("btn-vault-deposit");
  if (btn) {
    btn.disabled = !online;
    btn.title = online
      ? "Move XLM from Checking into your Quantum Vault"
      : "Vault status unavailable — check your connection and retry";
  }
  const host = el("vault-active-body");
  if (!host) return;
  let hint = el("vault-deposit-hint");
  if (!hint) {
    hint = document.createElement("p");
    hint.id = "vault-deposit-hint";
    hint.className = "muted";
    hint.style.marginTop = "6px";
    const actions = el("btn-vault-manage")?.parentElement;
    (actions || host).appendChild(hint);
  }
  hint.textContent = online
    ? ""
    : "Network unavailable — vault balances and deposit are paused until the next successful refresh.";
  hint.classList.toggle("hidden", online);
}

function renderHomeBuckets() {
  const net = activeNet();
  const st = state.status;
  const chkXlm = Number(state.checking.xlm || 0);
  const chkUsdc = Number(state.checking.usdc || 0);
  const hasVault = Boolean(net.supportsQuantumVault && state.walletId && st);
  const vltXlm = hasVault ? Number(st.balance_xlm ?? 0) / 1e7 : 0;
  const vltUsdc = hasVault ? Number(st.balance_primary ?? 0) / 1e7 : 0;

  // 1. Unified Net Worth Hero (Checking + Quantum Vault, XLM + USDC)
  const totalUsd = (chkXlm + vltXlm) * state.xlmUsd + (chkUsdc + vltUsdc) * state.usdcUsd;
  setSplitUsd(el("bal-total-usd"), totalUsd);
  const totalXlm = chkXlm + vltXlm;
  const totalUsdc = chkUsdc + vltUsdc;
  el("bal-total-sub").textContent = `${totalXlm.toFixed(2)} XLM · ${totalUsdc.toFixed(2)} USDC · 1 XLM ≈ $${state.xlmUsd.toFixed(3)}`;

  // Top hero status chip
  const shield = Boolean(hasVault && Number(st.mode) === 1);
  const frozen = Boolean(hasVault && st.frozen);
  const pill = el("mode-pill");
  const dot = el("mode-dot");
  if (!net.supportsQuantumVault) {
    pill.textContent = "MAINNET CHECKING";
    pill.className = "pill";
    if (dot) dot.className = "status-dot shield";
  } else if (frozen) {
    pill.textContent = "VAULT FROZEN";
    pill.className = "pill frozen";
    if (dot) dot.className = "status-dot frozen";
  } else if (shield) {
    pill.textContent = state.coldPqMode ? "COLD-PQ SHIELD" : "PQ SHIELD";
    pill.className = "pill shield";
    if (dot) dot.className = "status-dot shield";
  } else if (hasVault) {
    pill.textContent = "STANDARD VAULT";
    pill.className = "pill";
    if (dot) dot.className = "status-dot";
  } else {
    pill.textContent = "CHECKING ONLY";
    pill.className = "pill";
    if (dot) dot.className = "status-dot";
  }

  const phaseName = hasVault ? (["Active", "Veto", "Claimable", "Streaming"][Number(st.phase)] || "Active") : "Active";
  el("phase-pill").textContent = phaseName;
  el("phase-pill").classList.toggle("hidden", phaseName === "Active");

  // 2. Checking (G…) Bucket Card
  el("chk-addr-short").textContent = shortAddr(state.ownerPub);
  el("chk-xlm").textContent = chkXlm.toFixed(2);
  el("chk-xlm-usd").textContent = `$${(chkXlm * state.xlmUsd).toFixed(2)}`;
  el("chk-usdc").textContent = chkUsdc.toFixed(2);
  el("chk-usdc-usd").textContent = `$${(chkUsdc * state.usdcUsd).toFixed(2)}`;

  // Subtle Testnet Faucet pill when Checking balance == 0 on Testnet
  el("chk-faucet-wrap").classList.toggle("hidden", !(net.id === "testnet" && chkXlm <= 0.0001));
  // 1-Tap "Protect in Quantum Vault ->" CTA banner whenever Checking XLM > 20 on Testnet
  const showProtect = net.id === "testnet" && chkXlm > 20;
  el("btn-protect-vault").classList.toggle("hidden", !showProtect);
  if (showProtect) {
    const spare = Math.max(5, Math.floor(chkXlm - 10));
    el("protect-cta-sub").textContent = state.walletId
      ? `Deposit ${spare} XLM from Checking into your ML-DSA-44 Vault`
      : `Activate Quantum Vault (1-TX) & shield excess XLM behind daily caps`;
  }

  // 3. Quantum Vault (C…) Bucket Card
  const vltBadge = el("vlt-badge");
  if (!net.supportsQuantumVault) {
    el("vlt-addr-short").textContent = "Protocol 30 · CAP-87";
    vltBadge.textContent = "Protocol 30 Testnet Preview";
    vltBadge.className = "bucket-badge is-preview";
    el("vault-mainnet-note").classList.remove("hidden");
    el("vault-inactive-cta").classList.add("hidden");
    el("vault-active-body").classList.add("hidden");
  } else if (!state.walletId || !st) {
    el("vlt-addr-short").textContent = state.walletId ? shortAddr(state.walletId) : "Not activated";
    vltBadge.textContent = "PQ SHIELD · ML-DSA-44";
    vltBadge.className = "bucket-badge is-pq";
    el("vault-mainnet-note").classList.add("hidden");
    if (state.walletId) {
      // v4.1.1 (fix 4): vault exists but status() could not be read (RPC hiccup) — keep the
      // deposit path visible (disabled, with an honest hint) instead of hiding the whole card.
      el("vault-inactive-cta").classList.add("hidden");
      el("vault-active-body").classList.remove("hidden");
      el("vlt-xlm").textContent = "—";
      el("vlt-xlm-usd").textContent = "status unavailable";
      el("vlt-usdc").textContent = "—";
      el("vlt-usdc-usd").textContent = "status unavailable";
      el("limit-txt").textContent = "Unavailable — retry";
      el("limit-bar").style.width = "0%";
      renderVaultDepositAvailability(false);
    } else {
      el("vault-inactive-cta").classList.remove("hidden");
      el("vault-active-body").classList.add("hidden");
    }
  } else {
    el("vlt-addr-short").textContent = shortAddr(state.walletId);
    vltBadge.textContent = frozen ? "FROZEN" : shield ? (state.coldPqMode ? "COLD-PQ · ML-DSA-44" : "PQ SHIELD · ML-DSA-44") : "STANDARD VAULT";
    vltBadge.className = `bucket-badge ${frozen ? "is-frozen" : "is-pq"}`;
    el("vault-mainnet-note").classList.add("hidden");
    el("vault-inactive-cta").classList.add("hidden");
    el("vault-active-body").classList.remove("hidden");
    renderVaultDepositAvailability(true);

    el("vlt-xlm").textContent = vltXlm.toFixed(2);
    el("vlt-xlm-usd").textContent = `$${(vltXlm * state.xlmUsd).toFixed(2)}`;
    el("vlt-usdc").textContent = vltUsdc.toFixed(2);
    el("vlt-usdc-usd").textContent = `$${(vltUsdc * state.usdcUsd).toFixed(2)}`;

    const xlmCap = state.assetLimits[ASSET_XLM];
    const lim = xlmCap.daily > 0 ? xlmCap.daily : (Number(st.daily_limit || 0) / 1e7);
    const spent = xlmCap.daily > 0 ? xlmCap.spent : (Number(st.spent ?? 0) / 1e7);
    if (!shield || lim <= 0) {
      el("limit-txt").textContent = te("limit_none");
      el("limit-bar").style.width = "0%";
    } else {
      el("limit-txt").textContent = `${spent.toFixed(2)} / ${lim.toFixed(2)} XLM`;
      el("limit-bar").style.width = `${Math.min(100, (spent / lim) * 100)}%`;
    }
  }

  // 4. Receive View & Explorer links
  if (state.ownerPub) {
    el("recv-pub").textContent = state.ownerPub;
    renderSafeQr(el("qr-box"), `web+stellar:pay?destination=${state.ownerPub}`);
    el("expert-link").href = `${net.explorer}/account/${encodeURIComponent(state.ownerPub)}`;
  }
  if (net.supportsQuantumVault && state.walletId) {
    el("recv-cid").textContent = state.walletId;
    el("btn-copy-cid").disabled = false;
    renderSafeQr(el("qr-vault-box"), `web+stellar:pay?destination=${state.walletId}`);
    el("expert-vault-link").href = `${net.explorer}/contract/${encodeURIComponent(state.walletId)}`;
    el("expert-vault-link").classList.remove("hidden");
  } else {
    el("recv-cid").textContent = net.supportsQuantumVault ? "Not activated yet" : "Testnet Preview only";
    el("btn-copy-cid").disabled = true;
    el("qr-vault-box").replaceChildren();
    el("expert-vault-link").classList.add("hidden");
  }

  syncSendSelectorsUi();
  updateButtons();
  updatePreflight();
}

function renderShieldSettings() {
  const net = activeNet();
  const st = state.status;
  const hasVault = Boolean(net.supportsQuantumVault && state.walletId && st);
  const shield = Boolean(hasVault && Number(st.mode) === 1);

  el("sh-mainnet-banner").classList.toggle("hidden", net.supportsQuantumVault);
  el("sh-deploy-wrap").classList.toggle("hidden", !net.supportsQuantumVault || hasVault);
  el("sh-caps-card").classList.toggle("hidden", !hasVault);
  el("sh-key-card").classList.toggle("hidden", !shield);
  el("sh-emergency-card").classList.toggle("hidden", !shield);

  el("sh-mode-title").textContent = hasVault ? (shield ? "Quantum Shield Active" : "Standard Vault") : "Quantum Vault";
  el("sh-mode-sub").textContent = hasVault ? shortAddr(state.walletId) : (net.supportsQuantumVault ? "Not activated yet" : "Switch to Testnet Preview");
  const badge = el("sh-mode-badge");
  badge.textContent = !hasVault ? "OFF" : st.frozen ? "FROZEN" : shield ? "ML-DSA-44" : "STANDARD";
  badge.className = `row-badge ${st?.frozen ? "warn" : shield ? "on" : ""}`.trim();

  if (hasVault) {
    el("btn-enable-shield").classList.toggle("hidden", shield);
    el("btn-save-xlm-caps").classList.toggle("hidden", !shield);
    el("btn-save-usdc-caps").classList.toggle("hidden", !shield);

    const xlmCap = state.assetLimits[ASSET_XLM];
    const usdcCap = state.assetLimits[ASSET_PRIMARY];
    el("sh-xlm-cap-cur").textContent = shield
      ? `Daily ${xlmCap.daily.toFixed(1)} · Unk ${xlmCap.untrusted.toFixed(1)}`
      : "Shield off";
    el("sh-usdc-cap-cur").textContent = shield
      ? `Daily ${usdcCap.daily.toFixed(1)} · Unk ${usdcCap.untrusted.toFixed(1)}`
      : "Shield off";
  }

  const coldPill = el("cold-pq-pill");
  const coldBtn = el("btn-cold-pq-toggle");
  if (coldPill && coldBtn) {
    coldPill.textContent = state.coldPqMode ? "COLD-PQ" : "HOT PQ";
    coldPill.className = `row-badge ${state.coldPqMode ? "on" : ""}`.trim();
    coldBtn.textContent = state.coldPqMode ? te("btn_cold_pq_off") : te("btn_cold_pq_on");
  }
  const exitIn = el("exit-to");
  if (exitIn && !exitIn.value && state.ownerPub) exitIn.placeholder = `G… (default: ${shortAddr(state.ownerPub)})`;
}

async function refreshVaultAssetLimits() {
  const net = activeNet();
  if (!net.supportsQuantumVault || !state.walletId || !state.status) return;
  const st = state.status;
  const fallbackXlmDaily = Number(st.daily_limit || 0) / 1e7;
  const fallbackXlmUntrusted = Number(st.untrusted_limit || 0) / 1e7;
  const fallbackXlmSpent = Number(st.spent ?? 0) / 1e7;

  state.assetLimits[ASSET_XLM] = { daily: fallbackXlmDaily, untrusted: fallbackXlmUntrusted, spent: fallbackXlmSpent };
  state.assetLimits[ASSET_PRIMARY] = { daily: 0, untrusted: 0, spent: 0 };

  const S = sdk();
  await Promise.allSettled([
    simRead(S, state.walletId, "get_asset_limit", [scU32(ASSET_XLM)], net).then((info) => {
      if (info && typeof info === "object") {
        state.assetLimits[ASSET_XLM] = {
          daily: Number(info.daily_limit || 0) / 1e7,
          untrusted: Number(info.untrusted_limit || 0) / 1e7,
          spent: Number(info.spent || 0) / 1e7,
        };
      }
    }),
    simRead(S, state.walletId, "get_asset_limit", [scU32(ASSET_PRIMARY)], net).then((info) => {
      if (info && typeof info === "object") {
        state.assetLimits[ASSET_PRIMARY] = {
          daily: Number(info.daily_limit || 0) / 1e7,
          untrusted: Number(info.untrusted_limit || 0) / 1e7,
          spent: Number(info.spent || 0) / 1e7,
        };
      }
    }),
  ]);
}

async function refreshAll() {
  renderNetworkPill();
  if (!state.ownerPub) {
    updateButtons();
    return;
  }
  const net = activeNet();
  const S = sdk();
  const [pxRes, balRes] = await Promise.allSettled([
    fetchLiveXlmUsd(),
    getHorizonBalances(state.ownerPub, net),
  ]);
  if (pxRes.status === "fulfilled" && pxRes.value?.xlmUsd) {
    state.xlmUsd = Number(pxRes.value.xlmUsd);
    state.usdcUsd = Number(pxRes.value.usdcUsd || 1.0);
    state.priceSource = pxRes.value.source || "";
  }
  if (balRes.status === "fulfilled" && balRes.value) {
    state.checking = balRes.value;
  }

  if (net.supportsQuantumVault && state.walletId) {
    try {
      state.status = await simRead(S, state.walletId, "status", [], net);
      await refreshVaultAssetLimits();
    } catch {
      state.status = null;
    }
  } else {
    state.status = null;
  }

  renderHomeBuckets();
  await syncBackgroundSession();
}

// ---------- Send View: Bucket Selector + Asset Selector + 1 Smart Send Button ----------

function syncSendSelectorsUi() {
  const net = activeNet();
  const hasVault = Boolean(net.supportsQuantumVault && state.walletId && state.status);
  if (!hasVault && state.sendFrom === "vault") state.sendFrom = "checking";

  const chkBtn = el("send-from-checking");
  const vltBtn = el("send-from-vault");
  if (chkBtn) chkBtn.classList.toggle("active", state.sendFrom === "checking");
  if (vltBtn) {
    vltBtn.disabled = !hasVault;
    vltBtn.classList.toggle("active", state.sendFrom === "vault");
  }

  el("send-asset-xlm")?.classList.toggle("active", state.sendAsset === "XLM");
  el("send-asset-usdc")?.classList.toggle("active", state.sendAsset === "USDC");

  const avail = getSendAvailableBalance();
  if (el("send-avail")) el("send-avail").textContent = `${avail.toFixed(2)} ${state.sendAsset}`;
}

function getSendAvailableBalance() {
  if (state.sendFrom === "checking") {
    return state.sendAsset === "USDC" ? Number(state.checking.usdc || 0) : Number(state.checking.xlm || 0);
  }
  const st = state.status;
  if (!st) return 0;
  return state.sendAsset === "USDC"
    ? Number(st.balance_primary ?? 0) / 1e7
    : Number(st.balance_xlm ?? 0) / 1e7;
}

function updatePreflight() {
  const to = el("send-to").value.trim();
  const amt = Number(el("send-amt").value || 0);
  const asset = state.sendAsset;
  const assetId = asset === "USDC" ? ASSET_PRIMARY : ASSET_XLM;
  const avail = getSendAvailableBalance();
  const title = el("pf-title");
  const detail = el("pf-detail");
  const badge = el("send-route-badge");
  const btn = el("btn-send-smart");

  const setRoute = ({ kind, blocked, badgeText, badgeCls, titleText, titleCls, detailText, btnText, btnCls }) => {
    state.sendRoute = { kind, blocked, label: badgeText };
    badge.textContent = badgeText;
    badge.className = `route-badge ${badgeCls || ""}`.trim();
    title.textContent = titleText;
    title.className = titleCls || "is-info";
    detail.textContent = detailText;
    btn.textContent = btnText;
    btn.className = `btn ${btnCls || "primary"} pill-btn full`;
    btn.disabled = Boolean(blocked || !state.ownerPub);
  };

  if (!to) {
    setRoute({
      kind: state.sendFrom === "checking" ? "checking" : "vault_owner",
      blocked: true,
      badgeText: state.sendFrom === "checking" ? "Checking Direct" : "Quantum Vault",
      titleText: te("pf_ready"),
      titleCls: "is-info",
      detailText: te("pf_hint"),
      btnText: `Send ${asset}`,
      btnCls: "primary",
    });
    return;
  }

  if (!to.includes("*") && !/^[GC][A-Z2-7]{55}$/.test(to)) {
    setRoute({
      kind: "invalid",
      blocked: true,
      badgeText: "Invalid",
      badgeCls: "is-warn",
      titleText: "Invalid Stellar address",
      titleCls: "is-warn",
      detailText: "Enter a G… / C… address (56 chars) or user*domain.com.",
      btnText: "Enter Valid Recipient",
      btnCls: "secondary",
    });
    return;
  }

  if (!Number.isFinite(amt) || amt <= 0) {
    setRoute({
      kind: "invalid",
      blocked: true,
      badgeText: "Enter Amount",
      badgeCls: "is-warn",
      titleText: "Amount must be greater than 0",
      titleCls: "is-warn",
      detailText: `Available: ${avail.toFixed(2)} ${asset}.`,
      btnText: `Send ${asset}`,
      btnCls: "secondary",
    });
    return;
  }

  if (amt > avail + 1e-7) {
    setRoute({
      kind: "insufficient",
      blocked: true,
      badgeText: "Insufficient",
      badgeCls: "is-danger",
      titleText: `Insufficient ${state.sendFrom === "checking" ? "Checking" : "Vault"} ${asset}`,
      titleCls: "is-danger",
      detailText: `Available: ${avail.toFixed(2)} ${asset}.`,
      btnText: `Insufficient ${asset}`,
      btnCls: "secondary",
    });
    return;
  }

  const label = resolveLabelForAddress(to);
  if (state.sendFrom === "checking") {
    const isDepositToOwnVault = Boolean(state.walletId && to === state.walletId && activeNet().supportsQuantumVault);
    if (to.startsWith("C") && !isDepositToOwnVault) {
      setRoute({
        kind: "checking_sac",
        blocked: false,
        badgeText: "Checking → Contract",
        badgeCls: "is-ok",
        titleText: `Transfer ${amt} ${asset} to Contract`,
        titleCls: "is-ok",
        detailText: "Transfers via Soroban SAC from your Checking (G…) account.",
        btnText: `Send ${amt} ${asset} (Checking)`,
        btnCls: "primary",
      });
      return;
    }
    setRoute({
      kind: isDepositToOwnVault ? "checking_deposit_vault" : "checking",
      blocked: false,
      badgeText: isDepositToOwnVault ? "Deposit to Vault" : "Checking Direct",
      badgeCls: "is-ok",
      titleText: isDepositToOwnVault
        ? `Move ${amt} ${asset} into Quantum Vault`
        : `Checking Direct · ${amt} ${asset}${label ? ` to ${label}` : ""}`,
      titleCls: "is-ok",
      detailText: isDepositToOwnVault
        ? "Protects funds behind your ML-DSA-44 per-asset spending caps."
        : `Direct Stellar ${activeNet().label} payment (~0.00001 XLM fee).`,
      btnText: isDepositToOwnVault ? `Deposit ${amt} ${asset} to Vault` : `Send ${amt} ${asset} (Checking Direct)`,
      btnCls: "primary",
    });
    return;
  }

  // Sending from Quantum Vault (C…)
  const st = state.status;
  if (!st) {
    setRoute({
      kind: "blocked",
      blocked: true,
      badgeText: "No Vault",
      badgeCls: "is-warn",
      titleText: "Quantum Vault unavailable",
      titleCls: "is-warn",
      detailText: "Switch to Checking (G…) or activate a Quantum Vault on Testnet.",
      btnText: "Vault Unavailable",
      btnCls: "secondary",
    });
    return;
  }
  if (st.frozen) {
    setRoute({
      kind: "blocked",
      blocked: true,
      badgeText: "Frozen",
      badgeCls: "is-danger",
      titleText: "BLOCKED · Quantum Vault is Frozen",
      titleCls: "is-danger",
      detailText: "Unfreeze with ML-DSA-44 inside Settings → Quantum Shield.",
      btnText: "Vault Frozen",
      btnCls: "danger",
    });
    return;
  }

  const shield = Number(st.mode) === 1;
  const pkEnabled = Boolean(st.passkey_enabled);
  if (!shield) {
    setRoute({
      kind: pkEnabled ? "vault_passkey" : "vault_owner",
      blocked: false,
      badgeText: pkEnabled ? "Vault 0-Gas Passkey" : "Vault Within Cap",
      badgeCls: "is-ok",
      titleText: `Standard Vault · Send ${amt} ${asset}${label ? ` to ${label}` : ""}`,
      titleCls: "is-ok",
      detailText: pkEnabled ? "Gasless WebAuthn Passkey spend." : "Direct Vault send (enable Shield in Settings for daily caps).",
      btnText: pkEnabled ? `Send ${amt} ${asset} (0-Gas Passkey)` : `Send ${amt} ${asset} (Vault)`,
      btnCls: pkEnabled ? "passkey-btn" : "primary",
    });
    return;
  }

  const capInfo = state.assetLimits[assetId] || { daily: 0, untrusted: 0, spent: 0 };
  const rem = Math.max(0, capInfo.daily - capInfo.spent);
  const trusted = state.trustedCache.has(to) || Boolean(label) || to === state.ownerPub;
  const overDaily = capInfo.daily <= 0 || amt > rem + 1e-7;
  const overUntrusted = !trusted && (capInfo.untrusted > 0 ? amt > capInfo.untrusted + 1e-7 : capInfo.daily <= 0);
  const needsPq = overDaily || overUntrusted;

  if (needsPq) {
    if (state.coldPqMode) {
      setRoute({
        kind: "cold_blocked",
        blocked: true,
        badgeText: "Cold-PQ Cap",
        badgeCls: "is-danger",
        titleText: overDaily
          ? `Blocked by Cold-PQ · Exceeds ${asset} daily cap (${rem.toFixed(2)} left)`
          : `Blocked by Cold-PQ · Unknown recipient cap (${capInfo.untrusted.toFixed(2)} ${asset})`,
        titleCls: "is-danger",
        detailText: "ML-DSA-44 key is not stored in this browser. Reduce amount or restore Hot PQ key in Settings → Quantum Shield.",
        btnText: "Blocked by Cold-PQ Cap",
        btnCls: "danger",
      });
      return;
    }
    setRoute({
      kind: "vault_pq",
      blocked: false,
      badgeText: "Vault PQ Spend · ML-DSA-44",
      badgeCls: "is-warn",
      titleText: overDaily
        ? `Above ${asset} daily cap (${rem.toFixed(2)} left) → ML-DSA-44`
        : `Unknown recipient above ${capInfo.untrusted.toFixed(2)} ${asset} → ML-DSA-44`,
      titleCls: "is-warn",
      detailText: "Requires Passcode step-up + NIST FIPS 204 ML-DSA-44 signature.",
      btnText: `PQ Vault Spend ${amt} ${asset} (ML-DSA-44)`,
      btnCls: "ok",
    });
    return;
  }

  if (pkEnabled) {
    setRoute({
      kind: "vault_passkey",
      blocked: false,
      badgeText: "Vault 0-Gas Passkey",
      badgeCls: "is-ok",
      titleText: trusted
        ? `Within Cap · Trusted ${label || shortAddr(to)}`
        : `Within Cap · ${amt} ${asset} (0 Gas)`,
      titleCls: "is-ok",
      detailText: `Remaining ${asset} today: ${rem.toFixed(2)} / ${capInfo.daily.toFixed(2)}. Sponsored via linked Passkey.`,
      btnText: `Send ${amt} ${asset} (0-Gas Passkey)`,
      btnCls: "passkey-btn",
    });
  } else {
    setRoute({
      kind: "vault_owner",
      blocked: false,
      badgeText: "Vault Within Cap",
      badgeCls: "is-ok",
      titleText: trusted
        ? `Safe · Trusted ${label || shortAddr(to)} (${amt} ${asset})`
        : `Within Cap · ${amt} ${asset}`,
      titleCls: "is-ok",
      detailText: `Remaining ${asset} today: ${rem.toFixed(2)} / ${capInfo.daily.toFixed(2)}.`,
      btnText: `Send ${amt} ${asset} (Vault Within Cap)`,
      btnCls: "primary",
    });
  }
}

// ---------- Inline Modals & Honest Step-Up Authorization ----------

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
    in1.type = type1;
    in1.placeholder = ph1;
    in1.value = val1;
    el("modal-f2").classList.toggle("hidden", !label2);
    if (label2) {
      el("modal-lbl2").textContent = label2;
      in2.type = type2;
      in2.placeholder = ph2;
      in2.value = val2;
    }
    el("modal-ok").textContent = okLabel;
    bd.classList.remove("hidden");
    setTimeout(() => in1.focus(), 20);

    const done = (val) => {
      bd.classList.add("hidden");
      form.removeEventListener("submit", onSubmit);
      el("modal-cancel").removeEventListener("click", onCancel);
      window.removeEventListener("keydown", onKey);
      in1.value = "";
      in2.value = "";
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

// Honest Policy-Aware Transaction Review & Step-Up Passcode Gate (ZERO fake off-chain Passkey "verify"!)
async function authorizeTx({
  badge = "CONFIRM TX",
  title = "Confirm Transaction",
  rows = [],
  danger = false,
  requirePasscode = false,
  policyTitle = "Transaction Review",
  policyDesc = "",
  okLabel = "Confirm & Sign",
} = {}) {
  const hasVault = await hasPinVault();
  const needPasscode = Boolean(hasVault && requirePasscode);

  const resultPass = await new Promise((resolve) => {
    const bd = el("tx-auth-modal");
    const form = el("txa-form");
    const passWrap = el("txa-pass-wrap");
    const passIn = el("txa-pass");
    const errEl = el("txa-err");
    const okBtn = el("txa-ok");
    const cancelBtn = el("txa-cancel");

    el("txa-badge").textContent = badge;
    el("txa-net").textContent = activeNet().label;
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
    polBox.className = `txa-policy ${danger ? "is-danger" : ""}`.trim();
    el("txa-pol-title").textContent = policyTitle;
    el("txa-pol-desc").textContent = policyDesc || (
      needPasscode
        ? "High-privilege action: confirm your Browser Passcode to decrypt signing keys locally."
        : `Review details before signing on Stellar ${activeNet().label}.`
    );

    passWrap.classList.toggle("hidden", !needPasscode);
    passIn.value = "";
    errEl.textContent = "";
    errEl.classList.add("hidden");
    okBtn.textContent = okLabel;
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
    const onCancel = () => { cleanup(); resolve(null); };
    const onKey = (ev) => { if (ev.key === "Escape") onCancel(); };
    const onSubmit = async (ev) => {
      ev.preventDefault();
      if (needPasscode) {
        const entered = passIn.value.trim();
        if (!entered) {
          errEl.textContent = "Please enter your Browser Passcode.";
          errEl.classList.remove("hidden");
          passIn.focus();
          return;
        }
        okBtn.disabled = true;
        errEl.classList.add("hidden");
        const valid = await verifyPinVaultPasscode(entered);
        if (!valid) {
          okBtn.disabled = false;
          errEl.textContent = "Incorrect passcode — action blocked.";
          errEl.classList.remove("hidden");
          passIn.select();
          return;
        }
        sessionPasscode = entered;
        cleanup();
        resolve(entered);
        return;
      }
      cleanup();
      resolve("__OK__");
    };
    form.addEventListener("submit", onSubmit);
    cancelBtn.addEventListener("click", onCancel);
    window.addEventListener("keydown", onKey);
  });

  if (resultPass === null) throw new Error("Transaction cancelled");
  return { passcode: resultPass === "__OK__" ? sessionPasscode : resultPass };
}

// ---------- Persistent Background Passkey Bridge (Survives Popup Close!) ----------

async function syncPasskeyBgBanner() {
  const box = el("pk-bg-pending");
  if (!box) return;
  try {
    const resp = await chrome.runtime.sendMessage({ type: "EXT_PASSKEY_STATUS" });
    const bg = resp?.state;
    if (!bg || bg.status !== "pending") {
      box.classList.add("hidden");
      return;
    }
    const leftSec = Math.max(0, Math.ceil((Number(bg.expiresAt || 0) - Date.now()) / 1000));
    el("pk-bg-title").textContent = `Pending Passkey (${bg.action}) · ${leftSec}s`;
    el("pk-bg-desc").textContent = bg.summary || "Waiting for Bluetooth / Phone approval in background…";
    box.classList.remove("hidden");
  } catch {
    box.classList.add("hidden");
  }
}

function requestMobilePasskey({ action, challengeHex, summary, openHybridImmediately = false, meta = null }) {
  return new Promise(async (resolve, reject) => {
    const bd = el("pk-modal");
    const statusTxt = el("pkm-status-txt");
    const openBtn = el("pkm-open-hybrid");
    const cancelBtn = el("pkm-cancel");
    let stopped = false;
    let uiTimer = null;
    let sid = "";
    let hybridUrl = "";

    const cleanup = () => {
      stopped = true;
      if (uiTimer) clearInterval(uiTimer);
      bd.classList.add("hidden");
      cancelBtn.removeEventListener("click", onCancel);
      openBtn.removeEventListener("click", onOpenHybrid);
      window.removeEventListener("keydown", onKey);
      syncPasskeyBgBanner();
    };
    const onCancel = async () => {
      cleanup();
      chrome.runtime.sendMessage({ type: "EXT_PASSKEY_CANCEL", sid }).catch(() => {});
      reject(new Error("Passkey request cancelled"));
    };
    const onKey = (ev) => { if (ev.key === "Escape") onCancel(); };
    const onOpenHybrid = () => {
      if (hybridUrl) chrome.tabs.create({ url: hybridUrl });
    };

    try {
      const startResp = await chrome.runtime.sendMessage({
        type: "EXT_PASSKEY_START",
        action,
        walletId: state.walletId,
        challengeHex,
        credIdHex: state.passkeyCredId || "",
        label: state.name || "Bell Wallet",
        summary,
        openHybridImmediately,
        meta,
      });
      if (!startResp?.ok || !startResp.state?.sid) {
        throw new Error(startResp?.error || "Could not start Passkey session");
      }
      const st0 = startResp.state;
      sid = st0.sid;
      hybridUrl = st0.hybridUrl || `${st0.url}&hybrid=1`;

      const titles = {
        register: "Link Optional 0-Gas Passkey",
        checkin: "0-Gas Passkey Check-In",
        send: "Approve 0-Gas Send on Phone",
      };
      el("pkm-title").textContent = titles[action] || "Mobile Passkey";
      el("pkm-badge").textContent = action === "register" ? "NEW PASSKEY · P-256" : "0-GAS PASSKEY · P-256";
      renderSafeQr(el("pkm-qr"), st0.url);
      statusTxt.textContent = "Scan QR on iPhone/Android or use Bluetooth…";
      bd.classList.remove("hidden");

      cancelBtn.addEventListener("click", onCancel);
      openBtn.addEventListener("click", onOpenHybrid);
      window.addEventListener("keydown", onKey);

      uiTimer = setInterval(async () => {
        if (stopped) return;
        try {
          const pr = await chrome.runtime.sendMessage({ type: "EXT_PASSKEY_STATUS", sid });
          const pd = pr?.state;
          if (!pd || pd.status === "expired") {
            cleanup();
            chrome.runtime.sendMessage({ type: "EXT_PASSKEY_CANCEL", sid, clearOnly: true }).catch(() => {});
            reject(new Error(pd?.error || "Passkey QR session expired — please try again."));
            return;
          }
          if (pd.status === "rejected") {
            cleanup();
            chrome.runtime.sendMessage({ type: "EXT_PASSKEY_CANCEL", sid, clearOnly: true }).catch(() => {});
            reject(new Error("Cancelled on mobile device."));
            return;
          }
          if (pd.status === "completed" && pd.result) {
            cleanup();
            chrome.runtime.sendMessage({ type: "EXT_PASSKEY_CANCEL", sid, clearOnly: true }).catch(() => {});
            resolve({ result: pd.result, challengeHex: pd.challengeHex });
            return;
          }
          const leftSec = Math.max(0, Math.ceil((Number(pd.expiresAt || 0) - Date.now()) / 1000));
          statusTxt.textContent = `Waiting for biometric approval… (${leftSec}s)`;
        } catch {}
      }, 1000);
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}

async function finalizePasskeyRegistration(res, expectedChallengeHex, passcode = "") {
  if (!res?.pk65Hex || !res?.authDataHex || !res?.clientDataJsonHex || !res?.sigHex) {
    throw new Error("Missing WebAuthn Proof-of-Possession signature — registration rejected for safety.");
  }
  await verifyWebAuthnAssertionLocal({
    pk65Hex: res.pk65Hex,
    expectedChallengeHex,
    authDataHex: res.authDataHex,
    clientDataJsonHex: res.clientDataJsonHex,
    sigHex: res.sigHex,
    // v4.1.0: mandatory RP binding — never verify a passkey assertion without it.
    expectedRpId: "bell.astroteam.site",
    expectedOrigin: "https://bell.astroteam.site",
  });

  const net = activeNet();
  const S = sdk();
  const pk65 = fromHex(res.pk65Hex);
  const st = await simRead(S, state.walletId, "status", [], net);
  const kp = await ownerKeypair(passcode);
  let sigVal = S.xdr.ScVal.scvVoid();
  if (Number(st.mode) === 1) {
    const pqSkHex = await resolvePqSecretKey(passcode);
    const msg = await walletMsg(state.walletId, ACT_SET_PASSKEY, BigInt(st.nonce), pk65, net.passphrase);
    sigVal = scBytes(ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES }));
  }
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("set_passkey", scBytes(pk65), sigVal)],
    `Link Passkey (${res.deviceLabel || "Mobile"})`,
    net,
  );
  recordSessionTx(`Link Passkey (${res.deviceLabel || "Mobile"})`, hash);
  state.passkeyCredId = res.credIdHex || "";
  state.passkeyLabel = res.deviceLabel || "Mobile Passkey";
  toast("✓ WebCrypto PoP verified & Passkey linked on-chain!");
  await refreshAll();
  await persistActiveVault("Save linked Passkey into your encrypted Bell Wallet vault.", null, passcode);
}

async function resumeCompletedBackgroundPasskey() {
  if (!state.walletId || !activeNet().supportsQuantumVault) return;
  try {
    const resp = await chrome.runtime.sendMessage({ type: "EXT_PASSKEY_STATUS" });
    const bg = resp?.state;
    if (!bg || bg.walletId !== state.walletId) return;
    if (bg.status === "completed" && bg.result && bg.action === "register") {
      await chrome.runtime.sendMessage({ type: "EXT_PASSKEY_CANCEL", sid: bg.sid, clearOnly: true });
      const { passcode } = await authorizeTx({
        badge: "FINISH PASSKEY LINK",
        title: "Complete Background Passkey Registration",
        rows: [
          ["Device", bg.result.deviceLabel || "Passkey Device"],
          ["Check", "Local WebCrypto P-256 PoP Verification"],
        ],
        requirePasscode: Number(state.status?.mode || 0) === 1,
        okLabel: "Verify PoP & Link On-Chain",
      });
      await finalizePasskeyRegistration(bg.result, bg.challengeHex, passcode);
    }
  } catch (e) {
    toast(e.message || "Could not complete background Passkey registration");
  }
}

// ---------- Quantum Vault 1-TX Deterministic Activation & Deposit ----------

async function activateQuantumVaultFlow(initialDepositXlm = 0) {
  const net = activeNet();
  if (!net.supportsQuantumVault) throw new Error("Quantum Vault is currently a Stellar Protocol 30 Testnet Preview.");
  if (!state.ownerPub) throw new Error("No Checking account in this popup — restore or add an account first.");

  const chk = await getHorizonBalances(state.ownerPub, net);
  state.checking = chk;
  if (!chk.exists || chk.xlm < 2) {
    throw new Error("Fund Testnet Checking first (click Testnet Faucet on Home) before activating Quantum Vault.");
  }

  const dailyDefault = Number(el("cfg-limit")?.value || 25);
  const untrustedDefault = Math.min(dailyDefault, Number(el("cfg-untrusted")?.value || 5));

  const { passcode } = await authorizeTx({
    badge: "ACTIVATE VAULT · ML-DSA-44",
    title: "Activate Quantum Vault (Deterministic)",
    rows: [
      ["Checking Owner", shortAddr(state.ownerPub)],
      ["XLM Daily / Unk Cap", `${dailyDefault} XLM / ${untrustedDefault} XLM`],
      ["Exit Cooldown", "24h (17,280 ledgers)"],
      ...(initialDepositXlm > 0 ? [["Initial Deposit", `${initialDepositXlm} XLM`]] : []),
    ],
    // v4.1.1: do not re-ask for a passcode the popup already holds. The passcode IS still
    // required while the PQ secret is only inside the encrypted vault, because the next step
    // (unlockAccountSecretFromVault below) cannot decrypt it without a real passcode.
    requirePasscode: !state.ownerSecret || !state.pqSkHex,
    policyTitle: "NIST FIPS 204 ML-DSA-44 Shield",
    policyDesc: "Deploys a deterministic C… Quantum Vault recoverable from your 12-word phrase, initialized atomically with init_shielded.",
    okLabel: "Activate Vault",
  });

  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const vaultIndex = Number(state.vaultIndex || 0);
  const salt = await deriveDeterministicVaultSalt(kp.publicKey(), vaultIndex);
  const predictedCid = predictContractId(S, kp.publicKey(), salt, net.passphrase);

  // Derive or unlock deterministic ML-DSA-44 keypair
  let pqPkHex = state.pqPkHex;
  let pqSkHex = state.pqSkHex;
  let pqSeedHex = state.pqSeedHex;
  if (!pqPkHex || !pqSkHex) {
    const { account } = await unlockAccountSecretFromVault(passcode);
    if (account?.pqPkHex && account?.pqSkHex) {
      pqPkHex = account.pqPkHex;
      pqSkHex = account.pqSkHex;
      pqSeedHex = account.pqSeedHex || "";
    } else if (account?.mnemonic) {
      const seed = await derivePqSeedFromMnemonic(account.mnemonic, vaultIndex);
      const pq = ml_dsa44.keygen(seed);
      pqSeedHex = toHex(seed);
      pqPkHex = toHex(pq.publicKey);
      pqSkHex = toHex(pq.secretKey);
    } else {
      const seed = crypto.getRandomValues(new Uint8Array(32));
      const pq = ml_dsa44.keygen(seed);
      pqSeedHex = toHex(seed);
      pqPkHex = toHex(pq.publicKey);
      pqSkHex = toHex(pq.secretKey);
    }
  }

  let alreadyInit = false;
  try {
    const existingSt = await simRead(S, predictedCid, "status", [], net);
    if (existingSt && existingSt.owner) alreadyInit = true;
  } catch { /* not initialized yet */ }

  if (!alreadyInit) {
    toast("Deploying deterministic Quantum Vault…");
    try {
      const { hash: depHash } = await submitSorobanTx(
        S,
        kp,
        [S.Operation.createCustomContract({ address: new S.Address(kp.publicKey()), wasmHash: fromHex(WALLET_CONFIG.wasmHash), salt })],
        "Deploy Quantum Vault",
        net,
      );
      recordSessionTx("Deploy Quantum Vault", depHash);
    } catch (e) {
      if (!/already exists|existing/i.test(String(e.message || e))) throw e;
    }

    toast("Initializing Quantum Shield (init_shielded)…");
    const dailyStroops = BigInt(Math.max(1, Math.round(dailyDefault * 1e7)));
    const untrustedStroops = BigInt(Math.max(0, Math.min(Math.round(dailyDefault * 1e7), Math.round(untrustedDefault * 1e7))));
    const c = new S.Contract(predictedCid);
    const { hash: initHash } = await submitSorobanTx(
      S,
      kp,
      [c.call(
        "init_shielded",
        scAddr(kp.publicKey()),
        scAddr(WALLET_CONFIG.circleUsdcSac),
        scAddr(WALLET_CONFIG.nativeSac),
        scBytes(fromHex(pqPkHex)),
        scI128(dailyStroops),
        scI128(untrustedStroops),
        scU32(17280),
        scU32(MIN_EXIT_COOLDOWN),
      )],
      "Init Quantum Shield (1-TX)",
      net,
    );
    recordSessionTx("Init Quantum Shield", initHash);
  }

  state.walletId = predictedCid;
  state.pqPkHex = pqPkHex;
  state.pqSkHex = pqSkHex;
  state.pqSeedHex = pqSeedHex;
  state.coldPqMode = false;
  state.hasPqKey = true;

  if (initialDepositXlm > 0) {
    const depStroops = BigInt(Math.round(initialDepositXlm * 1e7));
    const { hash: fundHash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(predictedCid).call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(depStroops))],
      `Deposit ${initialDepositXlm} XLM to Vault`,
      net,
    );
    recordSessionTx(`Deposit ${initialDepositXlm} XLM to Vault`, fundHash);
  }

  await persistActiveVault("Save activated Quantum Vault into your encrypted vault.", null, passcode);
  await refreshAll();
  toast(initialDepositXlm > 0
    ? `✓ Quantum Vault activated · deposited ${Number(initialDepositXlm).toFixed(2)} XLM from Checking`
    : "✓ Quantum Vault activated (empty vault — move XLM in with + Deposit)");
}

// v4.1.1 (fix 5): ONE reserve constant shared by availability math, modal max and validation.
const VAULT_DEPOSIT_RESERVE_XLM = 2;

function spendableCheckingXlm() {
  const bal = Number(state.checking.xlm || 0);
  if (!Number.isFinite(bal)) return 0;
  return Math.max(0, Math.floor((bal - VAULT_DEPOSIT_RESERVE_XLM) * 100) / 100);
}

async function depositToVaultFlow(suggestedXlm = 0) {
  // v4.1.1 (fix 3): with no vault, activate WITH an initial deposit — never deploy an empty vault
  // and call it a successful deposit.
  if (!state.walletId) {
    const avail = spendableCheckingXlm();
    const want = Number(suggestedXlm) > 0 ? Number(suggestedXlm) : Math.min(25, avail);
    const initial = Math.min(want, avail);
    if (initial < 1) {
      throw new Error(`Quantum Vault is not activated yet, and Checking has only ${Number(state.checking.xlm || 0).toFixed(2)} XLM. Keep ${VAULT_DEPOSIT_RESERVE_XLM} XLM for fees and fund at least ${(VAULT_DEPOSIT_RESERVE_XLM + 1).toFixed(2)} XLM first.`);
    }
    await activateQuantumVaultFlow(Math.round(initial * 100) / 100);
    return;
  }
  const availXlm = spendableCheckingXlm();
  if (availXlm < 1) {
    throw new Error(`Not enough spendable XLM in Checking — keep ${VAULT_DEPOSIT_RESERVE_XLM} XLM for Stellar fees (available: ${availXlm.toFixed(2)} XLM).`);
  }
  const prefill = Math.min(Math.max(Number(suggestedXlm) || 0, 1), availXlm);
  const valStr = await openModal({
    title: "Deposit XLM to Quantum Vault",
    desc: `Move XLM from Checking (G…) into your ML-DSA-44 Vault (${shortAddr(state.walletId)}). Available to deposit: ${availXlm.toFixed(2)} XLM (${VAULT_DEPOSIT_RESERVE_XLM} XLM stays in Checking for fees).`,
    label1: "Amount (XLM)",
    type1: "number",
    ph1: "e.g. 25",
    val1: prefill.toFixed(2),
    okLabel: "Deposit to Vault",
  });
  if (valStr === null) return;
  const amt = Number(valStr);
  if (!Number.isFinite(amt) || amt <= 0) throw new Error("Enter a valid deposit amount > 0");
  if (amt > availXlm) throw new Error(`Maximum deposit is ${availXlm.toFixed(2)} XLM — keep ${VAULT_DEPOSIT_RESERVE_XLM} XLM in Checking for Stellar fees.`);

  const S = sdk();
  const net = activeNet();
  // v4.1.1 (fix 1): hydrate the signer silently first, then review (passcode only if hydration failed).
  await hydrateOwnerSecretSilently();
  const { passcode } = await authorizeTx({
    badge: "DEPOSIT TO VAULT",
    title: `Deposit ${amt.toFixed(2)} XLM`,
    rows: [
      ["From", `Checking (${shortAddr(state.ownerPub)})`],
      ["To Vault", shortAddr(state.walletId)],
      ["Amount", `${amt.toFixed(2)} XLM`],
      ["On-Chain Call", "deposit(from, asset=2, amount)"],
    ],
    requirePasscode: !state.ownerSecret,
    okLabel: `Deposit ${amt.toFixed(2)} XLM`,
  });
  const kp = await ownerKeypair(passcode);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(BigInt(Math.round(amt * 1e7))))],
    `Deposit ${amt.toFixed(2)} XLM to Vault`,
    net,
  );
  recordSessionTx(`Deposit ${amt.toFixed(2)} XLM to Vault`, hash);
  toast(`✓ Protected +${amt.toFixed(2)} XLM in Quantum Vault!`);
  await refreshAll();
}

// ---------- Direct Activity Feed (Horizon + Soroban RPC Events) ----------

async function refreshActivity() {
  const ul = el("activity-list");
  ul.replaceChildren();
  for (let i = 0; i < 2; i += 1) {
    const sk = document.createElement("li");
    sk.className = "skel skel-row";
    ul.appendChild(sk);
  }

  const net = activeNet();
  el("act-sub").textContent = `Direct on-chain history from Stellar ${net.label} Horizon & Soroban RPC (Checking + Vault).`;

  const rows = [];
  for (const s of state.sessionTxs.filter((x) => x.network === net.id)) {
    rows.push({ title: s.label, hash: s.hash, ok: true, sub: "Just now · Session", source: "session" });
  }
  if (state.ownerPub) {
    try {
      const direct = await getDirectActivity(
        state.ownerPub,
        net.supportsQuantumVault ? state.walletId : "",
        net,
        15,
      );
      for (const it of direct) {
        if (rows.some((x) => x.hash === it.hash)) continue;
        const when = (it.createdAt || "").slice(0, 16).replace("T", " ");
        const srcTag = it.source === "vault" ? "Vault" : "Checking";
        rows.push({
          title: it.title,
          hash: it.hash,
          ok: it.ok,
          sub: `${srcTag}${when ? ` · ${when}` : ""}`,
        });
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
    badge.appendChild(makeSvg(item.ok ? ["M5 13l4 4L19 7"] : ["M18 6L6 18", "M6 6l12 12"], 14));
    const meta = document.createElement("div");
    meta.className = "act-meta";
    const st = document.createElement("strong");
    st.textContent = item.title;
    const sm = document.createElement("small");
    sm.textContent = item.sub || `Stellar ${net.label}`;
    meta.append(st, sm);
    left.append(badge, meta);

    const a = document.createElement("a");
    a.className = "act-link";
    a.href = `${net.explorer}/tx/${encodeURIComponent(item.hash)}`;
    a.target = "_blank";
    a.rel = "noreferrer";
    a.textContent = `${item.hash.slice(0, 6)}… ↗`;
    li.append(left, a);
    ul.appendChild(li);
  }
}

// ---------- Fast 1-TX Direct Horizon DEX Swap (XLM <-> USDC ONLY) ----------

function syncSwapMetaUi() {
  const from = el("swap-from")?.value || "XLM";
  const to = el("swap-to")?.value || "USDC";
  if (el("swap-from-dot")) el("swap-from-dot").className = `swap-tok-dot ${from.toLowerCase()}`;
  if (el("swap-to-dot")) el("swap-to-dot").className = `swap-tok-dot ${to.toLowerCase()}`;

  const chkBal = from === "USDC" ? Number(state.checking.usdc || 0) : Number(state.checking.xlm || 0);
  const vltBal = activeNet().supportsQuantumVault && state.status
    ? (from === "USDC" ? Number(state.status.balance_primary ?? 0) / 1e7 : Number(state.status.balance_xlm ?? 0) / 1e7)
    : 0;

  if (el("swap-from-bal")) el("swap-from-bal").textContent = `Checking: ${chkBal.toFixed(2)} ${from}`;
  const amt = Number(el("swap-amt")?.value || 0);
  const px = from === "USDC" ? state.usdcUsd : state.xlmUsd;
  if (el("swap-pay-usd")) el("swap-pay-usd").textContent = `≈ $${(amt * px).toFixed(2)}`;

  // Show helpful Vault-to-Checking banner when user has funds in Vault and not enough in Checking
  const banner = el("swap-vault-banner");
  if (banner) {
    const needVaultWithdraw = activeNet().supportsQuantumVault && vltBal > 0.1 && (chkBal < amt || chkBal < 0.1);
    banner.classList.toggle("hidden", !needVaultWithdraw);
    if (needVaultWithdraw) {
      el("swap-vault-note-p").textContent = `Checking has ${chkBal.toFixed(2)} ${from}, while Quantum Vault holds ${vltBal.toFixed(2)} ${from}. Withdraw to Checking first for an instant 1-TX swap.`;
    }
  }
}

async function refreshSwapQuote() {
  syncSwapMetaUi();
  const from = el("swap-from")?.value || "XLM";
  const to = el("swap-to")?.value || "USDC";
  if (from === to) return;
  const amt = Math.max(0.1, Number(el("swap-amt")?.value || 10));
  const net = activeNet();
  try {
    const q = await getHorizonDexQuote(from, to, amt, state.swapSlippageBps, net);
    if (q.ok) {
      state.lastQuote = q;
      el("swap-out-num").textContent = Number(q.estimatedOut).toFixed(4);
      const toPx = to === "USDC" ? state.usdcUsd : state.xlmUsd;
      el("swap-recv-usd").textContent = `≈ $${(Number(q.estimatedOut) * toPx).toFixed(2)}`;
      el("swap-min-out").textContent = `Min: ${q.minOut} ${q.to}`;
      el("swap-quote-title").textContent = `1 ${q.from} ≈ ${Number(q.rate).toFixed(4)} ${q.to}`;
      const det = el("swap-quote-detail");
      det.textContent = q.poolAvailable
        ? `1-TX Direct · Fee ${q.networkFeeXlm} XLM`
        : `No ${net.label} Horizon pool for amount`;
      det.className = q.poolAvailable ? "is-ok" : "is-warn";
      const dexPill = el("swap-dex-pill");
      dexPill.textContent = q.poolAvailable ? `${net.label} 1-TX DEX` : "No Pool";
      dexPill.className = `dex-pill ${q.poolAvailable ? "" : "is-warn"}`.trim();
      el("swap-route-tag").textContent = q.poolAvailable ? "Direct Horizon" : "Ref Quote Only";
      updateButtons();
    }
  } catch {}
}

// ---------- Contacts (Delete calls set_trusted_contact(addr, false) when Shielded!) ----------

function renderContacts() {
  const ul = el("contact-list");
  ul.replaceChildren();
  const list = loadAddressBook();
  if (!list.length) {
    const li = document.createElement("li");
    const sp = document.createElement("span");
    sp.className = "muted";
    sp.textContent = "No named contacts saved yet.";
    li.appendChild(sp);
    ul.appendChild(li);
    return;
  }
  for (const c of list) {
    const li = document.createElement("li");
    const left = document.createElement("div");
    const st = document.createElement("strong");
    st.className = "list-title";
    st.textContent = c.label;
    const sm = document.createElement("small");
    sm.className = "mono list-sub";
    sm.textContent = shortAddr(c.address);
    left.append(st, sm);
    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "btn danger sm";
    rm.textContent = "×";
    rm.addEventListener("click", () => guard(async () => {
      const net = activeNet();
      const shieldActive = Boolean(net.supportsQuantumVault && state.walletId && state.status && Number(state.status.mode) === 1);
      if (shieldActive) {
        if (state.coldPqMode) {
          throw new Error("Cold-PQ Mode active: restore your ML-DSA-44 key in Settings → Quantum Shield to revoke on-chain trust.");
        }
        const { passcode } = await authorizeTx({
          badge: "REVOKE TRUST · ON-CHAIN",
          title: `Remove ${c.label} from Whitelist`,
          danger: true,
          rows: [
            ["Contact", c.label],
            ["Address", shortAddr(c.address)],
            ["On-Chain Call", "set_trusted_contact(addr, false)"],
          ],
          requirePasscode: true,
          okLabel: "Revoke On-Chain & Remove",
        });
        const S = sdk();
        const kp = await ownerKeypair(passcode);
        const pqSkHex = await resolvePqSecretKey(passcode);
        const curSt = await simRead(S, state.walletId, "status", [], net);
        const payload = concatBytes(enc.encode(c.address), new Uint8Array([0]));
        const msg = await walletMsg(state.walletId, ACT_SET_TRUSTED, BigInt(curSt.nonce), payload, net.passphrase);
        const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
        const { hash } = await submitSorobanTx(
          S,
          kp,
          [new S.Contract(state.walletId).call("set_trusted_contact", scAddr(c.address), scBool(false), scBytes(sig))],
          `Untrust ${c.label}`,
          net,
        );
        recordSessionTx(`Untrust ${c.label}`, hash);
        await refreshAll();
      }
      state.trustedCache.delete(c.address);
      removeAddressBookEntry(c.address);
      renderContacts();
      toast(`Removed ${c.label}${shieldActive ? " & revoked on-chain trust" : ""}`);
    }));
    li.append(left, rm);
    ul.appendChild(li);
  }
}

function renderSendContactChips() {
  const host = el("send-contact-chips");
  host.replaceChildren();
  if (state.sendFrom === "vault" && state.ownerPub) {
    const selfBtn = document.createElement("button");
    selfBtn.type = "button";
    selfBtn.className = "btn ghost xs";
    selfBtn.textContent = "My Checking (G…)";
    selfBtn.addEventListener("click", () => { el("send-to").value = state.ownerPub; updatePreflight(); });
    host.appendChild(selfBtn);
  } else if (state.sendFrom === "checking" && state.walletId && activeNet().supportsQuantumVault) {
    const vltBtn = document.createElement("button");
    vltBtn.type = "button";
    vltBtn.className = "btn ghost xs";
    vltBtn.textContent = "My Quantum Vault (C…)";
    vltBtn.addEventListener("click", () => { el("send-to").value = state.walletId; updatePreflight(); });
    host.appendChild(vltBtn);
  }
  for (const c of loadAddressBook().slice(0, 4)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn ghost xs";
    b.textContent = c.label;
    b.addEventListener("click", () => { el("send-to").value = c.address; updatePreflight(); });
    host.appendChild(b);
  }
}

function renderAccountsList() {
  const ul = el("accounts-list");
  ul.replaceChildren();
  if (!state.accounts.length) {
    const li = document.createElement("li");
    const sp = document.createElement("span");
    sp.className = "muted";
    sp.textContent = "No accounts loaded yet.";
    li.appendChild(sp);
    ul.appendChild(li);
    return;
  }
  for (const acc of state.accounts) {
    const key = getAccountKey(acc);
    const isActive = key === state.activeAccountKey;
    const li = document.createElement("li");
    const left = document.createElement("div");
    const st = document.createElement("strong");
    st.className = "list-title";
    st.textContent = `${acc.name || "Wallet"}${isActive ? " (Active)" : ""}`;
    const sm = document.createElement("small");
    sm.className = "mono list-sub";
    sm.textContent = acc.walletId ? `${shortAddr(acc.ownerPub)} · ${shortAddr(acc.walletId)}` : `${shortAddr(acc.ownerPub)} · Checking`;
    left.append(st, sm);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn xs " + (isActive ? "ok" : "ghost");
    btn.textContent = isActive ? "Active" : "Switch";
    btn.addEventListener("click", async () => {
      applyAccount(acc);
      await refreshAll();
      showView("home");
      toast(`Switched to ${acc.name || "Wallet"}`);
    });
    li.append(left, btn);
    ul.appendChild(li);
  }
}

// ---------- Recovery Phrase & Keys (On-Demand Vault Decrypt + Seed Alignment Check) ----------

let recCountdown = null;
let tempRevealedSecrets = { mnemonic: "", ownerSecret: "", pqSeedHex: "" };

function hideRecoverySecrets() {
  if (recCountdown) { clearInterval(recCountdown); recCountdown = null; }
  tempRevealedSecrets = { mnemonic: "", ownerSecret: "", pqSeedHex: "" };
  el("rec-locked")?.classList.remove("hidden");
  el("rec-revealed")?.classList.add("hidden");
  el("rec-verify-banner")?.classList.add("hidden");
  el("rec-seed-grid")?.replaceChildren();
  if (el("rec-owner-sk")) el("rec-owner-sk").textContent = "—";
  if (el("rec-contract-id")) el("rec-contract-id").textContent = "—";
  if (el("rec-pq-seed")) el("rec-pq-seed").textContent = "—";
}

async function revealRecoverySecretsUi(account) {
  el("rec-locked").classList.add("hidden");
  el("rec-revealed").classList.remove("hidden");

  const mnemonic = String(account?.mnemonic || "").trim();
  const ownerSecret = String(account?.ownerSecret || state.ownerSecret || "");
  const pqSeedHex = String(account?.pqSeedHex || "");
  tempRevealedSecrets = { mnemonic, ownerSecret, pqSeedHex };

  const words = mnemonic ? mnemonic.split(/\s+/) : [];
  const hasSeed = words.length >= 12;
  el("rec-seed-wrap").classList.toggle("hidden", !hasSeed);
  el("rec-legacy-note").classList.toggle("hidden", hasSeed);

  if (hasSeed) {
    const grid = el("rec-seed-grid");
    grid.replaceChildren();
    words.forEach((word, idx) => {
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

  el("rec-owner-sk").textContent = ownerSecret || "—";
  el("rec-contract-id").textContent = state.walletId || "Not activated yet";
  el("rec-pq-wrap").classList.toggle("hidden", !pqSeedHex);
  if (pqSeedHex) el("rec-pq-seed").textContent = pqSeedHex;

  // Verify derived owner & ML-DSA-44 key hash against on-chain WalletStatus
  const banner = el("rec-verify-banner");
  const bTitle = el("rec-verify-title");
  const bDesc = el("rec-verify-desc");
  if (hasSeed && activeNet().supportsQuantumVault && state.walletId && state.status) {
    banner.classList.remove("hidden");
    banner.className = "rec-warn mb-sm";
    bTitle.textContent = "Verifying seed against on-chain Vault…";
    bDesc.textContent = "";
    try {
      const S = sdk();
      const derivedSec = await deriveStellarSecretFromMnemonic(mnemonic, Number(account?.vaultIndex || 0));
      const derivedG = S.Keypair.fromSecret(derivedSec).publicKey();
      const derivedPq = ml_dsa44.keygen(await derivePqSeedFromMnemonic(mnemonic, Number(account?.vaultIndex || 0)));
      const derivedPqHash = toHex(await sha256(derivedPq.publicKey)).toLowerCase();

      const onChainOwner = String(state.status.owner || "");
      const onChainHash = statusBytesToHex(state.status.mldsa_pk_hash);
      const ownerMatch = !onChainOwner || onChainOwner === derivedG;
      const pqShieldOn = Number(state.status.mode || 0) === 1;
      const pqMatch = !pqShieldOn || !onChainHash || /^0+$/.test(onChainHash) || onChainHash === derivedPqHash;

      if (!ownerMatch || !pqMatch) {
        banner.className = "rec-warn is-danger-box mb-sm";
        bTitle.textContent = "WARNING · Seed Rotated / Guardian-Managed";
        bDesc.textContent = !ownerMatch
          ? "On-chain Vault owner differs from this 12-word phrase (likely rotated via Guardians). Export an encrypted .bellkey.json backup!"
          : "Your on-chain ML-DSA-44 key was rotated and no longer matches this 12-word phrase. Keep a fresh .bellkey.json backup safe!";
      } else {
        banner.className = "rec-warn is-ok-box mb-sm";
        bTitle.textContent = "Verified · Matches On-Chain Owner & ML-DSA-44 Key";
        bDesc.textContent = "This 12-word phrase recovers both your Checking (G…) and your Quantum Vault (C…).";
      }
    } catch {
      banner.classList.add("hidden");
    }
  } else {
    banner.classList.add("hidden");
  }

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

// ---------- Guard Helper & Event Wiring ----------

async function guard(fn) {
  try { await fn(); } catch (e) { toast(e.message || String(e)); }
}

const openOnboarding = () => chrome.runtime.sendMessage({ type: "EXT_OPEN_ONBOARDING" });
el("btn-start-onboarding").addEventListener("click", openOnboarding);
el("btn-lock-onboard").addEventListener("click", openOnboarding);
el("btn-add-account").addEventListener("click", openOnboarding);
el("btn-acc-pill").addEventListener("click", () => showView(state.ownerPub ? "set-accounts" : "home"));
el("btn-mode-jump").addEventListener("click", () => showView(state.ownerPub ? "set-shield" : "home"));
el("btn-pk-jump").addEventListener("click", () => showView(state.ownerPub ? "set-passkey" : "home"));
el("btn-copy-quick").addEventListener("click", async () => {
  if (!state.ownerPub) return;
  await navigator.clipboard.writeText(state.ownerPub);
  toast("Copied Checking (G…)");
});
el("btn-qr-quick").addEventListener("click", () => { if (state.ownerPub) showView("recv"); });

// Mainnet / Testnet Pill Toggle
el("btn-net-toggle").addEventListener("click", () => guard(async () => {
  const next = state.networkId === "testnet" ? "mainnet" : "testnet";
  state.networkId = next;
  await chrome.runtime.sendMessage({ type: "EXT_SET_NETWORK", network: next });
  renderNetworkPill();
  toast(`Switched to Stellar ${activeNet().label}`);
  await refreshAll();
  if (el("v-swap").classList.contains("active")) refreshSwapQuote();
  if (el("v-activity").classList.contains("active")) refreshActivity();
}));
el("btn-switch-testnet-preview").addEventListener("click", () => guard(async () => {
  state.networkId = "testnet";
  await chrome.runtime.sendMessage({ type: "EXT_SET_NETWORK", network: "testnet" });
  toast("Switched to Stellar Testnet Preview");
  await refreshAll();
}));

// Home Quick Actions & Bucket CTAs
el("qa-send").addEventListener("click", () => showView("send"));
el("qa-recv").addEventListener("click", () => showView("recv"));
el("qa-swap").addEventListener("click", () => showView("swap"));
el("qa-vault").addEventListener("click", () => showView("set-shield"));

el("btn-testnet-faucet").addEventListener("click", () => guard(async () => {
  const btn = el("btn-testnet-faucet");
  btn.disabled = true;
  toast("Requesting 10,000 Testnet XLM via Friendbot…");
  try {
    await fundTestnetAccount(state.ownerPub, NETWORKS.testnet);
    toast("✓ Funded Testnet Checking (+10,000 XLM)!");
    await refreshAll();
  } finally {
    btn.disabled = false;
  }
}));

el("btn-protect-vault").addEventListener("click", () => guard(async () => {
  const spare = Math.max(5, Math.floor(state.checking.xlm - 10));
  if (!state.walletId) {
    await activateQuantumVaultFlow(Math.min(25, spare));
  } else {
    await depositToVaultFlow(Math.min(25, spare));
  }
}));
el("btn-activate-vault").addEventListener("click", () => guard(() => activateQuantumVaultFlow(0)));
el("btn-sh-activate-vault").addEventListener("click", () => guard(() => activateQuantumVaultFlow(0)));
el("btn-vault-deposit").addEventListener("click", () => guard(() => depositToVaultFlow(0)));
el("btn-vault-manage").addEventListener("click", () => showView("set-shield"));

document.querySelectorAll("[data-dock]").forEach((b) => b.addEventListener("click", () => showView(b.dataset.dock)));
document.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => showView(b.dataset.nav)));
el("menu-open-full").addEventListener("click", () => chrome.tabs.create({ url: FULL_APP_URL }));
el("btn-copy-pub").addEventListener("click", async () => {
  if (!state.ownerPub) return;
  await navigator.clipboard.writeText(state.ownerPub);
  toast(te("copied"));
});
el("btn-copy-cid").addEventListener("click", async () => {
  if (!state.walletId) return;
  await navigator.clipboard.writeText(state.walletId);
  toast(te("copied"));
});

// Send Bucket & Asset Selectors + 1 Smart Send Handler
document.querySelectorAll("[data-send-from]").forEach((b) => {
  b.addEventListener("click", () => {
    state.sendFrom = b.dataset.sendFrom;
    syncSendSelectorsUi();
    renderSendContactChips();
    updatePreflight();
  });
});
document.querySelectorAll("[data-send-asset]").forEach((b) => {
  b.addEventListener("click", () => {
    state.sendAsset = b.dataset.sendAsset;
    syncSendSelectorsUi();
    updatePreflight();
  });
});
el("btn-send-max").addEventListener("click", () => {
  const avail = getSendAvailableBalance();
  const reserve = state.sendFrom === "checking" && state.sendAsset === "XLM" ? 1.5 : 0;
  const maxVal = Math.max(0, Math.floor((avail - reserve) * 100) / 100);
  el("send-amt").value = String(maxVal);
  updatePreflight();
});
el("send-to").addEventListener("input", updatePreflight);
el("send-amt").addEventListener("input", updatePreflight);

el("btn-send-smart").addEventListener("click", () => guard(async () => {
  const to = await resolveInputAddress(el("send-to").value);
  const amtNum = Number(el("send-amt").value || 0);
  const amtStroops = BigInt(Math.round(amtNum * 1e7));
  if (amtStroops <= 0n) throw new Error("Amount must be > 0");

  const asset = state.sendAsset;
  const assetId = asset === "USDC" ? ASSET_PRIMARY : ASSET_XLM;
  const net = activeNet();
  const S = sdk();
  const label = resolveLabelForAddress(to);
  const kind = state.sendRoute.kind;

  if (kind === "checking") {
    await authorizeTx({
      badge: "CHECKING DIRECT",
      title: `Send ${amtNum.toFixed(2)} ${asset}`,
      rows: [
        ["From", `Checking (${shortAddr(state.ownerPub)})`],
        ["Recipient", label ? `${label} (${shortAddr(to)})` : shortAddr(to)],
        ["Amount", `${amtNum.toFixed(2)} ${asset}`],
        ["Network Fee", "~0.00001 XLM"],
      ],
      requirePasscode: false,
      okLabel: `Send ${amtNum.toFixed(2)} ${asset}`,
    });
    const destAsset = asset === "USDC" ? new S.Asset("USDC", net.usdcIssuer) : S.Asset.native();
    const destBal = await getHorizonBalances(to, net);
    const ops = [];
    if (!destBal.exists && asset === "XLM") {
      if (amtNum < 1) throw new Error("New unfunded Stellar G… accounts require at least 1.00 XLM.");
      ops.push(S.Operation.createAccount({ destination: to, startingBalance: amtNum.toFixed(7) }));
    } else {
      ops.push(S.Operation.payment({ destination: to, asset: destAsset, amount: amtNum.toFixed(7) }));
    }
    const kp = await ownerKeypair();
    const { hash } = await submitClassicHorizonTx(S, kp, ops, `Send ${amtNum.toFixed(2)} ${asset}`, net);
    recordSessionTx(`Send ${amtNum.toFixed(2)} ${asset} (Checking)`, hash);
    toast(`✓ Sent ${amtNum.toFixed(2)} ${asset}!`);
  } else if (kind === "checking_deposit_vault") {
    await hydrateOwnerSecretSilently();
    const { passcode } = await authorizeTx({
      badge: "DEPOSIT TO VAULT",
      title: `Deposit ${amtNum.toFixed(2)} ${asset}`,
      rows: [
        ["From", `Checking (${shortAddr(state.ownerPub)})`],
        ["To Vault", shortAddr(state.walletId)],
        ["Amount", `${amtNum.toFixed(2)} ${asset}`],
      ],
      requirePasscode: !state.ownerSecret,
      okLabel: `Deposit ${amtNum.toFixed(2)} ${asset}`,
    });
    const kp = await ownerKeypair(passcode);
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(state.walletId).call("deposit", scAddr(kp.publicKey()), scU32(assetId), scI128(amtStroops))],
      `Deposit ${amtNum.toFixed(2)} ${asset} to Vault`,
      net,
    );
    recordSessionTx(`Deposit ${amtNum.toFixed(2)} ${asset} to Vault`, hash);
    toast(`✓ Deposited ${amtNum.toFixed(2)} ${asset} into Quantum Vault!`);
  } else if (kind === "checking_sac") {
    await authorizeTx({
      badge: "CHECKING → CONTRACT",
      title: `Transfer ${amtNum.toFixed(2)} ${asset}`,
      rows: [
        ["From", `Checking (${shortAddr(state.ownerPub)})`],
        ["To Contract", shortAddr(to)],
        ["Amount", `${amtNum.toFixed(2)} ${asset}`],
      ],
      requirePasscode: false,
      okLabel: `Transfer ${amtNum.toFixed(2)} ${asset}`,
    });
    const sacId = asset === "USDC" ? net.usdcSac : net.nativeSac;
    const kp = await ownerKeypair();
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(sacId).call("transfer", scAddr(kp.publicKey()), scAddr(to), scI128(amtStroops))],
      `Transfer ${amtNum.toFixed(2)} ${asset}`,
      net,
    );
    recordSessionTx(`Transfer ${amtNum.toFixed(2)} ${asset}`, hash);
    toast(`✓ Transferred ${amtNum.toFixed(2)} ${asset}!`);
  } else if (kind === "vault_passkey") {
    const st = await simRead(S, state.walletId, "status", [], net);
    state.status = st;
    const payload = concatBytes(new Uint8Array([assetId]), i128be(amtStroops), enc.encode(to));
    const msg = await walletMsg(state.walletId, ACT_PASSKEY_SEND, BigInt(st.passkey_nonce || 0), payload, net.passphrase);
    const chHex = toHex(await sha256(msg));
    await authorizeTx({
      badge: "VAULT 0-GAS PASSKEY",
      title: `Send ${amtNum.toFixed(2)} ${asset} (0 Gas)`,
      rows: [
        ["From", `Quantum Vault (${shortAddr(state.walletId)})`],
        ["Recipient", label ? `${label} (${shortAddr(to)})` : shortAddr(to)],
        ["Amount", `${amtNum.toFixed(2)} ${asset}`],
        ["Network Fee", "0 XLM (Sponsored WebAuthn)"],
      ],
      requirePasscode: false,
      okLabel: "Approve with Passkey",
    });
    const { result: proof } = await requestMobilePasskey({
      action: "send",
      challengeHex: chHex,
      summary: `Send ${amtNum.toFixed(2)} ${asset} to ${label || shortAddr(to)} (0 XLM Gas)`,
    });
    const r = await fetch(`${API_BASE}/api/wallet/send-passkey-webauthn`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        walletId: state.walletId,
        to,
        asset: assetId,
        amount: amtStroops.toString(),
        authDataHex: proof.authDataHex,
        clientDataJsonHex: proof.clientDataJsonHex,
        sigHex: proof.sigHex,
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || "0-Gas Passkey send failed");
    recordSessionTx(`0-Gas Passkey Send ${amtNum.toFixed(2)} ${asset}`, d.hash);
    toast(`✓ 0-Gas Passkey Send ${amtNum.toFixed(2)} ${asset}!`);
  } else if (kind === "vault_owner") {
    await authorizeTx({
      badge: "VAULT WITHIN CAP",
      title: `Send ${amtNum.toFixed(2)} ${asset}`,
      rows: [
        ["From", `Quantum Vault (${shortAddr(state.walletId)})`],
        ["Recipient", label ? `${label} (${shortAddr(to)})` : shortAddr(to)],
        ["Amount", `${amtNum.toFixed(2)} ${asset}`],
      ],
      requirePasscode: false,
      okLabel: `Send ${amtNum.toFixed(2)} ${asset}`,
    });
    const kp = await ownerKeypair();
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(state.walletId).call("send", scAddr(to), scU32(assetId), scI128(amtStroops))],
      `Vault Send ${amtNum.toFixed(2)} ${asset}`,
      net,
    );
    recordSessionTx(`Vault Send ${amtNum.toFixed(2)} ${asset}`, hash);
    toast(`✓ Sent ${amtNum.toFixed(2)} ${asset} from Quantum Vault!`);
  } else if (kind === "vault_pq") {
    const st = await simRead(S, state.walletId, "status", [], net);
    state.status = st;
    const { passcode } = await authorizeTx({
      badge: "VAULT PQ SPEND · ML-DSA-44",
      title: `PQ Spend ${amtNum.toFixed(2)} ${asset}`,
      rows: [
        ["From", `Quantum Vault (${shortAddr(state.walletId)})`],
        ["Recipient", label ? `${label} (${shortAddr(to)})` : shortAddr(to)],
        ["Amount", `${amtNum.toFixed(2)} ${asset} (Over Daily Cap)`],
        ["Signature", "NIST FIPS 204 ML-DSA-44 (2,420 B)"],
      ],
      requirePasscode: true,
      policyTitle: "Post-Quantum Over-Cap Authorization",
      okLabel: "Sign ML-DSA-44 & Send",
    });
    const pqSkHex = await resolvePqSecretKey(passcode);
    const payload = concatBytes(new Uint8Array([assetId]), i128be(amtStroops), enc.encode(to));
    const msg = await walletMsg(state.walletId, ACT_SEND_PQ, BigInt(st.nonce), payload, net.passphrase);
    const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
    const kp = await ownerKeypair(passcode);
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(state.walletId).call("send_pq", scAddr(to), scU32(assetId), scI128(amtStroops), scBytes(sig))],
      `PQ Spend ${amtNum.toFixed(2)} ${asset}`,
      net,
    );
    recordSessionTx(`PQ Spend ${amtNum.toFixed(2)} ${asset}`, hash);
    toast(`✓ PQ Vault Spend ${amtNum.toFixed(2)} ${asset} confirmed!`);
  } else {
    throw new Error("Transaction blocked by Pre-Flight Guard");
  }

  await refreshAll();
  showView("home");
}));

// ---------- Swap View Controls & 1-TX Direct Horizon DEX Execution ----------

el("btn-swap-quote").addEventListener("click", refreshSwapQuote);
el("swap-from").addEventListener("change", () => {
  el("swap-to").value = el("swap-from").value === "XLM" ? "USDC" : "XLM";
  refreshSwapQuote();
});
el("swap-to").addEventListener("change", () => {
  el("swap-from").value = el("swap-to").value === "XLM" ? "USDC" : "XLM";
  refreshSwapQuote();
});
el("btn-swap-flip").addEventListener("click", () => {
  el("btn-swap-flip").classList.toggle("flipped");
  const prevFrom = el("swap-from").value;
  el("swap-from").value = el("swap-to").value;
  el("swap-to").value = prevFrom;
  refreshSwapQuote();
});
document.querySelectorAll("[data-swap-pct]").forEach((b) => {
  b.addEventListener("click", () => {
    const pct = Number(b.dataset.swapPct || 100);
    const from = el("swap-from").value;
    const raw = from === "USDC" ? Number(state.checking.usdc || 0) : Math.max(0, Number(state.checking.xlm || 0) - 1.5);
    const chosen = Math.min(raw, Math.floor((raw * (pct / 100)) * 100) / 100);
    if (raw > 0) el("swap-amt").value = String(chosen > 0 ? chosen : Number(raw.toFixed(4)));
    refreshSwapQuote();
  });
});
document.querySelectorAll("[data-slip]").forEach((b) => {
  b.addEventListener("click", () => {
    state.swapSlippageBps = Number(b.dataset.slip || 100);
    document.querySelectorAll("[data-slip]").forEach((x) => x.classList.toggle("active", x === b));
    refreshSwapQuote();
  });
});
el("swap-amt").addEventListener("input", refreshSwapQuote);

el("btn-swap-move-from-vault").addEventListener("click", () => {
  state.sendFrom = "vault";
  state.sendAsset = el("swap-from").value === "USDC" ? "USDC" : "XLM";
  el("send-to").value = state.ownerPub;
  el("send-amt").value = el("swap-amt").value || "10";
  showView("send");
});

el("btn-swap-exec").addEventListener("click", () => guard(async () => {
  const from = el("swap-from").value;
  const to = el("swap-to").value;
  const amt = Number(el("swap-amt").value || 0);
  if (!Number.isFinite(amt) || amt <= 0) throw new Error("Enter a valid swap amount > 0");
  if (!((from === "XLM" && to === "USDC") || (from === "USDC" && to === "XLM"))) {
    throw new Error("Only XLM <-> USDC swaps are supported.");
  }

  const net = activeNet();
  const chk = await getHorizonBalances(state.ownerPub, net);
  state.checking = chk;
  const avail = from === "USDC" ? chk.usdc : Math.max(0, chk.xlm - 1.5);
  if (amt > avail + 1e-7) {
    syncSwapMetaUi();
    throw new Error(`Insufficient Checking ${from} (${avail.toFixed(2)} ${from} spendable). Withdraw from Vault first if needed.`);
  }

  const q = await getHorizonDexQuote(from, to, amt, state.swapSlippageBps, net);
  if (!q.ok || !q.poolAvailable) throw new Error(`No ${net.label} Horizon DEX liquidity for ${from} → ${to}.`);

  const autoTrust = to === "USDC" && !chk.hasUsdcTrust;
  await authorizeTx({
    badge: `1-TX HORIZON SWAP · ${net.label.toUpperCase()}`,
    title: `Swap ${amt} ${from} → ${to}`,
    rows: [
      ["Account", `Checking (${shortAddr(state.ownerPub)})`],
      ["You Pay", `-${amt.toFixed(2)} ${from}`],
      ["Est. Receive", `~${Number(q.estimatedOut).toFixed(4)} ${to}`],
      ["Min Receive", `${q.minOut} ${to} (${(state.swapSlippageBps / 100).toFixed(1)}% slip)`],
      ["Operations", autoTrust ? "1 TX (changeTrust USDC + Swap)" : "1 TX (Horizon Strict-Send)"],
    ],
    requirePasscode: false,
    okLabel: "Swap in 1 TX",
  });

  const prog = el("swap-progress");
  const progTxt = el("swap-progress-txt");
  const execBtn = el("btn-swap-exec");
  execBtn.disabled = true;
  prog.classList.remove("hidden");
  progTxt.textContent = autoTrust
    ? "Submitting 1 TX (Auto-add USDC trustline + Horizon Swap)…"
    : `Submitting 1-TX ${from} → ${to} on Stellar ${net.label} Horizon…`;

  try {
    const S = sdk();
    const kp = await ownerKeypair();
    const usdc = new S.Asset("USDC", net.usdcIssuer);
    const sendAsset = from === "USDC" ? usdc : S.Asset.native();
    const destAsset = to === "USDC" ? usdc : S.Asset.native();
    const pathAssets = (Array.isArray(q.rawPath) ? q.rawPath : []).map((p) => (
      p.asset_type === "native" ? S.Asset.native() : new S.Asset(p.asset_code, p.asset_issuer)
    ));
    const destMinStr = Math.max(0.0000001, Number(q.minOut)).toFixed(7);

    const ops = [];
    if (autoTrust) ops.push(S.Operation.changeTrust({ asset: usdc }));
    ops.push(S.Operation.pathPaymentStrictSend({
      sendAsset,
      sendAmount: amt.toFixed(7),
      destination: kp.publicKey(),
      destAsset,
      destMin: destMinStr,
      path: pathAssets,
    }));

    const { hash } = await submitClassicHorizonTx(S, kp, ops, `1-TX Swap ${amt} ${from} → ${to}`, net);
    recordSessionTx(`Swap ${amt} ${from} → ${to}`, hash);
    toast(`✓ Swapped ${amt} ${from} → ${to} in 1 TX!`);
    await refreshAll();
    await refreshSwapQuote();
  } finally {
    prog.classList.add("hidden");
    updateButtons();
  }
}));

// ---------- Settings: Passkey (Optional 0-Gas Convenience + Local PoP) ----------

async function linkMobilePasskeyFlow(openHybridImmediately) {
  const net = activeNet();
  const S = sdk();
  const st0 = await simRead(S, state.walletId, "status", [], net);
  state.status = st0;
  const { passcode } = await authorizeTx({
    badge: "OPTIONAL 0-GAS PASSKEY",
    title: st0.passkey_enabled ? "Replace Linked Passkey" : "Link Optional Passkey",
    rows: [
      ["Quantum Vault", shortAddr(state.walletId)],
      ["Scope", "0-Gas daily spend (within caps) & check-in"],
      ["Verification", "Local WebCrypto P-256 Proof-of-Possession"],
      ["Method", openHybridImmediately ? "Bluetooth / This PC (Survives Close)" : "Mobile Camera QR"],
    ],
    requirePasscode: true,
    okLabel: openHybridImmediately ? "Authorize & Open Tab" : "Authorize & Show QR",
  });
  const chHex = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const { result, challengeHex } = await requestMobilePasskey({
    action: "register",
    challengeHex: chHex,
    summary: `Bind optional 0-Gas Passkey to ${state.name || "Bell Wallet"}`,
    openHybridImmediately,
  });
  await finalizePasskeyRegistration(result, challengeHex, passcode);
}

el("btn-pk-link-qr").addEventListener("click", () => guard(() => linkMobilePasskeyFlow(false)));
el("btn-pk-link-hybrid").addEventListener("click", () => guard(() => linkMobilePasskeyFlow(true)));
el("btn-pk-bg-cancel").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "EXT_PASSKEY_CANCEL" });
  syncPasskeyBgBanner();
  toast("Cancelled background Passkey session");
});

el("btn-pk-checkin").addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  const st = await simRead(S, state.walletId, "status", [], net);
  state.status = st;
  const msg = await walletMsg(state.walletId, ACT_PASSKEY_CHECKIN, BigInt(st.passkey_nonce || 0), new Uint8Array(0), net.passphrase);
  const chHex = toHex(await sha256(msg));
  await authorizeTx({
    badge: "0-GAS CHECK-IN",
    title: "Passkey Check-In (0 Gas)",
    rows: [
      ["Action", "Refresh Vault Activity / Inheritance Clock"],
      ["Network Fee", "0 XLM (Sponsored WebAuthn)"],
    ],
    requirePasscode: false,
    okLabel: "Sign on Phone",
  });
  const { result: proof } = await requestMobilePasskey({
    action: "checkin",
    challengeHex: chHex,
    summary: "0-Gas Passkey Check-In",
  });
  const r = await fetch(`${API_BASE}/api/wallet/check-in-webauthn`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      walletId: state.walletId,
      authDataHex: proof.authDataHex,
      clientDataJsonHex: proof.clientDataJsonHex,
      sigHex: proof.sigHex,
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || "0-Gas Passkey check-in failed");
  recordSessionTx("0-Gas Passkey Check-In", d.hash);
  toast(`✓ 0-Gas Check-In confirmed!`);
  await refreshAll();
}));

// ---------- Settings: Complete Quantum Shield & Limits ----------

el("btn-enable-shield").addEventListener("click", () => guard(async () => {
  const limitNum = Number(el("cfg-limit").value || 25);
  const untrustedNum = Math.min(limitNum, Number(el("cfg-untrusted").value || 5));
  if (!Number.isFinite(limitNum) || limitNum <= 0) throw new Error("Daily limit must be > 0");
  const { passcode } = await authorizeTx({
    badge: "UPGRADE · QUANTUM SHIELD",
    title: "Enable Quantum Shield (ML-DSA-44)",
    rows: [
      ["Algorithm", "NIST FIPS 204 ML-DSA-44"],
      ["XLM Daily / Unk Cap", `${limitNum} / ${untrustedNum} XLM`],
      ["Exit Cooldown", "24h (17,280 ledgers)"],
    ],
    requirePasscode: true,
    okLabel: "Enable Quantum Shield",
  });

  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const { account } = await unlockAccountSecretFromVault(passcode);
  const seed = account?.mnemonic
    ? await derivePqSeedFromMnemonic(account.mnemonic, Number(account.vaultIndex || 0))
    : crypto.getRandomValues(new Uint8Array(32));
  const pq = ml_dsa44.keygen(seed);
  const limit = BigInt(Math.round(limitNum * 1e7));
  const untrusted = BigInt(Math.round(untrustedNum * 1e7));
  const c = new S.Contract(state.walletId);

  const { hash } = await submitSorobanTx(
    S,
    kp,
    [c.call(
      "enable_pq_shield",
      scBytes(pq.publicKey),
      scI128(limit),
      scU32(17280),
      scU32(90 * 17280),
      scU32(14 * 17280),
      scU32(90 * 17280),
      scU32(MIN_EXIT_COOLDOWN),
    )],
    "Enable Quantum Shield",
    net,
  );
  recordSessionTx("Enable Quantum Shield", hash);
  state.pqSeedHex = toHex(seed);
  state.pqPkHex = toHex(pq.publicKey);
  state.pqSkHex = toHex(pq.secretKey);
  state.coldPqMode = false;
  state.hasPqKey = true;

  await refreshAll();
  if (untrusted > 0n && untrusted <= limit && state.status) {
    const msg = await walletMsg(state.walletId, ACT_SET_UNTRUSTED_CAP, BigInt(state.status.nonce), i128be(untrusted), net.passphrase);
    const sig = ml_dsa44.sign(msg, pq.secretKey, { context: CONTEXT_BYTES });
    const { hash: h2 } = await submitSorobanTx(S, kp, [c.call("set_untrusted_limit", scI128(untrusted), scBytes(sig))], "Set Unknown Cap", net);
    recordSessionTx("Set Unknown Cap", h2);
    await refreshAll();
  }
  await persistActiveVault("Save ML-DSA-44 post-quantum key into your encrypted vault.", null, passcode);
  toast("✓ Quantum Shield activated!");
}));

async function updateAssetCapsFlow(assetId, sym, dailyNum, untrustedNum) {
  if (!Number.isFinite(dailyNum) || dailyNum < 0) throw new Error(`Invalid ${sym} daily limit`);
  if (!Number.isFinite(untrustedNum) || untrustedNum < 0 || untrustedNum > dailyNum) {
    throw new Error(`${sym} unknown cap must be between 0 and daily limit (${dailyNum})`);
  }
  const { passcode } = await authorizeTx({
    badge: `UPDATE ${sym} CAPS`,
    title: `Update ${sym} Spending Caps`,
    rows: [
      ["Asset", sym],
      ["Daily Cap", `${dailyNum} ${sym}`],
      ["Unknown Recipient Cap", `${untrustedNum} ${sym}`],
      ["Signature", "ML-DSA-44 (ACT_SET_ASSET_LIMIT)"],
    ],
    requirePasscode: true,
    okLabel: `Update ${sym} Caps`,
  });

  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const st = await simRead(S, state.walletId, "status", [], net);
  const dailyStroops = BigInt(Math.round(dailyNum * 1e7));
  const untrustedStroops = BigInt(Math.round(untrustedNum * 1e7));
  const c = new S.Contract(state.walletId);

  try {
    const payload = concatBytes(u32be(assetId), i128be(dailyStroops), i128be(untrustedStroops));
    const msg = await walletMsg(state.walletId, ACT_SET_ASSET_LIMIT, BigInt(st.nonce), payload, net.passphrase);
    const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [c.call("set_asset_limit", scU32(assetId), scI128(dailyStroops), scI128(untrustedStroops), scBytes(sig))],
      `Update ${sym} Caps`,
      net,
    );
    recordSessionTx(`Update ${sym} Caps (${dailyNum}/${untrustedNum})`, hash);
  } catch (err) {
    // Graceful fallback ONLY for legacy v3.x contracts on XLM lacking set_asset_limit
    if (assetId === ASSET_XLM && /MissingValue|InvalidAction|not found|unknown function/i.test(String(err.message || ""))) {
      const p1 = concatBytes(i128be(dailyStroops), u32be(17280));
      const sig1 = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_LIMIT, BigInt(st.nonce), p1, net.passphrase), fromHex(pqSkHex), { context: CONTEXT_BYTES });
      await submitSorobanTx(S, kp, [c.call("set_daily_limit", scI128(dailyStroops), scU32(17280), scBytes(sig1))], "Update XLM Daily Cap", net);
      const st2 = await simRead(S, state.walletId, "status", [], net);
      const sig2 = ml_dsa44.sign(await walletMsg(state.walletId, ACT_SET_UNTRUSTED_CAP, BigInt(st2.nonce), i128be(untrustedStroops), net.passphrase), fromHex(pqSkHex), { context: CONTEXT_BYTES });
      await submitSorobanTx(S, kp, [c.call("set_untrusted_limit", scI128(untrustedStroops), scBytes(sig2))], "Update XLM Unknown Cap", net);
    } else {
      throw err;
    }
  }
  toast(`✓ Updated ${sym} caps (${dailyNum} / ${untrustedNum} ${sym})!`);
  await refreshAll();
}

el("btn-save-xlm-caps").addEventListener("click", () => guard(() => updateAssetCapsFlow(
  ASSET_XLM,
  "XLM",
  Number(el("cfg-limit").value || 0),
  Number(el("cfg-untrusted").value || 0),
)));
el("btn-save-usdc-caps").addEventListener("click", () => guard(() => updateAssetCapsFlow(
  ASSET_PRIMARY,
  "USDC",
  Number(el("cfg-usdc-limit").value || 0),
  Number(el("cfg-usdc-untrusted").value || 0),
)));

// Cold-PQ Mode Toggle ("Remove PQ Key from Browser" / Restore from Seed)
el("btn-cold-pq-toggle").addEventListener("click", () => guard(async () => {
  if (!state.coldPqMode) {
    const { passcode } = await authorizeTx({
      badge: "COLD-PQ MODE",
      title: "Remove ML-DSA-44 Key from Browser?",
      danger: true,
      rows: [
        ["Effect", "Wipes ML-DSA-44 private key from local browser storage"],
        ["Protection", "Local malware can NEVER exceed daily spending caps"],
        ["Recovery", "Re-enable anytime using your 12-word Recovery Phrase"],
      ],
      requirePasscode: true,
      okLabel: "Enable Cold-PQ Mode",
    });
    const { account } = await unlockAccountSecretFromVault(passcode);
    const stripped = stripColdPqKey({ ...account, ...activeAccountObj() });
    state.coldPqMode = true;
    state.pqSkHex = "";
    state.pqSeedHex = "";
    state.hasPqKey = false;
    await persistActiveVault("Save Cold-PQ state to local vault.", stripped, passcode);
    renderHomeBuckets();
    toast("✓ Cold-PQ enabled — ML-DSA-44 key removed from browser!");
  } else {
    const { passcode } = await authorizeTx({
      badge: "RESTORE HOT PQ KEY",
      title: "Restore ML-DSA-44 Key to Browser",
      rows: [
        ["Action", "Re-derives ML-DSA-44 signing key from your 12-word phrase"],
        ["Verification", "Checks SHA-256 hash against on-chain WalletStatus"],
      ],
      requirePasscode: true,
      okLabel: "Restore Hot PQ Key",
    });
    const { account } = await unlockAccountSecretFromVault(passcode);
    let phrase = account?.mnemonic || "";
    if (!phrase) {
      const entered = await openModal({
        title: "Enter 12-Word Recovery Phrase",
        desc: "No mnemonic saved locally. Enter your 12 words to re-derive ML-DSA-44.",
        label1: "12-Word Phrase",
        type1: "text",
        ph1: "word1 word2 …",
        okLabel: "Derive Key",
      });
      if (!entered) return;
      phrase = entered.trim();
    }
    const seed = await derivePqSeedFromMnemonic(phrase, Number(account?.vaultIndex || 0));
    const pq = ml_dsa44.keygen(seed);
    const derivedHash = toHex(await sha256(pq.publicKey)).toLowerCase();
    const onChainHash = statusBytesToHex(state.status?.mldsa_pk_hash);
    if (onChainHash && !/^0+$/.test(onChainHash) && onChainHash !== derivedHash) {
      throw new Error("On-chain ML-DSA-44 key was rotated and does not match this 12-word phrase. Import your .bellkey.json backup instead.");
    }
    state.coldPqMode = false;
    state.pqSeedHex = toHex(seed);
    state.pqPkHex = toHex(pq.publicKey);
    state.pqSkHex = toHex(pq.secretKey);
    state.hasPqKey = true;
    await persistActiveVault("Save restored ML-DSA-44 key to encrypted vault.", { ...account, ...activeAccountObj(), pqSeedHex: state.pqSeedHex, pqSkHex: state.pqSkHex, pqPkHex: state.pqPkHex, coldPqMode: false }, passcode);
    renderHomeBuckets();
    toast("✓ Hot ML-DSA-44 key verified & restored!");
  }
}));

// Rotate ML-DSA-44 On-Chain (With Explicit Seed-Divergence Warning!)
el("btn-rotate-mldsa").addEventListener("click", () => guard(async () => {
  const { passcode } = await authorizeTx({
    badge: "ROTATE ML-DSA-44",
    title: "Rotate Post-Quantum Key On-Chain?",
    danger: true,
    rows: [
      ["Action", "Replaces active ML-DSA-44 public key on-chain"],
      ["SEED WARNING", "12-word phrase will NO LONGER match rotated PQ key!"],
      ["Required Next", "Export a fresh .bellkey.json backup immediately after"],
    ],
    requirePasscode: true,
    policyTitle: "Seed-Divergence Warning",
    policyDesc: "After rotating ML-DSA-44, your original 12-word seed can no longer derive the new PQ key. Export a new .bellkey.json right away.",
    okLabel: "Sign & Rotate ML-DSA-44",
  });
  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const oldPqSkHex = await resolvePqSecretKey(passcode);
  const st = await simRead(S, state.walletId, "status", [], net);
  const newSeed = crypto.getRandomValues(new Uint8Array(32));
  const newPq = ml_dsa44.keygen(newSeed);
  const msg = await walletMsg(state.walletId, ACT_ROTATE_MLDSA, BigInt(st.nonce), newPq.publicKey, net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(oldPqSkHex), { context: CONTEXT_BYTES });
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("rotate_mldsa", scBytes(newPq.publicKey), scBytes(sig))],
    "Rotate ML-DSA-44 Key",
    net,
  );
  recordSessionTx("Rotate ML-DSA-44 Key", hash);
  state.pqSeedHex = toHex(newSeed);
  state.pqPkHex = toHex(newPq.publicKey);
  state.pqSkHex = toHex(newPq.secretKey);
  state.coldPqMode = false;
  state.hasPqKey = true;
  await persistActiveVault("Save rotated ML-DSA-44 key into encrypted vault.", null, passcode);
  await refreshAll();
  toast("✓ ML-DSA-44 rotated! Export a fresh .bellkey.json backup now.");
}));

// Disable Quantum Shield
el("btn-disable-shield").addEventListener("click", () => guard(async () => {
  const { passcode } = await authorizeTx({
    badge: "DISABLE SHIELD",
    title: "Disable Quantum Shield?",
    danger: true,
    rows: [
      ["Effect", "Reverts Vault to unrestricted Standard Mode"],
      ["Signature", "Requires ML-DSA-44 confirmation"],
    ],
    requirePasscode: true,
    okLabel: "Disable Shield",
  });
  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const st = await simRead(S, state.walletId, "status", [], net);
  const msg = await walletMsg(state.walletId, ACT_DISABLE_SHIELD, BigInt(st.nonce), new Uint8Array(0), net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("disable_pq_shield", scBytes(sig))],
    "Disable Quantum Shield",
    net,
  );
  recordSessionTx("Disable Quantum Shield", hash);
  toast("✓ Quantum Shield disabled (Standard Mode)");
  await refreshAll();
}));

// Fast Exit (100% Sweep inside Settings -> Quantum Shield)
el("btn-exec-exit").addEventListener("click", () => guard(async () => {
  const rawDest = el("exit-to").value.trim() || state.ownerPub;
  const to = await resolveInputAddress(rawDest);
  const net = activeNet();
  const S = sdk();
  const st = await simRead(S, state.walletId, "status", [], net);
  state.status = st;
  const xlm = Number(st.balance_xlm ?? 0) / 1e7;
  const usdc = Number(st.balance_primary ?? 0) / 1e7;
  const { passcode } = await authorizeTx({
    badge: "FAST EXIT · 100%",
    title: "Confirm 100% Vault Fast Exit",
    danger: true,
    rows: [
      ["Destination", shortAddr(to)],
      ["Vault Balance", `${xlm.toFixed(2)} XLM + ${usdc.toFixed(2)} USDC`],
      ["Authorization", "Owner + ML-DSA-44 Signature"],
    ],
    requirePasscode: true,
    okLabel: "Sweep 100% Now",
  });
  const kp = await ownerKeypair(passcode);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const msg = await walletMsg(state.walletId, ACT_INSTANT_EXIT, BigInt(st.nonce), enc.encode(to), net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("instant_exit_all", scAddr(to), scBytes(sig))],
    "Fast Exit 100% (ML-DSA-44)",
    net,
  );
  recordSessionTx("Fast Exit 100% (ML-DSA-44)", hash);
  toast("✓ Swept 100% of Vault assets to destination!");
  await refreshAll();
  showView("home");
}));

el("btn-panic").addEventListener("click", () => guard(async () => {
  const { passcode } = await authorizeTx({
    badge: "EMERGENCY · FREEZE",
    title: "Panic Freeze Vault Now?",
    danger: true,
    rows: [
      ["Effect", "Blocks all outgoing Vault sends immediately"],
      ["Unlock", "Requires ML-DSA-44 unfreeze signature"],
    ],
    requirePasscode: false,
    okLabel: "Freeze Vault Now",
  });
  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("panic_freeze")],
    "Panic Freeze",
    net,
  );
  recordSessionTx("Panic Freeze", hash);
  toast("✓ Quantum Vault frozen!");
  await refreshAll();
}));

el("btn-unfreeze").addEventListener("click", () => guard(async () => {
  const { passcode } = await authorizeTx({
    badge: "ML-DSA-44 UNFREEZE",
    title: "Unfreeze Quantum Vault",
    rows: [
      ["Quantum Vault", shortAddr(state.walletId)],
      ["Signature", "NIST FIPS 204 ML-DSA-44"],
    ],
    requirePasscode: true,
    okLabel: "Sign Unfreeze",
  });
  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const st = await simRead(S, state.walletId, "status", [], net);
  const msg = await walletMsg(state.walletId, ACT_UNFREEZE, BigInt(st.nonce), new Uint8Array(0), net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("unfreeze_pq", scBytes(sig))],
    "Unfreeze (ML-DSA-44)",
    net,
  );
  recordSessionTx("Unfreeze (ML-DSA-44)", hash);
  toast("✓ Quantum Vault unfrozen!");
  await refreshAll();
}));

// ---------- Settings: Recovery Reveal, Contacts Add, Passcode, Export/Import, Lock ----------

el("btn-rec-reveal").addEventListener("click", () => guard(async () => {
  const { passcode } = await authorizeTx({
    badge: "SENSITIVE SECRETS",
    title: "Reveal Recovery Phrase & Keys",
    danger: true,
    rows: [
      ["Account", state.name || "Main Wallet"],
      ["Source", "On-demand decrypt from local encrypted vault"],
      ["Auto-Hide", "30 seconds"],
    ],
    requirePasscode: true,
    okLabel: "Decrypt & Reveal",
  });
  const { account } = await unlockAccountSecretFromVault(passcode);
  await revealRecoverySecretsUi(account);
}));
el("btn-rec-hide").addEventListener("click", hideRecoverySecrets);
el("btn-rec-copy-seed").addEventListener("click", async () => {
  if (!tempRevealedSecrets.mnemonic) return;
  await navigator.clipboard.writeText(tempRevealedSecrets.mnemonic);
  toast("Copied 12-word Recovery Phrase (keep offline!)");
});
el("btn-rec-copy-sk").addEventListener("click", async () => {
  if (!tempRevealedSecrets.ownerSecret) return;
  await navigator.clipboard.writeText(tempRevealedSecrets.ownerSecret);
  toast("Copied Stellar Checking Secret (S…)");
});
el("btn-rec-copy-cid").addEventListener("click", async () => {
  if (!state.walletId) return;
  await navigator.clipboard.writeText(state.walletId);
  toast(te("copied"));
});
el("btn-rec-copy-pq").addEventListener("click", async () => {
  if (!tempRevealedSecrets.pqSeedHex) return;
  await navigator.clipboard.writeText(tempRevealedSecrets.pqSeedHex);
  toast("Copied ML-DSA-44 Quantum Seed");
});

el("btn-add-trusted").addEventListener("click", () => guard(async () => {
  const addr = await resolveInputAddress(el("trust-addr").value);
  const label = el("trust-label").value.trim() || shortAddr(addr);
  const net = activeNet();
  const shieldActive = Boolean(net.supportsQuantumVault && state.walletId && state.status && Number(state.status.mode) === 1);

  if (shieldActive && !state.coldPqMode) {
    const { passcode } = await authorizeTx({
      badge: "TRUSTED WHITELIST",
      title: `Trust ${label} On-Chain`,
      rows: [
        ["Contact", label],
        ["Address", shortAddr(addr)],
        ["Signature", "ML-DSA-44 On-Chain Whitelist"],
      ],
      requirePasscode: true,
      okLabel: "Save & Trust On-Chain",
    });
    const S = sdk();
    const kp = await ownerKeypair(passcode);
    const pqSkHex = await resolvePqSecretKey(passcode);
    const st = await simRead(S, state.walletId, "status", [], net);
    const payload = concatBytes(enc.encode(addr), new Uint8Array([1]));
    const msg = await walletMsg(state.walletId, ACT_SET_TRUSTED, BigInt(st.nonce), payload, net.passphrase);
    const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(state.walletId).call("set_trusted_contact", scAddr(addr), scBool(true), scBytes(sig))],
      `Trust ${label}`,
      net,
    );
    recordSessionTx(`Trust ${label}`, hash);
  }
  saveAddressBookEntry(label, addr, true);
  state.trustedCache.add(addr);
  el("trust-label").value = "";
  el("trust-addr").value = "";
  renderContacts();
  toast(shieldActive && !state.coldPqMode ? `✓ Saved & trusted ${label} on-chain!` : `Saved contact ${label}`);
}));

el("pin-main").addEventListener("input", () => {
  const st = estimatePasscodeStrength(el("pin-main").value);
  const node = el("pin-strength");
  node.textContent = st.label;
  node.className = "strength-msg mono " + (st.score >= 3 ? "is-ok" : st.score === 2 ? "is-warn" : "is-danger");
});
el("btn-save-pin").addEventListener("click", () => guard(async () => {
  const p = el("pin-main").value.trim();
  const c = el("pin-confirm").value.trim();
  if (p.length < 6) throw new Error("Passcode must be at least 6 characters");
  if (p !== c) throw new Error("Passcodes do not match");
  let fullAccounts = state.accounts;
  if (await hasPinVault()) {
    const oldPass = sessionPasscode || await openModal({
      title: "Current Passcode Required",
      desc: "Verify your current Browser Passcode before changing it so all recovery phrases stay intact.",
      label1: "Current Passcode",
      type1: "password",
      ph1: "Enter current passcode…",
      okLabel: "Verify & Update",
    });
    if (!oldPass) return;
    const { unlocked } = await unlockAccountSecretFromVault(oldPass);
    fullAccounts = mergeVaultAccounts(unlocked.snapshot.accounts, [activeAccountObj()]);
  }
  const active = fullAccounts.find((a) => getAccountKey(a) === state.activeAccountKey) || activeAccountObj();
  await savePinVault({ accounts: fullAccounts, activeWalletId: active.walletId || "", activeAccountKey: getAccountKey(active), ...active }, p);
  sessionPasscode = p;
  el("pin-main").value = "";
  el("pin-confirm").value = "";
  toast("✓ Updated Browser Passcode (AES-256-GCM)!");
}));

el("menu-export").addEventListener("click", () => guard(async () => {
  if (!state.ownerPub) throw new Error("No active wallet to export");
  const { passcode } = await authorizeTx({
    badge: "EXPORT BACKUP",
    title: "Authorize Encrypted Backup Export",
    danger: true,
    rows: [
      ["Account", state.name || "Main Wallet"],
      ["Format", ".bellkey.json v4 (AES-256-GCM)"],
    ],
    requirePasscode: true,
    okLabel: "Continue to Export",
  });
  const exportPass = await openModal({
    title: "Set Backup File Password",
    desc: "Protected locally with Memory-Hard 4MB + 600k PBKDF2-SHA256 & AES-256-GCM.",
    label1: "Backup Password (min 6 chars)",
    type1: "password",
    ph1: "Enter password…",
    okLabel: "Export .bellkey.json",
  });
  if (exportPass === null) return;
  if (exportPass.length < 6) throw new Error("Password must be at least 6 characters");

  let allAccounts = state.accounts;
  if (passcode && await hasPinVault()) {
    const { unlocked } = await unlockAccountSecretFromVault(passcode);
    allAccounts = mergeVaultAccounts(unlocked.snapshot.accounts, [activeAccountObj()]);
  }
  const active = allAccounts.find((a) => getAccountKey(a) === state.activeAccountKey) || activeAccountObj();
  const bundle = await encryptPayload(
    { version: 4, schemaVersion: 4, activeWalletId: active.walletId || "", activeAccountKey: getAccountKey(active), accounts: allAccounts, ...active },
    exportPass,
  );
  const a = document.createElement("a");
  const tag = (active.walletId || active.ownerPub || "bell").slice(0, 6);
  a.href = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }));
  a.download = `bell-wallet-${tag}.bellkey.json`;
  a.click();
  toast("✓ Exported encrypted .bellkey.json!");
}));

el("btn-import-quick").addEventListener("click", () => el("file-import").click());
el("btn-import-acc").addEventListener("click", () => el("file-import").click());
el("file-import").addEventListener("change", () => guard(async () => {
  const f = el("file-import").files?.[0];
  el("file-import").value = "";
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
  const chosen = norm.accounts.find((a) => getAccountKey(a) === norm.activeAccountKey || (norm.activeWalletId && a.walletId === norm.activeWalletId))
    || norm.accounts[0];
  applyAccount({ ...chosen, name: chosen.name || "Restored Wallet" });
  if (!await hasPinVault() && pass.length >= 6) sessionPasscode = pass;
  const saved = await persistActiveVault("Save imported wallet permanently into your encrypted Bell Wallet vault.", chosen);
  await refreshAll();
  showView("home");
  toast(saved ? `✓ Restored & saved (${state.accounts.length} wallet${state.accounts.length > 1 ? "s" : ""})` : "Wallet restored to session!");
}));

// Lock / Unlock (Wipes ALL in-memory secrets on lock!)
el("btn-unlock-go").addEventListener("click", () => guard(async () => {
  const pin = el("unlock-pin").value.trim();
  el("unlock-err").textContent = "";
  try {
    const res = await unlockPinVault(pin);
    el("unlock-pin").value = "";
    el("view-lock").classList.add("hidden");
    el("view-main").classList.remove("hidden");
    el("bottom-dock").classList.remove("hidden");
    sessionPasscode = pin;
    const snap = normalizeVaultSnapshot(res.snapshot || res.payload);
    state.accounts = snap.accounts;
    const chosen = snap.accounts.find((a) => getAccountKey(a) === snap.activeAccountKey || (snap.activeWalletId && a.walletId === snap.activeWalletId))
      || snap.accounts[0];
    applyAccount(chosen);
    await refreshAll();
    showView("home");
    await resumeCompletedBackgroundPasskey();
  } catch (e) {
    el("unlock-err").textContent = e.message || "Invalid passcode";
  }
}));
el("unlock-pin").addEventListener("keydown", (ev) => {
  if (ev.key === "Enter") el("btn-unlock-go").click();
});

async function lockWallet() {
  hideRecoverySecrets();
  sessionPasscode = "";
  state.accounts = [];
  state.activeAccountKey = "";
  state.walletId = "";
  state.ownerSecret = "";
  state.ownerPub = "";
  state.pqPkHex = "";
  state.pqSkHex = "";
  state.pqSeedHex = "";
  state.mnemonic = "";
  state.passkeyCredId = "";
  state.passkeyLabel = "";
  state.coldPqMode = false;
  state.hasMnemonic = false;
  state.hasPqKey = false;
  state.status = null;
  state.checking = { exists: false, xlm: 0, usdc: 0, hasUsdcTrust: false, assets: [] };
  state.sessionTxs = [];
  await chrome.runtime.sendMessage({ type: "EXT_LOCK_SESSION" });
  if (await hasPinVault()) {
    el("view-main").classList.add("hidden");
    el("bottom-dock").classList.add("hidden");
    el("view-lock").classList.remove("hidden");
    el("unlock-pin").focus();
  } else {
    updateButtons();
  }
  toast("Bell Wallet locked");
}
el("btn-lock").addEventListener("click", lockWallet);

// Connected Websites & Preferences
async function renderDapps() {
  const map = (await chrome.storage.local.get(["approvedOrigins"])).approvedOrigins || {};
  const ul = el("dapp-list");
  ul.replaceChildren();
  const entries = Object.values(map);
  if (!entries.length) {
    const li = document.createElement("li");
    const sp = document.createElement("span");
    sp.className = "muted";
    sp.textContent = te("dp_none");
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
    btn.className = "btn danger sm";
    btn.textContent = "Revoke";
    btn.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "EXT_REVOKE_ORIGIN", origin: item.origin });
      renderDapps();
    });
    li.append(info, btn);
    ul.appendChild(li);
  }
}

el("btn-refresh-act").addEventListener("click", refreshActivity);

document.querySelectorAll(".lang-opt").forEach((b) => b.addEventListener("click", () => {
  const code = setExtLang(b.dataset.lang);
  document.querySelectorAll(".lang-opt").forEach((x) => x.classList.toggle("primary", x.dataset.lang === code));
  if (state.ownerPub) renderHomeBuckets();
}));
el("pref-autolock").addEventListener("change", async () => {
  await chrome.storage.local.set({ autoLockMinutes: Number(el("pref-autolock").value || 15) });
  toast(`Auto-lock set to ${el("pref-autolock").value} min`);
});

// ---------- Boot ----------

async function boot() {
  const code = setExtLang(getExtLang());
  document.querySelectorAll(".lang-opt").forEach((x) => x.classList.toggle("primary", x.dataset.lang === code));
  await hydrateAddressBook();

  const loc = await chrome.storage.local.get(["autoLockMinutes", "bellNetwork"]);
  if (loc.autoLockMinutes) el("pref-autolock").value = String(loc.autoLockMinutes);
  state.networkId = loc.bellNetwork === "mainnet" ? "mainnet" : "testnet";
  renderNetworkPill();

  const sess = await chrome.storage.session.get(["activeWallet", "sessionAccounts"]);
  if (Array.isArray(sess.sessionAccounts) && sess.sessionAccounts.length) {
    state.accounts = mergeVaultAccounts([], sess.sessionAccounts);
  }
  if (sess.activeWallet) {
    applyAccount(sess.activeWallet);
    await refreshAll();
    // Auto-discover deterministic Quantum Vault if Checking-only on Testnet & none cached yet
    if (!state.walletId && state.ownerPub && activeNet().supportsQuantumVault && state.checking.exists) {
      discoverVaultsForOwner(sdk(), state.ownerPub, activeNet()).then(async (list) => {
        if (list.length > 0 && !state.walletId) {
          state.walletId = list[0].walletId;
          state.vaultIndex = Number(list[0].vaultIndex ?? 0);
          await refreshAll();
        }
      }).catch(() => {});
    }
    await resumeCompletedBackgroundPasskey();
  } else if (await hasPinVault()) {
    el("view-main").classList.add("hidden");
    el("bottom-dock").classList.add("hidden");
    el("view-lock").classList.remove("hidden");
    el("unlock-pin").focus();
  } else {
    updateButtons();
  }
}

boot();
