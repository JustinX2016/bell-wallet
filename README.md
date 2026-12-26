# Bell Wallet (`v4.0.0`) — The Guarded Stellar Wallet

**Open-source, non-custodial Stellar wallet combining everyday Mainnet & Testnet Checking (`G…`) with an opt-in Soroban Protocol 30 Quantum Vault (`C…`) — English Default + full EN/VI support — sibling product to [Bell Vault](https://github.com/JustinX2016/bell-vault).**

- **Product Homepage**: https://bell.astroteam.site/wallet/
- **Chrome / Brave / Edge Extension (`v4.0.0` MV3 — Flagship Surface)**: [`extension/`](./extension) · [Download `v4.0.0` CWS `.zip`](https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v4.0.0-cws.zip)
- **Web App & Pro Vault Portal (Offline PWA)**: https://bell.astroteam.site/wallet/app/
- **0-Gas Passkey Signer Bridge (FIDO2 P-256 + WebCrypto PoP)**: https://bell.astroteam.site/wallet/p.html
- **Mobile Native (`mobile/`)**: *Frozen / Coming Soon — use the Chrome Extension MV3 or Offline Web PWA while shared native plugins are developed.*
- **Documentation**: [`docs/SECURITY_AUDIT.md`](./docs/SECURITY_AUDIT.md) · [`docs/PRIVACY.md`](./docs/PRIVACY.md) · [`docs/CHROME_WEB_STORE_LISTING.md`](./docs/CHROME_WEB_STORE_LISTING.md) · [`docs/DORAHACKS_SUBMISSION.md`](./docs/DORAHACKS_SUBMISSION.md)
- **SEP-55 Provenance & CI**: [`release.yml`](./.github/workflows/release.yml) · [`build-apps.yml`](./.github/workflows/build-apps.yml)

---

## What's New in `v4.0.0`

### 1. Checking (`G…`) + Opt-In Quantum Vault (`C…`) Dual-Bucket Architecture
- **Checking (`G…`) on Stellar Mainnet & Testnet**: Standards-compliant 12-word BIP-39 / SEP-0005 (`m/44'/148'/0'`) account ready in ~1 second (0 on-chain TXs) with a mandatory 2-word backup verification quiz. Directly compatible with CEX deposits, Freighter-compatible dApps (`window.bellWallet` + non-clobbering Freighter shim), and **1-TX Direct Horizon DEX Swap (`XLM ⇄ USDC`)** with automatic USDC trustline creation.
- **Quantum Vault (`C…`) — Protocol 30 Testnet Preview**: Atomic 1-TX `init_shielded(...)` deployment using a **deterministic contract salt** (`SHA-256("bell-wallet-v4:" || ownerPub || vaultIndex)`). Restoring your 12-word phrase alone automatically rediscovers both `Checking (G…)` and `Quantum Vault (C…)` via offline `predictContractId()` + Horizon legacy contract scan, and verifies on-chain `WalletStatus.mldsa_pk_hash` to warn immediately if keys were rotated.
- **Zero Relayer SPOF**: Shared [`web/soroban-client.js`](./web/soroban-client.js) queries `horizon.stellar.org`, `mainnet.sorobanrpc.com`, `horizon-testnet.stellar.org`, and `soroban-testnet.stellar.org` directly for balances, Horizon + Soroban contract events activity, and DEX strict-send path quotes.

### 2. Contract & Security Hardening (`v4.0.0`)
- **Closed 20s `execute_fast_exit` Bypass**: Enforces `MIN_EXIT_COOLDOWN = 17_280` ledgers (~24 hours) on-chain in `enable_pq_shield`, `init_shielded`, and `set_schedule`, and enforces `require_solo(&env)` on BOTH `request_fast_exit` and `execute_fast_exit` so 2-of-3 Guardians can never be bypassed by a single classical key.
- **Independent Per-Asset Spending & Anti-Phishing Caps**: `set_asset_limit(asset, daily_limit, untrusted_limit, sig_mldsa)` separates `XLM` (`ASSET_XLM = 2`) and `USDC` (`ASSET_PRIMARY = 1`) allowances on-chain so an XLM cap never unlocks USDC spending. Deleting an Address Book contact calls `set_trusted_contact(addr, false)` on-chain when Quantum Shield is active.
- **WebAuthn UV Enforcement & Cryptographic PoP**: Contract `verify_webauthn_challenge` requires `(flags & 0x05) == 0x05` (both User Present and User Verified). Mobile Passkey registration (`web/p.html` + `web/passkey-bridge.js`) immediately runs a Proof-of-Possession `navigator.credentials.get(...)` verified locally via WebCrypto (`verifyWebAuthnAssertionLocal`) before submitting `set_passkey` on-chain. Passkey polling runs inside `extension/background.js` so Hybrid Bluetooth/PC flows survive popup closure.
- **Session Isolation & Optional Cold-PQ Mode**: `extension/background.js` validates `sender.id === chrome.runtime.id` (and trusted `sender.url` origin) on all IPC calls and strips `mnemonic`, `pqSkHex`, and `pqSeedHex` from `chrome.storage.session`. Optional **Cold-PQ Mode** removes the `ML-DSA-44` secret from Chrome entirely, trapping browser compromise inside on-chain daily caps.
- **Hardened Local Encryption & Unified `.bellkey.json` v3**: Memory-Hard 4 MB ROMix + `600,000` PBKDF2-SHA256 + `AES-256-GCM` with backward-compatible decryption across v1/v2/v3 vaults and unified `normalizeVaultSnapshot()` normalization across Extension and Web Studio.
- **Ruthless Declutter**: Removed unimplemented/stub consumer UI features and dead `EURC` swap pairs to keep the flagship extension focused on verified, auditable security primitives. `contracts/bell_yield_pool` is locked down with per-depositor balance tracking (`DEFAULT_APY_BPS = 0`) for workspace test safety.

---

## Live Testnet Reference Deployment (`v4.0.0` · 2026-12-26)

- **Contract ID**: [`CA4X4LFYSQ66KAETKS7CGP2VXQUVS26LWIS7OYJ6WSBAGM7GZQQTVEJK`](https://stellar.expert/explorer/testnet/contract/CA4X4LFYSQ66KAETKS7CGP2VXQUVS26LWIS7OYJ6WSBAGM7GZQQTVEJK) (deterministic salt + 1-TX `init_shielded`)
- **Wasm Hash (SHA-256)**: `574514cca15a2bf1e705d444c23876522a11e0846c45c399be05909a7fbe7781` (`50,981 bytes` optimized via `stellar-cli 30.0.1`)
- **Verification**: **14 / 14 Rust workspace security & property fuzz tests PASS** (`cargo test --workspace`), plus live Testnet verification proving 5 USDC reverts under a 50 XLM cap until `set_asset_limit(1, 20 USDC, 5 USDC)` is signed.
- **Soroban RPC / Horizon**: Direct `soroban-testnet.stellar.org` & `horizon-testnet.stellar.org` (Mainnet Checking uses `horizon.stellar.org` & `mainnet.sorobanrpc.com`).

| # | Step | Transaction Hash (Stellar Expert) |
| --- | --- | --- |
| 1 | `upload_wallet_v4_wasm` | [`d4796a71904e…75462ecd`](https://stellar.expert/explorer/testnet/tx/d4796a71904e2e08acde105856b6f465d1c8cd0b3f1995fc415f75d875462ecd) |
| 2 | `deploy_bell_wallet_v4` | [`cdcddc3eeae6…49400ade`](https://stellar.expert/explorer/testnet/tx/cdcddc3eeae652e22f4a9544fc3c8f5de53f4fa3156b6157ba79956049400ade) |
| 3 | `init_shielded_v4_atomic` | [`549a3f285603…39709a4b`](https://stellar.expert/explorer/testnet/tx/549a3f285603f2b38072164feaa6a49c0eed94ee1ba17c83cc7d148d39709a4b) |
| 4 | `deposit_25_xlm_v4` | [`1f4d17148c0f…504b0b9c`](https://stellar.expert/explorer/testnet/tx/1f4d17148c0fc5921b5795df40e6560806575f40bc02d98169611e1f504b0b9c) |
| 5 | `set_asset_limit_usdc_v4` | [`bdb5488b639f…2856e38e`](https://stellar.expert/explorer/testnet/tx/bdb5488b639f420fe28c0635fd6d9ececd23ec82d5c9f408c300d2a12856e38e) |

---

## Run & Test

```bash
# Run full Rust workspace security, per-asset cap, WebAuthn UV & fuzz test suite
cargo test --workspace

# Build Chrome Web Store MV3 Extension package (v4.0.0) & run automated regression tests
npm install
node scripts/build-extension.mjs
node scripts/test-extension.mjs
```

## Layout

```text
contracts/bell_wallet      Soroban Protocol 30 Quantum Vault contract (ML-DSA-44, per-asset caps, init_shielded)
contracts/bell_yield_pool  Per-depositor locked yield adapter test contract (unused in consumer Extension UI)
extension/                 Chrome/Brave/Edge Manifest V3 Extension v4.0.0 (Checking G... + Quantum Vault C...)
web/                       Product Homepage (/), Offline Web PWA (/app/), 0-Gas Passkey Signer (p.html), shared soroban-client.js & crypto-ux.js
mobile/                    Capacitor Native Mobile wrapper (frozen / coming soon)
docs/                      PRIVACY.md, CHROME_WEB_STORE_LISTING.md, SECURITY_AUDIT.md, DORAHACKS_SUBMISSION.md
scripts/                   build-extension.mjs, test-extension.mjs, generate-cws-assets.py, deploy-wallet.mjs
.github/workflows/         SEP-55 provenance (release.yml) & CI (build-apps.yml)
```
