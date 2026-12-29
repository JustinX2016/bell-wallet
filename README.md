# Bell Wallet (`v4.7.0`) - The Guarded Stellar Wallet

**Open-source, non-custodial Stellar wallet that pairs everyday Mainnet & Testnet Checking (`G…`) with an opt-in Soroban Protocol 30 Quantum Vault (`C…`). Supports English by default and full Vietnamese, alongside [Bell Vault](https://github.com/JustinX2016/bell-vault).**

- **Product Homepage**: https://bell.astroteam.site/wallet/
- **Chrome / Brave / Edge Extension (`v4.7.0` MV3, primary app)**: [`extension/`](./extension) | [Download `v4.7.0` CWS `.zip`](https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v4.7.0-cws.zip)
- **Bell Legacy Heir Claim Portal**: https://bell.astroteam.site/wallet/claim.html
- **Bell Agent Wallet (`x402` / MCP Sub-Card Toolkit)**: [`packages/bell-agent-mcp/`](./packages/bell-agent-mcp)
- **0-Gas Passkey Signer Bridge (FIDO2 P-256 + WebCrypto PoP)**: https://bell.astroteam.site/wallet/p.html
- **Mobile Native (`mobile/`)**: *Frozen. Legacy APK/AAB CI jobs are turned off by default. Pair your phone through the 0-Gas Passkey Bridge (`p.html`) instead.*

## Architecture Overview

```mermaid
flowchart TB
  SEED["12-Word BIP-39 Seed (Local Only)"]
  EXT["Chrome Extension MV3 (popup, approve, risk radar)"]
  CS["Air-Gapped Cold Signer (connect-src 'none', RAM keys)"]
  PK["0-Gas Passkey Bridge (p.html, WebAuthn P-256)"]
  MCP["AI Agent MCP Client (x402 / Sub-Card)"]

  SEED --> EXT
  EXT <-->|"Encrypted QR + #k"| PK
  EXT <-->|"Animated bcs2: QR"| CS
  MCP -->|"Scoped Key Only"| RPC

  HOR["Stellar Horizon API"]
  RPC["Soroban RPC (Protocol 30)"]

  EXT --> HOR
  EXT --> RPC

  CHK["Checking Account (G...)"]
  QV["Quantum Vault (bell_wallet)"]
  VOS["Vault OS Kernel (BellVaultOs v1.1)"]
  REG["Module Registry (10 Plugins)"]
  AMM["BellSwapRouter AMM"]
  YLD["BellYieldPool Adapter"]

  HOR --> CHK
  RPC --> QV
  RPC --> VOS
  VOS --> REG
  QV --> AMM
  QV --> YLD
```

```mermaid
flowchart LR
  TX["Outgoing Action"] --> UNDO{"Undo Delay Set?"}
  UNDO -->|"Yes (<= 720 ledgers)"| Q["Pending Queue"]
  Q -->|"Cancel"| REF["Instant Refund"]
  Q -->|"Timer Expires"| EXEC["Execute Action"]
  UNDO -->|"No"| EXEC
  DUR["Duress Key / Decoy PIN"] --> FRZ["Freeze Vault (ML-DSA-44 Required to Unlock)"]
  FRZ -.->|"Blocks All Outflows"| EXEC
```
- **Documentation**: https://bell.astroteam.site/wallet/docs/ | [`docs/SECURITY_AUDIT.md`](./docs/SECURITY_AUDIT.md) | [`docs/PRIVACY.md`](./docs/PRIVACY.md) | [`docs/CHROME_WEB_STORE_LISTING.md`](./docs/CHROME_WEB_STORE_LISTING.md) | [`docs/DORAHACKS_SUBMISSION.md`](./docs/DORAHACKS_SUBMISSION.md)
- **SEP-55 Provenance & CI**: [`release.yml`](./.github/workflows/release.yml) | [`build-apps.yml`](./.github/workflows/build-apps.yml)

---

## Phase 1-3 Security Hardening & Vault OS Expansion (2026-12-29)

- **10 Active Vault OS Plugins on Stellar Testnet**: Added [`contracts/bell_mod_time_capsule`](./contracts/bell_mod_time_capsule) (`timecap`, `8,596 B`, dead-man-switch inheritance with cliff and linear vesting) and [`contracts/bell_mod_team_treasury`](./contracts/bell_mod_team_treasury) (`treasury`, `11,196 B`, M-of-N spend approvals with recipient/amount binding and auto-limit hook). Replaced `bell_mod_passkey_validator` v1 (`REVOKED`) with hardened v2 (`9,547 B`) after a 65+ payload WebAuthn `clientDataJSON` fuzz test uncovered a nested-JSON `skip_unknown` edge case.
- **Starter Template & SDK Codecs**: Added standalone [`templates/vault-os-plugin-starter/`](./templates/vault-os-plugin-starter) (3-function ABI v1 starter crate) and binary config encoders/decoders for `timecap` and `treasury` in [`packages/bell-vault-os-sdk`](./packages/bell-vault-os-sdk).
- **Camera QR & Streamable HTTP Tester**: Added native `BarcodeDetector` animated `bcs2:` QR scanning inside Extension Vault OS settings (`extension/popup.js`) and an interactive MCP Streamable HTTP (`2025-03-26`) live/offline handshake tester on [`web/x402.html`](./web/x402.html).
- **Runtime Dependency & CSP Hardening**: Added `axios` override (`^1.23.0`) reaching `0 vulnerabilities` in both root and `packages/bell-agent-mcp` (`v1.1.1` prepared with OIDC Trusted Publishing workflow [`.github/workflows/publish-mcp.yml`](./.github/workflows/publish-mcp.yml)), tightened strict `style-src 'self'` CSP across web portals, removed inline styles (`web/privacy.css`, `web/p.css`), tightened MV3 `extension_pages` CSP, and added [`ops/nginx-wallet-security.conf`](./ops/nginx-wallet-security.conf) for HSTS and HTTP CSP headers on VPS.

---

## v4.6.0 (2026-12-28) - P0 Security Hardening, Version Alignment & CWS Readiness

- **Claim Portal (`web/claim.js`)**: Fixed Extension connect response parsing (`acc?.address || acc?.publicKey`), enforced explicit Soroban RPC & network passphrase allowlists on dropped `.claimkit.json` files, and switched explorer links dynamically by network passphrase.
- **Session & Step-Up Hardening (`extension/background.js`, `extension/popup.js`, `extension/onboarding.js`)**: Removed plaintext master passcode caching/return from `EXT_GET_SESSION_SECRET` (worker RAM keeps only the active Ed25519 signer); enforced `forcePasscode: true` on all high-risk ML-DSA-44 / destructive actions (`set_asset_limit`, `cold_pq_toggle`, `rotate_mldsa`, `disable_pq_shield`, `instant_exit_all`, `unfreeze_pq`, `arm_duress_pin`, `reveal_recovery`). Trusted preflight now relies strictly on on-chain `trustedCache` rather than local address-book labels.
- **Passkey Cancel & Agent Sub-Card Hygiene**: `web/passkey-bridge.js` sends `creatorToken` payload on `/cancel`; `packages/bell-agent-mcp/src/soroban-subcard.mjs` updates stale default vault ID to `CBNOZRBHA…` and adds explicit multi-asset budget caveat.
- **Docs, Version & CI Cleanup**: Unified version `4.6.0` across `package.json`, `extension/manifest.json`, `inpage.js`, `config.js`, web assets, and release zips; retired `/wallet/app/` guidance (live redirects `301` → `/wallet/`); added historical archive banners to `docs/SECURITY_AUDIT.md` (`v2.0.0`) and `docs/DORAHACKS_SUBMISSION.md` (`v2.2.0`); gated legacy v3.0 APK/AAB CI jobs behind `ENABLE_LEGACY_MOBILE_CI`.
- **UI**: Relabeled Cold-PQ toggle honestly as *"Seed-Removed Watch Mode (Cold-PQ)"* and refreshed `store-assets/` from the live `v4.6.0` Adena-style UI.

---

## v4.5.1 Hotfix (2026-12-28) - Vault Swap Legacy Upgrade & Live Activity

- **Non-destructive Legacy Vault Upgrade (`extension/popup.js`, `soroban-client.js`)**: Exported `isV45VaultStatus(st)` (`typeof st.swap_router_set === "boolean"`) so pre-v4.5 vaults (`v4.0` to `v4.4`) are detected before calling `set_swap_router`, Undo Send, or Duress. That removes raw `HostError: Error(WasmVm, MissingValue)` crashes. Legacy vaults now show an EN/VI upgrade prompt to deploy a fresh deterministic Quantum Vault (`vaultIndex + 1`) while leaving the old vault intact. Fresh vaults connect `WALLET_CONFIG.swapRouterId` automatically after `init_shielded`.
- **Live Testnet Swap Router Liquidity**: Seeded [`CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR`](https://stellar.expert/explorer/testnet/contract/CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR) with **`100 XLM / 20 USDC`** (`reserve_a = 1000000000`, `reserve_b = 200000000`, `fee_bps = 30`) via `scripts/seed-swap-router.mjs`. Live quote: **`10 XLM → 1.8132217 USDC`** and **`1 USDC → 4.7482973 XLM`**.
- **Live Vault Activity Feed**: `mapHorizonOp()` now parses Horizon `op.asset_balance_changes` (`swapped` / `deposit` / `sent` / `received` with real amounts & counterparties), `getDirectActivity()` queries Soroban RPC `getEvents` in recent-first windows (`[2000, 6000, 14000]`) with dedup + richer-topic preference (`pending_send` over generic `checked_in`) + non-clobbering merge, and both Extension (`chrome.storage.session` `bellSessionTxs` ≤25) and Web App (`state.sessionTxs`) immediately display newly submitted transactions with on-chain persistence.
- **Release**: Extension zips (`dist/bell-wallet-extension-v4.5.1-cws.zip`, `554,220 bytes`, SHA-256 `4BBEC3520FC1106685FC59DCA0A12EA00C86E59D99DCBA2997B2CE142EF7B3A3`) and aligned `?v=4.5.1` cache-busting params across Web/Extension/Mobile.

---

## v4.0.1 Security Patch (2026-12-26, shipped on-chain in `v4.1.0`)

Defensive hardening from a 4-agent adversarial audit (contracts, key storage & WebAuthn, MV3 IPC/dApp approval, relayer).

**Smart contract (`contracts/bell_wallet`) patched (`cargo test --workspace` = 17/17 PASS at the time, now 60/60 PASS):**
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
> **On-chain status (2026-12-28, `v4.7.0` + Vault OS `v1.1.0` hardened)**:
> - Reference `bell_wallet` vault [`CBWKKMSENIXTSM7SO2TXOD3H6WBAD7WDRWTVCAREPHPKLVMPB3ROVLTS`](https://stellar.expert/explorer/testnet/contract/CBWKKMSENIXTSM7SO2TXOD3H6WBAD7WDRWTVCAREPHPKLVMPB3ROVLTS) (`wasm b13a65f8…`, workspace build `64,312 B` / `65,536 B` Soroban limit).
> - Vault OS v1.1.0 hardened kernel [`CBIJR25ECCD3QXLBXW34I4BRYMPTAHSOLG46QGBWRWWAYVYV2IHDD72U`](https://stellar.expert/explorer/testnet/contract/CBIJR25ECCD3QXLBXW34I4BRYMPTAHSOLG46QGBWRWWAYVYV2IHDD72U) (`33,576 B`) + Registry [`CCP6DIEIX6FMFJAMUTHHWNMZAAZ7HXLWUVI3NYXS7YA6MRWQ7VMBGVPD`](https://stellar.expert/explorer/testnet/contract/CCP6DIEIX6FMFJAMUTHHWNMZAAZ7HXLWUVI3NYXS7YA6MRWQ7VMBGVPD) (`5,476 B`).
> - Swap router [`CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR`](https://stellar.expert/explorer/testnet/contract/CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR) (`wasm 7e7d9832…`).
> - Shared yield adapter [`CB5OTM5CDXHPX5YQGMO6ESHKWI6LWBS2CQMGAAAZ5WE3HOOYBBPJEO6F`](https://stellar.expert/explorer/testnet/contract/CB5OTM5CDXHPX5YQGMO6ESHKWI6LWBS2CQMGAAAZ5WE3HOOYBBPJEO6F) (`wasm 2e4464f9…`).
> - **Verification**: **60 / 60 Rust workspace tests PASS** (`bell_wallet` 36, `bell_vault_os` 17, `bell_swap_router` 4, `bell_module_registry` 3), **9 / 9 Agent MCP tests PASS**, **Vault OS SDK tests PASS**, **36 / 36 Wave 1 Testnet deploy txs OK**.
> - `web/config.js`, `extension/config.js` and `deployments.json` all point at these IDs; deploy with `node scripts/deploy-vault-os-hardened.mjs`.
> - Previous `v4.5.0` (`CBNOZR…`), `v4.1.0`/`v4.4.0` (`CDKJLBES…`) and `v4.0.0` (`CA4X4LFY…`) vaults are superseded.
>
> A first deploy attempt surfaced a real bug: `yield_deposit` pushed tokens straight into the adapter, which the per-depositor ledger then refused to release (`insufficient_deposit`). `yield_deposit` now calls the adapter's `deposit` entry point with a flat `InvokerContractAuthEntry` for the nested `token.transfer`, and verifies its own balance delta (`deposit_delta`). The unit-test mock pool now mirrors the real ledger so CI catches this class of bug.

---

## What's New in `v4.5.0`

- **Atomic Vault Swap (`contracts/bell_swap_router` + `swap_vault`)**: Standalone constant-product AMM router linked via `set_swap_router`. Executes swaps directly from Quantum Vault (`C…`) with zero lingering token allowance (`authorize_token_transfer`), post-swap balance-delta checks (`in_after`, `received_out`), mandatory `min_out > 0` & `deadline_ledger`, `PASSKEY_POLICY_REQUIRED_2FA` enforcement (`ACT_PASSKEY_SWAP`), Shield solo/Active/daily-cap checks, and `PendingSend` reservation guard.
- **On-Chain Undo Send (`set_undo_delay`, `pending_send`, `cancel_pending_send`, `execute_pending_send`)**: Configurable cancellation window up to `720` ledgers (`~1h`). Queued sends reserve funds across all spending paths and CAP-46 `__check_auth` contexts in both Shield and Standard modes, refund strictly within the same budget window, and auto-clean on freeze, duress lock, shield disable, inheritance abort, or instant exit.
- **Zero-Privilege Duress Key & Travel Mode (`set_duress_key`, `duress_lock_by_key`)**: Optional zero-privilege key that can freeze the vault even under 2-of-3 Guardian multisig without exposing owner or PQ keys (stored in the encrypted `secondarySlot`, with no `duressHash` in storage). Travel Mode lowers XLM/USDC daily caps and turns on undo delay, saving a snapshot so you can restore your settings cleanly later.
- **Bell Legacy Heir Claim Portal (`web/claim.html` + `bell-claimkit-enc-v1`)**: Standalone zero-CDN, zero-`innerHTML` portal supporting plaintext and AES-256-GCM passphrase-encrypted ClaimKits (AAD-bound to `walletId` + Merkle `root`), live proof verification, permissionless yield unwind, and vested drip claims.
- **Bell Agent Wallet (`packages/bell-agent-mcp/`)**: Zero-dependency MCP stdio server (`2024-11-05` & `2025-03-26`), autonomous HTTP `402` (`x402`) client settling via scoped on-chain `subcard_pay`, merchant verification middleware with atomic TOCTOU lock & HTTP `409` anti-replay, and developer CLI (`bell-agent`).

### Bell Agent Wallet Quickstart (`bell-agent-mcp@1.1.0` on npm)

```bash
# Generate safe MCP client config (Claude Desktop / Cursor / Antigravity)
npx -y -p bell-agent-mcp bell-agent mcp-config --client claude-desktop

# Probe live v4.7.0 Quantum Vault status
$env:BELL_WALLET_ID='CBWKKMSENIXTSM7SO2TXOD3H6WBAD7WDRWTVCAREPHPKLVMPB3ROVLTS'
npx -y -p bell-agent-mcp bell-agent status

# Run MCP + x402 unit tests (9/9 PASS)
node --test packages/bell-agent-mcp/test/agent-mcp.test.mjs
```

---

## Previous Release Highlights (`v4.4.0`)

> Earlier `v4.4.0` client patch (signer hydration, deposit reliability, Aurora uplift), kept and extended in `v4.5.0`.

### 0. Client Patch: Signer Hydration & Deposit Reliability
- **Deposits could never reach the chain (P0)**: the popup reached the signing step with an empty `ownerSecret` (the service worker sanitizes secrets out of payloads, and `syncBackgroundSession` rewrote a missing one as `""`), so `Keypair.fromSecret("")` threw and a deposit silently died before broadcast. Signing now goes through one `ownerKeypair()` helper: use `state.ownerSecret` when present, else request the active wallet's key from the service worker over a new popup-gated `EXT_GET_SESSION_SECRET` message (the same `isTrustedExtensionSender` check as `EXT_GET_SIGNING_SECRET`, one wallet only, never logged, never written to `chrome.storage`), else fall back to the existing passcode unlock. Activation, deposit and the related vault actions all sign through it.
- **Deposits are reviewed exactly like sends**: `depositToVaultFlow` is gated by `authorizeTx` with `requirePasscode: !state.ownerSecret`, so a missing secret opens the passcode modal instead of failing with a cryptic toast.
- **The in-RAM session secret is no longer clobbered**: the service worker keeps its secret when an incoming wallet payload carries none, and the popup omits `ownerSecret` instead of sending `""`; clearing happens only on explicit lock/logout. dApp signing therefore still works after a `refreshAll`.
- **"+ Deposit" no longer deploys an empty vault**: with no vault, activation runs with an initial deposit defaulting to `min(25 XLM, spendable above the 2 XLM reserve)`. If that lands under `1 XLM`, it stops early with an error naming the reserve and minimum funding needed. The toast reports what actually happened (`Quantum Vault activated: deposited 25 XLM from Checking`, or an explicit "empty vault" note when nothing moved).
- **The deposit card stays usable if simulation fails**: an RPC hiccup in `status()` no longer hides the deposit card. It still renders (balances marked unavailable) with `+ Deposit` disabled and a retry hint, or the Activate button when no vault exists.
- **One reserve constant, clearer errors**: a single `2 XLM` reserve (`popup.js: VAULT_DEPOSIT_RESERVE_XLM`) drives availability math, the amount modal's max, and validation. That removes the old `checking.xlm - 1` off-by-one bug, prefills are never `0`, and "no vault yet" no longer prints the misleading "No active Checking account." A missing key now surfaces through `ownerKeypair()`: either the passcode modal, or "No local signing key. Restore your 12-word phrase or .bellkey.json backup first."

### 1. Website Uplift: "Aurora"
- Homepage and Web App share a new ambient layer: fixed multi-stop aurora gradients, a slow bloom behind the hero headline, platinum gradient display type, glass nav, CTA light sweep, ticker edge fades with hover pause, pointer-tracked spotlight inside feature cards, and an IntersectionObserver scroll-reveal system (staggered, disabled under `prefers-reduced-motion` and fully visible without JS).
- A live **on-chain reference vault strip** under the hero CTAs links the shipped contract to Stellar Expert.

### 2. Checking (`G…`) + Opt-In Quantum Vault (`C…`) Dual-Bucket Architecture
- **Checking (`G…`) on Stellar Mainnet & Testnet**: Standards-compliant 12-word BIP-39 / SEP-0005 (`m/44'/148'/0'`) account ready in ~1 second (0 on-chain TXs) with a mandatory 2-word backup verification quiz. Directly compatible with CEX deposits, Freighter-compatible dApps (`window.bellWallet` + non-clobbering Freighter shim), and **1-TX Direct Horizon DEX Swap (`XLM ⇄ USDC`)** with automatic USDC trustline creation.
- **Quantum Vault (`C…`, Protocol 30 Testnet Preview)**: Atomic 1-TX `init_shielded(...)` deployment using a **deterministic contract salt** (`SHA-256("bell-wallet-v4:" || ownerPub || vaultIndex)`). Restoring your 12-word phrase alone rediscovers both `Checking (G…)` and `Quantum Vault (C…)` via offline `predictContractId()` + Horizon legacy contract scan, and checks on-chain `WalletStatus.mldsa_pk_hash` to warn if keys were rotated.
- **Zero Relayer SPOF**: Shared [`web/soroban-client.js`](./web/soroban-client.js) queries `horizon.stellar.org`, `mainnet.sorobanrpc.com`, `horizon-testnet.stellar.org`, and `soroban-testnet.stellar.org` directly for balances, Horizon + Soroban contract events activity, and DEX strict-send path quotes.

### 3. Contract & Security Hardening (`v4.0.1`)
- **Closed 20s `execute_fast_exit` Bypass**: Enforces `MIN_EXIT_COOLDOWN = 17_280` ledgers (~24 hours) on-chain in `enable_pq_shield`, `init_shielded`, and `set_schedule`, and enforces `require_solo(&env)` on BOTH `request_fast_exit` and `execute_fast_exit` so 2-of-3 Guardians can never be bypassed by a single classical key.
- **Independent Per-Asset Spending & Anti-Phishing Caps**: `set_asset_limit(asset, daily_limit, untrusted_limit, sig_mldsa)` separates `XLM` (`ASSET_XLM = 2`) and `USDC` (`ASSET_PRIMARY = 1`) allowances on-chain so an XLM cap never unlocks USDC spending. Deleting an Address Book contact calls `set_trusted_contact(addr, false)` on-chain when Quantum Shield is active.
- **WebAuthn UV Enforcement & Cryptographic PoP**: Contract `verify_webauthn_challenge` requires `(flags & 0x05) == 0x05` (both User Present and User Verified). Mobile Passkey registration (`web/p.html` + `web/passkey-bridge.js`) immediately runs a Proof-of-Possession `navigator.credentials.get(...)` verified locally via WebCrypto (`verifyWebAuthnAssertionLocal`) before submitting `set_passkey` on-chain. Passkey polling runs inside `extension/background.js` so Hybrid Bluetooth/PC flows survive popup closure.
- **Session Isolation & Optional Cold-PQ Mode**: `extension/background.js` validates `sender.id === chrome.runtime.id` (and trusted `sender.url` origin) on all IPC calls and strips `mnemonic`, `pqSkHex`, and `pqSeedHex` from `chrome.storage.session`. Optional **Cold-PQ Mode** removes the `ML-DSA-44` secret from Chrome entirely, trapping browser compromise inside on-chain daily caps.
- **Hardened Local Encryption & Unified `.bellkey.json` v3**: Memory-Hard 4 MB ROMix + `600,000` PBKDF2-SHA256 + `AES-256-GCM` with backward-compatible decryption across v1/v2/v3 vaults and unified `normalizeVaultSnapshot()` normalization across Extension and Web Studio.
- **Ruthless Declutter**: Removed unimplemented/stub consumer UI features and dead `EURC` swap pairs to keep the flagship extension focused on verified, auditable security primitives. `contracts/bell_yield_pool` is locked down with per-depositor balance tracking (`DEFAULT_APY_BPS = 0`) for workspace test safety.

---

## Live Testnet Reference Deployment (`v4.5.0`, 2026-12-28)

- **Contract ID**: [`CBNOZRBHA7FGQ65NXHD3LZ533AKF362KU5FFERJKDFZGIP7DCB7VDJW2`](https://stellar.expert/explorer/testnet/contract/CBNOZRBHA7FGQ65NXHD3LZ533AKF362KU5FFERJKDFZGIP7DCB7VDJW2) (deterministic salt + 1-TX `init_shielded`)
- **Wasm Hash (SHA-256)**: `79bcb8d93d556d3eec24a19531df73203d4a1798d87de9f7755f55957a96ecf7` (`59,021 bytes`, `stellar-cli 30.1.0`)
- **Swap Router (`BellSwapRouter`)**: [`CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR`](https://stellar.expert/explorer/testnet/contract/CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR) (wasm `7e7d9832b20c0c96dc608dec0b7306bda0b9299293ece40272c892478abfcf09`, `7,394 bytes`)
- **Yield Adapter (`BellYieldPool`)**: [`CB5OTM5CDXHPX5YQGMO6ESHKWI6LWBS2CQMGAAAZ5WE3HOOYBBPJEO6F`](https://stellar.expert/explorer/testnet/contract/CB5OTM5CDXHPX5YQGMO6ESHKWI6LWBS2CQMGAAAZ5WE3HOOYBBPJEO6F) (wasm `2e4464f9e65ec2e585a2cd121be7a74f6f2f997197c733fa9602e2c3904b2dbe`, `3,828 bytes`)
- **Verification**: **35 / 35 Rust workspace tests PASS** (`bell_wallet` 31/31 + `bell_swap_router` 4/4 + `bell_yield_pool` 0/0); live Testnet deployment executed **20 transactions** (deploy → init → deposit → per-asset limit → yield adapter + 4 XLM deposit/recall → swap router deploy/init/link → undo delay queue/cancel/reset → duress key set/clear, finishing with `mode=1`, `nonce=8`, `bal_xlm=250000000`, `yield_deployed=0`) plus **14 adversarial revert proofs** (all reverted on-chain; 6 matched exact diagnostic markers and 8 reverted as `HostError: Error(WasmVm, InvalidAction)`).
- **Note on router USDC liquidity seed**: `v450_router_seed_skip` skipped classic `ChangeTrust` in `deploy-v4.mjs` because Soroban RPC `simulateTransaction` does not simulate classic `OperationTypeChangeTrust`; `BellSwapRouter` is deployed, initialized, and linked on-chain via `set_swap_router`.
- **Soroban RPC / Horizon**: Direct `soroban-testnet.stellar.org` & `horizon-testnet.stellar.org`.

| # | Step | Transaction Hash (Stellar Expert) |
| --- | --- | --- |
| 1 | `v401_upload_wallet_wasm` | [8b40e5be2eef…1d4ba85](https://stellar.expert/explorer/testnet/tx/8b40e5be2eef93ef832780d3176ffb1a3d2d56cc042a1f2a97b0eb93f1d4ba85) |
| 2 | `v401_deploy_wallet` | [f4ceea783ead…3c866d](https://stellar.expert/explorer/testnet/tx/f4ceea783ead3a241c3a3ac76a0515ac46981ac78d4a165bf0dd497d2e3c866d) |
| 3 | `v401_init_shielded` | [179754e1ee28…87453d](https://stellar.expert/explorer/testnet/tx/179754e1ee28a2fb5594ea8cbadd8e3eaf33d1ba9f696d49468c6473d087453d) |
| 4 | `v401_deposit_25_xlm` | [81694188d3e6…a93468](https://stellar.expert/explorer/testnet/tx/81694188d3e633c65ee61ae638f9fef1ffd8f6d6055ac2612a1c31155ba93468) |
| 5 | `v401_set_usdc_asset_limit` | [2cdb75652406…51ddfb](https://stellar.expert/explorer/testnet/tx/2cdb7565240648ba2f8cddd27ab3482f8035b17ae72f6bf3dafbbfe45551ddfb) |
| 6 | `v401_upload_yield_pool_wasm` | [29df0b172575…2e1053](https://stellar.expert/explorer/testnet/tx/29df0b172575b518657f9e14ab1a5c379f2807dec13f5cac3b00cf84482e1053) |
| 7 | `v401_deploy_yield_pool` | [254b86cd32b8…048378](https://stellar.expert/explorer/testnet/tx/254b86cd32b8bc94f5fe9f27c08d486033e6dc91c2f6351cbe90875c27048378) |
| 8 | `v401_set_yield_adapter` | [1d79fa1d3dc7…ff1b68](https://stellar.expert/explorer/testnet/tx/1d79fa1d3dc7ea083daa759a13f35e799bcfc8757441ae80bedc8cb944ff1b68) |
| 9 | `v401_yield_deposit_4_xlm` | [28cd7d7caf72…01bbb](https://stellar.expert/explorer/testnet/tx/28cd7d7caf726d885eb7d21235c43de0e01912503893170ff45c9a9104101bbb) |
| 10 | `v401_yield_recall_4_xlm` | [c3c0dafaad97…5ac3d1](https://stellar.expert/explorer/testnet/tx/c3c0dafaad9733c1babba023466127b039cafc0a5fb255ccc47d2fe1ec5ac3d1) |
| 11 | `v450_upload_swap_router_wasm` | [eb8efb7475aa…b66c180](https://stellar.expert/explorer/testnet/tx/eb8efb7475aa183d6498b950df93fc92c997c51c74562e4acb2caec0db66c180) |
| 12 | `v450_deploy_swap_router` | [a0116eeb3455…6c60c0](https://stellar.expert/explorer/testnet/tx/a0116eeb34551220c05e4ec70e2f74d529de404e53a23df640325a65ee6c60c0) |
| 13 | `v450_init_swap_router` | [4ea74d4bec91…ef21d](https://stellar.expert/explorer/testnet/tx/4ea74d4bec911c40bf9d0c8f95a0754ee0e17272f98ac298a470632112def21d) |
| 14 | `v450_set_swap_router` | [5eef40e7eb50…34bff2](https://stellar.expert/explorer/testnet/tx/5eef40e7eb50a2069aed939283640670acc6f58f85970d110ee6c9178934bff2) |
| 15 | `v450_set_undo_delay_6` | [1a34027df0e8…1f3fa](https://stellar.expert/explorer/testnet/tx/1a34027df0e8ad6ad737a529859483e560d21c367232db67168c4002a111f3fa) |
| 16 | `v450_queue_pending_send_1xlm` | [7f09efd01fef…371b90](https://stellar.expert/explorer/testnet/tx/7f09efd01fef4dec78b2590833ea8f4e8ea4a7fd347a3bf4ac7b2ee9c6371b90) |
| 17 | `v450_cancel_pending_send` | [2e362e06de38…ce66e](https://stellar.expert/explorer/testnet/tx/2e362e06de3854f7916400f23b8375340c94d63615acc567af6b0c46740ce66e) |
| 18 | `v450_reset_undo_delay_0` | [4ccfb7643cef…5b6b3](https://stellar.expert/explorer/testnet/tx/4ccfb7643cefbbee1cce9f23c2cf38abffb70c52365a83a0c3672d0dd9d5b6b3) |
| 19 | `v450_set_duress_key` | [09dd3963f50f…0ddcd0](https://stellar.expert/explorer/testnet/tx/09dd3963f50f81794f22b9ff5295d481de7eb5edbb917a25e369eba2aa0ddcd0) |
| 20 | `v450_clear_duress_key` | [09d31ac58ba3…4f1e5](https://stellar.expert/explorer/testnet/tx/09d31ac58ba30a3f2990a122e8fb11223b47bb60d548a86e4ca542e64024f1e5) |

> Historical (superseded): `v4.1.0`/`v4.4.0` vault `CDKJLBESP3BZFXWAP4TWW3UBFX2VOWE7GSM6BM2N2F2Y44ZXGOJAQB7K` (wasm `8dcc4d85…`), `v4.0.0` vault `CA4X4LFY…` (wasm `574514cc…`).

---

## Run & Test

```bash
# Run full Rust workspace security, per-asset cap, WebAuthn UV & fuzz test suite
cargo test --workspace

# Build Chrome Web Store MV3 Extension package (v4.6.0) & run automated regression tests
npm install
node scripts/build-extension.mjs
node scripts/test-extension.mjs

# Redeploy the hardened contracts to Testnet (needs a stellar-cli 30+ wasm build)
stellar contract build --package bell_wallet
stellar contract build --package bell_swap_router
stellar contract build --package bell_yield_pool
npm run deploy:v4
```

## Layout

```text
contracts/bell_wallet      Soroban Protocol 30 Quantum Vault contract (ML-DSA-44, Vault Swap, Undo Send, Duress Key, per-asset caps)
contracts/bell_swap_router Constant-product AMM swap router linked by Quantum Vault
contracts/bell_yield_pool  Per-depositor locked yield adapter test contract (unused in consumer Extension UI)
packages/bell-agent-mcp    Zero-dependency MCP stdio server, x402 client, merchant middleware & CLI
extension/                 Chrome/Brave/Edge Manifest V3 Extension v4.6.0 (Checking G... + Quantum Vault C...)
web/                       Product Homepage (/), Offline Web PWA (/app/), Claim Portal (claim.html), Passkey Signer (p.html), shared soroban-client.js & crypto-ux.js
mobile/                    Capacitor Native Mobile wrapper (frozen / coming soon)
docs/                      PRIVACY.md, CHROME_WEB_STORE_LISTING.md, SECURITY_AUDIT.md, DORAHACKS_SUBMISSION.md
scripts/                   build-extension.mjs, test-extension.mjs, generate-cws-assets.py, deploy-wallet.mjs, deploy-v4.mjs
.github/workflows/         SEP-55 provenance (release.yml) & CI (build-apps.yml)
```
