# @bellwallet/stellar-wallets-kit

SEP-43 / `StellarWalletsKit` `ISupportedWallet` adapter for **Bell Wallet v4.7.0+** (with Soroban RPC `simulateTransaction` preview & `signAuthEntry`).

## Usage

```js
import { BellWalletModule, BELL_WALLET_ID } from "@bellwallet/stellar-wallets-kit";

const bell = new BellWalletModule();
if (await bell.isAvailable()) {
  const { address } = await bell.getAddress();
  const { signedTxXdr } = await bell.signTransaction(xdr, { networkPassphrase });
  const { signedAuthEntry } = await bell.signAuthEntry(preimageXdr, { networkPassphrase });
}
```
