# Graph Report - bell-wallet  (2026-12-28)

## Corpus Check
- 133 files · ~239,779 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 31 file(s) not represented in the graph (top: .woff2 28, (none) 1, .srt 1)

## Summary
- 2693 nodes · 7349 edges · 86 communities (82 shown, 4 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 524 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c2ee4264`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Root Scripts & Deploy Pipeline
- bell_mod_agent_escrow/src/lib.rs
- onboarding.js
- web/crypto-ux.js
- Soroban Adversarial Test Suite
- soroban-subcard.mjs
- Capacitor Mobile Dependencies
- popup.js
- Android & Extension CI Workflow
- Store Assets & Native Prep Scripts
- bell_wallet/src/lib.rs
- test-extension.mjs
- extension/crypto-ux.js
- web/soroban-client.js
- Env
- el
- pending.rs
- .propose_recovery
- SEP-55 Provenance Release Workflow
- approve.js
- x402 AI Agent Demo Script
- Product Homepage & Attack Lab
- BellYieldPool Mock Yield Contract
- bell_wallet/src/storage.rs
- Mobile Passkey QR Signer Bridge
- activeNet
- Extension Manifest MV3 Config
- bell_vault_os/src/storage.rs
- Docs & Shared Bell-Vault Relayer
- Extension Build & Packaging Script
- background.js
- bell_mod_social_recovery/src/lib.rs
- bell_mod_money_pipes/src/lib.rs
- bell_mod_velocity_guard/src/lib.rs
- bell_vault_sdk/src/lib.rs
- Extension Toolbar Action Config
- claim.js
- exec.rs
- BellVaultOs
- deploy-v4.mjs
- vault-os-sdk.test.mjs
- bell_vault_os/src/test.rs
- bell-agent-mcp/package.json
- BellWallet Crate Manifest
- BellYieldPool Crate Manifest
- bell_module_registry/src/lib.rs
- deploy-yield-pool.mjs
- vault-os.js
- cli.mjs
- modules.rs
- ModuleManifest
- resolveSdk
- computeMerkleTree
- deploy-vault-os.mjs
- Quickstart (EN)
- strkey_bytes
- subcard.rs
- bell_swap_router
- plugins.js
- cold-signer.js
- deploy-vault-os-ab.mjs
- deploy-vault-os-c.mjs
- deploy-vault-os-hardened.mjs
- deploy-vault-os-plugins.mjs
- BellWalletModule
- bump
- bell_wallet/src/upgrade.rs
- docs.js
- toHex
- scanner.js
- seed-swap-router.mjs
- scripts
- bell-vault-os-sdk/package.json
- bell-wallet-kit/package.json
- web/bip39-stellar.js
- webauthn.rs
- savePinVault
- x402.js
- WalletAuthError
- createBellAgentClient
- VaultAuthError
- bell_vault_sdk
- package.json
- risk-radar.js
- PolicyVerdict
- @bellwallet/stellar-wallets-kit

## God Nodes (most connected - your core abstractions)
1. `BellWallet` - 81 edges
2. `require_init()` - 63 edges
3. `bump()` - 55 edges
4. `BellVaultOs` - 41 edges
5. `require_init()` - 40 edges
6. `setup()` - 39 edges
7. `el()` - 39 edges
8. `sign_pq()` - 37 edges
9. `renderVaultOsView()` - 37 edges
10. `getNet()` - 36 edges

## Surprising Connections (you probably didn't know these)
- `Interoperability` --references--> `BellWalletModule`  [INFERRED]
  docs/VAULT_OS_ARCHITECTURE.md → packages/bell-wallet-kit/index.js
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
- **Ephemeral Mobile Passkey QR Bridge (Extension <-> Relayer <-> Phone)** — extension_popup, extension_approve, docs_security_audit_relayer_bridge, web_p_html, web_passkey_bridge [EXTRACTED 1.00]
- **MV3 dApp Provider & Pre-Flight Approval Pipeline** — extension_inpage, extension_content, extension_background, extension_approve, extension_approve_html [EXTRACTED 1.00]

## Communities (86 total, 4 thin omitted)

### Community 0 - "Root Scripts & Deploy Pipeline"
Cohesion: 0.14
Nodes (29): CONTEXT, ensureFunded(), expectRevert(), fund(), guardiansPayload(), i128be(), labeledTxs, loadDeployer() (+21 more)

### Community 1 - "bell_mod_agent_escrow/src/lib.rs"
Cohesion: 0.06
Nodes (38): Agent(), AgentEscrowModule, AgentPolicy, Bond(), BondSlashed, BPS_DENOM, calc_penalty(), Consensus() (+30 more)

### Community 2 - "onboarding.js"
Cohesion: 0.12
Nodes (27): crc16Xmodem(), derivePqSeedFromMnemonic(), deriveStellarRawSeed(), deriveStellarSecretFromMnemonic(), enc, encodeStellarSecretSeed(), generateMnemonic12(), hmacSha512() (+19 more)

### Community 3 - "web/crypto-ux.js"
Cohesion: 0.11
Nodes (26): BOOK_STORAGE_KEY, dec, enc, fromHex(), gfInv(), gfMul(), gfPow(), isNfcSupported() (+18 more)

### Community 4 - "Soroban Adversarial Test Suite"
Cohesion: 0.11
Nodes (60): guardians_payload(), subcard_payload(), adversarial_cross_wallet_and_wrong_context_replay_rejected(), adversarial_webauthn_cross_origin_and_missing_up_rejected(), auto_yield_adapter_unwinds_automatically_on_instant_exit(), auto_yield_adapter_unwinds_xlm_on_instant_exit(), bytes_to_vec(), cap46_smart_account_guards_frozen_selfcall_and_multisig() (+52 more)

### Community 5 - "soroban-subcard.mjs"
Cohesion: 0.07
Nodes (45): ACCOUNT_ID_RE, ADDRESS_RE, assertSafePublicUrl(), ASSET_PRIMARY, ASSET_XLM, assetSymbol(), BEARER_RE, budgetEpoch() (+37 more)

### Community 6 - "Capacitor Mobile Dependencies"
Cohesion: 0.08
Nodes (33): dependencies, @capacitor/android@^6.2.0, @capacitor/app@^6.0.2, @capacitor/core@^6.2.0, @capacitor/haptics@^6.0.2, @capacitor/ios@^6.2.0, @capacitor/local-notifications@^6.1.2, @capacitor/preferences@^6.0.2 (+25 more)

### Community 7 - "popup.js"
Cohesion: 0.03
Nodes (97): resolveLabelForAddress(), activityIsNoise(), activityMatchesScope(), isV45ContractStatus(), ACTIVITY_VAULT_DIR, activityAmountText(), activityCounterpartyLabel(), activityDayKey() (+89 more)

### Community 8 - "Android & Extension CI Workflow"
Cohesion: 0.08
Nodes (37): if, runs-on, steps, runs-on, steps, ANDROID_KEY_ALIAS, ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASS (+29 more)

### Community 9 - "Store Assets & Native Prep Scripts"
Cohesion: 0.08
Nodes (25): is_benign_console_error(), main(), wire_errors(), QuietHandler, start_web_server(), build_1280x800(), build_cws_icon(), build_promo_marquee() (+17 more)

### Community 10 - "bell_wallet/src/lib.rs"
Cohesion: 0.10
Nodes (45): apply_add_asset(), apply_daily_limit(), apply_guardians(), apply_schedule(), apply_trusted_contact(), asset_index_of(), bps_of(), do_abort_inheritance() (+37 more)

### Community 11 - "test-extension.mjs"
Cohesion: 0.09
Nodes (22): cwsZipFile, extDir, htmlTargets, jsTargets, manifest, mobWww, root, st (+14 more)

### Community 12 - "extension/crypto-ux.js"
Cohesion: 0.07
Nodes (65): aadBytes(), BOOK_STORAGE_KEY, chromeLocalGet(), chromeLocalSet(), claimKitAadBytes(), dec, decryptClaimKit(), decryptPayload() (+57 more)

### Community 13 - "web/soroban-client.js"
Cohesion: 0.04
Nodes (48): ACT_ABORT_INHERIT, ACT_ADD_ASSET, ACT_APPROVE_REC, ACT_CANCEL_PENDING, ACT_DISABLE_SHIELD, ACT_INSTANT_EXIT, ACT_PASSKEY_CHECKIN, ACT_PASSKEY_EXIT (+40 more)

### Community 14 - "Env"
Cohesion: 0.10
Nodes (19): apply_passkey(), auth_asset_i128(), BellWallet, clear_pending_all(), do_check_in(), do_disable_shield(), do_duress_lock(), do_exit() (+11 more)

### Community 15 - "el"
Cohesion: 0.13
Nodes (37): EXT_I18N, getExtLang(), setExtLang(), te(), applyDecoySession(), boot(), buildAgentMcpJson(), clearEphemeralAgentSecret() (+29 more)

### Community 16 - "pending.rs"
Cohesion: 0.13
Nodes (30): cancel_payload(), cancel_slot(), clear_all(), enforce_pending_reservation(), execute_slot(), finalize_or_queue_send(), find_slot(), get_oldest() (+22 more)

### Community 17 - ".propose_recovery"
Cohesion: 0.17
Nodes (14): is_recovery_action(), is_timelocked_action(), write_proposal(), PendingUpgrade, read_u64(), RecoveryProposal, verify_passkey_raw(), verify_passkey_webauthn() (+6 more)

### Community 18 - "SEP-55 Provenance Release Workflow"
Cohesion: 0.09
Nodes (22): runs-on, steps, jobs, attest, name, on, push, workflow_dispatch (+14 more)

### Community 19 - "approve.js"
Cohesion: 0.15
Nodes (15): activeNet, b64ToBytes(), decodeInvocationNode(), describeAsset(), describeAuthEntry(), describeTx(), el(), init() (+7 more)

### Community 20 - "x402 AI Agent Demo Script"
Cohesion: 0.19
Nodes (18): CONTEXT, dep, fund(), i128be(), main(), root, scAddr(), scBool() (+10 more)

### Community 21 - "Product Homepage & Attack Lab"
Cohesion: 0.23
Nodes (11): WALLET_CONFIG, WALLET_CONFIG, applyLanguage(), currentLang, el(), hydrateTelemetry(), navEl, PREVIEWS (+3 more)

### Community 22 - "BellYieldPool Mock Yield Contract"
Cohesion: 0.07
Nodes (32): BellSwapRouter, BPS_DENOM, bump(), compute_amount_out(), Key, Admin, FeeBps, ReserveA (+24 more)

### Community 23 - "bell_wallet/src/storage.rs"
Cohesion: 0.02
Nodes (126): write_heir(), ACT_ABORT_INHERIT, ACT_ADD_ASSET, ACT_APPROVE_REC, ACT_CANCEL_PENDING, ACT_DISABLE_SHIELD, ACT_INSTANT_EXIT, ACT_PASSKEY_CHECKIN (+118 more)

### Community 24 - "Mobile Passkey QR Signer Bridge"
Cohesion: 0.22
Nodes (17): web/p.html (Mobile Passkey QR Signer Page), bigTo32(), derToCompactLowS(), detectDeviceLabel(), el(), extractPk65(), fromHex(), hashParams (+9 more)

### Community 25 - "activeNet"
Cohesion: 0.24
Nodes (34): fromHex(), hasPinVault(), shortAddr(), activateQuantumVaultFlow(), activeAccountObj(), activeNet(), authorizeTx(), depositToVaultFlow() (+26 more)

### Community 26 - "Extension Manifest MV3 Config"
Cohesion: 0.08
Nodes (21): author, background, service_worker, type, content_scripts, content_security_policy, extension_pages, description (+13 more)

### Community 27 - "bell_vault_os/src/storage.rs"
Cohesion: 0.05
Nodes (50): cancel_pending(), ACT_CANCEL_MOD_INSTALL, ACT_CANCEL_PENDING, ACT_INSTALL_MOD, ACT_ROTATE_OWNER, ACT_SET_MOD_CAP, ACT_SET_MOD_ENABLED, ACT_SET_MOD_TIMELOCK (+42 more)

### Community 28 - "Docs & Shared Bell-Vault Relayer"
Cohesion: 0.22
Nodes (12): Chrome Web Store Listing (v3.4.0), DoraHacks Submission Kit (Bell Protocol), Privacy Policy (Extension, Web, Mobile), Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs), Security Audit Report (BW-01..BW-08), UI Redesign Handoff Spec, approve.html (dApp Pre-Flight Review), onboarding.html (4-Step Guided Setup) (+4 more)

### Community 29 - "Extension Build & Packaging Script"
Cohesion: 0.10
Nodes (18): name, on, push, workflow_dispatch, permissions, contents, tags, distCwsZip (+10 more)

### Community 30 - "background.js"
Cohesion: 0.10
Nodes (17): getActiveNetwork(), getApprovedOrigins(), getAutoLockMinutes(), getSessionWallet(), lastApprovalAt, NETWORK_DETAILS, pendingApprovals, pollPasskeyBridgeOnce() (+9 more)

### Community 31 - "bell_mod_social_recovery/src/lib.rs"
Cohesion: 0.09
Nodes (23): Canary(), CanaryConfig, CanaryGuardModule, parse_address(), Config(), contains_addr(), decode_install_cfg(), Gen() (+15 more)

### Community 32 - "bell_mod_money_pipes/src/lib.rs"
Cohesion: 0.09
Nodes (26): decode_min_interval(), Gen(), MAX_PIPES_PER_LIST, MinInterval(), MoneyPipesModule, Pipe(), PipeCount(), PipeExecuted (+18 more)

### Community 33 - "bell_mod_velocity_guard/src/lib.rs"
Cohesion: 0.08
Nodes (24): AdaptivePolicyModule, decode_config(), DEFAULT_COOLDOWN_LEDGERS, DEFAULT_HARD_LIMIT, DEFAULT_SOFT_LIMIT, Gen(), Policy(), PolicyConfig (+16 more)

### Community 34 - "bell_vault_sdk/src/lib.rs"
Cohesion: 0.06
Nodes (48): ACTION_AUTH_TRANSFER, ACTION_CALL, ACTION_TRANSFER, ActionSummary, AUDIT_AUDITED, AUDIT_COMMUNITY, AUDIT_REVOKED, AUDIT_VERIFIED (+40 more)

### Community 35 - "Extension Toolbar Action Config"
Cohesion: 0.25
Nodes (8): action, default_icon, default_popup, default_title, 128, 16, 32, 48

### Community 36 - "claim.js"
Cohesion: 0.13
Nodes (34): activeEntry(), ALLOWED_RPCS, applyLanguage(), CK_I18N, currentSignerPub(), dropzone, el(), enc (+26 more)

### Community 37 - "exec.rs"
Cohesion: 0.12
Nodes (28): check_and_take_module_cap(), check_sep41_reserve(), eval_pre_hooks(), exec_payload(), execute(), execute_batch(), execute_pending(), is_sep41_mutating_fn() (+20 more)

### Community 39 - "deploy-v4.mjs"
Cohesion: 0.13
Nodes (26): CONTEXT, ensureFunded(), expectRevert(), fund(), i128be(), labeledTxs, loadDeployer(), main() (+18 more)

### Community 40 - "vault-os-sdk.test.mjs"
Cohesion: 0.09
Nodes (36): `bell-vault-os-sdk`, Features, Test, ACTION_KIND, AUDIT_TIER, AUTH_TIER, CAP, CAP_ALL_KNOWN (+28 more)

### Community 41 - "bell_vault_os/src/test.rs"
Cohesion: 0.05
Nodes (4): b64url_32(), bytes_to_vec(), p256_sign_low_s(), test_passkey_validator_webauthn_and_raw_in_check_auth()

### Community 42 - "bell-agent-mcp/package.json"
Cohesion: 0.06
Nodes (31): bin, bell-agent, bell-agent-mcp, bell-agent-mcp-http, dependencies, @stellar/stellar-sdk@17.5.0, description, engines (+23 more)

### Community 45 - "bell_module_registry/src/lib.rs"
Cohesion: 0.12
Nodes (17): Admin, BadAbiMod, BadCapsMod, BellModuleRegistry, bump(), Entry(), GoodMod, Index (+9 more)

### Community 46 - "deploy-yield-pool.mjs"
Cohesion: 0.12
Nodes (22): Capacitor 6 Native Mobile Wrapper (Android/iOS), CONTEXT, ensureFunded(), fund(), i128be(), loadDeployer(), main(), root (+14 more)

### Community 47 - "vault-os.js"
Cohesion: 0.09
Nodes (67): approveSocialRecovery(), AUDIT_TIER, buildVaultOsPqSig(), cancelVaultOsPending(), CAP, CAP_ALL_KNOWN, CAP_LABELS, deployPersonalVaultOs() (+59 more)

### Community 48 - "cli.mjs"
Cohesion: 0.12
Nodes (27): parseArgs(), printHelp(), printJson(), runCli(), checkBearerToken(), createMcpHttpServer(), setCors(), DEFAULT_ALLOWED_HOSTS (+19 more)

### Community 49 - "modules.rs"
Cohesion: 0.21
Nodes (22): cancel_module_install(), execute_module_install(), get_module(), get_module_spend_cap(), get_pending_install(), install_module(), install_payload(), list_modules() (+14 more)

### Community 50 - "ModuleManifest"
Cohesion: 0.15
Nodes (6): MockExecutor, MockValidator, NoCapModule, PanicUninstallModule, ReentrantHook, ModuleManifest

### Community 51 - "resolveSdk"
Cohesion: 0.17
Nodes (19): deriveDeterministicVaultSalt(), discoverVaultsForOwner(), fromHex(), fundTestnetAccount(), getHorizonBalances(), getNet(), getVaultSwapQuote(), parseHorizonSaltTo32Bytes() (+11 more)

### Community 52 - "computeMerkleTree"
Cohesion: 0.32
Nodes (12): computeProofRoot(), base64UrlEncode(), buildCancelPendingPayload(), buildSwapPayload(), computeMerkleTree(), concatBytes(), i128be(), sha256() (+4 more)

### Community 53 - "deploy-vault-os.mjs"
Cohesion: 0.13
Nodes (28): CONTEXT, encodeAdaptivePolicyConfig(), ensureFunded(), expectRevert(), fund(), i128be(), labeledTxs, loadDeployer() (+20 more)

### Community 54 - "Quickstart (EN)"
Cohesion: 0.25
Nodes (7): 1. Connect to Claude Desktop / Cursor / Antigravity, 2. MCP Tools Exposed, 3. Merchant 3-Line x402 Setup, 4. CLI & Tests, Bell Agent Wallet (`bell-agent-mcp`), Quickstart (EN), Tóm tắt nhanh (VI)

### Community 55 - "strkey_bytes"
Cohesion: 0.21
Nodes (24): strkey_bytes(), encode_policy_cfg(), gen_mldsa(), mint(), set_seq(), setup_token(), sign_action(), sign_bytes() (+16 more)

### Community 56 - "subcard.rs"
Cohesion: 0.22
Nodes (19): ACT_SET_SUBCARD_LIMIT, enforce_untrusted_cap(), MAX_EXTRA_ASSETS, MAX_SUBCARD_MERCHANTS, MODE_SHIELD, push_i128(), push_u32(), strkey_bytes() (+11 more)

### Community 58 - "plugins.js"
Cohesion: 0.15
Nodes (23): applyLang(), CAP, CAP_META, concat(), configState, el(), encodeConfigFor(), i128be() (+15 more)

### Community 59 - "cold-signer.js"
Cohesion: 0.13
Nodes (18): ACTION_NAMES, applyLang(), el(), enc, I18N, NET_PASSPHRASE, P256_ORDER, parseAndValidateRequest() (+10 more)

### Community 60 - "deploy-vault-os-ab.mjs"
Cohesion: 0.18
Nodes (21): ensureFunded(), fund(), i128be(), labeledTxs, loadDeployer(), main(), readConfigJsObject(), root (+13 more)

### Community 61 - "deploy-vault-os-c.mjs"
Cohesion: 0.18
Nodes (21): ensureFunded(), fund(), labeledTxs, loadDeployer(), main(), readConfigJsObject(), root, scAddr() (+13 more)

### Community 62 - "deploy-vault-os-hardened.mjs"
Cohesion: 0.16
Nodes (19): ensureFunded(), fund(), labeledTxs, loadDeployer(), main(), readConfigJsObject(), root, scAddr() (+11 more)

### Community 63 - "deploy-vault-os-plugins.mjs"
Cohesion: 0.18
Nodes (21): ensureFunded(), fund(), i128be(), labeledTxs, loadDeployer(), main(), readConfigJsObject(), root (+13 more)

### Community 64 - "BellWalletModule"
Cohesion: 0.14
Nodes (10): Architecture Overview, Bell Vault OS v1.0 — Modular Smart-Account Architecture, Build & Verify, Interoperability, Plugin ABI (`VAULT_OS_ABI_VERSION = 1`), Security Invariants, Workspace Crates & Verified WASM Sizes, BELL_WALLET_ID (+2 more)

### Community 65 - "bump"
Cohesion: 0.20
Nodes (11): ACT_CANCEL_UPGRADE, ACT_LOCK_UPGRADES, ACT_PROPOSE_UPGRADE, bump(), SCHEMA_VERSION, cancel_upgrade(), execute_upgrade(), get_pending_upgrade() (+3 more)

### Community 66 - "bell_wallet/src/upgrade.rs"
Cohesion: 0.24
Nodes (13): ACT_CANCEL_UPGRADE, ACT_LOCK_UPGRADES, ACT_PROPOSE_UPGRADE, CONTRACT_SCHEMA_VERSION, inst_del(), require_not_frozen(), set_bool(), apply_propose_upgrade() (+5 more)

### Community 67 - "docs.js"
Cohesion: 0.16
Nodes (17): applyFilter(), applyLanguage(), el(), hydrateConfig(), I18N, navEl, onScrollFrame(), params (+9 more)

### Community 68 - "toHex"
Cohesion: 0.21
Nodes (17): encryptLegacy(), aadBytes(), claimKitAadBytes(), decryptClaimKit(), decryptPayload(), decryptPqSecret(), deriveAesKeyV3(), deriveAesKeyV5() (+9 more)

### Community 69 - "scanner.js"
Cohesion: 0.21
Nodes (16): addFinding(), applyLang(), clamp(), el(), gradeFor(), I18N, lang, navEl (+8 more)

### Community 70 - "seed-swap-router.mjs"
Cohesion: 0.28
Nodes (15): formatStroops(), getNativeBalance(), getUsdcEntry(), loadDeployer(), logQuotes(), main(), pathEntryToAsset(), root (+7 more)

### Community 71 - "scripts"
Cohesion: 0.13
Nodes (15): scripts, build:extension, demo:x402, deploy:testnet, deploy:v4, deploy:vault-os, deploy:vault-os-ab, deploy:vault-os-c (+7 more)

### Community 72 - "bell-vault-os-sdk/package.json"
Cohesion: 0.13
Nodes (14): description, engines, node, exports, ./capabilities, ./codecs, files, license (+6 more)

### Community 73 - "bell-wallet-kit/package.json"
Cohesion: 0.13
Nodes (14): description, exports, files, homepage, keywords, license, main, name (+6 more)

### Community 74 - "web/bip39-stellar.js"
Cohesion: 0.26
Nodes (14): crc16Xmodem(), derivePqSeedFromMnemonic(), deriveStellarRawSeed(), deriveStellarSecretFromMnemonic(), enc, encodeStellarSecretSeed(), generateMnemonic12(), hmacSha512() (+6 more)

### Community 75 - "webauthn.rs"
Cohesion: 0.24
Nodes (10): WEBAUTHN_RP_ID, base64url_32(), is_valid_rp_id(), MAX_CDJ_LEN, MAX_RP_LEN, parse_client_data_json(), skip_unknown(), str_end() (+2 more)

### Community 76 - "savePinVault"
Cohesion: 0.33
Nodes (14): chromeLocalGet(), chromeLocalSet(), hasChromeLocal(), hydrateAddressBook(), idbGet(), idbPut(), listVaultBackups(), loadAddressBook() (+6 more)

### Community 77 - "x402.js"
Cohesion: 0.31
Nodes (11): connectWallet(), copyConfig(), el(), I18N, loadDemoInvoice(), probeUrl(), queryLiveAtpEscrow(), renderMcpConfig() (+3 more)

### Community 78 - "WalletAuthError"
Cohesion: 0.17
Nodes (12): WalletAuthError, InvalidWebAuthn, MldsaNotEnabled, MultisigRequired, NotInitialized, PasskeyNotSet, SelfCallForbidden, StaleProposal (+4 more)

### Community 79 - "createBellAgentClient"
Cohesion: 0.42
Nodes (12): createBellAgentClient(), getLatestLedger(), getStatus(), getSubCard(), getVaultStatus(), getXlmBalance(), paySubCard(), readSubCardAssetSpent() (+4 more)

### Community 80 - "VaultAuthError"
Cohesion: 0.18
Nodes (11): VaultAuthError, MldsaNotEnabled, NotInitialized, PolicyDenied, ReservedBalance, SelfCallForbidden, StepUpRequired, UnsupportedContext (+3 more)

### Community 81 - "bell_vault_sdk"
Cohesion: 0.18
Nodes (11): bell_mod_adaptive_policy, bell_mod_agent_escrow, bell_mod_canary_guard, bell_mod_gas_sponsor, bell_mod_money_pipes, bell_mod_passkey_validator, bell_mod_social_recovery, bell_mod_velocity_guard (+3 more)

### Community 82 - "package.json"
Cohesion: 0.24
Nodes (9): dependencies, @noble/post-quantum@^0.8.1, @stellar/stellar-sdk@17.5.0, @stellar/stellar-sdk, name, private, type, version (+1 more)

### Community 83 - "risk-radar.js"
Cohesion: 0.32
Nodes (7): assessApprovalRisk(), getHostname(), KNOWN_DANGEROUS_OPS, SENSITIVE_OPS, SENSITIVE_SOROBAN_FNS, shortId(), VALUE_SWAP_OPS

### Community 84 - "PolicyVerdict"
Cohesion: 0.40
Nodes (5): PolicyVerdict, Allow, Deny, RequireDelay, RequireStepUp

### Community 85 - "@bellwallet/stellar-wallets-kit"
Cohesion: 0.50
Nodes (3): simulateTransaction(), @bellwallet/stellar-wallets-kit, Usage

## Knowledge Gaps
- **60 isolated node(s):** `bell_mod_adaptive_policy`, `bell_mod_agent_escrow`, `bell_mod_canary_guard`, `bell_mod_gas_sponsor`, `bell_mod_money_pipes` (+55 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 777 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `BellWallet` connect `Env` to `onboarding.js`, `popup.js`, `bell_wallet/src/lib.rs`, `pending.rs`, `.propose_recovery`, `Docs & Shared Bell-Vault Relayer`?**
  _High betweenness centrality (0.422) - this node is a cross-community bridge._
- **Are the 56 inferred relationships involving `require_init()` (e.g. with `.abort_inheritance()` and `.add_asset()`) actually correct?**
  _`require_init()` has 56 INFERRED edges - model-reasoned connections that need verification._
- **What connects `bell_mod_adaptive_policy`, `bell_mod_agent_escrow`, `bell_mod_canary_guard` to the rest of the system?**
  _60 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Root Scripts & Deploy Pipeline` be split into smaller, more focused modules?**
  _Cohesion score 0.14482758620689656 - nodes in this community are weakly interconnected._
- **Why does `Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs)` connect `Docs & Shared Bell-Vault Relayer` to `popup.js`, `Env`, `approve.js`, `x402 AI Agent Demo Script`, `Product Homepage & Attack Lab`, `Mobile Passkey QR Signer Bridge`, `background.js`, `deploy-yield-pool.mjs`?**
  _High betweenness centrality (0.172) - this node is a cross-community bridge._
- **Are the 50 inferred relationships involving `bump()` (e.g. with `.add_asset()` and `.approve_recovery()`) actually correct?**
  _`bump()` has 50 INFERRED edges - model-reasoned connections that need verification._
- **Should `bell_mod_agent_escrow/src/lib.rs` be split into smaller, more focused modules?**
  _Cohesion score 0.06360759493670887 - nodes in this community are weakly interconnected._