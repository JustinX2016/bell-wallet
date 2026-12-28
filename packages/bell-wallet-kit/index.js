// StellarWalletsKit / SEP-43 ISupportedWallet adapter for Bell Wallet Extension (v4.7.0+)
export const BELL_WALLET_ID = "bell-wallet";

function getProvider() {
  if (typeof window === "undefined") return null;
  if (window.bellWallet && window.bellWallet.isBellWallet) return window.bellWallet;
  return null;
}

export class BellWalletModule {
  constructor() {
    this.productId = BELL_WALLET_ID;
    this.productName = "Bell Wallet";
    this.productUrl = "https://bell.astroteam.site/wallet/";
    this.productIcon = "https://bell.astroteam.site/wallet/assets/icon-128.png";
  }

  async isAvailable() {
    return Boolean(getProvider());
  }

  async getAddress() {
    const p = getProvider();
    if (!p) throw new Error("Bell Wallet extension is not installed.");
    const res = await p.requestAccess();
    return { address: res.address, walletId: res.walletId || "", mode: res.mode || "STANDARD" };
  }

  async getNetwork() {
    const p = getProvider();
    if (!p) throw new Error("Bell Wallet extension is not installed.");
    const n = await p.getNetwork();
    return { network: n.network, networkPassphrase: n.networkPassphrase };
  }

  async signTransaction(xdr, opts = {}) {
    const p = getProvider();
    if (!p) throw new Error("Bell Wallet extension is not installed.");
    const res = await p.signTransaction(xdr, opts);
    return {
      signedTxXdr: res.signedXdr || res.signedTxXdr,
      signerAddress: res.signerAddress || opts.address || "",
    };
  }

  async signAuthEntry(authEntry, opts = {}) {
    const p = getProvider();
    if (!p) throw new Error("Bell Wallet extension is not installed.");
    const res = await p.signAuthEntry(authEntry, opts);
    return {
      signedAuthEntry: res.signedAuthEntry,
      signerAddress: res.signerAddress || opts.address || "",
    };
  }

  async signMessage(message, opts = {}) {
    const p = getProvider();
    if (!p) throw new Error("Bell Wallet extension is not installed.");
    const res = await p.signMessage(message, opts);
    return {
      signedMessage: res.signatureHex || res.signedMessage || "",
      signerAddress: res.publicKey || res.publicKeyHex || "",
      algorithm: res.algorithm || "Ed25519",
    };
  }
}

export default BellWalletModule;
