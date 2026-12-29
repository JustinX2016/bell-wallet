//! Bell Vault OS v1.0 — Canonical `no_std` ABI crate shared by the kernel,
//! module registry, and all plugin contracts.

#![no_std]

use soroban_sdk::{
    contracterror, contracttype, vec, Address, Bytes, BytesN, Env, IntoVal, Symbol, Val, Vec,
};

// ---------- Version & Kernel Limits ----------

pub const VAULT_OS_ABI_VERSION: u32 = 1;
pub const MAX_MODULES: u32 = 12;
pub const MAX_PENDING_ACTIONS: u32 = 8;
pub const DAY_LEDGERS: u32 = 17_280;
pub const MIN_MODULE_TIMELOCK: u32 = 17_280;
pub const MIN_UPGRADE_TIMELOCK: u32 = 34_560;
pub const TTL_THRESHOLD: u32 = 30 * DAY_LEDGERS;
pub const TTL_EXTEND_TO: u32 = 120 * DAY_LEDGERS;

// ---------- Module Kind Bitmask ----------

pub const MODULE_KIND_VALIDATOR: u32 = 1 << 0;
pub const MODULE_KIND_POLICY_HOOK: u32 = 1 << 1;
pub const MODULE_KIND_EXECUTOR: u32 = 1 << 2;
pub const MODULE_KIND_GUARDIAN: u32 = 1 << 3;

// ---------- Least-Privilege Capability Bitmask ----------

pub const CAP_VALIDATE_AUTH: u32 = 1 << 0;
pub const CAP_PRE_EXEC_HOOK: u32 = 1 << 1;
pub const CAP_POST_EXEC_HOOK: u32 = 1 << 2;
pub const CAP_EXEC_TRANSFER: u32 = 1 << 3;
pub const CAP_EXEC_CALL: u32 = 1 << 4;
pub const CAP_EMERGENCY_FREEZE: u32 = 1 << 5;
pub const CAP_QUEUE_ACTION: u32 = 1 << 6;
pub const CAP_RECOVERY: u32 = 1 << 7;
pub const CAP_ALL_KNOWN: u32 = (1 << 8) - 1;

// ---------- Auth Tiers (higher = stronger) ----------

pub const AUTH_TIER_MODULE: u32 = 1;
pub const AUTH_TIER_OWNER: u32 = 2;
pub const AUTH_TIER_PASSKEY: u32 = 3;
pub const AUTH_TIER_PQ: u32 = 4;

// ---------- Action Kinds ----------

pub const ACTION_TRANSFER: u32 = 1;
pub const ACTION_CALL: u32 = 2;
pub const ACTION_AUTH_TRANSFER: u32 = 3;

// ---------- Registry Audit Tiers ----------

pub const AUDIT_COMMUNITY: u32 = 0;
pub const AUDIT_VERIFIED: u32 = 1;
pub const AUDIT_AUDITED: u32 = 2;
pub const AUDIT_REVOKED: u32 = 3;

// ---------- Canonical Types ----------

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ModuleManifest {
    pub abi_version: u32,
    pub id: Symbol,
    pub version: u32,
    pub kind_mask: u32,
    pub requested_caps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InstalledModule {
    pub addr: Address,
    pub id: Symbol,
    pub version: u32,
    pub kind_mask: u32,
    pub granted_caps: u32,
    pub enabled: bool,
    pub installed_at: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ModuleSpendCap {
    pub limit: i128,
    pub window_ledgers: u32,
    pub window_start: u32,
    pub spent: i128,
}

/// ERC-7579-style generic call envelope. Contains `Vec<Val>`, so intentionally
/// derives only `Clone, Debug` (not `Eq`/`PartialEq`).
#[contracttype]
#[derive(Clone, Debug)]
pub struct Execution {
    pub target: Address,
    pub fn_name: Symbol,
    pub args: Vec<Val>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ActionSummary {
    pub kind: u32,
    pub target: Address,
    pub fn_name: Symbol,
    pub token: Option<Address>,
    pub recipient: Option<Address>,
    pub amount: i128,
    pub auth_tier: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PolicyVerdict {
    Allow,
    RequireDelay(u32),
    RequireStepUp(u32),
    Deny(u32),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingAction {
    pub id: u64,
    pub token: Address,
    pub recipient: Address,
    pub amount: i128,
    pub queued_at: u32,
    pub execute_after: u32,
    pub initiated_by: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingModuleInstall {
    pub module: Address,
    pub granted_caps: u32,
    pub config: Bytes,
    pub proposed_at: u32,
    pub execute_after: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingUpgrade {
    pub new_wasm_hash: BytesN<32>,
    pub target_schema: u32,
    pub proposed_at: u32,
    pub execute_after: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RegistryEntry {
    pub module: Address,
    pub id: Symbol,
    pub version: u32,
    pub kind_mask: u32,
    pub requested_caps: u32,
    pub wasm_hash: BytesN<32>,
    pub audit_tier: u32,
    pub author: Address,
    pub metadata_uri: Bytes,
    pub registered_at: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultOsStatus {
    pub schema_version: u32,
    pub owner: Address,
    pub frozen: bool,
    pub pq_enabled: bool,
    pub nonce: u64,
    pub module_count: u32,
    pub pending_action_count: u32,
    pub registry: Option<Address>,
    pub require_registry: bool,
    pub upgrades_locked: bool,
    pub module_timelock: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum VaultAuthSig {
    Mldsa(BytesN<2420>),
    Validator(Address, Bytes),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultAuthError {
    NotInitialized = 1,
    VaultFrozen = 2,
    SelfCallForbidden = 3,
    UnsupportedContext = 4,
    MldsaNotEnabled = 5,
    ValidatorNotInstalled = 6,
    ValidatorRejected = 7,
    PolicyDenied = 8,
    StepUpRequired = 9,
    ReservedBalance = 10,
}

// ---------- Cross-Contract Invocation Helpers ----------

pub fn invoke_manifest(env: &Env, module: &Address) -> ModuleManifest {
    env.invoke_contract(module, &Symbol::new(env, "manifest"), vec![env])
}

pub fn invoke_on_install(env: &Env, module: &Address, vault: &Address, config: &Bytes) {
    env.invoke_contract::<()>(
        module,
        &Symbol::new(env, "on_install"),
        vec![env, vault.into_val(env), config.into_val(env)],
    );
}

pub fn invoke_on_uninstall(env: &Env, module: &Address, vault: &Address) {
    env.invoke_contract::<()>(
        module,
        &Symbol::new(env, "on_uninstall"),
        vec![env, vault.into_val(env)],
    );
}

pub fn invoke_validate_auth(
    env: &Env,
    module: &Address,
    vault: &Address,
    digest: &BytesN<32>,
    sig_data: &Bytes,
) -> bool {
    env.invoke_contract(
        module,
        &Symbol::new(env, "validate_auth"),
        vec![
            env,
            vault.into_val(env),
            digest.into_val(env),
            sig_data.into_val(env),
        ],
    )
}

pub fn invoke_pre_check(
    env: &Env,
    module: &Address,
    vault: &Address,
    caller: &Address,
    action: &ActionSummary,
) -> PolicyVerdict {
    env.invoke_contract(
        module,
        &Symbol::new(env, "pre_check"),
        vec![
            env,
            vault.into_val(env),
            caller.into_val(env),
            action.into_val(env),
        ],
    )
}

pub fn invoke_post_check(
    env: &Env,
    module: &Address,
    vault: &Address,
    caller: &Address,
    action: &ActionSummary,
) {
    env.invoke_contract::<()>(
        module,
        &Symbol::new(env, "post_check"),
        vec![
            env,
            vault.into_val(env),
            caller.into_val(env),
            action.into_val(env),
        ],
    );
}

pub fn invoke_registry_is_approved(env: &Env, registry: &Address, module: &Address) -> bool {
    env.invoke_contract(
        registry,
        &Symbol::new(env, "is_approved"),
        vec![env, module.into_val(env)],
    )
}

pub fn invoke_module_freeze(env: &Env, vault: &Address, module: &Address, reason_code: u32) {
    env.invoke_contract::<()>(
        vault,
        &Symbol::new(env, "module_freeze"),
        vec![env, module.into_val(env), reason_code.into_val(env)],
    );
}

pub fn invoke_module_rotate_owner(
    env: &Env,
    vault: &Address,
    module: &Address,
    new_owner: &Address,
) {
    env.invoke_contract::<()>(
        vault,
        &Symbol::new(env, "module_rotate_owner"),
        vec![env, module.into_val(env), new_owner.into_val(env)],
    );
}

pub fn invoke_module_unfreeze(env: &Env, vault: &Address, module: &Address) {
    env.invoke_contract::<()>(
        vault,
        &Symbol::new(env, "module_unfreeze"),
        vec![env, module.into_val(env)],
    );
}

pub fn invoke_module_reset_pq(env: &Env, vault: &Address, module: &Address) {
    env.invoke_contract::<()>(
        vault,
        &Symbol::new(env, "module_reset_pq"),
        vec![env, module.into_val(env)],
    );
}
