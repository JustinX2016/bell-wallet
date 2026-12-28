//! Shared constants, disjoint storage keys, PQ/owner auth helpers, reentrancy guard,
//! and events for the Bell Vault OS micro-kernel.

use bell_vault_sdk::{
    InstalledModule, PendingAction, TTL_EXTEND_TO, TTL_THRESHOLD,
};
use soroban_sdk::{contractevent, Address, Bytes, BytesN, Env, Symbol, Vec};

pub const CONTEXT: &[u8] = b"bell-vault-os-v1";
pub const SCHEMA_VERSION: u32 = 1;

// ---------- Domain-Separated Action IDs ----------

pub const ACT_SET_PQ: u32 = 1;
pub const ACT_INSTALL_MOD: u32 = 2;
pub const ACT_UNINSTALL_MOD: u32 = 3;
pub const ACT_SET_MOD_ENABLED: u32 = 4;
pub const ACT_SET_MOD_CAP: u32 = 5;
pub const ACT_SET_REGISTRY: u32 = 6;
pub const ACT_TRANSFER_PQ: u32 = 7;
pub const ACT_EXEC_PQ: u32 = 8;
pub const ACT_UNFREEZE: u32 = 9;
pub const ACT_CANCEL_PENDING: u32 = 10;
pub const ACT_PROPOSE_UPGRADE: u32 = 11;
pub const ACT_CANCEL_UPGRADE: u32 = 12;
pub const ACT_LOCK_UPGRADES: u32 = 13;
pub const ACT_ROTATE_OWNER: u32 = 14;
pub const ACT_SET_MOD_TIMELOCK: u32 = 15;
pub const ACT_CANCEL_MOD_INSTALL: u32 = 16;

// ---------- Disjoint Storage Keys ----------

#[allow(non_upper_case_globals, non_snake_case)]
pub mod DataKey {
    use soroban_sdk::Address;

    // Instance scalar keys (1..=30)
    pub const Owner: u32 = 1;
    pub const MldsaPk: u32 = 2;
    pub const Frozen: u32 = 3;
    pub const Nonce: u32 = 4;
    pub const Registry: u32 = 5;
    pub const RequireRegistry: u32 = 6;
    pub const Modules: u32 = 7;
    pub const PendingActions: u32 = 8;
    pub const NextActionId: u32 = 9;
    pub const PendingInstall: u32 = 10;
    pub const ModuleTimelock: u32 = 11;
    pub const PendingUpgrade: u32 = 12;
    pub const UpgradesLocked: u32 = 13;
    pub const SchemaVersion: u32 = 14;

    // Temporary reentrancy lock key (strictly disjoint)
    pub const InExec: u32 = 200;

    // Persistent tuple key for per-(module, generation, token) spend cap
    #[inline(always)]
    pub fn ModuleCap(module: Address, gen: u32, token: Address) -> (u32, Address, u32, Address) {
        (1, module, gen, token)
    }

    // Persistent generation key per module (bumped on uninstall so caps never revive on reinstall)
    #[inline(always)]
    pub fn ModuleGen(module: Address) -> (u32, Address) {
        (2, module)
    }
}

pub fn read_module_gen(env: &Env, module: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::ModuleGen(module.clone()))
        .unwrap_or(0u32)
}

// ---------- Events ----------

#[contractevent(topics = ["mod_inst"], data_format = "vec")]
#[derive(Clone)]
pub struct ModuleInstalled {
    pub module: Address,
    pub id: Symbol,
    pub version: u32,
    pub granted_caps: u32,
}

#[contractevent(topics = ["mod_uninst"], data_format = "vec")]
#[derive(Clone)]
pub struct ModuleUninstalled {
    pub module: Address,
    pub emergency: bool,
}

#[contractevent(topics = ["mod_toggle"], data_format = "vec")]
#[derive(Clone)]
pub struct ModuleToggled {
    pub module: Address,
    pub enabled: bool,
}

#[contractevent(topics = ["vault_frz"], data_format = "vec")]
#[derive(Clone)]
pub struct VaultFrozen {
    pub frozen: bool,
    pub reason_code: u32,
}

#[contractevent(topics = ["act_queue"], data_format = "vec")]
#[derive(Clone)]
pub struct ActionQueued {
    pub id: u64,
    pub token: Address,
    pub recipient: Address,
    pub amount: i128,
    pub execute_after: u32,
}

#[contractevent(topics = ["act_exec"], data_format = "vec")]
#[derive(Clone)]
pub struct ActionExecuted {
    pub id: u64,
    pub token: Address,
    pub recipient: Address,
    pub amount: i128,
}

#[contractevent(topics = ["act_cancel"], data_format = "single-value")]
#[derive(Clone)]
pub struct ActionCancelled {
    pub id: u64,
}

#[contractevent(topics = ["vault_tx"], data_format = "vec")]
#[derive(Clone)]
pub struct VaultTransfer {
    pub caller: Address,
    pub token: Address,
    pub recipient: Address,
    pub amount: i128,
    pub auth_tier: u32,
}

// ---------- Low-Level Instance Helpers ----------

#[inline(never)]
pub fn bump(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[inline(never)]
pub fn require_init(env: &Env) {
    if !env.storage().instance().has(&DataKey::Owner) {
        panic!("init");
    }
}

#[inline(never)]
pub fn require_not_frozen(env: &Env) {
    if is_frozen(env) {
        panic!("frozen");
    }
}

#[inline(never)]
pub fn is_frozen(env: &Env) -> bool {
    env.storage().instance().get(&DataKey::Frozen).unwrap_or(false)
}

#[inline(never)]
pub fn read_owner(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Owner).unwrap()
}

#[inline(never)]
pub fn read_u32_or(env: &Env, key: u32, def: u32) -> u32 {
    env.storage().instance().get(&key).unwrap_or(def)
}

#[inline(never)]
pub fn read_u64_or(env: &Env, key: u32, def: u64) -> u64 {
    env.storage().instance().get(&key).unwrap_or(def)
}

#[inline(never)]
pub fn read_modules(env: &Env) -> Vec<InstalledModule> {
    env.storage()
        .instance()
        .get(&DataKey::Modules)
        .unwrap_or_else(|| Vec::new(env))
}

#[inline(never)]
pub fn write_modules(env: &Env, mods: &Vec<InstalledModule>) {
    env.storage().instance().set(&DataKey::Modules, mods);
}

#[inline(never)]
pub fn read_pending_actions(env: &Env) -> Vec<PendingAction> {
    env.storage()
        .instance()
        .get(&DataKey::PendingActions)
        .unwrap_or_else(|| Vec::new(env))
}

#[inline(never)]
pub fn write_pending_actions(env: &Env, list: &Vec<PendingAction>) {
    if list.is_empty() {
        env.storage().instance().remove(&DataKey::PendingActions);
    } else {
        env.storage()
            .instance()
            .set(&DataKey::PendingActions, list);
    }
}

pub fn find_module(env: &Env, addr: &Address) -> Option<(u32, InstalledModule)> {
    let mods = read_modules(env);
    for i in 0..mods.len() {
        let m = mods.get(i).unwrap();
        if m.addr == *addr {
            return Some((i, m));
        }
    }
    None
}

// ---------- Reentrancy Lock (Temporary Storage) ----------

#[inline(never)]
pub fn enter_exec(env: &Env) {
    let tmp = env.storage().temporary();
    if tmp.get::<_, bool>(&DataKey::InExec).unwrap_or(false) {
        panic!("reentrant");
    }
    tmp.set(&DataKey::InExec, &true);
}

#[inline(never)]
pub fn exit_exec(env: &Env) {
    env.storage().temporary().remove(&DataKey::InExec);
}

// ---------- Encoding & Post-Quantum Auth Helpers ----------

#[inline(never)]
pub fn strkey_bytes(addr: &Address) -> Bytes {
    addr.to_string().to_bytes()
}

#[inline(never)]
pub fn push_u32(b: &mut Bytes, v: u32) {
    b.extend_from_slice(&v.to_be_bytes());
}

#[inline(never)]
pub fn push_i128(b: &mut Bytes, v: i128) {
    b.extend_from_slice(&v.to_be_bytes());
}

#[inline(never)]
pub fn vault_message(env: &Env, action: u32, nonce: u64, payload: &Bytes) -> Bytes {
    let mut msg = Bytes::new(env);
    msg.extend_from_slice(&env.ledger().network_id().to_array());
    msg.append(&strkey_bytes(&env.current_contract_address()));
    msg.extend_from_slice(&action.to_be_bytes());
    msg.extend_from_slice(&nonce.to_be_bytes());
    msg.append(payload);
    msg
}

#[inline(never)]
pub fn verify_pq(env: &Env, action: u32, payload: &Bytes, sig: &BytesN<2420>) {
    let pk: BytesN<1312> = env
        .storage()
        .instance()
        .get(&DataKey::MldsaPk)
        .unwrap_or_else(|| panic!("pq_off"));
    let nonce = read_u64_or(env, DataKey::Nonce, 0);
    let msg = vault_message(env, action, nonce, payload);
    env.crypto()
        .ml_dsa_44_verify(&pk, &msg, sig, &Bytes::from_slice(env, CONTEXT));
    let next = nonce.checked_add(1).unwrap_or_else(|| panic!("nonce"));
    env.storage().instance().set(&DataKey::Nonce, &next);
}

#[inline(never)]
pub fn has_pq(env: &Env) -> bool {
    env.storage().instance().has(&DataKey::MldsaPk)
}

#[inline(never)]
pub fn auth_owner_or_pq(env: &Env, action: u32, payload: &Bytes, sig_mldsa: Option<BytesN<2420>>) {
    if has_pq(env) {
        let sig = sig_mldsa.unwrap_or_else(|| panic!("pq_sig"));
        verify_pq(env, action, payload, &sig);
    } else {
        read_owner(env).require_auth();
    }
}

pub fn window_epoch(now: u32, start: u32, window: u32) -> u32 {
    if window == 0 {
        return 0;
    }
    now.saturating_sub(start) / window
}

pub fn window_start_for(now: u32, start: u32, window: u32) -> u32 {
    let ep = window_epoch(now, start, window);
    start.saturating_add(ep.saturating_mul(window))
}
