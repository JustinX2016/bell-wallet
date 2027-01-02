// Bell Wallet Android (v4.8.0) - Chrome Extension API Shim for Capacitor 6 & Mobile WebView
// Allows reusing 100% of the audited extension/popup.js & onboarding.js crypto core without forking.
// SECURITY INVARIANT: session storage & secrets stay strictly in RAM (never persisted to disk).

export function createChromeShim({
  localStore = typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null,
  capacitor = typeof globalThis.window !== "undefined" ? globalThis.window.Capacitor : null,
  navigate = (url) => {
    if (typeof globalThis.window !== "undefined") globalThis.window.location.href = url;
  },
  openExternal = (url) => {
    if (typeof globalThis.window !== "undefined") globalThis.window.open(url, "_blank", "noopener,noreferrer");
  },
  sessionTtlMs = 15 * 60 * 1000,
  bgLockGraceMs = 30 * 1000,
  now = () => Date.now(),
} = {}) {
  const PREFIX = "bell_m_";
  const INTERNAL_PAGES = new Set(["index.html", "onboarding.html", "cold-signer.html"]);
  const ramSession = new Map();
  const memFallback = new Map();
  const passkeySessions = new Map();
  const prefPlugin = capacitor?.Plugins?.Preferences || null;

  function resolveInternalPage(raw) {
    const s = String(raw || "").trim();
    if (!s || /[\r\n\0\\]/.test(s) || s.includes("..")) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null;
    const stripped = s.replace(/^\.?\//, "");
    const base = stripped.split(/[?#]/, 1)[0];
    if (!INTERNAL_PAGES.has(base)) return null;
    return `./${stripped}`;
  }

  function isSafeExternalUrl(raw) {
    try {
      const u = new URL(String(raw || "").trim());
      return u.protocol === "https:";
    } catch {
      return false;
    }
  }

  function isSessionExpired() {
    if (!ramSession.has("bell_session_secret")) return false;
    const ts = Number(ramSession.get("bell_session_ts") || 0);
    if (!ts) return true;
    return now() - ts > sessionTtlMs;
  }

  function wipeSession() {
    ramSession.delete("bell_session_secret");
    ramSession.delete("bell_session_passcode");
    ramSession.delete("bell_session_ts");
    ramSession.clear();
  }

  function randomHex(byteLen = 12) {
    const bytes = new Uint8Array(byteLen);
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      throw new Error("CSPRNG unavailable");
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function readRaw(key) {
    if (localStore) {
      const v = localStore.getItem(PREFIX + key);
      if (v === null || v === undefined) return undefined;
      try {
        return JSON.parse(v);
      } catch {
        return v;
      }
    }
    return memFallback.get(key);
  }

  function writeRaw(key, value) {
    if (localStore) {
      localStore.setItem(PREFIX + key, JSON.stringify(value));
    } else {
      memFallback.set(key, value);
    }
    if (prefPlugin && typeof prefPlugin.set === "function") {
      try {
        prefPlugin.set({ key: PREFIX + key, value: JSON.stringify(value) });
      } catch {
        /* ignore async bridge errors */
      }
    }
  }

  function removeRaw(key) {
    if (localStore) {
      localStore.removeItem(PREFIX + key);
    } else {
      memFallback.delete(key);
    }
    if (prefPlugin && typeof prefPlugin.remove === "function") {
      try {
        prefPlugin.remove({ key: PREFIX + key });
      } catch {
        /* ignore */
      }
    }
  }

  function resolveKeys(storeGet, keys) {
    const out = {};
    if (keys === null || keys === undefined) return out;
    if (typeof keys === "string") {
      const v = storeGet(keys);
      if (v !== undefined) out[keys] = v;
      return out;
    }
    if (Array.isArray(keys)) {
      for (const k of keys) {
        const v = storeGet(k);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if (typeof keys === "object") {
      for (const [k, defVal] of Object.entries(keys)) {
        const v = storeGet(k);
        out[k] = v !== undefined ? v : defVal;
      }
    }
    return out;
  }

  const storageLocal = {
    async get(keys) {
      return resolveKeys(readRaw, keys);
    },
    async set(items) {
      if (!items || typeof items !== "object") return;
      for (const [k, v] of Object.entries(items)) writeRaw(k, v);
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) removeRaw(k);
    },
    async clear() {
      if (localStore) {
        const toDel = [];
        for (let i = 0; i < localStore.length; i += 1) {
          const k = localStore.key(i);
          if (k && k.startsWith(PREFIX)) toDel.push(k);
        }
        toDel.forEach((k) => localStore.removeItem(k));
      } else {
        memFallback.clear();
      }
    },
  };

  // Strict RAM-only session store (never written to localStorage or Preferences)
  const storageSession = {
    async get(keys) {
      if (isSessionExpired()) wipeSession();
      return resolveKeys((k) => ramSession.get(k), keys);
    },
    async set(items) {
      if (!items || typeof items !== "object") return;
      for (const [k, v] of Object.entries(items)) ramSession.set(k, v);
      if ("bell_session_secret" in items) ramSession.set("bell_session_ts", now());
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) ramSession.delete(k);
    },
    async clear() {
      wipeSession();
    },
  };

  async function handleMessage(msg = {}) {
    const type = String(msg?.type || "");

    if (type === "EXT_SET_SESSION") {
      const secret = msg.secret || msg.wallet?.ownerSecret;
      if (secret) ramSession.set("bell_session_secret", String(secret));
      if (msg.passcode) ramSession.set("bell_session_passcode", String(msg.passcode));
      if (msg.duress !== undefined) ramSession.set("bell_session_duress", Boolean(msg.duress));
      if (msg.wallet && typeof msg.wallet === "object") {
        const { ownerSecret, pqSkHex, pqSeedHex, mnemonic, ...safeWallet } = msg.wallet;
        ramSession.set("activeWallet", safeWallet);
      }
      if (Array.isArray(msg.accounts)) {
        ramSession.set(
          "sessionAccounts",
          msg.accounts.map((a) => {
            if (!a || typeof a !== "object") return a;
            const { ownerSecret, pqSkHex, pqSeedHex, mnemonic, ...safeAcc } = a;
            return safeAcc;
          }),
        );
      }
      ramSession.set("bell_session_ts", now());
      return { ok: true };
    }

    if (type === "EXT_GET_SESSION_SECRET") {
      if (isSessionExpired()) {
        wipeSession();
        return { ok: false, secret: "", expired: true };
      }
      const secret = ramSession.get("bell_session_secret") || "";
      if (!secret) return { ok: false, secret: "" };
      ramSession.set("bell_session_ts", now());
      return { ok: true, secret: String(secret) };
    }

    if (type === "EXT_LOCK_SESSION") {
      wipeSession();
      return { ok: true, locked: true };
    }

    if (type === "EXT_TRIGGER_DURESS_LOCK") {
      wipeSession();
      ramSession.set("bell_session_duress", true);
      writeRaw("bell_last_lock_mode", "duress");
      return { ok: true, duress: true };
    }

    if (type === "EXT_OPEN_ONBOARDING") {
      navigate("./onboarding.html");
      return { ok: true };
    }

    if (type === "EXT_SET_NETWORK") {
      const net = msg.network === "mainnet" ? "mainnet" : "testnet";
      writeRaw("bell_network", net);
      return { ok: true, network: net };
    }

    if (type === "EXT_REVOKE_ORIGIN") {
      const origin = String(msg.origin || "").trim();
      const current = readRaw("bell_ext_permissions");
      if (current && typeof current === "object" && origin in current) {
        delete current[origin];
        writeRaw("bell_ext_permissions", current);
      }
      return { ok: true };
    }

    if (type === "EXT_PASSKEY_START") {
      const sid = `m-${now()}-${randomHex(12)}`;
      const state = {
        sid,
        status: "waiting",
        challengeHex: String(msg.challengeHex || ""),
        kind: String(msg.kind || "auth"),
        createdAt: now(),
      };
      passkeySessions.set(sid, state);
      return { ok: true, sid, state };
    }

    if (type === "EXT_PASSKEY_STATUS") {
      const sid = msg.sid;
      if (sid) return { ok: true, state: passkeySessions.get(sid) || null };
      const latest = Array.from(passkeySessions.values()).pop() || null;
      return { ok: true, state: latest };
    }

    if (type === "EXT_PASSKEY_CANCEL") {
      if (msg.sid) passkeySessions.delete(msg.sid);
      else passkeySessions.clear();
      return { ok: true };
    }

    return { ok: true, unhandled: type };
  }

  return {
    storage: { local: storageLocal, session: storageSession },
    runtime: {
      id: "site.astroteam.bellwallet.android",
      getURL: (rel) => `./${String(rel || "").replace(/^\/+/, "")}`,
      sendMessage: handleMessage,
      onMessage: { addListener() {}, removeListener() {} },
    },
    tabs: {
      async create({ url } = {}) {
        const target = String(url || "").trim();
        if (!target) return { blocked: true };
        const internal = resolveInternalPage(target);
        if (internal) {
          navigate(internal);
          return { url: internal };
        }
        if (isSafeExternalUrl(target)) {
          openExternal(target);
          return { url: target };
        }
        return { blocked: true };
      },
    },
    action: {
      async openPopup() {
        navigate("./index.html");
      },
    },
    windows: {
      async create({ url } = {}) {
        const internal = resolveInternalPage(url);
        if (!internal) return { blocked: true };
        navigate(internal);
        return { url: internal };
      },
    },
    _bgLockGraceMs: bgLockGraceMs,
  };
}

// Auto-install synchronously inside browser / Capacitor Android WebView
if (typeof globalThis.window !== "undefined" && (!globalThis.chrome || !globalThis.chrome.runtime?.id)) {
  const shim = createChromeShim();
  const bgGraceMs = shim._bgLockGraceMs || 30 * 1000;
  delete shim._bgLockGraceMs;
  globalThis.chrome = shim;

  let bgSince = 0;
  const handleAppHidden = () => {
    if (!bgSince) bgSince = Date.now();
  };
  const handleAppVisible = () => {
    if (bgSince && Date.now() - bgSince >= bgGraceMs) {
      shim.runtime.sendMessage({ type: "EXT_LOCK_SESSION" });
      try {
        globalThis.window.dispatchEvent(new CustomEvent("bell:session-locked"));
      } catch {
        /* ignore */
      }
    }
    bgSince = 0;
  };

  if (globalThis.document && typeof globalThis.document.addEventListener === "function") {
    globalThis.document.addEventListener("visibilitychange", () => {
      if (globalThis.document.hidden) handleAppHidden();
      else handleAppVisible();
    });
  }

  // Handle Android hardware Back button & background auto-lock cleanly via Capacitor App plugin
  const appPlugin = globalThis.window.Capacitor?.Plugins?.App;
  if (appPlugin && typeof appPlugin.addListener === "function") {
    appPlugin.addListener("appStateChange", ({ isActive } = {}) => {
      if (isActive) handleAppVisible();
      else handleAppHidden();
    });
    appPlugin.addListener("backButton", () => {
      const home = globalThis.document?.getElementById("v-home");
      if (home && !home.classList.contains("active")) {
        const homeBtn = globalThis.document?.querySelector('[data-dock="home"]');
        if (homeBtn) {
          homeBtn.click();
          return;
        }
      }
      if (globalThis.window.location.pathname.endsWith("cold-signer.html")) {
        globalThis.window.location.href = "./index.html";
        return;
      }
      if (typeof appPlugin.exitApp === "function") appPlugin.exitApp();
    });
  }
}
