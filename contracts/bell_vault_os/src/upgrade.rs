//! Self-sovereign timelocked WASM upgrades (monotonic schema, zero admin god-key,
//! optional permanent lock).

use bell_vault_sdk::{PendingUpgrade, MIN_UPGRADE_TIMELOCK};
use soroban_sdk::{Bytes, BytesN, ContractExecutable, Env};

use crate::storage::{
    auth_owner_or_pq, bump, push_u32, read_u32_or, require_not_frozen, DataKey,
    ACT_CANCEL_UPGRADE, ACT_LOCK_UPGRADES, ACT_PROPOSE_UPGRADE, SCHEMA_VERSION,
};

pub fn propose_upgrade(
    env: &Env,
    new_wasm_hash: BytesN<32>,
    target_schema: u32,
    sig_mldsa: Option<BytesN<2420>>,
) -> u32 {
    require_not_frozen(env);
    let store = env.storage().instance();
    if store.get::<_, bool>(&DataKey::UpgradesLocked).unwrap_or(false) {
        panic!("locked");
    }
    let cur = read_u32_or(env, DataKey::SchemaVersion, SCHEMA_VERSION);
    if target_schema <= cur {
        panic!("schema");
    }
    let mut p = Bytes::new(env);
    p.extend_from_slice(&new_wasm_hash.to_array());
    push_u32(&mut p, target_schema);
    auth_owner_or_pq(env, ACT_PROPOSE_UPGRADE, &p, sig_mldsa);
    let now = env.ledger().sequence();
    let execute_after = now.saturating_add(MIN_UPGRADE_TIMELOCK);
    store.set(
        &DataKey::PendingUpgrade,
        &PendingUpgrade {
            new_wasm_hash,
            target_schema,
            proposed_at: now,
            execute_after,
        },
    );
    bump(env);
    execute_after
}

pub fn cancel_upgrade(env: &Env, sig_mldsa: Option<BytesN<2420>>) {
    let store = env.storage().instance();
    if !store.has(&DataKey::PendingUpgrade) {
        panic!("no_upgrade");
    }
    auth_owner_or_pq(env, ACT_CANCEL_UPGRADE, &Bytes::new(env), sig_mldsa);
    store.remove(&DataKey::PendingUpgrade);
    bump(env);
}

pub fn execute_upgrade(env: &Env) {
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
    store.remove(&DataKey::PendingUpgrade);
    store.set(&DataKey::SchemaVersion, &pu.target_schema);
    bump(env);
    env.deployer()
        .update_current_contract(ContractExecutable::Wasm(pu.new_wasm_hash));
}

pub fn lock_upgrades_permanently(env: &Env, sig_mldsa: Option<BytesN<2420>>) {
    require_not_frozen(env);
    auth_owner_or_pq(env, ACT_LOCK_UPGRADES, &Bytes::new(env), sig_mldsa);
    let store = env.storage().instance();
    store.set(&DataKey::UpgradesLocked, &true);
    store.remove(&DataKey::PendingUpgrade);
    bump(env);
}

pub fn get_pending_upgrade(env: &Env) -> Option<PendingUpgrade> {
    env.storage().instance().get(&DataKey::PendingUpgrade)
}
