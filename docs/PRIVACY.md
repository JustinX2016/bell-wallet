# Bell Wallet v4.6.0 — Privacy Policy (Chrome Web Store)

**Last Updated:** 2026-12-28  
**Live URL:** https://bell.astroteam.site/wallet/privacy.html  
**Applies to:** Bell Wallet Browser Extension (`v4.6.0`, Manifest V3 for Chrome / Brave / Edge), Bell Legacy Heir Claim Portal (`https://bell.astroteam.site/wallet/claim.html`), and 0-Gas Passkey Bridge (`https://bell.astroteam.site/wallet/p.html`).

---

## 1. Zero Custody & Zero Private Key Collection
- **Bell Wallet is 100% self-custodial.** Your 12-word BIP-39 / SEP-0005 recovery phrase, Stellar Ed25519 Checking keys (`G…`), NIST FIPS 204 `ML-DSA-44` Quantum Vault keys (`C…`), and local passcodes are generated and stored **exclusively on your local device**.
- Local vault snapshots and unified `.bellkey.json` v3 exports are encrypted client-side using **Memory-Hard 4 MB ROMix + 600,000 PBKDF2-SHA256 iterations + AES-256-GCM**.
- **Session isolation & Cold-PQ Mode:** Plaintext mnemonics and `ML-DSA-44` private keys are never stored in `chrome.storage.session` and are wiped from memory on lock. Optional Cold-PQ Mode removes the `ML-DSA-44` secret from the browser entirely.
- **Private keys, seed phrases, and passcodes NEVER leave your device** and are never transmitted to Bell Protocol servers, analytics providers, or third parties.

## 2. Zero Trackers, Zero Remote Code & Zero External CDNs
- Bell Wallet bundles all executable code, cryptographic libraries (`@noble/post-quantum`, `@stellar/stellar-sdk`), shared Soroban/Horizon client helpers (`soroban-client.js`), UI fonts, and offline QR generators locally inside the extension package.
- Bell Wallet executes **no remotely hosted code** and uses **no advertising SDKs, behavioral analytics, telemetry trackers, or third-party cookies**.
- We do not sell, rent, or transfer user data to third parties.

## 3. Strictly Functional Network Requests
Bell Wallet queries Stellar public networks directly and contacts external endpoints **only** when required to perform an explicit wallet action initiated by the user:
1. **Stellar Mainnet Horizon & Soroban RPC (`horizon.stellar.org`, `mainnet.sorobanrpc.com`)**: Direct queries for Checking (`G…`) balances, account transaction history, live 1-TX Horizon DEX quotes (`XLM ⇄ USDC`), and broadcasting user-signed transactions.
2. **Stellar Testnet Soroban RPC & Horizon (`soroban-testnet.stellar.org`, `horizon-testnet.stellar.org`)**: Direct queries for Testnet Checking balances, Protocol 30 Quantum Vault (`C…`) contract state/events, deterministic vault discovery, DEX quotes, and broadcasting user-signed transactions.
3. **Stellar Testnet Friendbot (`friendbot.stellar.org`)**: Optional one-click Testnet XLM funding during Testnet testing.
4. **Optional Bell Relayer & Ephemeral Passkey Bridge (`bell.astroteam.site/api/*`)**: Core Checking & Vault reads and Horizon swaps operate directly without Bell servers. This endpoint is contacted only when the user explicitly opts into 0-gas Mobile Passkey signing/check-in, SEP-2 Federation lookup, or Pro Web features. Passkey Bridge sessions are RAM-only with a 3-minute TTL and require local WebCrypto Proof-of-Possession; private passkey credentials and biometrics never leave the user's device.

## 4. Browser Extension Permissions (Least Privilege)
- **`storage`**: Stores the user's locally encrypted vault metadata, selected network (Mainnet/Testnet), display language preference (EN/VI), auto-lock timeout, named address book, and the list of website origins the user explicitly approved via `window.bellWallet.requestAccess()`.
- **`alarms`**: Automatically locks the unlocked extension session and wipes in-memory state after the user-configured inactivity period (default: 15 minutes).
- **`host_permissions` (`horizon.stellar.org`, `mainnet.sorobanrpc.com`, `soroban-testnet.stellar.org`, `horizon-testnet.stellar.org`, `friendbot.stellar.org`, `bell.astroteam.site`)**: Enables direct Stellar Mainnet & Testnet RPC/Horizon queries and optional 0-gas Passkey Bridge relays.
- **`content_scripts` (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`)**: Injects the lightweight `window.bellWallet` (and non-clobbering Freighter shim) provider object so Stellar dApps can request user-approved connections and transaction signatures — matching standard Web3 wallet architecture. Internal IPC validates Chrome's trusted `sender.id` and `sender.url`; the content script does **not** read page forms, passwords, browsing history, or personal webpage content.

## 5. Mobile & Retired Web App Status
- The legacy Web PWA (`/wallet/app/`) has been retired and redirects (`301`) to https://bell.astroteam.site/wallet/.
- The native Capacitor mobile wrapper is frozen. Mobile users can pair their phone as a 0-gas FIDO2 P-256 Passkey signer via `https://bell.astroteam.site/wallet/p.html` or use the Heir Claim Portal (`https://bell.astroteam.site/wallet/claim.html`).

## 6. Open-Source Verification & Contact
- Source Code: https://github.com/JustinX2016/bell-wallet
- Security Audit: https://github.com/JustinX2016/bell-wallet/blob/main/docs/SECURITY_AUDIT.md
- Support & Privacy Inquiries: https://github.com/JustinX2016/bell-wallet/issues
