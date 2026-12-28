# Bell Wallet v2.0.0 — Security Audit, Adversarial Testing & Vulnerability Remediation Report

> **Historical Archive Notice (2026-12-28):** This report covers the **`v2.0.0`** baseline (10/10 Rust tests, PBKDF2 200k). Current release **`v4.6.0`** uses KDF v3 (4 MB ROMix + 600k PBKDF2-SHA256), Testnet Quantum Vault `CBNOZRBHA7FGQ65NXHD3LZ533AKF362KU5FFERJKDFZGIP7DCB7VDJW2`, and an updated Extension MV3 surface (`/wallet/app/` retired). An independent external audit covering `v4.6+` contracts (`bell_wallet`, `bell_swap_router`, `bell_yield_pool`), Extension IPC, and VPS relayer is required before Protocol 30 Mainnet launch.

**Audit Date**: 2026-12-25  
**Scope**:
1. Soroban Protocol 30 Smart Contract (`contracts/bell_wallet/src/lib.rs`, `45,995 B`, 51 functions)
2. VPS Gasless Fee-Sponsor Relayer & 24/7 Watchdog (`services/relayer/server.mjs`)
3. Consumer PWA & Offline Crypto UX (`web/wallet.js`, `web/crypto-ux.js`, `web/index.html`)

---

## 1. Vulnerabilities Identified & Remediated

| ID | Severity | Layer | Finding | Remediation Applied & Verified |
| --- | --- | --- | --- | --- |
| **BW-01** | **CRITICAL** | Smart Contract | **Frozen / Duress Bypass on `instant_exit_all`**: In `v1.0.0`, `instant_exit_all` checked `only_owner_window` but not `require_not_frozen`. Under physical coercion (`duress_lock`), an attacker forcing a signature could attempt instant exit without explicit unfreeze. | Added `require_not_frozen(&env)` to `instant_exit_all` & `instant_exit_all_webauthn` (plus `send_pq`, `subcard_pay`, `yield_deposit`, `disable_pq_shield`, and CAP-46 `__check_auth`). Verified by Rust test `duress_lock_blocks_all_spending_and_instant_exit_until_pq_unfreeze` AND live Testnet revert proof. |
| **BW-02** | **CRITICAL** | Smart Contract | **Single-Guardian Multisig Bypass**: When upgraded to `2-of-3` Social Recovery (`threshold >= 2`), solo `ML-DSA-44` paths (`instant_exit_all`, `send_pq`, `unfreeze_pq`, `disable_pq_shield`, `set_guardians`, etc.) could let 1 compromised guardian bypass the 2-of-3 quorum. | Enforced `require_solo(&env)` on all 1-sig PQ actions + CAP-46 solo `Mldsa` auth. Once `threshold >= 2`, all sensitive actions MUST flow through `propose_recovery -> approve_recovery -> execute_recovery`. Also added duplicate-guardian rejection (`dup_guardian`) and bound `approve_recovery` to `proposal_id \|\| action \|\| sha256(payload)`. Verified by `two_of_three_social_recovery_blocks_solo_bypass_and_rotates_owner_with_timelock`. |
| **BW-03** | **HIGH** | VPS Relayer | **SSRF Redirect Bypass on Watchdog Webhooks**: `isSafeWebhookUrl` blocked private IPs/localhost on the initial URL, but Node's `fetch()` followed HTTP `302` redirects by default, allowing an attacker to redirect `https://attacker.tld/hook` to `http://127.0.0.1:8788` or cloud metadata. | Set `redirect: "error"` on Watchdog webhook `fetch()`. Verified in `services/relayer/server.mjs`. |
| **BW-04** | **HIGH** | Smart Contract | **WebAuthn Cross-Origin Phishing & Framing**: Previous `clientDataJSON` verification checked `"type"` and `"challenge"` substrings without rejecting `"crossOrigin":true` or malformed non-JSON payloads. | Hardened `verify_webauthn_challenge` to verify `{...}` JSON framing, strictly reject `"crossOrigin":true`, enforce User Present (`UP`) flag bit 0, and bind base64url(SHA-256(v2_message)). Verified by `adversarial_webauthn_cross_origin_and_missing_up_rejected`. |
| **BW-05** | **MEDIUM** | VPS Relayer | **Cross-Origin Gas Sponsorship Abuse (CSRF)**: Unchecked `Origin` header allowed arbitrary third-party websites to invoke `/api/sponsor/*` and `/api/wallet/*` from visitors' browsers. | Enforced strict `isAllowedOrigin(req)` check on all `POST` endpoints: allows only `https://bell.astroteam.site` (and localhost dev), returning `HTTP 403 Forbidden` to unauthorized web origins (live tested!). |
| **BW-06** | **MEDIUM** | Web PWA | **DOM XSS via `.innerHTML`**: Interpolating dynamic address values or Watchdog labels/messages into `.innerHTML` risked stored/DOM XSS if a malicious Watchdog label was registered. | Eliminated untrusted `.innerHTML` across both `bell-wallet/web/wallet.js` and `bell-vault/web/app.js`, switching to pure `document.createElement` + `.textContent` / `.value`. |
| **BW-07** | **MEDIUM** | Smart Contract | **Clipboard-Hijack / Phishing Drain to Unknown Addresses**: Even inside a daily budget, a compromised clipboard could redirect the entire daily limit to a stranger's address. | Added on-chain `set_trusted_contact` (`DataKey::Trusted`) and `set_untrusted_limit` (`untrusted_cap <= daily_limit`), capping unknown-recipient transfers while allowing trusted contacts up to the full daily limit. Verified in Rust & live Testnet. |
| **BW-08** | **LOW** | Smart Contract | **Cross-Product Signature Replay (`Bell Vault` vs `Bell Wallet`)**: If a user reused an `ML-DSA-44` key across Bell Vault and Bell Wallet, shared context strings could risk signature confusion. | Separated FIPS 204 context strictly to `"bell-wallet-v2"` (vs `"bell-vault-v2"`) AND bound `network_id(32) \|\| wallet_strkey \|\| action_u32 \|\| nonce_u64 \|\| payload`. Verified by `adversarial_cross_wallet_and_wrong_context_replay_rejected`. |

---

## 2. Automated Verification Matrix

### A. Smart Contract Unit, Adversarial & Property Fuzz Tests (`cargo test`)
- **10 / 10 Rust tests PASS (`0.20s`)**:
  1. `standard_mode_is_unrestricted_then_upgrades_to_pq_shield`
  2. `trusted_contacts_and_untrusted_phishing_cap_enforced`
  3. `duress_lock_blocks_all_spending_and_instant_exit_until_pq_unfreeze`
  4. `two_of_three_social_recovery_blocks_solo_bypass_and_rotates_owner_with_timelock`
  5. `family_and_ai_agent_subcard_enforces_whitelist_budget_and_killswitch`
  6. `auto_yield_adapter_unwinds_automatically_on_instant_exit`
  7. `adversarial_webauthn_cross_origin_and_missing_up_rejected`
  8. `adversarial_cross_wallet_and_wrong_context_replay_rejected`
  9. `cap46_smart_account_guards_frozen_selfcall_and_multisig`
  10. `passkey_inheritance_and_10000_case_property_fuzzing` (**5,000** drip conservation checks + **5,000** budget epoch boundary checks = **10,000 randomized fuzz assertions**)

### B. Client-Side Cryptographic Verification (`web/crypto-ux.js`)
- **GF(256) Shamir 2-of-3 Secret Sharing**: Verified exact 32-byte reconstruction across all 3 pairs (`1+2`, `2+3`, `1+3`) and rejection of duplicate shares (`1+1`).
- **PBKDF2-SHA256 (200,000 iterations) + AES-256-GCM**: Verified encrypt/decrypt round-trip and GCM authentication failure on wrong PIN.
- **Offline ISO/IEC 18004 QR Generator**: Verified valid SVG rendering for `web+stellar:pay?destination=...` URIs with zero external network fetches.

### C. Live Testnet On-Chain Adversarial Proofs (`CDXMGXEIYA5BE6HV7SFZ33IYBQCXQ4WKCELCLJQW4EWWC3D4TYEJEXV7`)
- Verified **20 / 20 live Protocol 30 Testnet transactions PASS** (`upload_wallet_v2_wasm` → `execute_recovery_2of3_owner_rotated`).
- Verified **3 / 3 live adversarial exploit transactions REVERTED** on-chain by Soroban Protocol 30:
  1. `untrusted_send_above_cap` (phishing transfer above `untrusted_limit` to unknown recipient) → **REVERTED**.
  2. `subcard_unapproved_merchant` (AI Agent Sub-Card attempting payment to non-whitelisted address) → **REVERTED**.
  3. `instant_exit_blocked_under_duress` (`BW-01` check: `instant_exit_all` attempted while wallet is under `duress_lock`) → **REVERTED**.

### D. Live Relayer & Network Penetration Checks (`https://bell.astroteam.site/api/*`)
- `GET /api/health` → `HTTP 200` (`version: "2.0.0"`, live sponsor balance verified).
- `POST /api/wallet/check-in-passkey` with spoofed `Origin: https://evil.example` → **`HTTP 403 Forbidden`** (`"Forbidden cross-origin request"`, verifies `BW-05`).
- `POST /api/watchdog/register` with `webhookUrl: "http://127.0.0.1:8788/api/health"` → **`HTTP 400 Bad Request`** (`"Webhook must be a public HTTPS URL"`, verifies `BW-03`).
- `POST /api/watchdog/register` with `webhookUrl: "https://169.254.169.254/latest/meta-data"` → **`HTTP 400 Bad Request`** (blocks cloud metadata SSRF, verifies `BW-03`).
- `POST /api/wallet/check-in-passkey` with malformed contract ID (`INVALID_CONTRACT`) → **`HTTP 400 Bad Request`** (`"Invalid Bell Wallet contract ID"`, zero sponsor gas spent).
- `POST /api/sponsor/extend` from legitimate `Origin: https://bell.astroteam.site` on `v2.0.0` wallet `CDXMGXEIYA5BE6HV7SFZ33IYBQCXQ4WKCELCLJQW4EWWC3D4TYEJEXV7` → **`HTTP 200 OK`** (live gasless TX [`2a8c4fc887cb…5e9da36736`](https://stellar.expert/explorer/testnet/tx/2a8c4fc887cbf2e3a83468b0fde1543b395237ef3973ae185853a55e9da36736), ledger `6433141`).

---

## 3. Residual Risks & Pre-Mainnet Recommendations

1. **Independent Third-Party Audit**: While automated adversarial and 10,000-case property fuzz tests pass, an external security firm audit is required prior to deploying with mainnet value when Stellar Protocol 30 activates on Mainnet.
2. **Protocol 30 Mainnet Readiness**: `ml_dsa_44_verify` (`CAP-87`) currently runs on Stellar Protocol 30 Testnet; production mainnet release awaits Stellar validator Mainnet upgrade to Protocol 30.
3. **Browser Runtime Threat Model**: IndexedDB PIN storage protects keys at rest with PBKDF2-SHA256 (200k) + AES-256-GCM, but users holding large institutional balances should pair `2-of-3` Guardians with an offline NFC Cold Card / external signer so a compromised browser cannot assemble quorum alone.
4. **Sponsor Relayer Operations**: Production mainnet gas sponsorship should run behind an HSM / KMS signer with per-wallet daily gas quotas and funding alerts.
