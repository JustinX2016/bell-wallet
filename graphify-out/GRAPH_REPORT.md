# Graph Report - bell-wallet  (2026-12-28)

## Corpus Check
- 73 files · ~173,229 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 31 file(s) not represented in the graph (top: .woff2 28, .webmanifest 2, (none) 1)
- WARNING: 31 of 134 files seen (23%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 1555 nodes · 4050 edges · 58 communities (55 shown, 3 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 35 edges (avg confidence: 0.81)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b0ce42d5`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Root Scripts & Deploy Pipeline
- bell_wallet/src/lib.rs
- onboarding.js
- wallet.js
- Soroban Adversarial Test Suite
- soroban-subcard.mjs
- Capacitor Mobile Dependencies
- popup.js
- Android & Extension CI Workflow
- Store Assets & Native Prep Scripts
- .status
- web/crypto-ux.js
- Extension Crypto-UX KDF & Shamir
- web/soroban-client.js
- Env
- el
- require_not_frozen
- BytesN
- SEP-55 Provenance Release Workflow
- approve.js
- x402 AI Agent Demo Script
- Product Homepage & Attack Lab
- BellYieldPool Mock Yield Contract
- Extension Address Book & IDB Sync
- Mobile Passkey QR Signer Bridge
- activateQuantumVaultFlow
- Extension Manifest MV3 Config
- Web Wallet Crypto & Byte Packing
- Docs & Shared Bell-Vault Relayer
- Extension Build & Packaging Script
- background.js
- Address
- Mobile Sync Packaging Script
- WalletAuthError CAP-46 Errors
- Capacitor Native Bridge Adapter
- Extension Toolbar Action Config
- claim.js
- el
- hasPinVault
- deploy-v4.mjs
- Extension Manifest Icon Assets
- activeNet
- bell-agent-mcp/package.json
- BellWallet Crate Manifest
- BellYieldPool Crate Manifest
- renderActivityFeed
- deploy-yield-pool.mjs
- updateAssetCapsFlow
- toHex
- ref_node_path
- getSdk
- resolveSdk
- computeMerkleTree
- renderAgentCards
- Quickstart (EN)
- i18n.js
- discoverVaultsForOwner
- bell_swap_router

## God Nodes (most connected - your core abstractions)
1. `BellWallet` - 73 edges
2. `require_init()` - 63 edges
3. `bump()` - 45 edges
4. `el()` - 37 edges
5. `setup()` - 34 edges
6. `sign_pq()` - 33 edges
7. `activeNet()` - 31 edges
8. `require_solo()` - 28 edges
9. `strkey()` - 26 edges
10. `authorize_guardian()` - 25 edges

## Surprising Connections (you probably didn't know these)
- `Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs)` --shares_data_with--> `BellWallet`  [EXTRACTED]
  docs/SECURITY_AUDIT.md → contracts/bell_wallet/src/lib.rs
- `Security Audit Report (BW-01..BW-08)` --references--> `BellWallet`  [EXTRACTED]
  docs/SECURITY_AUDIT.md → contracts/bell_wallet/src/lib.rs
- `Bell Wallet README (v3.0.0 Overview)` --references--> `BellWallet`  [EXTRACTED]
  README.md → contracts/bell_wallet/src/lib.rs
- `Bell Wallet README (v3.0.0 Overview)` --references--> `BellYieldPool`  [EXTRACTED]
  README.md → contracts/bell_yield_pool/src/lib.rs
- `encryptLegacy()` --calls--> `toHex()`  [EXTRACTED]
  scripts/test-extension.mjs → web/crypto-ux.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Ephemeral Mobile Passkey QR Bridge (Extension <-> Relayer <-> Phone)** — extension_popup, extension_approve, docs_security_audit_relayer_bridge, web_p_html, web_passkey_bridge [EXTRACTED 1.00]
- **MV3 dApp Provider & Pre-Flight Approval Pipeline** — extension_inpage, extension_content, extension_background, extension_approve, extension_approve_html [EXTRACTED 1.00]
- **Diverged Multi-Surface Client Monoliths (Extension vs Web Studio vs Mobile)** — extension_popup, extension_onboarding, web_wallet, scripts_build_extension, scripts_sync_mobile [INFERRED 0.95]

## Communities (58 total, 3 thin omitted)

### Community 0 - "Root Scripts & Deploy Pipeline"
Cohesion: 0.07
Nodes (49): dependencies, @noble/post-quantum@^0.8.1, @stellar/stellar-sdk@17.5.0, @stellar/stellar-sdk, name, private, scripts, build:extension (+41 more)

### Community 1 - "bell_wallet/src/lib.rs"
Cohesion: 0.02
Nodes (111): ACT_ABORT_INHERIT, ACT_ADD_ASSET, ACT_APPROVE_REC, ACT_CANCEL_PENDING, ACT_DISABLE_SHIELD, ACT_INSTANT_EXIT, ACT_PASSKEY_CHECKIN, ACT_PASSKEY_EXIT (+103 more)

### Community 2 - "onboarding.js"
Cohesion: 0.15
Nodes (25): crc16Xmodem(), derivePqSeedFromMnemonic(), deriveStellarRawSeed(), deriveStellarSecretFromMnemonic(), enc, encodeStellarSecretSeed(), generateMnemonic12(), hmacSha512() (+17 more)

### Community 3 - "wallet.js"
Cohesion: 0.09
Nodes (21): SHELL_ASSETS, isNfcSupported(), nfcReadText(), nfcWriteText(), btnScanQr, buildSnapshot(), CONTEXT_BYTES, depModal (+13 more)

### Community 4 - "Soroban Adversarial Test Suite"
Cohesion: 0.09
Nodes (54): guardians_payload(), adversarial_cross_wallet_and_wrong_context_replay_rejected(), adversarial_webauthn_cross_origin_and_missing_up_rejected(), auto_yield_adapter_unwinds_automatically_on_instant_exit(), auto_yield_adapter_unwinds_xlm_on_instant_exit(), bytes_to_vec(), cap46_smart_account_guards_frozen_selfcall_and_multisig(), clearing_passkey_resets_policy_to_optional() (+46 more)

### Community 5 - "soroban-subcard.mjs"
Cohesion: 0.06
Nodes (67): parseArgs(), printHelp(), printJson(), runCli(), createMcpHandler(), callTool(), getClient(), handleMessage() (+59 more)

### Community 6 - "Capacitor Mobile Dependencies"
Cohesion: 0.08
Nodes (33): dependencies, @capacitor/android@^6.2.0, @capacitor/app@^6.0.2, @capacitor/core@^6.2.0, @capacitor/haptics@^6.0.2, @capacitor/ios@^6.2.0, @capacitor/local-notifications@^6.1.2, @capacitor/preferences@^6.0.2 (+25 more)

### Community 7 - "popup.js"
Cohesion: 0.05
Nodes (56): WALLET_CONFIG, ACTIVITY_VAULT_DIR, activityIsNoise(), activityScore(), enc, mergeActivityEvents(), state, tempRevealedSecrets (+48 more)

### Community 8 - "Android & Extension CI Workflow"
Cohesion: 0.09
Nodes (32): runs-on, steps, runs-on, steps, ANDROID_KEY_ALIAS, ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASS, GH_TOKEN (+24 more)

### Community 9 - "Store Assets & Native Prep Scripts"
Cohesion: 0.12
Nodes (20): build_1280x800(), build_cws_icon(), build_promo_marquee(), build_promo_small(), draw_brand_header(), load_font(), main(), make_backdrop() (+12 more)

### Community 10 - ".status"
Cohesion: 0.12
Nodes (26): allowance_spent(), apply_daily_limit(), asset_allowance_spent(), asset_daily_limit(), asset_untrusted_limit(), AssetLimitInfo, budget_epoch(), CancelAuth (+18 more)

### Community 11 - "web/crypto-ux.js"
Cohesion: 0.05
Nodes (84): cwsZipFile, encryptLegacy(), extDir, htmlTargets, jsTargets, manifest, mobWww, root (+76 more)

### Community 12 - "Extension Crypto-UX KDF & Shamir"
Cohesion: 0.11
Nodes (25): BOOK_STORAGE_KEY, dec, enc, gfInv(), gfMul(), gfPow(), hasSecondarySlot(), isNfcSupported() (+17 more)

### Community 13 - "web/soroban-client.js"
Cohesion: 0.05
Nodes (45): ACT_ABORT_INHERIT, ACT_ADD_ASSET, ACT_APPROVE_REC, ACT_CANCEL_PENDING, ACT_DISABLE_SHIELD, ACT_INSTANT_EXIT, ACT_PASSKEY_CHECKIN, ACT_PASSKEY_EXIT (+37 more)

### Community 14 - "Env"
Cohesion: 0.15
Nodes (16): apply_passkey(), apply_schedule(), auth_owner_or_pq(), BellWallet, bump(), do_duress_lock(), init_base(), read_owner() (+8 more)

### Community 15 - "el"
Cohesion: 0.16
Nodes (27): resolveLabelForAddress(), activityCounterpartyLabel(), applyDecoySession(), buildAgentMcpJson(), clearEphemeralAgentSecret(), el(), getSendAvailableBalance(), hideRecoverySecrets() (+19 more)

### Community 16 - "require_not_frozen"
Cohesion: 0.17
Nodes (24): asset_id(), authorize_token_transfer(), current_phase(), do_check_in(), do_webauthn_send(), do_yield_recall(), enforce_untrusted_cap(), finalize_or_queue_send() (+16 more)

### Community 17 - "BytesN"
Cohesion: 0.15
Nodes (19): apply_guardians(), authorize_guardian(), do_abort_inheritance(), do_disable_shield(), do_exit(), do_unfreeze(), is_recovery_action(), is_timelocked_action() (+11 more)

### Community 18 - "SEP-55 Provenance Release Workflow"
Cohesion: 0.09
Nodes (22): runs-on, steps, jobs, attest, name, on, push, workflow_dispatch (+14 more)

### Community 19 - "approve.js"
Cohesion: 0.16
Nodes (9): activeNet, describeAsset(), describeTx(), el(), init(), OFFCHAIN_CONTEXT, params, SEP53_PREFIX (+1 more)

### Community 20 - "x402 AI Agent Demo Script"
Cohesion: 0.17
Nodes (18): CONTEXT, dep, fund(), i128be(), main(), root, scAddr(), scBool() (+10 more)

### Community 21 - "Product Homepage & Attack Lab"
Cohesion: 0.22
Nodes (16): WALLET_CONFIG, renderQrSvg(), applyLanguage(), CHECK_META, CODE_SNIPPETS, el(), hydrateTelemetry(), navEl (+8 more)

### Community 22 - "BellYieldPool Mock Yield Contract"
Cohesion: 0.07
Nodes (32): BellSwapRouter, BPS_DENOM, bump(), compute_amount_out(), Key, Admin, FeeBps, ReserveA (+24 more)

### Community 23 - "Extension Address Book & IDB Sync"
Cohesion: 0.33
Nodes (14): chromeLocalGet(), chromeLocalSet(), hasChromeLocal(), hydrateAddressBook(), idbGet(), idbPut(), listVaultBackups(), loadAddressBook() (+6 more)

### Community 24 - "Mobile Passkey QR Signer Bridge"
Cohesion: 0.26
Nodes (15): web/p.html (Mobile Passkey QR Signer Page), bigTo32(), derToCompactLowS(), detectDeviceLabel(), el(), extractPk65(), fromHex(), init() (+7 more)

### Community 25 - "activateQuantumVaultFlow"
Cohesion: 0.15
Nodes (32): activateQuantumVaultFlow(), depositToVaultFlow(), guard(), hydrateOwnerSecretSilently(), isStellarSecret(), openModal(), ownerKeypair(), recordSessionTx() (+24 more)

### Community 26 - "Extension Manifest MV3 Config"
Cohesion: 0.10
Nodes (16): author, background, service_worker, type, content_scripts, content_security_policy, extension_pages, description (+8 more)

### Community 27 - "Web Wallet Crypto & Byte Packing"
Cohesion: 0.20
Nodes (14): bigTo32(), concatBytes(), derToCompactLowS(), guardiansPayload(), i128be(), normalizeLowS(), sendPayload(), sha256() (+6 more)

### Community 28 - "Docs & Shared Bell-Vault Relayer"
Cohesion: 0.21
Nodes (13): Chrome Web Store Listing (v3.4.0), DoraHacks Submission Kit (Bell Protocol), Privacy Policy (Extension, Web, Mobile), Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs), Security Audit Report (BW-01..BW-08), UI Redesign Handoff Spec, approve.html (dApp Pre-Flight Review), onboarding.html (4-Step Guided Setup) (+5 more)

### Community 29 - "Extension Build & Packaging Script"
Cohesion: 0.10
Nodes (18): name, on, push, workflow_dispatch, permissions, contents, tags, distCwsZip (+10 more)

### Community 30 - "background.js"
Cohesion: 0.11
Nodes (17): getActiveNetwork(), getApprovedOrigins(), getAutoLockMinutes(), getSessionWallet(), lastApprovalAt, NETWORK_DETAILS, pendingApprovals, pollPasskeyBridgeOnce() (+9 more)

### Community 31 - "Address"
Cohesion: 0.09
Nodes (25): apply_add_asset(), apply_trusted_contact(), asset_index_of(), bps_of(), ExitExecuted, ExitRequested, get_addr(), Heir() (+17 more)

### Community 32 - "Mobile Sync Packaging Script"
Cohesion: 0.25
Nodes (7): appDir, fontsSrc, html, manifest, root, webDir, wwwDir

### Community 33 - "WalletAuthError CAP-46 Errors"
Cohesion: 0.17
Nodes (12): WalletAuthError, InvalidWebAuthn, MldsaNotEnabled, MultisigRequired, NotInitialized, PasskeyNotSet, SelfCallForbidden, StaleProposal (+4 more)

### Community 34 - "Capacitor Native Bridge Adapter"
Cohesion: 0.25
Nodes (3): Capacitor 6 Native Mobile Wrapper (Android/iOS), parseStellarQr(), scanStellarQr()

### Community 35 - "Extension Toolbar Action Config"
Cohesion: 0.25
Nodes (8): action, default_icon, default_popup, default_title, 128, 16, 32, 48

### Community 36 - "claim.js"
Cohesion: 0.14
Nodes (28): activeEntry(), CK_I18N, currentSignerPub(), dropzone, el(), enc, fileIn, fmtXlm() (+20 more)

### Community 37 - "el"
Cohesion: 0.17
Nodes (17): addHeirRow(), applySnapshot(), applyUxMode(), closePinModal(), computeMerkle(), el(), handlePinPrompt(), openInlinePassphraseModal() (+9 more)

### Community 38 - "hasPinVault"
Cohesion: 0.36
Nodes (11): getAccountKey(), hasPinVault(), mergeVaultAccounts(), normalizeVaultSnapshot(), unlockPinVault(), verifyPinVaultPasscode(), persistAccountAndSession(), activeAccountObj() (+3 more)

### Community 39 - "deploy-v4.mjs"
Cohesion: 0.13
Nodes (25): CONTEXT, ensureFunded(), expectRevert(), fund(), i128be(), labeledTxs, loadDeployer(), main() (+17 more)

### Community 40 - "Extension Manifest Icon Assets"
Cohesion: 0.40
Nodes (5): icons, 128, 16, 32, 48

### Community 41 - "activeNet"
Cohesion: 0.22
Nodes (21): EXT_I18N, getExtLang(), setExtLang(), te(), activeNet(), boot(), ensureSwapSourceNote(), finalizePasskeyRegistration() (+13 more)

### Community 42 - "bell-agent-mcp/package.json"
Cohesion: 0.10
Nodes (21): bin, bell-agent, bell-agent-mcp, dependencies, @stellar/stellar-sdk@17.5.0, description, engines, node (+13 more)

### Community 45 - "renderActivityFeed"
Cohesion: 0.14
Nodes (21): activityAmountText(), activityDayKey(), activityDayLabel(), activityEventKind(), activityIsVi(), activityMatchesFilter(), activityMatchesScope(), activityNoticeNode() (+13 more)

### Community 46 - "deploy-yield-pool.mjs"
Cohesion: 0.19
Nodes (17): CONTEXT, ensureFunded(), fund(), i128be(), loadDeployer(), main(), root, scAddr() (+9 more)

### Community 47 - "updateAssetCapsFlow"
Cohesion: 0.20
Nodes (18): authorizeTx(), linkMobilePasskeyFlow(), renderSafeQr(), requestMobilePasskey(), updateAssetCapsFlow(), verifyWebAuthnMetadataLocal(), base64UrlEncode(), buildCancelPendingPayload() (+10 more)

### Community 48 - "toHex"
Cohesion: 0.25
Nodes (15): aadBytes(), claimKitAadBytes(), decryptClaimKit(), decryptPayload(), decryptPqSecret(), deriveAesKeyV3(), encryptClaimKit(), encryptPayload() (+7 more)

### Community 49 - "ref_node_path"
Cohesion: 0.14
Nodes (9): DRY, FILES, ROOT, TARGET, changed, DRY, FILES, ROOT (+1 more)

### Community 50 - "getSdk"
Cohesion: 0.23
Nodes (15): enterDecoyMode(), fundTestnet(), getSdk(), postApi(), readStatus(), scBool(), scBytes(), scI128() (+7 more)

### Community 51 - "resolveSdk"
Cohesion: 0.23
Nodes (14): fundTestnetAccount(), getHorizonBalances(), getNet(), getVaultSwapQuote(), resolveSdk(), scAddr(), scBool(), scBytes() (+6 more)

### Community 52 - "computeMerkleTree"
Cohesion: 0.28
Nodes (13): computeProofRoot(), base64UrlEncode(), buildCancelPendingPayload(), buildSwapPayload(), computeMerkleTree(), concatBytes(), i128be(), sha256() (+5 more)

### Community 53 - "renderAgentCards"
Cohesion: 0.28
Nodes (9): guard(), loadAgentCards(), loadWebActivity(), log(), renderAgentCards(), renderWebActivityList(), saveAgentCards(), scAddr() (+1 more)

### Community 54 - "Quickstart (EN)"
Cohesion: 0.25
Nodes (7): 1. Connect to Claude Desktop / Cursor / Antigravity, 2. MCP Tools Exposed, 3. Merchant 3-Line x402 Setup, 4. CLI & Tests, Bell Agent Wallet (`bell-agent-mcp`), Quickstart (EN), Tóm tắt nhanh (VI)

### Community 55 - "i18n.js"
Cohesion: 0.32
Nodes (5): APP_I18N, emitAppEvent(), SWAP_SOURCES, wireActivity(), wireSwapSource()

### Community 56 - "discoverVaultsForOwner"
Cohesion: 0.50
Nodes (5): deriveDeterministicVaultSalt(), discoverVaultsForOwner(), fromHex(), parseHorizonSaltTo32Bytes(), predictContractId()

## Knowledge Gaps
- **34 isolated node(s):** `bell_swap_router`, `Admin`, `TokenA`, `TokenB`, `ReserveA` (+29 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 501 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `BellWallet` connect `Env` to `bell_wallet/src/lib.rs`, `onboarding.js`, `wallet.js`, `popup.js`, `.status`, `require_not_frozen`, `BytesN`, `Docs & Shared Bell-Vault Relayer`, `Address`?**
  _High betweenness centrality (0.377) - this node is a cross-community bridge._
- **What connects `bell_swap_router`, `Admin`, `TokenA` to the rest of the system?**
  _34 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Root Scripts & Deploy Pipeline` be split into smaller, more focused modules?**
  _Cohesion score 0.06745098039215686 - nodes in this community are weakly interconnected._
- **Why does `Bell Vault Shared Relayer & Watchdog (bell-vault/services/relayer/server.mjs)` connect `Docs & Shared Bell-Vault Relayer` to `wallet.js`, `popup.js`, `Env`, `approve.js`, `x402 AI Agent Demo Script`, `Product Homepage & Attack Lab`, `Mobile Passkey QR Signer Bridge`, `background.js`, `Capacitor Native Bridge Adapter`?**
  _High betweenness centrality (0.139) - this node is a cross-community bridge._
- **Should `bell_wallet/src/lib.rs` be split into smaller, more focused modules?**
  _Cohesion score 0.01549849641452695 - nodes in this community are weakly interconnected._
- **Why does `jobs` connect `Android & Extension CI Workflow` to `Extension Build & Packaging Script`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `onboarding.js` be split into smaller, more focused modules?**
  _Cohesion score 0.1455026455026455 - nodes in this community are weakly interconnected._