# Graph Report - bell-wallet  (2026-12-29)

## Corpus Check
- 8 files · ~257,598 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2959 nodes · 7945 edges · 112 communities (107 shown, 5 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 536 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- BellWallet Storage & Legacy Heirs
- Social Recovery, Passkey & Canary Plugins
- Extension Popup Core & Legacy View
- BellWallet Contract Entrypoints
- BellWallet Adversarial Test Suite
- Vault OS SDK & __check_auth Traits
- BellWallet Recovery Execution
- Agent Escrow Plugin Contract
- Bell Agent MCP SubCard Client & Tests
- Web Soroban Client & Horizon Activity
- Extension Popup UI Navigation & i18n
- E2E Tests & Store Asset Scripts
- BellSwapRouter Contract & Tests
- Vault OS Execution Pipeline (exec.rs)
- Extension Vault OS Module Client
- Vault OS SDK Codecs & Capabilities
- BellWallet Pending Queue & Vault Swap
- BellVaultOs Contract Entrypoints
- BellModuleRegistry Contract
- Vault OS Module Management (modules.rs)
- Vault OS Storage & Window State
- Vault OS Passkey Validator Tests
- Android & Extension CI Workflow
- Team Treasury & Plugin Starter ABI
- Extension Quantum Vault Upgrade Flow
- Extension PIN Vault Crypto Storage
- Web Legacy Claim Portal (claim.js)
- Extension Build & Mobile Prep
- Capacitor Mobile Dependencies
- bell-agent-mcp Package Manifest
- bell-agent-mcp CLI & HTTP Server
- Team Treasury Plugin Contract
- Time Capsule Plugin Contract
- Extension Activity Feed Helpers
- Vault OS Module Manifests & Tests
- Vault OS Core Deploy Script
- BellWallet Deploy Script
- Extension Automated Test Suite
- Web PIN Vault Crypto Storage
- Money Pipes Plugin Contract
- Velocity Guard Plugin Contract
- Extension Background & Passkey Bridge
- BellWallet v4 Deploy Script
- Adaptive Policy Plugin Contract
- Extension Manifest, Content & Inpage
- BellWallet SubCard Spending (subcard.rs)
- Gas Sponsor Plugin Contract
- Vault OS Test Token Helpers
- Web Cold Signer QR Air-Gap
- Web Plugins Directory (plugins.js)
- Vault OS Status & Read Helpers
- Extension Vault OS View Renderer
- Extension dApp Approval Pre-Flight
- Extension Onboarding Flow
- Vault OS A/B Deploy Script
- Vault OS C Deploy Script
- Vault OS Hardened Deploy Script
- Vault OS Plugins Deploy Script
- Wallet Kit Provider & Architecture
- Vault OS Phase 3 Deploy Script
- Yield Pool Deploy Script
- x402 AI Agent Demo Script
- Web Soroban SDK & Vault Discovery
- BellWallet Upgrade Controls
- BellYieldPool Mock Yield Contract
- Web AES Payload Encryption & Tests
- Web Docs Portal (docs.js)
- Mobile Passkey QR Signer Bridge
- BellWallet Recovery Proposals
- Web Security Scanner (scanner.js)
- Vault OS Upgrade Lock Controls
- Extension AES Payload Encryption
- Swap Router Seeding Script
- UI Redesign Handoff Spec
- Extension BIP-39 & PQ Key Derivation
- Root package.json Scripts
- x402 Merchant Express Middleware
- bell-vault-os-sdk Package Manifest
- bell-wallet-kit Package Manifest
- Web BIP-39 & PQ Key Derivation
- Web x402 Streamable HTTP Tester
- BellWallet WebAuthn Verification
- Vault OS Plugin Cargo Dependencies
- Project README Overview
- Chrome Web Store Listing & HTML Docs
- Homepage Landing & Popup HTML Bridge
- MCP npm Publish Workflow Steps
- Release Workflow Attestation
- Web Legacy Claim Proof Root
- BellWallet Auth Error Enum
- Root Post-Quantum Dependencies
- Vault OS Auth Error Enum
- Release Workflow Build Steps
- UI/UX Design Standards Rules
- Security Audit Report Sections
- MCP Publish Workflow Triggers
- DoraHacks Submission & Privacy Docs
- Extension Toolbar Action Config
- Extension Approval Risk Radar
- bell-agent-mcp Quickstart Docs
- Privacy Policy Sections
- Docs & Shared Bell-Vault Relayer
- UI Redesign Surface Plans
- Design Reference Notes
- Extension Shamir 2-of-3 Recovery
- Wallet Kit & Testnet Deployment Docs
- Web Shamir 2-of-3 Recovery
- Shared Extension & Web WALLET_CONFIG
- Vault OS Plugin Starter README
- BellSwapRouter Crate Manifest
- BellWallet Crate Manifest
- BellYieldPool Crate Manifest

## God Nodes (most connected - your core abstractions)
1. `BellWallet` - 81 edges
2. `require_init()` - 63 edges
3. `bump()` - 55 edges
4. `el()` - 45 edges
5. `activeNet()` - 42 edges
6. `BellVaultOs` - 41 edges
7. `require_init()` - 40 edges
8. `setup()` - 39 edges
9. `sign_pq()` - 37 edges
10. `renderVaultOsView()` - 37 edges

## Surprising Connections (you probably didn't know these)
- `0. Client Patch: Signer Hydration & Deposit Reliability` --references--> `isTrustedExtensionSender()`  [INFERRED]
  README.md → extension/background.js
- `4. Hiện trạng — các vấn đề cần xử lý` --references--> `refreshActivity()`  [INFERRED]
  docs/UI_REDESIGN_HANDOFF.md → extension/popup.js
- `8. Ràng buộc kỹ thuật bắt buộc (vi phạm = test fail hoặc lỗi bảo mật)` --references--> `renderSafeQr()`  [INFERRED]
  docs/UI_REDESIGN_HANDOFF.md → extension/popup.js
- `Interoperability` --references--> `BellWalletModule`  [INFERRED]
  docs/VAULT_OS_ARCHITECTURE.md → packages/bell-wallet-kit/index.js
- `Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs)` --shares_data_with--> `BellWallet`  [EXTRACTED]
  docs/SECURITY_AUDIT.md → contracts/bell_wallet/src/lib.rs

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Ephemeral Mobile Passkey QR Bridge (Extension <-> Relayer <-> Phone)** — extension_popup, extension_approve, docs_security_audit_relayer_bridge, web_p_html, web_passkey_bridge [EXTRACTED 1.00]
- **MV3 dApp Provider & Pre-Flight Approval Pipeline** — extension_inpage, extension_content, extension_background, extension_approve, extension_approve_html [EXTRACTED 1.00]

## Communities (112 total, 5 thin omitted)

### Community 0 - "BellWallet Storage & Legacy Heirs"
Cohesion: 0.02
Nodes (126): write_heir(), ACT_ABORT_INHERIT, ACT_ADD_ASSET, ACT_APPROVE_REC, ACT_CANCEL_PENDING, ACT_DISABLE_SHIELD, ACT_INSTANT_EXIT, ACT_PASSKEY_CHECKIN (+118 more)

### Community 1 - "Social Recovery, Passkey & Canary Plugins"
Cohesion: 0.06
Nodes (38): Canary(), CanaryConfig, CanaryGuardModule, parse_address(), base64url_32(), DEFAULT_RP_ID, is_valid_rp_id(), MAX_CDJ_LEN (+30 more)

### Community 2 - "Extension Popup Core & Legacy View"
Cohesion: 0.04
Nodes (77): statusBytesToHex(), isV45ContractStatus(), ACTIVITY_VAULT_DIR, enc, KNOWN_TOKEN_NAMES, renderLegacyView(), state, statusBytesToHex() (+69 more)

### Community 3 - "BellWallet Contract Entrypoints"
Cohesion: 0.10
Nodes (19): apply_passkey(), auth_asset_i128(), BellWallet, clear_pending_all(), do_check_in(), do_disable_shield(), do_duress_lock(), do_exit() (+11 more)

### Community 4 - "BellWallet Adversarial Test Suite"
Cohesion: 0.11
Nodes (60): guardians_payload(), subcard_payload(), adversarial_cross_wallet_and_wrong_context_replay_rejected(), adversarial_webauthn_cross_origin_and_missing_up_rejected(), auto_yield_adapter_unwinds_automatically_on_instant_exit(), auto_yield_adapter_unwinds_xlm_on_instant_exit(), bytes_to_vec(), cap46_smart_account_guards_frozen_selfcall_and_multisig() (+52 more)

### Community 5 - "Vault OS SDK & __check_auth Traits"
Cohesion: 0.06
Nodes (48): ACTION_AUTH_TRANSFER, ACTION_CALL, ACTION_TRANSFER, ActionSummary, AUDIT_AUDITED, AUDIT_COMMUNITY, AUDIT_REVOKED, AUDIT_VERIFIED (+40 more)

### Community 6 - "BellWallet Recovery Execution"
Cohesion: 0.10
Nodes (45): apply_add_asset(), apply_daily_limit(), apply_guardians(), apply_schedule(), apply_trusted_contact(), asset_index_of(), bps_of(), do_abort_inheritance() (+37 more)

### Community 7 - "Agent Escrow Plugin Contract"
Cohesion: 0.09
Nodes (30): Agent(), AgentEscrowModule, AgentPolicy, Bond(), BondSlashed, BPS_DENOM, calc_penalty(), Consensus() (+22 more)

### Community 8 - "Bell Agent MCP SubCard Client & Tests"
Cohesion: 0.07
Nodes (46): ACCOUNT_ID_RE, assertSafePublicUrl(), ASSET_PRIMARY, ASSET_XLM, assetSymbol(), BEARER_RE, budgetEpoch(), buildX402PaymentHeaders() (+38 more)

### Community 9 - "Web Soroban Client & Horizon Activity"
Cohesion: 0.04
Nodes (52): ACT_ABORT_INHERIT, ACT_ADD_ASSET, ACT_APPROVE_REC, ACT_CANCEL_PENDING, ACT_DISABLE_SHIELD, ACT_INSTANT_EXIT, ACT_PASSKEY_CHECKIN, ACT_PASSKEY_EXIT (+44 more)

### Community 10 - "Extension Popup UI Navigation & i18n"
Cohesion: 0.09
Nodes (52): 8. Ràng buộc kỹ thuật bắt buộc (vi phạm = test fail hoặc lỗi bảo mật), EXT_I18N, getExtLang(), setExtLang(), te(), applyDecoySession(), boot(), buildAgentMcpJson() (+44 more)

### Community 11 - "E2E Tests & Store Asset Scripts"
Cohesion: 0.08
Nodes (25): is_benign_console_error(), main(), wire_errors(), QuietHandler, start_web_server(), build_1280x800(), build_cws_icon(), build_promo_marquee() (+17 more)

### Community 12 - "BellSwapRouter Contract & Tests"
Cohesion: 0.10
Nodes (26): BellSwapRouter, BPS_DENOM, bump(), compute_amount_out(), Key, Admin, FeeBps, ReserveA (+18 more)

### Community 13 - "Vault OS Execution Pipeline (exec.rs)"
Cohesion: 0.15
Nodes (28): cancel_pending(), check_and_take_module_cap(), check_sep41_reserve(), eval_pre_hooks(), exec_payload(), execute(), execute_batch(), execute_pending() (+20 more)

### Community 14 - "Extension Vault OS Module Client"
Cohesion: 0.14
Nodes (44): approveSocialRecovery(), AUDIT_TIER, cancelVaultOsPending(), CAP, CAP_ALL_KNOWN, CAP_LABELS, deployPersonalVaultOs(), depositVaultOs() (+36 more)

### Community 15 - "Vault OS SDK Codecs & Capabilities"
Cohesion: 0.09
Nodes (40): `bell-vault-os-sdk`, Features, Test, ACTION_KIND, AUDIT_TIER, AUTH_TIER, CAP, CAP_ALL_KNOWN (+32 more)

### Community 16 - "BellWallet Pending Queue & Vault Swap"
Cohesion: 0.13
Nodes (30): cancel_payload(), cancel_slot(), clear_all(), enforce_pending_reservation(), execute_slot(), finalize_or_queue_send(), find_slot(), get_oldest() (+22 more)

### Community 18 - "BellModuleRegistry Contract"
Cohesion: 0.11
Nodes (17): Admin, BadAbiMod, BadCapsMod, BellModuleRegistry, bump(), Entry(), GoodMod, Index (+9 more)

### Community 19 - "Vault OS Module Management (modules.rs)"
Cohesion: 0.17
Nodes (28): cancel_module_install(), execute_module_install(), get_module(), get_module_spend_cap(), get_pending_install(), install_module(), install_payload(), list_modules() (+20 more)

### Community 20 - "Vault OS Storage & Window State"
Cohesion: 0.06
Nodes (37): ACT_CANCEL_MOD_INSTALL, ACT_CANCEL_PENDING, ACT_EXEC_PQ, ACT_INSTALL_MOD, ACT_ROTATE_OWNER, ACT_SET_MOD_CAP, ACT_SET_MOD_ENABLED, ACT_TRANSFER_PQ (+29 more)

### Community 21 - "Vault OS Passkey Validator Tests"
Cohesion: 0.06
Nodes (4): b64url_32(), bytes_to_vec(), p256_sign_low_s(), test_passkey_validator_webauthn_and_raw_in_check_auth()

### Community 22 - "Android & Extension CI Workflow"
Cohesion: 0.08
Nodes (37): if, runs-on, steps, runs-on, steps, ANDROID_KEY_ALIAS, ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASS (+29 more)

### Community 23 - "Team Treasury & Plugin Starter ABI"
Cohesion: 0.09
Nodes (18): Config(), Gen(), MAX_SIGNERS, MockVault, PropCount(), Proposal(), TreasuryExecuted, TreasuryProposed (+10 more)

### Community 24 - "Extension Quantum Vault Upgrade Flow"
Cohesion: 0.21
Nodes (36): fromHex(), hasPinVault(), shortAddr(), activateQuantumVaultFlow(), activeAccountObj(), activeNet(), authorizeTx(), depositToVaultFlow() (+28 more)

### Community 25 - "Extension PIN Vault Crypto Storage"
Cohesion: 0.12
Nodes (34): BOOK_STORAGE_KEY, chromeLocalGet(), chromeLocalSet(), dec, enc, hasChromeLocal(), hasSecondarySlot(), hydrateAddressBook() (+26 more)

### Community 26 - "Web Legacy Claim Portal (claim.js)"
Cohesion: 0.13
Nodes (34): activeEntry(), ALLOWED_RPCS, applyLanguage(), CK_I18N, currentSignerPub(), dropzone, el(), enc (+26 more)

### Community 27 - "Extension Build & Mobile Prep"
Cohesion: 0.06
Nodes (27): name, on, push, workflow_dispatch, permissions, contents, tags, Automated CI Build (+19 more)

### Community 28 - "Capacitor Mobile Dependencies"
Cohesion: 0.08
Nodes (33): dependencies, @capacitor/android@^6.2.0, @capacitor/app@^6.0.2, @capacitor/core@^6.2.0, @capacitor/haptics@^6.0.2, @capacitor/ios@^6.2.0, @capacitor/local-notifications@^6.1.2, @capacitor/preferences@^6.0.2 (+25 more)

### Community 29 - "bell-agent-mcp Package Manifest"
Cohesion: 0.06
Nodes (33): bin, bell-agent, bell-agent-mcp, bell-agent-mcp-http, dependencies, @stellar/stellar-sdk@17.5.0, description, engines (+25 more)

### Community 30 - "bell-agent-mcp CLI & HTTP Server"
Cohesion: 0.13
Nodes (25): parseArgs(), printHelp(), printJson(), runCli(), checkBearerToken(), createMcpHttpServer(), setCors(), DEFAULT_ALLOWED_HOSTS (+17 more)

### Community 31 - "Team Treasury Plugin Contract"
Cohesion: 0.20
Nodes (13): approve_binds_recipient_and_amount(), contains_addr(), decode_install_cfg(), execute_without_quorum_panics(), read_cfg(), read_gen(), read_prop_count(), signer_rotation_invalidates_stale_proposals() (+5 more)

### Community 32 - "Time Capsule Plugin Contract"
Cohesion: 0.19
Nodes (15): CapsuleClaimed, CapsulePlan, claim_before_cliff_panics(), claim_before_unlock_panics(), decode_min_inactivity(), Gen(), linear_vesting_and_heartbeat(), MinInactivity() (+7 more)

### Community 33 - "Extension Activity Feed Helpers"
Cohesion: 0.10
Nodes (30): resolveLabelForAddress(), activityIsNoise(), activityMatchesScope(), activityAmountText(), activityCleanTitle(), activityCounterpartyLabel(), activityDayKey(), activityDayLabel() (+22 more)

### Community 34 - "Vault OS Module Manifests & Tests"
Cohesion: 0.16
Nodes (6): MockExecutor, MockValidator, NoCapModule, PanicUninstallModule, ReentrantHook, ModuleManifest

### Community 35 - "Vault OS Core Deploy Script"
Cohesion: 0.13
Nodes (28): CONTEXT, encodeAdaptivePolicyConfig(), ensureFunded(), expectRevert(), fund(), i128be(), labeledTxs, loadDeployer() (+20 more)

### Community 36 - "BellWallet Deploy Script"
Cohesion: 0.14
Nodes (29): CONTEXT, ensureFunded(), expectRevert(), fund(), guardiansPayload(), i128be(), labeledTxs, loadDeployer() (+21 more)

### Community 37 - "Extension Automated Test Suite"
Cohesion: 0.08
Nodes (25): cwsZipFile, extDir, htmlTargets, jsTargets, manifest, mobWww, root, st (+17 more)

### Community 38 - "Web PIN Vault Crypto Storage"
Cohesion: 0.15
Nodes (28): BOOK_STORAGE_KEY, chromeLocalGet(), chromeLocalSet(), dec, enc, hasChromeLocal(), hydrateAddressBook(), idbGet() (+20 more)

### Community 39 - "Money Pipes Plugin Contract"
Cohesion: 0.21
Nodes (12): decode_min_interval(), Gen(), MAX_PIPES_PER_LIST, MinInterval(), MoneyPipesModule, Pipe(), PipeCount(), PipeExecuted (+4 more)

### Community 40 - "Velocity Guard Plugin Contract"
Cohesion: 0.16
Nodes (13): Config(), decode_cfg(), DEFAULT_COOLDOWN_LEDGERS, DEFAULT_MAX_TX_COUNT, DEFAULT_MAX_VOLUME, DEFAULT_WINDOW_LEDGERS, effective_state_for(), State() (+5 more)

### Community 41 - "Extension Background & Passkey Bridge"
Cohesion: 0.10
Nodes (18): getActiveNetwork(), getApprovedOrigins(), getAutoLockMinutes(), getSessionWallet(), isTrustedExtensionSender(), lastApprovalAt, NETWORK_DETAILS, pendingApprovals (+10 more)

### Community 42 - "BellWallet v4 Deploy Script"
Cohesion: 0.13
Nodes (26): CONTEXT, ensureFunded(), expectRevert(), fund(), i128be(), labeledTxs, loadDeployer(), main() (+18 more)

### Community 43 - "Adaptive Policy Plugin Contract"
Cohesion: 0.17
Nodes (11): AdaptivePolicyModule, decode_config(), DEFAULT_COOLDOWN_LEDGERS, DEFAULT_HARD_LIMIT, DEFAULT_SOFT_LIMIT, Gen(), Policy(), PolicyConfig (+3 more)

### Community 44 - "Extension Manifest, Content & Inpage"
Cohesion: 0.08
Nodes (21): author, background, service_worker, type, content_scripts, content_security_policy, extension_pages, description (+13 more)

### Community 45 - "BellWallet SubCard Spending (subcard.rs)"
Cohesion: 0.22
Nodes (19): ACT_SET_SUBCARD_LIMIT, enforce_untrusted_cap(), MAX_EXTRA_ASSETS, MAX_SUBCARD_MERCHANTS, MODE_SHIELD, push_i128(), push_u32(), strkey_bytes() (+11 more)

### Community 46 - "Gas Sponsor Plugin Contract"
Cohesion: 0.18
Nodes (8): Config(), decode_install_cfg(), GasReimbursed, GasSponsorModule, read_stats(), SponsorConfig, SponsorStats, Stats()

### Community 47 - "Vault OS Test Token Helpers"
Cohesion: 0.20
Nodes (23): encode_policy_cfg(), gen_mldsa(), mint(), set_seq(), setup_token(), sign_action(), sign_bytes(), test_adaptive_policy_allow_delay_and_stepup_pq() (+15 more)

### Community 48 - "Web Cold Signer QR Air-Gap"
Cohesion: 0.12
Nodes (20): ACTION_NAMES, applyLang(), el(), enc, I18N, NET_PASSPHRASE, P256_ORDER, parseAndValidateRequest() (+12 more)

### Community 49 - "Web Plugins Directory (plugins.js)"
Cohesion: 0.15
Nodes (23): applyLang(), CAP, CAP_META, concat(), configState, el(), encodeConfigFor(), i128be() (+15 more)

### Community 50 - "Vault OS Status & Read Helpers"
Cohesion: 0.09
Nodes (8): ACT_SET_MOD_TIMELOCK, ACT_SET_PQ, ACT_SET_REGISTRY, is_frozen(), read_u64_or(), VaultFrozen, PendingAction, VaultOsStatus

### Community 51 - "Extension Vault OS View Renderer"
Cohesion: 0.16
Nodes (23): buildVaultOsPqSig(), describeCapabilities(), encodeAdaptivePolicyConfig(), encodeAgentEscrowConfig(), encodeCanaryConfig(), encodeGasSponsorConfig(), encodeMoneyPipesConfig(), encodeSocialRecoveryConfig() (+15 more)

### Community 52 - "Extension dApp Approval Pre-Flight"
Cohesion: 0.15
Nodes (15): activeNet, b64ToBytes(), decodeInvocationNode(), describeAsset(), describeAuthEntry(), describeTx(), el(), init() (+7 more)

### Community 53 - "Extension Onboarding Flow"
Cohesion: 0.16
Nodes (19): estimatePasscodeStrength(), getAccountKey(), mergeVaultAccounts(), normalizeVaultSnapshot(), unlockPinVault(), verifyPinVaultPasscode(), buildBackupQuiz(), curLang (+11 more)

### Community 54 - "Vault OS A/B Deploy Script"
Cohesion: 0.18
Nodes (21): ensureFunded(), fund(), i128be(), labeledTxs, loadDeployer(), main(), readConfigJsObject(), root (+13 more)

### Community 55 - "Vault OS C Deploy Script"
Cohesion: 0.18
Nodes (21): ensureFunded(), fund(), labeledTxs, loadDeployer(), main(), readConfigJsObject(), root, scAddr() (+13 more)

### Community 56 - "Vault OS Hardened Deploy Script"
Cohesion: 0.16
Nodes (19): ensureFunded(), fund(), labeledTxs, loadDeployer(), main(), readConfigJsObject(), root, scAddr() (+11 more)

### Community 57 - "Vault OS Plugins Deploy Script"
Cohesion: 0.18
Nodes (21): ensureFunded(), fund(), i128be(), labeledTxs, loadDeployer(), main(), readConfigJsObject(), root (+13 more)

### Community 58 - "Wallet Kit Provider & Architecture"
Cohesion: 0.12
Nodes (12): Agent Escrow v2 & Social Recovery Flows, Architecture Overview, Bell Vault OS v1.1 - Modular Smart-Account Architecture, Build & Verify, Execution Pipeline, Interoperability, Plugin ABI (`VAULT_OS_ABI_VERSION = 1`), Security Invariants (+4 more)

### Community 59 - "Vault OS Phase 3 Deploy Script"
Cohesion: 0.19
Nodes (20): labeledTxs, loadDeployer(), main(), readConfigJsObject(), root, scAddr(), scBool(), scBytes() (+12 more)

### Community 60 - "Yield Pool Deploy Script"
Cohesion: 0.19
Nodes (17): CONTEXT, ensureFunded(), fund(), i128be(), loadDeployer(), main(), root, scAddr() (+9 more)

### Community 61 - "x402 AI Agent Demo Script"
Cohesion: 0.19
Nodes (18): CONTEXT, dep, fund(), i128be(), main(), root, scAddr(), scBool() (+10 more)

### Community 62 - "Web Soroban SDK & Vault Discovery"
Cohesion: 0.17
Nodes (19): deriveDeterministicVaultSalt(), discoverVaultsForOwner(), fromHex(), fundTestnetAccount(), getHorizonBalances(), getNet(), getVaultSwapQuote(), parseHorizonSaltTo32Bytes() (+11 more)

### Community 63 - "BellWallet Upgrade Controls"
Cohesion: 0.24
Nodes (13): ACT_CANCEL_UPGRADE, ACT_LOCK_UPGRADES, ACT_PROPOSE_UPGRADE, CONTRACT_SCHEMA_VERSION, inst_del(), require_not_frozen(), set_bool(), apply_propose_upgrade() (+5 more)

### Community 64 - "BellYieldPool Mock Yield Contract"
Cohesion: 0.22
Nodes (8): BellYieldPool, DEFAULT_APY_BPS, Key, Deposited, Recalls, PoolInfo, TTL_EXTEND_TO, TTL_THRESHOLD

### Community 65 - "Web AES Payload Encryption & Tests"
Cohesion: 0.20
Nodes (18): encryptLegacy(), aadBytes(), claimKitAadBytes(), decryptClaimKit(), decryptPayload(), decryptPqSecret(), deriveAesKeyV3(), deriveAesKeyV5() (+10 more)

### Community 66 - "Web Docs Portal (docs.js)"
Cohesion: 0.16
Nodes (17): applyFilter(), applyLanguage(), el(), hydrateConfig(), I18N, navEl, onScrollFrame(), params (+9 more)

### Community 67 - "Mobile Passkey QR Signer Bridge"
Cohesion: 0.22
Nodes (17): web/p.html (Mobile Passkey QR Signer Page), bigTo32(), derToCompactLowS(), detectDeviceLabel(), el(), extractPk65(), fromHex(), hashParams (+9 more)

### Community 68 - "BellWallet Recovery Proposals"
Cohesion: 0.17
Nodes (14): is_recovery_action(), is_timelocked_action(), write_proposal(), PendingUpgrade, read_u64(), RecoveryProposal, verify_passkey_raw(), verify_passkey_webauthn() (+6 more)

### Community 69 - "Web Security Scanner (scanner.js)"
Cohesion: 0.21
Nodes (16): addFinding(), applyLang(), clamp(), el(), gradeFor(), I18N, lang, navEl (+8 more)

### Community 70 - "Vault OS Upgrade Lock Controls"
Cohesion: 0.19
Nodes (9): ACT_CANCEL_UPGRADE, ACT_LOCK_UPGRADES, ACT_PROPOSE_UPGRADE, SCHEMA_VERSION, cancel_upgrade(), execute_upgrade(), get_pending_upgrade(), lock_upgrades_permanently() (+1 more)

### Community 71 - "Extension AES Payload Encryption"
Cohesion: 0.23
Nodes (16): aadBytes(), claimKitAadBytes(), decryptClaimKit(), decryptPayload(), decryptPqSecret(), deriveAesKeyV3(), deriveAesKeyV5(), encryptClaimKit() (+8 more)

### Community 72 - "Swap Router Seeding Script"
Cohesion: 0.28
Nodes (15): formatStroops(), getNativeBalance(), getUsdcEntry(), loadDeployer(), logQuotes(), main(), pathEntryToAsset(), root (+7 more)

### Community 73 - "UI Redesign Handoff Spec"
Cohesion: 0.13
Nodes (15): 0. Đọc kỹ trước khi làm, 10. Phát hành & triển khai, 11. Definition of Done, 12. Prompt mẫu để mở phiên mới, 1. Bước 1 — Khảo sát trang tham chiếu (bắt buộc, làm đầu tiên), 2. Bối cảnh sản phẩm (để viết copy đúng), 3. Phạm vi & bản đồ file, 4. Hiện trạng — các vấn đề cần xử lý (+7 more)

### Community 74 - "Extension BIP-39 & PQ Key Derivation"
Cohesion: 0.26
Nodes (14): crc16Xmodem(), derivePqSeedFromMnemonic(), deriveStellarRawSeed(), deriveStellarSecretFromMnemonic(), enc, encodeStellarSecretSeed(), generateMnemonic12(), hmacSha512() (+6 more)

### Community 75 - "Root package.json Scripts"
Cohesion: 0.13
Nodes (15): scripts, build:extension, demo:x402, deploy:testnet, deploy:v4, deploy:vault-os, deploy:vault-os-ab, deploy:vault-os-c (+7 more)

### Community 76 - "x402 Merchant Express Middleware"
Cohesion: 0.23
Nodes (13): ADDRESS_RE, CONTRACT_ID_RE, DEFAULT_TESTNET_RPC, extractPaidStroopsFromTx(), stroopsToDecimal(), TX_HASH_RE, createBellX402Middleware(), emit402() (+5 more)

### Community 77 - "bell-vault-os-sdk Package Manifest"
Cohesion: 0.13
Nodes (14): description, engines, node, exports, ./capabilities, ./codecs, files, license (+6 more)

### Community 78 - "bell-wallet-kit Package Manifest"
Cohesion: 0.13
Nodes (14): description, exports, files, homepage, keywords, license, main, name (+6 more)

### Community 79 - "Web BIP-39 & PQ Key Derivation"
Cohesion: 0.26
Nodes (14): crc16Xmodem(), derivePqSeedFromMnemonic(), deriveStellarRawSeed(), deriveStellarSecretFromMnemonic(), enc, encodeStellarSecretSeed(), generateMnemonic12(), hmacSha512() (+6 more)

### Community 80 - "Web x402 Streamable HTTP Tester"
Cohesion: 0.27
Nodes (13): connectWallet(), copyConfig(), el(), I18N, loadDemoInvoice(), probeUrl(), queryLiveAtpEscrow(), renderMcpConfig() (+5 more)

### Community 81 - "BellWallet WebAuthn Verification"
Cohesion: 0.24
Nodes (10): WEBAUTHN_RP_ID, base64url_32(), is_valid_rp_id(), MAX_CDJ_LEN, MAX_RP_LEN, parse_client_data_json(), skip_unknown(), str_end() (+2 more)

### Community 82 - "Vault OS Plugin Cargo Dependencies"
Cohesion: 0.14
Nodes (14): bell_mod_adaptive_policy, bell_mod_agent_escrow, bell_mod_canary_guard, bell_mod_gas_sponsor, bell_mod_money_pipes, bell_mod_passkey_validator, bell_mod_social_recovery, bell_mod_team_treasury (+6 more)

### Community 83 - "Project README Overview"
Cohesion: 0.14
Nodes (14): 1. Website Uplift: "Aurora", 2. Checking (`G…`) + Opt-In Quantum Vault (`C…`) Dual-Bucket Architecture, 3. Contract & Security Hardening (`v4.0.1`), Architecture Overview, Bell Agent Wallet Quickstart (`bell-agent-mcp@1.1.0` on npm), Bell Wallet (`v4.7.0`) - The Guarded Stellar Wallet, Layout, Phase 1-3 Security Hardening & Vault OS Expansion (2026-12-29) (+6 more)

### Community 84 - "Chrome Web Store Listing & HTML Docs"
Cohesion: 0.15
Nodes (12): 1. Store Listing Tab, 2. Graphic Assets to Upload (`store-assets/`), 3. Privacy Practices Tab (Copy-Paste Ready), 4. Reviewer Test Instructions (Paste into "Test Instructions" / Notes for Reviewers), Bell Wallet v4.6.0 - Chrome Web Store Submission Guide (Copy-Paste Ready), Data Usage Disclosures, Detailed Description (Copy-Paste into Chrome Web Store), Permission Justifications (+4 more)

### Community 85 - "Homepage Landing & Popup HTML Bridge"
Cohesion: 0.26
Nodes (11): popup.html (Extension Popup UI · 19 Views), web/index.html (Product Homepage /wallet/), applyLanguage(), currentLang, el(), hydrateTelemetry(), navEl, PREVIEWS (+3 more)

### Community 86 - "MCP npm Publish Workflow Steps"
Cohesion: 0.15
Nodes (13): run, jobs, publish, defaults, runs-on, steps, working-directory, name (+5 more)

### Community 87 - "Release Workflow Attestation"
Cohesion: 0.15
Nodes (12): runs-on, jobs, attest, name, on, push, workflow_dispatch, permissions (+4 more)

### Community 88 - "Web Legacy Claim Proof Root"
Cohesion: 0.28
Nodes (13): computeProofRoot(), base64UrlEncode(), buildCancelPendingPayload(), buildSwapPayload(), computeMerkleTree(), concatBytes(), i128be(), sha256() (+5 more)

### Community 89 - "BellWallet Auth Error Enum"
Cohesion: 0.17
Nodes (12): WalletAuthError, InvalidWebAuthn, MldsaNotEnabled, MultisigRequired, NotInitialized, PasskeyNotSet, SelfCallForbidden, StaleProposal (+4 more)

### Community 90 - "Root Post-Quantum Dependencies"
Cohesion: 0.20
Nodes (11): dependencies, @noble/post-quantum@^0.8.1, @stellar/stellar-sdk@17.5.0, @stellar/stellar-sdk, name, overrides, axios, private (+3 more)

### Community 91 - "Vault OS Auth Error Enum"
Cohesion: 0.18
Nodes (11): VaultAuthError, MldsaNotEnabled, NotInitialized, PolicyDenied, ReservedBalance, SelfCallForbidden, StepUpRequired, UnsupportedContext (+3 more)

### Community 92 - "Release Workflow Build Steps"
Cohesion: 0.20
Nodes (10): steps, name, run, uses, with, if-no-files-found, name, path (+2 more)

### Community 93 - "UI/UX Design Standards Rules"
Cohesion: 0.22
Nodes (8): I. Bo góc và hình dạng, II. Khoảng cách và khoảng trắng, III. Căn chỉnh và bố cục, IV. Phông chữ và thứ bậc thông tin, Kiểm tra bắt buộc trước khi bàn giao, Quy Chuẩn Thiết Kế Giao Diện (UI/UX), V. Màu sắc và trang trí, VI. Nhận diện sản phẩm

### Community 94 - "Security Audit Report Sections"
Cohesion: 0.22
Nodes (8): 1. Vulnerabilities Identified & Remediated, 2. Automated Verification Matrix, 3. Residual Risks & Pre-Mainnet Recommendations, A. Smart Contract Unit, Adversarial & Property Fuzz Tests (`cargo test`), B. Client-Side Cryptographic Verification (`web/crypto-ux.js`), Bell Wallet v2.0.0 - Security Audit, Adversarial Testing & Vulnerability Remediation Report, C. Live Testnet On-Chain Adversarial Proofs (`CDXMGXEIYA5BE6HV7SFZ33IYBQCXQ4WKCELCLJQW4EWWC3D4TYEJEXV7`), D. Live Relayer & Network Penetration Checks (`https://bell.astroteam.site/api/*`)

### Community 95 - "MCP Publish Workflow Triggers"
Cohesion: 0.22
Nodes (8): name, on, push, workflow_dispatch, permissions, contents, id-token, tags

### Community 96 - "DoraHacks Submission & Privacy Docs"
Cohesion: 0.25
Nodes (5): 1. Elevator Pitch (One-Liner), 2. Direct Alignment with *Stellar Hacks: Full Orbit* Challenges, 3. Live Judge Verification Links (Zero Setup Required), 4. 3-Minute Demo Video Script (For DoraHacks Submission), Bell Protocol (Bell Wallet + Bell Vault) - Stellar Hacks: Full Orbit Submission Kit

### Community 97 - "Extension Toolbar Action Config"
Cohesion: 0.25
Nodes (8): action, default_icon, default_popup, default_title, 128, 16, 32, 48

### Community 98 - "Extension Approval Risk Radar"
Cohesion: 0.32
Nodes (7): assessApprovalRisk(), getHostname(), KNOWN_DANGEROUS_OPS, SENSITIVE_OPS, SENSITIVE_SOROBAN_FNS, shortId(), VALUE_SWAP_OPS

### Community 99 - "bell-agent-mcp Quickstart Docs"
Cohesion: 0.25
Nodes (7): 1. Connect to Claude Desktop / Cursor / Antigravity, 2. MCP Tools Exposed, 3. Merchant 3-Line x402 Setup, 4. CLI & Tests, Bell Agent Wallet (`bell-agent-mcp`), Quickstart (EN), Tóm tắt nhanh (VI)

### Community 100 - "Privacy Policy Sections"
Cohesion: 0.29
Nodes (7): 1. Zero Custody & Zero Private Key Collection, 2. Zero Trackers, Zero Remote Code & Zero External CDNs, 3. Strictly Functional Network Requests, 4. Browser Extension Permissions (Least Privilege), 5. Mobile & Retired Web App Status, 6. Open-Source Verification & Contact, Bell Wallet v4.6.0 - Privacy Policy (Chrome Web Store)

### Community 101 - "Docs & Shared Bell-Vault Relayer"
Cohesion: 0.53
Nodes (6): DoraHacks Submission Kit (Bell Protocol), Privacy Policy (Extension, Web, Mobile), Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs), Security Audit Report (BW-01..BW-08), Capacitor 6 Native Mobile Wrapper (Android/iOS), Bell Wallet README (v3.0.0 Overview)

### Community 102 - "UI Redesign Surface Plans"
Cohesion: 0.33
Nodes (6): 7.1 Trang chủ `/wallet/`, 7.2 Web App `/wallet/app/`, 7.3 Extension — Popup (384×600, cố định), 7.4 Extension — Onboarding (tab toàn màn hình), 7.5 Extension — Approve, 7. Kế hoạch theo từng bề mặt

### Community 103 - "Design Reference Notes"
Cohesion: 0.40
Nodes (4): 1. Adena Wallet (`https://www.adena.app/`), 2. Totient (`https://totient-phi.vercel.app/`), 3. Bell Wallet v3.1.0 Synthesis (`Adena x Totient`), Bell Wallet — Design Reference Notes (Verified Live Inspection)

### Community 104 - "Extension Shamir 2-of-3 Recovery"
Cohesion: 0.50
Nodes (5): gfInv(), gfMul(), gfPow(), shamirCombine2of3(), shamirSplit2of3()

### Community 105 - "Wallet Kit & Testnet Deployment Docs"
Cohesion: 0.40
Nodes (4): simulateTransaction(), @bellwallet/stellar-wallets-kit, Usage, Live Testnet Reference Deployment (`v4.5.0`, 2026-12-28)

### Community 106 - "Web Shamir 2-of-3 Recovery"
Cohesion: 0.50
Nodes (5): gfInv(), gfMul(), gfPow(), shamirCombine2of3(), shamirSplit2of3()

### Community 108 - "Vault OS Plugin Starter README"
Cohesion: 0.50
Nodes (3): Bell Vault OS Plugin Starter Template, Quick start, Required ABI Checklist

## Knowledge Gaps
- **63 isolated node(s):** `bell_mod_adaptive_policy`, `bell_mod_agent_escrow`, `bell_mod_canary_guard`, `bell_mod_gas_sponsor`, `bell_mod_money_pipes` (+58 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 871 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `BellWallet` connect `BellWallet Contract Entrypoints` to `Extension Popup Core & Legacy View`, `BellWallet Recovery Execution`, `BellWallet Pending Queue & Vault Swap`, `Extension Onboarding Flow`, `BellWallet Recovery Proposals`, `Docs & Shared Bell-Vault Relayer`?**
  _High betweenness centrality (0.448) - this node is a cross-community bridge._
- **Are the 56 inferred relationships involving `require_init()` (e.g. with `.abort_inheritance()` and `.add_asset()`) actually correct?**
  _`require_init()` has 56 INFERRED edges - model-reasoned connections that need verification._
- **What connects `bell_mod_adaptive_policy`, `bell_mod_agent_escrow`, `bell_mod_canary_guard` to the rest of the system?**
  _63 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `BellWallet Storage & Legacy Heirs` be split into smaller, more focused modules?**
  _Cohesion score 0.016185337987940335 - nodes in this community are weakly interconnected._
- **Why does `Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs)` connect `Docs & Shared Bell-Vault Relayer` to `Extension Popup Core & Legacy View`, `BellWallet Contract Entrypoints`, `Extension Background & Passkey Bridge`, `Extension dApp Approval Pre-Flight`, `x402 AI Agent Demo Script`, `Mobile Passkey QR Signer Bridge`, `Homepage Landing & Popup HTML Bridge`?**
  _High betweenness centrality (0.183) - this node is a cross-community bridge._
- **Are the 50 inferred relationships involving `bump()` (e.g. with `.add_asset()` and `.approve_recovery()`) actually correct?**
  _`bump()` has 50 INFERRED edges - model-reasoned connections that need verification._
- **Should `Social Recovery, Passkey & Canary Plugins` be split into smaller, more focused modules?**
  _Cohesion score 0.0568986568986569 - nodes in this community are weakly interconnected._