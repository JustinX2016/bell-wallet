// Bell Wallet MV3 Background Service Worker v3.2.1
// Zero-Data-Loss upgrade migrations, first-install onboarding, multi-account session, auto-lock & dApp approvals.

const AUTO_LOCK_ALARM = "bell_wallet_autolock";
const STORAGE_SCHEMA_VERSION = 3;
const NETWORK_INFO = {
  network: "TESTNET",
  networkPassphrase: "Test SDF Network ; September 2015",
  rpc: "https://soroban-testnet.stellar.org",
  relayer: "https://bell.astroteam.site/api/health",
};

const pendingApprovals = new Map();

// Additive-only, idempotent storage migration on extension install/update.
// NEVER overwrites or deletes existing encrypted vaults, backups, accounts, contacts, tokens, or origins.
async function runExtensionMigrations(details) {
  try {
    const manifestVer = chrome.runtime.getManifest?.().version || "3.2.1";
    const cur = await chrome.storage.local.get([
      "bellExtensionMeta",
      "bellAccountsMeta",
      "customTokens",
      "approvedOrigins",
      "autoLockMinutes",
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

async function getAutoLockMinutes() {
  const data = await chrome.storage.local.get(["autoLockMinutes"]);
  const m = Number(data.autoLockMinutes || 15);
  return Number.isFinite(m) && m >= 1 && m <= 120 ? m : 15;
}

async function getSessionWallet() {
  const data = await chrome.storage.session.get(["activeWallet", "decoyMode"]);
  return { activeWallet: data.activeWallet || null, decoyMode: Boolean(data.decoyMode) };
}

async function getApprovedOrigins() {
  const data = await chrome.storage.local.get(["approvedOrigins"]);
  return data.approvedOrigins && typeof data.approvedOrigins === "object" ? data.approvedOrigins : {};
}

async function setApprovedOrigin(origin, meta) {
  const map = await getApprovedOrigins();
  map[origin] = { origin, title: meta.title || origin, connectedAt: new Date().toISOString() };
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

function updateBadge(wallet, decoyMode) {
  if (!wallet) { chrome.action.setBadgeText({ text: "" }); return; }
  if (decoyMode) {
    chrome.action.setBadgeText({ text: "STD" });
    chrome.action.setBadgeBackgroundColor({ color: "#1466ff" });
    return;
  }
  if (wallet.frozen || wallet.duress) {
    chrome.action.setBadgeText({ text: "LOCK" });
    chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
  } else if (wallet.mode === 1) {
    chrome.action.setBadgeText({ text: "PQ" });
    chrome.action.setBadgeBackgroundColor({ color: "#0d9488" });
  } else {
    chrome.action.setBadgeText({ text: "STD" });
    chrome.action.setBadgeBackgroundColor({ color: "#1466ff" });
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === AUTO_LOCK_ALARM) {
    await chrome.storage.session.remove(["activeWallet", "sessionAccounts", "decoyMode"]);
    updateBadge(null, false);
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
  pendingApprovals.set(reqId, { ...reqData, sendResponse, windowId: null });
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

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (!msg || typeof msg !== "object") { sendResponse({ ok: false, error: "Invalid message" }); return; }

    if (msg.type === "EXT_SET_SESSION") {
      const sessionAccounts = Array.isArray(msg.accounts) && msg.accounts.length
        ? msg.accounts
        : (msg.wallet ? [msg.wallet] : []);
      await chrome.storage.session.set({
        activeWallet: msg.wallet || null,
        sessionAccounts,
        decoyMode: Boolean(msg.decoyMode),
      });
      updateBadge(msg.wallet || null, Boolean(msg.decoyMode));
      if (msg.wallet) await resetAutoLock();
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "EXT_LOCK_SESSION") {
      await chrome.storage.session.remove(["activeWallet", "sessionAccounts", "decoyMode"]);
      updateBadge(null, false);
      sendResponse({ ok: true });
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
      const { activeWallet, decoyMode } = await getSessionWallet();
      sendResponse({
        ok: true,
        request: { reqId: msg.reqId, method: entry.method, params: entry.params, origin: entry.origin, title: entry.title },
        wallet: activeWallet,
        decoyMode,
      });
      return;
    }

    if (msg.type === "EXT_RESOLVE_PENDING") {
      const entry = pendingApprovals.get(msg.reqId);
      if (!entry) { sendResponse({ ok: false, error: "Request already handled" }); return; }
      pendingApprovals.delete(msg.reqId);
      if (msg.approved && entry.method === "requestAccess") {
        await setApprovedOrigin(entry.origin, { title: entry.title });
      }
      entry.sendResponse(msg.approved ? { ok: true, result: msg.result } : { ok: false, error: msg.error || "User rejected request" });
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "EXT_REVOKE_ORIGIN") {
      const map = await revokeApprovedOrigin(msg.origin);
      sendResponse({ ok: true, origins: map });
      return;
    }

    if (msg.type === "DAPP_REQUEST") {
      const { method, params, origin, title } = msg;
      const { activeWallet, decoyMode } = await getSessionWallet();
      const approved = await getApprovedOrigins();
      const isTrustedSite = Boolean(approved[origin]);

      if (method === "getNetwork") { sendResponse({ ok: true, result: NETWORK_INFO }); return; }
      if (method === "isConnected") {
        sendResponse({ ok: true, result: { connected: isTrustedSite && Boolean(activeWallet), unlocked: Boolean(activeWallet) } });
        return;
      }
      if (method === "getAddress" || method === "getWalletState") {
        if (!isTrustedSite) { sendResponse({ ok: false, error: "Origin not connected. Call bellWallet.requestAccess() first." }); return; }
        if (!activeWallet) { sendResponse({ ok: false, error: "Bell Wallet is locked. Open the extension popup to unlock." }); return; }
        await resetAutoLock();
        sendResponse({
          ok: true,
          result: {
            address: activeWallet.ownerPub,
            walletId: activeWallet.walletId,
            mode: decoyMode ? "STANDARD" : (activeWallet.mode === 1 ? "PQ_SHIELD" : "STANDARD"),
            postQuantum: !decoyMode && activeWallet.mode === 1,
            frozen: !decoyMode && Boolean(activeWallet.frozen),
            network: "TESTNET",
          },
        });
        return;
      }
      if (method === "requestAccess" || method === "signTransaction" || method === "signMessage") {
        if ((method === "signTransaction" || method === "signMessage") && !isTrustedSite) {
          sendResponse({ ok: false, error: "Site not authorized. Call bellWallet.requestAccess() first." });
          return;
        }
        const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await openApprovalWindow(reqId, { method, params, origin, title }, sendResponse);
        return;
      }
      sendResponse({ ok: false, error: `Unsupported Bell Wallet method: ${method}` });
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || "Unexpected service worker error" });
  });
  return true;
});
