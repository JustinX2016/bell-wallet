# Bell Vault OS v1.1 - Modular Smart-Account Architecture

Bell Vault OS splits Bell Wallet's monolithic smart-contract vault (`contracts/bell_wallet`, `64,312 B / 65,536 B` Soroban limit) into a small **micro-kernel** plus independently upgradable **multi-tenant plugin contracts**.

> Existing `v4.7.0` `bell_wallet` remains intact and backward-compatible. Bell Vault OS ships alongside it as the foundation for Adaptive Security Gravity, Canary Honeypots, Reactive Money-Pipes, Optimistic AI Escrows, and community plugins.

## Architecture Overview

```mermaid
flowchart TB
  APP["Apps / dApps / AI Agents (x402)"]
  SDK["bell-wallet-kit (SEP-43) & bell-vault-os-sdk"]
  APP --> SDK
  SDK --> KERNEL["bell_vault_os Micro-Kernel (33,576 B)"]

  subgraph KERNEL_BOX["Kernel Enforcers"]
    K1["Owner + ML-DSA-44 Root Auth"]
    K2["__check_auth Router & Reentrancy Lock"]
    K3["Capability Bitmask & 24h Spend Caps"]
    K4["PendingAction Queue & Timelocked Upgrades"]
  end

  KERNEL --> K1
  KERNEL --> REG["BellModuleRegistry (5,476 B)"]
  KERNEL --> P1["Policy Hooks: adaptive, velocity"]
  KERNEL --> P2["Validators: passkey v2, socialrec v2"]
  KERNEL --> P3["Executors: x402escrow, gassponsor, moneypipes, timecap, treasury"]
  KERNEL --> P4["Guardians: canary, socialrec"]
```

### Execution Pipeline

```mermaid
flowchart LR
  CALL["Caller (Owner / Passkey / Agent / Keeper)"] --> AUTH["1. Validator (__check_auth)"]
  AUTH --> PRE["2. Pre-Exec Hooks (Adaptive / Velocity)"]
  PRE --> CAP["3. Capability Mask & 24h Spend Cap"]
  CAP --> EXE["4. Execute or Queue PendingAction"]
  EXE --> POST["5. Post-Exec Hooks & Freeze Check"]
```

### Agent Escrow v2 & Social Recovery Flows

```mermaid
sequenceDiagram
  participant A as AI Agent (Sub-Card)
  participant V as Vault OS Kernel
  participant E as AgentEscrow v2
  participant M as Merchant (1.2x Bond)
  A->>E: Propose Escrow (x402 invoice)
  E->>V: module_transfer (within cap)
  alt Normal Delivery
    M->>E: settle() after dispute window
    E->>M: Release payment + Reputation++
  else Fraud / Dispute
    V->>E: dispute() or kill_agent()
    E->>V: Refund buyer + 20% bond slash
  end
```

## Workspace Crates & Verified WASM Sizes

| Crate | Role | Optimized WASM | Testnet Contract ID |
|---|---|---:|---|
| `contracts/bell_vault_sdk` | Canonical `#![no_std]` ABI types, capability bitmasks, invoke helpers | `rlib` | N/A |
| `contracts/bell_vault_os` | Smart-account micro-kernel & `__check_auth` router (v1.1) | **33,576 B** | `CBIJR25ECCD3QXLBXW34I4BRYMPTAHSOLG46QGBWRWWAYVYV2IHDD72U` |
| `contracts/bell_module_registry` | On-chain manifest check, audit tiers, revocation directory (v1.1) | **5,476 B** | `CCP6DIEIX6FMFJAMUTHHWNMZAAZ7HXLWUVI3NYXS7YA6MRWQ7VMBGVPD` |
| `contracts/bell_mod_adaptive_policy` | Reference multi-tenant Adaptive Security Gravity plugin | **6,413 B** | `CDUK2UQPOCNWSBQM5WAVQ66WX57NCHK2ZPZQFZK57D4A7QFJJWLFR5D3` |
| `contracts/bell_mod_canary_guard` | Reference multi-tenant Canary Honeypot guardian plugin | **3,445 B** | `CC5NKVNLQG4VR5V7L6VNRY6OUBV3XAIFOZ7IPPH46CX53TVDPDRLVNQQ` |
| `contracts/bell_mod_agent_escrow` | ATP v2: Optimistic AI x402 Escrow, Merchant Bond (20% slash), Dual-Agent Consensus, kill-switch | **18,050 B** | `CDQH37F6UGZ3ZGKVRZVW7GP5RO4YYOUKW3HUEWCIO2UGNW7PISUVILMC` |
| `contracts/bell_mod_passkey_validator` | Passkey Validator v2: WebAuthn P-256 (`0x02`, strict JSON value skipper + `signCount`) & Raw P-256 (`0x01` + `network_id`) validator | **9,547 B** | `CBTXWQBZ4SVGZ4LF3YFMJLXI3V4SLU4LPY5VCAY2MHLAQOJLST7FZ3ZI` (v1 revoked) |
| `contracts/bell_mod_velocity_guard` | Rolling-window TX-count & volume micro-drain guard (`pre_check` + `post_check`) | **8,544 B** | `CAGYREVM2EFUEKGYQKZME2LRLK42JDXNDAQREAKK7QUB4RI4ZL42OVDI` |
| `contracts/bell_mod_gas_sponsor` | Gasless USDC/token paymaster reimbursement (replay-safe nonce + Kernel spend cap) | **5,951 B** | `CA55LJQZGXMOMSTHLJPRSW3O6SE72ER7JNYOOSHYCRTEFPMJJMFSYXLB` |
| `contracts/bell_mod_money_pipes` | Reactive Money-Pipes (permissionless recurring transfers, capped keeper tip ≤5%) | **8,350 B** | `CBHFVOSYJG7S5JYYNAR2CMSKVCQB6Y5LRBQ4TIFRXTRGP5VY522ZOTVQ` |
| `contracts/bell_mod_social_recovery` | Social Recovery v2 (M-of-N guardian quorum, `CAP_RECOVERY`, timelock, instant freeze) | **10,832 B** | `CDK7ABGJW2F23MRRQYLTAG3F6DV6B5TNLONH2S34LZIMVKMKZLIUC6LK` |
| `contracts/bell_mod_time_capsule` | Time Capsule & Linear Vesting inheritance (`heartbeat`, cliff, CEI payout, `Gen(vault)`) | **8,596 B** | `CBLVCXEVJJERANVNX3BKIOZDSMNN7NQSMMVXDJ3QJJQHGCCNVHORNRR7` |
| `contracts/bell_mod_team_treasury` | Team Treasury M-of-N quorum (recipient/amount-bound approvals, `pre_check` auto-limit) | **11,196 B** | `CAH2WKQVGMVPCITEICHWBOTO4LZONAYW7MROCCPOXCH6COTJZF44QUD7` |
| `templates/vault-os-plugin-starter` | Standalone 3-function community plugin template (`manifest`, `on_install`, `on_uninstall`, `pre_check`) | Template | N/A |

Plugin sandbox instances (live Testnet):
- Round 1 (`velocity` + `passkey` v1 [revoked] + `x402escrow v1` dispute refund): `CA2UPBMLRRGJ56AOQSXLJGYPHMG3J24PR7U6WUAUUIAAVQWCWUUNAUWY`
- Package A + B (`x402escrow v2` bond slash 24M stroops + `gassponsor v1`): `CBJ5K3G67GK7WUIGH47CV6M5Z4RPHTGPKJ6XCZGVQQLQAWCKO5YN7T27`
- Package C (`moneypipes` keeper run + `socialrec` 2-of-3 quorum & freeze): `CABXJ4XZMMI4YBMAGZPITKDQRKXX5RRAHW5D7KTHQNZR4DX5KN4SDDYP`
- Phase 3 (`timecap` linear vesting + `treasury` M-of-N quorum): `CBNWUMDK4BB7ONZN4XV7GDJU4ANFCK4DFNDWI6RY3CS2KRSUX6ID6GBP`

Companion Client Tools:
- **Vault OS Plugin Store** (`web/plugins/`, reads live `BellModuleRegistry` with 10 active internally tested modules).
- **Quantum-Readiness & Wallet Health Scanner** (`web/scanner.html`, audits any `G…` or `C…` address live).
- **Air-Gapped Quantum Cold Signer** (`web/cold-signer.html`, strict `connect-src 'none'` offline CSP, RAM-only ML-DSA-44 + low-S P-256 Tag `0x01`).
- **Pre-Sign Risk Radar** (`extension/modules/risk-radar.js` wired into `extension/approve.html`).
- **ATP MCP Tools** (`bell_escrow_status`, `bell_merchant_reputation` in `packages/bell-agent-mcp`).

All contracts compile with `soroban-sdk = 30.0.0` (`wasm32v1-none`), well below Soroban's 64 KB contract limit.

## Security Invariants

1. **Least-Privilege Capability Bitmask**: Every plugin exposes `manifest() -> ModuleManifest`. The kernel enforces `(granted_caps & !manifest.requested_caps) == 0` and rejects unknown bits (`!CAP_ALL_KNOWN`).
2. **Temporary-Storage Reentrancy Lock**: `InExec` blocks any nested call back into kernel execution paths during `on_install`, `on_uninstall`, `pre_check`, `post_check`, `validate_auth`, or external `invoke_contract`.
3. **Self-Call & Lateral Escalation Ban**: `execute` forbids `target == vault`. `module_execute` additionally forbids targeting any other installed module.
4. **Kernel-Enforced Module Budgets**: Executor plugins holding `CAP_EXEC_TRANSFER` still cannot move a single stroop unless the vault owner explicitly configured a `ModuleSpendCap(module, token)` inside the kernel.
5. **Unbrickable Emergency Removal**: `emergency_uninstall_module` strips the plugin from the kernel **without** calling `on_uninstall`, preventing panicking/malicious plugins from locking a vault.
6. **Timelocked Upgrades & Governance**: Both module installs (via `module_timelock`) and kernel WASM upgrades (`MIN_UPGRADE_TIMELOCK = 34,560` ledgers) enforce timelocks with cancel paths and optional permanent lock (`lock_upgrades_permanently`).
7. **Post-Quantum Step-Up & Incident Freeze**: When `MldsaPk` is configured, governance changes, unfreeze, and policy step-ups require domain-separated ML-DSA-44 signatures (`b"bell-vault-os-v1"`). The owner can always invoke `freeze()` or disable a module immediately for rapid response.

## Plugin ABI (`VAULT_OS_ABI_VERSION = 1`)

Every plugin implements:
- `manifest(env) -> ModuleManifest`
- `on_install(env, vault: Address, config: Bytes)` (must call `vault.require_auth()`)
- `on_uninstall(env, vault: Address)` (must call `vault.require_auth()`)

Optional role entrypoints according to `kind_mask` / `granted_caps`:
- `CAP_VALIDATE_AUTH`: `validate_auth(env, vault, digest: BytesN<32>, sig_data: Bytes) -> bool`
- `CAP_PRE_EXEC_HOOK`: `pre_check(env, vault, caller, action: ActionSummary) -> PolicyVerdict`
- `CAP_POST_EXEC_HOOK`: `post_check(env, vault, caller, action: ActionSummary)`
- `CAP_EXEC_TRANSFER` / `CAP_EXEC_CALL`: invokes `vault.module_transfer` / `vault.module_execute`
- `CAP_EMERGENCY_FREEZE`: invokes `vault.module_freeze(module, reason_code)`

## Build & Verify

```powershell
# Run all workspace Rust tests (legacy bell_wallet + Vault OS + registry)
cargo test --workspace

# Build & optimize Vault OS WASMs
stellar contract build --package bell_vault_os --optimize
stellar contract build --package bell_module_registry --optimize
stellar contract build --package bell_mod_adaptive_policy --optimize
stellar contract build --package bell_mod_canary_guard --optimize

# Run JS/ESM SDK tests
node --test packages/bell-vault-os-sdk/test/vault-os-sdk.test.mjs
```

## Interoperability
- **dApps (SEP-43)**: `packages/bell-vault-os-sdk` exposes `createVaultOsWalletAdapter(provider)` wrapping `packages/bell-wallet-kit` (`BellWalletModule`).
- **Next Plugins Ready to Snap In**: Reactive Money-Pipes (`CAP_EXEC_TRANSFER | CAP_EXEC_CALL`), Optimistic AI x402 Escrow (`CAP_PRE_EXEC_HOOK | CAP_EXEC_TRANSFER`), Air-Gapped PQ Cold Signer (`CAP_VALIDATE_AUTH`), and Time-Capsule Vesting Legacy (`CAP_QUEUE_ACTION | CAP_EXEC_TRANSFER`).
