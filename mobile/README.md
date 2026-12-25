# Bell Wallet Mobile App (Android `.apk` & iOS `.ipa`)

Native mobile wrapper for **Bell Wallet `v2.1.0`** built with **Capacitor 6**, sharing 100% of the audited offline Post-Quantum `ML-DSA-44` (`@noble/post-quantum`) and Stellar Protocol 30 (`@stellar/stellar-sdk`) client engine with zero external CDNs.

## Native Capabilities (`web/app/native-bridge.js`)
- **Camera QR Scanner**: Instant SEP-7 `web+stellar:pay?destination=...` QR scan (`BarcodeDetector` / Native Camera).
- **Biometrics & Secure PIN**: Passkey WebAuthn / FaceID / Fingerprint + PBKDF2 (200k) + AES-256-GCM IndexedDB Vault + Duress PIN silent Decoy.
- **Cold Card NFC**: GF(256) Shamir 2-of-3 Cold Card backup via Web NFC (Android) and CoreNFC bridge (iOS).
- **Haptic Feedback & Offline Shell**: Tactile confirmation on QR scan & critical security actions, zero external script fetches.
- **Hardened Relayer Link**: Talks over HTTPS to `https://bell.astroteam.site/api/*` (strict Origin allowlist for `https://localhost` & `capacitor://localhost`).

## Build Android APK Locally

```bash
# 1. Sync web app into mobile/www
node scripts/sync-mobile.mjs

# 2. Install Capacitor deps & generate Android Gradle project
cd mobile
npm install
npx cap add android
python ../scripts/prepare-android-native.py
npx cap sync android

# 3. Compile Debug APK (requires JDK 17 + Android SDK)
cd android
./gradlew assembleDebug
# Output: mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

## Build iOS App (macOS + Xcode 15+)

```bash
node scripts/sync-mobile.mjs
cd mobile
npm install
npx cap add ios
npx cap sync ios
npx cap open ios
```

## Automated CI Build
Every tagged release (`v*`) automatically builds both **`bell-wallet-extension-v<ver>.zip`** and **`bell-wallet-v<ver>-android-debug.apk`** via [`.github/workflows/build-apps.yml`](../.github/workflows/build-apps.yml) and attaches them to the GitHub Release.
