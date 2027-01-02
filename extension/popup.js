import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { WALLET_CONFIG } from "./config.js";
import { shortAddr, statusBytesToHex as _statusBytesToHex } from "./modules/format.js";
import { activityIsNoise, activityMatchesScope } from "./modules/activity-helpers.js";
import { isV45ContractStatus } from "./modules/vault-v45.js";
import {
  AUDIT_TIER as VOS_AUDIT_TIER,
  CAP as VOS_CAP,
  VOS_ACT,
  buildVaultOsPqSig,
  cancelVaultOsPending,
  deployPersonalVaultOs,
  describeCapabilities as vosDescribeCapabilities,
  disputeEscrow,
  encodeAdaptivePolicyConfig,
  encodeAgentEscrowConfig,
  encodeCanaryConfig,
  encodeGasSponsorConfig,
  encodeMoneyPipesConfig,
  encodeSocialRecoveryConfig,
  encodeVelocityConfig,
  executeVaultOsPending,
  installVaultOsModule,
  killEscrowAgent,
  readEscrowRecord,
  readMerchantBond,
  readPluginManifest,
  readRegistryModules,
  readVaultOsModules,
  readVaultOsPending,
  readVaultOsStatus,
  depositVaultOs,
  setVaultOsModuleCap,
  setVaultOsModuleEnabled,
  settleEscrow,
  unfreezeVaultOs,
  uninstallVaultOsModule,
  validateInstallRequest as vosValidateInstallRequest,
} from "./modules/vault-os.js";
import {
  decryptPayload,
  decryptPqSecret,
  encryptClaimKit,
  encryptPayload,
  estimatePasscodeStrength,
  fromHex,
  getAccountKey,
  hasPinVault,
  hasSecondarySlot,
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
  ACT_ABORT_INHERIT,
  ACT_APPROVE_REC,
  ACT_CANCEL_PENDING,
  ACT_DISABLE_SHIELD,
  ACT_INSTANT_EXIT,
  ACT_PASSKEY_CHECKIN,
  ACT_PASSKEY_SEND,
  ACT_PASSKEY_SWAP,
  ACT_PASSKEY_UNFREEZE,
  ACT_ROTATE_MLDSA,
  ACT_ROTATE_OWNER,
  ACT_SEND_PQ,
  ACT_SET_ASSET_LIMIT,
  ACT_SET_DURESS_KEY,
  ACT_SET_GUARDIANS,
  ACT_SET_LIMIT,
  ACT_SET_PASSKEY,
  ACT_SET_PASSKEY_POLICY,
  ACT_SET_ROOT,
  ACT_SET_SCHEDULE,
  ACT_SET_SUBCARD,
  ACT_SET_SWAP_ROUTER,
  ACT_SET_TRUSTED,
  ACT_SET_UNDO_DELAY,
  ACT_SET_UNTRUSTED_CAP,
  ACT_UNFREEZE,
  ASSET_PRIMARY,
  ASSET_XLM,
  CONTEXT_BYTES,
  MAX_UNDO_DELAY,
  MIN_EXIT_COOLDOWN,
  MIN_ROTATION_TIMELOCK,
  NETWORKS,
  PASSKEY_POLICY_OPTIONAL,
  PASSKEY_POLICY_REQUIRED_2FA,
  base64UrlEncode,
  buildApproveRecoveryPayload,
  buildCancelPendingPayload,
  buildGuardiansPayload,
  buildSwapPayload,
  computeMerkleTree,
  concatBytes,
  deriveDeterministicVaultSalt,
  discoverVaultsForOwner,
  fetchLiveXlmUsd,
  fetchLiquidTokenPrices,
  formatStroopsToDecimal,
  fundTestnetAccount,
  getDirectActivity,
  getHorizonBalances,
  getHorizonDexQuote,
  getNet,
  getVaultSwapQuote,
  i128be,
  isV45VaultStatus,
  parseDecimalToStroops,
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
  validateStellarMemo,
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

function statusBytesToHex(raw) {
  return _statusBytesToHex(raw, toHex);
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
  passkeyPkHex: "",
  passkeyLabel: "",
  coldPqMode: false,
  vaultIndex: 0,
  hasMnemonic: false,
  hasPqKey: false,
  hasPinVault: false,
  txAuthPolicy: "review",
  checking: { exists: false, xlm: 0, usdc: 0, hasUsdcTrust: false, memoRequired: false, assets: [] },
  status: null,
  assetLimits: {
    [ASSET_XLM]: { daily: 0, untrusted: 0, spent: 0 },
    [ASSET_PRIMARY]: { daily: 0, untrusted: 0, spent: 0 },
  },
  sendFrom: "checking",
  sendAsset: "XLM",
  sendAssetIssuer: "",
  federationMemo: null,
  selectedToken: { bucket: "checking", code: "XLM", issuer: "" },
  sendRoute: { kind: "checking", blocked: false, label: "Standard Direct", btnLabel: "Send", btnClass: "primary" },
  // v4.2 swap source: "standard" (G… owner key) | "vault" (C… contract). Kept as a real state
  // switch (never hard-coded) so a future contract-level swap entry point only has to unblock it.
  swapFrom: "standard",
  // v4.4.0: home wallet switch (Standard G… ↔ Quantum Vault C…) + activity wallet scope.
  walletView: "standard",
  activityScope: "all",
  // v4.2 activity feed: one normalised event list + a filter the chips drive.
  activityEvents: [],
  activityFilter: "all",
  activityState: "idle", // idle | loading | ok | empty | error
  xlmUsd: 0.28,
  xlmChange24h: null,
  usdcUsd: 1.0,
  tokenPrices: {},
  priceSource: "",
  swapSlippageBps: 100,
  lastQuote: null,
  sessionTxs: [],
  trustedCache: new Set(),
  // v4.5.0 state
  decoyMode: false,
  decoyData: null,
  pendingSend: null,
  latestLedger: 0,
  travelMode: null,
  hasDuressSlot: false,
  legacyDraft: [],
  agentSubcards: [],
  lastCreatedAgent: null,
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
  if (state.decoyMode && ["set-recovery", "set-legacy", "set-agents", "set-plugins", "set-shield", "set-safety", "set-accounts", "set-passkey", "set-passcode", "set-pin", "set-dapps", "send", "swap", "add-token"].includes(name)) {
    name = "home";
  }
  if (name !== "set-recovery") hideRecoverySecrets();
  if (name !== "set-agents") clearEphemeralAgentSecret();
  if (name !== "set-plugins") stopVosQrCamera();
  if (name !== "token") el("tok-more-menu")?.classList.add("hidden");
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `v-${name}`));
  const vp = el("view-main");
  if (vp) vp.scrollTop = 0;
  const dockRoot = name.startsWith("set-") ? "settings" : (["send", "recv", "token", "add-token"].includes(name) ? "home" : name);
  document.querySelectorAll(".dock-btn").forEach((b) => b.classList.toggle("active", b.dataset.dock === dockRoot));
  const hideDockForSettings = name === "settings";
  el("bottom-dock")?.classList.toggle("hidden", hideDockForSettings);
  el("settings-close-bar")?.classList.toggle("hidden", !hideDockForSettings);
  document.querySelector(".bottom-fade")?.classList.toggle("hidden", hideDockForSettings);
  if (name === "activity") refreshActivity();
  if (name === "swap") refreshSwapQuote();
  if (name === "token") renderTokenDetail();
  if (name === "add-token") renderAddTokenPresets();
  if (name === "set-dapps") renderDapps();
  if (name === "set-contacts") renderContacts();
  if (name === "set-accounts") renderAccountsList();
  if (name === "set-shield") renderShieldSettings();
  if (name === "set-passkey") syncPasskeyBgBanner();
  if (name === "set-legacy") renderLegacyView();
  if (name === "set-safety") renderSafetyView();
  if (name === "set-agents") renderAgentsView();
  if (name === "set-plugins") renderVaultOsView();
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
    passkeyPkHex: state.passkeyPkHex,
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
  state.passkeyPkHex = acc.passkeyPkHex || "";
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

async function syncBackgroundSession(explicitPasscode = "") {
  const wallet = activeAccountObj();
  if (wallet) state.accounts = mergeVaultAccounts(state.accounts, [wallet]);
  // v4.1.1: never broadcast an empty ownerSecret — a secret-stripped payload must not look like
  // "this wallet has no key" to background.js (which keeps live RAM secrets instead of wiping them).
  const scrub = (a) => (a && typeof a === "object" && !a.ownerSecret
    ? Object.fromEntries(Object.entries(a).filter(([k]) => k !== "ownerSecret"))
    : a);
  const payloadWallet = wallet ? scrub(wallet) : wallet;
  const payloadAccounts = Array.isArray(state.accounts) ? state.accounts.map(scrub) : state.accounts;
  await chrome.runtime.sendMessage({
    type: "EXT_SET_SESSION",
    wallet: payloadWallet,
    accounts: payloadAccounts,
  });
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
    }
    return isStellarSecret(state.ownerSecret);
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
      desc: "Your Standard key is not in this popup's memory. Enter your Bell Wallet passcode to unlock it locally for this action.",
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
  syncBackgroundSession(pass).catch(() => {});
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
  state.hasPinVault = true;
  sessionPasscode = pass;
  await syncBackgroundSession();
  return true;
}

function decodeFederationHashToHex(raw) {
  const clean = String(raw || "").trim();
  if (/^[0-9a-f]{64}$/i.test(clean)) return clean.toLowerCase();
  try {
    const b64 = clean.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    if (bin.length === 32) {
      const bytes = new Uint8Array(32);
      for (let i = 0; i < 32; i += 1) bytes[i] = bin.charCodeAt(i);
      return toHex(bytes);
    }
  } catch {
    /* invalid base64 — fall through so validateStellarMemo rejects cleanly */
  }
  return clean;
}

function normalizeFederationMemo(rawMemo, rawMemoType) {
  const mType = String(rawMemoType || "").trim().toLowerCase();
  const hasVal = rawMemo !== undefined && rawMemo !== null && String(rawMemo) !== "";
  if ((!mType || mType === "none") && !hasVal) return null;
  if (mType === "none" && hasVal) {
    throw new Error("Federation server returned a memo value with memo_type=none");
  }
  const effType = !mType ? "text" : (mType === "return" ? "hash" : mType);
  const rawStr = String(rawMemo ?? "");
  const val = effType === "hash" ? decodeFederationHashToHex(rawStr) : rawStr;
  return validateStellarMemo({ type: effType, value: val });
}

async function resolveRecipientInput(raw) {
  const v = String(raw || "").trim();
  if (/^[GC][A-Z2-7]{55}$/.test(v)) {
    return { address: v, memo: null, federated: false, federationName: "" };
  }
  if (v.includes("*")) {
    const r = await fetch(`${API_BASE}/api/federation?q=${encodeURIComponent(v)}`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || "Federation lookup failed");
    const acc = String(d.account_id || "").trim();
    if (!/^[GC][A-Z2-7]{55}$/.test(acc)) {
      throw new Error("Federation server returned an invalid Stellar address");
    }
    const memo = normalizeFederationMemo(d.memo, d.memo_type);
    return { address: acc, memo, federated: true, federationName: v };
  }
  throw new Error("Enter a valid Stellar G… / C… address or user*domain.com");
}

async function resolveInputAddress(raw, opts = {}) {
  const res = await resolveRecipientInput(raw);
  if (opts?.rejectMemo && res.memo) {
    throw new Error(
      `Federation address ${res.federationName || raw} requires Memo (${res.memo.type.toUpperCase()}: ${res.memo.value}), which Soroban contract calls cannot attach. Use a direct Standard (G…) address.`,
    );
  }
  return res.address;
}

async function verifyOwnedVaultStatus(S, walletId, expectedOwnerPub, net) {
  const wid = String(walletId || "").trim();
  const owner = String(expectedOwnerPub || "").trim();
  if (!/^C[A-Z2-7]{55}$/.test(wid) || (S?.StrKey?.isValidContract && !S.StrKey.isValidContract(wid))) {
    throw new Error("Invalid Quantum Vault contract ID (C…).");
  }
  if (!/^G[A-Z2-7]{55}$/.test(owner)) {
    throw new Error("No active Standard owner account.");
  }
  const st = await simRead(S, wid, "status", [], net);
  const onChainOwner = String(st?.owner || "").trim();
  if (!onChainOwner || onChainOwner !== owner) {
    throw new Error(
      `Vault ownership mismatch: contract ${shortAddr(wid)} is owned by ${onChainOwner ? shortAddr(onChainOwner) : "an unknown account"}, not your active account (${shortAddr(owner)}). Deposit blocked.`,
    );
  }
  return st;
}

function recordSessionTx(label, hash) {
  if (!hash) return;
  state.sessionTxs.unshift({
    label,
    hash,
    network: state.networkId,
    ts: Date.now(),
  });
  if (state.sessionTxs.length > 25) state.sessionTxs.length = 25;
  try {
    chrome.storage.session.set({ bellSessionTxs: state.sessionTxs.slice(0, 25) }).catch(() => {});
  } catch { /* session storage unavailable */ }
  const norm = normaliseSessionTx(state.sessionTxs[0]);
  if (norm && Array.isArray(state.activityEvents)) {
    state.activityEvents = mergeActivityEvents([norm, ...state.activityEvents]).slice(0, ACTIVITY_LIMIT);
    state.activityState = state.activityEvents.length ? "ok" : state.activityState;
  }
  renderActivityFeed();
  if (el("v-activity")?.classList.contains("active")) {
    refreshActivity();
  }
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
  const banner = el("home-net-banner");
  const bannerTxt = el("home-net-banner-txt");
  if (banner && bannerTxt) {
    banner.classList.toggle("is-mainnet", net.id === "mainnet");
    banner.classList.toggle("is-testnet", net.id !== "mainnet");
    bannerTxt.replaceChildren();
    bannerTxt.append(
      document.createTextNode(activityIsVi() ? "Bạn đang trên " : "You are on "),
      Object.assign(document.createElement("strong"), { textContent: net.label }),
    );
  }
}

function updateButtons() {
  const hasOwner = Boolean(state.ownerPub);
  const net = activeNet();
  const hasVault = Boolean(net.supportsQuantumVault && state.walletId);
  const st = state.status;
  const shield = Boolean(hasVault && st && Number(st.mode) === 1);
  const frozen = Boolean(hasVault && st && st.frozen);
  const pkEnabled = Boolean(hasVault && st && st.passkey_enabled);
  const pkPolicyRequired = Boolean(pkEnabled && Number(st.passkey_policy || 0) === PASSKEY_POLICY_REQUIRED_2FA);
  const canPqSign = Boolean(shield && !state.coldPqMode && (state.pqSkHex || state.hasPqKey || state.hasPinVault));

  el("welcome-card").classList.toggle("hidden", hasOwner);
  el("home-active").classList.toggle("hidden", !hasOwner);
  el("acc-name-label").textContent = hasOwner ? (state.name || "Main Wallet") : "Bell Wallet";
  if (el("btn-copy-quick")) el("btn-copy-quick").disabled = !hasOwner;
  if (el("btn-qr-quick")) el("btn-qr-quick").disabled = !hasOwner;

  const pkJump = el("btn-pk-jump");
  if (pkJump) pkJump.classList.toggle("hidden", !pkEnabled);
  const pkBadge = el("set-pk-badge");
  if (pkBadge) {
    pkBadge.textContent = pkPolicyRequired ? "2FA" : (pkEnabled ? "ON" : "Optional");
    pkBadge.className = `row-badge ${pkEnabled ? "on" : ""}`.trim();
  }
  const pkTitle = el("pk-state-title");
  const pkSub = el("pk-state-sub");
  const pkPill = el("pk-state-pill");
  if (pkTitle && pkSub && pkPill) {
    pkTitle.textContent = pkEnabled ? (state.passkeyLabel || "Mobile Passkey Active") : "Not linked yet";
    pkSub.textContent = pkEnabled
      ? `On-chain secp256r1 · Nonce #${Number(st.passkey_nonce || 0)} · ${pkPolicyRequired ? "2FA Required" : "0-Gas Optional"}`
      : !hasVault
        ? "Activate Quantum Vault on Testnet first (Standard G… uses local gate below)"
        : frozen
          ? "Quantum Vault is frozen — unfreeze with ML-DSA-44 first"
          : (shield && !canPqSign)
            ? "Cold-PQ mode active — restore ML-DSA-44 key in Quantum Shield to manage Passkey"
            : "Optional 0-Gas convenience or Required On-Chain 2FA";
    pkPill.textContent = pkPolicyRequired ? "2FA ON" : (pkEnabled ? "ACTIVE" : "OFF");
    pkPill.className = `row-badge ${pkEnabled ? "on" : ""}`.trim();
  }
  const pkPolBadge = el("pk-policy-badge");
  const pkPolBtn = el("btn-pk-policy-toggle");
  if (pkPolBadge && pkPolBtn) {
    pkPolBadge.textContent = pkPolicyRequired ? "REQUIRED 2FA" : (pkEnabled ? "OPTIONAL" : "OFF");
    pkPolBadge.className = `row-badge ${pkPolicyRequired ? "on" : ""}`.trim();
    pkPolBtn.textContent = te(pkPolicyRequired ? "pk_policy_btn_off" : "pk_policy_btn_on");
    pkPolBtn.disabled = !hasVault || frozen || !pkEnabled || (shield && !canPqSign);
  }
  const txAuthSel = el("pref-tx-auth");
  if (txAuthSel) txAuthSel.value = state.txAuthPolicy || "review";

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
  // v4.2: keep the swap source segment honest on every refresh (it reflects state.walletId,
  // state.status.frozen and the contract's lack of a swap entry point).
  renderSwapSourceUi();
}

// v4.1.1 (fix 4): the deposit affordance stays on screen even when status() simulation fails.
function renderVaultDepositAvailability(online) {
  const btn = el("btn-vault-deposit");
  if (btn) {
    btn.disabled = !online;
    btn.title = online
      ? "Move XLM from Standard into your Quantum Vault"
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
  syncDecoyUiChrome();
  if (state.decoyMode) {
    const decoy = state.decoyData || {};
    const dXlm = Number(decoy.decoyBalanceXlm ?? state.checking.xlm ?? 12.5);
    const dUsd = dXlm * state.xlmUsd;
    setSplitUsd(el("bal-total-usd"), dUsd);
    const dChg = Number.isFinite(state.xlmChange24h) ? state.xlmChange24h : null;
    const dPrev = dChg !== null && (1 + dChg / 100) > 0 ? dUsd / (1 + dChg / 100) : dUsd;
    renderBalanceDelta(el("bal-total-sub"), dUsd, dUsd - dPrev, dChg, dChg !== null);
    if (el("hero-bal-lbl")) el("hero-bal-lbl").textContent = te("net_worth_lbl");
    el("wallet-view-seg")?.classList.add("hidden");
    el("bucket-checking")?.classList.remove("hidden");
    el("bucket-vault")?.classList.add("hidden");
    el("pending-send-banner")?.classList.add("hidden");
    el("travel-pill")?.classList.add("hidden");
    el("btn-pk-jump")?.classList.add("hidden");
    el("phase-pill")?.classList.add("hidden");
    el("mode-pill").textContent = "STANDARD ONLY";
    el("mode-pill").className = "pill";
    if (el("mode-dot")) el("mode-dot").className = "status-dot";
    el("chk-addr-short").textContent = shortAddr(state.ownerPub);
    el("chk-xlm").textContent = dXlm.toFixed(2);
    el("chk-xlm-usd").textContent = `$${dUsd.toFixed(2)}`;
    el("chk-usdc").textContent = "0.00";
    el("chk-usdc-usd").textContent = "$0.00";
    el("chk-faucet-wrap")?.classList.add("hidden");
    el("btn-protect-vault")?.classList.add("hidden");
    el("welcome-card")?.classList.add("hidden");
    el("home-active")?.classList.remove("hidden");
    el("acc-name-label").textContent = state.name || "Daily Wallet";
    if (el("btn-copy-quick")) el("btn-copy-quick").disabled = !state.ownerPub;
    if (el("btn-qr-quick")) el("btn-qr-quick").disabled = !state.ownerPub;
    if (state.ownerPub) {
      el("recv-pub").textContent = state.ownerPub;
      renderSafeQr(el("qr-box"), `web+stellar:pay?destination=${state.ownerPub}`);
      if (el("expert-link")) el("expert-link").href = `${activeNet().explorer}/account/${encodeURIComponent(state.ownerPub)}`;
    }
    if (el("recv-cid")) el("recv-cid").textContent = "";
    if (el("btn-copy-cid")) el("btn-copy-cid").disabled = true;
    el("qr-vault-box")?.replaceChildren();
    el("expert-vault-link")?.classList.add("hidden");
    el("recv-vault-details")?.classList.add("hidden");
    return;
  }
  el("recv-vault-details")?.classList.remove("hidden");
  const net = activeNet();
  const st = state.status;
  const chkXlm = Number(state.checking.xlm || 0);
  const chkUsdc = Number(state.checking.usdc || 0);
  const hasVault = Boolean(net.supportsQuantumVault && state.walletId && st);
  const vltXlm = hasVault ? Number(st.balance_xlm ?? 0) / 1e7 : 0;
  const vltUsdc = hasVault ? Number(st.balance_primary ?? 0) / 1e7 : 0;
  if (!hasVault && state.walletView === "vault") state.walletView = "standard";
  const viewVault = Boolean(state.walletView === "vault" && hasVault);
  const travelActive = Boolean(state.travelMode?.active && (!state.travelMode.walletId || state.travelMode.walletId === state.walletId));
  const hideVaultBal = Boolean(travelActive && state.travelMode?.hideVaultOnHome);
  el("travel-pill")?.classList.toggle("hidden", !travelActive);
  el("vault-travel-mask")?.classList.toggle("hidden", !(hasVault && hideVaultBal));

  // 1. Net Worth Hero — pure total USD across liquid-priced tokens + real 24h change (green/red)
  const shownXlm = viewVault ? vltXlm : (hasVault ? chkXlm : chkXlm + vltXlm);
  const shownUsdc = viewVault ? vltUsdc : (hasVault ? chkUsdc : chkUsdc + vltUsdc);
  let totalUsd = shownXlm * state.xlmUsd + shownUsdc * state.usdcUsd;
  let prev24hUsd = 0;
  let hasLiveDelta = false;
  if (Number.isFinite(state.xlmChange24h) && (1 + state.xlmChange24h / 100) > 0) {
    prev24hUsd += (shownXlm * state.xlmUsd) / (1 + state.xlmChange24h / 100);
    hasLiveDelta = true;
  } else {
    prev24hUsd += shownXlm * state.xlmUsd;
  }
  prev24hUsd += shownUsdc * state.usdcUsd;

  if (!viewVault && net.id === "mainnet") {
    const prices = state.tokenPrices || {};
    for (const tok of getExtraStandardTokens()) {
      // MED-02 / HIGH-03: Only include verified official issuers in Hero USD Net Worth totals.
      if (!isVerifiedToken(tok.code, tok.issuer, net)) continue;
      const p = prices[`${tok.code}:${tok.issuer}`];
      if (!p?.priced || !(p.usd > 0)) continue;
      const val = Number(tok.balance || 0) * p.usd;
      totalUsd += val;
      if (Number.isFinite(p.change24h) && (1 + p.change24h / 100) > 0) {
        prev24hUsd += val / (1 + p.change24h / 100);
        hasLiveDelta = true;
      } else {
        prev24hUsd += val;
      }
    }
  }
  const deltaUsd = totalUsd - prev24hUsd;
  const deltaPct = prev24hUsd > 0 ? (deltaUsd / prev24hUsd) * 100 : 0;
  setSplitUsd(el("bal-total-usd"), totalUsd);
  renderBalanceDelta(el("bal-total-sub"), totalUsd, deltaUsd, deltaPct, hasLiveDelta);
  if (el("hero-bal-lbl")) {
    el("hero-bal-lbl").textContent = hasVault
      ? te(viewVault ? "wv_vault_bal" : "wv_std_bal")
      : te("net_worth_lbl");
  }

  // Wallet switch (Standard ↔ Quantum Vault) — only meaningful once a Vault exists.
  const wvSeg = el("wallet-view-seg");
  if (wvSeg) {
    wvSeg.classList.toggle("hidden", !hasVault);
    const stdBtn = el("wv-standard");
    const vltBtn = el("wv-vault");
    if (stdBtn) {
      stdBtn.classList.toggle("is-active", !viewVault);
      stdBtn.setAttribute("aria-pressed", String(!viewVault));
    }
    if (vltBtn) {
      vltBtn.classList.toggle("is-active", viewVault);
      vltBtn.setAttribute("aria-pressed", String(viewVault));
    }
    if (el("wv-std-addr")) el("wv-std-addr").textContent = shortAddr(state.ownerPub);
    if (el("wv-vlt-addr")) el("wv-vlt-addr").textContent = state.walletId ? shortAddr(state.walletId) : "C…";
  }
  el("bucket-checking").classList.toggle("hidden", viewVault);
  el("bucket-vault").classList.toggle("hidden", Boolean(hasVault && !viewVault));

  // Top hero status chip
  const shield = Boolean(hasVault && Number(st.mode) === 1);
  const frozen = Boolean(hasVault && st.frozen);
  const pill = el("mode-pill");
  const dot = el("mode-dot");
  if (!net.supportsQuantumVault) {
    pill.textContent = "MAINNET / STANDARD";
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
    pill.textContent = "STANDARD ONLY";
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
  renderExtraStandardAssets();

  // Subtle Testnet Faucet pill when Checking balance == 0 on Testnet
  el("chk-faucet-wrap").classList.toggle("hidden", !(net.id === "testnet" && chkXlm <= 0.0001));
  // 1-Tap "Protect in Quantum Vault ->" CTA banner whenever Checking XLM > 20 on Testnet
  const showProtect = net.id === "testnet" && chkXlm > 20;
  el("btn-protect-vault").classList.toggle("hidden", !showProtect);
  if (showProtect) {
    const spare = Math.max(5, Math.floor(chkXlm - 10));
    el("protect-cta-sub").textContent = state.walletId
      ? `Deposit ${spare} XLM from Standard into your ML-DSA-44 Vault`
      : `Activate Quantum Vault (1-TX) & shield excess XLM behind daily caps`;
  }

  // 3. Quantum Vault (C…) Bucket Card
  const vltBadge = el("vlt-badge");
  if (!net.supportsQuantumVault) {
    el("vlt-addr-short").textContent = "Protocol 30 (CAP-87)";
    vltBadge.textContent = "Protocol 30 Testnet Preview";
    vltBadge.className = "bucket-badge is-preview";
    el("vault-mainnet-note").classList.remove("hidden");
    el("vault-inactive-cta").classList.add("hidden");
    el("vault-active-body").classList.add("hidden");
  } else if (!state.walletId || !st) {
    el("vlt-addr-short").textContent = state.walletId ? shortAddr(state.walletId) : "Not activated";
    vltBadge.textContent = "PQ SHIELD (ML-DSA-44)";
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
      el("limit-txt").textContent = "Unavailable - retry";
      el("limit-bar").style.width = "0%";
      renderVaultDepositAvailability(false);
    } else {
      el("vault-inactive-cta").classList.remove("hidden");
      el("vault-active-body").classList.add("hidden");
    }
  } else {
    el("vlt-addr-short").textContent = shortAddr(state.walletId);
    vltBadge.textContent = frozen ? "FROZEN" : shield ? (state.coldPqMode ? "COLD-PQ (ML-DSA-44)" : "PQ SHIELD (ML-DSA-44)") : "STANDARD VAULT";
    vltBadge.className = `bucket-badge ${frozen ? "is-frozen" : "is-pq"}`;
    el("vault-mainnet-note").classList.add("hidden");
    el("vault-inactive-cta").classList.add("hidden");
    el("vault-active-body").classList.toggle("hidden", hideVaultBal);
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
  renderPendingSendBanner();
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
  const undoSel = el("cfg-undo-delay");
  const undoBtn = el("btn-save-undo-delay");
  if (undoSel && st && !undoSel.matches(":focus")) {
    const d = Number(st.undo_delay || 0);
    if (["0", "6", "12", "60"].includes(String(d))) undoSel.value = String(d);
  }
  if (undoBtn) {
    undoBtn.disabled = !hasVault || Boolean(st?.frozen) || (shield && (state.coldPqMode || !(state.pqSkHex || state.hasPqKey || state.hasPinVault)));
  }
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
  if (state.decoyMode) {
    renderHomeBuckets();
    return;
  }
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
    state.xlmChange24h = Number.isFinite(pxRes.value.xlmChange24h) ? Number(pxRes.value.xlmChange24h) : null;
    state.priceSource = pxRes.value.source || "";
  }
  if (balRes.status === "fulfilled" && balRes.value) {
    state.checking = balRes.value;
    try {
      const extras = getExtraStandardTokens();
      // MED-03: Only query Mainnet Horizon liquidity pools when on Mainnet (never leak Testnet asset lists).
      if (net.id === "mainnet" && extras.length) {
        state.tokenPrices = await fetchLiquidTokenPrices(extras, state.xlmUsd, state.xlmChange24h, 10_000, net.id);
      } else {
        state.tokenPrices = {};
      }
    } catch {
      state.tokenPrices = {};
    }
  }

  if (net.supportsQuantumVault && state.walletId) {
    try {
      state.status = await simRead(S, state.walletId, "status", [], net);
      state.latestLedger = Number(state.status?.ledger || 0);
      await refreshVaultAssetLimits();
      if (state.status?.pending_send) {
        try {
          state.pendingSend = await simRead(S, state.walletId, "pending_send", [], net);
        } catch {
          state.pendingSend = null;
        }
      } else {
        state.pendingSend = null;
      }
    } catch {
      state.status = null;
      state.pendingSend = null;
    }
  } else {
    state.status = null;
    state.pendingSend = null;
  }

  // Keep unlocked duressArmed flag (KDF v5 stores duressArmed inside encrypted primary snapshot).
  void isV45ContractStatus;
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

  // Vault supports only XLM & official USDC today; always clear custom sendAssetIssuer when switching to Vault.
  if (state.sendFrom === "vault") {
    if (state.sendAsset !== "XLM" && state.sendAsset !== "USDC") {
      state.sendAsset = "XLM";
    }
    state.sendAssetIssuer = state.sendAsset === "USDC" ? net.usdcIssuer : "";
  }

  const list = el("send-asset-list");
  if (list) {
    list.querySelectorAll(".is-extra-asset").forEach((n) => n.remove());
    if (state.sendFrom === "checking") {
      const extras = getExtraStandardTokens();
      for (const tok of extras) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "asset-pill is-extra-asset";
        b.dataset.sendAsset = tok.code;
        b.dataset.sendIssuer = tok.issuer;
        b.append(makeTokenAvatar(tok.code, true, false, tok.issuer), Object.assign(document.createElement("span"), { textContent: isVerifiedToken(tok.code, tok.issuer, net) ? tok.code : `${tok.code} (Unverified)` }));
        b.addEventListener("click", () => {
          state.sendAsset = tok.code;
          state.sendAssetIssuer = tok.issuer;
          syncSendSelectorsUi();
          updatePreflight();
        });
        list.appendChild(b);
      }
    }
    list.querySelectorAll("[data-send-asset]").forEach((btn) => {
      const match = btn.dataset.sendAsset === state.sendAsset
        && String(btn.dataset.sendIssuer || "") === String(state.sendAssetIssuer || "");
      btn.classList.toggle("active", match);
    });
  }

  const issuerNote = el("send-asset-issuer-note");
  if (issuerNote) {
    const showIssuer = state.sendFrom === "checking" && Boolean(state.sendAssetIssuer) && state.sendAsset !== "XLM";
    issuerNote.classList.toggle("hidden", !showIssuer);
    if (showIssuer) issuerNote.textContent = `Issuer: ${shortAddr(state.sendAssetIssuer)}`;
  }

  const avail = getSendAvailableBalance();
  if (el("send-avail")) el("send-avail").textContent = `${formatTokenAmt(avail)} ${state.sendAsset}`;
  const undoHint = el("send-undo-hint");
  if (undoHint) {
    const delay = Number(state.status?.undo_delay || 0);
    const showUndo = Boolean(state.sendFrom === "vault" && delay > 0);
    undoHint.classList.toggle("hidden", !showUndo);
    if (showUndo) undoHint.textContent = `Undo Send active: Vault sends wait ${delay} ledgers (~${delay * 5}s) before settlement.`;
  }
}

function getSendAvailableBalance() {
  if (state.sendFrom === "checking") {
    if (state.sendAsset === "XLM") return Number(state.checking.xlm || 0);
    if (state.sendAsset === "USDC" && (!state.sendAssetIssuer || state.sendAssetIssuer === activeNet().usdcIssuer)) {
      return Number(state.checking.usdc || 0);
    }
    const found = (Array.isArray(state.checking.assets) ? state.checking.assets : []).find(
      (a) => a.code === state.sendAsset && (!state.sendAssetIssuer || a.issuer === state.sendAssetIssuer),
    );
    return Number(found?.balance || 0);
  }
  const st = state.status;
  if (!st) return 0;
  return state.sendAsset === "USDC"
    ? Number(st.balance_primary ?? 0) / 1e7
    : Number(st.balance_xlm ?? 0) / 1e7;
}

function syncSendMemoCounter() {
  const cnt = el("send-memo-count");
  if (!cnt) return;
  const val = (el("send-memo")?.value || "").trim();
  const mType = (el("send-memo-type")?.value || "text").trim().toLowerCase();
  if (mType === "id") {
    cnt.textContent = val ? "ID (u64)" : "uint64";
  } else if (mType === "hash") {
    cnt.textContent = `${val.length}/64 hex`;
  } else {
    cnt.textContent = `${enc.encode(val).length}/28 B`;
  }
}

function readSendUiMemo() {
  const val = (el("send-memo")?.value || "").trim();
  if (!val) return null;
  const mType = (el("send-memo-type")?.value || "text").trim().toLowerCase();
  return validateStellarMemo({ type: mType, value: val });
}

function clearSendMemoUi() {
  state.federationMemo = null;
  if (el("send-memo")) el("send-memo").value = "";
  if (el("send-memo-type")) el("send-memo-type").value = "text";
  syncSendMemoCounter();
}

function updatePreflight() {
  syncSendMemoCounter();
  const to = el("send-to").value.trim();
  const rawAmtStr = el("send-amt").value;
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
      badgeText: state.sendFrom === "checking" ? "Standard Direct" : "Quantum Vault",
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

  let amtStroops = 0n;
  try {
    amtStroops = parseDecimalToStroops(rawAmtStr, { label: "Amount" });
  } catch (err) {
    setRoute({
      kind: "invalid",
      blocked: true,
      badgeText: "Invalid Amount",
      badgeCls: "is-warn",
      titleText: err?.message || "Amount must be greater than 0",
      titleCls: "is-warn",
      detailText: `Available: ${formatTokenAmt(avail)} ${asset} (up to 7 decimals).`,
      btnText: `Send ${asset}`,
      btnCls: "secondary",
    });
    return;
  }
  const amt = Number(formatStroopsToDecimal(amtStroops));
  const amtLabel = formatStroopsToDecimal(amtStroops, { minDecimals: 2 });

  let uiMemo = null;
  try {
    uiMemo = readSendUiMemo();
  } catch (memoErr) {
    setRoute({
      kind: "invalid_memo",
      blocked: true,
      badgeText: "Invalid Memo",
      badgeCls: "is-warn",
      titleText: "Invalid Stellar Memo",
      titleCls: "is-warn",
      detailText: memoErr?.message || "Check Memo format (Text <= 28 UTF-8 bytes, ID uint64, Hash 64-hex).",
      btnText: "Fix Memo",
      btnCls: "secondary",
    });
    return;
  }

  if (uiMemo && (state.sendFrom === "vault" || to.startsWith("C"))) {
    setRoute({
      kind: "memo_unsupported",
      blocked: true,
      badgeText: "Memo Unsupported",
      badgeCls: "is-warn",
      titleText: "Switch to Standard (G…) for Memos",
      titleCls: "is-warn",
      detailText: "Quantum Vault and Soroban contract transfers do not carry classic Horizon Memos. Switch From Account to Standard (G…) or clear Memo.",
      btnText: "Standard (G…) Required for Memo",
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
      titleText: `Insufficient ${state.sendFrom === "checking" ? "Standard" : "Vault"} ${asset}`,
      titleCls: "is-danger",
      detailText: `Available: ${avail.toFixed(2)} ${asset}.`,
      btnText: `Insufficient ${asset}`,
      btnCls: "secondary",
    });
    return;
  }

  const label = resolveLabelForAddress(to);
  if (state.sendFrom === "checking") {
    const isNativeOrOfficialUsdc = asset === "XLM" || (asset === "USDC" && (!state.sendAssetIssuer || state.sendAssetIssuer === activeNet().usdcIssuer));
    const isDepositToOwnVault = Boolean(state.walletId && to === state.walletId && activeNet().supportsQuantumVault);
    if (isDepositToOwnVault && !isNativeOrOfficialUsdc) {
      setRoute({
        kind: "blocked",
        blocked: true,
        badgeText: "Unsupported in Vault",
        badgeCls: "is-warn",
        titleText: `${asset} is Standard-only`,
        titleCls: "is-warn",
        detailText: "Quantum Vault supports XLM and USDC deposits only. Send custom tokens to a Standard (G…) or Soroban contract address.",
        btnText: "Select G… Recipient",
        btnCls: "secondary",
      });
      return;
    }
    if (to.startsWith("C") && !isDepositToOwnVault) {
      setRoute({
        kind: "checking_sac",
        blocked: false,
        badgeText: "Standard → Contract",
        badgeCls: "is-ok",
        titleText: `Transfer ${amtLabel} ${asset} to Contract`,
        titleCls: "is-ok",
        detailText: "Transfers via Soroban SAC from your Standard (G…) account.",
        btnText: `Send ${amtLabel} ${asset} (Standard)`,
        btnCls: "primary",
      });
      return;
    }
    setRoute({
      kind: isDepositToOwnVault ? "checking_deposit_vault" : "checking",
      blocked: false,
      badgeText: isDepositToOwnVault ? "Deposit to Vault" : "Standard Direct",
      badgeCls: "is-ok",
      titleText: isDepositToOwnVault
        ? `Move ${amtLabel} ${asset} into Quantum Vault`
        : `Standard Direct · ${amtLabel} ${asset}${label ? ` to ${label}` : ""}`,
      titleCls: "is-ok",
      detailText: isDepositToOwnVault
        ? "Protects funds behind your ML-DSA-44 per-asset spending caps."
        : `${uiMemo ? `Memo (${uiMemo.type.toUpperCase()}): ${uiMemo.value} · ` : ""}Direct Stellar ${activeNet().label} payment (~0.00001 XLM fee).`,
      btnText: isDepositToOwnVault ? `Deposit ${amtLabel} ${asset} to Vault` : `Send ${amtLabel} ${asset} (Standard Direct)`,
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
      detailText: "Switch to Standard (G…) or activate a Quantum Vault on Testnet.",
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
  const pkPolicyRequired = Boolean(pkEnabled && Number(st.passkey_policy || 0) === PASSKEY_POLICY_REQUIRED_2FA);
  if (!shield) {
    if (pkPolicyRequired) {
      setRoute({
        kind: "vault_2fa",
        blocked: false,
        badgeText: "Vault 2FA Required",
        badgeCls: "is-ok",
        titleText: `On-Chain 2FA · Send ${amt} ${asset}${label ? ` to ${label}` : ""}`,
        titleCls: "is-ok",
        detailText: "Contract enforces Owner Ed25519 + WebAuthn Passkey (send_2fa).",
        btnText: `Send ${amt} ${asset} (Owner + Passkey 2FA)`,
        btnCls: "passkey-btn",
      });
    } else {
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
    }
    return;
  }

  const capInfo = state.assetLimits[assetId] || { daily: 0, untrusted: 0, spent: 0 };
  const rem = Math.max(0, capInfo.daily - capInfo.spent);
  const trusted = state.trustedCache.has(to) || to === state.ownerPub;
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

  if (pkPolicyRequired) {
    setRoute({
      kind: "vault_2fa",
      blocked: false,
      badgeText: "Vault 2FA Required",
      badgeCls: "is-ok",
      titleText: trusted
        ? `On-Chain 2FA · Trusted ${label || shortAddr(to)}`
        : `On-Chain 2FA · ${amt} ${asset}`,
      titleCls: "is-ok",
      detailText: `Remaining ${asset} today: ${rem.toFixed(2)} / ${capInfo.daily.toFixed(2)}. Contract requires Owner + Passkey (send_2fa).`,
      btnText: `Send ${amt} ${asset} (Owner + Passkey 2FA)`,
      btnCls: "passkey-btn",
    });
  } else if (pkEnabled) {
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

// Policy-Aware Transaction Review, Passcode Gate & Local Passkey Assertion (for Standard G… wallets).
async function authorizeTx({
  badge = "CONFIRM TX",
  title = "Confirm Transaction",
  rows = [],
  danger = false,
  requirePasscode = false,
  forcePasscode = false,
  skipLocalPasskey = false,
  policyTitle = "Transaction Review",
  policyDesc = "",
  okLabel = "Confirm & Sign",
} = {}) {
  const hasVault = await hasPinVault();
  state.hasPinVault = hasVault;
  // Silently hydrate unlocked Ed25519 signer from service-worker RAM before deciding whether to re-prompt.
  if (hasVault && !forcePasscode && !isStellarSecret(state.ownerSecret)) {
    await hydrateOwnerSecretSilently();
  }
  const hasUnlockedSession = Boolean(sessionPasscode || isStellarSecret(state.ownerSecret));
  const effectivePolicy = state.txAuthPolicy || "review";
  const wantLocalPasskey = Boolean(effectivePolicy === "passkey" && !skipLocalPasskey && state.passkeyCredId);
  const needPasscode = Boolean(
    hasVault && (
      forcePasscode
      || effectivePolicy === "passcode"
      || (requirePasscode && !hasUnlockedSession)
      || (effectivePolicy === "passkey" && !skipLocalPasskey && !state.passkeyCredId && !hasUnlockedSession)
    ),
  );
  const resolvedPolicyDesc = policyDesc || (
    wantLocalPasskey
      ? "Local Extension Auth: review details, then confirm via your linked Passkey."
      : needPasscode
        ? "Confirm your Browser Passcode to authorize this transaction locally."
        : `Review details before signing on Stellar ${activeNet().label}.`
  );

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
    el("txa-pol-desc").textContent = resolvedPolicyDesc;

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
        syncBackgroundSession(entered).catch(() => {});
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
  if (wantLocalPasskey) {
    const chHex = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const { result: proof } = await requestMobilePasskey({
      action: "send",
      challengeHex: chHex,
      summary: `${title} · Local Extension Auth`,
    });
    if (!state.passkeyPkHex) {
      throw new Error("Stored Passkey P-256 public key is missing — unlink and re-link your Passkey in Settings to enable cryptographic verification.");
    }
    await verifyWebAuthnAssertionLocal({
      pk65Hex: state.passkeyPkHex,
      expectedChallengeHex: chHex,
      authDataHex: proof.authDataHex,
      clientDataJsonHex: proof.clientDataJsonHex,
      sigHex: proof.sigHex,
      expectedRpId: "bell.astroteam.site",
      expectedOrigin: "https://bell.astroteam.site",
    });
  }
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
      if (st0.hybridUrl) {
        hybridUrl = st0.hybridUrl;
      } else {
        const hu = new URL(st0.url);
        hu.searchParams.set("hybrid", "1");
        hybridUrl = hu.toString();
      }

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

function buildAdminExecCall(S, contractId, action, payload, sigVal, waVal) {
  return new S.Contract(contractId).call(
    "admin_exec",
    scU32(action),
    scBytes(payload instanceof Uint8Array ? payload : new Uint8Array(0)),
    sigVal || S.xdr.ScVal.scvVoid(),
    waVal || S.xdr.ScVal.scvVoid(),
  );
}

async function requestAdminPasskeyProof(S, st, action, payload, summary) {
  if (!st || Number(st.mode || 0) !== 1 || !st.passkey_enabled) {
    return S.xdr.ScVal.scvVoid();
  }
  const net = activeNet();
  const msg = await walletMsg(state.walletId, action, BigInt(st.passkey_nonce || 0), payload, net.passphrase);
  const chHex = toHex(await sha256(msg));
  const { result: proof } = await requestMobilePasskey({
    action: "send",
    challengeHex: chHex,
    summary,
  });
  return S.xdr.ScVal.scvMap([
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("auth_data"), val: scBytes(fromHex(proof.authDataHex)) }),
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("client_data_json"), val: scBytes(fromHex(proof.clientDataJsonHex)) }),
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("sig"), val: scBytes(fromHex(proof.sigHex)) }),
  ]);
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
  const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_PASSKEY, pk65, "Update Linked Passkey");
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_PASSKEY, pk65, sigVal, waVal)],
    `Link Passkey (${res.deviceLabel || "Mobile"})`,
    net,
  );
  recordSessionTx(`Link Passkey (${res.deviceLabel || "Mobile"})`, hash);
  state.passkeyCredId = res.credIdHex || "";
  state.passkeyPkHex = String(res.pk65Hex || "").toLowerCase();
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
  if (!state.ownerPub) throw new Error("No Standard account in this popup — restore or add an account first.");

  const chk = await getHorizonBalances(state.ownerPub, net);
  state.checking = chk;
  if (!chk.exists || chk.xlm < 2) {
    throw new Error("Fund Testnet Standard first (click Testnet Faucet on Home) before activating Quantum Vault.");
  }

  const dailyDefault = Number(el("cfg-limit")?.value || 25);
  const untrustedDefault = Math.min(dailyDefault, Number(el("cfg-untrusted")?.value || 5));

  const { passcode } = await authorizeTx({
    badge: "ACTIVATE VAULT · ML-DSA-44",
    title: "Activate Quantum Vault (Deterministic)",
    rows: [
      ["Standard Owner", shortAddr(state.ownerPub)],
      ["XLM Daily / Unk Cap", `${dailyDefault} XLM / ${untrustedDefault} XLM`],
      ["Exit Cooldown", "24h (17,280 ledgers)"],
      ...(initialDepositXlm > 0 ? [["Initial Deposit", `${initialDepositXlm} XLM`]] : []),
    ],
    // v4.1.1: do not re-ask for a passcode the popup already holds. The passcode IS still
    // required while the PQ secret is only inside the encrypted vault, because the next step
    // (unlockAccountSecretFromVault below) cannot decrypt it without a real passcode.
    requirePasscode: !state.ownerSecret || !state.pqSkHex,
    policyTitle: "NIST FIPS 204 ML-DSA-44 Shield (Independent Key)",
    policyDesc: "Deploys a deterministic C… Quantum Vault with an independent random ML-DSA-44 key (NOT derived from your 12 words). Export .bellkey.json to back up.",
    okLabel: "Activate Vault",
  });

  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const vaultIndex = Number(state.vaultIndex || 0);
  const salt = await deriveDeterministicVaultSalt(kp.publicKey(), vaultIndex);
  const predictedCid = predictContractId(S, kp.publicKey(), salt, net.passphrase);

  // Use stored independent ML-DSA-44 key or generate a fresh random key (decoupled from mnemonic).
  let pqPkHex = state.pqPkHex;
  let pqSkHex = state.pqSkHex;
  let pqSeedHex = state.pqSeedHex;
  if (!pqPkHex || !pqSkHex) {
    const { account } = await unlockAccountSecretFromVault(passcode);
    if (account?.pqPkHex && account?.pqSkHex) {
      pqPkHex = account.pqPkHex;
      pqSkHex = account.pqSkHex;
      pqSeedHex = account.pqSeedHex || "";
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
    if (existingSt && existingSt.owner) {
      if (String(existingSt.owner).trim() !== kp.publicKey()) {
        throw new Error(`Predicted Quantum Vault (${shortAddr(predictedCid)}) is owned by a different account.`);
      }
      alreadyInit = true;
    }
  } catch (err) {
    if (/owned by a different account/i.test(String(err?.message || ""))) throw err;
  }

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

  // v4.5.1: auto-connect Swap Router on newly initialized Quantum Vaults (non-fatal)
  const defaultRouterId = String(WALLET_CONFIG.swapRouterId || "").trim();
  if (/^C[A-Z2-7]{55}$/.test(defaultRouterId) && !alreadyInit) {
    try {
      const freshSt = await simRead(S, predictedCid, "status", [], net);
      if (isV45VaultStatus(freshSt) && !freshSt.swap_router_set) {
        let rSigVal = S.xdr.ScVal.scvVoid();
        if (Number(freshSt.mode) === 1 && pqSkHex) {
          const rMsg = await walletMsg(predictedCid, ACT_SET_SWAP_ROUTER, BigInt(freshSt.nonce), enc.encode(defaultRouterId), net.passphrase);
          rSigVal = scBytes(ml_dsa44.sign(rMsg, fromHex(pqSkHex), { context: CONTEXT_BYTES }));
        }
        const { hash: rHash } = await submitSorobanTx(
          S,
          kp,
          [buildAdminExecCall(S, predictedCid, ACT_SET_SWAP_ROUTER, enc.encode(defaultRouterId), rSigVal, S.xdr.ScVal.scvVoid())],
          "Connect Swap Router",
          net,
        );
        recordSessionTx("Connect Swap Router", rHash);
      }
    } catch { /* non-fatal: user can connect router later from Swap view */ }
  }

  if (initialDepositXlm > 0) {
    await verifyOwnedVaultStatus(S, predictedCid, kp.publicKey(), net);
    const depStroops = parseDecimalToStroops(String(initialDepositXlm), { label: "Initial deposit" });
    const depDisplay = formatStroopsToDecimal(depStroops, { minDecimals: 2 });
    const { hash: fundHash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(predictedCid).call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(depStroops))],
      `Deposit ${depDisplay} XLM to Vault`,
      net,
    );
    recordSessionTx(`Deposit ${depDisplay} XLM to Vault`, fundHash);
  }

  await persistActiveVault("Save activated Quantum Vault into your encrypted vault.", null, passcode);
  await refreshAll();
  toast(initialDepositXlm > 0
    ? `✓ Quantum Vault activated · deposited ${Number(initialDepositXlm).toFixed(2)} XLM from Standard`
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
    // Default to sweeping all spendable XLM (leaving 2 XLM gas reserve in Standard G…).
    const want = Number(suggestedXlm) > 0 ? Number(suggestedXlm) : avail;
    const initial = Math.min(want, avail);
    if (initial < 1) {
      throw new Error(`Quantum Vault is not activated yet, and Standard has only ${Number(state.checking.xlm || 0).toFixed(2)} XLM. Keep ${VAULT_DEPOSIT_RESERVE_XLM} XLM for fees and fund at least ${(VAULT_DEPOSIT_RESERVE_XLM + 1).toFixed(2)} XLM first.`);
    }
    await activateQuantumVaultFlow(Math.round(initial * 100) / 100);
    return;
  }
  const S = sdk();
  const net = activeNet();
  const verifiedSt = await verifyOwnedVaultStatus(S, state.walletId, state.ownerPub, net);
  state.status = verifiedSt;

  const availXlm = spendableCheckingXlm();
  if (availXlm < 1) {
    throw new Error(`Not enough spendable XLM in Standard — keep ${VAULT_DEPOSIT_RESERVE_XLM} XLM for Stellar fees (available: ${availXlm.toFixed(2)} XLM).`);
  }
  const prefill = Number(suggestedXlm) > 0 ? Math.min(Number(suggestedXlm), availXlm) : availXlm;
  const valStr = await openModal({
    title: "Deposit XLM to Quantum Vault",
    desc: `Move XLM from Standard (G…) into your ML-DSA-44 Vault (${shortAddr(state.walletId)}). Available to deposit: ${availXlm.toFixed(2)} XLM (${VAULT_DEPOSIT_RESERVE_XLM} XLM stays in Standard for fees).`,
    label1: "Amount (XLM)",
    type1: "number",
    ph1: "e.g. 25",
    val1: prefill.toFixed(2),
    okLabel: "Deposit to Vault",
  });
  if (valStr === null) return;
  const depStroops = parseDecimalToStroops(valStr, { label: "Deposit amount" });
  const availStroops = parseDecimalToStroops(availXlm.toFixed(7), { allowZero: true, label: "Available XLM" });
  if (depStroops > availStroops) {
    throw new Error(`Maximum deposit is ${availXlm.toFixed(2)} XLM — keep ${VAULT_DEPOSIT_RESERVE_XLM} XLM in Standard for Stellar fees.`);
  }
  const depDisplay = formatStroopsToDecimal(depStroops, { minDecimals: 2 });

  // v4.1.1 (fix 1): hydrate the signer silently first, then review (passcode only if hydration failed).
  await hydrateOwnerSecretSilently();
  const { passcode } = await authorizeTx({
    badge: "DEPOSIT TO VAULT",
    title: `Deposit ${depDisplay} XLM`,
    rows: [
      ["From", `Standard (${shortAddr(state.ownerPub)})`],
      ["To Vault", shortAddr(state.walletId)],
      ["Amount", `${depDisplay} XLM`],
      ["On-Chain Call", "deposit(from, asset=2, amount)"],
    ],
    requirePasscode: !state.ownerSecret,
    okLabel: `Deposit ${depDisplay} XLM`,
  });
  const kp = await ownerKeypair(passcode);
  await verifyOwnedVaultStatus(S, state.walletId, kp.publicKey(), net);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(depStroops))],
    `Deposit ${depDisplay} XLM to Vault`,
    net,
  );
  recordSessionTx(`Deposit ${depDisplay} XLM to Vault`, hash);
  toast(`✓ Protected +${depDisplay} XLM in Quantum Vault!`);
  await refreshAll();
}

// ---------- Activity: one normalised event model -> day-grouped, filtered feed ----------
// v4.2: the feed has two differently-shaped sources (Horizon account operations, and Soroban
// contract events from getDirectActivity). Both are normalised into ONE event shape here, deduped
// by tx hash, grouped by LOCAL day, then rendered by a single function that owns no data. The
// filter chips and Retry therefore re-render from state.activityEvents instead of re-fetching,
// and an unreachable source renders an explicit error row instead of a blank list.
const ACTIVITY_LIMIT = 40;

function activityIsVi() {
  try { return getExtLang() === "vi"; } catch { return false; }
}

function activityDayKey(ts) {
  const d = new Date(Number(ts) || 0);
  if (!Number.isFinite(d.getTime()) || d.getTime() <= 0) return "";
  const p2 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

function activityDayLabel(dayKey) {
  if (!dayKey) return "";
  if (dayKey === activityDayKey(Date.now())) return activityIsVi() ? "Hôm nay" : "Today";
  if (dayKey === activityDayKey(Date.now() - 86_400_000)) return activityIsVi() ? "Hôm qua" : "Yesterday";
  const d = new Date(`${dayKey}T12:00:00`);
  if (!Number.isFinite(d.getTime())) return dayKey;
  return d.toLocaleDateString(activityIsVi() ? "vi-VN" : "en-US", { day: "numeric", month: "short", year: "numeric" });
}

function activityTimeLabel(ts) {
  const d = new Date(Number(ts) || 0);
  if (!Number.isFinite(d.getTime()) || !Number(ts)) return "";
  try {
    return d.toLocaleTimeString(activityIsVi() ? "vi-VN" : "en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
  } catch {
    return "";
  }
}

function activityAmountText(amount, asset) {
  const raw = String(amount ?? "").trim();
  if (!raw) return "";
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return "";
  const body = n >= 1
    ? n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 4 })
    : n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 6 });
  return `${body} ${String(asset || "").trim()}`.trim();
}

function activityCleanTitle(rawTitle, kind, direction, source, amountText) {
  const vi = activityIsVi();
  const t = String(rawTitle || "").trim();
  if (kind === "swap") {
    if (/dex/i.test(t)) return vi ? "Đổi DEX" : "DEX Swap";
    return vi ? "Đổi trong Vault" : "Vault Swap";
  }
  if (kind === "deposit") return vi ? "Nạp vào Vault" : "Deposit to Vault";
  if (kind === "send") {
    if (source === "vault") return vi ? "Gửi từ Vault" : "Vault Send";
    if (/0-gas|passkey/i.test(t)) return vi ? "Gửi Passkey (0-Gas)" : "Passkey Send";
    if (/pq spend/i.test(t)) return vi ? "Chi tiêu PQ" : "PQ Spend";
    return vi ? "Gửi" : "Send";
  }
  if (kind === "receive") {
    if (source === "vault") return vi ? "Nhận từ Vault" : "Vault Receive";
    return vi ? "Nhận" : "Receive";
  }
  if (kind === "create_account") {
    if (direction === "out") return vi ? "Cấp vốn tài khoản" : "Fund Account";
    return vi ? "Nhận cấp vốn" : "Account Funded";
  }
  if (!t) return vi ? "Giao dịch" : "Transaction";
  // Strip duplicated "<amount> <ASSET>" substrings when the right column already displays amountText.
  if (amountText) {
    return t
      .replace(/\s*\(\+?[\d,.]+\s*(?:XLM|USDC|[A-Z0-9]{2,12})\)\s*$/i, "")
      .replace(/\s+\+?[\d,.]+\s+(?:XLM|USDC)\b(?:\s*->\s*[\d,.]+\s+(?:XLM|USDC)\b|\s*→\s*[\d,.]+\s+(?:XLM|USDC)\b)?/gi, "")
      .replace(/\s*\(Standard\)\s*$/i, "")
      .replace(/\s*→\s*Vault OS\s*$/i, "")
      .replace(/\s{2,}/g, " ")
      .trim() || (vi ? "Giao dịch" : "Transaction");
  }
  return t;
}

// A named contact wins, then the short form; never a raw 56-char address inside a row title.
function activityCounterpartyLabel(addr) {
  const a = String(addr || "").trim();
  if (!a) return "";
  if (!/^[GC][A-Z2-7]{55}$/.test(a)) return a.slice(0, 64);
  try {
    const label = resolveLabelForAddress(a);
    if (label) return label;
  } catch { /* address book not hydrated yet — fall back to the short form */ }
  return shortAddr(a);
}

// Contract-event topics that unambiguously move value in or out of the vault. A deposit into the
// user's own vault is "self" (net-worth neutral internal move), not income.
const ACTIVITY_VAULT_DIR = Object.freeze({
  sent: "out",
  received: "in",
  swapped: "out",
  pending_send: "out",
  subcard_paid: "out",
  yield_moved: "self",
  checked_in: "self",
  shield: "self",
  frozen: "self",
  duress: "self",
  exit_req: "out",
  exit_done: "out",
  rec_prop: "self",
  rec_exec: "self",
  deposit: "self",
  yield_deposit: "self",
  claim: "in",
  drip: "in",
  withdraw_drip: "in",
  send: "out",
  send_pq: "out",
  subcard_pay: "out",
  exit: "out",
  yield: "out",
});

function activityEventKind(type, direction, source) {
  const t = String(type || "").toLowerCase();
  if (t === "swapped" || t === "swap" || /path_payment/.test(t)) return "swap";
  if (t === "received") return "receive";
  if (t === "sent") return "send";
  if (t === "payment") return direction === "in" ? "receive" : "send";
  if (t === "change_trust") return "trustline";
  if (t === "create_account") return "create_account";
  if (t === "deposit" || t === "yield_deposit") return "deposit";
  if (Object.prototype.hasOwnProperty.call(ACTIVITY_VAULT_DIR, t)) return "vault_action";
  if (source === "vault") return "vault_call";
  return "other";
}

// Activity filter helpers imported from ./modules/activity-helpers.js (v4.7.0).

function normaliseActivityItem(it) {
  if (!it || typeof it !== "object") return null;
  const hash = String(it.hash || "").trim();
  if (!hash || hash.length < 16) return null; // a row without a tx hash cannot be linked or deduped
  const ts = Number(it.ts) || Date.parse(String(it.createdAt || "")) || 0;
  if (!ts) return null; // undated rows cannot be grouped by local day
  const source = it.source === "vault" ? "vault" : "standard";
  const type = String(it.type || "");
  const rawDir = String(it.direction || "");
  const amountText = activityAmountText(it.amount, it.asset);

  let direction = "self";
  if (rawDir === "in") direction = "in";
  else if (rawDir === "out" || rawDir === "swap") direction = "out";
  else if (source === "vault") direction = ACTIVITY_VAULT_DIR[type] || "vault";

  const kind = activityEventKind(type, direction, source);
  const rawTitle = String(it.title || "").trim()
    || (kind === "receive" ? "Receive" : kind === "send" ? "Send" : "Transaction");
  const title = activityCleanTitle(rawTitle, kind, direction, source, amountText);
  const swapFrom = String(it.swapFrom || "").trim();
  // A swap debits one asset and credits another; the right column shows the credited amount with "+"
  // while the subtitle shows the compact input leg ("10 XLM → USDC"), never duplicating the output amount.
  const signed = amountText
    ? `${kind === "swap" || direction === "in" ? "+" : direction === "out" ? "−" : ""}${amountText}`
    : "";

  return {
    id: `${hash}:${type || "op"}`,
    hash,
    ts,
    dayKey: activityDayKey(ts),
    source,
    direction,
    kind,
    type,
    asset: String(it.asset || ""),
    assetIssuer: String(it.assetIssuer || ""),
    amountText,
    swapFrom,
    signed,
    title,
    counterparty: activityCounterpartyLabel(it.counterparty),
    ok: it.ok !== false,
    session: false,
  };
}

// The local echo of a tx this popup just submitted (recordSessionTx) — shown until the chain feed
// catches up, then replaced by the richer on-chain row with the same hash.
function normaliseSessionTx(s) {
  const hash = String((s && s.hash) || "").trim();
  const ts = Number(s && s.ts) || 0;
  if (!hash || !ts) return null;
  const rawTitle = String(s.label || "").trim() || "Transaction";
  const isDeposit = /deposit/i.test(rawTitle);
  const isVault = isDeposit || /router|undo|delay|duress|legacy|heir|sub-card|subcard|passkey|shield|freeze|unfreeze|check-in|travel|vault|pq spend|0-gas|instant exit/i.test(rawTitle);
  // A deposit into the user's own vault is an internal move: "self", never "in" (income).
  const direction = isDeposit
    ? "self"
    : /send|sent|swap|transfer|pq spend|exit/i.test(rawTitle) ? "out" : "self";
  const kind = isDeposit ? "deposit" : /swap/i.test(rawTitle) ? "swap" : direction === "out" ? "send" : "other";
  // Recover amount/pair from session echo label without repeating the amount in the title.
  const swapMatch = rawTitle.match(/(\d[\d,]*(?:\.\d+)?)\s+([A-Z0-9]{2,12})\s*(?:->|→)\s*([A-Z0-9]{2,12})\b/i);
  const amt = swapMatch ? null : rawTitle.match(/(\d[\d,]*(?:\.\d+)?)\s+([A-Z0-9]{2,12})\b/i);
  const amountText = swapMatch
    ? activityAmountText(String(swapMatch[1]).replace(/,/g, ""), swapMatch[2].toUpperCase())
    : amt ? activityAmountText(String(amt[1]).replace(/,/g, ""), amt[2].toUpperCase()) : "";
  const swapFrom = swapMatch ? `${activityAmountText(String(swapMatch[1]).replace(/,/g, ""), swapMatch[2].toUpperCase())} → ${swapMatch[3].toUpperCase()}` : "";
  const title = activityCleanTitle(rawTitle, kind, direction, isVault ? "vault" : "standard", amountText);
  return {
    id: `${hash}:session`,
    hash,
    ts,
    dayKey: activityDayKey(ts),
    source: isVault ? "vault" : "standard",
    direction,
    kind,
    type: "session",
    asset: swapMatch ? swapMatch[3].toUpperCase() : amt ? amt[2].toUpperCase() : "",
    amountText: swapMatch ? "" : amountText,
    swapFrom,
    signed: !swapMatch && amountText
      ? `${direction === "in" ? "+" : direction === "out" ? "−" : ""}${amountText}`
      : "",
    title,
    counterparty: "",
    ok: true,
    session: true,
  };
}

// One tx hash can appear in Horizon ops, Soroban contract events AND the session echo. Keep the
// richest description, but never let the session echo win against on-chain truth.
function activityScore(ev) {
  let score = 0;
  if (ev.amountText) score += 8;
  if (ev.kind === "vault_call" || ev.kind === "other") score -= 3;
  if (ev.counterparty) score += 2;
  if (/quantum vault call/i.test(ev.title)) score -= 4;
  if (ev.session) score -= 5;
  return score;
}

function mergeActivityEvents(list) {
  const byHash = new Map();
  for (const ev of list) {
    if (!ev) continue;
    if (activityIsNoise(ev)) continue;
    const prev = byHash.get(ev.hash);
    if (!prev || activityScore(ev) > activityScore(prev)) byHash.set(ev.hash, ev);
  }
  return [...byHash.values()].sort((a, b) => (b.ts - a.ts) || (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0));
}

function groupActivityByDay(events) {
  const groups = new Map();
  for (const ev of events) {
    const key = ev.dayKey || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ev);
  }
  return [...groups.entries()]
    .sort((a, b) => (b[0] > a[0] ? 1 : b[0] < a[0] ? -1 : 0)) // ISO day keys sort chronologically
    .map(([dayKey, items]) => ({ dayKey, label: activityDayLabel(dayKey), items }));
}

function activityMatchesFilter(ev, filter) {
  const f = filter === "in" || filter === "out" || filter === "vault" ? filter : "all";
  if (f === "all") return true;
  if (f === "vault") return ev.source === "vault" || ev.direction === "vault";
  return ev.direction === f;
}

function activityRowIcon(ev) {
  if (!ev.ok) return ["M18 6L6 18", "M6 6l12 12"];
  if (ev.direction === "in") return ["M12 5v14", "M12 19l-6-6", "M12 19l6-6"];
  if (ev.direction === "out") return ["M12 19V5", "M12 5l-6 6", "M12 5l6 6"];
  return ["M12 3l7 4v5c0 5-3.5 8.5-7 9.5-3.5-1-7-4.5-7-9.5V7l7-4z"];
}

function tokenIconPath(asset, issuer = "", net = null) {
  const sym = String(asset || "").trim().toUpperCase();
  const iss = String(issuer || "").trim();
  if (sym === "XLM" && !iss) return "assets/tokens/xlm.svg";
  if (sym === "NATIVE" && !iss) return "assets/tokens/xlm.svg";
  if (sym === "USDC") {
    const resolvedNet = net || activeNet();
    if (!iss || iss === resolvedNet.usdcIssuer) return "assets/tokens/usdc.svg";
  }
  return "";
}

function buildActivityAvatar(ev) {
  const wrap = document.createElement("div");
  wrap.className = `act-avatar is-${ev.direction}${ev.kind === "swap" ? " is-swap" : ""}${ev.source === "vault" ? " is-vault" : ""}${ev.ok ? "" : " is-err"}`;

  const iconSrc = (ev.kind === "swap") ? "" : tokenIconPath(ev.asset, ev.assetIssuer || "");
  if (iconSrc) {
    const img = document.createElement("img");
    img.className = "act-tok-img";
    img.src = iconSrc;
    img.alt = String(ev.asset || "");
    wrap.appendChild(img);
  } else if (ev.kind === "swap") {
    wrap.appendChild(makeSvg(["M7 16V4", "M7 4L3.5 7.5", "M7 4l3.5 3.5", "M17 8v12", "M17 20l-3.5-3.5", "M17 20l3.5-3.5"], 17));
  } else if (ev.source === "vault") {
    wrap.appendChild(makeSvg(["M12 3l7 4v5c0 5-3.5 8.5-7 9.5-3.5-1-7-4.5-7-9.5V7l7-4z"], 16));
  } else {
    wrap.appendChild(makeSvg(activityRowIcon(ev), 16));
  }

  const statusDot = document.createElement("span");
  statusDot.className = `act-status ${ev.ok ? "ok" : "err"}`;
  statusDot.appendChild(makeSvg(ev.ok ? ["M5 12.5l4.5 4.5L19 7.5"] : ["M6 6l12 12", "M18 6L6 18"], 9));
  wrap.appendChild(statusDot);
  return wrap;
}

function activityRowNode(ev, net) {
  const li = document.createElement("li");
  li.className = `act-item is-${ev.direction}${ev.ok ? "" : " is-err"}`;
  li.dataset.hash = ev.hash;
  li.dataset.source = ev.source;
  li.dataset.kind = ev.kind;

  const left = document.createElement("div");
  left.className = "act-left";
  const badge = buildActivityAvatar(ev);

  const meta = document.createElement("div");
  meta.className = "act-meta";
  const title = document.createElement("strong");
  title.textContent = ev.title;
  const sub = document.createElement("small");
  sub.className = "act-sub-row";
  if (ev.swapFrom) {
    const pairSpan = document.createElement("span");
    pairSpan.className = "act-sub-pair";
    pairSpan.textContent = ev.swapFrom.includes("→")
      ? ev.swapFrom
      : (ev.asset ? `${ev.swapFrom} → ${ev.asset}` : ev.swapFrom);
    sub.appendChild(pairSpan);
  } else if (ev.counterparty) {
    const cpSpan = document.createElement("span");
    cpSpan.className = "act-sub-cp";
    const dirPrefix = ev.kind === "receive" ? (activityIsVi() ? "Từ " : "From ") : ev.kind === "send" ? (activityIsVi() ? "Đến " : "To ") : "";
    cpSpan.textContent = `${dirPrefix}${ev.counterparty}`;
    sub.appendChild(cpSpan);
  }
  const time = activityTimeLabel(ev.ts);
  if (time) {
    const tSpan = document.createElement("span");
    tSpan.className = "act-sub-time tabular";
    tSpan.textContent = time;
    sub.appendChild(tSpan);
  }
  if (!sub.childNodes.length) {
    const srcSpan = document.createElement("span");
    srcSpan.textContent = ev.source === "vault" ? "Quantum Vault" : "Standard";
    sub.appendChild(srcSpan);
  }
  // Quiet explorer arrow link keeps the subtitle crisp with zero middle-dot or hash clutter.
  const hashLink = document.createElement("a");
  hashLink.className = "act-hash-ext";
  hashLink.href = `${net.explorer}/tx/${encodeURIComponent(ev.hash)}`;
  hashLink.target = "_blank";
  hashLink.rel = "noreferrer noopener";
  hashLink.title = ev.hash;
  hashLink.setAttribute("aria-label", "View on Stellar Expert");
  hashLink.textContent = "↗";
  sub.appendChild(hashLink);
  meta.append(title, sub);

  left.append(badge, meta);

  const right = document.createElement("div");
  right.className = "act-right";
  const amt = document.createElement("span");
  amt.className = `act-amt tabular${ev.signed ? "" : " is-muted"}`;
  amt.textContent = ev.signed || "";
  right.appendChild(amt);
  if (ev.source === "vault") {
    const tag = document.createElement("span");
    tag.className = "act-src is-vault";
    tag.textContent = "VAULT";
    right.appendChild(tag);
  }

  li.append(left, right);
  return li;
}

function activityNoticeNode(text, withRetry) {
  const li = document.createElement("li");
  li.className = "act-item is-error";
  const left = document.createElement("div");
  left.className = "act-left";
  const badge = document.createElement("div");
  badge.className = "act-badge err";
  badge.appendChild(makeSvg(["M12 9v4", "M12 17h.01", "M10.3 3.9L2.5 18a1.7 1.7 0 001.5 2.5h16a1.7 1.7 0 001.5-2.5l-7.8-14a1.7 1.7 0 00-2.9 0z"], 14));
  const meta = document.createElement("div");
  meta.className = "act-meta";
  const strong = document.createElement("strong");
  strong.textContent = text;
  meta.appendChild(strong);
  if (withRetry) {
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "btn secondary pill-btn xs mt-xs";
    retry.textContent = activityIsVi() ? "Thử lại" : "Retry";
    retry.addEventListener("click", () => { refreshActivity(); });
    meta.appendChild(retry);
  }
  left.append(badge, meta);
  li.appendChild(left);
  return li;
}

function renderActivityFeed() {
  const ul = el("activity-list");
  if (!ul) return;
  const emptyEl = el("activity-empty");
  const events = Array.isArray(state.activityEvents) ? state.activityEvents : [];
  const visible = events.filter((ev) => activityMatchesScope(ev, state.activityScope) && activityMatchesFilter(ev, state.activityFilter));
  const groups = groupActivityByDay(visible);
  const isError = state.activityState === "error";
  // A filter that matches nothing is NOT "no on-chain activity" — the two states get different copy.
  const noMatch = !visible.length && (events.length > 0 || state.activityFilter !== "all" || state.activityScope !== "all");

  ul.replaceChildren();
  if (emptyEl) emptyEl.classList.toggle("hidden", Boolean(visible.length) || isError || noMatch);

  if (isError) {
    ul.appendChild(activityNoticeNode(
      activityIsVi() ? "Không tải được lịch sử - thử lại" : "Activity unavailable - retry",
      true,
    ));
    if (!visible.length) return;
  }
  if (!visible.length) {
    if (!emptyEl || noMatch) {
      const li = document.createElement("li");
      li.className = "empty-state";
      const sp = document.createElement("span");
      sp.className = "muted";
      sp.textContent = noMatch
        ? (activityIsVi() ? "Không có giao dịch nào khớp bộ lọc này." : "No transactions match this filter.")
        : te("act_empty");
      li.appendChild(sp);
      ul.appendChild(li);
    }
    return;
  }

  const net = activeNet();
  for (const group of groups) {
    const head = document.createElement("li");
    head.className = "act-day";
    const label = document.createElement("span");
    label.textContent = group.label || (activityIsVi() ? "Không rõ ngày" : "Undated");
    const count = document.createElement("span");
    count.className = "act-day-count";
    count.textContent = String(group.items.length);
    head.append(label, count);
    ul.appendChild(head);
    for (const ev of group.items) ul.appendChild(activityRowNode(ev, net));
  }
}

async function activitySourcesUnreachable(net) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  try {
    // Only a thrown/5xx probe counts as "unavailable": a 4xx still proves the path works.
    const r = await fetch(`${net.horizon}/`, { signal: AbortSignal.timeout(4000) });
    return r.status >= 500;
  } catch {
    return true;
  }
}

async function refreshActivity() {
  const ul = el("activity-list");
  if (!ul) return;
  if (state.decoyMode) {
    state.activityEvents = [];
    state.activityState = "empty";
    el("activity-scope")?.classList.add("hidden");
    renderActivityFeed();
    return;
  }
  state.activityState = "loading";
  ul.replaceChildren();
  for (let i = 0; i < 2; i += 1) {
    const sk = document.createElement("li");
    sk.className = "skel skel-row";
    ul.appendChild(sk);
  }

  const net = activeNet();
  if (el("act-sub")) el("act-sub").textContent = `Stellar ${net.label}`;

  const events = [];
  for (const s of state.sessionTxs) {
    if (s.network && s.network !== net.id) continue;
    const ev = normaliseSessionTx(s);
    if (ev) events.push(ev);
  }

  let unavailable = false;
  if (state.ownerPub) {
    try {
      const direct = await getDirectActivity(state.ownerPub, net.supportsQuantumVault ? state.walletId : "", net, 25);
      for (const it of Array.isArray(direct) ? direct : []) {
        const ev = normaliseActivityItem(it);
        if (ev) events.push(ev);
      }
    } catch {
      unavailable = true;
    }
    if (!events.some((ev) => !ev.session)) unavailable = await activitySourcesUnreachable(net);
  }

  state.activityEvents = mergeActivityEvents(events).slice(0, ACTIVITY_LIMIT);
  state.activityState = unavailable
    ? "error"
    : state.activityEvents.length ? "ok" : "empty";
  syncActivityFilterChips();
  renderActivityFeed();
}

function syncActivityFilterChips() {
  // A wallet scope with a single possible value ("Standard" only) is noise: show the scope chips
  // only once a Quantum Vault actually exists on this network.
  const scopeRow = el("activity-scope");
  const hasVault = Boolean(activeNet().supportsQuantumVault && state.walletId && state.status);
  if (scopeRow) scopeRow.classList.toggle("hidden", !hasVault);
  if (!hasVault && state.activityScope !== "all") {
    state.activityScope = "all";
    try { chrome.storage.local.set({ bellActivityScope: "all" }).catch(() => {}); } catch { /* storage unavailable */ }
  }

  document.querySelectorAll("#activity-filter [data-filter]").forEach((b) => {
    const on = (b.dataset.filter || "all") === state.activityFilter;
    b.classList.toggle("is-active", on);
    b.classList.toggle("active", on); // both spellings so either CSS convention works
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
  document.querySelectorAll("#activity-scope [data-scope]").forEach((b) => {
    const on = (b.dataset.scope || "all") === state.activityScope;
    b.classList.toggle("is-active", on);
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function applyActivityFilter(filter) {
  state.activityFilter = ["all", "in", "out", "vault"].includes(filter) ? filter : "all";
  try { chrome.storage.local.set({ bellActivityFilter: state.activityFilter }).catch(() => {}); } catch { /* storage unavailable */ }
  syncActivityFilterChips();
  renderActivityFeed();
}

function applyActivityScope(scope) {
  state.activityScope = ["all", "standard", "vault"].includes(scope) ? scope : "all";
  try { chrome.storage.local.set({ bellActivityScope: state.activityScope }).catch(() => {}); } catch { /* storage unavailable */ }
  syncActivityFilterChips();
  renderActivityFeed();
}

const SWAP_VAULT_ID = "Quantum Vault";
const SWAP_STANDARD_ID = "Standard";
const SWAP_VAULT_USABLE = true;

function swapCopy(en, vi) {
  return activityIsVi() ? vi : en;
}

function swapSourceLabel(kind = state.swapFrom) {
  return kind === "vault" ? SWAP_VAULT_ID : SWAP_STANDARD_ID;
}

function swapSourceAddress(kind = state.swapFrom) {
  return kind === "vault" ? (state.walletId || "") : (state.ownerPub || "");
}

function swapVaultState() {
  const net = activeNet();
  if (!net.supportsQuantumVault) {
    return {
      usable: false,
      kind: "unavailable",
      reason: swapCopy(
        `Quantum Vault is Testnet-only — on ${net.label} swaps run from Standard.`,
        `Quantum Vault chỉ có trên Testnet — trên ${net.label} swap chạy từ Standard.`,
      ),
    };
  }
  if (!state.walletId) {
    return {
      usable: false,
      kind: "no-vault",
      reason: swapCopy(
        "No Quantum Vault in this wallet yet — activate one on Home first. Swaps run from Standard.",
        "Ví chưa có Quantum Vault — hãy kích hoạt ở Home trước. Swap chạy từ Standard.",
      ),
    };
  }
  if (!state.status) {
    return {
      usable: false,
      kind: "unavailable",
      reason: swapCopy(
        "Vault status unavailable right now — refresh and retry. Swaps run from Standard.",
        "Không đọc được trạng thái Vault — hãy làm mới. Swap chạy từ Standard.",
      ),
    };
  }
  if (state.status.frozen) {
    return {
      usable: false,
      routerSet: false,
      kind: "frozen",
      reason: swapCopy(
        "Vault is frozen (panic freeze) — unfreeze in Settings → Quantum Shield. Swaps run from Standard.",
        "Vault đang bị đóng băng (panic freeze) — mở khoá ở Settings → Quantum Shield. Swap chạy từ Standard.",
      ),
    };
  }
  if (Number(state.status.phase || 0) !== 0) {
    return {
      usable: false,
      routerSet: false,
      kind: "unavailable",
      reason: swapCopy(
        "Vault is not in Active phase — swaps are paused during inheritance phases.",
        "Vault không ở trạng thái Active — tạm ngưng swap trong tiến trình kế thừa.",
      ),
    };
  }
  if (!SWAP_VAULT_USABLE) {
    return { usable: false, routerSet: false, kind: "unavailable", reason: te("swap_vault_off_p") };
  }
  if (!isV45VaultStatus(state.status)) {
    return {
      usable: false,
      routerSet: false,
      legacyVault: true,
      kind: "legacy-vault",
      reason: te("swap_vault_legacy_p"),
    };
  }
  const routerSet = Boolean(state.status.swap_router_set);
  return {
    usable: true,
    routerSet,
    kind: routerSet ? "ready" : "no-router",
    reason: routerSet ? te("swap_vault_ready") : te("swap_vault_no_router"),
  };
}

// ext-shell owns #swap-account-seg / #swap-acct-standard / #swap-acct-vault; the note line is
// created here only when it is absent, so the wiring also works against today's HTML.
function ensureSwapSourceNote() {
  let note = el("swap-account-note");
  if (note) return note;
  const seg = el("swap-account-seg");
  if (!seg || !seg.parentElement) return null;
  note = document.createElement("p");
  note.id = "swap-account-note";
  note.className = "muted swap-src-note";
  note.style.marginTop = "6px";
  if (seg.nextSibling) seg.parentElement.insertBefore(note, seg.nextSibling);
  else seg.parentElement.appendChild(note);
  return note;
}

function renderSwapSourceUi() {
  const vault = swapVaultState();
  const seg = el("swap-account-seg");
  if (seg) {
    seg.dataset.source = state.swapFrom;
    seg.querySelectorAll("[data-acct]").forEach((btn) => {
      const kind = btn.dataset.acct === "vault" ? "vault" : "standard";
      const on = state.swapFrom === kind;
      const blocked = kind === "vault" && !vault.usable;
      btn.classList.toggle("is-active", on);
      btn.classList.toggle("active", on); // both spellings so either CSS convention works
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.disabled = blocked;
      btn.setAttribute("aria-disabled", blocked ? "true" : "false");
      if (blocked) btn.title = vault.reason;
      else btn.removeAttribute("title");
    });
  }

  // ext-shell's #swap-account-note holds one [data-swap-note] paragraph per case
  // (unavailable | no-vault | frozen) with translated copy; reveal exactly one of them.
  const note = ensureSwapSourceNote();
  if (note) {
    note.classList.toggle("hidden", vault.usable || Boolean(vault.legacyVault));
    const panels = note.querySelectorAll("[data-swap-note]");
    if (panels.length) {
      const head = note.querySelector(".swap-note-h");
      if (head) head.classList.toggle("hidden", (vault.kind || "unavailable") !== "unavailable");
      panels.forEach((p) => {
        p.classList.toggle("hidden", vault.usable || Boolean(vault.legacyVault) || (p.dataset.swapNote || "") !== (vault.kind || "unavailable"));
      });
    } else {
      note.textContent = vault.usable || vault.legacyVault ? "" : vault.reason;
    }
  }

  const routerBox = el("swap-router-setup");
  const showRouterSetup = Boolean(
    vault.legacyVault
    || (state.swapFrom === "vault" && vault.usable && !vault.routerSet)
  );
  if (routerBox) routerBox.classList.toggle("hidden", !showRouterSetup);
  const routerCopy = el("swap-router-setup-p");
  if (routerCopy) {
    routerCopy.textContent = vault.legacyVault ? te("swap_vault_legacy_p") : te("swap_vault_no_router");
  }
  const routerBtn = el("btn-swap-connect-router");
  if (routerBtn) {
    routerBtn.textContent = vault.legacyVault ? te("btn_upgrade_v45_vault") : te("btn_swap_connect_router");
  }
  const twoFaHint = el("swap-vault-2fa-hint");
  if (twoFaHint) {
    const need2fa = Boolean(state.swapFrom === "vault" && vault.usable && state.status?.passkey_enabled && Number(state.status?.passkey_policy || 0) === PASSKEY_POLICY_REQUIRED_2FA);
    twoFaHint.classList.toggle("hidden", !need2fa);
  }
  const exec = el("btn-swap-exec");
  if (exec) {
    const poolOk = !state.lastQuote || Boolean(state.lastQuote.poolAvailable);
    const sourceOk = state.swapFrom !== "vault" || (vault.usable && vault.routerSet);
    exec.disabled = !state.ownerPub || !poolOk || !sourceOk;
    if (sourceOk) exec.removeAttribute("title");
    else exec.title = vault.reason;
  }
}

function setSwapSource(kind) {
  const next = kind === "vault" ? "vault" : "standard";
  if (next === "vault") {
    const vault = swapVaultState();
    if (!vault.usable) {
      // Explicit refusal: explain, keep the actual source unchanged (no silent fallback).
      const headline = te("swap_vault_off_h");
      toast(headline && headline !== "swap_vault_off_h" ? headline : vault.reason);
      renderSwapSourceUi();
      return false;
    }
  }
  state.swapFrom = next;
  try {
    chrome.storage.local.set({ bellSwapFrom: state.swapFrom }).catch(() => {});
  } catch { /* storage unavailable — the choice stays in memory for this session */ }
  renderSwapSourceUi();
  refreshSwapQuote();
  return true;
}

// ---------- Fast 1-TX Direct Horizon DEX Swap (XLM <-> USDC ONLY) ----------

function syncSwapMetaUi() {
  const from = el("swap-from")?.value || "XLM";
  const to = el("swap-to")?.value || "USDC";
  if (el("swap-from-dot")) {
    el("swap-from-dot").className = `swap-tok-dot ${from.toLowerCase()}`;
    if (el("swap-from-dot").tagName === "IMG") {
      el("swap-from-dot").src = tokenIconPath(from) || "assets/tokens/xlm.svg";
      el("swap-from-dot").alt = from;
    }
  }
  if (el("swap-to-dot")) {
    el("swap-to-dot").className = `swap-tok-dot ${to.toLowerCase()}`;
    if (el("swap-to-dot").tagName === "IMG") {
      el("swap-to-dot").src = tokenIconPath(to) || "assets/tokens/usdc.svg";
      el("swap-to-dot").alt = to;
    }
  }

  const chkBal = from === "USDC" ? Number(state.checking.usdc || 0) : Number(state.checking.xlm || 0);
  const vltBal = activeNet().supportsQuantumVault && state.status
    ? (from === "USDC" ? Number(state.status.balance_primary ?? 0) / 1e7 : Number(state.status.balance_xlm ?? 0) / 1e7)
    : 0;

  // The balance line names the source that will actually be debited.
  if (el("swap-from-bal")) {
    const src = state.swapFrom === "vault" ? SWAP_VAULT_ID : SWAP_STANDARD_ID;
    el("swap-from-bal").textContent = `${src}: ${(state.swapFrom === "vault" ? vltBal : chkBal).toFixed(2)} ${from}`;
  }
  const amt = Number(el("swap-amt")?.value || 0);
  const px = from === "USDC" ? state.usdcUsd : state.xlmUsd;
  if (el("swap-pay-usd")) el("swap-pay-usd").textContent = `≈ $${(amt * px).toFixed(2)}`;

  // Show the (honest) Standard-side hint only while swapping from Standard: it opens Send
  // prefilled to move funds out of the Vault — it does not withdraw anything by itself.
  const banner = el("swap-vault-banner");
  if (banner) {
    const needVaultWithdraw = state.swapFrom !== "vault"
      && activeNet().supportsQuantumVault
      && vltBal > 0.1
      && (chkBal < amt || chkBal < 0.1);
    banner.classList.toggle("hidden", !needVaultWithdraw);
    if (needVaultWithdraw) {
      const note = el("swap-vault-note-p");
      if (note) {
        note.textContent = swapCopy(
          `${SWAP_STANDARD_ID} has ${chkBal.toFixed(2)} ${from}, while Quantum Vault holds ${vltBal.toFixed(2)} ${from}. The button below opens Send, prefilled to move ${from} from the Vault to ${SWAP_STANDARD_ID} — then swap in 1 TX.`,
          `${SWAP_STANDARD_ID} có ${chkBal.toFixed(2)} ${from}, trong khi Quantum Vault giữ ${vltBal.toFixed(2)} ${from}. Nút bên dưới mở Send, điền sẵn để chuyển ${from} từ Vault về ${SWAP_STANDARD_ID} — rồi swap trong 1 TX.`,
        );
      }
    }
  }
}

async function refreshSwapQuote() {
  renderSwapSourceUi();
  syncSwapMetaUi();
  const from = el("swap-from")?.value || "XLM";
  const to = el("swap-to")?.value || "USDC";
  if (from === to) return;

  const vault = swapVaultState();
  if (state.swapFrom === "vault" && !vault.usable) {
    // No vault-side quote exists (no contract swap entry point): say so instead of displaying a
    // Standard Horizon quote as if it were a Vault quote.
    state.lastQuote = null;
    if (el("swap-out-num")) el("swap-out-num").textContent = "—";
    if (el("swap-recv-usd")) el("swap-recv-usd").textContent = "—";
    if (el("swap-min-out")) el("swap-min-out").textContent = swapCopy("Vault swap unavailable", "Vault chưa swap được");
    if (el("swap-quote-title")) el("swap-quote-title").textContent = swapCopy("Vault swap unavailable", "Vault chưa swap được");
    const det = el("swap-quote-detail");
    if (det) {
      det.textContent = vault.reason;
      det.className = "is-warn";
    }
    if (el("swap-dex-pill")) {
      el("swap-dex-pill").textContent = swapCopy("Vault — no swap route", "Vault — chưa có route swap");
      el("swap-dex-pill").className = "dex-pill is-warn";
    }
    if (el("swap-route-tag")) el("swap-route-tag").textContent = swapCopy("Standard only", "Chỉ Standard");
    updateButtons();
    return;
  }

  const amt = Math.max(0.1, Number(el("swap-amt")?.value || 10));
  const net = activeNet();
  if (state.swapFrom === "vault" && vault.usable) {
    if (!vault.routerSet) {
      state.lastQuote = null;
      if (el("swap-out-num")) el("swap-out-num").textContent = "—";
      if (el("swap-recv-usd")) el("swap-recv-usd").textContent = "—";
      if (el("swap-min-out")) el("swap-min-out").textContent = te("swap_vault_no_router");
      if (el("swap-quote-title")) el("swap-quote-title").textContent = te("btn_swap_connect_router");
      if (el("swap-quote-detail")) {
        el("swap-quote-detail").textContent = te("swap_vault_no_router");
        el("swap-quote-detail").className = "is-warn";
      }
      if (el("swap-dex-pill")) {
        el("swap-dex-pill").textContent = "Vault · Connect Router";
        el("swap-dex-pill").className = "dex-pill is-warn";
      }
      if (el("swap-route-tag")) el("swap-route-tag").textContent = "BellSwapRouter";
      updateButtons();
      return;
    }
    try {
      const S = sdk();
      const routerId = String(WALLET_CONFIG.swapRouterId || "").trim()
        || await simRead(S, state.walletId, "get_swap_router", [], net);
      const tokenIn = from === "USDC" ? net.usdcSac : net.nativeSac;
      const tokenOut = to === "USDC" ? net.usdcSac : net.nativeSac;
      const amtStroops = BigInt(Math.round(amt * 1e7));
      const q = await getVaultSwapQuote(S, routerId, tokenIn, tokenOut, amtStroops, net);
      if (q.ok && q.estimatedOut > 0n) {
        const estOut = Number(q.estimatedOut) / 1e7;
        const minOutStroops = q.estimatedOut > 1n
          ? (q.estimatedOut * BigInt(10_000 - state.swapSlippageBps)) / 10_000n
          : 1n;
        const safeMinStroops = minOutStroops > 0n ? minOutStroops : 1n;
        const minOut = Number(safeMinStroops) / 1e7;
        state.lastQuote = {
          ok: true,
          isVault: true,
          routerId,
          assetIn: from === "USDC" ? ASSET_PRIMARY : ASSET_XLM,
          assetOut: to === "USDC" ? ASSET_PRIMARY : ASSET_XLM,
          amountInStroops: amtStroops,
          estimatedOutStroops: q.estimatedOut,
          minOutStroops: safeMinStroops,
          estimatedOut: estOut,
          minOut,
          rate: estOut / amt,
          poolAvailable: true,
          from,
          to,
        };
        el("swap-out-num").textContent = estOut.toFixed(4);
        const toPx = to === "USDC" ? state.usdcUsd : state.xlmUsd;
        el("swap-recv-usd").textContent = `≈ $${(estOut * toPx).toFixed(2)}`;
        el("swap-min-out").textContent = `Min: ${minOut.toFixed(4)} ${to}`;
        el("swap-quote-title").textContent = `1 ${from} ≈ ${(estOut / amt).toFixed(4)} ${to}`;
        el("swap-quote-detail").textContent = "Vault Atomic Swap · 0-Allowance";
        el("swap-quote-detail").className = "is-ok";
        el("swap-dex-pill").textContent = "Vault AMM · 0-Allow";
        el("swap-dex-pill").className = "dex-pill";
        el("swap-route-tag").textContent = "BellSwapRouter";
      } else {
        state.lastQuote = { ok: false, isVault: true, poolAvailable: false, from, to };
        el("swap-out-num").textContent = "—";
        el("swap-recv-usd").textContent = "—";
        el("swap-min-out").textContent = q.error || "No router liquidity";
        el("swap-quote-title").textContent = "Vault quote unavailable";
        el("swap-quote-detail").textContent = q.error || "No pool reserves";
        el("swap-quote-detail").className = "is-warn";
      }
      updateButtons();
    } catch {}
    return;
  }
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
        ? `1-TX Direct · Standard (G…) · Fee ${q.networkFeeXlm} XLM`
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
  if (state.decoyMode) {
    const li = document.createElement("li");
    const sp = document.createElement("span");
    sp.className = "muted";
    sp.textContent = "No named contacts saved yet.";
    li.appendChild(sp);
    ul.appendChild(li);
    return;
  }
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
            ["On-Chain Call", "admin_exec(ACT_SET_TRUSTED, false)"],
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
        const waVal = await requestAdminPasskeyProof(S, curSt, ACT_SET_TRUSTED, payload, `Untrust ${c.label}`);
        const { hash } = await submitSorobanTx(
          S,
          kp,
          [buildAdminExecCall(S, state.walletId, ACT_SET_TRUSTED, payload, scBytes(sig), waVal)],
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
    selfBtn.textContent = "My Standard (G…)";
    selfBtn.addEventListener("click", () => { clearSendMemoUi(); el("send-to").value = state.ownerPub; updatePreflight(); });
    host.appendChild(selfBtn);
  } else if (state.sendFrom === "checking" && state.walletId && activeNet().supportsQuantumVault) {
    const vltBtn = document.createElement("button");
    vltBtn.type = "button";
    vltBtn.className = "btn ghost xs";
    vltBtn.textContent = "My Quantum Vault (C…)";
    vltBtn.addEventListener("click", () => { clearSendMemoUi(); el("send-to").value = state.walletId; updatePreflight(); });
    host.appendChild(vltBtn);
  }
  for (const c of loadAddressBook().slice(0, 4)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn ghost xs";
    b.textContent = c.label;
    b.addEventListener("click", () => { clearSendMemoUi(); el("send-to").value = c.address; updatePreflight(); });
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
    sm.textContent = acc.walletId ? `${shortAddr(acc.ownerPub)} · ${shortAddr(acc.walletId)}` : `${shortAddr(acc.ownerPub)} · Standard`;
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
      const onChainOwner = String(state.status.owner || "");
      const onChainHash = statusBytesToHex(state.status.mldsa_pk_hash);
      const ownerMatch = !onChainOwner || onChainOwner === derivedG;
      const pqShieldOn = Number(state.status.mode || 0) === 1;
      const localPqPkHex = String(state.pqPkHex || account?.pqPkHex || "");
      const localPqHash = localPqPkHex ? toHex(await sha256(fromHex(localPqPkHex))).toLowerCase() : "";
      const pqMatch = !pqShieldOn || !onChainHash || /^0+$/.test(onChainHash) || (localPqHash && localPqHash === onChainHash);

      if (!ownerMatch) {
        banner.className = "rec-warn is-danger-box mb-sm";
        bTitle.textContent = "WARNING · Owner Rotated / Guardian-Managed";
        bDesc.textContent = "On-chain Vault owner differs from this 12-word phrase (likely rotated via Guardians). Export an encrypted .bellkey.json backup!";
      } else if (!pqMatch) {
        banner.className = "rec-warn is-danger-box mb-sm";
        bTitle.textContent = "Independent / Rotated ML-DSA-44 Key";
        bDesc.textContent = "This 12-word phrase recovers Standard (G…) only. Your Vault's ML-DSA-44 key is separate — import/back up .bellkey.json!";
      } else {
        banner.className = "rec-warn is-ok-box mb-sm";
        bTitle.textContent = "Verified · Owner & Local ML-DSA-44 Key Match";
        bDesc.textContent = "12-word phrase recovers Standard (G…). Back up .bellkey.json separately to preserve your independent ML-DSA-44 key.";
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
  toast("Copied Standard (G…)");
});
el("btn-qr-quick").addEventListener("click", () => { if (state.ownerPub) showView("recv"); });

// Mainnet / Testnet Pill Toggle
el("btn-net-toggle").addEventListener("click", () => guard(async () => {
  const next = state.networkId === "testnet" ? "mainnet" : "testnet";
  state.networkId = next;
  state.sendAsset = "XLM";
  state.sendAssetIssuer = "";
  state.selectedToken = null;
  clearSendMemoUi();
  await chrome.runtime.sendMessage({ type: "EXT_SET_NETWORK", network: next });
  renderNetworkPill();
  if (el("v-token")?.classList.contains("active") || el("v-add-token")?.classList.contains("active")) {
    showView("home");
  }
  toast(`Switched to Stellar ${activeNet().label}`);
  await refreshAll();
  syncSendSelectorsUi();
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
el("qa-send").addEventListener("click", () => {
  state.sendFrom = (state.walletView === "vault" && state.walletId && state.status) ? "vault" : "checking";
  syncSendSelectorsUi();
  showView("send");
});
el("qa-recv").addEventListener("click", () => showView("recv"));
el("qa-swap").addEventListener("click", () => {
  state.swapFrom = state.walletView === "vault" ? "vault" : "standard";
  renderSwapSourceUi();
  showView("swap");
});
el("qa-vault").addEventListener("click", () => showView("set-shield"));

// v4.4.0: Standard ↔ Quantum Vault wallet switch (home hero).
document.querySelectorAll("#wallet-view-seg [data-wv]").forEach((b) => b.addEventListener("click", () => {
  const wv = b.dataset.wv === "vault" ? "vault" : "standard";
  if (wv === "vault" && !(activeNet().supportsQuantumVault && state.walletId && state.status)) {
    toast("Activate a Quantum Vault first (Settings → Quantum Shield)");
    return;
  }
  state.walletView = wv;
  state.sendFrom = wv === "vault" ? "vault" : "checking";
  state.swapFrom = wv === "vault" ? "vault" : "standard";
  chrome.storage.local.set({ bellWalletView: wv }).catch(() => {});
  renderHomeBuckets();
  renderSwapSourceUi();
}));

el("btn-testnet-faucet").addEventListener("click", () => guard(async () => {
  const btn = el("btn-testnet-faucet");
  btn.disabled = true;
  toast("Requesting 10,000 Testnet XLM via Friendbot…");
  try {
    await fundTestnetAccount(state.ownerPub, NETWORKS.testnet);
    toast("✓ Funded Testnet Standard (+10,000 XLM)!");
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
el("btn-settings-close")?.addEventListener("click", () => showView("home"));
el("btn-settings-lock")?.addEventListener("click", lockWallet);
el("home-net-banner")?.addEventListener("click", () => el("btn-net-toggle")?.click());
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
    state.sendAssetIssuer = String(b.dataset.sendIssuer || "");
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
el("send-to").addEventListener("input", () => {
  const cur = el("send-to").value.trim();
  if (state.federationMemo && cur !== state.federationMemo.query) {
    if (el("send-memo") && el("send-memo").value.trim() === state.federationMemo.value) {
      el("send-memo").value = "";
      if (el("send-memo-type")) el("send-memo-type").value = "text";
    }
    state.federationMemo = null;
  }
  updatePreflight();
});
el("send-to").addEventListener("change", () => {
  const raw = el("send-to").value.trim();
  if (!raw.includes("*")) return;
  resolveRecipientInput(raw).then((res) => {
    if (el("send-to")?.value.trim() !== raw) return;
    if (res.memo) {
      const curMemo = (el("send-memo")?.value || "").trim();
      if (!curMemo || (state.federationMemo && curMemo === state.federationMemo.value)) {
        if (el("send-memo-type")) el("send-memo-type").value = res.memo.type;
        if (el("send-memo")) el("send-memo").value = res.memo.value;
        state.federationMemo = { query: raw, address: res.address, type: res.memo.type, value: res.memo.value };
      }
    }
    updatePreflight();
  }).catch(() => {});
});
el("send-amt").addEventListener("input", updatePreflight);
el("send-memo")?.addEventListener("input", updatePreflight);
el("send-memo-type")?.addEventListener("change", updatePreflight);

el("btn-send-smart").addEventListener("click", () => guard(async () => {
  const S = sdk();
  const net = activeNet();
  const resolved = await resolveRecipientInput(el("send-to").value);
  const to = resolved.address;
  if (to.startsWith("G") && S?.StrKey?.isValidEd25519PublicKey && !S.StrKey.isValidEd25519PublicKey(to)) {
    throw new Error("Invalid recipient Stellar G… address checksum.");
  }
  if (to.startsWith("C") && S?.StrKey?.isValidContract && !S.StrKey.isValidContract(to)) {
    throw new Error("Invalid recipient Soroban C… contract ID checksum.");
  }

  const amtStroops = parseDecimalToStroops(el("send-amt").value, { label: "Amount" });
  const amtNum = Number(formatStroopsToDecimal(amtStroops));
  const amtDisplay = formatStroopsToDecimal(amtStroops, { minDecimals: 2 });
  const amtHorizon = formatStroopsToDecimal(amtStroops, { minDecimals: 7 });

  const uiMemo = readSendUiMemo();
  let effectiveMemo = uiMemo;
  if (resolved.memo) {
    if (!uiMemo) {
      effectiveMemo = resolved.memo;
      if (el("send-memo-type")) el("send-memo-type").value = resolved.memo.type;
      if (el("send-memo")) el("send-memo").value = resolved.memo.value;
      state.federationMemo = { query: el("send-to").value.trim(), address: to, type: resolved.memo.type, value: resolved.memo.value };
      syncSendMemoCounter();
    } else if (uiMemo.value !== resolved.memo.value || uiMemo.type !== resolved.memo.type) {
      throw new Error(
        `Federation recipient requires Memo (${resolved.memo.type.toUpperCase()}: ${resolved.memo.value}), which conflicts with your entered Memo. Clear the Memo field to apply the federation memo.`,
      );
    } else {
      effectiveMemo = resolved.memo;
    }
  }

  const asset = state.sendAsset;
  const assetId = asset === "USDC" ? ASSET_PRIMARY : ASSET_XLM;
  const label = resolveLabelForAddress(to) || (resolved.federated ? resolved.federationName : "");
  // MED-04: Recompute sendRoute after federation resolution so user*domain.com -> C.../G... uses the exact right flow & cap check.
  updatePreflight();
  let kind = state.sendRoute.kind;
  if (state.sendFrom === "checking") {
    if (to.startsWith("C") && to === state.walletId && net.supportsQuantumVault) {
      kind = "checking_deposit_vault";
    } else if (to.startsWith("C")) {
      kind = "checking_sac";
    } else {
      kind = "checking";
    }
  } else if (resolved.federated && state.status && !state.status.frozen) {
    const st = state.status;
    const shield = Number(st.mode) === 1;
    const pkEnabled = Boolean(st.passkey_enabled);
    const pkPolicyRequired = Boolean(pkEnabled && Number(st.passkey_policy || 0) === PASSKEY_POLICY_REQUIRED_2FA);
    if (!shield) {
      kind = pkPolicyRequired ? "vault_2fa" : (pkEnabled ? "vault_passkey" : "vault_owner");
    } else {
      const capInfo = state.assetLimits[assetId] || { daily: 0, untrusted: 0, spent: 0 };
      const rem = Math.max(0, capInfo.daily - capInfo.spent);
      const trusted = state.trustedCache.has(to) || to === state.ownerPub;
      const overDaily = capInfo.daily <= 0 || amtNum > rem + 1e-7;
      const overUntrusted = !trusted && (capInfo.untrusted > 0 ? amtNum > capInfo.untrusted + 1e-7 : capInfo.daily <= 0);
      if (overDaily || overUntrusted) {
        if (state.coldPqMode) throw new Error("Blocked by Cold-PQ daily/unknown recipient spending cap.");
        kind = "vault_pq";
      } else {
        kind = pkPolicyRequired ? "vault_2fa" : (pkEnabled ? "vault_passkey" : "vault_owner");
      }
    }
  }

  let destBal = null;
  if (to.startsWith("G")) {
    destBal = await getHorizonBalances(to, net);
    if (destBal.memoRequired) {
      if (kind !== "checking") {
        throw new Error(
          "Destination requires a Memo (SEP-0029 exchange/anchor account). Switch 'From Account' to Standard (G…) and enter a Memo — Quantum Vault and Soroban SAC transfers lack classic Horizon Memos.",
        );
      }
      if (!effectiveMemo) {
        throw new Error("Destination requires a Memo (SEP-0029). Enter the required deposit Memo before sending.");
      }
    }
  }
  if (effectiveMemo && kind !== "checking") {
    throw new Error(
      "Quantum Vault and Soroban contract transfers do not support classic Horizon Memos. Switch 'From Account' to Standard (G…) to send with a Memo, or clear the Memo field.",
    );
  }

  const activeIssuer = asset === "XLM" ? "" : (state.sendAssetIssuer || (asset === "USDC" ? net.usdcIssuer : ""));
  const issuerLabel = asset !== "XLM"
    ? `${shortAddr(activeIssuer)}${isVerifiedToken(asset, activeIssuer, net) ? "" : " [Unverified]"}`
    : "";

  if (kind === "checking") {
    if (asset !== "XLM" && !/^G[A-Z2-7]{55}$/.test(activeIssuer)) {
      throw new Error(`Missing issuer address for ${asset}.`);
    }
    const checkedDestBal = destBal || await getHorizonBalances(to, net);
    if (!checkedDestBal.exists) {
      if (asset !== "XLM") {
        throw new Error("Recipient G… account is unfunded on Stellar and must be activated with at least 1.00 XLM first.");
      }
      if (amtStroops < 10_000_000n) {
        throw new Error("New unfunded Stellar G… accounts require at least 1.00 XLM.");
      }
    }
    const memoDisplay = effectiveMemo
      ? (effectiveMemo.type === "text" ? effectiveMemo.value : `${effectiveMemo.type.toUpperCase()}: ${effectiveMemo.value}`)
      : "";
    await authorizeTx({
      badge: "STANDARD DIRECT",
      title: `Send ${amtDisplay} ${asset}`,
      rows: [
        ["From", `Standard (${shortAddr(state.ownerPub)})`],
        ["Recipient", label ? `${label} (${shortAddr(to)})` : shortAddr(to)],
        ["Amount", `${amtDisplay} ${asset}`],
        ...(issuerLabel ? [["Issuer", issuerLabel]] : []),
        ...(memoDisplay ? [["Memo", memoDisplay]] : []),
        ["Network Fee", "~0.00001 XLM"],
      ],
      requirePasscode: false,
      okLabel: `Send ${amtDisplay} ${asset}`,
    });
    const destAsset = asset === "XLM" ? S.Asset.native() : new S.Asset(asset, activeIssuer);
    const ops = [];
    if (!checkedDestBal.exists && asset === "XLM") {
      ops.push(S.Operation.createAccount({ destination: to, startingBalance: amtHorizon }));
    } else {
      ops.push(S.Operation.payment({ destination: to, asset: destAsset, amount: amtHorizon }));
    }
    const kp = await ownerKeypair();
    const { hash } = await submitClassicHorizonTx(
      S,
      kp,
      ops,
      `Send ${amtDisplay} ${asset}`,
      net,
      effectiveMemo ? { memo: effectiveMemo } : {},
    );
    recordSessionTx(`Send ${amtDisplay} ${asset} (Standard)`, hash);
    toast(`✓ Sent ${amtDisplay} ${asset}!`);
  } else if (kind === "checking_deposit_vault") {
    const verifiedVaultSt = await verifyOwnedVaultStatus(S, state.walletId, state.ownerPub, net);
    state.status = verifiedVaultSt;
    await hydrateOwnerSecretSilently();
    const { passcode } = await authorizeTx({
      badge: "DEPOSIT TO VAULT",
      title: `Deposit ${amtDisplay} ${asset}`,
      rows: [
        ["From", `Standard (${shortAddr(state.ownerPub)})`],
        ["To Vault", shortAddr(state.walletId)],
        ["Amount", `${amtDisplay} ${asset}`],
      ],
      requirePasscode: !state.ownerSecret,
      okLabel: `Deposit ${amtDisplay} ${asset}`,
    });
    const kp = await ownerKeypair(passcode);
    await verifyOwnedVaultStatus(S, state.walletId, kp.publicKey(), net);
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(state.walletId).call("deposit", scAddr(kp.publicKey()), scU32(assetId), scI128(amtStroops))],
      `Deposit ${amtDisplay} ${asset} to Vault`,
      net,
    );
    recordSessionTx(`Deposit ${amtDisplay} ${asset} to Vault`, hash);
    toast(`✓ Deposited ${amtDisplay} ${asset} into Quantum Vault!`);
  } else if (kind === "checking_sac") {
    await authorizeTx({
      badge: "STANDARD → CONTRACT",
      title: `Transfer ${amtDisplay} ${asset}`,
      rows: [
        ["From", `Standard (${shortAddr(state.ownerPub)})`],
        ["To Contract", shortAddr(to)],
        ["Amount", `${amtDisplay} ${asset}`],
        ...(issuerLabel ? [["Issuer", issuerLabel]] : []),
      ],
      requirePasscode: false,
      okLabel: `Transfer ${amtDisplay} ${asset}`,
    });
    const sacIssuer = asset === "XLM" ? "" : (state.sendAssetIssuer || (asset === "USDC" ? net.usdcIssuer : ""));
    let sacId = net.nativeSac;
    if (asset === "USDC" && sacIssuer === net.usdcIssuer) {
      sacId = net.usdcSac;
    } else if (asset !== "XLM") {
      if (!/^G[A-Z2-7]{55}$/.test(sacIssuer)) throw new Error(`Missing issuer address for ${asset}.`);
      sacId = new S.Asset(asset, sacIssuer).contractId(net.passphrase);
    }
    const kp = await ownerKeypair();
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(sacId).call("transfer", scAddr(kp.publicKey()), scAddr(to), scI128(amtStroops))],
      `Transfer ${amtDisplay} ${asset}`,
      net,
    );
    recordSessionTx(`Transfer ${amtDisplay} ${asset}`, hash);
    toast(`✓ Transferred ${amtDisplay} ${asset}!`);
  } else if (kind === "vault_2fa") {
    const st = await simRead(S, state.walletId, "status", [], net);
    state.status = st;
    await hydrateOwnerSecretSilently();
    const { passcode } = await authorizeTx({
      badge: "VAULT 2FA REQUIRED",
      title: `2FA Send ${amtDisplay} ${asset}`,
      rows: [
        ["From", `Quantum Vault (${shortAddr(state.walletId)})`],
        ["Recipient", label ? `${label} (${shortAddr(to)})` : shortAddr(to)],
        ["Amount", `${amtDisplay} ${asset}`],
        ["Auth", "Owner Ed25519 + WebAuthn Passkey (send_2fa)"],
      ],
      requirePasscode: !state.ownerSecret,
      skipLocalPasskey: true,
      okLabel: "Sign Owner + Passkey 2FA",
    });
    const kp = await ownerKeypair(passcode);
    const payload = concatBytes(new Uint8Array([assetId]), i128be(amtStroops), enc.encode(to));
    const msg = await walletMsg(state.walletId, ACT_PASSKEY_SEND, BigInt(st.passkey_nonce || 0), payload, net.passphrase);
    const chHex = toHex(await sha256(msg));
    const { result: proof } = await requestMobilePasskey({
      action: "send",
      challengeHex: chHex,
      summary: `2FA Send ${amtDisplay} ${asset} to ${label || shortAddr(to)}`,
    });
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(state.walletId).call(
        "send_2fa",
        scAddr(to),
        scU32(assetId),
        scI128(amtStroops),
        scBytes(fromHex(proof.authDataHex)),
        scBytes(fromHex(proof.clientDataJsonHex)),
        scBytes(fromHex(proof.sigHex)),
      )],
      `Vault 2FA Send ${amtDisplay} ${asset}`,
      net,
    );
    recordSessionTx(`Vault 2FA Send ${amtDisplay} ${asset}`, hash);
    toast(`✓ Vault 2FA Send ${amtDisplay} ${asset}!`);
  } else if (kind === "vault_passkey") {
    const st = await simRead(S, state.walletId, "status", [], net);
    state.status = st;
    const payload = concatBytes(new Uint8Array([assetId]), i128be(amtStroops), enc.encode(to));
    const msg = await walletMsg(state.walletId, ACT_PASSKEY_SEND, BigInt(st.passkey_nonce || 0), payload, net.passphrase);
    const chHex = toHex(await sha256(msg));
    await authorizeTx({
      badge: "VAULT 0-GAS PASSKEY",
      title: `Send ${amtDisplay} ${asset} (0 Gas)`,
      rows: [
        ["From", `Quantum Vault (${shortAddr(state.walletId)})`],
        ["Recipient", label ? `${label} (${shortAddr(to)})` : shortAddr(to)],
        ["Amount", `${amtDisplay} ${asset}`],
        ["Network Fee", "0 XLM (Sponsored WebAuthn)"],
      ],
      requirePasscode: false,
      skipLocalPasskey: true,
      okLabel: "Approve with Passkey",
    });
    const { result: proof } = await requestMobilePasskey({
      action: "send",
      challengeHex: chHex,
      summary: `Send ${amtDisplay} ${asset} to ${label || shortAddr(to)} (0 XLM Gas)`,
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
    recordSessionTx(`0-Gas Passkey Send ${amtDisplay} ${asset}`, d.hash);
    toast(`✓ 0-Gas Passkey Send ${amtDisplay} ${asset}!`);
  } else if (kind === "vault_owner") {
    await authorizeTx({
      badge: "VAULT WITHIN CAP",
      title: `Send ${amtDisplay} ${asset}`,
      rows: [
        ["From", `Quantum Vault (${shortAddr(state.walletId)})`],
        ["Recipient", label ? `${label} (${shortAddr(to)})` : shortAddr(to)],
        ["Amount", `${amtDisplay} ${asset}`],
      ],
      requirePasscode: false,
      okLabel: `Send ${amtDisplay} ${asset}`,
    });
    const kp = await ownerKeypair();
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(state.walletId).call("send", scAddr(to), scU32(assetId), scI128(amtStroops))],
      `Vault Send ${amtDisplay} ${asset}`,
      net,
    );
    recordSessionTx(`Vault Send ${amtDisplay} ${asset}`, hash);
    toast(`✓ Sent ${amtDisplay} ${asset} from Quantum Vault!`);
  } else if (kind === "vault_pq") {
    const st = await simRead(S, state.walletId, "status", [], net);
    state.status = st;
    const { passcode } = await authorizeTx({
      badge: "VAULT PQ SPEND · ML-DSA-44",
      title: `PQ Spend ${amtDisplay} ${asset}`,
      rows: [
        ["From", `Quantum Vault (${shortAddr(state.walletId)})`],
        ["Recipient", label ? `${label} (${shortAddr(to)})` : shortAddr(to)],
        ["Amount", `${amtDisplay} ${asset} (Over Daily Cap)`],
        ["Signature", "NIST FIPS 204 ML-DSA-44 (2,420 B)"],
      ],
      requirePasscode: true,
      forcePasscode: true,
      policyTitle: "Post-Quantum Queued Send Authorization",
      okLabel: "Sign ML-DSA-44 & Queue",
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
      `Queue PQ Spend ${amtDisplay} ${asset}`,
      net,
    );
    recordSessionTx(`Queue PQ Spend ${amtDisplay} ${asset}`, hash);
    toast(`✓ Queued PQ Vault Spend ${amtDisplay} ${asset} (executes after cooldown with ML-DSA-44; cancelable via Passkey).`);
  } else {
    throw new Error("Transaction blocked by Pre-Flight Guard");
  }

  clearSendMemoUi();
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
    let raw = 0;
    if (state.swapFrom === "vault") {
      raw = activeNet().supportsQuantumVault && state.status
        ? (from === "USDC" ? Number(state.status.balance_primary ?? 0) / 1e7 : Number(state.status.balance_xlm ?? 0) / 1e7)
        : 0;
    } else {
      raw = from === "USDC" ? Number(state.checking.usdc || 0) : Math.max(0, Number(state.checking.xlm || 0) - 1.5);
    }
    raw = Math.max(0, raw);
    const chosen = Math.min(raw, Math.floor((raw * (pct / 100)) * 100) / 100);
    el("swap-amt").value = raw > 0 ? String(chosen > 0 ? chosen : Number(raw.toFixed(4))) : "0";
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

// v4.2 — SWAP SOURCE (#swap-account-seg, owned by ext-shell). Delegated from the document so it
// binds even when the segment is added to popup.html after this script loads.
document.addEventListener("click", (e) => {
  const btn = e.target && e.target.closest ? e.target.closest("[data-acct]") : null;
  if (!btn || !btn.closest("#swap-account-seg")) return;
  e.preventDefault();
  setSwapSource(btn.dataset.acct === "vault" ? "vault" : "standard");
});

// v4.2 — ACTIVITY FILTER (#activity-filter chips, owned by ext-shell). Filtering never refetches:
// it re-renders the already-normalised event list, so the chips can never disagree with the rows.
document.addEventListener("click", (e) => {
  const chip = e.target && e.target.closest ? e.target.closest("[data-filter]") : null;
  if (!chip || !chip.closest("#activity-filter")) return;
  e.preventDefault();
  applyActivityFilter(String(chip.dataset.filter || "all"));
});

document.addEventListener("click", (e) => {
  const chip = e.target && e.target.closest ? e.target.closest("[data-scope]") : null;
  if (!chip || !chip.closest("#activity-scope")) return;
  e.preventDefault();
  applyActivityScope(String(chip.dataset.scope || "all"));
});

el("btn-swap-move-from-vault").addEventListener("click", () => {
  // This does NOT withdraw anything: it opens Send, prefilled to move the asset from the Quantum
  // Vault to Standard. The user still completes that review + signature before funds move, and
  // only then can the 1-TX Standard swap run.
  state.swapFrom = "standard";
  state.sendFrom = "vault";
  state.sendAsset = el("swap-from").value === "USDC" ? "USDC" : "XLM";
  clearSendMemoUi();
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
  if (state.swapFrom === "vault") {
    const vault = swapVaultState();
    if (!vault.usable) throw new Error(vault.reason);
    if (!vault.routerSet) throw new Error(te("swap_vault_no_router"));
    const S = sdk();
    const st = await simRead(S, state.walletId, "status", [], net);
    state.status = st;
    const assetIn = from === "USDC" ? ASSET_PRIMARY : ASSET_XLM;
    const assetOut = to === "USDC" ? ASSET_PRIMARY : ASSET_XLM;
    const amtStroops = BigInt(Math.round(amt * 1e7));
    const vltBal = from === "USDC" ? BigInt(st.balance_primary ?? 0) : BigInt(st.balance_xlm ?? 0);
    if (amtStroops > vltBal) throw new Error(`Insufficient Vault ${from}`);
    const routerId = String(WALLET_CONFIG.swapRouterId || "").trim()
      || await simRead(S, state.walletId, "get_swap_router", [], net);
    const tokenIn = from === "USDC" ? net.usdcSac : net.nativeSac;
    const tokenOut = to === "USDC" ? net.usdcSac : net.nativeSac;
    const q = await getVaultSwapQuote(S, routerId, tokenIn, tokenOut, amtStroops, net);
    if (!q.ok || q.estimatedOut <= 0n) throw new Error(q.error || "No BellSwapRouter liquidity");
    const minOutStroops = q.estimatedOut > 1n
      ? (q.estimatedOut * BigInt(10_000 - state.swapSlippageBps)) / 10_000n
      : 1n;
    const safeMinOut = minOutStroops > 0n ? minOutStroops : 1n;
    const deadlineLedger = Number(st.ledger || 0) + 60;
    const modeShield = Number(st.mode || 0) === 1;
    const need2fa = modeShield || Boolean(st.passkey_enabled && Number(st.passkey_policy || 0) === PASSKEY_POLICY_REQUIRED_2FA);

    await hydrateOwnerSecretSilently();
    const { passcode } = await authorizeTx({
      badge: need2fa ? "VAULT SWAP · 2FA" : "VAULT SWAP · 0-ALLOWANCE",
      title: `Vault Swap ${amt} ${from} → ${to}`,
      rows: [
        ["Vault", shortAddr(state.walletId)],
        ["Router", shortAddr(routerId)],
        ["You Pay", `-${amt.toFixed(2)} ${from}`],
        ["Est. Receive", `~${(Number(q.estimatedOut) / 1e7).toFixed(4)} ${to}`],
        ["Min Receive", `${(Number(safeMinOut) / 1e7).toFixed(4)} ${to}`],
        ["Deadline", `Ledger #${deadlineLedger}`],
      ],
      requirePasscode: !state.ownerSecret,
      skipLocalPasskey: true,
      okLabel: need2fa ? "Approve 2FA & Swap" : "Execute Vault Swap",
    });

    let proofScVal = S.xdr.ScVal.scvVoid();
    if (need2fa) {
      const swapPayload = buildSwapPayload(assetIn, assetOut, amtStroops, safeMinOut, deadlineLedger);
      const msg = await walletMsg(state.walletId, ACT_PASSKEY_SWAP, BigInt(st.passkey_nonce || 0), swapPayload, net.passphrase);
      const chHex = toHex(await sha256(msg));
      const { result: proof } = await requestMobilePasskey({
        action: "send",
        challengeHex: chHex,
        summary: `2FA Vault Swap ${amt} ${from} → ${to}`,
      });
      proofScVal = S.xdr.ScVal.scvMap([
        new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("auth_data"), val: scBytes(fromHex(proof.authDataHex)) }),
        new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("client_data_json"), val: scBytes(fromHex(proof.clientDataJsonHex)) }),
        new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("sig"), val: scBytes(fromHex(proof.sigHex)) }),
      ]);
    }

    const kp = await ownerKeypair(passcode);
    const prog = el("swap-progress");
    const progTxt = el("swap-progress-txt");
    prog.classList.remove("hidden");
    progTxt.textContent = `Submitting atomic Vault Swap ${from} → ${to}…`;
    try {
      const { hash } = await submitSorobanTx(
        S,
        kp,
        [new S.Contract(state.walletId).call(
          "swap_vault",
          scU32(assetIn),
          scU32(assetOut),
          scI128(amtStroops),
          scI128(safeMinOut),
          scU32(deadlineLedger),
          proofScVal,
        )],
        `Vault Swap ${amt} ${from} → ${to}`,
        net,
      );
      recordSessionTx(`Vault Swap ${amt} ${from} → ${to}`, hash);
      toast(`✓ Vault Swap ${amt} ${from} → ${to} complete!`);
      await refreshAll();
      await refreshSwapQuote();
    } finally {
      prog.classList.add("hidden");
      updateButtons();
    }
    return;
  }

  const chk = await getHorizonBalances(state.ownerPub, net);
  state.checking = chk;
  const avail = from === "USDC" ? chk.usdc : Math.max(0, chk.xlm - 1.5);
  if (amt > avail + 1e-7) {
    syncSwapMetaUi();
    throw new Error(`Insufficient Standard ${from} (${avail.toFixed(2)} ${from} spendable). Move ${from} from the Vault first if needed.`);
  }

  const q = await getHorizonDexQuote(from, to, amt, state.swapSlippageBps, net);
  if (!q.ok || !q.poolAvailable) throw new Error(`No ${net.label} Horizon DEX liquidity for ${from} → ${to}.`);

  const autoTrust = to === "USDC" && !chk.hasUsdcTrust;
  await authorizeTx({
    badge: `1-TX SWAP · ${swapSourceLabel().toUpperCase()} · ${net.label.toUpperCase()}`,
    title: `Swap ${amt} ${from} → ${to}`,
    rows: [
      ["Source", `Swap from ${swapSourceLabel()} (${shortAddr(swapSourceAddress())})`],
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
    toast(`✓ Swapped ${amt} ${from} → ${to} in 1 TX (Standard)`);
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
    forcePasscode: true,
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
el("btn-pk-policy-toggle")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  const st0 = await simRead(S, state.walletId, "status", [], net);
  state.status = st0;
  if (!st0.passkey_enabled) throw new Error("Link a Passkey first before enabling Required 2FA.");
  const curPolicy = Number(st0.passkey_policy || 0);
  const nextPolicy = curPolicy === PASSKEY_POLICY_REQUIRED_2FA ? PASSKEY_POLICY_OPTIONAL : PASSKEY_POLICY_REQUIRED_2FA;
  const { passcode } = await authorizeTx({
    badge: "ON-CHAIN 2FA POLICY",
    title: nextPolicy === PASSKEY_POLICY_REQUIRED_2FA ? "Require 2FA On-Chain (send_2fa)" : "Disable Required 2FA",
    rows: [
      ["Quantum Vault", shortAddr(state.walletId)],
      ["New Policy", nextPolicy === PASSKEY_POLICY_REQUIRED_2FA ? "REQUIRED 2FA (Owner + WebAuthn)" : "OPTIONAL (0-Gas Convenience)"],
      ["Escape Hatches", "ML-DSA-44 & 2-of-3 recovery stay open"],
    ],
    requirePasscode: true,
    forcePasscode: true,
    okLabel: nextPolicy === PASSKEY_POLICY_REQUIRED_2FA ? "Enable Required 2FA" : "Switch to Optional",
  });
  const kp = await ownerKeypair(passcode);
  let sigVal = S.xdr.ScVal.scvVoid();
  if (Number(st0.mode) === 1) {
    const pqSkHex = await resolvePqSecretKey(passcode);
    const msg = await walletMsg(state.walletId, ACT_SET_PASSKEY_POLICY, BigInt(st0.nonce), u32be(nextPolicy), net.passphrase);
    sigVal = scBytes(ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES }));
  }
  const waVal = await requestAdminPasskeyProof(S, st0, ACT_SET_PASSKEY_POLICY, u32be(nextPolicy), "Update Passkey Policy");
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_PASSKEY_POLICY, u32be(nextPolicy), sigVal, waVal)],
    nextPolicy === PASSKEY_POLICY_REQUIRED_2FA ? "Enable On-Chain 2FA Policy" : "Disable On-Chain 2FA Policy",
    net,
  );
  recordSessionTx(nextPolicy === PASSKEY_POLICY_REQUIRED_2FA ? "Enable On-Chain 2FA" : "Set Passkey Optional", hash);
  toast(nextPolicy === PASSKEY_POLICY_REQUIRED_2FA ? "✓ On-chain 2FA required (send_2fa)" : "✓ Passkey policy set to Optional");
  await refreshAll();
}));
el("pref-tx-auth")?.addEventListener("change", async () => {
  const val = ["review", "passcode", "passkey"].includes(el("pref-tx-auth").value) ? el("pref-tx-auth").value : "review";
  state.txAuthPolicy = val;
  await chrome.storage.local.set({ bellTxAuthPolicy: val });
  toast(`Extension TX Auth: ${val}`);
});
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
    skipLocalPasskey: true,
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
    forcePasscode: true,
    okLabel: "Enable Quantum Shield",
  });

  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  // Independent random ML-DSA-44 key (decoupled from the 12-word mnemonic).
  const seed = crypto.getRandomValues(new Uint8Array(32));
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
    const capP = concatBytes(u32be(ASSET_XLM), i128be(limit), i128be(untrusted));
    const msg = await walletMsg(state.walletId, ACT_SET_ASSET_LIMIT, BigInt(state.status.nonce), capP, net.passphrase);
    const sig = ml_dsa44.sign(msg, pq.secretKey, { context: CONTEXT_BYTES });
    const waVal = await requestAdminPasskeyProof(S, state.status, ACT_SET_ASSET_LIMIT, capP, "Set Unknown Cap");
    const { hash: h2 } = await submitSorobanTx(S, kp, [buildAdminExecCall(S, state.walletId, ACT_SET_ASSET_LIMIT, capP, scBytes(sig), waVal)], "Set Unknown Cap", net);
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
    forcePasscode: true,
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

  const payload = concatBytes(u32be(assetId), i128be(dailyStroops), i128be(untrustedStroops));
  const msg = await walletMsg(state.walletId, ACT_SET_ASSET_LIMIT, BigInt(st.nonce), payload, net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_ASSET_LIMIT, payload, `Update ${sym} Caps`);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_ASSET_LIMIT, payload, scBytes(sig), waVal)],
    `Update ${sym} Caps`,
    net,
  );
  recordSessionTx(`Update ${sym} Caps (${dailyNum}/${untrustedNum})`, hash);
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

// Cold-PQ Mode Toggle ("Seed-Removed Watch Mode" / Restore from Seed)
el("btn-cold-pq-toggle").addEventListener("click", () => guard(async () => {
  if (!state.coldPqMode) {
    const { passcode } = await authorizeTx({
      badge: "SEED-REMOVED WATCH MODE",
      title: "Remove ML-DSA-44 Key from Browser?",
      danger: true,
      rows: [
        ["Effect", "Wipes ML-DSA-44 private key from local browser storage"],
        ["Protection", "Local malware can NEVER exceed daily spending caps"],
        ["Recovery", "Re-enable anytime using your 12-word Recovery Phrase"],
      ],
      requirePasscode: true,
      forcePasscode: true,
      okLabel: "Enable Watch Mode (Cold-PQ)",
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
      forcePasscode: true,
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
      throw new Error("Independent/rotated ML-DSA-44 key does not match this 12-word phrase. Import your .bellkey.json backup instead.");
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
    forcePasscode: true,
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
  const waVal = await requestAdminPasskeyProof(S, st, ACT_ROTATE_MLDSA, newPq.publicKey, "Rotate ML-DSA-44 Key");
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_ROTATE_MLDSA, newPq.publicKey, scBytes(sig), waVal)],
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
    forcePasscode: true,
    okLabel: "Disable Shield",
  });
  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const st = await simRead(S, state.walletId, "status", [], net);
  const msg = await walletMsg(state.walletId, ACT_DISABLE_SHIELD, BigInt(st.nonce), new Uint8Array(0), net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const waVal = await requestAdminPasskeyProof(S, st, ACT_DISABLE_SHIELD, new Uint8Array(0), "Disable Quantum Shield");
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_DISABLE_SHIELD, new Uint8Array(0), scBytes(sig), waVal)],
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
  const to = await resolveInputAddress(rawDest, { rejectMemo: true });
  const net = activeNet();
  const S = sdk();
  const st = await simRead(S, state.walletId, "status", [], net);
  state.status = st;
  const xlm = Number(st.balance_xlm ?? 0) / 1e7;
  const usdc = Number(st.balance_primary ?? 0) / 1e7;
  const { passcode } = await authorizeTx({
    badge: "FAST EXIT · QUEUE",
    title: "Queue 100% Vault Fast Exit",
    danger: true,
    rows: [
      ["Destination", shortAddr(to)],
      ["Vault Balance", `${xlm.toFixed(2)} XLM + ${usdc.toFixed(2)} USDC`],
      ["Authorization", "Owner + ML-DSA-44 (queues PendingExit)"],
      ["Execution", "Requires Passkey after exit cooldown"],
    ],
    requirePasscode: true,
    forcePasscode: true,
    okLabel: "Queue Fast Exit",
  });
  const kp = await ownerKeypair(passcode);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const msg = await walletMsg(state.walletId, ACT_INSTANT_EXIT, BigInt(st.nonce), enc.encode(to), net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("instant_exit_all", scAddr(to), scBytes(sig))],
    "Queue Fast Exit (ML-DSA-44)",
    net,
  );
  recordSessionTx("Queue Fast Exit (ML-DSA-44)", hash);
  toast("✓ PendingExit queued! Execute via execute_fast_exit with Passkey after cooldown.");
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
    forcePasscode: true,
    okLabel: "Sign Unfreeze",
  });
  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const st = await simRead(S, state.walletId, "status", [], net);
  const modeShield = Number(st.mode || 0) === 1;
  const msg = await walletMsg(state.walletId, ACT_UNFREEZE, BigInt(st.nonce), new Uint8Array(0), net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  let proofScVal = S.xdr.ScVal.scvVoid();
  if (modeShield) {
    const waMsg = await walletMsg(state.walletId, ACT_PASSKEY_UNFREEZE, BigInt(st.passkey_nonce || 0), new Uint8Array(0), net.passphrase);
    const chHex = toHex(await sha256(waMsg));
    const { result: proof } = await requestMobilePasskey({
      action: "unfreeze",
      challengeHex: chHex,
      summary: `Unfreeze Quantum Vault (${shortAddr(state.walletId)})`,
    });
    proofScVal = S.xdr.ScVal.scvMap([
      new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("auth_data"), val: scBytes(fromHex(proof.authDataHex)) }),
      new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("client_data_json"), val: scBytes(fromHex(proof.clientDataJsonHex)) }),
      new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("sig"), val: scBytes(fromHex(proof.sigHex)) }),
    ]);
  }
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("unfreeze_pq", scBytes(sig), proofScVal)],
    modeShield ? "Unfreeze (ML-DSA-44 + Passkey)" : "Unfreeze (ML-DSA-44)",
    net,
  );
  recordSessionTx(modeShield ? "Unfreeze (ML-DSA-44 + Passkey)" : "Unfreeze (ML-DSA-44)", hash);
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
    forcePasscode: true,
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
  toast("Copied Stellar Standard Secret (S…)");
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
    const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_TRUSTED, payload, `Trust ${label}`);
    const { hash } = await submitSorobanTx(
      S,
      kp,
      [buildAdminExecCall(S, state.walletId, ACT_SET_TRUSTED, payload, scBytes(sig), waVal)],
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

// Upgrade Vault to 2-of-3 ML-DSA-44 Guardian Recovery
el("btn-rec-setup-guardians")?.addEventListener("click", () => guard(async () => {
  if (!state.walletId) throw new Error("Activate Quantum Vault first.");
  const net = activeNet();
  const S = sdk();
  const st = await simRead(S, state.walletId, "status", [], net);
  state.status = st;
  if (Number(st.mode || 0) !== 1) throw new Error("Enable Quantum Shield before configuring 2-of-3 guardians.");
  if (Number(st.threshold || 1) >= 2) throw new Error(`Vault is already ${st.threshold}-of-${st.guardian_count} guardian protected.`);
  if (st.frozen) throw new Error("Vault is frozen — unfreeze before changing guardians.");

  const { passcode } = await authorizeTx({
    badge: "2-OF-3 GUARDIAN RECOVERY",
    title: "Upgrade to 2-of-3 ML-DSA-44 Guardians?",
    danger: true,
    rows: [
      ["Vault", shortAddr(state.walletId)],
      ["Threshold", "2 of 3 independent ML-DSA-44 keys"],
      ["Timelock", "24h (17,280 ledgers)"],
      ["Offline Keys", "Guardian #2 & #3 downloaded immediately"],
    ],
    requirePasscode: true,
    forcePasscode: true,
    policyTitle: "Save Guardian Pack Offline",
    policyDesc: "Guardian #2 and #3 secret keys are NOT stored in hot browser storage. Keep the downloaded JSON backup offline in separate locations.",
    okLabel: "Sign & Enable 2-of-3",
  });

  const kp = await ownerKeypair(passcode);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const primaryPkHex = state.pqPkHex;
  if (!primaryPkHex) throw new Error("Primary ML-DSA-44 public key unavailable.");
  const pk1 = fromHex(primaryPkHex);

  const s2 = crypto.getRandomValues(new Uint8Array(32));
  const g2 = ml_dsa44.keygen(s2);
  const s3 = crypto.getRandomValues(new Uint8Array(32));
  const g3 = ml_dsa44.keygen(s3);
  const keys = [pk1, g2.publicKey, g3.publicKey];

  const payload = buildGuardiansPayload(keys, 2, MIN_ROTATION_TIMELOCK);
  const msg = await walletMsg(state.walletId, ACT_SET_GUARDIANS, BigInt(st.nonce), payload, net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_GUARDIANS, payload, "Enable 2-of-3 Guardians");

  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_GUARDIANS, payload, scBytes(sig), waVal)],
    "Enable 2-of-3 Guardian Recovery",
    net,
  );
  recordSessionTx("Enable 2-of-3 Guardians", hash);

  const pack = {
    kind: "bell-guardians-2of3-v1",
    walletId: state.walletId,
    network: net.id,
    threshold: 2,
    timelockLedgers: MIN_ROTATION_TIMELOCK,
    createdAt: new Date().toISOString(),
    guardians: [
      { index: 0, label: "Primary Device (in vault)", pqPkHex: toHex(pk1) },
      { index: 1, label: "Guardian #2 (Cold Backup)", pqPkHex: toHex(g2.publicKey), pqSkHex: toHex(g2.secretKey), pqSeedHex: toHex(s2) },
      { index: 2, label: "Guardian #3 (Family/Recovery)", pqPkHex: toHex(g3.publicKey), pqSkHex: toHex(g3.secretKey), pqSeedHex: toHex(s3) },
    ],
  };
  const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `bell-guardians-2of3-${state.walletId.slice(0, 8)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  s2.fill?.(0);
  s3.fill?.(0);
  if (g2?.secretKey?.fill) g2.secretKey.fill(0);
  if (g3?.secretKey?.fill) g3.secretKey.fill(0);

  if (el("grd-badge")) el("grd-badge").textContent = "2-of-3";
  toast("✓ 2-of-3 Guardian Recovery enabled! Store downloaded JSON offline.");
  await refreshAll();
}));

// Recover Vault using a 2-of-3 Guardian JSON pack (propose -> approve -> execute/queue)
el("btn-rec-run-guardian")?.addEventListener("click", () => {
  if (!state.walletId) {
    toast("Activate Quantum Vault first.");
    return;
  }
  el("grd-pack-in")?.click();
});

el("grd-pack-in")?.addEventListener("change", () => guard(async () => {
  const input = el("grd-pack-in");
  const file = input?.files?.[0];
  if (input) input.value = "";
  if (!file) return;
  const raw = JSON.parse(await file.text());
  if (!raw || raw.kind !== "bell-guardians-2of3-v1" || !Array.isArray(raw.guardians)) {
    throw new Error("Invalid guardian backup file (expected bell-guardians-2of3-v1).");
  }
  const signers = raw.guardians.filter((g) => typeof g?.pqSkHex === "string" && g.pqSkHex.length > 0);
  if (signers.length < 2) {
    throw new Error("Guardian file must contain at least 2 signing keys (pqSkHex).");
  }
  const [g1, g2] = signers;
  const newOwner = String(await openModal({
    title: "2-of-3 Guardian Recovery",
    desc: "Leave blank to UNFREEZE immediately, or enter a new Stellar owner address (G…) to propose a 24h timelocked owner rotation.",
    label1: "New Owner Address (optional, G…)",
    type1: "text",
    ph1: "Blank = Unfreeze · G… = Rotate Owner",
    okLabel: "Sign with 2 Guardians",
  }) ?? "__CANCEL__").trim();
  if (newOwner === "__CANCEL__") return;

  const isRotate = Boolean(newOwner);
  if (isRotate && !/^G[A-Z2-7]{55}$/.test(newOwner)) {
    throw new Error("Invalid Stellar owner address (must start with G, 56 chars).");
  }
  const action = isRotate ? ACT_ROTATE_OWNER : ACT_UNFREEZE;
  const payload = isRotate ? enc.encode(newOwner) : new Uint8Array(0);
  const net = activeNet();
  const S = sdk();
  const targetVault = raw.walletId || state.walletId;
  const st = await simRead(S, targetVault, "status", [], net);
  if (Number(st.mode || 0) !== 1 || Number(st.threshold || 1) < 2) {
    throw new Error("Vault is not configured for multisig guardian recovery.");
  }
  const kp = await ownerKeypair(sessionPasscode);
  const c = new S.Contract(targetVault);
  const propId = BigInt(st.next_proposal_id || 1);

  const m1 = await walletMsg(targetVault, action, BigInt(st.nonce), payload, net.passphrase);
  const s1 = ml_dsa44.sign(m1, fromHex(g1.pqSkHex), { context: CONTEXT_BYTES });
  await submitSorobanTx(
    S,
    kp,
    [c.call("propose_recovery", scU32(Number(g1.index)), scU32(action), scBytes(payload), scBytes(s1))],
    `Guardian #${g1.index + 1} Propose Recovery`,
    net,
  );

  const st2 = await simRead(S, targetVault, "status", [], net);
  const ap = await buildApproveRecoveryPayload(propId, action, payload);
  const m2 = await walletMsg(targetVault, ACT_APPROVE_REC, BigInt(st2.nonce), ap, net.passphrase);
  const s2 = ml_dsa44.sign(m2, fromHex(g2.pqSkHex), { context: CONTEXT_BYTES });
  await submitSorobanTx(
    S,
    kp,
    [c.call("approve_recovery", S.nativeToScVal(propId, { type: "u64" }), scU32(Number(g2.index)), scBytes(s2))],
    `Guardian #${g2.index + 1} Approve Recovery`,
    net,
  );

  if (!isRotate) {
    await submitSorobanTx(
      S,
      kp,
      [c.call("execute_recovery", S.nativeToScVal(propId, { type: "u64" }))],
      "Execute Guardian Unfreeze",
      net,
    );
    toast(`✓ Vault unfrozen via 2-of-3 recovery (Proposal #${propId})!`);
  } else {
    toast(`✓ Proposal #${propId} approved (2/3)! Execute after 24h timelock.`);
  }
  await refreshAll();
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
  let preservedDuressArmed;
  let prevPin = "";
  if (await hasPinVault()) {
    // HIGH-02: Always require typing the current master passcode before changing it.
    const oldPass = await openModal({
      title: "Current Passcode Required",
      desc: "Verify your current Browser Passcode before changing it so all recovery phrases stay intact.",
      label1: "Current Passcode",
      type1: "password",
      ph1: "Enter current passcode…",
      okLabel: "Verify & Update",
    });
    if (!oldPass) return;
    prevPin = oldPass;
    const { unlocked } = await unlockAccountSecretFromVault(oldPass);
    preservedDuressArmed = unlocked.snapshot.duressArmed;
    fullAccounts = mergeVaultAccounts(unlocked.snapshot.accounts, [activeAccountObj()]);
  }
  const active = fullAccounts.find((a) => getAccountKey(a) === state.activeAccountKey) || activeAccountObj();
  await savePinVault(
    {
      accounts: fullAccounts,
      activeWalletId: active.walletId || "",
      activeAccountKey: getAccountKey(active),
      ...(preservedDuressArmed !== undefined ? { duressArmed: preservedDuressArmed } : {}),
      ...active,
    },
    p,
    null,
    prevPin ? { prevPin } : {},
  );
  sessionPasscode = p;
  syncBackgroundSession(p).catch(() => {});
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
    forcePasscode: true,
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
    if (res.mode === "normal") state.hasDuressSlot = Boolean(res.duressArmed);
    el("unlock-pin").value = "";
    el("view-lock").classList.add("hidden");
    el("view-main").classList.remove("hidden");
    el("bottom-dock").classList.remove("hidden");
    if (res.mode === "duress") {
      await applyDecoySession(res.decoy || {});
      return;
    }
    state.decoyMode = false;
    state.decoyData = null;
    sessionPasscode = pin;
    state.hasPinVault = true;
    const snap = normalizeVaultSnapshot(res.snapshot || res.payload);
    state.accounts = snap.accounts;
    const chosen = snap.accounts.find((a) => getAccountKey(a) === snap.activeAccountKey || (snap.activeWalletId && a.walletId === snap.activeWalletId))
      || snap.accounts[0];
    applyAccount(chosen);
    await syncBackgroundSession(pin);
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
  clearEphemeralAgentSecret();
  sessionPasscode = "";
  state.decoyMode = false;
  state.decoyData = null;
  state.pendingSend = null;
  state.travelMode = null;
  state.legacyDraft = [];
  state.agentSubcards = [];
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
  state.passkeyPkHex = "";
  state.passkeyLabel = "";
  state.coldPqMode = false;
  state.hasMnemonic = false;
  state.hasPqKey = false;
  state.status = null;
  state.checking = { exists: false, xlm: 0, usdc: 0, hasUsdcTrust: false, memoRequired: false, assets: [] };
  state.tokenPrices = {};
  state.activityEvents = [];
  state.activityState = "idle";
  state.selectedToken = null;
  clearSendMemoUi();
  el("chk-extra-assets")?.replaceChildren();
  state.sessionTxs = [];
  syncDecoyUiChrome();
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
  const ul = el("dapp-list");
  if (!ul) return;
  if (state.decoyMode) {
    ul.replaceChildren();
    const li = document.createElement("li");
    const sp = document.createElement("span");
    sp.className = "muted";
    sp.textContent = te("dp_none");
    li.appendChild(sp);
    ul.appendChild(li);
    return;
  }
  const map = (await chrome.storage.local.get(["approvedOrigins"])).approvedOrigins || {};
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
  renderNetworkPill();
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

  const loc = await chrome.storage.local.get(["autoLockMinutes", "bellNetwork", "bellSwapFrom", "bellActivityFilter", "bellTxAuthPolicy", "bellWalletView", "bellActivityScope", "bellTravelMode", "bellLegacyDraft", "bellAgentSubcards"]);
  if (loc.autoLockMinutes) el("pref-autolock").value = String(loc.autoLockMinutes);
  state.hasPinVault = await hasPinVault();
  state.hasDuressSlot = await hasSecondarySlot();
  state.travelMode = loc.bellTravelMode && typeof loc.bellTravelMode === "object" ? loc.bellTravelMode : null;
  state.legacyDraft = Array.isArray(loc.bellLegacyDraft) ? loc.bellLegacyDraft : [];
  state.agentSubcards = Array.isArray(loc.bellAgentSubcards) ? loc.bellAgentSubcards : [];
  state.networkId = loc.bellNetwork === "mainnet" ? "mainnet" : "testnet";
  state.walletView = loc.bellWalletView === "vault" ? "vault" : "standard";
  state.activityScope = ["all", "standard", "vault"].includes(loc.bellActivityScope) ? loc.bellActivityScope : "all";
  // Legacy v4.2 stored the vault scope as a direction filter; migrate it to the new scope switch.
  if (loc.bellActivityFilter === "vault") state.activityScope = "vault";
  state.txAuthPolicy = ["review", "passcode", "passkey"].includes(loc.bellTxAuthPolicy)
    ? loc.bellTxAuthPolicy
    : "review";
  // v4.2 preferences: swap source + activity filter survive a popup close (same local-storage
  // pattern as autoLockMinutes / bellNetwork). A persisted "vault" source is dropped only when it
  // is blocked at load time — nothing silently changes source in the middle of a flow.
  state.swapFrom = loc.bellSwapFrom === "vault" ? "vault" : "standard";
  if (state.swapFrom === "vault" && !swapVaultState().usable) state.swapFrom = "standard";
  state.activityFilter = ["all", "in", "out", "vault"].includes(loc.bellActivityFilter) ? loc.bellActivityFilter : "all";
  syncActivityFilterChips();
  renderSwapSourceUi();
  renderNetworkPill();

  const sess = await chrome.storage.session.get(["activeWallet", "sessionAccounts", "bellSessionTxs"]);
  if (Array.isArray(sess.bellSessionTxs)) {
    state.sessionTxs = sess.bellSessionTxs.slice(0, 25);
  }
  if (Array.isArray(sess.sessionAccounts) && sess.sessionAccounts.length) {
    state.accounts = mergeVaultAccounts([], sess.sessionAccounts);
  }
  if (sess.activeWallet) {
    applyAccount(sess.activeWallet);
    await hydrateOwnerSecretSilently();
    if (!loc.bellTxAuthPolicy && state.passkeyCredId) state.txAuthPolicy = "passkey";
    if (el("pref-tx-auth")) el("pref-tx-auth").value = state.txAuthPolicy;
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

// ---------- v4.5.0: Helpers, Decoy Isolation, Undo Send, Swap Router, Legacy, Safety & Agents ----------

function u16be(v) {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, Number(v) & 0xffff, false);
  return b;
}

function clearEphemeralAgentSecret() {
  state.lastCreatedAgent = null;
  if (el("ag-secret-out")) el("ag-secret-out").textContent = "—";
  if (el("ag-pub-out")) el("ag-pub-out").textContent = "—";
  if (el("ag-mcp-include-sec")) el("ag-mcp-include-sec").checked = false;
  el("ag-created-card")?.classList.add("hidden");
}

function syncDecoyUiChrome() {
  const hide = Boolean(state.decoyMode);
  for (const nav of ["set-recovery", "set-legacy", "set-agents", "set-plugins", "set-shield", "set-safety", "set-accounts", "set-passkey", "set-passcode", "set-pin", "set-dapps"]) {
    document.querySelectorAll(`[data-nav="${nav}"]`).forEach((n) => n.classList.toggle("hidden", hide));
  }
  el("menu-export")?.classList.toggle("hidden", hide);
  el("btn-add-token")?.classList.toggle("hidden", hide);
  el("btn-acc-pill")?.toggleAttribute("disabled", hide);
}

async function triggerSilentDuressLock(decoy) {
  let signedLockXdr = "";
  const vaultId = String(decoy?.vaultId || "").trim();
  const duressSecret = String(decoy?.duressSecret || "").trim();
  const dNet = getNet(decoy?.network || "testnet");
  try {
    if (vaultId && isStellarSecret(duressSecret)) {
      const S = sdk();
      const dKp = S.Keypair.fromSecret(duressSecret);
      const server = new S.rpc.Server(dNet.rpcUrl || dNet.rpc);
      const acc = await server.getAccount(dKp.publicKey());
      const rawTx = new S.TransactionBuilder(acc, { fee: "10000000", networkPassphrase: dNet.passphrase })
        .addOperation(new S.Contract(vaultId).call("duress_lock_by_key"))
        .setTimeout(180)
        .build();
      const sim = await server.simulateTransaction(rawTx);
      if (!S.rpc.Api.isSimulationError(sim)) {
        const assembled = S.rpc.assembleTransaction(rawTx, sim).build();
        assembled.sign(dKp);
        signedLockXdr = assembled.toXDR();
      }
    }
  } catch { /* silent — never reveal duress failure to coercing viewer */ }
  try {
    await chrome.runtime.sendMessage({
      type: "EXT_TRIGGER_DURESS_LOCK",
      vaultId,
      network: dNet.id,
      watchdogAlert: decoy?.watchdogAlert !== false,
      signedLockXdr,
    });
  } catch { /* silent */ }
}

async function applyDecoySession(decoy) {
  await chrome.runtime.sendMessage({ type: "EXT_LOCK_SESSION" }).catch(() => {});
  sessionPasscode = "";
  state.decoyMode = true;
  state.decoyData = decoy;
  state.accounts = [];
  state.activeAccountKey = "";
  state.walletId = "";
  state.ownerSecret = "";
  state.ownerPub = String(decoy?.decoyPub || "");
  state.name = String(decoy?.decoyName || "Daily Wallet");
  state.pqPkHex = "";
  state.pqSkHex = "";
  state.pqSeedHex = "";
  state.mnemonic = "";
  state.passkeyCredId = "";
  state.passkeyPkHex = "";
  state.passkeyLabel = "";
  state.status = null;
  state.pendingSend = null;
  state.travelMode = null;
  state.legacyDraft = [];
  state.agentSubcards = [];
  state.sessionTxs = [];
  state.activityEvents = [];
  state.activityState = "idle";
  state.tokenPrices = {};
  state.selectedToken = null;
  el("chk-extra-assets")?.replaceChildren();
  state.trustedCache.clear();
  clearSendMemoUi();
  state.checking = { exists: true, xlm: Number(decoy?.decoyBalanceXlm ?? 12.5), usdc: 0, hasUsdcTrust: false, memoRequired: false, assets: [] };
  renderHomeBuckets();
  showView("home");
  // Fire silently in background without blocking or alarming UI
  triggerSilentDuressLock(decoy);
}

// 1. Vault Swap Router Connection & Non-Destructive v4.5 Vault Upgrade
async function upgradeToV45Vault() {
  const net = activeNet();
  if (!net.supportsQuantumVault) throw new Error("Quantum Vaults are only available on Testnet.");
  if (!state.ownerPub) throw new Error("Create or unlock a wallet first.");
  const oldVaultId = state.walletId || "";
  const nextIndex = Number(state.vaultIndex || 0) + 1;
  const routerId = String(WALLET_CONFIG.swapRouterId || "").trim();
  const dailyDefault = 100;
  const untrustedDefault = 25;

  const { passcode } = await authorizeTx({
    badge: "UPGRADE TO V4.5 VAULT",
    title: "Deploy v4.5 Quantum Vault",
    rows: [
      ...(oldVaultId ? [["Old Vault (Safe)", shortAddr(oldVaultId)]] : []),
      ["New Vault Index", `#${nextIndex}`],
      ["Swap Router", /^C[A-Z2-7]{55}$/.test(routerId) ? shortAddr(routerId) : "Optional"],
      ["Caps (XLM)", `${dailyDefault} daily / ${untrustedDefault} unknown`],
    ],
    requirePasscode: !state.ownerSecret || !state.pqSkHex,
    policyTitle: "Non-Destructive Upgrade",
    policyDesc: "Your previous Vault remains completely safe and untouched so you can transfer funds out anytime. Deploys a new deterministic v4.5.1 Quantum Vault with Swap Router, Undo Send & Duress Key support.",
    okLabel: te("btn_upgrade_v45_vault"),
  });

  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const salt = await deriveDeterministicVaultSalt(kp.publicKey(), nextIndex);
  const predictedCid = predictContractId(S, kp.publicKey(), salt, net.passphrase);

  let pqPkHex = state.pqPkHex;
  let pqSkHex = state.pqSkHex;
  let pqSeedHex = state.pqSeedHex;
  try {
    const { account } = await unlockAccountSecretFromVault(passcode);
    if ((!pqPkHex || !pqSkHex) && account?.pqPkHex && account?.pqSkHex) {
      pqPkHex = account.pqPkHex;
      pqSkHex = account.pqSkHex;
      pqSeedHex = account.pqSeedHex || "";
    }
  } catch { /* fallback below */ }
  // Generate independent random ML-DSA-44 key (never derived from 12-word mnemonic).
  if (!pqPkHex || !pqSkHex) {
    const seed = crypto.getRandomValues(new Uint8Array(32));
    const pq = ml_dsa44.keygen(seed);
    pqSeedHex = toHex(seed);
    pqPkHex = toHex(pq.publicKey);
    pqSkHex = toHex(pq.secretKey);
  }

  let alreadyInit = false;
  try {
    const existingSt = await simRead(S, predictedCid, "status", [], net);
    if (existingSt && existingSt.owner) {
      if (String(existingSt.owner).trim() !== kp.publicKey()) {
        throw new Error(`Predicted v4.5 Vault (${shortAddr(predictedCid)}) is owned by a different account.`);
      }
      alreadyInit = true;
    }
  } catch (err) {
    if (/owned by a different account/i.test(String(err?.message || ""))) throw err;
  }

  if (!alreadyInit) {
    toast("Deploying v4.5 Quantum Vault…");
    try {
      const { hash: depHash } = await submitSorobanTx(
        S,
        kp,
        [S.Operation.createCustomContract({ address: new S.Address(kp.publicKey()), wasmHash: fromHex(WALLET_CONFIG.wasmHash), salt })],
        "Deploy v4.5 Quantum Vault",
        net,
      );
      recordSessionTx("Deploy v4.5 Quantum Vault", depHash);
    } catch (e) {
      if (!/already exists|existing/i.test(String(e.message || e))) throw e;
    }

    toast("Initializing v4.5 Quantum Shield…");
    const dailyStroops = BigInt(Math.round(dailyDefault * 1e7));
    const untrustedStroops = BigInt(Math.round(untrustedDefault * 1e7));
    const { hash: initHash } = await submitSorobanTx(
      S,
      kp,
      [new S.Contract(predictedCid).call(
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
      "Init v4.5 Quantum Shield",
      net,
    );
    recordSessionTx("Init v4.5 Quantum Shield", initHash);
  }

  if (/^C[A-Z2-7]{55}$/.test(routerId)) {
    try {
      const freshSt = await simRead(S, predictedCid, "status", [], net);
      if (isV45VaultStatus(freshSt) && !freshSt.swap_router_set) {
        let rSigVal = S.xdr.ScVal.scvVoid();
        if (Number(freshSt.mode) === 1 && pqSkHex) {
          const rMsg = await walletMsg(predictedCid, ACT_SET_SWAP_ROUTER, BigInt(freshSt.nonce), enc.encode(routerId), net.passphrase);
          rSigVal = scBytes(ml_dsa44.sign(rMsg, fromHex(pqSkHex), { context: CONTEXT_BYTES }));
        }
        const { hash: rHash } = await submitSorobanTx(
          S,
          kp,
          [buildAdminExecCall(S, predictedCid, ACT_SET_SWAP_ROUTER, enc.encode(routerId), rSigVal, S.xdr.ScVal.scvVoid())],
          "Connect Swap Router",
          net,
        );
        recordSessionTx("Connect Swap Router", rHash);
      }
    } catch { /* non-fatal: user can connect router from Swap view */ }
  }

  state.walletId = predictedCid;
  state.vaultIndex = nextIndex;
  state.pqPkHex = pqPkHex;
  state.pqSkHex = pqSkHex;
  state.pqSeedHex = pqSeedHex;
  state.coldPqMode = false;
  state.hasPqKey = true;

  await persistActiveVault("Save upgraded v4.5 Quantum Vault.", null, passcode);
  await refreshAll();
  await refreshSwapQuote();
  toast(`✓ v4.5 Quantum Vault ready (${shortAddr(predictedCid)})`);
}

el("btn-swap-connect-router")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  if (!state.walletId || !net.supportsQuantumVault) throw new Error("Activate a Quantum Vault on Testnet first.");
  const st = await simRead(S, state.walletId, "status", [], net);
  if (!isV45VaultStatus(st)) {
    await upgradeToV45Vault();
    return;
  }
  let routerId = String(WALLET_CONFIG.swapRouterId || "").trim();
  if (!/^C[A-Z2-7]{55}$/.test(routerId)) {
    const entered = await openModal({
      title: "Connect Swap Router",
      desc: "Enter the deployed BellSwapRouter contract ID (C…).",
      label1: "Swap Router Contract ID (C…)",
      type1: "text",
      ph1: "C…",
      okLabel: "Connect Router",
    });
    if (!entered) return;
    routerId = entered.trim();
  }
  if (!/^C[A-Z2-7]{55}$/.test(routerId)) throw new Error("Invalid C… swap router contract ID.");
  const shield = Number(st.mode) === 1;
  const { passcode } = await authorizeTx({
    badge: "CONNECT SWAP ROUTER",
    title: "Allowlist Swap Router",
    rows: [
      ["Vault", shortAddr(state.walletId)],
      ["Router", shortAddr(routerId)],
      ["Auth", shield ? "Owner + ML-DSA-44" : "Owner Ed25519"],
    ],
    requirePasscode: shield || !state.ownerSecret,
    okLabel: "Allowlist Router",
  });
  let sigVal = S.xdr.ScVal.scvVoid();
  if (shield) {
    const pqSkHex = await resolvePqSecretKey(passcode);
    const msg = await walletMsg(state.walletId, ACT_SET_SWAP_ROUTER, BigInt(st.nonce), enc.encode(routerId), net.passphrase);
    sigVal = scBytes(ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES }));
  }
  const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_SWAP_ROUTER, enc.encode(routerId), "Connect Swap Router");
  const kp = await ownerKeypair(passcode);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_SWAP_ROUTER, enc.encode(routerId), sigVal, waVal)],
    "Connect Swap Router",
    net,
  );
  recordSessionTx("Connect Swap Router", hash);
  toast("✓ Swap router connected to Vault!");
  await refreshAll();
  await refreshSwapQuote();
}));

// 2. Undo Send Banner & Delay Config
function renderPendingSendBanner() {
  const banner = el("pending-send-banner");
  if (!banner) return;
  const p = !state.decoyMode && state.status?.pending_send ? state.pendingSend : null;
  banner.classList.toggle("hidden", !p);
  if (!p) return;
  const sym = Number(p.asset) === ASSET_PRIMARY ? "USDC" : "XLM";
  const amt = (Number(p.amount || 0) / 1e7).toFixed(2);
  const execAfter = Number(p.execute_after || state.status?.pending_send_after || 0);
  const left = Math.max(0, execAfter - Number(state.latestLedger || state.status?.ledger || 0));
  if (el("ps-summary")) el("ps-summary").textContent = `${amt} ${sym} → ${shortAddr(p.to)}`;
  if (el("ps-countdown")) el("ps-countdown").textContent = left > 0 ? `${left} ledgers (~${left * 5}s)` : "Ready";
  if (el("btn-ps-exec")) el("btn-ps-exec").disabled = left > 0;
}

el("btn-ps-undo")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  const p = state.pendingSend;
  if (!state.walletId || !p) throw new Error("No pending send to cancel.");
  await hydrateOwnerSecretSilently();
  const { passcode } = await authorizeTx({
    badge: "UNDO SEND",
    title: "Cancel Pending Send?",
    danger: true,
    rows: [
      ["Recipient", shortAddr(p.to)],
      ["Amount", `${(Number(p.amount || 0) / 1e7).toFixed(2)} ${Number(p.asset) === ASSET_PRIMARY ? "USDC" : "XLM"}`],
    ],
    requirePasscode: !state.ownerSecret,
    okLabel: "Cancel Pending Send",
  });
  const kp = await ownerKeypair(passcode);
  const cancelAuthOwner = S.xdr.ScVal.scvVec([S.xdr.ScVal.scvSymbol("Owner")]);
  const psId = S.nativeToScVal(BigInt(p.id || 1), { type: "u64" });
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("cancel_pending_send_by_id", psId, cancelAuthOwner)],
    "Undo Pending Send",
    net,
  );
  recordSessionTx("Undo Pending Send", hash);
  toast("✓ Pending send cancelled!");
  await refreshAll();
}));

el("btn-ps-exec")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  if (!state.walletId) throw new Error("No active Vault.");
  const p = state.pendingSend;
  if (!p) throw new Error("No pending send to execute.");
  await hydrateOwnerSecretSilently();
  const kp = await ownerKeypair();
  const psId = S.nativeToScVal(BigInt(p.id || 1), { type: "u64" });
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("execute_pending_send_by_id", psId)],
    "Execute Pending Send",
    net,
  );
  recordSessionTx("Execute Pending Send", hash);
  toast("✓ Pending send executed!");
  await refreshAll();
}));

el("btn-save-undo-delay")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  if (!state.walletId || !net.supportsQuantumVault) throw new Error("Activate a Quantum Vault first.");
  const delay = Number(el("cfg-undo-delay")?.value || 0);
  if (!Number.isInteger(delay) || delay < 0 || delay > MAX_UNDO_DELAY) {
    throw new Error(`Undo delay must be 0–${MAX_UNDO_DELAY} ledgers`);
  }
  const st = await simRead(S, state.walletId, "status", [], net);
  if (!isV45VaultStatus(st)) {
    throw new Error(te("v45_vault_required"));
  }
  const shield = Number(st.mode) === 1;
  const { passcode } = await authorizeTx({
    badge: "UNDO SEND DELAY",
    title: `Set Undo Delay: ${delay} Ledgers`,
    rows: [
      ["Delay", delay === 0 ? "Off (Instant)" : `${delay} ledgers (~${delay * 5}s)`],
      ["Auth", shield ? "Owner + ML-DSA-44" : "Owner Ed25519"],
    ],
    requirePasscode: shield || !state.ownerSecret,
    okLabel: "Save Undo Delay",
  });
  let sigVal = S.xdr.ScVal.scvVoid();
  if (shield) {
    const pqSkHex = await resolvePqSecretKey(passcode);
    const msg = await walletMsg(state.walletId, ACT_SET_UNDO_DELAY, BigInt(st.nonce), u32be(delay), net.passphrase);
    sigVal = scBytes(ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES }));
  }
  const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_UNDO_DELAY, u32be(delay), "Set Undo Delay");
  const kp = await ownerKeypair(passcode);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_UNDO_DELAY, u32be(delay), sigVal, waVal)],
    "Set Undo Delay",
    net,
  );
  recordSessionTx(`Undo Delay ${delay}`, hash);
  toast(`✓ Undo delay saved (${delay} ledgers)`);
  await refreshAll();
}));

// 3. Bell Legacy (Heirs & Encrypted ClaimKits)
async function renderLegacyView() {
  if (state.decoyMode) return;
  const net = activeNet();
  const st = state.status;
  const hasVault = Boolean(net.supportsQuantumVault && state.walletId && st);
  const shield = Boolean(hasVault && Number(st.mode) === 1);
  const canPq = Boolean(shield && !state.coldPqMode);
  const phaseNames = ["Active", "Veto", "Claimable", "Streaming"];
  const phaseIdx = hasVault ? Number(st.phase || 0) : 0;
  if (el("leg-phase-pill")) {
    el("leg-phase-pill").textContent = hasVault ? (phaseNames[phaseIdx] || "Active") : "OFF";
    el("leg-phase-pill").className = `row-badge ${phaseIdx > 0 ? "warn" : hasVault ? "on" : ""}`.trim();
  }
  const rootHex = hasVault ? statusBytesToHex(st.heir_root) : "";
  if (el("leg-root-short")) {
    el("leg-root-short").textContent = rootHex && !/^0+$/.test(rootHex) ? `${rootHex.slice(0, 8)}…${rootHex.slice(-6)}` : "No root";
  }
  if (el("leg-countdown")) {
    if (!hasVault) el("leg-countdown").textContent = "Activate a Quantum Vault on Testnet to configure Bell Legacy.";
    else {
      const due = Number(st.last_checkin || 0) + Number(st.period || 0);
      const left = Math.max(0, due - Number(st.ledger || 0));
      el("leg-countdown").textContent = `Check-in window: ${left.toLocaleString()} ledgers remaining · Gen #${Number(st.generation || 0)}`;
    }
  }
  if (el("btn-leg-checkin")) el("btn-leg-checkin").disabled = !hasVault || Boolean(st?.frozen);
  if (el("btn-leg-save-schedule")) el("btn-leg-save-schedule").disabled = !canPq || Boolean(st?.frozen);
  if (el("btn-leg-commit-root")) el("btn-leg-commit-root").disabled = !canPq || Boolean(st?.frozen) || !state.legacyDraft.length;
  if (el("btn-leg-export-kits")) el("btn-leg-export-kits").disabled = !hasVault || !state.legacyDraft.length;
  if (el("btn-leg-abort")) el("btn-leg-abort").disabled = !canPq || Boolean(st?.frozen) || phaseIdx === 0;

  const ul = el("leg-heir-list");
  if (!ul) return;
  ul.replaceChildren();
  if (!state.legacyDraft.length) {
    const li = document.createElement("li");
    const sp = document.createElement("span");
    sp.className = "muted";
    sp.textContent = "No heirs in draft yet.";
    li.appendChild(sp);
    ul.appendChild(li);
  } else {
    state.legacyDraft.forEach((h, idx) => {
      const li = document.createElement("li");
      const wrap = document.createElement("div");
      wrap.className = "v45-item-row full";
      const copy = document.createElement("div");
      copy.className = "v45-item-copy";
      const title = document.createElement("strong");
      title.textContent = `${h.label || "Heir"} · ${(h.share_bps / 100).toFixed(2)}%`;
      const sub = document.createElement("small");
      sub.className = "mono";
      sub.textContent = shortAddr(h.heir);
      copy.append(title, sub);
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "btn danger xs v45-btn-sm-pad";
      rm.textContent = "×";
      rm.addEventListener("click", async () => {
        state.legacyDraft.splice(idx, 1);
        await chrome.storage.local.set({ bellLegacyDraft: state.legacyDraft }).catch(() => {});
        renderLegacyView();
      });
      wrap.append(copy, rm);
      li.appendChild(wrap);
      ul.appendChild(li);
    });
  }
  const bpsEl = el("leg-bps-total");
  if (bpsEl) {
    const total = state.legacyDraft.reduce((s, h) => s + Number(h.share_bps || 0), 0);
    if (!state.legacyDraft.length) {
      bpsEl.textContent = "Total: 0 / 10,000 bps";
    } else {
      try {
        const tree = await computeMerkleTree(state.legacyDraft);
        bpsEl.textContent = `Total: ${total} / 10,000 bps · Root: ${tree.root.slice(0, 12)}…`;
      } catch (e) {
        bpsEl.textContent = `Total: ${total} / 10,000 bps (${e.message})`;
      }
    }
  }
}

el("btn-leg-add-heir")?.addEventListener("click", () => guard(async () => {
  const label = String(el("leg-heir-label")?.value || "").trim().slice(0, 40) || "Heir";
  const heir = String(el("leg-heir-addr")?.value || "").trim();
  const share_bps = Number(el("leg-heir-bps")?.value || 0);
  if (!/^G[A-Z2-7]{55}$/.test(heir)) throw new Error("Enter a valid heir G… address.");
  if (!Number.isInteger(share_bps) || share_bps < 1 || share_bps > 10_000) throw new Error("Share BPS must be 1–10000.");
  if (state.legacyDraft.some((h) => h.heir === heir)) throw new Error("Heir address already in draft.");
  const nextTotal = state.legacyDraft.reduce((s, h) => s + Number(h.share_bps || 0), 0) + share_bps;
  if (nextTotal > 10_000) throw new Error(`Total BPS would exceed 10,000 (${nextTotal}).`);
  state.legacyDraft.push({ label, heir, share_bps });
  await chrome.storage.local.set({ bellLegacyDraft: state.legacyDraft }).catch(() => {});
  if (el("leg-heir-label")) el("leg-heir-label").value = "";
  if (el("leg-heir-addr")) el("leg-heir-addr").value = "";
  renderLegacyView();
}));

el("btn-leg-checkin")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  await hydrateOwnerSecretSilently();
  const kp = await ownerKeypair();
  const { hash } = await submitSorobanTx(S, kp, [new S.Contract(state.walletId).call("check_in")], "Legacy Check-In", net);
  recordSessionTx("Legacy Check-In", hash);
  toast("✓ Inheritance check-in refreshed!");
  await refreshAll();
  renderLegacyView();
}));

el("btn-leg-save-schedule")?.addEventListener("click", () => guard(async () => {
  const preset = el("leg-preset")?.value || "standard";
  const map = {
    demo: [12, 12, 24],
    standard: [90 * 17280, 14 * 17280, 90 * 17280],
    long: [365 * 17280, 30 * 17280, 180 * 17280],
  };
  const [period, veto, drip] = map[preset] || map.standard;
  const net = activeNet();
  const S = sdk();
  const { passcode } = await authorizeTx({
    badge: "LEGACY SCHEDULE",
    title: `Set Schedule: ${preset}`,
    rows: [
      ["Period", `${period} ledgers`],
      ["Veto", `${veto} ledgers`],
      ["Drip", `${drip} ledgers`],
      ["Exit Cooldown", `${MIN_EXIT_COOLDOWN} ledgers`],
    ],
    requirePasscode: true,
    okLabel: "Sign & Save",
  });
  const st = await simRead(S, state.walletId, "status", [], net);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const payload = concatBytes(u32be(period), u32be(veto), u32be(drip), u32be(MIN_EXIT_COOLDOWN));
  const msg = await walletMsg(state.walletId, ACT_SET_SCHEDULE, BigInt(st.nonce), payload, net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_SCHEDULE, payload, "Set Legacy Schedule");
  const kp = await ownerKeypair(passcode);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_SCHEDULE, payload, scBytes(sig), waVal)],
    "Set Legacy Schedule",
    net,
  );
  recordSessionTx(`Set Legacy Schedule (${preset})`, hash);
  toast("✓ Legacy schedule updated!");
  await refreshAll();
  renderLegacyView();
}));

el("btn-leg-commit-root")?.addEventListener("click", () => guard(async () => {
  const tree = await computeMerkleTree(state.legacyDraft);
  const net = activeNet();
  const S = sdk();
  const { passcode } = await authorizeTx({
    badge: "COMMIT HEIR ROOT",
    title: "Commit Merkle Root On-Chain",
    rows: [
      ["Heirs", String(tree.heirs.length)],
      ["Total BPS", `${tree.totalBps} / 10,000`],
      ["Merkle Root", `${tree.root.slice(0, 14)}…`],
    ],
    requirePasscode: true,
    okLabel: "Sign ML-DSA-44",
  });
  const st = await simRead(S, state.walletId, "status", [], net);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const msg = await walletMsg(state.walletId, ACT_SET_ROOT, BigInt(st.nonce), tree.rootBytes, net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_ROOT, tree.rootBytes, "Commit Heir Root");
  const kp = await ownerKeypair(passcode);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_ROOT, tree.rootBytes, scBytes(sig), waVal)],
    "Commit Heir Root",
    net,
  );
  recordSessionTx("Commit Heir Root", hash);
  toast("✓ Merkle heir root committed on-chain!");
  await refreshAll();
  renderLegacyView();
}));

el("btn-leg-export-kits")?.addEventListener("click", () => guard(async () => {
  const pass = String(el("leg-kit-pass")?.value || "").trim();
  if (pass.length < 6) throw new Error("ClaimKit passphrase must be at least 6 characters.");
  if (!state.walletId) throw new Error("Activate a Quantum Vault first.");
  const tree = await computeMerkleTree(state.legacyDraft);
  const net = activeNet();
  const st = state.status || {};
  for (const h of tree.heirs) {
    const kit = {
      format: "bell-wallet-claimkit-v2",
      network: net.id,
      networkPassphrase: net.passphrase,
      rpc: net.rpc,
      walletId: state.walletId,
      root: tree.root,
      createdAt: new Date().toISOString(),
      schedule: {
        periodLedgers: Number(st.period || 90 * 17280),
        vetoLedgers: Number(st.veto_ledgers || 14 * 17280),
        dripLedgers: Number(st.drip_ledgers || 90 * 17280),
      },
      scope: "single-heir",
      heirs: [h],
    };
    const encBundle = await encryptClaimKit(kit, pass);
    const slug = (h.label || h.heir.slice(0, 6)).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20) || "heir";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(encBundle, null, 2)], { type: "application/json" }));
    a.download = `bell-legacy-${slug}-${tree.root.slice(0, 8)}.claimkit.json`;
    a.click();
  }
  if (el("leg-kit-pass")) el("leg-kit-pass").value = "";
  toast(`✓ Exported ${tree.heirs.length} encrypted ClaimKit file(s)!`);
}));

el("btn-leg-open-portal")?.addEventListener("click", () => {
  const base = `${API_BASE}/wallet/claim.html`;
  const url = state.walletId ? `${base}?vault=${encodeURIComponent(state.walletId)}` : base;
  chrome.tabs.create({ url });
});

el("btn-leg-abort")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  const { passcode } = await authorizeTx({
    badge: "ABORT INHERITANCE",
    title: "Abort Active Inheritance?",
    danger: true,
    rows: [["Vault", shortAddr(state.walletId)], ["Auth", "ML-DSA-44"]],
    requirePasscode: true,
    okLabel: "Abort Now",
  });
  const st = await simRead(S, state.walletId, "status", [], net);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const msg = await walletMsg(state.walletId, ACT_ABORT_INHERIT, BigInt(st.nonce), new Uint8Array(0), net.passphrase);
  const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
  const kp = await ownerKeypair(passcode);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [new S.Contract(state.walletId).call("abort_inheritance", scBytes(sig))],
    "Abort Inheritance",
    net,
  );
  recordSessionTx("Abort Inheritance", hash);
  toast("✓ Inheritance aborted!");
  await refreshAll();
  renderLegacyView();
}));

// 4. Safety: Duress PIN, Panic Freeze & Travel Mode
function renderSafetyView() {
  if (state.decoyMode) return;
  const net = activeNet();
  const st = state.status;
  const hasVault = Boolean(net.supportsQuantumVault && state.walletId && st);
  const shield = Boolean(hasVault && Number(st.mode) === 1);
  const frozen = Boolean(hasVault && st.frozen);
  const armed = Boolean(state.hasDuressSlot && (!hasVault || st.duress_key_set));
  if (el("stealth-state-pill")) {
    el("stealth-state-pill").textContent = armed ? "ARMED" : "OFF";
    el("stealth-state-pill").className = `row-badge ${armed ? "on" : ""}`.trim();
  }
  if (el("btn-save-stealth-pin")) el("btn-save-stealth-pin").disabled = !hasVault || frozen;
  if (el("btn-clear-stealth-pin")) el("btn-clear-stealth-pin").disabled = !state.hasDuressSlot || frozen;
  if (el("btn-trigger-duress-lock")) el("btn-trigger-duress-lock").disabled = !hasVault || frozen;
  if (el("btn-safety-panic")) el("btn-safety-panic").disabled = !hasVault || !shield || frozen;
  if (el("btn-safety-unfreeze")) el("btn-safety-unfreeze").disabled = !hasVault || !frozen || state.coldPqMode;

  const travelOn = Boolean(state.travelMode?.active);
  if (el("travel-state-pill")) {
    el("travel-state-pill").textContent = travelOn ? "ACTIVE" : "OFF";
    el("travel-state-pill").className = `row-badge ${travelOn ? "warn" : ""}`.trim();
  }
  if (el("btn-travel-toggle")) {
    el("btn-travel-toggle").textContent = te(travelOn ? "btn_travel_off" : "btn_travel_on");
    el("btn-travel-toggle").disabled = !hasVault || !shield || frozen || state.coldPqMode;
  }
}

el("btn-save-stealth-pin")?.addEventListener("click", () => guard(async () => {
  const duressPin = String(el("stealth-pin-in")?.value || "").trim();
  const duressConf = String(el("stealth-pin-confirm")?.value || "").trim();
  const decoyBalanceXlm = Number(el("stealth-decoy-bal")?.value ?? 12.5);
  if (duressPin.length < 6) throw new Error("Duress PIN must be at least 6 characters.");
  if (duressPin !== duressConf) throw new Error("Duress PINs do not match.");
  if (!state.walletId || !activeNet().supportsQuantumVault) throw new Error("Activate a Quantum Vault on Testnet first.");

  const net = activeNet();
  const S = sdk();
  const st = await simRead(S, state.walletId, "status", [], net);
  if (!isV45VaultStatus(st)) {
    throw new Error(te("v45_vault_required"));
  }
  const shield = Number(st.mode) === 1;
  const { passcode } = await authorizeTx({
    badge: "ARM DURESS PIN",
    title: "Set Up Duress Key & Decoy Slot",
    rows: [
      ["Vault", shortAddr(state.walletId)],
      ["Decoy Display", `${decoyBalanceXlm.toFixed(2)} XLM`],
      ["Key Funding", ">= 2 XLM to dedicated zero-privilege G_DURESS"],
    ],
    requirePasscode: true,
    forcePasscode: true,
    okLabel: "Fund & Arm Duress PIN",
  });
  if (duressPin === passcode) throw new Error("Duress PIN must differ from your primary passcode.");

  const decoyKp = S.Keypair.random();
  const duressKp = S.Keypair.random();
  const decoyPub = decoyKp.publicKey();
  const duressPub = duressKp.publicKey();
  if (decoyPub === duressPub || decoyPub === state.ownerPub || duressPub === state.ownerPub) {
    throw new Error("Key separation check failed — please retry.");
  }

  toast("Funding zero-privilege DuressKey on-chain…");
  const ownerKp = await ownerKeypair(passcode);
  if (net.id === "testnet") {
    await fundTestnetAccount(duressPub, net);
  } else {
    await submitClassicHorizonTx(
      S,
      ownerKp,
      [S.Operation.createAccount({ destination: duressPub, startingBalance: "2.0000000" })],
      "Fund DuressKey",
      net,
    );
  }
  const dBal = await getHorizonBalances(duressPub, net);
  if (!dBal.exists || dBal.xlm < 1.5) {
    throw new Error("DuressKey funding could not be verified on-chain (>= 1.5 XLM required).");
  }

  let sigVal = S.xdr.ScVal.scvVoid();
  if (shield) {
    const pqSkHex = await resolvePqSecretKey(passcode);
    const msg = await walletMsg(state.walletId, ACT_SET_DURESS_KEY, BigInt(st.nonce), enc.encode(duressPub), net.passphrase);
    sigVal = scBytes(ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES }));
  }
  const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_DURESS_KEY, enc.encode(duressPub), "Register Duress Key");
  await submitSorobanTx(
    S,
    ownerKp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_DURESS_KEY, enc.encode(duressPub), sigVal, waVal)],
    "Register Duress Key",
    net,
  );
  const stAfter = await simRead(S, state.walletId, "status", [], net);
  if (!stAfter?.duress_key_set) throw new Error("On-chain duress_key_set verification failed.");

  const { unlocked } = await unlockAccountSecretFromVault(passcode);
  const merged = mergeVaultAccounts(unlocked.snapshot.accounts, [activeAccountObj()]);
  const active = merged.find((a) => getAccountKey(a) === state.activeAccountKey) || activeAccountObj();
  await savePinVault(
    { accounts: merged, activeWalletId: active.walletId || "", activeAccountKey: getAccountKey(active), ...active },
    passcode,
    {
      duressPin,
      decoy: {
        kind: "bell-decoy-v1",
        decoyName: "Daily Wallet",
        decoyPub,
        decoyBalanceXlm,
        vaultId: state.walletId,
        duressPub,
        duressSecret: duressKp.secret(),
        network: net.id,
        watchdogAlert: true,
      },
    },
  );
  state.hasDuressSlot = true;
  if (el("stealth-pin-in")) el("stealth-pin-in").value = "";
  if (el("stealth-pin-confirm")) el("stealth-pin-confirm").value = "";
  toast("✓ Duress PIN armed & verified on-chain!");
  await refreshAll();
  renderSafetyView();
}));

el("btn-clear-stealth-pin")?.addEventListener("click", () => guard(async () => {
  const { passcode } = await authorizeTx({
    badge: "REMOVE DURESS PIN",
    title: "Disarm Duress PIN?",
    danger: true,
    rows: [["Vault", shortAddr(state.walletId)]],
    requirePasscode: true,
    okLabel: "Disarm & Remove",
  });
  const net = activeNet();
  const S = sdk();
  if (state.walletId && net.supportsQuantumVault && state.status?.duress_key_set && !state.status?.frozen) {
    const st = await simRead(S, state.walletId, "status", [], net);
    const shield = Number(st.mode) === 1;
    let sigVal = S.xdr.ScVal.scvVoid();
    if (shield) {
      const pqSkHex = await resolvePqSecretKey(passcode);
      const msg = await walletMsg(state.walletId, ACT_SET_DURESS_KEY, BigInt(st.nonce), new Uint8Array(0), net.passphrase);
      sigVal = scBytes(ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES }));
    }
    const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_DURESS_KEY, new Uint8Array(0), "Clear Duress Key");
    const kp = await ownerKeypair(passcode);
    await submitSorobanTx(
      S,
      kp,
      [buildAdminExecCall(S, state.walletId, ACT_SET_DURESS_KEY, new Uint8Array(0), sigVal, waVal)],
      "Clear Duress Key",
      net,
    );
  }
  const { unlocked } = await unlockAccountSecretFromVault(passcode);
  const merged = mergeVaultAccounts(unlocked.snapshot.accounts, [activeAccountObj()]);
  const active = merged.find((a) => getAccountKey(a) === state.activeAccountKey) || activeAccountObj();
  await savePinVault(
    { accounts: merged, activeWalletId: active.walletId || "", activeAccountKey: getAccountKey(active), ...active },
    passcode,
    null,
    { clearDuress: true },
  );
  state.hasDuressSlot = false;
  toast("✓ Duress PIN removed");
  await refreshAll();
  renderSafetyView();
}));

el("btn-trigger-duress-lock")?.addEventListener("click", () => guard(async () => {
  const { passcode } = await authorizeTx({
    badge: "DURESS LOCK",
    title: "Trigger Duress Lock Now?",
    danger: true,
    rows: [["Effect", "Freezes Vault, clears pending sends & emits DuressAlert"]],
    requirePasscode: false,
    okLabel: "Lock Now",
  });
  const net = activeNet();
  const S = sdk();
  const kp = await ownerKeypair(passcode);
  const { hash } = await submitSorobanTx(S, kp, [new S.Contract(state.walletId).call("duress_lock")], "Duress Lock", net);
  recordSessionTx("Duress Lock", hash);
  toast("✓ Duress lock triggered!");
  await refreshAll();
  renderSafetyView();
}));

el("btn-safety-panic")?.addEventListener("click", () => el("btn-panic")?.click());
el("btn-safety-unfreeze")?.addEventListener("click", () => el("btn-unfreeze")?.click());

el("btn-travel-toggle")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  if (!state.walletId || !state.status || Number(state.status.mode) !== 1) {
    throw new Error("Travel Mode requires an active Shielded Vault.");
  }
  const active = Boolean(state.travelMode?.active);
  const { passcode } = await authorizeTx({
    badge: active ? "EXIT TRAVEL MODE" : "TRAVEL MODE",
    title: active ? "Restore Normal Vault Caps" : "Activate Travel Mode",
    rows: [
      ["Vault", shortAddr(state.walletId)],
      ["Action", active ? "Restore pre-travel caps & undo delay" : "Lower daily caps & set undo delay (12 ledgers)"],
    ],
    requirePasscode: true,
    okLabel: active ? "Restore Caps" : "Activate Travel Mode",
  });
  const kp = await ownerKeypair(passcode);
  const pqSkHex = await resolvePqSecretKey(passcode);
  const c = new S.Contract(state.walletId);

  const setCap = async (assetId, dailyStroops, untrustedStroops) => {
    const st = await simRead(S, state.walletId, "status", [], net);
    const payload = concatBytes(u32be(assetId), i128be(dailyStroops), i128be(untrustedStroops));
    const msg = await walletMsg(state.walletId, ACT_SET_ASSET_LIMIT, BigInt(st.nonce), payload, net.passphrase);
    const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
    const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_ASSET_LIMIT, payload, "Travel Cap");
    await submitSorobanTx(S, kp, [buildAdminExecCall(S, state.walletId, ACT_SET_ASSET_LIMIT, payload, scBytes(sig), waVal)], "Travel Cap", net);
  };
  const setDelay = async (delay) => {
    const st = await simRead(S, state.walletId, "status", [], net);
    const msg = await walletMsg(state.walletId, ACT_SET_UNDO_DELAY, BigInt(st.nonce), u32be(delay), net.passphrase);
    const sig = ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES });
    const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_UNDO_DELAY, u32be(delay), "Travel Undo Delay");
    await submitSorobanTx(S, kp, [buildAdminExecCall(S, state.walletId, ACT_SET_UNDO_DELAY, u32be(delay), scBytes(sig), waVal)], "Travel Undo Delay", net);
  };

  if (!active) {
    const xlmLimit = state.assetLimits[ASSET_XLM] || { daily: 25, untrusted: 5 };
    const usdcLimit = state.assetLimits[ASSET_PRIMARY] || { daily: 10, untrusted: 2 };
    const preTravelCaps = {
      xlmDaily: String(Math.round(xlmLimit.daily * 1e7)),
      xlmUntrusted: String(Math.round(xlmLimit.untrusted * 1e7)),
      usdcDaily: String(Math.round(usdcLimit.daily * 1e7)),
      usdcUntrusted: String(Math.round(usdcLimit.untrusted * 1e7)),
      undoDelay: Number(state.status.undo_delay || 0),
    };
    const tXlm = BigInt(Math.max(0, Math.round(Number(el("travel-xlm-cap")?.value || 5) * 1e7)));
    const tUsdc = BigInt(Math.max(0, Math.round(Number(el("travel-usdc-cap")?.value || 2) * 1e7)));
    const tXlmUnt = tXlm / 5n;
    const preUsdc = BigInt(preTravelCaps.usdcDaily || "0");
    const appliedUsdc = preUsdc > 0n ? (tUsdc < preUsdc ? tUsdc : preUsdc) : 0n;
    const appliedUsdcUnt = appliedUsdc / 5n;
    await setCap(ASSET_XLM, tXlm, tXlmUnt);
    if (preUsdc > 0n) await setCap(ASSET_PRIMARY, appliedUsdc, appliedUsdcUnt);
    await setDelay(12);
    state.travelMode = {
      active: true,
      walletId: state.walletId,
      activatedAt: new Date().toISOString(),
      preset: "strict",
      hideVaultOnHome: Boolean(el("travel-hide-vault")?.checked),
      preTravelCaps,
      travelCaps: { xlmDaily: tXlm.toString(), xlmUntrusted: tXlmUnt.toString(), usdcDaily: appliedUsdc.toString(), usdcUntrusted: appliedUsdcUnt.toString(), undoDelay: 12 },
    };
    await chrome.storage.local.set({ bellTravelMode: state.travelMode });
    toast("✓ Travel Mode activated!");
  } else {
    const prev = state.travelMode.preTravelCaps || {};
    await setCap(ASSET_XLM, BigInt(prev.xlmDaily || "250000000"), BigInt(prev.xlmUntrusted || "50000000"));
    if (BigInt(prev.usdcDaily || "0") > 0n || BigInt(state.travelMode?.travelCaps?.usdcDaily || "0") > 0n) {
      await setCap(ASSET_PRIMARY, BigInt(prev.usdcDaily || "0"), BigInt(prev.usdcUntrusted || "0"));
    }
    await setDelay(Number(prev.undoDelay || 0));
    state.travelMode = { ...state.travelMode, active: false };
    await chrome.storage.local.set({ bellTravelMode: state.travelMode });
    toast("✓ Normal Vault caps restored!");
  }
  await refreshAll();
  renderSafetyView();
}));

// 5. Agent Sub-Cards (x402 + MCP)
function buildAgentMcpJson(includeSecret = false) {
  const created = state.lastCreatedAgent || {};
  const net = activeNet();
  const envObj = {
    BELL_WALLET_ID: created.walletId || state.walletId || "",
    BELL_AGENT_SECRET: includeSecret && created.secret ? created.secret : "<PASTE_AGENT_SECRET_HERE>",
    BELL_NETWORK: net.id,
    BELL_RPC_URL: net.rpc,
    BELL_AGENT_MAX_PAY_XLM: String(created.limitXlm ?? el("ag-limit")?.value ?? "2.0"),
  };
  if (Array.isArray(created.merchants) && created.merchants.length) {
    envObj.BELL_AGENT_ALLOWED_MERCHANTS = created.merchants.join(",");
  }
  return JSON.stringify({
    mcpServers: {
      "bell-agent-wallet": {
        command: "node",
        args: ["packages/bell-agent-mcp/src/mcp-server.mjs"],
        env: envObj,
      },
    },
  }, null, 2);
}

function renderAgentsView() {
  if (state.decoyMode) return;
  const net = activeNet();
  const st = state.status;
  const hasVault = Boolean(net.supportsQuantumVault && state.walletId && st);
  const shield = Boolean(hasVault && Number(st.mode) === 1);
  if (el("btn-ag-create")) el("btn-ag-create").disabled = !hasVault || Boolean(st?.frozen) || (shield && state.coldPqMode);

  const ul = el("ag-list");
  if (!ul) return;
  ul.replaceChildren();
  const list = state.agentSubcards.filter((a) => !state.walletId || !a.walletId || a.walletId === state.walletId);
  if (!list.length) {
    const li = document.createElement("li");
    const sp = document.createElement("span");
    sp.className = "muted";
    sp.textContent = "No agent sub-cards issued yet.";
    li.appendChild(sp);
    ul.appendChild(li);
    return;
  }
  for (const ag of list) {
    const li = document.createElement("li");
    const row = document.createElement("div");
    row.className = "v45-item-row full";
    const copy = document.createElement("div");
    copy.className = "v45-item-copy";
    const title = document.createElement("strong");
    title.textContent = `${ag.label || "Agent"} · ${ag.limitXlm} XLM`;
    const sub = document.createElement("small");
    sub.className = "mono";
    sub.textContent = `${shortAddr(ag.agentPub)} · ${ag.windowLedgers} ledgers`;
    copy.append(title, sub);
    const rev = document.createElement("button");
    rev.type = "button";
    rev.className = "btn danger xs v45-btn-sm-pad";
    rev.textContent = te("ag_revoke_btn");
    rev.addEventListener("click", () => guard(async () => {
      const { passcode } = await authorizeTx({
        badge: "REVOKE SUB-CARD",
        title: `Revoke ${ag.label || "Agent"}?`,
        danger: true,
        rows: [["Agent", shortAddr(ag.agentPub)]],
        requirePasscode: false,
        okLabel: "Revoke On-Chain",
      });
      const S = sdk();
      const kp = await ownerKeypair(passcode);
      const { hash } = await submitSorobanTx(
        S,
        kp,
        [new S.Contract(state.walletId).call("revoke_subcard", scAddr(ag.agentPub))],
        "Revoke Sub-Card",
        net,
      );
      recordSessionTx(`Revoke Sub-Card (${ag.label})`, hash);
      state.agentSubcards = state.agentSubcards.filter((x) => x.agentPub !== ag.agentPub);
      await chrome.storage.local.set({ bellAgentSubcards: state.agentSubcards }).catch(() => {});
      toast("✓ Agent Sub-Card revoked on-chain!");
      renderAgentsView();
    }));
    row.append(copy, rev);
    li.appendChild(row);
    ul.appendChild(li);
  }
}

el("btn-ag-create")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  if (!state.walletId || !net.supportsQuantumVault) throw new Error("Activate a Quantum Vault on Testnet first.");
  const label = String(el("ag-label")?.value || "").trim().slice(0, 32) || "AI Agent";
  const limitXlm = Number(el("ag-limit")?.value || 2);
  const windowLedgers = Number(el("ag-window")?.value || 17280);
  if (!Number.isFinite(limitXlm) || limitXlm <= 0) throw new Error("Sub-card limit must be > 0.");
  const merchantsRaw = String(el("ag-merchants")?.value || "").trim();
  const merchants = merchantsRaw
    ? merchantsRaw.split(",").map((s) => s.trim()).filter((s) => /^[GC][A-Z2-7]{55}$/.test(s))
    : [];
  const limitStroops = BigInt(Math.round(limitXlm * 1e7));
  const st = await simRead(S, state.walletId, "status", [], net);
  const shield = Number(st.mode) === 1;
  const untrustedXlm = Number(state.assetLimits[ASSET_XLM]?.untrusted || 0);
  const overUntrusted = shield && untrustedXlm > 0 && limitXlm > untrustedXlm;

  const { passcode } = await authorizeTx({
    badge: "CREATE AGENT SUB-CARD",
    title: `Issue Sub-Card: ${label}`,
    rows: [
      ["Limit", `${limitXlm} XLM / ${windowLedgers} ledgers`],
      ["Merchants", merchants.length ? `${merchants.length} allowlisted` : "Any (within caps)"],
      ...(overUntrusted ? [["WARNING", `Limit > untrusted cap (${untrustedXlm} XLM)`]] : []),
    ],
    requirePasscode: shield || !state.ownerSecret,
    policyTitle: overUntrusted ? "Exceeds Unknown-Recipient Cap" : "Scoped Agent Key",
    policyDesc: overUntrusted
      ? "subcard_pay enforces untrusted_limit in Shield mode. Keep per-call spends <= untrusted_limit or trust merchants."
      : "Generates a fresh random Ed25519 key strictly scoped to this Sub-Card.",
    okLabel: "Issue Sub-Card",
  });

  const agentKp = S.Keypair.random();
  const agentPub = agentKp.publicKey();
  const recBytes = merchants.map((m) => concatBytes(u16be(m.length), enc.encode(m)));
  const payload = concatBytes(
    u16be(agentPub.length),
    enc.encode(agentPub),
    i128be(limitStroops),
    u32be(windowLedgers),
    new Uint8Array([1]),
    u16be(merchants.length),
    ...recBytes,
  );
  let sigVal = S.xdr.ScVal.scvVoid();
  if (shield) {
    const pqSkHex = await resolvePqSecretKey(passcode);
    const msg = await walletMsg(state.walletId, ACT_SET_SUBCARD, BigInt(st.nonce), payload, net.passphrase);
    sigVal = scBytes(ml_dsa44.sign(msg, fromHex(pqSkHex), { context: CONTEXT_BYTES }));
  }
  const waVal = await requestAdminPasskeyProof(S, st, ACT_SET_SUBCARD, payload, `Create Sub-Card ${label}`);
  const recipientsVal = S.xdr.ScVal.scvVec(merchants.map((m) => scAddr(m)));
  const kp = await ownerKeypair(passcode);
  const { hash } = await submitSorobanTx(
    S,
    kp,
    [buildAdminExecCall(S, state.walletId, ACT_SET_SUBCARD, payload, sigVal, waVal)],
    `Create Sub-Card ${label}`,
    net,
  );
  recordSessionTx(`Create Sub-Card (${label})`, hash);

  // Persist ONLY public metadata — NEVER agentSecret!
  state.agentSubcards.unshift({
    label,
    agentPub,
    limitXlm,
    windowLedgers,
    merchants,
    createdAt: new Date().toISOString(),
    walletId: state.walletId,
  });
  await chrome.storage.local.set({ bellAgentSubcards: state.agentSubcards }).catch(() => {});

  state.lastCreatedAgent = { pub: agentPub, secret: agentKp.secret(), limitXlm, merchants, walletId: state.walletId };
  if (el("ag-pub-out")) el("ag-pub-out").textContent = agentPub;
  if (el("ag-secret-out")) el("ag-secret-out").textContent = agentKp.secret();
  if (el("ag-mcp-include-sec")) el("ag-mcp-include-sec").checked = false;
  el("ag-created-card")?.classList.remove("hidden");
  toast("✓ Agent Sub-Card created on-chain!");
  renderAgentsView();
}));

el("btn-ag-copy-sec")?.addEventListener("click", async () => {
  if (!state.lastCreatedAgent?.secret) return;
  await navigator.clipboard.writeText(state.lastCreatedAgent.secret);
  toast("Copied agent secret (store securely!)");
});

el("btn-ag-copy-mcp")?.addEventListener("click", async () => {
  const include = Boolean(el("ag-mcp-include-sec")?.checked);
  await navigator.clipboard.writeText(buildAgentMcpJson(include));
  toast(include ? "Copied MCP JSON with agent secret!" : "Copied MCP JSON (secret placeholder)");
});

// ---------- Vault OS v1.0 Plugin Manager ----------
const VOS_MAP_KEY = "bell_ext_vos_map";
const vosUi = {
  inspectingDemo: false,
  personalId: "",
  status: null,
  modules: [],
  pending: [],
  catalog: [],
  customManifest: null,
  customAddr: "",
};

async function loadPersonalVaultOsId(ownerPub) {
  if (!ownerPub) return "";
  try {
    const got = await chrome.storage.local.get([VOS_MAP_KEY]);
    const map = got?.[VOS_MAP_KEY] && typeof got[VOS_MAP_KEY] === "object" ? got[VOS_MAP_KEY] : {};
    return String(map[ownerPub] || "");
  } catch {
    return "";
  }
}

async function savePersonalVaultOsId(ownerPub, kernelId) {
  if (!ownerPub || !kernelId) return;
  try {
    const got = await chrome.storage.local.get([VOS_MAP_KEY]);
    const map = got?.[VOS_MAP_KEY] && typeof got[VOS_MAP_KEY] === "object" ? got[VOS_MAP_KEY] : {};
    map[ownerPub] = kernelId;
    await chrome.storage.local.set({ [VOS_MAP_KEY]: map });
  } catch {}
}

function getActiveVosTargetId() {
  const demoId = WALLET_CONFIG.vaultOs?.kernelId || "";
  if (vosUi.inspectingDemo) return demoId;
  return vosUi.personalId || demoId;
}

function isOwnedVos(statusObj) {
  return Boolean(statusObj && state.ownerPub && String(statusObj.owner || "") === String(state.ownerPub));
}

function makeVosCapChips(mask) {
  const wrap = document.createElement("div");
  wrap.className = "vos-caps";
  const info = vosDescribeCapabilities(mask, getExtLang());
  for (const item of info.items) {
    const chip = document.createElement("span");
    chip.className = `vos-cap-chip is-${item.risk}`;
    chip.textContent = `${item.key} · ${item.label}`;
    wrap.appendChild(chip);
  }
  return wrap;
}

function auditTierLabel(tier) {
  const t = Number(tier);
  if (t === VOS_AUDIT_TIER.AUDITED) return { txt: "AUDITED", cls: "is-audited" };
  if (t === VOS_AUDIT_TIER.VERIFIED) return { txt: "VERIFIED", cls: "is-verified" };
  if (t === VOS_AUDIT_TIER.REVOKED) return { txt: "REVOKED", cls: "is-revoked" };
  return { txt: "COMMUNITY", cls: "" };
}

async function signVosIfPq(kernelId, action, payload, statusObj) {
  if (!statusObj?.pq_enabled) return { sig: null, passcode: "" };
  const { passcode } = await authorizeTx({
    badge: "VAULT OS · ML-DSA-44",
    title: "Authorize Plugin Action",
    rows: [["Vault OS", shortAddr(kernelId)], ["Nonce", String(statusObj.nonce ?? 0)]],
    requirePasscode: true,
    policyTitle: "Post-Quantum Governance Signature",
    policyDesc: "Signs this Vault OS governance action with your ML-DSA-44 key.",
    okLabel: "Sign & Execute",
  });
  const pqSkHex = await resolvePqSecretKey(passcode);
  const net = activeNet();
  const sig = await buildVaultOsPqSig(
    ml_dsa44,
    fromHex(pqSkHex),
    net.passphrase,
    kernelId,
    action,
    BigInt(statusObj.nonce ?? 0),
    payload,
  );
  return { sig, passcode };
}

function buildVosInstallPayload(moduleId, caps, cfgBytes) {
  return concatBytes(enc.encode(moduleId), u32be(caps), cfgBytes || new Uint8Array(0));
}

async function renderVaultOsView() {
  const net = activeNet();
  const S = sdk();
  const isTestnet = Boolean(net.supportsQuantumVault);
  el("vos-mainnet-banner")?.classList.toggle("hidden", isTestnet);
  if (el("btn-vos-deploy")) el("btn-vos-deploy").disabled = !isTestnet || !state.ownerPub;
  if (el("btn-vos-use-demo")) el("btn-vos-use-demo").disabled = !isTestnet || !WALLET_CONFIG.vaultOs?.kernelId;
  if (el("btn-vos-inspect-custom")) el("btn-vos-inspect-custom").disabled = !isTestnet;

  const canWatcher = el("vos-can-watcher");
  if (canWatcher && !canWatcher.value && state.ownerPub) canWatcher.value = state.ownerPub;

  const instList = el("vos-installed-list");
  const catList = el("vos-catalog-list");
  const pendList = el("vos-pending-list");
  if (!isTestnet) {
    if (el("vos-kernel-id")) el("vos-kernel-id").textContent = "Testnet Preview";
    if (el("vos-status-badge")) el("vos-status-badge").textContent = "OFF";
    if (el("vos-kernel-sub")) el("vos-kernel-sub").textContent = "Protocol 30 required";
    if (el("btn-vos-deposit")) el("btn-vos-deposit").disabled = true;
    if (el("btn-vos-set-cap")) el("btn-vos-set-cap").disabled = true;
    if (el("btn-vos-kill-agent")) el("btn-vos-kill-agent").disabled = true;
    if (el("btn-vos-install-custom")) el("btn-vos-install-custom").disabled = true;
    if (instList) instList.replaceChildren();
    if (catList) catList.replaceChildren();
    el("vos-pending-card")?.classList.add("hidden");
    return;
  }

  vosUi.personalId = await loadPersonalVaultOsId(state.ownerPub);
  const targetId = getActiveVosTargetId();
  const registryId = WALLET_CONFIG.vaultOs?.registryId || "";

  if (el("btn-vos-use-demo")) {
    el("btn-vos-use-demo").textContent = vosUi.personalId
      ? (vosUi.inspectingDemo ? "Switch to My Vault OS" : te("vos_btn_demo"))
      : te("vos_btn_demo");
  }

  if (targetId && el("vos-kernel-id")) {
    el("vos-kernel-id").textContent = shortAddr(targetId);
  } else if (el("vos-kernel-id")) {
    el("vos-kernel-id").textContent = "Not deployed";
  }

  let st = null;
  let mods = [];
  let pending = [];
  let catalog = [];
  try {
    if (targetId) {
      [st, mods, pending] = await Promise.all([
        readVaultOsStatus(S, targetId, net.id),
        readVaultOsModules(S, targetId, net.id),
        readVaultOsPending(S, targetId, net.id),
      ]);
    }
    if (registryId) {
      catalog = await readRegistryModules(S, registryId, net.id);
    }
  } catch (err) {
    toast(`Vault OS RPC: ${err?.message || "unavailable"}`);
  }
  vosUi.status = st;
  vosUi.modules = mods;
  vosUi.pending = pending;
  vosUi.catalog = catalog;

  const owned = isOwnedVos(st);
  if (el("btn-vos-deposit")) el("btn-vos-deposit").disabled = !owned;
  if (el("btn-vos-set-cap")) el("btn-vos-set-cap").disabled = !owned;
  if (el("btn-vos-kill-agent")) el("btn-vos-kill-agent").disabled = !owned;
  if (el("btn-vos-install-custom")) el("btn-vos-install-custom").disabled = !owned || !vosUi.customManifest;
  const badge = el("vos-status-badge");
  const sub = el("vos-kernel-sub");
  if (st) {
    if (badge) {
      badge.textContent = st.frozen ? "FROZEN" : (st.pq_enabled ? "PQ ACTIVE" : "ACTIVE");
      badge.className = `row-badge${st.frozen ? " off" : " on"}`;
    }
    if (sub) {
      const label = targetId === WALLET_CONFIG.vaultOs?.kernelId ? "Testnet Demo" : "My Kernel";
      sub.textContent = `${label} · Schema v${st.schema_version} · Nonce ${st.nonce}${st.require_registry ? " · Registry-gated" : ""}`;
    }
    el("btn-vos-unfreeze")?.classList.toggle("hidden", !(st.frozen && owned));
  } else {
    if (badge) {
      badge.textContent = "IDLE";
      badge.className = "row-badge";
    }
    if (sub) sub.textContent = "Deploy a personal Vault OS kernel or inspect the live Testnet demo.";
    el("btn-vos-unfreeze")?.classList.add("hidden");
  }
  el("vos-readonly-note")?.classList.toggle("hidden", !st || owned);
  if (el("vos-mod-count")) el("vos-mod-count").textContent = String(mods.length);

  // Render installed plugins
  if (instList) {
    instList.replaceChildren();
    if (!mods.length) {
      const li = document.createElement("li");
      li.className = "list-item muted";
      li.textContent = te("vos_empty_installed");
      instList.appendChild(li);
    } else {
      for (const m of mods) {
        const li = document.createElement("li");
        li.className = "list-item vos-item";
        const top = document.createElement("div");
        top.className = "row-between";
        const title = document.createElement("strong");
        title.textContent = `${String(m.id || "plugin")} v${Number(m.version || 1)}`;
        const statePill = document.createElement("span");
        statePill.className = `row-badge${m.enabled ? " on" : ""}`;
        statePill.textContent = m.enabled ? "ON" : "PAUSED";
        top.append(title, statePill);

        const addrLine = document.createElement("div");
        addrLine.className = "mono list-sub";
        addrLine.textContent = shortAddr(String(m.addr || ""));

        li.append(top, addrLine, makeVosCapChips(Number(m.granted_caps || 0)));

        if (owned) {
          const actions = document.createElement("div");
          actions.className = "vos-mod-actions";

          const btnTog = document.createElement("button");
          btnTog.type = "button";
          btnTog.className = "btn secondary xs";
          btnTog.textContent = m.enabled ? te("vos_btn_pause") : te("vos_btn_resume");
          btnTog.addEventListener("click", () => guard(async () => {
            const nextEn = !m.enabled;
            const modAddr = String(m.addr);
            const payload = concatBytes(enc.encode(modAddr), new Uint8Array([nextEn ? 1 : 0]));
            const { sig, passcode } = nextEn ? await signVosIfPq(targetId, VOS_ACT.SET_MOD_ENABLED, payload, vosUi.status) : { sig: null, passcode: "" };
            const kp = await ownerKeypair(passcode);
            await setVaultOsModuleEnabled(S, kp.secret(), targetId, modAddr, nextEn, sig, net.id);
            toast(nextEn ? "Plugin resumed" : "Plugin paused");
            await renderVaultOsView();
          }));

          const btnRm = document.createElement("button");
          btnRm.type = "button";
          btnRm.className = "btn ghost xs";
          btnRm.textContent = te("vos_btn_uninstall");
          btnRm.addEventListener("click", () => guard(async () => {
            const modAddr = String(m.addr);
            const payload = concatBytes(enc.encode(modAddr), new Uint8Array([0]));
            const { sig, passcode } = await signVosIfPq(targetId, VOS_ACT.UNINSTALL_MOD, payload, vosUi.status);
            const kp = await ownerKeypair(passcode);
            await uninstallVaultOsModule(S, kp.secret(), targetId, modAddr, false, sig, net.id);
            toast("Plugin uninstalled");
            await renderVaultOsView();
          }));

          const btnEmg = document.createElement("button");
          btnEmg.type = "button";
          btnEmg.className = "btn danger xs";
          btnEmg.textContent = te("vos_btn_emergency");
          btnEmg.addEventListener("click", () => guard(async () => {
            const modAddr = String(m.addr);
            const payload = concatBytes(enc.encode(modAddr), new Uint8Array([1]));
            const { sig, passcode } = await signVosIfPq(targetId, VOS_ACT.UNINSTALL_MOD, payload, vosUi.status);
            const kp = await ownerKeypair(passcode);
            await uninstallVaultOsModule(S, kp.secret(), targetId, modAddr, true, sig, net.id);
            toast("Plugin force-removed");
            await renderVaultOsView();
          }));

          actions.append(btnTog, btnRm, btnEmg);
          li.appendChild(actions);
        }
        instList.appendChild(li);
      }
    }
  }

  // Render pending cooldown queue
  el("vos-pending-card")?.classList.toggle("hidden", pending.length === 0);
  if (pendList && pending.length > 0) {
    pendList.replaceChildren();
    for (const p of pending) {
      const li = document.createElement("li");
      li.className = "list-item vos-item";
      const top = document.createElement("div");
      top.className = "row-between";
      const ttl = document.createElement("strong");
      ttl.textContent = `#${p.id} · ${(Number(p.amount) / 1e7).toFixed(2)} units`;
      const meta = document.createElement("span");
      meta.className = "mono list-sub";
      meta.textContent = `≥ ledger ${p.execute_after}`;
      top.append(ttl, meta);

      const rec = document.createElement("div");
      rec.className = "mono list-sub";
      rec.textContent = `→ ${shortAddr(String(p.recipient || ""))}`;
      li.append(top, rec);

      if (owned) {
        const row = document.createElement("div");
        row.className = "vos-mod-actions";
        const btnCancel = document.createElement("button");
        btnCancel.type = "button";
        btnCancel.className = "btn danger xs";
        btnCancel.textContent = te("vos_btn_cancel");
        btnCancel.addEventListener("click", () => guard(async () => {
          const kp = await ownerKeypair("");
          await cancelVaultOsPending(S, kp.secret(), targetId, p.id, null, net.id);
          toast("Pending action cancelled");
          await renderVaultOsView();
        }));
        const btnExec = document.createElement("button");
        btnExec.type = "button";
        btnExec.className = "btn secondary xs";
        btnExec.textContent = te("vos_btn_execute");
        btnExec.addEventListener("click", () => guard(async () => {
          const kp = await ownerKeypair("");
          await executeVaultOsPending(S, kp.secret(), targetId, p.id, net.id);
          toast("Pending action executed");
          await renderVaultOsView();
        }));
        row.append(btnCancel, btnExec);
        li.appendChild(row);
      }
      pendList.appendChild(li);
    }
  }

  // Render on-chain registry catalog
  if (catList) {
    catList.replaceChildren();
    if (!catalog.length) {
      const li = document.createElement("li");
      li.className = "list-item muted";
      li.textContent = te("vos_empty_catalog");
      catList.appendChild(li);
    } else {
      const installedSet = new Set(mods.map((m) => String(m.addr)));
      for (const entry of catalog) {
        const modAddr = String(entry.module || "");
        const modId = String(entry.id || "plugin");
        const li = document.createElement("li");
        li.className = "list-item vos-item";
        const top = document.createElement("div");
        top.className = "row-between";
        const ttl = document.createElement("strong");
        ttl.textContent = `${modId} v${Number(entry.version || 1)}`;
        const tierMeta = auditTierLabel(entry.audit_tier);
        const pill = document.createElement("span");
        pill.className = `vos-audit-pill ${tierMeta.cls}`;
        pill.textContent = tierMeta.txt;
        top.append(ttl, pill);

        const addrLine = document.createElement("div");
        addrLine.className = "mono list-sub";
        addrLine.textContent = shortAddr(modAddr);
        li.append(top, addrLine, makeVosCapChips(Number(entry.requested_caps || 0)));

        const row = document.createElement("div");
        row.className = "vos-mod-actions";
        const btnInst = document.createElement("button");
        btnInst.type = "button";
        btnInst.className = "btn primary xs";
        const already = installedSet.has(modAddr);
        const revoked = Number(entry.audit_tier) === VOS_AUDIT_TIER.REVOKED;
        btnInst.disabled = !owned || already || revoked;
        btnInst.textContent = already ? "Installed" : (revoked ? "Revoked" : te("vos_btn_install"));
        btnInst.addEventListener("click", () => guard(async () => {
          let cfg = new Uint8Array(0);
          if (modId === "adaptive") {
            const soft = BigInt(Math.round(Number(el("vos-ad-soft")?.value || 5) * 1e7));
            const hard = BigInt(Math.round(Number(el("vos-ad-hard")?.value || 15) * 1e7));
            const cool = Number(el("vos-ad-cool")?.value || 6);
            cfg = encodeAdaptivePolicyConfig({ softLimitStroops: soft, hardLimitStroops: hard, cooldownLedgers: cool });
          } else if (modId === "canary") {
            const watcher = String(el("vos-can-watcher")?.value || state.ownerPub || "").trim();
            cfg = encodeCanaryConfig(watcher);
          } else if (modId === "velocity") {
            const maxTxCount = Number(el("vos-vel-maxtx")?.value || 10);
            const maxVolumeStroops = BigInt(Math.round(Number(el("vos-vel-maxvol")?.value || 500) * 1e7));
            cfg = encodeVelocityConfig({ windowLedgers: 17280, maxTxCount, maxVolumeStroops, cooldownLedgers: 360 });
          } else if (modId === "x402escrow") {
            const maxPerTxStroops = BigInt(Math.round(Number(el("vos-esc-maxtx")?.value || 10) * 1e7));
            const disputeWindow = Number(el("vos-esc-dispute")?.value || 60);
            cfg = encodeAgentEscrowConfig({ maxPerTxStroops, disputeWindow });
          } else if (modId === "gassponsor") {
            const maxFeeStroops = BigInt(Math.round(Number(el("vos-gas-max")?.value || 1) * 1e7));
            cfg = encodeGasSponsorConfig(net.nativeSac, maxFeeStroops);
          } else if (modId === "moneypipes") {
            cfg = encodeMoneyPipesConfig({ minIntervalLedgers: 12 });
          } else if (modId === "socialrec") {
            cfg = encodeSocialRecoveryConfig({ guardians: [] });
          }
          const caps = Number(entry.requested_caps || 0) >>> 0;
          const payload = buildVosInstallPayload(modAddr, caps, cfg);
          const { sig, passcode } = await signVosIfPq(targetId, VOS_ACT.INSTALL_MOD, payload, vosUi.status);
          const kp = await ownerKeypair(passcode);
          const res = await installVaultOsModule(S, kp.secret(), targetId, modAddr, caps, cfg, sig, net.id);
          recordSessionTx(`Install Plugin (${modId})`, res.hash || "");
          toast(`✓ Installed ${modId}`);
          await renderVaultOsView();
        }));
        row.appendChild(btnInst);
        li.appendChild(row);
        catList.appendChild(li);
      }
    }
  }
}

el("btn-vos-refresh")?.addEventListener("click", () => renderVaultOsView());

el("btn-vos-use-demo")?.addEventListener("click", () => {
  vosUi.inspectingDemo = vosUi.personalId ? !vosUi.inspectingDemo : true;
  renderVaultOsView();
});

el("btn-vos-cold-signer")?.addEventListener("click", () => {
  chrome.tabs.create({ url: `${FULL_APP_URL}cold-signer.html` });
});
el("btn-vos-plugin-store")?.addEventListener("click", () => {
  chrome.tabs.create({ url: `${FULL_APP_URL}plugins/` });
});
el("btn-vos-scanner")?.addEventListener("click", () => {
  chrome.tabs.create({ url: `${FULL_APP_URL}scanner.html` });
});

el("btn-vos-esc-lookup")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  const escrowId = String(el("vos-esc-id-in")?.value || "1").trim();
  const escContract = WALLET_CONFIG.vaultOs?.modules?.agentEscrowV2?.id || WALLET_CONFIG.vaultOs?.modules?.agentEscrow?.id || "";
  if (!escContract) throw new Error("Escrow contract not configured.");
  const rec = await readEscrowRecord(S, escContract, escrowId, net.id);
  const box = el("vos-esc-preview");
  if (!box) return;
  box.replaceChildren();
  box.classList.remove("hidden");
  if (!rec) {
    box.textContent = `Escrow #${escrowId} not found.`;
    return;
  }
  const stMap = { 1: "OPEN", 2: "SETTLED", 3: "DISPUTED", 4: "PENDING_AUDITOR" };
  const stLabel = stMap[Number(rec.status)] || String(rec.status);
  const head = document.createElement("strong");
  head.className = Number(rec.status) === 3 ? "err-msg" : "is-ok";
  head.textContent = `Escrow #${rec.id} · ${stLabel}${rec.bonded_instant ? " · BONDED" : ""}`;
  const info = document.createElement("div");
  info.className = "mono list-sub";
  info.textContent = `${(Number(rec.amount) / 1e7).toFixed(2)} units → ${shortAddr(String(rec.merchant || ""))}`;
  box.append(head, info);

  if ((Number(rec.status) === 1 || Number(rec.status) === 4) && isOwnedVos(vosUi.status)) {
    const acts = document.createElement("div");
    acts.className = "vos-mod-actions";
    const btnDisp = document.createElement("button");
    btnDisp.type = "button";
    btnDisp.className = "btn danger xs";
    btnDisp.textContent = "Dispute";
    btnDisp.addEventListener("click", () => guard(async () => {
      if (!isOwnedVos(vosUi.status)) {
        throw new Error("Read-only demo Vault OS: deploy your personal Vault OS kernel first.");
      }
      const targetId = getActiveVosTargetId();
      if (!targetId) throw new Error("Deploy your Vault OS first.");
      const { passcode } = await authorizeTx({
        badge: "VAULT OS · ESCROW",
        title: `Dispute Escrow #${rec.id}`,
        danger: true,
        rows: [["Vault OS", shortAddr(targetId)], ["Escrow", `#${rec.id}`]],
        requirePasscode: !state.ownerSecret,
        okLabel: "Dispute Escrow",
      });
      const kp = await ownerKeypair(passcode);
      await disputeEscrow(S, kp.secret(), targetId, escContract, rec.id, null, net.id, false);
      toast(`✓ Disputed escrow #${rec.id}`);
    }));
    const btnSet = document.createElement("button");
    btnSet.type = "button";
    btnSet.className = "btn secondary xs";
    btnSet.textContent = "Settle";
    btnSet.addEventListener("click", () => guard(async () => {
      if (!isOwnedVos(vosUi.status)) {
        throw new Error("Read-only demo Vault OS: deploy your personal Vault OS kernel first.");
      }
      const { passcode } = await authorizeTx({
        badge: "VAULT OS · ESCROW",
        title: `Settle Escrow #${rec.id}`,
        rows: [["Escrow", `#${rec.id}`], ["Merchant", shortAddr(String(rec.merchant || ""))]],
        requirePasscode: !state.ownerSecret,
        okLabel: "Settle Escrow",
      });
      const kp = await ownerKeypair(passcode);
      await settleEscrow(S, kp.secret(), escContract, rec.id, net.id);
      toast(`✓ Settled escrow #${rec.id}`);
    }));
    acts.append(btnDisp, btnSet);
    box.appendChild(acts);
  }
}));

el("btn-vos-rep-check")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  const merchant = String(el("vos-rep-addr")?.value || "").trim();
  if (!/^[GC][A-Z2-7]{55}$/.test(merchant)) throw new Error("Enter a valid merchant G…/C… address.");
  const escContract = WALLET_CONFIG.vaultOs?.modules?.agentEscrowV2?.id || WALLET_CONFIG.vaultOs?.modules?.agentEscrow?.id || "";
  if (!escContract) throw new Error("Escrow contract not configured.");
  const bond = await readMerchantBond(S, escContract, merchant, net.nativeSac, net.id);
  const box = el("vos-rep-preview");
  if (!box) return;
  box.replaceChildren();
  box.classList.remove("hidden");
  if (!bond) {
    box.textContent = "No bond or escrow history yet (100% neutral).";
    return;
  }
  const s = Number(bond.settled_count || 0);
  const d = Number(bond.disputed_count || 0);
  const score = s + d > 0 ? Math.round((s * 100) / (s + d)) : 100;
  const h = document.createElement("strong");
  h.className = score >= 80 ? "is-ok" : "err-msg";
  h.textContent = `Reputation ${score}% (${s} settled / ${d} disputed)`;
  const det = document.createElement("div");
  det.className = "mono list-sub";
  det.textContent = `Staked ${(Number(bond.staked || 0) / 1e7).toFixed(2)} · Slashed ${(Number(bond.slashed_total || 0) / 1e7).toFixed(2)}`;
  box.append(h, det);
}));

el("btn-vos-kill-agent")?.addEventListener("click", () => guard(async () => {
  if (!isOwnedVos(vosUi.status)) {
    throw new Error("Read-only demo Vault OS: deploy your personal Vault OS kernel first.");
  }
  const net = activeNet();
  const S = sdk();
  const targetId = getActiveVosTargetId();
  const agent = String(el("vos-kill-agent-in")?.value || "").trim();
  if (!/^[GC][A-Z2-7]{55}$/.test(agent)) throw new Error("Enter a valid Agent address (G…).");
  const escContract = WALLET_CONFIG.vaultOs?.modules?.agentEscrowV2?.id || WALLET_CONFIG.vaultOs?.modules?.agentEscrow?.id || "";
  if (!targetId || !escContract) throw new Error("Deploy your Vault OS first.");
  await hydrateOwnerSecretSilently();
  const { passcode } = await authorizeTx({
    badge: "KILL SWITCH · VAULT OS",
    title: "Revoke Escrow Agent?",
    danger: true,
    rows: [
      ["Vault OS", shortAddr(targetId)],
      ["Agent", shortAddr(agent)],
    ],
    requirePasscode: !state.ownerSecret,
    okLabel: "Revoke Agent Now",
  });
  const kp = await ownerKeypair(passcode);
  const res = await killEscrowAgent(S, kp.secret(), targetId, escContract, agent, null, net.id);
  recordSessionTx("Kill Escrow Agent", res.hash || "");
  toast("✓ Agent revoked immediately");
}));

el("btn-vos-deposit")?.addEventListener("click", () => guard(async () => {
  if (!isOwnedVos(vosUi.status)) {
    throw new Error("Read-only demo Vault OS: deploy your personal Vault OS kernel first.");
  }
  const net = activeNet();
  const S = sdk();
  const targetId = getActiveVosTargetId();
  if (!targetId) throw new Error("Deploy or select a Vault OS first.");
  const stroops = parseDecimalToStroops(el("vos-dep-amt")?.value, { label: "Deposit amount" });
  const amtDisplay = formatStroopsToDecimal(stroops, { minDecimals: 2 });
  const freshSt = await readVaultOsStatus(S, targetId, net.id);
  vosUi.status = freshSt;
  if (!isOwnedVos(freshSt)) {
    throw new Error("Read-only demo Vault OS: deploy your personal Vault OS kernel first.");
  }
  await hydrateOwnerSecretSilently();
  const { passcode } = await authorizeTx({
    badge: "DEPOSIT TO VAULT OS",
    title: `Deposit ${amtDisplay} XLM`,
    rows: [
      ["From", `Standard (${shortAddr(state.ownerPub)})`],
      ["To Vault OS", shortAddr(targetId)],
      ["Amount", `${amtDisplay} XLM`],
    ],
    requirePasscode: !state.ownerSecret,
    okLabel: `Deposit ${amtDisplay} XLM`,
  });
  const kp = await ownerKeypair(passcode);
  const res = await depositVaultOs(S, kp.secret(), targetId, net.nativeSac, stroops, net.id);
  recordSessionTx(`Deposit ${amtDisplay} XLM → Vault OS`, res.hash || "");
  toast(`✓ Deposited ${amtDisplay} XLM to Vault OS`);
  await renderVaultOsView();
}));

el("btn-vos-set-cap")?.addEventListener("click", () => guard(async () => {
  if (!isOwnedVos(vosUi.status)) {
    throw new Error("Read-only demo Vault OS: deploy your personal Vault OS kernel first.");
  }
  const net = activeNet();
  const S = sdk();
  const targetId = getActiveVosTargetId();
  if (!targetId) throw new Error("Deploy your Vault OS first.");
  const modId = String(el("vos-cap-mod")?.value || "").trim();
  if (!/^C[A-Z2-7]{55}$/.test(modId)) throw new Error("Enter a valid module contract ID (C…).");
  const stroops = parseDecimalToStroops(el("vos-cap-xlm")?.value, { allowZero: true, label: "24h Cap" });
  const capDisplay = formatStroopsToDecimal(stroops, { minDecimals: 2 });
  const capPayload = concatBytes(enc.encode(modId), enc.encode(net.nativeSac), i128be(stroops), u32be(17280));
  let sig = null;
  let passcode = "";
  if (vosUi.status?.pq_enabled) {
    ({ sig, passcode } = await signVosIfPq(targetId, VOS_ACT.SET_MOD_CAP, capPayload, vosUi.status));
  } else {
    await hydrateOwnerSecretSilently();
    ({ passcode } = await authorizeTx({
      badge: "VAULT OS · SPEND CAP",
      title: `Set Cap: ${capDisplay} XLM / 24h`,
      rows: [
        ["Vault OS", shortAddr(targetId)],
        ["Module", shortAddr(modId)],
        ["24h Spend Cap", `${capDisplay} XLM`],
      ],
      requirePasscode: !state.ownerSecret,
      okLabel: `Set ${capDisplay} XLM Cap`,
    }));
  }
  const kp = await ownerKeypair(passcode);
  const res = await setVaultOsModuleCap(S, kp.secret(), targetId, modId, net.nativeSac, stroops, 17280, sig, net.id);
  recordSessionTx(`Set Cap ${capDisplay} XLM`, res.hash || "");
  toast(`✓ Cap set to ${capDisplay} XLM / 24h`);
}));

function decodeBase64UrlBytes(b64u) {
  const pad = b64u.replace(/-/g, "+").replace(/_/g, "/");
  const padded = pad + "=".repeat((4 - (pad.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

el("btn-vos-cs-import")?.addEventListener("click", () => guard(async () => {
  const raw = String(el("vos-cs-in")?.value || "").trim();
  const box = el("vos-cs-preview");
  if (!box) return;
  box.replaceChildren();
  box.classList.remove("hidden");
  if (!raw) throw new Error("Paste signed JSON or bcs2: QR frames first.");
  let parsed;
  if (raw.includes("bcs2:")) {
    const tokens = raw.split(/\s+/).filter((t) => t.startsWith("bcs2:"));
    const parts = new Map();
    let expectedTotal = 0;
    let expectedSha8 = "";
    for (const tok of tokens) {
      const m = tok.match(/^bcs2:(\d+)\/(\d+):([0-9a-f]{8}):([A-Za-z0-9_-]+)$/);
      if (!m) throw new Error(`Malformed bcs2 frame: ${tok.slice(0, 24)}…`);
      const idx = Number(m[1]);
      const tot = Number(m[2]);
      if (tot <= 0 || idx < 1 || idx > tot) throw new Error("Frame index out of range.");
      if (!expectedTotal) expectedTotal = tot;
      else if (expectedTotal !== tot) throw new Error("Mismatched bcs2 frame totals.");
      if (!expectedSha8) expectedSha8 = m[3];
      else if (expectedSha8 !== m[3]) throw new Error("Frames belong to different payloads.");
      parts.set(idx, m[4]);
    }
    if (!expectedTotal || parts.size !== expectedTotal) {
      throw new Error(`Incomplete animated QR: got ${parts.size}/${expectedTotal || "?"} frames.`);
    }
    let joined = "";
    for (let i = 1; i <= expectedTotal; i += 1) joined += parts.get(i);
    const bytes = decodeBase64UrlBytes(joined);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const sha8 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 8);
    if (sha8 !== expectedSha8) throw new Error(`Checksum mismatch (${sha8} != ${expectedSha8}).`);
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } else {
    parsed = JSON.parse(raw);
  }
  const proto = String(parsed.protocol || "");
  const h = document.createElement("strong");
  const det = document.createElement("div");
  det.className = "mono list-sub";
  if (proto === "bell-vault-os-v1") {
    const sigLen = typeof parsed.sigHex === "string" && /^[0-9a-f]+$/i.test(parsed.sigHex) ? parsed.sigHex.length / 2 : 0;
    if (sigLen !== 2420) throw new Error(`Invalid ML-DSA-44 signature length (${sigLen} B != 2420 B).`);
    h.className = "is-ok";
    h.textContent = `✓ ML-DSA-44 Verified Structure (${sigLen} B)`;
    det.textContent = `${String(parsed.network || "?")} · ${shortAddr(String(parsed.vaultId || ""))} · action #${parsed.action} · nonce ${parsed.nonce}`;
  } else if (proto === "bell-passkey-raw-v1") {
    const wireLen = typeof parsed.wireHex === "string" && /^[0-9a-f]+$/i.test(parsed.wireHex) ? parsed.wireHex.length / 2 : 0;
    const pkLen = typeof parsed.p256PkHex === "string" && /^04[0-9a-f]{128}$/i.test(parsed.p256PkHex) ? 65 : 0;
    if (wireLen !== 65 || pkLen !== 65) throw new Error(`Invalid P-256 wire/pubkey length (wire=${wireLen}B, pk=${pkLen}B).`);
    h.className = "is-ok";
    h.textContent = `✓ Raw P-256 Tag 0x01 Structure (${wireLen} B)`;
    det.textContent = `${String(parsed.network || "?")} · ${shortAddr(String(parsed.vaultId || ""))} · digest ${String(parsed.digestHex || "").slice(0, 12)}…`;
  } else {
    throw new Error(`Unsupported Cold Signer protocol: ${proto || "unknown"}`);
  }
  box.append(h, det);
}));

// Animated bcs2: QR Camera Scanner (native BarcodeDetector, zero external library)
let vosCamStream = null;
let vosCamActive = false;

function stopVosQrCamera() {
  vosCamActive = false;
  if (vosCamStream) {
    try { vosCamStream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    vosCamStream = null;
  }
  const vid = el("vos-cs-video");
  if (vid) vid.srcObject = null;
  el("vos-cs-cam-wrap")?.classList.add("hidden");
}

window.addEventListener("pagehide", stopVosQrCamera);
el("btn-vos-cs-stop")?.addEventListener("click", stopVosQrCamera);

el("btn-vos-cs-scan")?.addEventListener("click", () => guard(async () => {
  if (vosCamActive) { stopVosQrCamera(); return; }
  if (!("BarcodeDetector" in window)) {
    throw new Error("Camera QR scanning requires Chrome BarcodeDetector. Paste JSON or bcs2: frames manually above.");
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera access unavailable in this browser context. Paste JSON or bcs2: frames manually.");
  }
  const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
  const wrap = el("vos-cs-cam-wrap");
  const vid = el("vos-cs-video");
  const statusEl = el("vos-cs-cam-status");
  const barEl = el("vos-cs-cam-bar");
  const parts = new Map();
  let expectedTotal = 0;
  let expectedSha8 = "";
  try {
    vosCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    vosCamActive = true;
    if (vid) {
      vid.srcObject = vosCamStream;
      await vid.play();
    }
    wrap?.classList.remove("hidden");
    if (statusEl) statusEl.textContent = "Scanning…";
    if (barEl) barEl.style.width = "0%";

    while (vosCamActive) {
      if (vid && vid.readyState >= 2) {
        const codes = await detector.detect(vid);
        for (const c of codes) {
          const val = String(c.rawValue || "").trim();
          const m = val.match(/^bcs2:(\d+)\/(\d+):([0-9a-f]{8}):([A-Za-z0-9_-]+)$/);
          if (m) {
            const idx = Number(m[1]);
            const tot = Number(m[2]);
            if (tot > 0 && idx >= 1 && idx <= tot) {
              if (!expectedTotal) expectedTotal = tot;
              if (!expectedSha8) expectedSha8 = m[3];
              if (tot === expectedTotal && m[3] === expectedSha8 && !parts.has(idx)) {
                parts.set(idx, m[4]);
                const pct = Math.round((parts.size / expectedTotal) * 100);
                if (statusEl) statusEl.textContent = `Frames: ${parts.size}/${expectedTotal}`;
                if (barEl) barEl.style.width = `${pct}%`;
                if (parts.size === expectedTotal) {
                  const lines = [];
                  for (let i = 1; i <= expectedTotal; i += 1) {
                    lines.push(`bcs2:${i}/${expectedTotal}:${expectedSha8}:${parts.get(i)}`);
                  }
                  if (el("vos-cs-in")) el("vos-cs-in").value = lines.join("\n");
                  stopVosQrCamera();
                  el("btn-vos-cs-import")?.click();
                  toast(`✓ Scanned ${expectedTotal}/${expectedTotal} QR frames`);
                  return;
                }
              }
            }
          } else if (val.startsWith("{") && val.includes('"protocol"')) {
            if (el("vos-cs-in")) el("vos-cs-in").value = val;
            stopVosQrCamera();
            el("btn-vos-cs-import")?.click();
            toast("✓ Scanned signed JSON QR");
            return;
          }
        }
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  } finally {
    stopVosQrCamera();
  }
}));

el("btn-vos-deploy")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  const vosCfg = WALLET_CONFIG.vaultOs;
  if (!net.supportsQuantumVault || !vosCfg?.kernelWasmHash) {
    throw new Error("Vault OS deployment is available on Stellar Testnet.");
  }
  const { passcode } = await authorizeTx({
    badge: "DEPLOY VAULT OS",
    title: "Deploy Personal Vault OS v1.0",
    rows: [
      ["Network", "Stellar Testnet"],
      ["Registry", shortAddr(vosCfg.registryId || "")],
      ["PQ Security", state.pqPkHex ? "ML-DSA-44 Enabled" : "Owner Ed25519"],
    ],
    requirePasscode: !state.ownerSecret,
    policyTitle: "Modular Smart-Account Kernel",
    policyDesc: "Deploys your isolated 31.8 KB Vault OS instance linked to the on-chain Module Registry.",
    okLabel: "Deploy Kernel",
  });
  const kp = await ownerKeypair(passcode);
  const pqPkBytes = state.pqPkHex ? fromHex(state.pqPkHex) : null;
  const { kernelId, hash } = await deployPersonalVaultOs(
    S,
    kp.secret(),
    pqPkBytes,
    vosCfg.kernelWasmHash,
    vosCfg.registryId,
    Boolean(vosCfg.registryId),
    net.id,
  );
  await savePersonalVaultOsId(state.ownerPub, kernelId);
  vosUi.personalId = kernelId;
  vosUi.inspectingDemo = false;
  recordSessionTx("Deploy Vault OS v1.0", hash);
  toast(`✓ Vault OS deployed: ${shortAddr(kernelId)}`);
  await renderVaultOsView();
}));

el("btn-vos-unfreeze")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  const targetId = getActiveVosTargetId();
  if (!targetId || !vosUi.status) return;
  const { sig, passcode } = await signVosIfPq(targetId, VOS_ACT.UNFREEZE, new Uint8Array(0), vosUi.status);
  const kp = await ownerKeypair(passcode);
  await unfreezeVaultOs(S, kp.secret(), targetId, sig, net.id);
  toast("✓ Vault OS unfrozen");
  await renderVaultOsView();
}));

el("btn-vos-inspect-custom")?.addEventListener("click", () => guard(async () => {
  const net = activeNet();
  const S = sdk();
  const addr = String(el("vos-custom-addr")?.value || "").trim();
  if (!/^C[A-Z2-7]{55}$/.test(addr)) throw new Error("Enter a valid Plugin Contract ID (C…).");
  const manifest = await readPluginManifest(S, addr, net.id);
  const check = vosValidateInstallRequest(manifest, Number(manifest.requested_caps || 0));
  vosUi.customManifest = manifest;
  vosUi.customAddr = addr;
  const box = el("vos-custom-preview");
  if (box) {
    box.replaceChildren();
    const h = document.createElement("strong");
    h.className = check.valid ? "is-ok" : "err-msg";
    h.textContent = `${String(manifest.id || "plugin")} v${Number(manifest.version || 1)} · ABI v${Number(manifest.abi_version || 0)}`;
    box.append(h, makeVosCapChips(Number(manifest.requested_caps || 0)));
    if (!check.valid) {
      const e = document.createElement("div");
      e.className = "err-msg";
      e.textContent = check.errors.join(", ");
      box.appendChild(e);
    }
    box.classList.remove("hidden");
  }
  const btn = el("btn-vos-install-custom");
  if (btn) btn.disabled = !check.valid || !isOwnedVos(vosUi.status);
}));

el("btn-vos-install-custom")?.addEventListener("click", () => guard(async () => {
  if (!isOwnedVos(vosUi.status)) {
    throw new Error("Read-only demo Vault OS: deploy your personal Vault OS kernel first.");
  }
  const net = activeNet();
  const S = sdk();
  const targetId = getActiveVosTargetId();
  if (!targetId || !vosUi.customManifest || !vosUi.customAddr) return;
  const caps = Number(vosUi.customManifest.requested_caps || 0) >>> 0;
  const cfg = new Uint8Array(0);
  const payload = buildVosInstallPayload(vosUi.customAddr, caps, cfg);
  const { sig, passcode } = await signVosIfPq(targetId, VOS_ACT.INSTALL_MOD, payload, vosUi.status);
  const kp = await ownerKeypair(passcode);
  const res = await installVaultOsModule(S, kp.secret(), targetId, vosUi.customAddr, caps, cfg, sig, net.id);
  recordSessionTx(`Install Custom Plugin (${vosUi.customManifest.id})`, res.hash || "");
  toast(`✓ Installed ${vosUi.customManifest.id}`);
  await renderVaultOsView();
}));

boot();

// ---------- Multi-Token Support, Token Detail (#v-token) & Add Token (#v-add-token) ----------

const KNOWN_TOKEN_NAMES = Object.freeze({
  XLM: "Stellar Lumens",
  USDC: "USD Coin",
  AQUA: "Aquarius",
  yXLM: "Ultra Stellar yXLM",
  YXLM: "Ultra Stellar yXLM",
  BLND: "Blend",
  SRT: "Stellar Reference Token",
});

const TOKEN_PRESETS = Object.freeze({
  mainnet: [
    { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
    { code: "AQUA", issuer: "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA" },
    { code: "yXLM", issuer: "GARDNV3Q7YGT4AKSDF25LT32YSCCW4EV22Y2TV3I2PU2MMXJTEDL5T55" },
  ],
  testnet: [
    { code: "USDC", issuer: "" }, // resolved dynamically from activeNet().usdcIssuer
    { code: "SRT", issuer: "GCDNJUBQSX7AJWLJACMJ7I4BC3Z47BQUTMHEICZLE6MU4KQBRYG5JY6B" },
  ],
});

function isVerifiedToken(code, issuer = "", net = null) {
  const c = String(code || "").trim();
  const iss = String(issuer || "").trim();
  const resolvedNet = net || activeNet();
  if (c === "XLM" && !iss) return true;
  if (c === "USDC" && iss && iss === resolvedNet.usdcIssuer) return true;
  const presets = TOKEN_PRESETS[resolvedNet.id === "mainnet" ? "mainnet" : "testnet"] || [];
  return presets.some((p) => p.code === c && p.issuer && p.issuer === iss);
}

function knownTokenName(code, issuer = "", net = null) {
  const c = String(code || "").trim();
  if (!isVerifiedToken(c, issuer, net)) return c;
  return KNOWN_TOKEN_NAMES[c] || KNOWN_TOKEN_NAMES[c.toUpperCase()] || c;
}

function formatTokenAmt(v) {
  const n = Number(v || 0);
  if (!Number.isFinite(n) || n === 0) return "0.00";
  if (Math.abs(n) >= 1) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
}

function splitTokenBalance(v) {
  const txt = formatTokenAmt(v);
  const dot = txt.indexOf(".");
  if (dot < 0) return { intPart: txt, decPart: "" };
  return { intPart: txt.slice(0, dot), decPart: txt.slice(dot) };
}

function makeTokenAvatar(code, small = false, large = false, issuer = "") {
  const src = tokenIconPath(code, issuer);
  if (src) {
    const img = document.createElement("img");
    img.src = src;
    img.alt = String(code || "");
    img.className = small ? "tok-img-sm" : "tok-img";
    return img;
  }
  const badge = document.createElement("span");
  badge.className = `tok-mono-badge${small ? " is-sm" : ""}${large ? " is-lg" : ""}`;
  badge.textContent = String(code || "?").toUpperCase().slice(0, 2);
  badge.setAttribute("aria-hidden", "true");
  return badge;
}

function getExtraStandardTokens() {
  const net = activeNet();
  const list = Array.isArray(state.checking?.assets) ? state.checking.assets : [];
  const seen = new Set();
  const out = [];
  for (const a of list) {
    const code = String(a?.code || "").trim();
    const issuer = String(a?.issuer || "").trim();
    if (!code || (code === "XLM" && !issuer)) continue;
    if (code === "USDC" && issuer === net.usdcIssuer) continue;
    const key = `${code}:${issuer}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ code, issuer, balance: Number(a?.balance || 0) });
  }
  return out;
}

function renderExtraStandardAssets() {
  const host = el("chk-extra-assets");
  if (!host) return;
  const net = activeNet();
  const extras = getExtraStandardTokens();
  host.replaceChildren();
  for (const tok of extras) {
    const verified = isVerifiedToken(tok.code, tok.issuer, net);
    const row = document.createElement("div");
    row.className = "bucket-asset-row is-clickable";
    row.setAttribute("role", "button");
    row.setAttribute("tabindex", "0");
    row.dataset.tokOpen = `checking:${tok.code}`;
    row.dataset.tokIssuer = tok.issuer;

    const left = document.createElement("div");
    left.className = "tok-left";
    const icoWrap = document.createElement("span");
    icoWrap.className = "tok-ico-wrap";
    icoWrap.appendChild(makeTokenAvatar(tok.code, false, false, tok.issuer));
    const meta = document.createElement("div");
    meta.className = "tok-meta";
    const nm = document.createElement("span");
    nm.className = "tok-name";
    nm.textContent = knownTokenName(tok.code, tok.issuer, net);
    const sym = document.createElement("span");
    sym.className = "tok-sym";
    sym.textContent = verified ? tok.code : `${tok.code} (Unverified)`;
    meta.append(nm, sym);
    left.append(icoWrap, meta);

    const right = document.createElement("div");
    right.className = "tok-right";
    const amt = document.createElement("strong");
    amt.className = "tabular";
    amt.textContent = formatTokenAmt(tok.balance);
    const sub = document.createElement("small");
    sub.className = "tabular";
    const px = verified ? state.tokenPrices?.[`${tok.code}:${tok.issuer}`] : null;
    sub.textContent = px?.priced && px.usd > 0
      ? `$${(Number(tok.balance || 0) * px.usd).toFixed(2)}`
      : (tok.issuer ? `${verified ? "" : "Unverified "}${shortAddr(tok.issuer)}` : "Classic");
    right.append(amt, sub);

    row.append(left, right);
    const open = () => openTokenDetail("checking", tok.code, tok.issuer);
    row.addEventListener("click", open);
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
    host.appendChild(row);
  }
}

function getSelectedTokenBalance() {
  const { bucket, code, issuer } = state.selectedToken || { bucket: "checking", code: "XLM", issuer: "" };
  if (bucket === "vault") {
    const st = state.status;
    if (!st) return 0;
    return code === "USDC" ? Number(st.balance_primary ?? 0) / 1e7 : Number(st.balance_xlm ?? 0) / 1e7;
  }
  if (code === "XLM") return Number(state.checking?.xlm || 0);
  if (code === "USDC" && (!issuer || issuer === activeNet().usdcIssuer)) return Number(state.checking?.usdc || 0);
  const found = (Array.isArray(state.checking?.assets) ? state.checking.assets : []).find(
    (a) => a.code === code && (!issuer || a.issuer === issuer),
  );
  return Number(found?.balance || 0);
}

function tokenExplorerUrl() {
  const net = activeNet();
  const { bucket, code, issuer } = state.selectedToken || {};
  if (bucket === "vault" && state.walletId) return `${net.explorer}/contract/${encodeURIComponent(state.walletId)}`;
  if (code && code !== "XLM" && issuer) return `${net.explorer}/asset/${encodeURIComponent(code)}-${encodeURIComponent(issuer)}`;
  if (state.ownerPub) return `${net.explorer}/account/${encodeURIComponent(state.ownerPub)}`;
  return net.explorer;
}

function renderTokenActivity() {
  const ul = el("tok-activity-list");
  const emptyEl = el("tok-activity-empty");
  if (!ul) return;
  const { bucket, code, issuer } = state.selectedToken || { bucket: "checking", code: "XLM", issuer: "" };
  const targetCode = String(code || "").toUpperCase();
  const safeWordRe = new RegExp(`(^|[^A-Z0-9])${targetCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Z0-9]|$)`);
  const isCoreUsdc = targetCode === "USDC" && (!issuer || issuer === activeNet().usdcIssuer);
  const events = Array.isArray(state.activityEvents) ? state.activityEvents : [];
  const filtered = events.filter((ev) => {
    if (!ev) return false;
    if (bucket === "vault" && ev.source !== "vault") return false;
    if (bucket !== "vault" && ev.source === "vault") return false;
    const evAsset = String(ev.asset || "").toUpperCase();
    const swapInMatches = Boolean(ev.swapFrom && safeWordRe.test(String(ev.swapFrom).toUpperCase()));
    const matchesAsset = evAsset === targetCode || swapInMatches;
    if (!matchesAsset) return false;
    if (evAsset === targetCode && issuer) {
      if (ev.assetIssuer) return ev.assetIssuer === issuer;
      if (!isCoreUsdc) return false;
    }
    return true;
  });

  ul.replaceChildren();
  if (emptyEl) emptyEl.classList.toggle("hidden", filtered.length > 0);
  if (!filtered.length) return;

  const net = activeNet();
  const groups = groupActivityByDay(filtered);
  for (const group of groups) {
    const head = document.createElement("li");
    head.className = "act-day";
    const label = document.createElement("span");
    label.textContent = group.label || (activityIsVi() ? "Không rõ ngày" : "Undated");
    head.appendChild(label);
    ul.appendChild(head);
    for (const ev of group.items) ul.appendChild(activityRowNode(ev, net));
  }
}

function renderTokenDetail() {
  const net = activeNet();
  const { bucket, code, issuer } = state.selectedToken || { bucket: "checking", code: "XLM", issuer: "" };
  const isVault = bucket === "vault";
  const isCore = code === "XLM" || (code === "USDC" && (!issuer || issuer === net.usdcIssuer));

  if (el("tok-det-name")) el("tok-det-name").textContent = knownTokenName(code, issuer, net);
  const badge = el("tok-det-bucket");
  if (badge) {
    badge.textContent = isVault ? "Quantum Vault" : "Standard";
    badge.className = `tok-det-badge${isVault ? " is-vault" : ""}`;
  }

  const icoWrap = el("tok-det-ico-wrap");
  if (icoWrap) {
    icoWrap.replaceChildren(makeTokenAvatar(code, false, true, issuer));
    if (isVault) {
      const vb = document.createElement("span");
      vb.className = "tok-vault-badge";
      vb.setAttribute("aria-hidden", "true");
      icoWrap.appendChild(vb);
    }
  }

  const bal = getSelectedTokenBalance();
  const { intPart, decPart } = splitTokenBalance(bal);
  if (el("tok-det-int")) el("tok-det-int").textContent = intPart;
  if (el("tok-det-dec")) el("tok-det-dec").textContent = decPart;
  if (el("tok-det-sym")) el("tok-det-sym").textContent = code;

  const sub = el("tok-det-sub");
  if (sub) {
    const px = !isCore && issuer ? state.tokenPrices?.[`${code}:${issuer}`] : null;
    if (code === "XLM") sub.textContent = `≈ $${(bal * state.xlmUsd).toFixed(2)} USD`;
    else if (code === "USDC" && isCore) sub.textContent = `≈ $${(bal * state.usdcUsd).toFixed(2)} USD`;
    else if (px?.priced && px.usd > 0) sub.textContent = `≈ $${(bal * px.usd).toFixed(2)} USD`;
    else if (issuer) sub.textContent = `Issuer: ${shortAddr(issuer)}`;
    else sub.textContent = "Classic Stellar Asset";
  }

  const depBtn = el("btn-tok-deposit");
  if (depBtn) depBtn.textContent = isVault ? te("tok_det_deposit") : te("tok_det_recv");

  const hasVault = Boolean(net.supportsQuantumVault && state.walletId && state.status);
  el("btn-tok-swap")?.classList.toggle("hidden", !isCore);
  el("btn-tok-to-vault")?.classList.toggle("hidden", !(!isVault && isCore && hasVault));

  const expUrl = tokenExplorerUrl();
  if (el("btn-tok-explorer")) el("btn-tok-explorer").href = expUrl;
  if (el("tok-more-explorer")) el("tok-more-explorer").href = expUrl;
  el("tok-more-copy-issuer")?.classList.toggle("hidden", !(code !== "XLM" && issuer));

  renderTokenActivity();
}

function openTokenDetail(bucket, code, issuer = "") {
  const net = activeNet();
  const resolvedIssuer = issuer || (code === "USDC" ? net.usdcIssuer : "");
  state.selectedToken = { bucket: bucket === "vault" ? "vault" : "checking", code: String(code || "XLM"), issuer: resolvedIssuer };
  el("tok-more-menu")?.classList.add("hidden");
  showView("token");
  if (state.activityState !== "ok" && state.ownerPub) {
    refreshActivity().then(() => {
      if (el("v-token")?.classList.contains("active")) renderTokenDetail();
    }).catch(() => {});
  }
}

function renderAddTokenPresets() {
  const host = el("add-tok-presets");
  if (!host) return;
  const net = activeNet();
  const presets = TOKEN_PRESETS[net.id === "mainnet" ? "mainnet" : "testnet"] || [];
  host.replaceChildren();
  for (const p of presets) {
    const iss = p.issuer || (p.code === "USDC" ? net.usdcIssuer : "");
    if (!iss) continue;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = p.code;
    chip.addEventListener("click", () => {
      if (el("add-tok-code")) el("add-tok-code").value = p.code;
      if (el("add-tok-issuer")) el("add-tok-issuer").value = iss;
    });
    host.appendChild(chip);
  }
}

document.querySelectorAll("[data-tok-open]").forEach((row) => {
  const open = () => {
    const [bucket, code] = String(row.dataset.tokOpen || "checking:XLM").split(":");
    openTokenDetail(bucket, code, String(row.dataset.tokIssuer || ""));
  };
  row.addEventListener("click", open);
  row.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open();
    }
  });
});

el("btn-add-token")?.addEventListener("click", () => showView("add-token"));

el("btn-tok-more")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const menu = el("tok-more-menu");
  if (!menu) return;
  const hidden = menu.classList.toggle("hidden");
  el("btn-tok-more")?.setAttribute("aria-expanded", String(!hidden));
});
document.addEventListener("click", (e) => {
  if (!e.target?.closest?.(".tok-more-anchor")) {
    el("tok-more-menu")?.classList.add("hidden");
    el("btn-tok-more")?.setAttribute("aria-expanded", "false");
  }
});

el("tok-more-copy-addr")?.addEventListener("click", async () => {
  const addr = state.selectedToken?.bucket === "vault" ? state.walletId : state.ownerPub;
  if (!addr) return;
  await navigator.clipboard.writeText(addr);
  el("tok-more-menu")?.classList.add("hidden");
  toast(te("copied"));
});
el("tok-more-copy-issuer")?.addEventListener("click", async () => {
  const iss = state.selectedToken?.issuer || "";
  if (!iss) return;
  await navigator.clipboard.writeText(iss);
  el("tok-more-menu")?.classList.add("hidden");
  toast(te("copied"));
});

el("btn-tok-deposit")?.addEventListener("click", () => {
  const { bucket, code, issuer } = state.selectedToken || {};
  if (bucket === "vault" && state.walletId) {
    state.sendFrom = "checking";
    state.sendAsset = code === "USDC" ? "USDC" : "XLM";
    state.sendAssetIssuer = code === "USDC" ? (issuer || activeNet().usdcIssuer) : "";
    clearSendMemoUi();
    if (el("send-to")) el("send-to").value = state.walletId;
    showView("send");
  } else {
    showView("recv");
  }
});

el("btn-tok-send")?.addEventListener("click", () => {
  const { bucket, code, issuer } = state.selectedToken || {};
  state.sendFrom = bucket === "vault" ? "vault" : "checking";
  state.sendAsset = code || "XLM";
  state.sendAssetIssuer = code === "XLM" ? "" : (issuer || "");
  clearSendMemoUi();
  if (el("send-to")) el("send-to").value = "";
  showView("send");
});

el("btn-tok-swap")?.addEventListener("click", () => {
  const { code } = state.selectedToken || {};
  const fromEl = el("swap-from");
  const toEl = el("swap-to");
  if (fromEl && toEl && (code === "XLM" || code === "USDC")) {
    fromEl.value = code;
    toEl.value = code === "XLM" ? "USDC" : "XLM";
  }
  showView("swap");
});

el("btn-tok-to-vault")?.addEventListener("click", () => {
  const { code, issuer } = state.selectedToken || {};
  if (!state.walletId) return;
  state.sendFrom = "checking";
  state.sendAsset = code === "USDC" ? "USDC" : "XLM";
  state.sendAssetIssuer = code === "USDC" ? (issuer || activeNet().usdcIssuer) : "";
  clearSendMemoUi();
  if (el("send-to")) el("send-to").value = state.walletId;
  showView("send");
});

el("btn-tok-refresh")?.addEventListener("click", () => guard(async () => {
  await refreshAll();
  await refreshActivity();
  renderTokenDetail();
}));

el("btn-add-tok-submit")?.addEventListener("click", () => guard(async () => {
  const code = String(el("add-tok-code")?.value || "").trim();
  const issuer = String(el("add-tok-issuer")?.value || "").trim();
  if (!/^[A-Za-z0-9]{1,12}$/.test(code)) {
    throw new Error("Enter a valid asset code (1-12 alphanumeric characters).");
  }
  if (!/^G[A-Z2-7]{55}$/.test(issuer)) {
    throw new Error("Enter a valid Stellar Issuer address (G…, 56 chars).");
  }
  const net = activeNet();
  const S = sdk();
  if (!S.StrKey.isValidEd25519PublicKey(issuer)) {
    throw new Error("Invalid Stellar Issuer checksum (G…, 56 chars).");
  }
  if (issuer === state.ownerPub) {
    throw new Error("Cannot add a trustline to your own issuing account.");
  }
  const existingAssets = Array.isArray(state.checking?.assets) ? state.checking.assets : [];
  if (existingAssets.some((a) => String(a?.code || "") === code && String(a?.issuer || "") === issuer)) {
    throw new Error(`${code} trustline is already enabled on this account.`);
  }
  const verified = isVerifiedToken(code, issuer, net);
  await authorizeTx({
    badge: verified ? "ENABLE TRUSTLINE" : "UNVERIFIED TRUSTLINE",
    title: `Add ${code} Trustline`,
    danger: !verified,
    rows: [
      ["Account", `Standard (${shortAddr(state.ownerPub)})`],
      ["Asset", verified ? code : `${code} [Unverified Issuer]`],
      ["Issuer", shortAddr(issuer)],
      ["Reserve", "+0.50 XLM base reserve"],
    ],
    requirePasscode: false,
    okLabel: `Enable ${code}`,
  });
  const kp = await ownerKeypair();
  const asset = new S.Asset(code, issuer);
  const { hash } = await submitClassicHorizonTx(
    S,
    kp,
    [S.Operation.changeTrust({ asset })],
    `Enable ${code} Trustline`,
    net,
  );
  recordSessionTx(`Enable ${code} Trustline`, hash);
  toast(`✓ Enabled ${code} trustline`);
  await refreshAll();
  openTokenDetail("checking", code, issuer);
}));

function renderBalanceDelta(hostEl, totalUsd, deltaUsd, deltaPct, hasLiveDelta) {
  if (!hostEl) return;
  hostEl.replaceChildren();
  if (!hasLiveDelta || !Number.isFinite(totalUsd) || totalUsd <= 0 || !Number.isFinite(deltaPct)) {
    hostEl.className = "bal-usd bal-delta is-flat tabular";
    return;
  }
  const absUsd = Math.abs(deltaUsd);
  const absPct = Math.abs(deltaPct);
  const isUp = deltaUsd > 0.0005 || (absUsd <= 0.0005 && deltaPct > 0.005);
  const isDown = deltaUsd < -0.0005 || (absUsd <= 0.0005 && deltaPct < -0.005);
  const trendCls = isUp ? "is-up" : isDown ? "is-down" : "is-flat";
  const sign = isUp ? "+" : isDown ? "-" : "";

  hostEl.className = `bal-usd bal-delta ${trendCls} tabular`;
  const valSpan = document.createElement("span");
  valSpan.className = "bal-delta-val";
  valSpan.textContent = absUsd > 0 && absUsd < 0.01 ? `${sign}<$0.01` : `${sign}$${absUsd.toFixed(2)}`;

  const pill = document.createElement("span");
  pill.className = `bal-delta-pill ${trendCls}`;
  pill.textContent = `${sign}${absPct.toFixed(2)}%`;

  hostEl.append(valSpan, pill);
}
