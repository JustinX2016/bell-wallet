# Bell Wallet (`v1.0.0`)

**Consumer Post-Quantum Smart Wallet on Stellar Protocol 30 — parallel sibling product to [Bell Vault](https://bell.astroteam.site).**

- **Live Web / PWA App**: https://bell.astroteam.site/wallet/
- **Shared Gasless Relayer & Watchdog**: https://bell.astroteam.site/api/health

## Key Features

1. **Dual-Mode Architecture (`MODE_STANDARD` ↔ `MODE_SHIELD`)**:
   - Start immediately as a **Standard Stellar Smart Wallet** (unrestricted sends, optional gasless Passkey, zero cold-key friction).
   - Upgrade anytime in 1 TX (`enable_pq_shield`) into **Post-Quantum Shield** (`CAP-87` `ML-DSA-44`, fixed-window daily spending limit `budget_epoch`, Panic Freeze, and Passkey Dead-Man's-Switch Inheritance).
2. **Everyday Spending with Passive Passkey Check-In (`0 XLM` gas)**:
   - `send_passkey_webauthn` / `send_passkey_raw` let users pay inside their daily limit via FaceID / TouchID / Windows Hello at **0 XLM user gas** while automatically refreshing the inheritance clock (`LastCheckin`) — without ever resetting daily spent allowance.
3. **Dual-Path Fast Full-Exit (`Withdraw 100% Fast & Safely`)**:
   - **Path A — Instant 2FA Exit (~5s, 0 wait)**: `instant_exit_all` (`Owner + ML-DSA-44`) or `instant_exit_all_webauthn` (`WebAuthn FaceID + ML-DSA-44`, 0 XLM via Relayer) sweeps **100% of all wallet assets** in 1 Stellar ledger.
   - **Path B — Cooldown Exit (No Cold Key Required)**: `request_fast_exit` starts a configurable cooldown and emits `ExitRequested` for 24/7 Watchdog red alert; real owner completes `execute_fast_exit` after cooldown, or cancels/freezes instantly (`cancel_fast_exit` / `panic_freeze`) if a phone was stolen.
4. **Private Passkey Inheritance (Weeks / Months)**:
   - Select 2 weeks / 1 month / 3 months / 6 months / 1 year check-in schedule, hide heirs behind a 32-byte SHA-256 Merkle root, export `.claimkit.json`, stream all tokens linearly, and keep emergency `abort_inheritance` (`ML-DSA-44`).
5. **CAP-46 Smart Account (`__check_auth`)**:
   - Authorizes external Stellar dApps via `ML-DSA-44` or `Passkey`, automatically locked if `frozen` or in `Veto`.

## Run & Test

```bash
cargo test --workspace
npm install
npm run deploy:testnet
```
