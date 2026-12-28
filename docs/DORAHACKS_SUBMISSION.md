# Bell Protocol (Bell Wallet + Bell Vault) - Stellar Hacks: Full Orbit Submission Kit

> **Historical Archive Notice (2026-12-28):** This submission kit documents the **`v2.2.0`** hackathon snapshot (`CDXMGX…` / retired `/wallet/app/` links). For current **`v4.6.0`** Testnet contracts, Extension MV3 package, Heir Claim Portal, and bilingual documentation, see [`README.md`](../README.md) and https://bell.astroteam.site/wallet/docs/.

## 1. Elevator Pitch (One-Liner)
**Bell Wallet & Bell Vault** are the first **consumer + institutional Post-Quantum Smart Accounts on Stellar Protocol 30**, combining native NIST FIPS 204 `ML-DSA-44` (`CAP-87`), gasless WebAuthn Passkeys (`CAP-51`), **HTTP 402 (`x402`) AI Agent Sub-Cards**, **Dual-Path 100% Fast Full-Exit with Auto-Yield Unwind**, **Duress Decoy PIN**, **2-of-3 PQ Social Recovery + NFC/Shamir**, and **Private Merkle Inheritance** across Web PWA, Chrome Extension (MV3), and Signed Native Android APK.

---

## 2. Direct Alignment with *Stellar Hacks: Full Orbit* Challenges

| Organizer Prompt / Track | How Bell Protocol Delivers (Live & Verified on Protocol 30) |
| --- | --- |
| **No seed phrase, no fees** | 0-gas WebAuthn Passkey (`CAP-51`) spending, passive check-in, and gasless 2FA Fast Exit sponsored by our live VPS Relayer (`/api/wallet/*`, `10,000 XLM` Testnet sponsor). |
| **Agent wallet with real limits** | On-chain `set_subcard` + `subcard_pay` + `revoke_subcard` issue scoped AI Agent cards with fixed-window caps, explicit merchant whitelists (`max 8`), and a 1-tap kill-switch, tested on-chain with live revert proof for rogue merchants. |
| **Paid API, your choice of dollar (x402)** | Live HTTP 402 endpoint `https://bell.astroteam.site/api/x402/market-intel` returns genuine `HTTP 402`, verifies `subcard_pay` on Soroban Testnet RPC with merchant recipient binding + `HTTP 409` anti-replay, and unlocks live Oracle/PQ risk intelligence (`npm run demo:x402`). |
| **Price guard & Put tokenized assets to work** | Live Oracle Price Guard (`/api/oracle/prices` + `/api/dex/quote`) monitors XLM/USDC/EURC peg & DEX spreads; Auto-Yield RWA Adapter (`yield_deposit` / `yield_recall`) automatically unwinds deployed principal inside `sweep_all_assets` during 5-second Fast Full-Exit! |
| **Name it and prove it (SEP-55)** | Both `bell-wallet` and `bell-vault` ship reproducible GitHub Actions **SEP-55 Build Provenance Attestations** (`actions/attest-build-provenance@v2` + `stellar/stellar-cli@v30.0.1`) passing green on every tagged release. |
| **Protocol 30 Frontier Innovation** | Native `CAP-87` `ml_dsa_44_verify` + `CAP-46` `__check_auth` + `Duress Mode` (`duress_lock` + silent Decoy UI) + GF(256) Shamir 2-of-3 / NFC Cold Card + Chrome MV3 Extension + Signed Android APK. |

---

## 3. Live Judge Verification Links (Zero Setup Required)

- **Bell Wallet Product Homepage**: https://bell.astroteam.site/wallet/
- **Bell Wallet Interactive Web App (PWA)**: https://bell.astroteam.site/wallet/app/
- **Bell Vault Pro (Institutional Custody + Extension Connect)**: https://bell.astroteam.site/
- **Chrome / Brave / Edge Extension (`v2.2.0` MV3 `.zip`)**: https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v2.2.0.zip
- **Native Android APK (`v2.2.0` Signed Release & Debug)**: https://github.com/JustinX2016/bell-wallet/releases
- **Live Gasless Relayer, Oracle & x402 API**:
  - Health: https://bell.astroteam.site/api/health
  - Live Oracle Price Guard: https://bell.astroteam.site/api/oracle/prices
  - Live DEX Quote: https://bell.astroteam.site/api/dex/quote?from=XLM&to=USDC&amount=10
  - Live HTTP 402 Paid API: https://bell.astroteam.site/api/x402/market-intel (returns `HTTP 402`)
- **Live Protocol 30 Contracts (Stellar Expert)**:
  - **Bell Wallet v2**: [`CDXMGXEIYA5BE6HV7SFZ33IYBQCXQ4WKCELCLJQW4EWWC3D4TYEJEXV7`](https://stellar.expert/explorer/testnet/contract/CDXMGXEIYA5BE6HV7SFZ33IYBQCXQ4WKCELCLJQW4EWWC3D4TYEJEXV7) (`20/20` TXs PASS + `3/3` on-chain exploit reverts)
  - **Bell Vault v1**: [`CDCOI6JDMRV3X2DP7EDRGVAHLL5QYLFSJYKTHU2CGUERDVWIVF7P4X75`](https://stellar.expert/explorer/testnet/contract/CDCOI6JDMRV3X2DP7EDRGVAHLL5QYLFSJYKTHU2CGUERDVWIVF7P4X75) (`25/25` TXs PASS)
- **Repositories & Security Audit**:
  - Bell Wallet: https://github.com/JustinX2016/bell-wallet · [Security Audit (`BW-01`..`BW-08`)](https://github.com/JustinX2016/bell-wallet/blob/main/docs/SECURITY_AUDIT.md)
  - Bell Vault: https://github.com/JustinX2016/bell-vault

---

## 4. 3-Minute Demo Video Script (For DoraHacks Submission)

- **0:00 – 0:25 · Hook & Problem**: Show `https://bell.astroteam.site/wallet/`. Explain why wallets fail today: either zero security (one phished key drains 100%) or terrible UX (hardware cold vaults lock funds when you need them fast). Introduce Bell Wallet on **Stellar Protocol 30**.
- **0:25 – 0:55 · Dual-Mode & Anti-Phishing (Live Testnet)**: Open `/wallet/app/`. Click **"Tạo Bell Wallet v2 (30 XLM)"** (instant Standard Mode) → switch to Tab 2 and toggle **Quantum Shield (`ML-DSA-44`)** with 5 XLM daily cap + 2 XLM untrusted cap. Show **Pre-Flight Guard** blocking a 4 XLM transfer to an unknown address.
- **0:55 – 1:30 · Live HTTP 402 (x402) AI Agent Sub-Card**: Open Tab 4 → show Live **Oracle Price Guard** & **Stellar DEX Quote**, then click **"🤖 Chạy Live x402 AI Agent"**. Watch it hit real `HTTP 402`, issue a merchant-whitelisted Sub-Card, settle `1 XLM` via `subcard_pay`, unlock `HTTP 200` intelligence, and explain that rogue merchants revert on-chain.
- **1:30 – 2:05 · Duress Decoy PIN & Dual-Path Fast Full-Exit**: Demonstrate saving a 6-digit PIN + **Duress PIN**; unlocking with Duress PIN shows a believable 12.50 XLM Decoy Wallet while locking the real vault (`duress_lock` blocks even `instant_exit_all` under `BW-01`). Then unfreeze with `ML-DSA-44` and trigger **⚡ Instant 100% Exit** (auto-unwinding Yield in ~5s).
- **2:05 – 2:40 · Multi-Platform Proof (Chrome Extension ↔ Bell Vault Pro + Android APK)**: Open **Bell Wallet Chrome Extension**, show Multi-Asset & DEX Swap, then open **Bell Vault Pro (`https://bell.astroteam.site`)** and click **"Connect Bell Wallet"** → real `window.bellWallet` approval popup + `ML-DSA-44` signature verification! Show the CI-built **Signed Android APK** & **2-of-3 Social Recovery / Shamir NFC**.
- **2:40 – 3:00 · Security & Verification Close**: Flash `10/10 Rust tests + 10,000 fuzz checks`, `8/8 remediated findings (BW-01..08)`, live pen-tests (`403` CSRF, `400` SSRF), and green **SEP-55** GitHub Provenance badges.
