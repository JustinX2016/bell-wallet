# Bell Wallet v4.6.0 — Chrome Web Store Submission Guide (Copy-Paste Ready)

> Upload package: **`dist/bell-wallet-extension-v4.6.0-cws.zip`** (`561,165 bytes`, also mirrored at `https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v4.6.0-cws.zip`, SHA-256 `3F71EE4FB6F79A134D7B551E8442077657232DADD09FEC56F0F0B1CA2D62E924`).
> Graphic assets folder: **`store-assets/`** (refreshed from live `v4.6.0` Adena-style UI; all 24-bit RGB PNG, zero alpha on screenshots & promo tiles).

---

## 1. Store Listing Tab

- **Extension Name (auto-read from `manifest.json`, 41/45 chars):**
  `Bell Wallet — Post-Quantum Stellar Wallet`
- **Summary (auto-read from `manifest.json`, 127/132 chars):**
  `Non-custodial Stellar wallet: Mainnet & Testnet Checking, Post-Quantum ML-DSA-44 Vault, per-asset caps & 1-TX Horizon DEX swap.`
- **Category:** `Productivity` (or `Tools` / `Workflow & Planning`; Google recommends Productivity / Tools for Web3 wallets)
- **Language:** `English`
- **Official Website URL:** `https://bell.astroteam.site/wallet/`
- **Support URL:** `https://github.com/JustinX2016/bell-wallet/issues`
- **Privacy Policy URL:** `https://bell.astroteam.site/wallet/privacy.html`

### Detailed Description (Copy-Paste into Chrome Web Store)

```text
Bell Wallet v4.6.0 is an open-source, 100% self-custodial Guarded Stellar Wallet for Stellar Mainnet and Soroban Protocol 30 Testnet Preview.

Combine fast everyday Checking (G…) on Mainnet & Testnet with an opt-in Quantum Vault (C…) enforcing NIST FIPS 204 ML-DSA-44 signatures and per-asset anti-phishing caps.

KEY FEATURES
• Instant 0-TX Onboarding & 12-Word BIP-39 / SEP-0005 Recovery Phrase: Create a standard Stellar wallet in ~1 second with a mandatory 2-word backup check. The same 12-word phrase deterministically derives your Checking (G…) account, your ML-DSA-44 key, and a deterministic contract salt so restoring 12 words recovers BOTH Checking (G…) and Quantum Vault (C…) automatically.
• Dual-Bucket Checking (G…) + Quantum Vault (C…): Use Checking (G…) on Stellar Mainnet and Testnet for exchange deposits, Freighter-compatible dApps, and everyday transfers. Opt into Quantum Vault (C…) on Protocol 30 Testnet Preview whenever your balance grows.
• Post-Quantum Vault Protection & Per-Asset Caps: Native Protocol 30 CAP-87 ML-DSA-44 signature verification paired with independent per-asset XLM and USDC daily spending caps and unknown-recipient anti-phishing ceilings.
• Optional Seed-Removed Watch Mode (Cold-PQ) & Hardened Fast Exit: Optionally remove your ML-DSA-44 secret key from Chrome entirely so any browser compromise stays trapped inside on-chain daily caps. Full-exit supports instant ML-DSA-44 sweeps or a hardened timelocked cooldown (>= 24 hours / 17,280 ledgers) that never bypasses 2-of-3 Guardians.
• Atomic Vault Swap (BellSwapRouter) & On-Chain Undo Send: Swap directly inside your Quantum Vault (C…) with zero lingering token allowance, verified balance deltas, slippage/deadline guards, and configurable Undo Send delay (up to 1 hour / 720 ledgers) with CAP-46 reservation protection.
• Zero-Privilege Duress Key & Travel Mode: Configure a separate encrypted decoy slot (zero duressHash in storage) plus an optional zero-privilege on-chain DuressKey that freezes the vault even under 2-of-3 Guardians. Temporarily clamp XLM/USDC caps with Travel Mode and restore exact pre-travel settings anytime.
• 1-TX Direct Horizon DEX Swap (XLM ⇄ USDC): Swap directly against Stellar Horizon strict-send path payments from Checking (G…) in one atomic transaction — auto-creating the USDC trustline with zero relayer dependency.
• Optional 0-Gas Mobile Passkey Convenience: Pair iPhone Face ID, Android Fingerprint, or Bluetooth Hybrid Passkey (FIDO2 P-256) with local WebCrypto Proof-of-Possession and on-chain User Verification (UV) for optional 0-gas within-cap daily spends and passive check-ins.
• On-Chain Named Address Book: Save trusted contacts by name and automatically revoke trust on-chain when removing a contact under Quantum Shield.
• Hardened Local Encryption & Session Isolation: Keys never leave your browser — protected locally with Memory-Hard 4 MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM and portable via unified encrypted .bellkey.json v3 backups. Plaintext mnemonics and ML-DSA-44 private keys never enter chrome.storage.session and are wiped on lock.
• Direct Stellar Mainnet & Testnet RPC + Freighter-Compatible dApp Provider: Queries horizon.stellar.org and mainnet.sorobanrpc.com directly, injects window.bellWallet (and a non-clobbering Freighter shim), and verifies Chrome sender origins before opening the Pre-Flight approval window.

100% OPEN SOURCE & PRIVACY-FIRST
Zero telemetry, zero external CDNs, zero remote code, least-privilege permissions (storage, alarms), and full EN/VI language support.
Source code: https://github.com/JustinX2016/bell-wallet
```

---

## 2. Graphic Assets to Upload (`store-assets/`)

| Chrome Web Store Slot | Exact File | Dimensions & Format |
|---|---|---|
| **Store Icon** | `store-assets/cws-icon-128x128.png` | `128×128` PNG (96×96 icon centered with 16px safe padding) |
| **Screenshot 1 (Hero / Checking + Vault Home)** | `store-assets/cws-1-popup-home-1280x800.png` | `1280×800` 24-bit RGB PNG (no alpha) |
| **Screenshot 2 (Per-Asset Caps & Cold-PQ)** | `store-assets/cws-2-settings-security-1280x800.png` | `1280×800` 24-bit RGB PNG (no alpha) |
| **Screenshot 3 (Instant 12-Word BIP-39 Setup)** | `store-assets/cws-3-onboarding-1280x800.png` | `1280×800` 24-bit RGB PNG (no alpha) |
| **Screenshot 4 (1-TX Direct Horizon DEX Swap)** | `store-assets/cws-4-dapp-preflight-1280x800.png` | `1280×800` 24-bit RGB PNG (no alpha) |
| **Small Promo Tile** | `store-assets/cws-promo-small-440x280.png` | `440×280` 24-bit RGB PNG (no alpha) |
| **Marquee Promo Tile** | `store-assets/cws-promo-marquee-1400x560.png` | `1400×560` 24-bit RGB PNG (no alpha) |

---

## 3. Privacy Practices Tab (Copy-Paste Ready)

### Single Purpose Description
```text
Bell Wallet is a self-custodial cryptocurrency wallet extension for managing Stellar Mainnet/Testnet Checking accounts and Soroban Protocol 30 Quantum Vault smart accounts, signing transactions locally, swapping Stellar assets via Horizon DEX, and connecting to Stellar web applications.
```

### Permission Justifications

- **`storage`:**
  ```text
  Stores the user's locally encrypted wallet vault metadata, active network (Mainnet/Testnet), display language preference (EN/VI), auto-lock duration, named address book, and the list of website origins the user explicitly approved to connect via window.bellWallet. Plaintext mnemonics and ML-DSA-44 secrets are never stored in session storage.
  ```
- **`alarms`:**
  ```text
  Schedules an inactivity timer (default 15 minutes, user-configurable) that automatically clears the unlocked wallet session from memory and locks the extension.
  ```
- **Host Permissions (`horizon.stellar.org`, `mainnet.sorobanrpc.com`, `soroban-testnet.stellar.org`, `horizon-testnet.stellar.org`, `friendbot.stellar.org`, `bell.astroteam.site`):**
  ```text
  Required strictly for core wallet operations: querying public Stellar Mainnet & Testnet balances, contract events/state, and direct Horizon DEX strict-send swap routes; broadcasting locally signed transactions; optionally funding Testnet wallets via Friendbot; and optionally relaying user-initiated 0-gas FIDO2 Passkey challenges or SEP-2 Federation lookups via bell.astroteam.site/api.
  ```
- **Content Scripts (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`):**
  ```text
  Standard Web3 wallet provider injection (identical to MetaMask and Freighter). Injects a minimal window.bellWallet provider bridge into web pages so any Stellar dApp (including developer localhost apps) can request user-approved wallet access and transaction signatures. Every request validates Chrome's trusted sender origin and opens an explicit Bell Wallet review window; the content script never inspects, scrapes, or transmits webpage content, forms, or browsing history.
  ```
- **Are you using remote code?** → Select **`No, I am not using remote code`**.
  ```text
  All JavaScript modules, cryptographic libraries (@noble/post-quantum, @stellar/stellar-sdk), shared Soroban/Horizon client helpers (soroban-client.js), UI fonts, and offline QR encoders are bundled directly inside the submitted ZIP package under a strict script-src 'self' Content Security Policy.
  ```

### Data Usage Disclosures
- Check **NONE** of the personal data collection checkboxes (Bell Wallet does not collect personally identifiable information, health, financial credentials, authentication data, web history, or user activity on external servers).
- Check all 3 certification boxes:
  - [x] I do not sell or transfer user data to third parties, outside of the approved use cases
  - [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
  - [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

---

## 4. Reviewer Test Instructions (Paste into "Test Instructions" / Notes for Reviewers)

```text
No login credentials or real funds are required to test Bell Wallet v4.6.0 (supports Stellar Mainnet Checking and free Stellar Protocol 30 Testnet):

1. After installing the extension, the Guided Onboarding tab (onboarding.html) opens automatically.
2. Click "Create a New Wallet" -> view the generated 12-word BIP-39 recovery phrase -> confirm the 2-word backup verification quiz -> set any 6+ character local passcode (e.g., 123456) -> click "Create Bell Wallet".
   Onboarding completes instantly (0 on-chain TXs) and encrypts the local vault.
3. Click the Bell Wallet icon in the Chrome toolbar. On Testnet, click the Testnet Faucet pill on the Checking (G...) card to fund free Testnet XLM via Friendbot, and optionally click "Activate Quantum Vault (1-TX)" to deploy a deterministic-salt Protocol 30 ML-DSA-44 smart vault (C...).
4. Inspect Home (unified USD balance across Checking + Quantum Vault), Send (XLM/USDC asset & bucket selector with 1 Smart Send button), Receive (Checking G... QR default), 1-TX Horizon DEX Swap (XLM <-> USDC), Activity (direct Horizon + Soroban events), and Settings -> Quantum Shield & Limits (per-asset caps, Cold-PQ Mode, Rotate ML-DSA-44).
5. To test the dApp provider bridge (content_scripts + approve.html): visit https://bell.astroteam.site/wallet/#download and click "Test Connect" under Browser Extension to trigger the Pre-Flight approval window.
```
