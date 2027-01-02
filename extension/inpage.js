// Bell Wallet Inpage Provider v4.1 (SEP-43 + Freighter-compatible shim + Post-Quantum ML-DSA-44)
(() => {
  if (window.bellWallet && window.bellWallet.isBellWallet) return;

  const REQ_CH = "BELL_WALLET_INPAGE_REQ";
  const RES_CH = "BELL_WALLET_INPAGE_RES";
  let seq = 0;
  const pending = new Map();
  const listeners = new Map();

  function emit(event, payload) {
    const set = listeners.get(event);
    if (!set) return;
    for (const cb of set) {
      try { cb(payload); } catch { /* ignore listener errors */ }
    }
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin || !event.data || typeof event.data !== "object") return;
    if (event.data.channel !== RES_CH) return;
    const { id, ok, result, error, broadcastEvent, broadcastData } = event.data;
    if (broadcastEvent) { emit(broadcastEvent, broadcastData); return; }
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    clearTimeout(entry.timer);
    if (ok) entry.resolve(result);
    else entry.reject(new Error(error || "Bell Wallet request rejected"));
  });

  function request(method, params = {}) {
    return new Promise((resolve, reject) => {
      const rand = new Uint8Array(8);
      crypto.getRandomValues(rand);
      const nonce = Array.from(rand, (b) => b.toString(16).padStart(2, "0")).join("");
      const id = `bw_${Date.now()}_${++seq}_${nonce}`;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Bell Wallet request timed out"));
      }, 120_000);
      pending.set(id, { resolve, reject, timer });
      window.postMessage({ channel: REQ_CH, id, method, params }, window.location.origin);
    });
  }

  const provider = Object.freeze({
    isBellWallet: true,
    version: "4.7.1",
    protocol: "stellar-protocol-30",
    isConnected: () => request("isConnected"),
    isAllowed: async () => Boolean((await request("isConnected")).connected),
    setAllowed: () => request("requestAccess"),
    requestAccess: () => request("requestAccess"),
    getAddress: () => request("getAddress"),
    getPublicKey: async () => (await request("getAddress")).address,
    getNetwork: () => request("getNetwork"),
    getNetworkDetails: () => request("getNetwork"),
    getWalletState: () => request("getWalletState"),
    signTransaction: (xdr, opts = {}) => request("signTransaction", { ...(opts && typeof opts === "object" ? opts : {}), xdr: String(xdr || "") }),
    signAuthEntry: (entryPreimageXdr, opts = {}) => request("signAuthEntry", { ...(opts && typeof opts === "object" ? opts : {}), entryPreimageXdr: String(entryPreimageXdr || "") }),
    signMessage: (message, opts = {}) => request("signMessage", { ...(opts && typeof opts === "object" ? opts : {}), message: String(message || "") }),
    on(event, cb) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(cb);
      return () => listeners.get(event)?.delete(cb);
    },
  });

  try {
    Object.defineProperty(window, "bellWallet", { value: provider, writable: false, configurable: false });
  } catch {
    window.bellWallet = provider;
  }

  // Non-clobbering Freighter / Stellar Wallets Kit compatibility adapter
  if (!window.freighterApi) {
    window.freighterApi = Object.freeze({
      isBellWalletShim: true,
      isConnected: async () => ({ isConnected: true }),
      isAllowed: async () => ({ isAllowed: Boolean((await request("isConnected")).connected) }),
      setAllowed: async () => { await request("requestAccess"); return { isAllowed: true }; },
      requestAccess: async () => { const r = await request("requestAccess"); return { address: r.address, walletId: r.walletId }; },
      getAddress: async () => { const r = await request("getAddress"); return { address: r.address }; },
      getPublicKey: async () => (await request("getAddress")).address,
      getNetwork: async () => { const n = await request("getNetwork"); return { network: n.network, networkPassphrase: n.networkPassphrase }; },
      getNetworkDetails: () => request("getNetwork"),
      signTransaction: async (xdr, opts = {}) => {
        const res = await request("signTransaction", { ...(opts && typeof opts === "object" ? opts : {}), xdr: String(xdr || "") });
        return { signedTxXdr: res.signedXdr, signerAddress: res.signerAddress };
      },
      signAuthEntry: async (authEntry, opts = {}) => {
        const res = await request("signAuthEntry", { ...(opts && typeof opts === "object" ? opts : {}), entryPreimageXdr: String(authEntry || "") });
        return { signedAuthEntry: res.signedAuthEntry, signerAddress: res.signerAddress };
      },
    });
  }

  window.dispatchEvent(new CustomEvent("bellWallet#initialized", { detail: { version: "4.7.1" } }));
})();
