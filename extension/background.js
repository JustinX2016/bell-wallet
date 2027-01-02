// Bell Wallet MV3 Background Service Worker v4.1.0
// Hardened IPC sender verification, secret-stripped session storage, Mainnet/Testnet network state,
// persistent Passkey Bridge polling (survives popup close), zero-data-loss migrations & dApp approvals.

const AUTO_LOCK_ALARM = "bell_wallet_autolock";
const STORAGE_SCHEMA_VERSION = 4;
const PASSKEY_BRIDGE_API = "https://bell.astroteam.site";
const PASSKEY_SESSION_KEY = "passkeyBridgeState";

const NETWORK_DETAILS = {
  testnet: {
    id: "testnet",
    network: "TESTNET",
    networkPassphrase: "Test SDF Network ; September 2015",
    rpc: "https://soroban-testnet.stellar.org",
    sorobanRpcUrl: "https://soroban-testnet.stellar.org",
    horizon: "https://horizon-testnet.stellar.org",
    networkUrl: "https://horizon-testnet.stellar.org",
    supportsQuantumVault: true,
  },
  mainnet: {
    id: "mainnet",
    network: "PUBLIC",
    networkPassphrase: "Public Global Stellar Network ; September 2015",
    rpc: "https://mainnet.sorobanrpc.com",
    sorobanRpcUrl: "https://mainnet.sorobanrpc.com",
    horizon: "https://horizon.stellar.org",
    networkUrl: "https://horizon.stellar.org",
    supportsQuantumVault: false,
  },
};

const pendingApprovals = new Map();
// v4.1.0 / v4.6.0: in-RAM Ed25519 signing secrets only (never store or return plaintext master passcode).
const sessionSecrets = new Map();
// v4.1.0: per-origin approval popup cooldown (anti popup-spam / click-fatigue).
const lastApprovalAt = new Map();

function secretKeyOf(w) {
  return String((w && (w.walletId || w.ownerPub)) || "").trim();
}

function secureReqId() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

function clearSessionSecrets() {
  sessionSecrets.clear();
}
let passkeyPollTimer = null;
let passkeyPollSid = "";

// ---------- Security Helpers ----------

function isTrustedExtensionSender(sender) {
  const extPrefix = chrome.runtime.getURL("");
  const senderUrl = String((sender && sender.url) || "");
  return Boolean(
    sender
    && sender.id === chrome.runtime.id
    && senderUrl.startsWith(extPrefix)
    && (!sender.tab || String(sender.tab.url || senderUrl).startsWith(extPrefix)),
  );
}

function isApprovalWindowSender(sender, entry) {
  if (!isTrustedExtensionSender(sender)) return false;
  const approvePrefix = chrome.runtime.getURL("approve.html");
  const senderUrl = String((sender && sender.url) || "");
  if (!senderUrl.startsWith(approvePrefix)) return false;
  const senderWinId = sender?.tab?.windowId;
  if (entry && entry.windowId !== null && entry.windowId !== undefined && senderWinId !== undefined) {
    if (senderWinId !== entry.windowId) return false;
  } else if (entry && (entry.windowId === null || entry.windowId === undefined) && typeof senderWinId === "number") {
    entry.windowId = senderWinId;
  }
  return true;
}

function pruneExpiredApprovals() {
  const now = Date.now();
  for (const [id, entry] of pendingApprovals.entries()) {
    if (entry.createdAt && now - entry.createdAt > 300_000) {
      pendingApprovals.delete(id);
      try { entry.sendResponse({ ok: false, error: "Bell Wallet approval request expired" }); } catch {}
    }
  }
  if (lastApprovalAt.size > 256) lastApprovalAt.clear();
}

function isTrustedPasskeyBridgeUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ""));
    return u.origin === PASSKEY_BRIDGE_API
      && (u.pathname === "/wallet/p.html" || u.pathname === "/p.html");
  } catch {
    return false;
  }
}

async function sha256HexStr(input) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(input || "")));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

// NEVER persist mnemonic, pqSkHex, pqSeedHex, or pqEncryptedVault inside chrome.storage.session!
// v4.1.0: the Ed25519 signing secret is no longer persisted either — it lives only in service-worker
// RAM and is handed out one-shot per pending signing request (`EXT_GET_SIGNING_SECRET`).
function sanitizeSessionWallet(w) {
  if (!w || typeof w !== "object") return null;
  const walletId = String(w.walletId || "").trim();
  const ownerPub = String(w.ownerPub || "").trim();
  if (!walletId && !ownerPub) return null;
  return {
    name: String(w.name || "Main Wallet").slice(0, 40),
    walletId,
    ownerPub,
    pqPkHex: String(w.pqPkHex || ""),
    passkeyCredId: String(w.passkeyCredId || ""),
    passkeyPkHex: String(w.passkeyPkHex || ""),
    passkeyLabel: String(w.passkeyLabel || ""),
    mode: Number(w.mode || 0),
    frozen: Boolean(w.frozen),
    coldPqMode: Boolean(w.coldPqMode),
    network: w.network === "mainnet" ? "mainnet" : "testnet",
    vaultIndex: Number(w.vaultIndex ?? 0),
    hasMnemonic: Boolean(w.hasMnemonic || w.mnemonic),
    hasPqKey: Boolean(w.hasPqKey || w.pqSkHex || w.pqEncryptedVault),
    hasPqEncryptedVault: Boolean(w.hasPqEncryptedVault || w.pqEncryptedVault),
  };
}

// Public-only view for dApp `requestAccess` approval (ZERO private keys ever sent on connect!)
function sanitizePublicWallet(w) {
  if (!w || typeof w !== "object") return null;
  return {
    name: String(w.name || "Main Wallet").slice(0, 40),
    walletId: String(w.walletId || "").trim(),
    ownerPub: String(w.ownerPub || "").trim(),
    pqPkHex: String(w.pqPkHex || ""),
    passkeyCredId: String(w.passkeyCredId || ""),
    passkeyPkHex: String(w.passkeyPkHex || ""),
    passkeyLabel: String(w.passkeyLabel || ""),
    mode: Number(w.mode || 0),
    frozen: Boolean(w.frozen),
    coldPqMode: Boolean(w.coldPqMode),
    network: w.network === "mainnet" ? "mainnet" : "testnet",
    vaultIndex: Number(w.vaultIndex ?? 0),
    hasPqEncryptedVault: Boolean(w.hasPqEncryptedVault || w.pqEncryptedVault),
  };
}

// ---------- Zero-Data-Loss Additive Storage Migrations ----------

// NEVER overwrites or deletes existing encrypted vaults, backups, accounts, contacts, tokens, or origins.
async function runExtensionMigrations(details) {
  try {
    const manifestVer = chrome.runtime.getManifest?.().version || "4.5.1";
    const cur = await chrome.storage.local.get([
      "bellExtensionMeta",
      "bellAccountsMeta",
      "customTokens",
      "approvedOrigins",
      "autoLockMinutes",
      "bellNetwork",
      "bellTxAuthPolicy",
    ]);
    const patch = {
      bellExtensionMeta: {
        schemaVersion: STORAGE_SCHEMA_VERSION,
        currentVersion: manifestVer,
        previousVersion: details?.previousVersion || cur.bellExtensionMeta?.currentVersion || null,
        lastReason: details?.reason || "unknown",
        lastMigratedAt: new Date().toISOString(),
      },
    };
    if (cur.bellAccountsMeta !== undefined && !Array.isArray(cur.bellAccountsMeta)) patch.bellAccountsMeta = [];
    if (cur.customTokens !== undefined && !Array.isArray(cur.customTokens)) patch.customTokens = [];
    if (cur.approvedOrigins !== undefined && (typeof cur.approvedOrigins !== "object" || cur.approvedOrigins === null || Array.isArray(cur.approvedOrigins))) {
      patch.approvedOrigins = {};
    }
    if (cur.autoLockMinutes !== undefined) {
      const m = Number(cur.autoLockMinutes);
      if (!Number.isFinite(m) || m < 1 || m > 120) patch.autoLockMinutes = 15;
    }
    if (cur.bellNetwork !== "mainnet" && cur.bellNetwork !== "testnet") {
      patch.bellNetwork = "testnet";
    }
    if (cur.bellTxAuthPolicy !== undefined && !["review", "passcode", "passkey"].includes(cur.bellTxAuthPolicy)) {
      patch.bellTxAuthPolicy = "review";
    }
    await chrome.storage.local.set(patch);
  } catch {
    /* keep existing storage untouched on transient error */
  }
}

// Launch guided Welcome & Onboarding wizard ONLY on fresh install — never interrupt users on extension update!
chrome.runtime.onInstalled.addListener((details) => {
  runExtensionMigrations(details);
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") }).catch(() => {});
  }
});

// ---------- Network, Session, Origins & Auto-Lock ----------

async function getActiveNetwork() {
  const data = await chrome.storage.local.get(["bellNetwork"]);
  const id = data.bellNetwork === "mainnet" ? "mainnet" : "testnet";
  return NETWORK_DETAILS[id];
}

async function getAutoLockMinutes() {
  const data = await chrome.storage.local.get(["autoLockMinutes"]);
  const m = Number(data.autoLockMinutes || 15);
  return Number.isFinite(m) && m >= 1 && m <= 120 ? m : 15;
}

async function getSessionWallet() {
  const data = await chrome.storage.session.get(["activeWallet"]);
  return { activeWallet: sanitizeSessionWallet(data.activeWallet) };
}

async function getApprovedOrigins() {
  const data = await chrome.storage.local.get(["approvedOrigins"]);
  return data.approvedOrigins && typeof data.approvedOrigins === "object" ? data.approvedOrigins : {};
}

async function setApprovedOrigin(origin, meta) {
  const map = await getApprovedOrigins();
  const net = await getActiveNetwork();
  const netId = meta?.networkId === "mainnet" || meta?.networkId === "testnet" ? meta.networkId : net.id;
  const ownerPub = String(meta?.ownerPub || "").trim();
  if (!ownerPub || !/^G[A-Z2-7]{55}$/.test(ownerPub)) return map;
  const prev = map[origin] && typeof map[origin] === "object" ? map[origin] : {};
  const accounts = prev.accounts && typeof prev.accounts === "object" ? { ...prev.accounts } : {};
  accounts[ownerPub] = netId;
  // v4.1.0 / HIGH-02: scope approvals to both network AND connected account ownerPub.
  map[origin] = {
    origin,
    title: String(meta?.title || origin).slice(0, 120),
    network: netId,
    accounts,
    connectedAt: new Date().toISOString(),
  };
  await chrome.storage.local.set({ approvedOrigins: map });
  return map;
}

async function revokeApprovedOrigin(origin) {
  const map = await getApprovedOrigins();
  delete map[origin];
  await chrome.storage.local.set({ approvedOrigins: map });
  return map;
}

async function resetAutoLock() {
  const mins = await getAutoLockMinutes();
  chrome.alarms.create(AUTO_LOCK_ALARM, { delayInMinutes: mins });
}

function updateBadge(wallet) {
  if (!wallet) { chrome.action.setBadgeText({ text: "" }); return; }
  if (wallet.frozen) {
    chrome.action.setBadgeText({ text: "LOCK" });
    chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
  } else if (wallet.walletId && wallet.mode === 1) {
    chrome.action.setBadgeText({ text: "PQ" });
    chrome.action.setBadgeBackgroundColor({ color: "#0d9488" });
  } else {
    chrome.action.setBadgeText({ text: wallet.walletId ? "STD" : "CHK" });
    chrome.action.setBadgeBackgroundColor({ color: "#1466ff" });
  }
}

// ---------- Persistent Background Passkey Bridge Poller (Survives Popup Close!) ----------

function stopPasskeyPolling() {
  if (passkeyPollTimer) {
    clearInterval(passkeyPollTimer);
    passkeyPollTimer = null;
  }
  passkeyPollSid = "";
}

async function readPasskeyBridgeState() {
  const bag = await chrome.storage.session.get([PASSKEY_SESSION_KEY]);
  return bag[PASSKEY_SESSION_KEY] || null;
}

async function writePasskeyBridgeState(nextState) {
  if (!nextState) {
    await chrome.storage.session.remove([PASSKEY_SESSION_KEY]);
    return null;
  }
  await chrome.storage.session.set({ [PASSKEY_SESSION_KEY]: nextState });
  return nextState;
}

async function pollPasskeyBridgeOnce(sid) {
  const cur = await readPasskeyBridgeState();
  if (!cur || cur.sid !== sid || cur.status !== "pending") {
    stopPasskeyPolling();
    return cur;
  }
  if (cur.expiresAt && Date.now() >= cur.expiresAt) {
    stopPasskeyPolling();
    return writePasskeyBridgeState({
      ...cur,
      status: "expired",
      error: "Passkey QR session expired — please try again.",
      updatedAt: Date.now(),
    });
  }
  try {
    const pr = await fetch(`${PASSKEY_BRIDGE_API}/api/passkey-bridge/${encodeURIComponent(sid)}`);
    const pd = await pr.json().catch(() => ({}));
    if (!pr.ok || pd.status === "expired") {
      stopPasskeyPolling();
      return writePasskeyBridgeState({
        ...cur,
        status: "expired",
        error: "Passkey QR session expired — please try again.",
        updatedAt: Date.now(),
      });
    }
    if (pd.status === "rejected" || pd.status === "cancelled") {
      stopPasskeyPolling();
      return writePasskeyBridgeState({
        ...cur,
        status: "rejected",
        error: "Cancelled on mobile device.",
        updatedAt: Date.now(),
      });
    }
    if (pd.status === "completed" && pd.result) {
      stopPasskeyPolling();
      return writePasskeyBridgeState({
        ...cur,
        status: "completed",
        result: pd.result,
        error: "",
        updatedAt: Date.now(),
      });
    }
    return writePasskeyBridgeState({
      ...cur,
      expiresAt: pd.expiresAt || cur.expiresAt,
      updatedAt: Date.now(),
    });
  } catch {
    return cur;
  }
}

function startPasskeyPolling(sid) {
  stopPasskeyPolling();
  passkeyPollSid = sid;
  passkeyPollTimer = setInterval(() => {
    pollPasskeyBridgeOnce(sid).catch(() => {});
  }, 1500);
}

// ---------- Alarms & Window Close Listeners ----------

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === AUTO_LOCK_ALARM) {
    stopPasskeyPolling();
    await chrome.storage.session.remove(["activeWallet", "sessionAccounts", "decoyMode", PASSKEY_SESSION_KEY]);
    clearSessionSecrets();
    updateBadge(null);
  }
});

chrome.windows.onRemoved.addListener((windowId) => {
  for (const [reqId, entry] of pendingApprovals.entries()) {
    if (entry.windowId === windowId) {
      pendingApprovals.delete(reqId);
      entry.sendResponse({ ok: false, error: "User closed Bell Wallet approval window" });
    }
  }
});

async function openApprovalWindow(reqId, reqData, sendResponse) {
  pendingApprovals.set(reqId, { ...reqData, sendResponse, windowId: null, secretConsumed: false, createdAt: Date.now() });
  const url = chrome.runtime.getURL(`approve.html?reqId=${encodeURIComponent(reqId)}`);
  try {
    const win = await chrome.windows.create({ url, type: "popup", width: 416, height: 620, focused: true });
    const cur = pendingApprovals.get(reqId);
    if (cur && win) cur.windowId = win.id;
  } catch (err) {
    pendingApprovals.delete(reqId);
    sendResponse({ ok: false, error: err?.message || "Failed to open approval popup" });
  }
}

// ---------- Message Router ----------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") {
      sendResponse({ ok: false, error: "Invalid message" });
      return;
    }

    // 1. All EXT_* administrative messages MUST come exclusively from trusted Bell Wallet extension pages
    if (msg.type.startsWith("EXT_")) {
      if (!isTrustedExtensionSender(sender)) {
        sendResponse({ ok: false, error: "Unauthorized IPC sender" });
        return;
      }

      if (msg.type === "EXT_SET_SESSION") {
        const cleanActive = sanitizeSessionWallet(msg.wallet);
        const rawList = Array.isArray(msg.accounts) && msg.accounts.length
          ? msg.accounts
          : (cleanActive ? [cleanActive] : []);
        const sessionAccounts = rawList.map(sanitizeSessionWallet).filter(Boolean);
        // v4.1.1: capture signing secrets into worker RAM (they are NOT stored in the session bag).
        // NEVER wipe a live RAM secret just because a caller sent a secret-stripped wallet: the popup
        // re-broadcasts its sanitized session on every refreshAll(). Only EXT_LOCK_SESSION clears.
        for (const a of (Array.isArray(msg.accounts) ? msg.accounts : [])) {
          const k = secretKeyOf(a);
          const pub = String((a && a.ownerPub) || "").trim();
          const secret = String((a && a.ownerSecret) || "");
          if (/^S[A-Z2-7]{55}$/.test(secret)) {
            if (k) sessionSecrets.set(k, secret);
            if (pub) sessionSecrets.set(pub, secret);
          }
        }
        if (msg.wallet && msg.wallet.ownerSecret) {
          const k = secretKeyOf(msg.wallet);
          const pub = String(msg.wallet.ownerPub || "").trim();
          const secret = String(msg.wallet.ownerSecret);
          if (/^S[A-Z2-7]{55}$/.test(secret)) {
            if (k) sessionSecrets.set(k, secret);
            if (pub) sessionSecrets.set(pub, secret);
          }
        }
        await chrome.storage.session.set({
          activeWallet: cleanActive,
          sessionAccounts,
        });
        updateBadge(cleanActive);
        if (cleanActive) await resetAutoLock();
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === "EXT_GET_SESSION_SECRET") {
        // v4.6.0: popup signer hydration (trusted extension pages only).
        // Never caches or returns the plaintext master passcode over IPC.
        const { activeWallet } = await getSessionWallet();
        const k = activeWallet ? secretKeyOf(activeWallet) : "";
        const secret = (k && sessionSecrets.get(k))
          || (activeWallet?.ownerPub ? String(sessionSecrets.get(activeWallet.ownerPub) || "") : "");
        if (!secret) {
          sendResponse({ ok: false, error: "No signing secret in worker memory", secret: "" });
          return;
        }
        sendResponse({ ok: true, secret });
        return;
      }

      if (msg.type === "EXT_LOCK_SESSION") {
        stopPasskeyPolling();
        await chrome.storage.session.remove(["activeWallet", "sessionAccounts", "decoyMode", PASSKEY_SESSION_KEY]);
        clearSessionSecrets();
        updateBadge(null);
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === "EXT_SET_NETWORK") {
        const nextNet = msg.network === "mainnet" ? "mainnet" : "testnet";
        await chrome.storage.local.set({ bellNetwork: nextNet });
        sendResponse({ ok: true, network: nextNet, details: NETWORK_DETAILS[nextNet] });
        return;
      }

      if (msg.type === "EXT_GET_NETWORK") {
        const details = await getActiveNetwork();
        sendResponse({ ok: true, network: details.id, details });
        return;
      }

      if (msg.type === "EXT_OPEN_ONBOARDING") {
        await chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === "EXT_GET_PENDING") {
        const entry = pendingApprovals.get(msg.reqId);
        if (!entry) { sendResponse({ ok: false, error: "Request expired or not found" }); return; }
        if (!isApprovalWindowSender(sender, entry)) {
          sendResponse({ ok: false, error: "Unauthorized approval window" });
          return;
        }
        const { activeWallet } = await getSessionWallet();
        const netDetails = await getActiveNetwork();
        if (entry.expectedNetworkId && netDetails.id !== entry.expectedNetworkId) {
          sendResponse({ ok: false, error: "Active network changed while approval was opening — please retry." });
          return;
        }
        if (entry.expectedOwnerPub && activeWallet?.ownerPub && activeWallet.ownerPub !== entry.expectedOwnerPub) {
          sendResponse({ ok: false, error: "Active account changed while approval was opening — please retry." });
          return;
        }
        if (!entry.expectedOwnerPub && entry.method === "requestAccess" && activeWallet?.ownerPub) {
          entry.expectedOwnerPub = activeWallet.ownerPub;
        }
        // v4.1.0: no private key ever travels with the pending request, for ANY method.
        sendResponse({
          ok: true,
          request: { reqId: msg.reqId, method: entry.method, params: entry.params, origin: entry.origin, title: entry.title },
          wallet: sanitizePublicWallet(activeWallet),
          network: netDetails,
        });
        return;
      }

      if (msg.type === "EXT_GET_SIGNING_SECRET") {
        const entry = pendingApprovals.get(String(msg.reqId || ""));
        if (!entry) { sendResponse({ ok: false, error: "Request expired or not found" }); return; }
        if (!isApprovalWindowSender(sender, entry)) {
          sendResponse({ ok: false, error: "Unauthorized approval window" });
          return;
        }
        if (entry.secretConsumed) {
          sendResponse({ ok: false, error: "Signing secret already issued for this request" });
          return;
        }
        if (entry.method !== "signTransaction" && entry.method !== "signMessage" && entry.method !== "signAuthEntry") {
          sendResponse({ ok: false, error: "No signing secret required for this request" });
          return;
        }
        const { activeWallet } = await getSessionWallet();
        const netInfo = await getActiveNetwork();
        if (!activeWallet || !activeWallet.ownerPub) {
          sendResponse({ ok: false, error: "Wallet locked — reopen the extension popup to unlock again" });
          return;
        }
        if (activeWallet.frozen) {
          sendResponse({ ok: false, error: "Quantum Vault is frozen — signing blocked." });
          return;
        }
        if (!entry.expectedOwnerPub || activeWallet.ownerPub !== entry.expectedOwnerPub) {
          sendResponse({ ok: false, error: "Active account changed while approval was open — rejected." });
          return;
        }
        if (entry.expectedNetworkId && netInfo.id !== entry.expectedNetworkId) {
          sendResponse({ ok: false, error: "Active network changed while approval was open — rejected." });
          return;
        }
        const k = secretKeyOf(activeWallet);
        const secret = (k && sessionSecrets.get(k)) || sessionSecrets.get(activeWallet.ownerPub) || "";
        if (!secret) {
          sendResponse({ ok: false, error: "Wallet locked — reopen the extension popup to unlock again" });
          return;
        }
        entry.secretConsumed = true;
        sendResponse({ ok: true, ownerSecret: secret });
        return;
      }

      if (msg.type === "EXT_RESOLVE_PENDING") {
        const entry = pendingApprovals.get(msg.reqId);
        if (!entry) { sendResponse({ ok: false, error: "Request already handled" }); return; }
        if (!isApprovalWindowSender(sender, entry)) {
          sendResponse({ ok: false, error: "Unauthorized approval window" });
          return;
        }
        pendingApprovals.delete(msg.reqId);
        if (msg.approved) {
          const { activeWallet } = await getSessionWallet();
          const netInfo = await getActiveNetwork();
          let driftError = "";
          if (!activeWallet || !activeWallet.ownerPub) {
            driftError = "Wallet locked while approval was open — request cancelled.";
          } else if (!entry.expectedOwnerPub || activeWallet.ownerPub !== entry.expectedOwnerPub) {
            driftError = "Active account changed while approval was open — rejected.";
          } else if (entry.expectedNetworkId && netInfo.id !== entry.expectedNetworkId) {
            driftError = "Active network changed while approval was open — rejected.";
          } else if (entry.method !== "requestAccess" && activeWallet.frozen) {
            driftError = "Quantum Vault is frozen — signing blocked.";
          } else if (entry.method === "requestAccess" && msg.result?.address && msg.result.address !== activeWallet.ownerPub) {
            driftError = "Approved account address mismatch — rejected.";
          } else if (msg.result?.signerAddress && msg.result.signerAddress !== activeWallet.ownerPub) {
            driftError = "Signature signerAddress mismatch — rejected.";
          } else if (msg.result?.publicKey && msg.result.publicKey !== activeWallet.ownerPub) {
            driftError = "Signature publicKey mismatch — rejected.";
          }
          if (driftError) {
            entry.sendResponse({ ok: false, error: driftError });
            sendResponse({ ok: false, error: driftError });
            return;
          }
          if (entry.method === "requestAccess") {
            await setApprovedOrigin(entry.origin, {
              title: entry.title,
              ownerPub: activeWallet.ownerPub,
              networkId: netInfo.id,
            });
          }
          entry.sendResponse({ ok: true, result: msg.result });
          sendResponse({ ok: true });
          return;
        }
        entry.sendResponse({ ok: false, error: msg.error || "User rejected request" });
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === "EXT_REVOKE_ORIGIN") {
        const map = await revokeApprovedOrigin(msg.origin);
        sendResponse({ ok: true, origins: map });
        return;
      }

      if (msg.type === "EXT_TRIGGER_DURESS_LOCK") {
        const vaultId = String(msg.vaultId || "").trim();
        const duressSecret = String(msg.duressSecret || "").trim();
        const watchdogAlert = msg.watchdogAlert !== false;
        const dNet = NETWORK_DETAILS[msg.network === "mainnet" ? "mainnet" : "testnet"];
        // Fire silently in worker lifecycle so closing the popup cannot abort watchdog registration
        (async () => {
          if (vaultId && /^C[A-Z2-7]{55}$/.test(vaultId) && watchdogAlert) {
            await fetch(`${PASSKEY_BRIDGE_API}/api/watchdog/register`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ vaultId, autoExtend: true, network: dNet.id }),
            }).catch(() => {});
          }
          if (msg.signedLockXdr && typeof msg.signedLockXdr === "string") {
            await fetch(dNet.rpc, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method: "sendTransaction",
                params: { transaction: msg.signedLockXdr },
              }),
            }).catch(() => {});
          }
          // Intentionally avoid retaining duressSecret in worker memory
          void duressSecret;
        })();
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === "EXT_PASSKEY_START") {
        stopPasskeyPolling();
        const prev = await readPasskeyBridgeState();
        if (prev?.sid && prev.status === "pending") {
          fetch(`${PASSKEY_BRIDGE_API}/api/passkey-bridge/${encodeURIComponent(prev.sid)}/cancel`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ creatorToken: prev.creatorToken || "" }),
          }).catch(() => {});
        }
        const submitSecret = secureReqId();
        const submitSecretHash = await sha256HexStr(submitSecret);
        const r = await fetch(`${PASSKEY_BRIDGE_API}/api/passkey-bridge/create`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: String(msg.action || ""),
            walletId: String(msg.walletId || ""),
            challengeHex: String(msg.challengeHex || ""),
            credIdHex: String(msg.credIdHex || ""),
            label: String(msg.label || "Bell Wallet").slice(0, 64),
            summary: String(msg.summary || "").slice(0, 160),
            submitSecretHash,
          }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.ok || !d.sid || !isTrustedPasskeyBridgeUrl(d.url)) {
          sendResponse({ ok: false, error: d.error || "Invalid Passkey bridge session URL" });
          return;
        }
        const baseParsed = new URL(d.url);
        baseParsed.hash = `k=${submitSecret}`;
        const securedUrl = baseParsed.toString();
        const hybridParsed = new URL(d.url);
        hybridParsed.searchParams.set("hybrid", "1");
        hybridParsed.hash = `k=${submitSecret}`;
        const hybridUrl = hybridParsed.toString();
        const bridgeState = await writePasskeyBridgeState({
          sid: d.sid,
          // v4.1.0: creator token proves we own this bridge session (required to cancel it).
          creatorToken: String(d.creatorToken || ""),
          submitSecretHash,
          action: String(msg.action || ""),
          walletId: String(msg.walletId || ""),
          challengeHex: String(msg.challengeHex || ""),
          credIdHex: String(msg.credIdHex || ""),
          label: String(msg.label || "Bell Wallet").slice(0, 64),
          summary: String(msg.summary || "").slice(0, 160),
          url: securedUrl,
          hybridUrl,
          status: "pending",
          result: null,
          error: "",
          meta: msg.meta && typeof msg.meta === "object" ? msg.meta : null,
          createdAt: Date.now(),
          expiresAt: Number(d.expiresAt || (Date.now() + 180_000)),
          updatedAt: Date.now(),
        });
        startPasskeyPolling(d.sid);
        if (msg.openHybridImmediately) {
          chrome.tabs.create({ url: hybridUrl }).catch(() => {});
        }
        sendResponse({ ok: true, state: bridgeState });
        return;
      }

      if (msg.type === "EXT_PASSKEY_STATUS") {
        let cur = await readPasskeyBridgeState();
        if (msg.sid && cur && cur.sid !== msg.sid) {
          sendResponse({ ok: true, state: null });
          return;
        }
        if (cur && cur.status === "pending") {
          if (!passkeyPollTimer || passkeyPollSid !== cur.sid) {
            startPasskeyPolling(cur.sid);
          }
          if (Date.now() - Number(cur.updatedAt || 0) >= 1200) {
            cur = await pollPasskeyBridgeOnce(cur.sid);
          }
        }
        sendResponse({ ok: true, state: cur });
        return;
      }

      if (msg.type === "EXT_PASSKEY_CANCEL") {
        stopPasskeyPolling();
        const cur = await readPasskeyBridgeState();
        const targetSid = String(msg.sid || cur?.sid || "");
        if (!msg.clearOnly && targetSid && cur?.status === "pending") {
          fetch(`${PASSKEY_BRIDGE_API}/api/passkey-bridge/${encodeURIComponent(targetSid)}/cancel`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ creatorToken: cur?.creatorToken || "" }),
          }).catch(() => {});
        }
        await writePasskeyBridgeState(null);
        sendResponse({ ok: true });
        return;
      }

      sendResponse({ ok: false, error: `Unknown extension command: ${msg.type}` });
      return;
    }

    // 2. dApp Inpage Requests (content.js -> service worker): ALWAYS derive origin from sender.url, NEVER trust msg.origin!
    if (msg.type === "DAPP_REQUEST" || msg.type === "BELL_WALLET_INPAGE_REQ") {
      // v4.1.0 / MED-02: strictly require top-level frame (frameId === 0) and block non-local http:// origins.
      if (!sender || sender.id !== chrome.runtime.id || !sender.url || sender.frameId !== 0) {
        sendResponse({ ok: false, error: "Untrusted dApp sender" });
        return;
      }
      let origin = "";
      try {
        const parsed = new URL(sender.url);
        const isLocalHttp = parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
        if (parsed.protocol !== "https:" && !isLocalHttp) {
          sendResponse({ ok: false, error: "Unsupported dApp origin protocol (HTTPS required)" });
          return;
        }
        origin = parsed.origin;
      } catch {
        sendResponse({ ok: false, error: "Invalid sender URL" });
        return;
      }

      const { method, params } = msg;
      // MED-02: Never trust page-supplied msg.title on the approval card.
      const title = String(sender.tab?.title || origin).slice(0, 120);
      const { activeWallet } = await getSessionWallet();
      const approved = await getApprovedOrigins();
      const netInfo = await getActiveNetwork();
      const originMeta = approved[origin];
      const accountAllowed = Boolean(
        activeWallet?.ownerPub
        && originMeta?.accounts
        && typeof originMeta.accounts === "object"
        && originMeta.accounts[activeWallet.ownerPub] === netInfo.id,
      );
      // v4.1.0 / HIGH-02: a connection is only trusted on the exact network + account it was approved for.
      const isTrustedSite = Boolean(originMeta) && accountAllowed;

      if (method === "getNetwork" || method === "getNetworkDetails") {
        sendResponse({ ok: true, result: netInfo });
        return;
      }
      if (method === "isConnected") {
        sendResponse({ ok: true, result: { connected: isTrustedSite && Boolean(activeWallet), unlocked: Boolean(activeWallet) } });
        return;
      }
      if (method === "getAddress" || method === "getWalletState") {
        if (!isTrustedSite) { sendResponse({ ok: false, error: "Origin not connected. Call bellWallet.requestAccess() first." }); return; }
        if (!activeWallet) { sendResponse({ ok: false, error: "Bell Wallet is locked. Open the extension popup to unlock." }); return; }
        sendResponse({
          ok: true,
          result: {
            address: activeWallet.ownerPub,
            walletId: activeWallet.walletId || "",
            mode: activeWallet.walletId && activeWallet.mode === 1 ? "PQ_SHIELD" : "STANDARD",
            postQuantum: Boolean(activeWallet.walletId && activeWallet.mode === 1),
            frozen: Boolean(activeWallet.frozen),
            coldPqMode: Boolean(activeWallet.coldPqMode),
            network: netInfo.network,
            networkId: netInfo.id,
          },
        });
        return;
      }
      if (method === "requestAccess" || method === "signTransaction" || method === "signMessage" || method === "signAuthEntry") {
        if ((method === "signTransaction" || method === "signMessage" || method === "signAuthEntry") && !isTrustedSite) {
          sendResponse({ ok: false, error: "Site not authorized. Call bellWallet.requestAccess() first." });
          return;
        }
        pruneExpiredApprovals();
        const reqId = `req_${Date.now()}_${secureReqId()}`;
        // v4.1.0: throttle approval popups per origin + bound the number of concurrent requests.
        const nowMs = Date.now();
        const prevAt = Number(lastApprovalAt.get(origin) || 0);
        if (nowMs - prevAt < 3500) {
          sendResponse({ ok: false, error: "Too many approval requests — please wait a few seconds." });
          return;
        }
        if (pendingApprovals.size >= 8) {
          sendResponse({ ok: false, error: "Too many pending Bell Wallet approvals — finish or reject one first." });
          return;
        }
        lastApprovalAt.set(origin, nowMs);
        await openApprovalWindow(reqId, {
          method,
          params,
          origin,
          title,
          expectedOwnerPub: activeWallet?.ownerPub || "",
          expectedNetworkId: netInfo.id,
        }, sendResponse);
        return;
      }
      sendResponse({ ok: false, error: `Unsupported Bell Wallet method: ${method}` });
      return;
    }

    sendResponse({ ok: false, error: `Unsupported message type: ${msg.type}` });
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || "Unexpected service worker error" });
  });
  return true;
});
