# Bell Vault OS v1.0 — Modular Smart-Account Architecture

Bell Vault OS decouples Bell Wallet's monolithic smart-contract vault (`contracts/bell_wallet`, `63,999 B / 64,000 B` Soroban ceiling) into a lean, auditable **micro-kernel** plus independently upgradable **multi-tenant plugin contracts**.

> Existing `v4.7.0` `bell_wallet` remains untouched and backward-compatible. Bell Vault OS ships alongside it as the extensible foundation for Adaptive Security Gravity, Canary Honeypots, Reactive Money-Pipes, Optimistic AI Escrows, and community plugins.

## Architecture Overview

```text
+-------------------------------------------------------------------+
|                   Apps / dApps / AI Agents (x402)                 |
|      packages/bell-wallet-kit (SEP-43)  |  bell-vault-os-sdk      |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|               bell_vault_os (Micro-Kernel, 31,825 B)              |
|  - Owner + ML-DSA-44 Post-Quantum Root Auth                       |
|  - CustomAccountInterface (__check_auth)                          |
|  - Module Registry Hook & Capability Bitmask Enforcer             |
|  - Temporary-Storage Reentrancy Lock (InExec)                     |
|  - Kernel-Enforced Per-(Module, Token) Rolling Spend Caps         |
|  - PendingAction Delay Queue & Balance Reservation Guard          |
|  - 2-Phase Timelocked Module Install + Emergency Uninstall        |
|  - Self-Sovereign Timelocked WASM Upgrade + Permanent Lock        |
+-----+------------------+--------------------+---------------------+
      |                  |                    |
      v                  v                    v
+------------+  +------------------+  +------------------+
| Module     |  | Policy Hook      |  | Guardian Plugin  |
| Registry   |  | adaptive_policy  |  | canary_guard     |
| (5,329 B)  |  | (6,130 B)        |  | (3,337 B)        |
+------------+  +------------------+  +------------------+
```

## Workspace Crates & Verified WASM Sizes

| Crate | Role | Optimized WASM | Testnet Contract ID |
|---|---|---:|---|
| `contracts/bell_vault_sdk` | Canonical `#![no_std]` ABI types, capability bitmasks, invoke helpers | `rlib` | — |
| `contracts/bell_vault_os` | Smart-account micro-kernel & `__check_auth` router | **31,825 B** | `CBDWC5FDHXTFRCU2D2ZBT56KNWPUFYLJUFN2GOLY3B3MF6EGCCTYUU53` |
| `contracts/bell_module_registry` | On-chain manifest check, audit tiers, revocation directory | **5,329 B** | `CA3QG4GWFWT4DNB3PMQDDKUHJ73OZWCQMZ4ALYTHEX4YIR5TF72RTZ4E` |
| `contracts/bell_mod_adaptive_policy` | Reference multi-tenant Adaptive Security Gravity plugin | **6,130 B** | `CCH2USUZF2SCWZUNHNFXIDQUCHQKCMIHQN47SUOXWCRWPR2F7KP5PF5P` |
| `contracts/bell_mod_canary_guard` | Reference multi-tenant Canary Honeypot guardian plugin | **3,337 B** | `CACY4O23CNUWFA6JEEGT2QGXEMYZU7VDDHVZWB4NM2LIDQBBDLWZ3VTZ` |
| `contracts/bell_mod_agent_escrow` | ATP v2: Optimistic AI x402 Escrow, Merchant Bond (20% slash), Dual-Agent Consensus, kill-switch | **17,588 B** | `CAKZCBEW2ZBBIICU3RQU2ABNHNVBWMWQVOCS7ENVLFOGFRQRHURKD7ZC` (v1: `CCLFWJ…CVAJI`) |
| `contracts/bell_mod_passkey_validator` | WebAuthn P-256 (`0x02`, strict JSON + `signCount`) & Raw P-256 (`0x01`) validator | **7,921 B** | `CCZPCMHFYKE564OAYJPUOLZFXAEU3AJPEAF4KU22OQAP4U5F4EXLUPGY` |
| `contracts/bell_mod_velocity_guard` | Rolling-window TX-count & volume micro-drain guard (`pre_check` + `post_check`) | **6,660 B** | `CD7DPXXCLKVLZYFDZCCFCTYN7C7T2TMDSK7SRYK4YU67DUPZURBOEBP7` |
| `contracts/bell_mod_gas_sponsor` | Gasless USDC/token paymaster reimbursement (replay-safe nonce + Kernel spend cap) | **5,820 B** | `CANARXBY3RW6JJUQFWE2TEX5D26QKJDOI5K3B7CW66MDWCNKN7TN4OJ7` |
| `contracts/bell_mod_money_pipes` | Reactive Money-Pipes (permissionless recurring transfers, capped keeper tip ≤5%) | **7,940 B** | `CBFJH2AUVAQHC4AKFWUUZ77ZHPVVR42FWUT56DRJRSCSDZX6UOX5VS5Z` |
| `contracts/bell_mod_social_recovery` | Social Recovery (M-of-N guardian quorum, timelock, single-use digest, instant freeze) | **9,593 B** | `CAJW6QQ6IMIY263BQKMQ5X2XRQE7BSD2BNLPXULWPBZOFRORTUOAK3ZX` |

Plugin sandbox instances (live Testnet):
- Round 1 (`velocity` + `passkey` + `x402escrow v1` dispute refund): `CA2UPBMLRRGJ56AOQSXLJGYPHMG3J24PR7U6WUAUUIAAVQWCWUUNAUWY`
- Package A + B (`x402escrow v2` bond slash 24M stroops + `gassponsor v1`): `CBJ5K3G67GK7WUIGH47CV6M5Z4RPHTGPKJ6XCZGVQQLQAWCKO5YN7T27`
- Package C (`moneypipes` keeper run + `socialrec` 2-of-3 quorum & freeze): `CABXJ4XZMMI4YBMAGZPITKDQRKXX5RRAHW5D7KTHQNZR4DX5KN4SDDYP`

Companion Client Tools:
- **Vault OS Plugin Store** (`web/plugins/`, reads live `BellModuleRegistry` with 9 audited modules).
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
