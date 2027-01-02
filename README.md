# Bell Wallet (`v4.7.1`) - The Guarded Stellar Wallet

Bell Wallet is an open-source, self-custodial Stellar wallet that pairs everyday **Standard (`G...`)** accounts on Mainnet and Testnet with an opt-in **Quantum Vault (`C...`)** and the modular **Bell Vault OS (`v1.1.0`)** smart account kernel on Soroban Protocol 30. It ships as a Chrome / Brave / Edge Manifest V3 extension (English and Vietnamese) alongside companion zero-CDN web portals and an AI agent toolkit published on npm (`bell-agent-mcp`).

## Quick Links for Judges

| Surface | Live URL / Package |
| --- | --- |
| Public GitHub Repository | https://github.com/JustinX2016/bell-wallet |
| Product Homepage | https://bell.astroteam.site/wallet/ |
| Browser Extension (`v4.7.1` MV3) | [Direct `.zip` (`v4.7.1`)](https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v4.7.1-cws.zip) · [Chrome Web Store](https://chromewebstore.google.com/detail/bell-wallet-%E2%80%94-post-quantu/nbihnhhdkneabolflcnmnhfikfjccifj) (source in [`extension/`](./extension)) |
| Documentation & Diagrams | https://bell.astroteam.site/wallet/docs/ |
| Vault OS Plugin Store (Live RPC) | https://bell.astroteam.site/wallet/plugins/ |
| Quantum-Readiness Health Scanner | https://bell.astroteam.site/wallet/scanner.html |
| x402 & MCP Interactive Sandbox | https://bell.astroteam.site/wallet/x402.html |
| Bell 402 Paywall Studio | https://bell.astroteam.site/wallet/paywall.html |
| AI Tool Marketplace (`MCP + x402`) | https://bell.astroteam.site/wallet/market.html |
| Bell 402 Live Gateway (`x402 V2`) | https://bell.astroteam.site/402/health (source in [`services/bell-402-gateway/`](./services/bell-402-gateway)) |
| Bell Legacy Heir Claim Portal | https://bell.astroteam.site/wallet/claim.html |
| Air-Gapped Quantum Cold Signer | https://bell.astroteam.site/wallet/cold-signer.html |
| 0-Gas Passkey Signer Bridge | https://bell.astroteam.site/wallet/p.html |
| Android App (`v4.8.0` Capacitor 6) | Source in [`mobile/`](./mobile) (Debug APK built by GitHub Actions `build-android-debug`) |
| AI Agent Toolkit (`npm`) | [`bell-agent-mcp`](https://www.npmjs.com/package/bell-agent-mcp) (source in [`packages/bell-agent-mcp/`](./packages/bell-agent-mcp)) |
| Demo Video (`v4.7.0`) | *Pending public YouTube/Vimeo upload (local render script & captions in [`videos/`](./videos))* |

> Bell Wallet **`v4.7.1`** is available as a verified **[direct `.zip` download](https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v4.7.1-cws.zip)** and on the **[GitHub Releases page](https://github.com/JustinX2016/bell-wallet/releases/tag/v4.7.1)** (`SHA-256: 65DD30A5813AA10957D4747CE316DC42BB9274980F68D5CE1225A6B47E581B09`). The **[Chrome Web Store](https://chromewebstore.google.com/detail/bell-wallet-%E2%80%94-post-quantu/nbihnhhdkneabolflcnmnhfikfjccifj)** listing may lag behind direct releases during store review.

---

## What It Does & Who It Is For

### Problems Solved on Stellar
1. **Single-key total drain**: With a classic hot wallet, one leaked secret key or browser compromise empties 100% of funds immediately.
2. **Blind dApp signing**: Users often sign opaque XDR payloads without seeing exact asset outflows, memo traps, or network mismatches.
3. **Harvest-now, decrypt-later quantum risk**: Long-term savings stored behind Ed25519 alone face future quantum threats.
4. **Rigid smart accounts**: Adding inheritance, spending rules, or paymasters normally forces users to migrate to a new contract address.
5. **Unbounded AI agent keys**: Giving an AI agent a standard wallet key gives it full custody instead of a scoped, revocable spending card.

### Who It Is For
- **Everyday Stellar & USDC users** who want instant Mainnet/Testnet payments, multi-token transfers, Horizon DEX swaps, and clear pre-sign risk warnings.
- **Long-term holders & families** who need post-quantum ML-DSA-44 vault protection, daily caps, Undo Send, Duress PIN / Travel Mode, and encrypted `.claimkit.json` inheritance.
- **Teams & DAOs** using the `teamTreasury` (`M-of-N`) and `moneyPipes` recurring transfer plugins on Bell Vault OS without redeploying accounts.
- **AI agent builders** connecting Claude Desktop, Cursor, or Antigravity to paid HTTP `402` (`x402`) APIs through scoped on-chain Sub-Cards and `bell-agent-mcp`.
- **Soroban developers** who can ship custom Vault OS plugins in 3 functions using [`templates/vault-os-plugin-starter/`](./templates/vault-os-plugin-starter).

---

## How It Works

### Architecture Overview

```mermaid
flowchart TB
  SEED["12-Word BIP-39 Seed (Local Only)"]
  EXT["Chrome Extension MV3 (popup, approve, risk radar)"]
  CS["Air-Gapped Cold Signer (connect-src 'none', RAM keys)"]
  PK["0-Gas Passkey Bridge (p.html, WebAuthn P-256)"]
  MCP["AI Agent MCP Client (x402 / Sub-Card)"]

  SEED --> EXT
  EXT <-->|"QR + #k secret fragment"| PK
  EXT <-->|"Animated bcs2: QR"| CS
  MCP -->|"Scoped Key Only"| RPC

  HOR["Stellar Horizon API"]
  RPC["Soroban RPC (Protocol 30)"]

  EXT --> HOR
  EXT --> RPC

  CHK["Standard Account (G...)"]
  QV["Quantum Vault (bell_wallet)"]
  VOS["Vault OS Kernel (BellVaultOs v1.1)"]
  REG["Module Registry (10 Plugins)"]
  AMM["BellSwapRouter AMM"]
  YLD["BellYieldPool Adapter"]

  HOR --> CHK
  RPC --> QV
  RPC --> VOS
  VOS --> REG
  QV --> AMM
  QV --> YLD
```

```mermaid
flowchart LR
  TX["Outgoing Action"] --> UNDO{"Undo Delay Set?"}
  UNDO -->|"Yes (<= 720 ledgers)"| Q["Pending Queue"]
  Q -->|"Cancel"| REF["Instant Refund"]
  Q -->|"Timer Expires"| EXEC["Execute Action"]
  UNDO -->|"No"| EXEC
  DUR["Duress Key / Decoy PIN"] --> FRZ["Freeze Vault (ML-DSA-44 Required to Unlock)"]
  FRZ -.->|"Blocks All Outflows"| EXEC
```

### What's New in `v4.7.1` (vs `v4.7.0`)
- **Passkey-Gated Shield Exits, Swaps & Yield Recall (`bell_wallet`)**: In `MODE_SHIELD`, an owner Ed25519 key (`G...`) alone can no longer drain the vault — `request_fast_exit`, `execute_fast_exit`, `yield_recall`, and `swap_vault` all require a verified WebAuthn Passkey proof.
- **Queued `send_pq` & `instant_exit_all` with Passkey Veto**: Neither ML-DSA-44 action transfers funds immediately anymore. `send_pq` queues into pending sends (`execute_after = ledger + max(undo_delay, exit_cooldown)`), enforces daily and untrusted caps at queue time, and settles via `execute_pending_send_pq` after the delay; `instant_exit_all` records a single `PendingExit` (`exit_cooldown`). Passkey alone can cancel both without owner auth.
- **Passkey Emergency Entrypoints**: Added `panic_freeze_webauthn` and `cancel_fast_exit_webauthn` (no `owner.require_auth()` required). `unfreeze_pq` in `MODE_SHIELD` now requires **both** ML-DSA-44 and WebAuthn Passkey.
- **Unified `admin_exec` & WASM Size Reduction**: Consolidated 21 sensitive admin entrypoints (`set_passkey`, `set_passkey_policy`, `set_webauthn_rp_id`, `set_undo_delay`, `set_trusted_contact`, `set_swap_router`, `set_asset_limit`, `set_swap_limit`, `disable_pq_shield`, `set_guardians`, `set_subcard`, `set_subcard_asset_limit`, `set_yield_adapter`, `set_duress_key`, `set_schedule`, `rotate_mldsa`, `set_heir_root`, `add_asset`, `propose_upgrade`, `cancel_upgrade`, `lock_upgrades_permanently`) into a single Passkey-gated, freeze-blocked `admin_exec(action, payload, sig_mldsa, webauthn)` dispatcher. Optimized WASM size is **`63,839 B`** (under Soroban's `65,536 B` limit), with `require_not_frozen` enforced across both Standard and Shield modes.
- **Stricter Recovery & Payload Validation**: Blocked solo `propose_recovery` when a Passkey is linked in Shield, bumped `GuardianEpoch` on Passkey changes (invalidating pre-Passkey recovery proposals), added trailing-byte length checks on `ACT_CANCEL_UPGRADE` / `ACT_LOCK_UPGRADES` / `ACT_SET_SUBCARD`, and removed legacy `send_passkey_raw`, `set_daily_limit`, `set_untrusted_limit`, `cancel_pending_send`, `execute_pending_send`, and `WalletAuthSig::Mldsa` paths.
- **Extension, Mobile & Web `v4.7.1`**:
  - Decoupled **ML-DSA-44** key generation from the 12-word BIP-39 mnemonic.
  - Added **2-of-3 Guardian** setup & recovery UI.
  - Fixed **Swap quick-balance buttons** (`25%` / `50%` / `Max`) and balance label to follow the selected source (`Quantum Vault` without the `1.5 XLM` reserve deduction vs `Standard` with `1.5 XLM` reserved).
  - Updated Extension/Web/MCP call sites to `admin_exec` and `*_pending_send_by_id`, added a direct `v4.7.1` `.zip` download link next to "Add to Chrome" in `web/index.html`, and synced the mobile bundle (`npm run sync:mobile`).
- **Vault OS, Plugins & Gateway Hardening**: Additional defensive checks across `bell_vault_os`, `bell_mod_agent_escrow`, `bell_mod_social_recovery`, `bell_mod_velocity_guard`, `bell-agent-mcp` (`x402-middleware.mjs`, `soroban-subcard.mjs`), and `bell-402-gateway` (`facilitator.mjs`), plus fresh Testnet `bell_wallet` deployment (`CCOGKP...CO6M`, `wasmHash: 2a51ccf13165…`).

### Core Capabilities (`v4.7.1` + Vault OS `v1.1.0`)
- **Dual-Bucket Architecture (One 12-Word Seed)**: Deterministically derives both an everyday **Standard (`G...`)** Ed25519 account (`SEP-0005`) and an opt-in **Quantum Vault (`C...`)** Soroban contract using a deterministic salt. Restoring the 12 words recovers both automatically without copying contract IDs.
- **Extension `v4.7.1` UX & Risk Radar**: Unified Inter typography, USD Balance Hero with 24h delta, multi-token Send (XLM, USDC, and custom trustlines), Token Detail view (`#v-token`) with deposit/send/swap/history, Add Token (`#v-add-token`), date-grouped Activity feed reading Horizon `asset_balance_changes` and recent-first Soroban `getEvents`, and local Pre-Sign Risk Radar in `approve.html`.
- **Bell Vault OS `v1.1.0` (Modular Plug-In Kernel)**: A `33,576 B` smart account micro-kernel paired with `BellModuleRegistry` (`5,476 B`) hosting **10 active, capability-scoped Soroban plugins** that can be installed or uninstalled without changing the vault address.
- **Atomic Vault Swap (`BellSwapRouter`)**: Swap XLM and USDC directly from Quantum Vault with zero lingering token allowance, post-swap balance-delta checks, mandatory `min_out` and `deadline_ledger`, plus daily cap and Passkey 2FA enforcement.
- **Undo Send, Panic Freeze, Duress PIN & Travel Mode**: Queue sends on-chain with up to `720` ledgers (~1 hour) to cancel mistakes before settlement. Panic Freeze locks all outflows until unlocked with ML-DSA-44. Duress PIN reveals a harmless decoy slot containing zero real secrets, while a zero-privilege Duress Key can lock the real vault even under 2-of-3 Guardians. Travel Mode temporarily clamps daily caps and restores your exact prior snapshot on return.
- **Bell Legacy Heir Claim Portal**: Anchor a Merkle root on-chain and hand each heir an AES-256-GCM encrypted `.claimkit.json` (`bell-claimkit-enc-v1`, AAD-bound to `walletId` and `root`). Heirs verify proofs locally in `claim.html` with zero external CDNs and no wallet required to inspect.
- **0-Gas Passkey Signer (FIDO2 P-256)**: Biometric approvals via WebAuthn with on-chain User Present and User Verified flag enforcement (`(flags & 0x05) == 0x05`), verified domain binding (`rpIdHash` + exact origin), local WebCrypto Proof-of-Possession on registration, and a RAM-only 3-minute bridge (`p.html`).
- **Bell Agent Wallet (`x402` + MCP)**: Issue scoped on-chain Sub-Cards with per-asset budgets and merchant allowlists. [`packages/bell-agent-mcp/`](./packages/bell-agent-mcp) provides a zero-dependency MCP server (Stdio and Streamable HTTP `2025-03-26`), autonomous HTTP `402` client, and merchant verification middleware with atomic lock and permanent HTTP `409` anti-replay protection.
- **Air-Gapped Cold Signer PWA**: [`web/cold-signer.html`](./web/cold-signer.html) enforces `connect-src 'none'` at the HTTP and meta CSP level, generates ML-DSA-44 and P-256 keys strictly in RAM, and exports full 2,420-byte signatures via animated `bcs2:` QR frames. The Extension scans those animated QR frames directly using `BarcodeDetector`.
- **Hardened Local Crypto & Security Posture**: Memory-Hard 4 MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM (AAD-bound) vault encryption (`v5` KDF with backward-compatible `v1`..`v4` decryption), strict `style-src 'self'` / `script-src 'self'` CSP, zero external CDNs, zero trackers, and zero runtime npm vulnerabilities (`npm audit --omit=dev`).

---

## Live Stellar Testnet Verification

All contracts below are live on **Stellar Testnet (Protocol 30 Preview)** and synchronized with [`deployments.json`](./deployments.json), [`web/config.js`](./web/config.js), and [`extension/config.js`](./extension/config.js).

### 1. Core Contracts

| Contract | Role | Live Testnet Contract ID | WASM Hash (prefix) |
| --- | --- | --- | --- |
| `bell_wallet` (`v4.7.1`) | Reference Quantum Vault (`63,839 B`) | [`CCOGKP...CO6M`](https://stellar.expert/explorer/testnet/contract/CCOGKPK3R3PPVS2B5DRULKXYHTUZQYYP46USSAWHAZ2K6XRHUJQFCO6M) | `2a51ccf13165` |
| `BellSwapRouter` | Constant-product AMM router (`100 XLM / 20 USDC` seeded) | [`CAJITF...O2NKR`](https://stellar.expert/explorer/testnet/contract/CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR) | `7e7d9832b20c` |
| `BellYieldPool` | Per-depositor yield adapter (test contract) | [`CB5OTM...PJEO6F`](https://stellar.expert/explorer/testnet/contract/CB5OTM5CDXHPX5YQGMO6ESHKWI6LWBS2CQMGAAAZ5WE3HOOYBBPJEO6F) | `2e4464f9e65e` |
| `BellVaultOs` (`v1.1.0`) | Modular smart account micro-kernel (`33,576 B`) | [`CBIJR2...HDD72U`](https://stellar.expert/explorer/testnet/contract/CBIJR25ECCD3QXLBXW34I4BRYMPTAHSOLG46QGBWRWWAYVYV2IHDD72U) | `0de714c81ba2` |
| `BellModuleRegistry` (`v1.1.0`) | On-chain ABI v1 plugin registry (`5,476 B`) | [`CCP6DI...BGVPD`](https://stellar.expert/explorer/testnet/contract/CCP6DIEIX6FMFJAMUTHHWNMZAAZ7HXLWUVI3NYXS7YA6MRWQ7VMBGVPD) | `b4319c2a773f` |
| Native XLM SAC | Stellar Asset Contract (Testnet XLM) | [`CDLZFC...GCYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC) | SAC |
| Circle USDC SAC | Stellar Asset Contract (Testnet USDC) | [`CBIELT...QDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) | SAC |

### 2. All 10 Active Vault OS Plugins (`BellModuleRegistry`)

| Module | Ver | Purpose | Live Testnet Contract ID | WASM Hash |
| --- | --- | --- | --- | --- |
| `adaptive` | `v1` | Soft/hard spending caps with cooldown & PQ step-up | [`CDUK2U...FR5D3`](https://stellar.expert/explorer/testnet/contract/CDUK2UQPOCNWSBQM5WAVQ66WX57NCHK2ZPZQFZK57D4A7QFJJWLFR5D3) | `e5d842baf454` |
| `canary` | `v1` | Honeypot tripwire freezing the vault on intrusion | [`CC5NKV...LVNQQ`](https://stellar.expert/explorer/testnet/contract/CC5NKVNLQG4VR5V7L6VNRY6OUBV3XAIFOZ7IPPH46CX53TVDPDRLVNQQ) | `f6bfdc00ab39` |
| `x402escrow` | `v2` | Agent Trust Protocol: Merchant Bond, 20% slash, dual-agent consensus | [`CDQH37...VILMC`](https://stellar.expert/explorer/testnet/contract/CDQH37F6UGZ3ZGKVRZVW7GP5RO4YYOUKW3HUEWCIO2UGNW7PISUVILMC) | `aa8f854c8ebf` |
| `passkey` | `v2` | Hardened WebAuthn P-256 (`0x02`) + raw P-256 Cold Signer (`0x01`) | [`CBTXWQ...FZ3ZI`](https://stellar.expert/explorer/testnet/contract/CBTXWQBZ4SVGZ4LF3YFMJLXI3V4SLU4LPY5VCAY2MHLAQOJLST7FZ3ZI) | `f8f4f23fcc73` |
| `velocity` | `v1` | Rolling-window TX count & outflow volume guard | [`CAGYRE...2OVDI`](https://stellar.expert/explorer/testnet/contract/CAGYREVM2EFUEKGYQKZME2LRLK42JDXNDAQREAKK7QUB4RI4ZL42OVDI) | `7a487a555b97` |
| `gassponsor` | `v1` | Gasless paymaster reimbursing relayers in USDC/XLM | [`CA55LJ...SYXLB`](https://stellar.expert/explorer/testnet/contract/CA55LJQZGXMOMSTHLJPRSW3O6SE72ER7JNYOOSHYCRTEFPMJJMFSYXLB) | `0a12d4d504d5` |
| `moneypipes` | `v1` | Permissionless recurring transfers with capped keeper tip | [`CBHFVO...ZOTVQ`](https://stellar.expert/explorer/testnet/contract/CBHFVOSYJG7S5JYYNAR2CMSKVCQB6Y5LRBQ4TIFRXTRGP5VY522ZOTVQ) | `40cf6cef6195` |
| `socialrec` | `v2` | Seedless M-of-N guardian recovery + instant freeze | [`CDK7AB...IUC6LK`](https://stellar.expert/explorer/testnet/contract/CDK7ABGJW2F23MRRQYLTAG3F6DV6B5TNLONH2S34LZIMVKMKZLIUC6LK) | `fc1deac10d38` |
| `timecap` | `v1` | Dead-man-switch inheritance with cliff & linear vesting | [`CBLVCX...RNRR7`](https://stellar.expert/explorer/testnet/contract/CBLVCXEVJJERANVNX3BKIOZDSMNN7NQSMMVXDJ3QJJQHGCCNVHORNRR7) | `0103f8bff150` |
| `treasury` | `v1` | Team M-of-N multisig approvals with auto-limit guard | [`CAH2WK...4QUD7`](https://stellar.expert/explorer/testnet/contract/CAH2WKQVGMVPCITEICHWBOTO4LZONAYW7MROCCPOXCH6COTJZF44QUD7) | `6dd5f6f71177` |

### 3. Selected Verified Testnet Transaction Hashes

| Area | Step | Transaction Hash (Stellar Expert) |
| --- | --- | --- |
| Quantum Vault | `v401_init_shielded` | [`2ec040c29e2e...167c9d30`](https://stellar.expert/explorer/testnet/tx/2ec040c29e2e6f78cd9950ec404f797e1ae9c574458673ee1a0d1ba1167c9d30) |
| Quantum Vault | `v401_deposit_25_xlm` | [`2834d3ced35d...5f94c0f`](https://stellar.expert/explorer/testnet/tx/2834d3ced35dd7ebbb1f2179dde1a5c1d580d43b37e3d87a5620c0e0f5f94c0f) |
| Vault Swap | `v450_set_swap_router` | [`7d841c4249b4...364240e`](https://stellar.expert/explorer/testnet/tx/7d841c4249b4635ae7e260877602d8fa2b3b7e0e1dbe1abc6783a3166364240e) |
| Undo Send | `v450_queue_pending_send_1xlm` | [`554da746d177...ea1a48`](https://stellar.expert/explorer/testnet/tx/554da746d1776bf7de7c69063b82f9dcd1b592d9e8ecc5596bdd407a76ea1a48) |
| Undo Send | `v450_cancel_pending_send` | [`b7bac04117f8...7337b23`](https://stellar.expert/explorer/testnet/tx/b7bac04117f81945110191f06404b699d92772911cfd32353411133d67337b23) |
| Duress Defense | `v450_set_duress_key` | [`919ba8faa95f...126a15`](https://stellar.expert/explorer/testnet/tx/919ba8faa95f771f94918a4b4dc8bf33cf0d8ee578cc9ff392edf6aca3126a15) |
| Vault `v4.7.0` | `v470_set_swap_limit` | [`c6c28d498ac0...63acc9`](https://stellar.expert/explorer/testnet/tx/c6c28d498ac0e442942c12ba83cbece3db431f63711d3d159520d0333763acc9) |
| Vault `v4.7.0` | `v470_propose_upgrade` | [`e20fcc4850c2...da45f3`](https://stellar.expert/explorer/testnet/tx/e20fcc4850c26c2c6035a66adc382017cc63928b59484dbfef9a5031e0da45f3) |
| Vault `v4.7.0` | `v470_cancel_upgrade` | [`e9bcf0a2e8f6...db0e7`](https://stellar.expert/explorer/testnet/tx/e9bcf0a2e8f6e45569d7eb766172d8056cb1149eb71dab412acb5d8b59ddb0e7) |
| Vault OS Kernel | `w1_registry_init` | [`20cd05e4acad...3367d8c`](https://stellar.expert/explorer/testnet/tx/20cd05e4acadaf8f98285cf2bc1a4959ed6d0443b42aef3c22c7df2203367d8c) |
| Vault OS Kernel | `w1_kernel_init` | [`601a5302badb...e61a15`](https://stellar.expert/explorer/testnet/tx/601a5302badb26867df61b46cd5f1d193bcb99daf2153900ebaa0873ade61a15) |
| Velocity Plugin | `w1_install_velocity` | [`5b3f870b4577...9c54bd`](https://stellar.expert/explorer/testnet/tx/5b3f870b45775a7eee43772ddb1b031b07cf39129aa5c8305c7f93b2989c54bd) |
| ATP Escrow v2 | `w1_install_escrow` | [`5cd263eb0f25...fa6996`](https://stellar.expert/explorer/testnet/tx/5cd263eb0f25d4f88cb1c6530fffbc775c8af9cf425b17d5ea5cf3b977fa6996) |
| ATP Escrow v2 | `vos_ab_merchant_stake_5xlm` | [`ea67b4b21a41...515fdf`](https://stellar.expert/explorer/testnet/tx/ea67b4b21a41c8b38fa8c65da1d84f4ea46f78d8ebd5b4a5a8d11c180a515fdf) |
| ATP Escrow v2 | `vos_ab_dispute_slash` (20% slash) | [`f708ea6f37fd...381a2`](https://stellar.expert/explorer/testnet/tx/f708ea6f37fd104c3c99c1718804055cc9ed13d623173c3a69cb5547a23381a2) |
| Money-Pipes | `vos_c_trigger_pipe_keeper` | [`4edd73a39293...02b67f`](https://stellar.expert/explorer/testnet/tx/4edd73a3929321d2868ae5e1fdef7dd4e1511b5e21f7b709f3571febd502b67f) |
| Social Recovery | `vos_c_guardian_freeze` | [`94c9ebf1255d...dc7d92`](https://stellar.expert/explorer/testnet/tx/94c9ebf1255d2cf5f996820b19dc094725776bd77898ade8f2bd465d18dc7d92) |
| Time Capsule | `p3_timecap_configure` | [`ca9ef66b2eb9...5175d`](https://stellar.expert/explorer/testnet/tx/ca9ef66b2eb9e76dbfcb73f4b213e746e73b5329dbee30d7c142058d00e5175d) |
| Team Treasury | `p3_treasury_propose` | [`b3b3f9034bca...a674da`](https://stellar.expert/explorer/testnet/tx/b3b3f9034bcaddbbfe375d4e0ff059672046ea75b97aba0f33db840b72a674da) |

Additional historical and full Wave 1 deployment transactions are listed in [`deployments.json`](./deployments.json).

---

## How to Run

### Prerequisites
- **Chrome, Brave, or Edge** (for the MV3 browser extension)
- **Node.js 20+** and `npm` (for building/testing the extension, SDK, and MCP agent toolkit)
- **Python 3** (optional, for serving `web/` locally with zero extra packages)
- **Rust + `stellar-cli 30+`** (optional, only if you want to run Soroban contract tests or rebuild WASM binaries)

### Option 1: Try Live in 30 Seconds (Recommended for Judges)
1. Open the live homepage at **https://bell.astroteam.site/wallet/** and explore the **Plugin Store** (`/plugins/`), **Health Scanner** (`/scanner.html`), **x402 Sandbox** (`/x402.html`), **Paywall Studio** (`/paywall.html`), **AI Tool Marketplace** (`/market.html`), **Claim Portal** (`/claim.html`), and **Cold Signer** (`/cold-signer.html`).
2. Install **Bell Wallet `v4.7.1`** via the direct download [`bell-wallet-extension-v4.7.1-cws.zip`](https://bell.astroteam.site/wallet/downloads/bell-wallet-extension-v4.7.1-cws.zip) (or from the [Chrome Web Store](https://chromewebstore.google.com/detail/bell-wallet-%E2%80%94-post-quantu/nbihnhhdkneabolflcnmnhfikfjccifj) once store review catches up).
3. *(Manual install)*: Unzip `bell-wallet-extension-v4.7.1-cws.zip`, open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**.
4. Create a new 12-word wallet, switch to **Testnet**, tap **Faucet** to fund via Friendbot, activate your **Quantum Vault (`C...`)**, and test switching **Standard** to **Quantum Vault**, **Vault Swap**, **Undo Send**, and **Vault OS Plugins**.

### Option 2: Clone, Build & Run Locally
```bash
git clone https://github.com/JustinX2016/bell-wallet.git
cd bell-wallet
npm install

# Sync shared web/tokens.css + soroban-client.js into extension/ and package v4.7.1 ZIPs
node scripts/build-extension.mjs

# Run automated extension, crypto, KDF, Merkle, ClaimKit, and EN/VI i18n parity tests
node scripts/test-extension.mjs

# Load ./extension as an unpacked extension in Chrome/Brave/Edge, and optionally serve ./web locally:
python -m http.server 8080 -d web
# Open http://127.0.0.1:8080/
```

### Option 3: Run the AI Agent Wallet (`bell-agent-mcp`) & Local x402 Demo
No secrets are required to inspect the live Testnet reference vault or run the local demo server:
```bash
# Probe live v4.7.1 Quantum Vault status on Testnet
BELL_WALLET_ID=CCOGKPK3R3PPVS2B5DRULKXYHTUZQYYP46USSAWHAZ2K6XRHUJQFCO6M \
  npx -y -p bell-agent-mcp bell-agent status

# PowerShell equivalent:
# $env:BELL_WALLET_ID='CCOGKPK3R3PPVS2B5DRULKXYHTUZQYYP46USSAWHAZ2K6XRHUJQFCO6M'
# npx -y -p bell-agent-mcp bell-agent status

# Generate safe MCP config for Claude Desktop, Cursor, or Antigravity
npx -y -p bell-agent-mcp bell-agent mcp-config --client claude-desktop

# Start the local x402 HTTP 402 demo invoice server on http://127.0.0.1:8799/api/x402/demo
npx -y -p bell-agent-mcp bell-agent serve-demo --port 8799

# Start the full Bell 402 Paywall-as-a-Service & AI Tool Marketplace gateway locally
cd services/bell-402-gateway
npm install
npm start
# Health check: http://127.0.0.1:8790/402/health (override via PORT / HOST)
```

#### Environment Variables (No Secrets Committed)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `BELL_WALLET_ID` | For `status` / `pay` | Testnet reference vault | Target Quantum Vault contract ID (`C...`) |
| `BELL_AGENT_SECRET` | Only for signing payments | *(none)* | **Scoped Sub-Card holder key (`S...`) ONLY.** Never pass your Vault owner key, ML-DSA-44 secret, or mnemonic. |
| `BELL_NETWORK` | No | `testnet` | Target network (`testnet` or `mainnet`) |
| `BELL_RPC_URL` | No | `https://soroban-testnet.stellar.org` | Soroban RPC endpoint |
| `BELL_NETWORK_PASSPHRASE` | No | Testnet passphrase | Custom network passphrase override |
| `BELL_AGENT_MAX_PAY_XLM` | No | `2.0` | Local per-request XLM spending ceiling |
| `BELL_AGENT_MAX_PAY_USDC` | No | `1.0` | Local per-request USDC spending ceiling |
| `BELL_AGENT_ALLOWED_MERCHANTS` | No | *(empty)* | Comma-separated local merchant allowlist (intersected with on-chain whitelist) |
| `BELL_MCP_AUTH_TOKEN` | Streamable HTTP mode | *(none)* | Optional bearer token for authenticating Streamable HTTP MCP clients |
| `BELL_MCP_PORT` | Streamable HTTP mode | `8788` | Listening port for local MCP HTTP transport |
| `PORT` / `HOST` | `bell-402-gateway` | `8790` / `127.0.0.1` | Listening port and bind host for `services/bell-402-gateway` |

### Option 4: Run All Automated Tests
```bash
# 1. Rust Soroban workspace tests (72/72 PASS)
cargo test --locked --workspace

# 2. Standalone Vault OS plugin starter template test (1/1 PASS)
cargo test --manifest-path templates/vault-os-plugin-starter/Cargo.toml

# 3. Extension build, crypto, KDF, ClaimKit, and EN/VI i18n parity suite (38 files checked)
node scripts/test-extension.mjs

# 4. Vault OS SDK codec tests (6/6 PASS)
node --test packages/bell-vault-os-sdk/test/*.test.mjs

# 5. AI Agent MCP & x402 middleware tests (14/14 PASS)
node --test packages/bell-agent-mcp/test/agent-mcp.test.mjs

# 6. Bell 402 Gateway tests (3/3 PASS)
node --test services/bell-402-gateway/test/gateway.test.mjs

# 7. Android v4.8.0 bundle, security & native plugin patch tests
node scripts/test-mobile.mjs
```

### Redeploying Contracts to Stellar Testnet (Optional)
Requires a funded Testnet deployer account configured via `stellar-cli 30+`:
```bash
stellar contract build --package bell_wallet
stellar contract build --package bell_swap_router
stellar contract build --package bell_yield_pool
npm run deploy:v4
```

---

## Current Status, Limitations & What Is Unfinished or Mocked

We disclose these explicitly for hackathon judges:
- **Protocol 30 Testnet Preview dependency**: Standard (`G...`) accounts work live on both Stellar Mainnet and Testnet today. Quantum Vault (`C...`) and Bell Vault OS rely on native CAP-87 `ML-DSA-44` verification available on Stellar Protocol 30 Testnet Preview; Mainnet activation waits on Protocol 30.
- **Android App `v4.8.0` (Debug APK ready; Play Store release pending)**: The Capacitor 6 Android app under `mobile/` includes 6 native Java plugins (`StrongBox` biometric key wrapping, CameraX + MLKit multi-frame `bcs2:` scanner, NFC Cold Card/Shamir, Play Integrity posture, privacy-safe Home Widget, and `wc:`/`bellwallet://` deep links) and compiles cleanly via GitHub Actions `build-android-debug`. Signed Google Play release AABs await production keystore secrets, replacing the placeholder SHA-256 fingerprint in `web/.well-known/assetlinks.json`, and configuring a WalletConnect v2 relay Project ID for live relay transport.
- **Chrome Web Store**: Direct `.zip` (`v4.7.1`, `622,178 B`, `Load unpacked`) is live on [GitHub Releases](https://github.com/JustinX2016/bell-wallet/releases/tag/v4.7.1) and the homepage; the [Chrome Web Store](https://chromewebstore.google.com/detail/bell-wallet-%E2%80%94-post-quantu/nbihnhhdkneabolflcnmnhfikfjccifj) listing may temporarily serve `v4.7.0` until the `v4.7.1` submission is reviewed.
- **Security audit status**: Smart contracts and client code have undergone internal adversarial audits, WebAuthn JSON fuzzing (65+ payloads), and `72` passing Rust workspace tests, plus SEP-55 build provenance in CI. No external third-party audit firm report has been commissioned yet.
- **Testnet demonstration liquidity & sandbox simulations**: `BellSwapRouter` (`100 XLM / 20 USDC`) and `BellYieldPool` are Testnet demonstration contracts (no proprietary Mainnet AMM/yield pools). On `web/x402.html`, the *"Load Demo 402 Invoice"* and *"Simulate Hardened Flow"* buttons run offline client-side simulations so judges can test without running a local server, while the **ATP Escrow v2 Inspector** and **Plugin Store** query live Stellar Testnet RPC directly.
- **Live RPC fallback snapshot**: `web/plugins/` hydrates from a verified on-chain snapshot while live Soroban RPC sync completes, and displays a clear live sync status badge.

---

## Repository Layout

```text
contracts/
  bell_wallet/             Soroban Protocol 30 Quantum Vault (ML-DSA-44, Swap, Undo Send, Duress, Legacy)
  bell_vault_os/           BellVaultOs v1.1.0 micro-kernel (33,576 B)
  bell_module_registry/    BellModuleRegistry ABI v1 plugin registry
  bell_mod_*/              10 modular Vault OS plugins (adaptive, canary, x402escrow, passkey, velocity,
                           gassponsor, moneypipes, socialrec, timecap, treasury)
  bell_swap_router/        Constant-product AMM router linked by Quantum Vault
  bell_yield_pool/         Per-depositor locked yield adapter test contract
templates/
  vault-os-plugin-starter/ Standalone 3-function ABI v1 plugin starter crate
packages/
  bell-vault-os-sdk/       JS binary config encoders/decoders for Vault OS plugins
  bell-agent-mcp/          Zero-dependency MCP server (Stdio + Streamable HTTP), x402 client & CLI
extension/                 Chrome/Brave/Edge Manifest V3 Extension v4.7.1 (primary product)
web/                       Homepage, Docs, Plugin Store, Health Scanner, x402 Sandbox, Claim Portal,
                           Air-Gapped Cold Signer PWA, 0-Gas Passkey Bridge
ops/                       Production Nginx security, gzip, cache & MIME headers snippet
scripts/                   build-extension.mjs, test-extension.mjs, sync-mobile.mjs, test-mobile.mjs,
                           prepare-android-native.py, deploy-*.mjs, seed-swap-router.mjs
services/
  bell-402-gateway/        Paywall-as-a-Service, x402 V2 Facilitator, live Demo APIs, Marketplace & /402/mcp
docs/                      PRIVACY.md, SECURITY_AUDIT.md, CHROME_WEB_STORE_LISTING.md
mobile/                    Android v4.8.0 Capacitor 6 app + 6 native Java plugins (StrongBox, CameraX/MLKit, NFC, Widget)
.github/workflows/         SHA-pinned CI, SEP-55 provenance (release.yml) & npm OIDC publish
```
