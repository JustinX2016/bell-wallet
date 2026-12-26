# Bell Wallet v3.4.0 — Chrome Web Store Submission Guide (Copy-Paste Ready)

> Upload package: **`dist/bell-wallet-extension-v3.4.0-cws.zip`** (also mirrored at `https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v3.4.0-cws.zip`).
> Graphic assets folder: **`store-assets/`** (all 24-bit RGB PNG, zero alpha on screenshots & promo tiles).

---

## 1. Store Listing Tab

- **Extension Name (auto-read from `manifest.json`, 41/45 chars):**
  `Bell Wallet — Post-Quantum Stellar Wallet`
- **Summary (auto-read from `manifest.json`, 121/132 chars):**
  `Non-custodial Stellar smart wallet with Passkey spending, post-quantum ML-DSA-44 vault protection, daily caps & DEX swap.`
- **Category:** `Productivity` (or `Tools` / `Workflow & Planning`; Google recommends Productivity / Tools for Web3 wallets)
- **Language:** `English`
- **Official Website URL:** `https://bell.astroteam.site/wallet/`
- **Support URL:** `https://github.com/JustinX2016/bell-wallet/issues`
- **Privacy Policy URL:** `https://bell.astroteam.site/wallet/privacy.html`

### Detailed Description (Copy-Paste into Chrome Web Store)

```text
Bell Wallet is an open-source, 100% self-custodial smart wallet for the Stellar network (Soroban Protocol 30).

Start effortlessly in Standard Mode like any everyday Stellar wallet, or activate Post-Quantum Shield (NIST FIPS 204 ML-DSA-44) in one tap without changing your contract address.

KEY FEATURES
• Guided 4-Step Onboarding & 12-Word BIP-39 Seed Phrase: Generates a genuine SEP-0005 (m/44'/148'/0') 12-word Recovery Phrase (deriving both Stellar Owner & ML-DSA-44 keys) alongside encrypted .bellkey.json backup and restore.
• Policy-Aware Transaction Auth Gate: Every transfer, DEX swap, security change, and secret-key reveal displays a clear review sheet and enforces the account's active security stack (Passcode, Mobile Passkey biometrics, and ML-DSA-44).
• Post-Quantum Vault Protection: Native Protocol 30 CAP-87 ML-DSA-44 signature verification paired with daily spending limits and unknown-address anti-phishing caps.
• Fast 100% Full-Exit: Withdraw 100% of assets in ~5 seconds using independent 2FA (Owner + ML-DSA-44), automatically unwinding deployed yield first.
• Duress Decoy PIN: Optional secondary PIN reveals a believable low-balance decoy wallet while silently locking the real vault on-chain.
• Mobile Phone & CTAP2 Hybrid Passkey Auth: Scan a QR code with iPhone Face ID or Android Fingerprint (or Chrome Bluetooth Hybrid QR) to link a hardware secp256r1 Passkey, perform 0-gas Check-In, and approve 0-gas daily transfers directly from your phone.
• Built-in Live Stellar Horizon DEX Swap: Bidirectional XLM ⇄ USDC swap via live Horizon strict-send path payments with configurable 0.5%/1%/2% slippage, Oracle Peg Guard, and automatic Smart Wallet settlement.
• Named Address Book & SEP-2 Federation: Save trusted contacts by name and resolve user*domain.com Stellar addresses.
• Hardened Local Encryption: Keys never leave your browser — protected locally with Memory-Hard 4 MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM, plus offline Shamir 2-of-3 cold backup shares.
• dApp Connectivity: Injects window.bellWallet (and a non-clobbering Freighter shim) with an explicit Pre-Flight review popup for every connection and signature request.

100% OPEN SOURCE & PRIVACY-FIRST
Zero telemetry, zero external CDNs, zero remote code, and full EN/VI language support.
Source code: https://github.com/JustinX2016/bell-wallet
```

---

## 2. Graphic Assets to Upload (`store-assets/`)

| Chrome Web Store Slot | Exact File | Dimensions & Format |
|---|---|---|
| **Store Icon** | `store-assets/cws-icon-128x128.png` | `128×128` PNG (96×96 icon centered with 16px safe padding) |
| **Screenshot 1 (Hero / Popup Home)** | `store-assets/cws-1-popup-home-1280x800.png` | `1280×800` 24-bit RGB PNG (no alpha) |
| **Screenshot 2 (Settings & Security)** | `store-assets/cws-2-settings-security-1280x800.png` | `1280×800` 24-bit RGB PNG (no alpha) |
| **Screenshot 3 (Guided Onboarding)** | `store-assets/cws-3-onboarding-1280x800.png` | `1280×800` 24-bit RGB PNG (no alpha) |
| **Screenshot 4 (Pre-Flight dApp Review)** | `store-assets/cws-4-dapp-preflight-1280x800.png` | `1280×800` 24-bit RGB PNG (no alpha) |
| **Small Promo Tile** | `store-assets/cws-promo-small-440x280.png` | `440×280` 24-bit RGB PNG (no alpha) |
| **Marquee Promo Tile** | `store-assets/cws-promo-marquee-1400x560.png` | `1400×560` 24-bit RGB PNG (no alpha) |

---

## 3. Privacy Practices Tab (Copy-Paste Ready)

### Single Purpose Description
```text
Bell Wallet is a self-custodial cryptocurrency wallet extension for managing Stellar (Soroban Protocol 30) smart accounts, signing transactions locally, swapping Stellar assets, and connecting to Stellar web applications.
```

### Permission Justifications

- **`storage`:**
  ```text
  Stores the user's locally encrypted wallet vault metadata, display language preference (EN/VI), auto-lock duration, custom SEP-41 token list, named address book, and the list of website origins the user explicitly approved to connect via window.bellWallet.
  ```
- **`alarms`:**
  ```text
  Schedules an inactivity timer (default 15 minutes, user-configurable) that automatically clears the unlocked wallet session from memory and locks the extension.
  ```
- **Host Permissions (`soroban-testnet.stellar.org`, `horizon-testnet.stellar.org`, `friendbot.stellar.org`, `bell.astroteam.site`):**
  ```text
  Required strictly for core wallet operations: querying public Stellar Testnet balances and Soroban contract state, submitting locally signed transactions to Stellar RPC/Horizon, funding newly created Testnet wallets via Friendbot, and reading public Oracle/DEX quotes, Horizon transaction history, or SEP-2 Federation records from bell.astroteam.site/api.
  ```
- **Content Scripts (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`):**
  ```text
  Standard Web3 wallet provider injection (identical to MetaMask and Freighter). Injects a minimal window.bellWallet provider bridge into web pages so any Stellar dApp (including developer localhost apps) can request user-approved wallet access and transaction signatures. Every request opens an explicit Bell Wallet review window; the content script never inspects, scrapes, or transmits webpage content, forms, or browsing history.
  ```
- **Are you using remote code?** → Select **`No, I am not using remote code`**.
  ```text
  All JavaScript modules, cryptographic libraries (@noble/post-quantum, @stellar/stellar-sdk), UI fonts, and offline QR encoders are bundled directly inside the submitted ZIP package under a strict script-src 'self' Content Security Policy.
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
No login credentials or real funds are required to test Bell Wallet (runs on Stellar Protocol 30 Testnet):

1. After installing the extension, the 4-step Guided Setup tab (onboarding.html) opens automatically.
2. Click "Create a New Wallet" -> keep "Quantum Shield" selected -> click "Continue".
3. Enter any 6+ character passcode (e.g., 123456) and confirm -> click "Create Bell Wallet".
   The extension automatically funds a free Testnet account via Stellar Friendbot, deploys a Protocol 30 smart wallet contract, deposits 30 Testnet XLM, activates ML-DSA-44 protection, and encrypts the local vault.
4. Click the Bell Wallet icon in the Chrome toolbar to inspect the Home balance (30.00 XLM), Send, Receive QR, Swap, Activity, and Settings views.
5. To test the dApp provider bridge (content_scripts + approve.html): visit https://bell.astroteam.site/wallet/#download and click "Test Connect" under Browser Extension to trigger the Pre-Flight approval window.
```
