# Bell Wallet (`v3.0.0`)

**Multi-Platform Consumer Post-Quantum Smart Wallet on Stellar Protocol 30 (English Default + EN/VI) — parallel sibling product to [Bell Vault](https://github.com/JustinX2016/bell-vault).**

- **Product Homepage**: https://bell.astroteam.site/wallet/
- **Live Web Wallet App (Simple / Pro Mode · Offline PWA)**: https://bell.astroteam.site/wallet/app/
- **Chrome / Brave / Edge Extension (`v3.0.0` MV3 — Guided Onboarding Wizard, Dedicated Settings Menu, Multi-Account, Named Address Book, Horizon Activity, DEX Swap & Freighter Shim)**: [`extension/`](./extension) · [Download `.zip`](https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v3.0.0.zip)
- **Mobile App (Signed Android APK + Play Store `.aab` + Verified iOS Capacitor Xcode Project)**: [`mobile/`](./mobile) · [GitHub Releases](https://github.com/JustinX2016/bell-wallet/releases)
- **Live Soroban Auto-Yield Pool (`bell_yield_pool.wasm`)**: [`CDZ7XVJXHR7OXJVJH27L4TCUX24YFUA4IES5GT33P6EHINROSX2FOJ2Z`](https://stellar.expert/explorer/testnet/contract/CDZ7XVJXHR7OXJVJH27L4TCUX24YFUA4IES5GT33P6EHINROSX2FOJ2Z) (verified `set_yield_adapter` → `yield_deposit` → `yield_recall` on Protocol 30 Testnet)
- **Hardened Gasless Relayer & Watchdog (`v3.0.0` — Per-Wallet Daily Gas Quota, Horizon TX History, SSRF-Safe SEP-2 Federation, Oracle Price Guard & Live x402 Paid API)**:
  - Health & Operational Status: https://bell.astroteam.site/api/status
  - Oracle Price Guard: https://bell.astroteam.site/api/oracle/prices
  - Stellar DEX Quote: https://bell.astroteam.site/api/dex/quote?from=XLM&to=USDC&amount=10
  - Live x402 Paid API: https://bell.astroteam.site/api/x402/market-intel
- **Hardened Client Crypto (`v3.0.0`)**: Memory-Hard 4 MB ROMix + `600,000` PBKDF2-SHA256 + `AES-256-GCM` (backward-compatible with v1/v2 backups), Passphrase + 6-Digit PIN support, Duress PIN, GF(256) Shamir 2-of-3 & Offline SEP-7 QR.
- **Documentation**: [`docs/DORAHACKS_SUBMISSION.md`](./docs/DORAHACKS_SUBMISSION.md) · [`docs/SECURITY_AUDIT.md`](./docs/SECURITY_AUDIT.md) · [`docs/PRIVACY.md`](./docs/PRIVACY.md)
- **SEP-55 Provenance & Multi-Platform CI**: [`release.yml`](./.github/workflows/release.yml) · [`build-apps.yml`](./.github/workflows/build-apps.yml)

---

## Live Testnet Deployment (`v2.0.0` · 2026-12-25)

- **Contract ID**: [`CDXMGXEIYA5BE6HV7SFZ33IYBQCXQ4WKCELCLJQW4EWWC3D4TYEJEXV7`](https://stellar.expert/explorer/testnet/contract/CDXMGXEIYA5BE6HV7SFZ33IYBQCXQ4WKCELCLJQW4EWWC3D4TYEJEXV7)
- **Wasm Hash (SHA-256)**: `d7307ee33937473e3f4750aa34bfb4fbc0b684479734b47faf925c63306760b1` (`45,995 bytes` optimized, **51 exported functions**, including `__check_auth`)
- **On-Chain Proof**: **20 / 20 live Testnet transactions PASS** + **3 / 3 live adversarial exploit simulations REVERTED as expected** (`untrusted_send_above_cap`, `subcard_unapproved_merchant`, `instant_exit_blocked_under_duress`).
- **Full JSON**: [`deployments.json`](./deployments.json)

| # | Step | Transaction Hash (Stellar Expert) |
| --- | --- | --- |
| 1 | `upload_wallet_v2_wasm` | [`3184e756008e…07e3bf0e8`](https://stellar.expert/explorer/testnet/tx/3184e756008e4b7712d60a6e0867b1e035159633a4fa93eb311a1af07e3bf0e8) |
| 2 | `deploy_bell_wallet_v2` | [`4a09cf915119…268999590`](https://stellar.expert/explorer/testnet/tx/4a09cf915119c8a2cba9511d9bab25b6f4950d55c1ccd1440691868268999590) |
| 3 | `init_standard_v2` | [`66e4a517c9da…e1f769efa`](https://stellar.expert/explorer/testnet/tx/66e4a517c9da9a0024542b3ff7fdef52d9f60a33f48fc4751f6a50fe1f769efa) |
| 4 | `deposit_35_xlm` | [`19d31957d638…c67d42d8`](https://stellar.expert/explorer/testnet/tx/19d31957d638ffd32e8c73807be54ec53819ff0911ab6eaf9e19bd26c67d42d8) |
| 5 | `send_standard_mode` | [`3dd30faa49b9…d808523a3`](https://stellar.expert/explorer/testnet/tx/3dd30faa49b9c03b162304703ed167567d32d0df4a95bfde88646aed808523a3) |
| 6 | `set_passkey_p256` | [`95311c71524f…308bbacab5`](https://stellar.expert/explorer/testnet/tx/95311c71524fc90a792114547c149ee1f871982c89b83fc36460c3308bbacab5) |
| 7 | `enable_pq_shield_v2` | [`1eadd9389cff…19e89e46b9`](https://stellar.expert/explorer/testnet/tx/1eadd9389cff5c0ec0f6a7cd986262d98035190b1249b57e5e242f19e89e46b9) |
| 8 | `set_untrusted_phishing_cap` | [`9151ba6d97a3…59468531`](https://stellar.expert/explorer/testnet/tx/9151ba6d97a3e749dc68dec3d1fc6184a61bbb59da8931daa2299d159468531) |
| 9 | `add_trusted_contact` | [`ef38ba06f40f…29e5f581c`](https://stellar.expert/explorer/testnet/tx/ef38ba06f40f0caeda251cbd9f943f0862bb887f773dc208248db3729e5f581c) |
| 10 | `send_passkey_passive_checkin` | [`60cb173720f4…c825421de6`](https://stellar.expert/explorer/testnet/tx/60cb173720f432f58b2d26b60da28f99facd1d60d8da747132f62ec825421de6) |
| 11 | `set_subcard_ai_agent` | [`c0751e3df7b9…883079b1690`](https://stellar.expert/explorer/testnet/tx/c0751e3df7b9a7cade82b2942d42c8c6f1d859fa65ea02966bd68883079b1690) |
| 12 | `subcard_pay_approved` | [`62b1e5a0a4fe…4284cbc6ae`](https://stellar.expert/explorer/testnet/tx/62b1e5a0a4fe8e6184ffa10fe60d314751ab04161191200fdc751d4284cbc6ae) |
| 13 | `revoke_subcard_killswitch` | [`510e42b62321…5147dc49860`](https://stellar.expert/explorer/testnet/tx/510e42b6232135b7e85bf521c6bbc7b64c9c1dc01131a7e0458a45147dc49860) |
| 14 | `duress_lock_alarm` | [`7e65773ea6b7…7ce1a0af5`](https://stellar.expert/explorer/testnet/tx/7e65773ea6b761d1b7b5b7b2f8bda384550994bb9d76fe40f24667a7ce1a0af5) |
| 15 | `unfreeze_mldsa44` | [`8b8c78a27123…34ee5e9d9a`](https://stellar.expert/explorer/testnet/tx/8b8c78a27123a55fac07eefb60d1c5415678104e993954b1ecd41334ee5e9d9a) |
| 16 | `instant_exit_all_2fa_100pct` | [`f5367c2df782…a55e82d73cb`](https://stellar.expert/explorer/testnet/tx/f5367c2df78263fbb6f1e1c780447da126d9fba3911b6206e0d83a55e82d73cb) |
| 17 | `set_guardians_2of3_recovery` | [`d17489551373…de8e1df1722`](https://stellar.expert/explorer/testnet/tx/d174895513731d939fc8fccb0ef18424c9a471559d78158626575de8e1df1722) |
| 18 | `propose_recovery_g1` | [`2803594da099…5c2cde9aa7a`](https://stellar.expert/explorer/testnet/tx/2803594da099b4fbec06a03b3ab91547a043f0674d78a2e25c7785c2cde9aa7a) |
| 19 | `approve_recovery_g2` | [`aa924c814887…91c08b611d88`](https://stellar.expert/explorer/testnet/tx/aa924c8148878527f79d1f6410a6180fa090263b23d80abe3b0d91c08b611d88) |
| 20 | `execute_recovery_2of3_owner_rotated` | [`d4d9b6ec4341…8281bf54058`](https://stellar.expert/explorer/testnet/tx/d4d9b6ec434192a69a3e523539ac9dafba4f236e531870d8db77d8281bf54058) |

---

## What's New in `v2.0.0` (Tracks A + B + C + Security Audit)

### Track A — Consumer Everyday UX & Anti-Phishing
1. **Encrypted 6-Digit PIN IndexedDB Vault (`web/crypto-ux.js`)**: `PBKDF2-SHA256` (200,000 iterations) + `AES-256-GCM` stores the user's `ML-DSA-44` vault seed locally without re-uploading files on every session.
2. **Offline SEP-7 QR Receive**: Zero-dependency ISO/IEC 18004 QR SVG encoder (`web+stellar:pay?destination=...&amount=...`).
3. **On-Chain Trusted Contacts & Anti-Phishing Cap**: `set_trusted_contact` + `set_untrusted_limit` cap transfers to unknown recipients while allowing trusted addresses up to the full daily budget, paired with a client-side Pre-Flight TX Guard.

### Track B — Next-Gen Security, Social Recovery & Physical Coercion Defense
4. **`2-of-3` Post-Quantum Social Recovery Queue**: `set_guardians`, `propose_recovery`, `approve_recovery`, `execute_recovery` with mandatory `rotation_timelock` (`ACT_ROTATE_OWNER`, `ACT_UNFREEZE`, `ACT_INSTANT_EXIT`, `ACT_SEND_PQ`, `ACT_DISABLE_SHIELD`). When `threshold >= 2`, solo `ML-DSA-44` bypasses are cryptographically blocked (`require_solo`).
5. **Offline GF(256) Shamir 2-of-3 Secret Sharing & Web NFC Cold Card**: Split the 32-byte PQ master seed into 3 printable / NFC NDEF shares so no single lost paper or card compromises the wallet.
6. **Duress Mode (Silent Decoy + On-Chain Lock)**: Entering a secondary Duress PIN in the PWA opens a believable low-balance Decoy Wallet while triggering on-chain `duress_lock` (blocking all spending AND `instant_exit_all`) and firing a `CRITICAL_DURESS_ALARM` via the 24/7 Watchdog.

### Track C — Family/AI Sub-Cards, Auto-Yield & Cross-Chain Bridge
7. **Family & AI Agent Sub-Cards**: `set_subcard`, `subcard_pay`, `revoke_subcard` issue scoped spending cards with fixed-window budgets, explicit merchant whitelists (`max 8`), and a 1-tap kill-switch (ideal for family allowances or autonomous x402/MPP AI agents).
8. **Auto-Yield RWA Adapter + Automatic Exit Unwind**: `set_yield_adapter`, `yield_deposit`, `yield_recall` park idle vault savings in a yield/RWA adapter (e.g. Blend/DeFindex/Treasury) — and `sweep_all_assets` automatically recalls principal before sweeping **100%** during Fast Full-Exit (`instant_exit_all` or `execute_fast_exit`).
9. **Cross-Chain USDC Deposit Panel**: Built-in Circle CCTP & Stellar Anchor SEP-24 on-ramp guide inside the Receive/Deposit tab.

### Security Audit & Hardening (`BW-01` – `BW-08`)
- Audited and remediated **8 real findings** (2 Critical, 2 High, 3 Medium, 1 Low) across the Soroban contract, VPS Relayer, and Web PWA — see [`docs/SECURITY_AUDIT.md`](./docs/SECURITY_AUDIT.md).
- **10 / 10 Rust adversarial & integration tests + 10,000 randomized property fuzz assertions** pass (`cargo test --workspace`).

---

## Run & Test

```bash
# Run all 10 Rust tests + 10,000 property fuzzing checks
cargo test --workspace

# Deploy v2.0.0 & run 20 live Protocol 30 Testnet TXs + 3 adversarial revert proofs
npm install
npm run deploy:testnet
```

## Layout

```text
contracts/bell_wallet  Soroban Protocol 30 smart wallet (51 exported functions, 46 KB Wasm)
extension/             Chrome/Brave/Edge Manifest V3 Extension + window.bellWallet dApp Connector
mobile/                Capacitor 6 Native Mobile project (Android APK + iOS Xcode + Native Bridge)
web/                   Product Homepage (/) + Live Offline PWA App (/app/) + Extension ZIP (/downloads/)
docs/SECURITY_AUDIT.md Full vulnerability audit, remediation log (BW-01..BW-08) & test matrix
scripts/               deploy-wallet.mjs, build-extension.mjs, test-extension.mjs, sync-mobile.mjs
.github/workflows/     SEP-55 provenance (release.yml) + Extension ZIP & Android APK CI (build-apps.yml)
```
