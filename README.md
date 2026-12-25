# Bell Wallet (`v1.0.0`)

**Consumer Post-Quantum Smart Wallet on Stellar Protocol 30 — parallel sibling product to [Bell Vault](https://github.com/JustinX2016/bell-vault).**

Start immediately as an everyday zero-friction Stellar wallet (`MODE_STANDARD`), or toggle **Post-Quantum Shield (`MODE_SHIELD`)** anytime for NIST FIPS 204 `ML-DSA-44` (`CAP-87`) protection, fixed-window daily spending limits, 0-gas Passkey spending with passive check-in, Dual-Path Fast Full-Exit, Panic Freeze, and Private Merkle Inheritance.

- **Live PWA App (Mobile + Desktop)**: https://bell.astroteam.site/wallet/
- **Shared Gasless Relayer & Watchdog**: https://bell.astroteam.site/api/health
- **SEP-55 Build Provenance**: [`.github/workflows/release.yml`](./.github/workflows/release.yml)

---

## Live Testnet Deployment (`v1.0.0` · 2026-12-25)

- **Contract ID**: [`CANTKOTOFRLHJ62NNCWG6V3K25BZFYSXLNS2IV46QVDLWEEPU3IQ7DHQ`](https://stellar.expert/explorer/testnet/contract/CANTKOTOFRLHJ62NNCWG6V3K25BZFYSXLNS2IV46QVDLWEEPU3IQ7DHQ)
- **Wasm Hash (SHA-256)**: `6c9effeaaf2e8b6bc0a6b8a852a979bf2545b2678a03715d763b384acf6aaa84` (`33,699 bytes` optimized, **33 exported functions**, including `__check_auth`)
- **Full JSON**: [`deployments.json`](./deployments.json)

| # | Step | Transaction Hash (Stellar Expert) |
| --- | --- | --- |
| 1 | `upload_wallet_wasm` | [`da39b5db7aaf…5b6680fe0`](https://stellar.expert/explorer/testnet/tx/da39b5db7aaf71f4e9ec2e3a433a85eb607bb60ae33ad1f7c227a845b6680fe0) |
| 2 | `deploy_bell_wallet` | [`565f8d31d497…406bbcdfb`](https://stellar.expert/explorer/testnet/tx/565f8d31d4971b0dac1818c825531a428be734c3347c8041a636fdb406bbcdfb) |
| 3 | `init_standard_mode` | [`ef6c819259c9…04b6a2b972`](https://stellar.expert/explorer/testnet/tx/ef6c819259c9bf70c12b77b34c1b9ded82c43359c09ef18bf12c4204b6a2b972) |
| 4 | `deposit_30_xlm` | [`277a5349281f…4fa091ded7c`](https://stellar.expert/explorer/testnet/tx/277a5349281f4b14c70090ed1ccd1a0150895b86ffcc047ee51884fa091ded7c) |
| 5 | `send_standard_mode` | [`9c82c06fa083…088aff212b7`](https://stellar.expert/explorer/testnet/tx/9c82c06fa083c6895210f95afb3b620e38dfcdd29f34893e8e52c088aff212b7) |
| 6 | `set_passkey_p256` | [`6ead6655e78a…46bc3d9efdc`](https://stellar.expert/explorer/testnet/tx/6ead6655e78a779ae2de8c68ab60283d558065b215a3b629c80b246bc3d9efdc) |
| 7 | `enable_pq_shield_mldsa44` | [`ccb6a5edb4a9…7b3caedd18e`](https://stellar.expert/explorer/testnet/tx/ccb6a5edb4a9c42548a20b5bfa4fc7550ff3995f0dfeb6f0cdb457b3caedd18e) |
| 8 | `send_passkey_passive_checkin` | [`019d42ee615a…452f0fb533`](https://stellar.expert/explorer/testnet/tx/019d42ee615a22e5ecabbd459b060cbf2e03cdac6b861bcf2f5e10452f0fb533) |
| 9 | `request_cooldown_exit` | [`143065ca9441…22ebb117ecfd8b`](https://stellar.expert/explorer/testnet/tx/143065ca94417946fc0ec7c71f1ca021a5f22c2808ed03725b22ebb117ecfd8b) |
| 10 | `panic_freeze_cancels_exit` | [`ec6993e751c5…9e7ebeaa5d9`](https://stellar.expert/explorer/testnet/tx/ec6993e751c5d3ad872ba09e64b1836de016a9dcacf8fed36c5599e7ebeaa5d9) |
| 11 | `unfreeze_mldsa44` | [`6eefaf6f2acf…483e3f137c6`](https://stellar.expert/explorer/testnet/tx/6eefaf6f2acf5bcd3c8d0d00bd4429c9cec832d6e442d5daa7e32483e3f137c6) |
| 12 | `instant_exit_all_2fa_100pct` | [`8ad0e3dd2e54…82717beec497`](https://stellar.expert/explorer/testnet/tx/8ad0e3dd2e54df11a84a5a835c7df9f4d36acd024e7b00b0f5ec82717beec497) |

---

## Core Architecture

1. **Dual-Mode Wallet (`MODE_STANDARD` ↔ `MODE_SHIELD`)**:
   - Start immediately with zero friction (`init` → `send` any amount).
   - Enable Post-Quantum Shield (`enable_pq_shield`) anytime in 1 TX for `ML-DSA-44` vault protection, fixed-window daily spending limit (`budget_epoch`), Panic Freeze, and Passkey inheritance.
   - Downgrading (`disable_pq_shield`) or modifying limits (`set_daily_limit`, `set_schedule`) requires valid `ML-DSA-44` authorization (`bell-wallet-v1` domain-bound to `network_id` + `wallet_strkey` + `nonce`).
2. **Everyday Gasless Passkey Spending + Passive Check-In**:
   - `send_passkey_webauthn` (FaceID / TouchID / Windows Hello) & `send_passkey_raw` settle inside the fixed daily budget at **0 XLM user gas** via our VPS Relayer (`/api/wallet/*`) while silently refreshing `LastCheckin` (without ever resetting spent daily allowance).
3. **Dual-Path Fast Full-Exit (`Withdraw 100% Fast & Safely`)**:
   - **Path A — Instant 2FA Exit (~5s, 0 wait)**: `instant_exit_all` (`Owner + ML-DSA-44`) or `instant_exit_all_webauthn` (`WebAuthn FaceID + ML-DSA-44`, 0 XLM gas) sweeps **100% of all wallet tokens** (Primary + XLM + up to 4 extra SEP-41 assets) in **1 Stellar ledger**.
   - **Path B — Cooldown Exit (No Cold Key Needed)**: `request_fast_exit(to)` opens a short configurable cooldown (`exit_cooldown`) and emits `ExitRequested` for 24/7 Watchdog red alert; real owner runs `execute_fast_exit()` after cooldown, or cancels/freezes immediately via `cancel_fast_exit()` / `panic_freeze()`.
4. **Private Passkey Dead-Man's-Switch Inheritance**:
   - Set human-friendly check-in intervals (2 weeks / 1 month / 3 months / 6 months / 1 year), commit up to 8 hidden heirs as a 32-byte SHA-256 Merkle root (`set_heir_root`), distribute `.claimkit.json`, stream all tokens linearly (`claim` + `withdraw_drip`), and retain `abort_inheritance` (`ML-DSA-44`).
5. **CAP-46 Smart Account (`__check_auth`)**:
   - Authorizes external Stellar dApps via `WalletAuthSig::{Mldsa, PasskeyRaw, PasskeyWebAuthn}` while `Active` and unfrozen (strictly blocking self-calls and frozen/Veto access).

---

## Run & Test

```bash
# Run all 6 Rust integration tests (Standard/Shield, Passive Passkey, Dual-Path Fast Exit, Panic Freeze, Inheritance, CAP-46)
cargo test --workspace

# Deploy & run 12 live Protocol 30 Testnet verification transactions
npm install
npm run deploy:testnet
```

## Layout

```text
contracts/bell_wallet  Soroban Protocol 30 smart wallet (33 exported functions, 33.7 KB Wasm)
scripts/               deploy-wallet.mjs (live Testnet deployment & 12-TX verification)
web/                   Mobile-first Zero-CDN PWA (deployed live at bell.astroteam.site/wallet/)
.github/workflows/     SEP-55 signed build provenance attestation (release.yml)
```
