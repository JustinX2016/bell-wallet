# Bell Wallet — Privacy Policy (Chrome Web Store, Google Play & App Store)

**Last Updated**: 2026-12-25  
**Applies to**: Bell Wallet Web App (`bell.astroteam.site/wallet/`), Bell Wallet Browser Extension (Chrome / Brave / Edge Manifest V3), and Bell Wallet Mobile App (`site.astroteam.bellwallet` for Android & iOS).

## 1. Zero Custody & Zero Private Key Collection
- **Bell Wallet is 100% self-custodial.** Your Ed25519 keys, NIST FIPS 204 `ML-DSA-44` post-quantum keys, 6-digit PINs, Duress PINs, and GF(256) Shamir shares are generated and stored **exclusively on your local device** (encrypted via `PBKDF2-SHA256` 200,000 iterations + `AES-256-GCM` in browser IndexedDB or OS secure storage).
- **Private keys and PINs NEVER leave your device** and are never transmitted to Bell Protocol servers, third-party analytics, or any CDN.

## 2. Zero External Trackers & Zero Third-Party CDNs
- Bell Wallet bundles all scripts, cryptographic libraries (`@noble/post-quantum`, `@stellar/stellar-sdk`), and offline ISO/IEC 18004 QR encoders locally.
- We do **not** use Google Analytics, Meta Pixel, advertising SDKs, fingerprinting, or third-party tracking cookies.

## 3. Network Communications (Strictly Functional)
Bell Wallet only contacts the following endpoints when you perform an explicit wallet action:
1. **Stellar Soroban RPC & Horizon (`soroban-testnet.stellar.org`, `horizon-testnet.stellar.org`, `horizon.stellar.org`)**: To read public blockchain balances/contract state, fetch DEX swap quotes, and submit your signed transactions.
2. **Bell Gasless Relayer & 24/7 Watchdog (`bell.astroteam.site/api/*`)**: Only when you choose to use 0-gas Passkey transactions, TTL extension, Oracle/DEX quotes, x402 AI Agent payments, or explicitly register a public Contract ID (`C…`) with Watchdog alerts. Watchdog stores only your public Contract ID, optional user label, and optional HTTPS alert webhook.

## 4. Browser Extension & Mobile Permissions Explained
- **`storage` (Extension)**: Stores your local encrypted PIN vault and list of websites you explicitly connected via `window.bellWallet.requestAccess()`.
- **`alarms` (Extension)**: Auto-locks your unlocked wallet session after 15 minutes of inactivity.
- **`CAMERA` (Mobile, optional)**: Used exclusively on-device to scan Stellar SEP-7 QR codes (`web+stellar:pay?destination=...`). No images or video are saved or uploaded.
- **`NFC` (Mobile, optional)**: Used exclusively on-device to write/read GF(256) Shamir 2-of-3 Cold Card shares.
- **`NOTIFICATIONS` (Mobile/Extension, optional)**: Delivers local security alerts when Watchdog detects Veto phase, Fast Full-Exit cooldown, or Duress lock.

## 5. Contact & Open-Source Verification
Bell Wallet is open-source and verifiable via GitHub SEP-55 build provenance:  
- Source Code: https://github.com/JustinX2016/bell-wallet  
- Security Audit: https://github.com/JustinX2016/bell-wallet/blob/main/docs/SECURITY_AUDIT.md
