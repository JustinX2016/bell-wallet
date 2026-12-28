//! Self-sovereign timelocked WASM upgrade flow (zero admin god-key, monotonic schema, permanent lock).

use soroban_sdk::{Bytes, BytesN, Env};

use crate::storage::{
    auth_owner_or_pq, bump, inst_del, inst_has, push_u32, read_u32_or, require_init,
    require_not_frozen, set_bool, set_u32, DataKey, PendingUpgrade, ACT_CANCEL_UPGRADE,
    ACT_LOCK_UPGRADES, ACT_PROPOSE_UPGRADE, CONTRACT_SCHEMA_VERSION, MIN_UPGRADE_TIMELOCK,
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

pub fn propose_upgrade(
    env: &Env,
    new_wasm_hash: BytesN<32>,
    target_schema: u32,
    sig_mldsa: Option<BytesN<2420>>,
) {
    require_init(env);
    require_not_frozen(env);
    let mut p = Bytes::new(env);
    p.extend_from_slice(&new_wasm_hash.to_array());
    push_u32(&mut p, target_schema);
    auth_owner_or_pq(env, ACT_PROPOSE_UPGRADE, &p, sig_mldsa);
    apply_propose_upgrade(env, new_wasm_hash, target_schema);
}

pub fn cancel_upgrade(env: &Env, sig_mldsa: Option<BytesN<2420>>) {
    require_init(env);
    if !inst_has(env, DataKey::PendingUpgrade) {
        panic!("no_upgrade");
    }
    auth_owner_or_pq(env, ACT_CANCEL_UPGRADE, &Bytes::new(env), sig_mldsa);
    inst_del(env, DataKey::PendingUpgrade);
    bump(env);
}

pub fn execute_upgrade(env: &Env) {
    require_init(env);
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

pub fn lock_upgrades_permanently(env: &Env, sig_mldsa: Option<BytesN<2420>>) {
    require_init(env);
    require_not_frozen(env);
    auth_owner_or_pq(env, ACT_LOCK_UPGRADES, &Bytes::new(env), sig_mldsa);
    set_bool(env, DataKey::UpgradesLocked, true);
    inst_del(env, DataKey::PendingUpgrade);
    bump(env);
}

pub fn parse_upgrade_payload(env: &Env, payload: &Bytes) -> (BytesN<32>, u32) {
    if payload.len() != 36 {
        panic!("payload");
    }
    let mut h = [0u8; 32];
    payload.slice(0..32).copy_into_slice(&mut h);
    let mut s = [0u8; 4];
    payload.slice(32..36).copy_into_slice(&mut s);
    (BytesN::from_array(env, &h), u32::from_be_bytes(s))
}
