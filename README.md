# Bell Wallet (`v4.4.0`) — The Guarded Stellar Wallet

**Open-source, non-custodial Stellar wallet combining everyday Mainnet & Testnet Checking (`G…`) with an opt-in Soroban Protocol 30 Quantum Vault (`C…`) — English Default + full EN/VI support — sibling product to [Bell Vault](https://github.com/JustinX2016/bell-vault).**

- **Product Homepage**: https://bell.astroteam.site/wallet/
- **Chrome / Brave / Edge Extension (`v4.4.0` MV3 — Flagship Surface)**: [`extension/`](./extension) · [Download `v4.4.0` CWS `.zip`](https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v4.4.0-cws.zip)
- **Web App & Pro Vault Portal (Offline PWA)**: https://bell.astroteam.site/wallet/app/
- **0-Gas Passkey Signer Bridge (FIDO2 P-256 + WebCrypto PoP)**: https://bell.astroteam.site/wallet/p.html
- **Mobile Native (`mobile/`)**: *Frozen / Coming Soon — use the Chrome Extension MV3 or Offline Web PWA while shared native plugins are developed.*
- **Documentation**: [`docs/SECURITY_AUDIT.md`](./docs/SECURITY_AUDIT.md) · [`docs/PRIVACY.md`](./docs/PRIVACY.md) · [`docs/CHROME_WEB_STORE_LISTING.md`](./docs/CHROME_WEB_STORE_LISTING.md) · [`docs/DORAHACKS_SUBMISSION.md`](./docs/DORAHACKS_SUBMISSION.md)
- **SEP-55 Provenance & CI**: [`release.yml`](./.github/workflows/release.yml) · [`build-apps.yml`](./.github/workflows/build-apps.yml)

---

## v4.0.1 Security Patch (2026-12-26) — shipped on-chain in `v4.1.0`

Defensive hardening from a 4-agent adversarial audit (contracts · key storage & WebAuthn · MV3 IPC/dApp approval · relayer).

**Smart contract (`contracts/bell_wallet`) — source patched, `cargo test --workspace` = 17/17 PASS:**
- `__check_auth` rejects Passkey signatures under 2-of-3 (`MultisigRequired`) **and** applies the on-chain daily limit + untrusted cap to any token `transfer` / `transfer_from` context (`UnauthorizedTransfer`).
- `require_solo` added to `send_passkey_raw`, `send_passkey_webauthn`, `check_in_passkey`, `check_in_webauthn`, `subcard_pay`.
- `GuardianEpoch` invalidates stale `RecoveryProposal`s; `RotationTimelock` floored at `17_280` ledgers.
- `set_daily_limit` floors the window at `DAY_LEDGERS` and restarts the epoch when the window changes.
- Sub-card budgets are per-asset; the untrusted-recipient cap is cumulative per window.
- `abort_inheritance` requires not-frozen; permissionless `yield_recall` is bound to `YieldAsset` and verifies the received balance delta.
- WebAuthn: `rpIdHash` must equal `SHA-256("bell.astroteam.site")`, origin must be `https://bell.astroteam.site`, and any `crossOrigin` marker other than `false` is rejected.
- `bell_yield_pool`: deposit/withdraw credit and verify the actually transferred delta (fee-on-transfer safe).

**Extension / Web:**
- Cold-PQ Mode now also clears the 12-word seed (it deterministically rebuilt the ML-DSA-44 key).
- `EXT_GET_PENDING` never returns a private key; the Ed25519 secret lives only in service-worker RAM and is released one-shot via `EXT_GET_SIGNING_SECRET`.
- dApp `signMessage` uses the SEP-0053 prefix + `bell-wallet-offchain-msg-v1` ML-DSA context (no on-chain replay).
- `signTransaction` rejects a foreign dApp `networkPassphrase`, blocks undecodable XDR, and previews asset/source/memo/fee-bump with danger warnings.
- Passkey PoP verification mandates `expectedRpId`/`expectedOrigin` and rejects `crossOrigin`; `discoverVaultsForOwner` requires `status.owner === ownerPub`.
- `sender.frameId === 0`, 16-byte `crypto.getRandomValues` request IDs, per-origin popup throttle, network-scoped origin approvals.
- AES-GCM AAD metadata binding + hardened ROMix (`Math.imul`, full 4 MB pass, zeroized) under a new KDF label, with v1/v2/v3 legacy decryption preserved. CSP meta tags on `approve.html` and `p.html`; strict DER/SPKI validation in the passkey bridge.

**Relayer (`bell-vault`):**
- Gas quota never wipes live counters, prunes by day, and persists to `quota.json`.
- SSRF: DNS resolution + private-IP/IPv6-literal blocklist before any outbound fetch; `clientIp` trusts `X-Real-IP` / last-XFF only from loopback nginx; rate buckets pruned.
- `/api/watchdog/register` requires an owner Ed25519 signature (`bell-watchdog-v1|vaultId|webhookUrl|ts`) before setting a webhook.
- Passkey bridge: 128-bit `sid`, `creatorToken` required to cancel, mandatory registration PoP, `429` instead of session eviction.
- x402: in-flight hash marking (no TOCTOU), every redeemed hash persisted (no 500-entry slice), 1.0 XLM base fee.

> [!IMPORTANT]
> **On-chain status (2026-12-26)**: the hardened wasm is now live on Testnet.
> - Reference vault [`CDKJLBESP3BZFXWAP4TWW3UBFX2VOWE7GSM6BM2N2F2Y44ZXGOJAQB7K`](https://stellar.expert/explorer/testnet/contract/CDKJLBESP3BZFXWAP4TWW3UBFX2VOWE7GSM6BM2N2F2Y44ZXGOJAQB7K) runs wasm `8dcc4d85…` (`56,715 bytes`, spec-shaken by `stellar-cli 30.1.0`).
> - Shared yield adapter [`CCFLU4YXKQ3C7ZPKJOAFTMRD4P7BQCIKOCOIJ73KI6OXTRTDEKDMXZYE`](https://stellar.expert/explorer/testnet/contract/CCFLU4YXKQ3C7ZPKJOAFTMRD4P7BQCIKOCOIJ73KI6OXTRTDEKDMXZYE).
> - `web/config.js`, `extension/config.js` and `mobile/www/config.js` all point at these IDs; deploy with `npm run deploy:v4`.
> - The previous v4.0.0 vault (`CA4X4LFY…`) is superseded and kept only for the historical tx record below.
>
> A first deploy attempt surfaced a real bug — `yield_deposit` pushed tokens straight into the adapter, which the per-depositor ledger then refused to release (`insufficient_deposit`). `yield_deposit` now invokes the adapter's `deposit` entry point with a flat `InvokerContractAuthEntry` for the nested `token.transfer`, and verifies its own balance delta (`deposit_delta`). The unit-test mock pool now mirrors the real ledger so this class of bug fails CI.

---

## What's New in `v4.4.0`

> **Client-only patch — no contract change.** The deployed wasm (`8dcc4d85…`, `56,715 bytes`), the reference contract ID and every transaction hash below are byte-identical to the `v4.1.0` deployment: nothing was redeployed, re-initialized or migrated, and no vault needs migrating. Sections §1–§3 are the `v4.1.0` feature set, unchanged.

### 0. Client Patch — Signer Hydration & Deposit Reliability
- **Deposits could never reach the chain (P0)**: the popup reached the signing step with an empty `ownerSecret` (the service worker sanitizes secrets out of payloads, and `syncBackgroundSession` rewrote a missing one as `""`), so `Keypair.fromSecret("")` threw and a deposit silently died before broadcast. Signing now goes through one `ownerKeypair()` helper: use `state.ownerSecret` when present, else request the active wallet's key from the service worker over a new popup-gated `EXT_GET_SESSION_SECRET` message (the same `isTrustedExtensionSender` check as `EXT_GET_SIGNING_SECRET`, one wallet only, never logged, never written to `chrome.storage`), else fall back to the existing passcode unlock. Activation, deposit and the related vault actions all sign through it.
- **Deposits are reviewed exactly like sends**: `depositToVaultFlow` is gated by `authorizeTx` with `requirePasscode: !state.ownerSecret`, so a missing secret opens the passcode modal instead of failing with a cryptic toast.
- **The in-RAM session secret is no longer clobbered**: the service worker keeps its secret when an incoming wallet payload carries none, and the popup omits `ownerSecret` instead of sending `""`; clearing happens only on explicit lock/logout. dApp signing therefore still works after a `refreshAll`.
- **"+ Deposit" no longer deploys an empty vault**: with no vault, activation runs *with* an initial deposit — default `min(25 XLM, spendable above the 2 XLM reserve)` — and if that lands under `1 XLM` it fails early with an actionable error naming the reserve and the minimum funding needed. The toast reports what actually happened (`Quantum Vault activated · deposited 25 XLM from Checking`, or an explicit "empty vault" note when nothing moved).
- **The deposit affordance survives a failed simulation**: an RPC hiccup in `status()` no longer hides the deposit card — the vault card still renders (balances marked unavailable) with `+ Deposit` disabled and a "network unavailable, retry" hint, or the Activate CTA when no vault exists.
- **One reserve constant, honest errors**: a single `2 XLM` reserve (`popup.js: VAULT_DEPOSIT_RESERVE_XLM`) drives availability math, the amount modal's max and validation — the old `checking.xlm - 1` off-by-one is gone and prefills are never `0` — and "no vault yet" is no longer reported as the misleading "No active Checking account." A missing key now surfaces through `ownerKeypair()`: the passcode modal, or "No local signing key — restore your 12-word phrase or .bellkey.json backup first."

### 1. Website Uplift — "Aurora"
- Homepage and Web App share a new ambient layer: fixed multi-stop aurora gradients, a slow bloom behind the hero headline, platinum gradient display type, glass nav, CTA light sweep, ticker edge fades with hover pause, pointer-tracked spotlight inside feature cards, and an IntersectionObserver scroll-reveal system (staggered, disabled under `prefers-reduced-motion` and fully visible without JS).
- A live **on-chain reference vault strip** under the hero CTAs links the shipped contract to Stellar Expert.

### 2. Checking (`G…`) + Opt-In Quantum Vault (`C…`) Dual-Bucket Architecture
- **Checking (`G…`) on Stellar Mainnet & Testnet**: Standards-compliant 12-word BIP-39 / SEP-0005 (`m/44'/148'/0'`) account ready in ~1 second (0 on-chain TXs) with a mandatory 2-word backup verification quiz. Directly compatible with CEX deposits, Freighter-compatible dApps (`window.bellWallet` + non-clobbering Freighter shim), and **1-TX Direct Horizon DEX Swap (`XLM ⇄ USDC`)** with automatic USDC trustline creation.
- **Quantum Vault (`C…`) — Protocol 30 Testnet Preview**: Atomic 1-TX `init_shielded(...)` deployment using a **deterministic contract salt** (`SHA-256("bell-wallet-v4:" || ownerPub || vaultIndex)`). Restoring your 12-word phrase alone automatically rediscovers both `Checking (G…)` and `Quantum Vault (C…)` via offline `predictContractId()` + Horizon legacy contract scan, and verifies on-chain `WalletStatus.mldsa_pk_hash` to warn immediately if keys were rotated.
- **Zero Relayer SPOF**: Shared [`web/soroban-client.js`](./web/soroban-client.js) queries `horizon.stellar.org`, `mainnet.sorobanrpc.com`, `horizon-testnet.stellar.org`, and `soroban-testnet.stellar.org` directly for balances, Horizon + Soroban contract events activity, and DEX strict-send path quotes.

### 3. Contract & Security Hardening (`v4.0.1`)
- **Closed 20s `execute_fast_exit` Bypass**: Enforces `MIN_EXIT_COOLDOWN = 17_280` ledgers (~24 hours) on-chain in `enable_pq_shield`, `init_shielded`, and `set_schedule`, and enforces `require_solo(&env)` on BOTH `request_fast_exit` and `execute_fast_exit` so 2-of-3 Guardians can never be bypassed by a single classical key.
- **Independent Per-Asset Spending & Anti-Phishing Caps**: `set_asset_limit(asset, daily_limit, untrusted_limit, sig_mldsa)` separates `XLM` (`ASSET_XLM = 2`) and `USDC` (`ASSET_PRIMARY = 1`) allowances on-chain so an XLM cap never unlocks USDC spending. Deleting an Address Book contact calls `set_trusted_contact(addr, false)` on-chain when Quantum Shield is active.
- **WebAuthn UV Enforcement & Cryptographic PoP**: Contract `verify_webauthn_challenge` requires `(flags & 0x05) == 0x05` (both User Present and User Verified). Mobile Passkey registration (`web/p.html` + `web/passkey-bridge.js`) immediately runs a Proof-of-Possession `navigator.credentials.get(...)` verified locally via WebCrypto (`verifyWebAuthnAssertionLocal`) before submitting `set_passkey` on-chain. Passkey polling runs inside `extension/background.js` so Hybrid Bluetooth/PC flows survive popup closure.
- **Session Isolation & Optional Cold-PQ Mode**: `extension/background.js` validates `sender.id === chrome.runtime.id` (and trusted `sender.url` origin) on all IPC calls and strips `mnemonic`, `pqSkHex`, and `pqSeedHex` from `chrome.storage.session`. Optional **Cold-PQ Mode** removes the `ML-DSA-44` secret from Chrome entirely, trapping browser compromise inside on-chain daily caps.
- **Hardened Local Encryption & Unified `.bellkey.json` v3**: Memory-Hard 4 MB ROMix + `600,000` PBKDF2-SHA256 + `AES-256-GCM` with backward-compatible decryption across v1/v2/v3 vaults and unified `normalizeVaultSnapshot()` normalization across Extension and Web Studio.
- **Ruthless Declutter**: Removed unimplemented/stub consumer UI features and dead `EURC` swap pairs to keep the flagship extension focused on verified, auditable security primitives. `contracts/bell_yield_pool` is locked down with per-depositor balance tracking (`DEFAULT_APY_BPS = 0`) for workspace test safety.

---

## Live Testnet Reference Deployment (`v4.4.0` · 2026-12-26)

- **Contract ID**: [`CDKJLBESP3BZFXWAP4TWW3UBFX2VOWE7GSM6BM2N2F2Y44ZXGOJAQB7K`](https://stellar.expert/explorer/testnet/contract/CDKJLBESP3BZFXWAP4TWW3UBFX2VOWE7GSM6BM2N2F2Y44ZXGOJAQB7K) (deterministic salt + 1-TX `init_shielded`)
- **Wasm Hash (SHA-256)**: `8dcc4d85d1ddeab0e5f825c1cc13b40adf6c2a9a910bc17d30b21dca2c5f42e4` (`56,715 bytes`, spec-shaken by `stellar-cli 30.1.0`)
- **Yield Adapter**: [`CCFLU4YXKQ3C7ZPKJOAFTMRD4P7BQCIKOCOIJ73KI6OXTRTDEKDMXZYE`](https://stellar.expert/explorer/testnet/contract/CCFLU4YXKQ3C7ZPKJOAFTMRD4P7BQCIKOCOIJ73KI6OXTRTDEKDMXZYE) (wasm `2e4464f9…`)
- **Verification**: **21 / 21 Rust workspace tests PASS**; the live Testnet run executed 10 transactions (deploy → init → deposit → per-asset limit → adapter → 4 XLM deposit → 4 XLM recall with `yield_deployed = 0`) plus 8 revert-only guard simulations (guardian timelock floor, ML-DSA requirement, cumulative untrusted cap, passkey-without-passkey, unknown sub-card, missing proposal, asset adds, REQUIRED_2FA-without-passkey).
- **Soroban RPC / Horizon**: Direct `soroban-testnet.stellar.org` & `horizon-testnet.stellar.org`.

| # | Step | Transaction Hash (Stellar Expert) |
| --- | --- | --- |
| 1 | `v401_upload_wallet_wasm` | [8047fdb367d7…f10a33a7](https://stellar.expert/explorer/testnet/tx/8047fdb367d7b27790e8e520acc09cc9f7bc96d888f3ad59e490f569f10a33a7) |
| 2 | `v401_deploy_wallet` | [f685489cd3ad…30c63a87](https://stellar.expert/explorer/testnet/tx/f685489cd3ad83655232b220c41b87f57430cba67413b8c81e0a68b330c63a87) |
| 3 | `v401_init_shielded` | [41707017a69c…c7a7aa8e](https://stellar.expert/explorer/testnet/tx/41707017a69cec9ab02c255be7bd3fbab5fa35089d41e82304257e6bc7a7aa8e) |
| 4 | `v401_deposit_25_xlm` | [258d5725dd61…e5d8d91c](https://stellar.expert/explorer/testnet/tx/258d5725dd61a76d49e87580cc091dde560670f47ca2b2a4143d7552e5d8d91c) |
| 5 | `v401_set_usdc_asset_limit` | [52d2f3c76a86…b2a5912d](https://stellar.expert/explorer/testnet/tx/52d2f3c76a86be9b4f965e4af7fa48e9f7fc9dd335ee12dd6abf067bb2a5912d) |
| 6 | `v401_upload_yield_pool_wasm` | [1a9078bb2719…c5e2374b](https://stellar.expert/explorer/testnet/tx/1a9078bb2719ead7541696e093eff41b7edca41b2fa64b38075bb802c5e2374b) |
| 7 | `v401_deploy_yield_pool` | [fc809ce3bb39…16bb4d94](https://stellar.expert/explorer/testnet/tx/fc809ce3bb394699267e163194bb7bdf0d2af338488aeca9ae50874116bb4d94) |
| 8 | `v401_set_yield_adapter` | [777232c9c1fb…20b6866c](https://stellar.expert/explorer/testnet/tx/777232c9c1fb00305370112aa2a4e5f253d2fe6c9b752cbbfbd78dc120b6866c) |
| 9 | `v401_yield_deposit_4_xlm` | [becd5c6892c2…9ae837f1](https://stellar.expert/explorer/testnet/tx/becd5c6892c2d4e28b5bc750f4343a284b116de8f6df56425b9286fc9ae837f1) |
| 10 | `v401_yield_recall_4_xlm` | [4f3b7e148aca…38100106](https://stellar.expert/explorer/testnet/tx/4f3b7e148aca54f831562d6b6789bf470dd724d516d18e75d34edc1b38100106) |

> Historical (superseded) v4.0.0 vault `CA4X4LFY…` / wasm `574514cc…` — kept for reference only.

---

## Run & Test

```bash
# Run full Rust workspace security, per-asset cap, WebAuthn UV & fuzz test suite
cargo test --workspace

# Build Chrome Web Store MV3 Extension package (v4.4.0) & run automated regression tests
npm install
node scripts/build-extension.mjs
node scripts/test-extension.mjs

# Redeploy the hardened contracts to Testnet (needs a stellar-cli 30+ wasm build)
stellar contract build --package bell_wallet
stellar contract build --package bell_yield_pool
npm run deploy:v4
```

## Layout

```text
contracts/bell_wallet      Soroban Protocol 30 Quantum Vault contract (ML-DSA-44, per-asset caps, init_shielded)
contracts/bell_yield_pool  Per-depositor locked yield adapter test contract (unused in consumer Extension UI)
extension/                 Chrome/Brave/Edge Manifest V3 Extension v4.4.0 (Checking G... + Quantum Vault C...)
web/                       Product Homepage (/), Offline Web PWA (/app/), 0-Gas Passkey Signer (p.html), shared soroban-client.js & crypto-ux.js
mobile/                    Capacitor Native Mobile wrapper (frozen / coming soon)
docs/                      PRIVACY.md, CHROME_WEB_STORE_LISTING.md, SECURITY_AUDIT.md, DORAHACKS_SUBMISSION.md
scripts/                   build-extension.mjs, test-extension.mjs, generate-cws-assets.py, deploy-wallet.mjs, deploy-v4.mjs
.github/workflows/         SEP-55 provenance (release.yml) & CI (build-apps.yml)
```
