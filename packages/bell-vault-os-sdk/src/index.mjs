export * from "./capabilities.mjs";
export * from "./config-codecs.mjs";

import { describeCapabilities, validateInstallRequest } from "./capabilities.mjs";

/**
 * Bridges any SEP-43 / BellWalletModule provider (see packages/bell-wallet-kit)
 * with Bell Vault OS manifest validation and capability introspection helpers.
 */
export function createVaultOsWalletAdapter(walletProvider) {
  if (!walletProvider || typeof walletProvider !== "object") {
    throw new TypeError("walletProvider is required");
  }
  return {
    provider: walletProvider,
    async isAvailable() {
      if (typeof walletProvider.isAvailable === "function") {
        return Boolean(await walletProvider.isAvailable());
      }
      return Boolean(walletProvider.isBellWallet);
    },
    async getAccount() {
      if (typeof walletProvider.getAddress === "function") {
        return walletProvider.getAddress();
      }
      if (typeof walletProvider.requestAccess === "function") {
        return walletProvider.requestAccess();
      }
      throw new Error("walletProvider does not expose getAddress or requestAccess");
    },
    async signTransaction(xdr, opts = {}) {
      return walletProvider.signTransaction(xdr, opts);
    },
    async signAuthEntry(authEntry, opts = {}) {
      if (typeof walletProvider.signAuthEntry !== "function") {
        throw new Error("walletProvider does not support SEP-43 signAuthEntry");
      }
      return walletProvider.signAuthEntry(authEntry, opts);
    },
    inspectCapabilities(mask, lang = "en") {
      return describeCapabilities(mask, lang);
    },
    preflightInstall(manifest, grantedCaps) {
      return validateInstallRequest(manifest, grantedCaps);
    },
  };
}
