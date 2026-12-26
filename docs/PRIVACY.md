# Bell Wallet — Privacy Policy (Chrome Web Store, Google Play & App Store)

**Last Updated:** 2026-12-26  
**Live URL:** https://bell.astroteam.site/wallet/privacy.html  
**Applies to:** Bell Wallet Browser Extension (`v3.4.0`, Manifest V3 for Chrome / Brave / Edge), Bell Wallet Web App (`https://bell.astroteam.site/wallet/app/`), and Bell Wallet Mobile App (`site.astroteam.bellwallet` for Android & iOS).

---

## 1. Zero Custody & Zero Private Key Collection
- **Bell Wallet is 100% self-custodial.** Your Stellar Ed25519 keys, NIST FIPS 204 `ML-DSA-44` post-quantum keys, passcodes, Duress PINs, and GF(256) Shamir shares are generated and stored **exclusively on your local device**.
- Local vault snapshots and `.bellkey.json` exports are encrypted client-side using **Memory-Hard 4 MB ROMix + 600,000 PBKDF2-SHA256 iterations + AES-256-GCM**.
- **Private keys, seed phrases, and passcodes NEVER leave your device** and are never transmitted to Bell Protocol servers, analytics providers, or third parties.

## 2. Zero Trackers, Zero Remote Code & Zero External CDNs
- Bell Wallet bundles all executable code, cryptographic libraries (`@noble/post-quantum`, `@stellar/stellar-sdk`), UI fonts, and offline QR generators locally inside the extension package.
- Bell Wallet executes **no remotely hosted code** and uses **no advertising SDKs, behavioral analytics, telemetry trackers, or third-party cookies**.
- We do not sell, rent, or transfer user data to third parties.

## 3. Strictly Functional Network Requests
Bell Wallet contacts external endpoints **only** when required to perform an explicit wallet action initiated by the user:
1. **Stellar Soroban RPC & Horizon (`soroban-testnet.stellar.org`, `horizon-testnet.stellar.org`)**: Read public blockchain balances/contract state, fetch live Stellar DEX quotes, query public account history, and broadcast user-signed transactions.
2. **Stellar Testnet Friendbot (`friendbot.stellar.org`)**: Fund newly created Stellar Testnet accounts during onboarding.
3. **Bell Relayer, Watchdog & Ephemeral Passkey Bridge (`bell.astroteam.site/api/*`)**: Only when the user requests live XLM/USDC Oracle/DEX quotes, Horizon transaction history, SEP-2 Federation resolution, x402 API probes, Watchdog monitoring, or scans a QR code to approve a public WebAuthn Passkey challenge from their phone (ephemeral RAM-only 3-minute TTL; private keys and biometrics never leave the user's phone).

## 4. Browser Extension Permissions (Least Privilege)
- **`storage`**: Stores the user's locally encrypted vault metadata, language preference, auto-lock timeout, custom SEP-41 token list, named address book, and the list of website origins the user explicitly approved via `window.bellWallet.requestAccess()`.
- **`alarms`**: Automatically locks the unlocked extension session after the user-configured inactivity period (default: 15 minutes).
- **`content_scripts` (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`)**: Injects the lightweight `window.bellWallet` (and non-clobbering Freighter shim) provider object so Stellar dApps can request user-approved connections and transaction signatures — matching standard Web3 wallet architecture. The content script does **not** read page forms, passwords, browsing history, or personal webpage content.

## 5. Mobile Optional Permissions
- **`CAMERA` (Android / iOS, optional)**: Used exclusively on-device to scan Stellar SEP-7 QR payment URIs. No camera frames are stored or uploaded.
- **`NFC` (Android / iOS, optional)**: Used exclusively on-device to write/read offline GF(256) Shamir 2-of-3 recovery shares.

## 6. Open-Source Verification & Contact
- Source Code: https://github.com/JustinX2016/bell-wallet
- Security Audit: https://github.com/JustinX2016/bell-wallet/blob/main/docs/SECURITY_AUDIT.md
- Support & Privacy Inquiries: https://github.com/JustinX2016/bell-wallet/issues
