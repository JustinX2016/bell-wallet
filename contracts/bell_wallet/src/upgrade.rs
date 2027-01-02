//! Self-sovereign timelocked WASM upgrade flow (zero admin god-key, monotonic schema, permanent lock).

use soroban_sdk::{Bytes, BytesN, Env};

use crate::storage::{
    bump, inst_del, inst_has, read_bytes32, read_u32_be, read_u32_or, require_not_frozen,
    set_bool, set_u32, DataKey, PendingUpgrade, CONTRACT_SCHEMA_VERSION, MIN_UPGRADE_TIMELOCK,
};

pub fn apply_propose_upgrade(env: &Env, new_wasm_hash: BytesN<32>, target_schema: u32) {
    let store = env.storage().instance();
    if store.get::<_, bool>(&DataKey::UpgradesLocked).unwrap_or(false) {
        panic!("locked");
    }
    let cur = read_u32_or(env, &DataKey::SchemaVersion, CONTRACT_SCHEMA_VERSION);
    if target_schema <= cur {
        panic!("schema");
    }
    let now = env.ledger().sequence();
    let pu = PendingUpgrade {
        new_wasm_hash,
        target_schema,
        proposed_at: now,
        execute_after: now.saturating_add(MIN_UPGRADE_TIMELOCK),
    };
    store.set(&DataKey::PendingUpgrade, &pu);
    bump(env);
}

pub fn apply_cancel_upgrade(env: &Env) {
    if !inst_has(env, DataKey::PendingUpgrade) {
        panic!("no_upgrade");
    }
    inst_del(env, DataKey::PendingUpgrade);
    bump(env);
}

pub fn execute_upgrade(env: &Env) {
    crate::storage::require_init(env);
    require_not_frozen(env);
    let store = env.storage().instance();
    if store.get::<_, bool>(&DataKey::UpgradesLocked).unwrap_or(false) {
        panic!("locked");
    }
    let pu: PendingUpgrade = store
        .get(&DataKey::PendingUpgrade)
        .unwrap_or_else(|| panic!("no_upgrade"));
    if env.ledger().sequence() < pu.execute_after {
        panic!("timelock");
    }
    inst_del(env, DataKey::PendingUpgrade);
    set_u32(env, DataKey::SchemaVersion, pu.target_schema);
    bump(env);
    env.deployer()
        .update_current_contract(soroban_sdk::ContractExecutable::Wasm(pu.new_wasm_hash));
}

pub fn apply_lock_upgrades(env: &Env) {
    set_bool(env, DataKey::UpgradesLocked, true);
    inst_del(env, DataKey::PendingUpgrade);
    bump(env);
}

pub fn parse_upgrade_payload(env: &Env, payload: &Bytes) -> (BytesN<32>, u32) {
    if payload.len() != 36 {
        panic!("payload");
    }
    (read_bytes32(env, payload, 0), read_u32_be(payload, 32))
}
