# Graph Report - bell-wallet  (2026-12-26)

## Corpus Check
- 64 files · ~95,766 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: .webmanifest 2, (none) 1)

## Summary
- 963 nodes · 2353 edges · 45 communities (42 shown, 3 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 27 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Root Scripts & Deploy Pipeline
- BellWallet Constants & Events
- BIP-39 Seed & Extension Onboarding
- Web Studio Wallet Monolith & PWA
- Soroban Adversarial Test Suite
- BellWallet Storage DataKey Schema
- Capacitor Mobile Dependencies
- Extension Popup Core & Soroban TX
- Android & Extension CI Workflow
- Store Assets & Native Prep Scripts
- CAP-46 Auth, Limits & Inheritance
- Web Crypto-UX Vault Storage
- Extension Crypto-UX KDF & Shamir
- Extension Parity & Crypto Tests
- BellWallet Contract Core Entrypoints
- Extension Popup Views & i18n
- Spend Caps, Sub-Cards & Exit Flows
- PQ Shield & Guardian Authorization
- SEP-55 Provenance Release Workflow
- dApp Pre-Flight Approval & Passkey
- x402 AI Agent Demo Script
- Product Homepage & Attack Lab
- BellYieldPool Mock Yield Contract
- Extension Address Book & IDB Sync
- Mobile Passkey QR Signer Bridge
- WebAuthn & Recovery Payload Builders
- Extension Manifest MV3 Config
- Web Wallet Crypto & Byte Packing
- Docs & Shared Bell-Vault Relayer
- Extension Build & Packaging Script
- MV3 Background Service Worker
- 2-of-3 Recovery Proposal Execution
- Mobile Sync Packaging Script
- WalletAuthError CAP-46 Errors
- Capacitor Native Bridge Adapter
- Extension Toolbar Action Config
- CI Workflow Triggers & Permissions
- Web KDF V3 Unlock Pipeline
- Extension Multi-Account Vault Sync
- Extension Manifest Icon Assets
- Chrome Web Store & HTML Entrypoints
- Extension Service Worker Manifest
- BellWallet Crate Manifest
- BellYieldPool Crate Manifest

## God Nodes (most connected - your core abstractions)
1. `BellWallet` - 59 edges
2. `require_init()` - 51 edges
3. `DataKey` - 50 edges
4. `bump()` - 41 edges
5. `authorize_guardian()` - 27 edges
6. `main()` - 24 edges
7. `read_owner()` - 23 edges
8. `el()` - 23 edges
9. `require_shield()` - 21 edges
10. `require_solo()` - 21 edges

## Surprising Connections (you probably didn't know these)
- `walletMsg()` --semantically_similar_to--> `walletMsg()`  [INFERRED] [semantically similar]
  extension/popup.js → web/wallet.js
- `Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs)` --shares_data_with--> `BellWallet`  [EXTRACTED]
  docs/SECURITY_AUDIT.md → contracts/bell_wallet/src/lib.rs
- `Security Audit Report (BW-01..BW-08)` --references--> `BellWallet`  [EXTRACTED]
  docs/SECURITY_AUDIT.md → contracts/bell_wallet/src/lib.rs
- `Bell Wallet README (v3.0.0 Overview)` --references--> `BellWallet`  [EXTRACTED]
  README.md → contracts/bell_wallet/src/lib.rs
- `Bell Wallet README (v3.0.0 Overview)` --references--> `BellYieldPool`  [EXTRACTED]
  README.md → contracts/bell_yield_pool/src/lib.rs

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **MV3 dApp Provider & Pre-Flight Approval Pipeline** — extension_inpage, extension_content, extension_background, extension_approve, extension_approve_html [EXTRACTED 1.00]
- **Ephemeral Mobile Passkey QR Bridge (Extension <-> Relayer <-> Phone)** — extension_popup, extension_approve, docs_security_audit_relayer_bridge, web_p_html, web_passkey_bridge [EXTRACTED 1.00]
- **Diverged Multi-Surface Client Monoliths (Extension vs Web Studio vs Mobile)** — extension_popup, extension_onboarding, web_wallet, scripts_build_extension, scripts_sync_mobile [INFERRED 0.95]

## Communities (45 total, 3 thin omitted)

### Community 0 - "Root Scripts & Deploy Pipeline"
Cohesion: 0.05
Nodes (65): dependencies, @noble/post-quantum@^0.8.1, @stellar/stellar-sdk@17.5.0, name, private, scripts, build:extension, demo:x402 (+57 more)

### Community 1 - "BellWallet Constants & Events"
Cohesion: 0.03
Nodes (55): ACT_ABORT_INHERIT, ACT_ADD_ASSET, ACT_APPROVE_REC, ACT_DISABLE_SHIELD, ACT_INSTANT_EXIT, ACT_PASSKEY_CHECKIN, ACT_PASSKEY_EXIT, ACT_PASSKEY_SEND (+47 more)

### Community 2 - "BIP-39 Seed & Extension Onboarding"
Cohesion: 0.07
Nodes (44): crc16Xmodem(), derivePqSeedFromMnemonic(), deriveStellarRawSeed(), deriveStellarSecretFromMnemonic(), enc, encodeStellarSecretSeed(), generateMnemonic12(), hmacSha512() (+36 more)

### Community 3 - "Web Studio Wallet Monolith & PWA"
Cohesion: 0.08
Nodes (44): SHELL_ASSETS, isNfcSupported(), nfcReadText(), nfcWriteText(), addHeirRow(), applyUxMode(), btnScanQr, buildSnapshot() (+36 more)

### Community 4 - "Soroban Adversarial Test Suite"
Cohesion: 0.12
Nodes (20): adversarial_cross_wallet_and_wrong_context_replay_rejected(), adversarial_webauthn_cross_origin_and_missing_up_rejected(), auto_yield_adapter_unwinds_automatically_on_instant_exit(), bytes_to_vec(), cap46_smart_account_guards_frozen_selfcall_and_multisig(), duress_lock_blocks_all_spending_and_instant_exit_until_pq_unfreeze(), enable_shield(), family_and_ai_agent_subcard_enforces_whitelist_budget_and_killswitch() (+12 more)

### Community 5 - "BellWallet Storage DataKey Schema"
Cohesion: 0.05
Nodes (40): DataKey, BudgetLedgers, BudgetStart, ClaimedBps, ClaimGen, DailyLimit, DripLedgers, Duress (+32 more)

### Community 6 - "Capacitor Mobile Dependencies"
Cohesion: 0.08
Nodes (33): dependencies, @capacitor/android@^6.2.0, @capacitor/app@^6.0.2, @capacitor/core@^6.2.0, @capacitor/haptics@^6.0.2, @capacitor/ios@^6.2.0, @capacitor/local-notifications@^6.1.2, @capacitor/preferences@^6.0.2 (+25 more)

### Community 7 - "Extension Popup Core & Soroban TX"
Cohesion: 0.12
Nodes (29): concatBytes(), CONTEXT_BYTES, enc, formatActivityLabel(), guard(), i128be(), linkMobilePasskeyFlow(), makeSplitAmount() (+21 more)

### Community 8 - "Android & Extension CI Workflow"
Cohesion: 0.09
Nodes (32): runs-on, steps, runs-on, steps, ANDROID_KEY_ALIAS, ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASS, GH_TOKEN (+24 more)

### Community 9 - "Store Assets & Native Prep Scripts"
Cohesion: 0.12
Nodes (19): build_1280x800(), build_cws_icon(), build_promo_marquee(), build_promo_small(), draw_brand_header(), load_font(), main(), make_backdrop() (+11 more)

### Community 10 - "CAP-46 Auth, Limits & Inheritance"
Cohesion: 0.17
Nodes (23): allowance_spent(), apply_daily_limit(), apply_trusted_contact(), asset_id(), budget_epoch(), current_phase(), Heir, HeirExtra (+15 more)

### Community 11 - "Web Crypto-UX Vault Storage"
Cohesion: 0.15
Nodes (29): BOOK_STORAGE_KEY, chromeLocalGet(), chromeLocalSet(), dec, enc, hasChromeLocal(), hydrateAddressBook(), idbGet() (+21 more)

### Community 12 - "Extension Crypto-UX KDF & Shamir"
Cohesion: 0.12
Nodes (28): BOOK_STORAGE_KEY, dec, decryptPayload(), deriveAesKeyV3(), enc, encryptPayload(), estimatePasscodeStrength(), fromHex() (+20 more)

### Community 13 - "Extension Parity & Crypto Tests"
Cohesion: 0.09
Nodes (24): cwsZipFile, encryptLegacy(), extDir, htmlTargets, jsTargets, manifest, mobWww, root (+16 more)

### Community 14 - "BellWallet Contract Core Entrypoints"
Cohesion: 0.22
Nodes (6): BellWallet, bump(), do_check_in(), read_owner(), require_init(), SubCard

### Community 15 - "Extension Popup Views & i18n"
Cohesion: 0.18
Nodes (24): EXT_I18N, getExtLang(), setExtLang(), te(), applyAccount(), boot(), el(), hideRecoverySecrets() (+16 more)

### Community 16 - "Spend Caps, Sub-Cards & Exit Flows"
Cohesion: 0.19
Nodes (17): apply_add_asset(), Trusted, enforce_untrusted_cap(), ExitExecuted, ExitRequested, only_active(), passive_checkin(), PendingExit (+9 more)

### Community 17 - "PQ Shield & Guardian Authorization"
Cohesion: 0.27
Nodes (9): apply_guardians(), apply_passkey(), authorize_guardian(), guardians_payload(), only_owner_window(), read_guardians_opt(), require_shield(), require_solo() (+1 more)

### Community 18 - "SEP-55 Provenance Release Workflow"
Cohesion: 0.09
Nodes (22): runs-on, steps, jobs, attest, name, on, push, workflow_dispatch (+14 more)

### Community 19 - "dApp Pre-Flight Approval & Passkey"
Cohesion: 0.16
Nodes (15): CONTEXT, el(), init(), params, renderSafeQr(), sha256Hex(), verifyMobilePasskeyForDapp(), hasPinVault() (+7 more)

### Community 20 - "x402 AI Agent Demo Script"
Cohesion: 0.19
Nodes (18): CONTEXT, dep, fund(), i128be(), main(), root, scAddr(), scBool() (+10 more)

### Community 21 - "Product Homepage & Attack Lab"
Cohesion: 0.22
Nodes (16): WALLET_CONFIG, renderQrSvg(), applyLanguage(), CHECK_META, CODE_SNIPPETS, el(), hydrateTelemetry(), navEl (+8 more)

### Community 22 - "BellYieldPool Mock Yield Contract"
Cohesion: 0.16
Nodes (7): BellYieldPool, DEFAULT_APY_BPS, Key, Recalls, PoolInfo, TTL_EXTEND_TO, TTL_THRESHOLD

### Community 23 - "Extension Address Book & IDB Sync"
Cohesion: 0.28
Nodes (16): chromeLocalGet(), chromeLocalSet(), hasChromeLocal(), hydrateAddressBook(), idbGet(), idbPut(), listVaultBackups(), loadAddressBook() (+8 more)

### Community 24 - "Mobile Passkey QR Signer Bridge"
Cohesion: 0.26
Nodes (15): web/p.html (Mobile Passkey QR Signer Page), bigTo32(), derToCompactLowS(), detectDeviceLabel(), el(), extractPk65(), fromHex(), init() (+7 more)

### Community 25 - "WebAuthn & Recovery Payload Builders"
Cohesion: 0.21
Nodes (12): is_recovery_action(), is_timelocked_action(), read_u64(), strkey_bytes(), subcard_payload(), verify_passkey_raw(), verify_passkey_webauthn(), wallet_message() (+4 more)

### Community 26 - "Extension Manifest MV3 Config"
Cohesion: 0.14
Nodes (13): author, content_scripts, content_security_policy, extension_pages, description, homepage_url, host_permissions, manifest_version (+5 more)

### Community 27 - "Web Wallet Crypto & Byte Packing"
Cohesion: 0.20
Nodes (14): bigTo32(), concatBytes(), derToCompactLowS(), guardiansPayload(), i128be(), normalizeLowS(), sendPayload(), sha256() (+6 more)

### Community 28 - "Docs & Shared Bell-Vault Relayer"
Cohesion: 0.21
Nodes (10): DoraHacks Submission Kit (Bell Protocol), Privacy Policy (Extension, Web, Mobile), Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs), Security Audit Report (BW-01..BW-08), UI Redesign Handoff Spec, popup.html (Extension Popup UI · 13+ Views), Bell Wallet README (v3.0.0 Overview), APP_I18N (+2 more)

### Community 29 - "Extension Build & Packaging Script"
Cohesion: 0.15
Nodes (11): distCwsZip, distDir, distZip, dlDir, extDir, fontsSrc, manifest, root (+3 more)

### Community 30 - "MV3 Background Service Worker"
Cohesion: 0.21
Nodes (7): getApprovedOrigins(), getAutoLockMinutes(), NETWORK_INFO, pendingApprovals, resetAutoLock(), revokeApprovedOrigin(), setApprovedOrigin()

### Community 31 - "2-of-3 Recovery Proposal Execution"
Cohesion: 0.25
Nodes (8): Proposal, do_disable_shield(), do_unfreeze(), parse_address(), parse_guardians_payload(), parse_send_payload(), RecoveryProposal, write_proposal()

### Community 32 - "Mobile Sync Packaging Script"
Cohesion: 0.18
Nodes (7): appDir, fontsSrc, html, manifest, root, webDir, wwwDir

### Community 33 - "WalletAuthError CAP-46 Errors"
Cohesion: 0.20
Nodes (10): WalletAuthError, InvalidWebAuthn, MldsaNotEnabled, MultisigRequired, NotInitialized, PasskeyNotSet, SelfCallForbidden, UnsupportedContext (+2 more)

### Community 34 - "Capacitor Native Bridge Adapter"
Cohesion: 0.25
Nodes (3): Capacitor 6 Native Mobile Wrapper (Android/iOS), parseStellarQr(), scanStellarQr()

### Community 35 - "Extension Toolbar Action Config"
Cohesion: 0.25
Nodes (8): action, default_icon, default_popup, default_title, 128, 16, 32, 48

### Community 36 - "CI Workflow Triggers & Permissions"
Cohesion: 0.25
Nodes (7): name, on, push, workflow_dispatch, permissions, contents, tags

### Community 37 - "Web KDF V3 Unlock Pipeline"
Cohesion: 0.36
Nodes (8): decryptPayload(), deriveAesKeyV3(), fromHex(), memoryHardMix(), sha256(), unlockPinVault(), verifyPinVaultPasscode(), applySnapshot()

### Community 38 - "Extension Multi-Account Vault Sync"
Cohesion: 0.38
Nodes (7): mergeVaultAccounts(), normalizeVaultSnapshot(), sanitizeAccount(), activeAccountObj(), openModal(), persistActiveVault(), syncBackgroundSession()

### Community 40 - "Extension Manifest Icon Assets"
Cohesion: 0.40
Nodes (5): icons, 128, 16, 32, 48

### Community 41 - "Chrome Web Store & HTML Entrypoints"
Cohesion: 0.50
Nodes (4): Chrome Web Store Listing (v3.4.0), approve.html (dApp Pre-Flight Review), onboarding.html (4-Step Guided Setup), web/privacy.html (Hosted Privacy Policy Page)

### Community 42 - "Extension Service Worker Manifest"
Cohesion: 0.67
Nodes (3): background, service_worker, type

## Knowledge Gaps
- **55 isolated node(s):** `bell_wallet`, `Owner`, `Mode`, `Frozen`, `Duress` (+50 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 332 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `BellWallet` connect `BellWallet Contract Core Entrypoints` to `BellWallet Constants & Events`, `BIP-39 Seed & Extension Onboarding`, `Web Studio Wallet Monolith & PWA`, `Extension Popup Core & Soroban TX`, `CAP-46 Auth, Limits & Inheritance`, `Spend Caps, Sub-Cards & Exit Flows`, `PQ Shield & Guardian Authorization`, `WebAuthn & Recovery Payload Builders`, `Docs & Shared Bell-Vault Relayer`, `2-of-3 Recovery Proposal Execution`?**
  _High betweenness centrality (0.386) - this node is a cross-community bridge._
- **What connects `bell_wallet`, `Owner`, `Mode` to the rest of the system?**
  _55 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Root Scripts & Deploy Pipeline` be split into smaller, more focused modules?**
  _Cohesion score 0.05093167701863354 - nodes in this community are weakly interconnected._
- **Why does `Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs)` connect `Docs & Shared Bell-Vault Relayer` to `Web Studio Wallet Monolith & PWA`, `Extension Popup Core & Soroban TX`, `BellWallet Contract Core Entrypoints`, `dApp Pre-Flight Approval & Passkey`, `x402 AI Agent Demo Script`, `Product Homepage & Attack Lab`, `Mobile Passkey QR Signer Bridge`, `MV3 Background Service Worker`, `Capacitor Native Bridge Adapter`?**
  _High betweenness centrality (0.150) - this node is a cross-community bridge._
- **Should `BellWallet Constants & Events` be split into smaller, more focused modules?**
  _Cohesion score 0.033315705975674244 - nodes in this community are weakly interconnected._
- **Why does `DataKey` connect `BellWallet Storage DataKey Schema` to `BellWallet Constants & Events`, `CAP-46 Auth, Limits & Inheritance`, `Spend Caps, Sub-Cards & Exit Flows`, `WebAuthn & Recovery Payload Builders`, `2-of-3 Recovery Proposal Execution`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **Should `BIP-39 Seed & Extension Onboarding` be split into smaller, more focused modules?**
  _Cohesion score 0.06894049346879536 - nodes in this community are weakly interconnected._