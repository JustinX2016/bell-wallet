//! Plugin lifecycle, capability enforcement, 2-phase timelocked install,
//! emergency uninstall, and Kernel-enforced per-(module, token) spend caps.

use bell_vault_sdk::{
    invoke_manifest, invoke_on_install, invoke_on_uninstall, invoke_registry_is_approved,
    InstalledModule, ModuleSpendCap, PendingModuleInstall, CAP_ALL_KNOWN, MAX_MODULES,
    TTL_EXTEND_TO, TTL_THRESHOLD, VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{Address, Bytes, BytesN, Env, Vec};

use crate::storage::{
    auth_owner_or_pq, bump, enter_exec, exit_exec, find_module, push_i128, push_u32,
    read_module_gen, read_modules, read_owner, read_pending_actions, read_u32_or,
    require_not_frozen, strkey_bytes, write_modules, write_pending_actions, DataKey,
    ModuleInstalled, ModuleToggled, ModuleUninstalled,
    ACT_CANCEL_MOD_INSTALL, ACT_INSTALL_MOD, ACT_SET_MOD_CAP, ACT_SET_MOD_ENABLED,
    ACT_UNINSTALL_MOD,
};

fn validate_and_install(env: &Env, module: Address, granted_caps: u32, config: Bytes) {
    let me = env.current_contract_address();
    if module == me {
        panic!("self_mod");
    }
    if find_module(env, &module).is_some() {
        panic!("dup_mod");
    }
    let mut mods = read_modules(env);
    if mods.len() >= MAX_MODULES {
        panic!("max_mods");
    }
    if (granted_caps & !CAP_ALL_KNOWN) != 0 {
        panic!("bad_caps");
    }
    let store = env.storage().instance();
    let req_reg: bool = store.get(&DataKey::RequireRegistry).unwrap_or(false);
    if req_reg {
        let reg: Address = store
            .get(&DataKey::Registry)
            .unwrap_or_else(|| panic!("no_registry"));
        if !invoke_registry_is_approved(env, &reg, &module) {
            panic!("not_registered");
        }
    }
    let manifest = invoke_manifest(env, &module);
    if manifest.abi_version != VAULT_OS_ABI_VERSION {
        panic!("abi");
    }
    if (granted_caps & !manifest.requested_caps) != 0 {
        panic!("overgrant");
    }

    enter_exec(env);
    invoke_on_install(env, &module, &me, &config);
    exit_exec(env);

    mods.push_back(InstalledModule {
        addr: module.clone(),
        id: manifest.id.clone(),
        version: manifest.version,
        kind_mask: manifest.kind_mask,
        granted_caps,
        enabled: true,
        installed_at: env.ledger().sequence(),
    });
    write_modules(env, &mods);
    bump(env);
    ModuleInstalled {
        module,
        id: manifest.id,
        version: manifest.version,
        granted_caps,
    }
    .publish(env);
}

fn install_payload(module: &Address, granted_caps: u32, config: &Bytes) -> Bytes {
    let mut p = strkey_bytes(module);
    push_u32(&mut p, granted_caps);
    p.append(config);
    p
}

pub fn install_module(
    env: &Env,
    module: Address,
    granted_caps: u32,
    config: Bytes,
    sig_mldsa: Option<BytesN<2420>>,
) {
    require_not_frozen(env);
    let has_pq = env.storage().instance().has(&DataKey::MldsaPk);
    if !has_pq && read_u32_or(env, DataKey::ModuleTimelock, 0) > 0 {
        panic!("use_propose");
    }
    let p = install_payload(&module, granted_caps, &config);
    auth_owner_or_pq(env, ACT_INSTALL_MOD, &p, sig_mldsa);
    validate_and_install(env, module, granted_caps, config);
}

pub fn propose_module_install(
    env: &Env,
    module: Address,
    granted_caps: u32,
    config: Bytes,
    sig_mldsa: Option<BytesN<2420>>,
) -> u32 {
    require_not_frozen(env);
    let p = install_payload(&module, granted_caps, &config);
    auth_owner_or_pq(env, ACT_INSTALL_MOD, &p, sig_mldsa);
    if module == env.current_contract_address() {
        panic!("self_mod");
    }
    if find_module(env, &module).is_some() {
        panic!("dup_mod");
    }
    if (granted_caps & !CAP_ALL_KNOWN) != 0 {
        panic!("bad_caps");
    }
    let now = env.ledger().sequence();
    let tl = read_u32_or(env, DataKey::ModuleTimelock, 0);
    let execute_after = now.saturating_add(tl);
    env.storage().instance().set(
        &DataKey::PendingInstall,
        &PendingModuleInstall {
            module,
            granted_caps,
            config,
            proposed_at: now,
            execute_after,
        },
    );
    bump(env);
    execute_after
}

pub fn cancel_module_install(env: &Env, sig_mldsa: Option<BytesN<2420>>) {
    let store = env.storage().instance();
    if !store.has(&DataKey::PendingInstall) {
        panic!("no_pending_mod");
    }
    if sig_mldsa.is_some() {
        auth_owner_or_pq(env, ACT_CANCEL_MOD_INSTALL, &Bytes::new(env), sig_mldsa);
    } else {
        read_owner(env).require_auth();
    }
    store.remove(&DataKey::PendingInstall);
    bump(env);
}

pub fn execute_module_install(env: &Env) {
    require_not_frozen(env);
    let store = env.storage().instance();
    let pi: PendingModuleInstall = store
        .get(&DataKey::PendingInstall)
        .unwrap_or_else(|| panic!("no_pending_mod"));
    if env.ledger().sequence() < pi.execute_after {
        panic!("timelock");
    }
    store.remove(&DataKey::PendingInstall);
    validate_and_install(env, pi.module, pi.granted_caps, pi.config);
}

pub fn set_module_enabled(
    env: &Env,
    module: Address,
    enabled: bool,
    sig_mldsa: Option<BytesN<2420>>,
) {
    require_not_frozen(env);
    let mut p = strkey_bytes(&module);
    p.extend_from_slice(&[if enabled { 1u8 } else { 0u8 }]);
    // Require PQ whenever PQ shield is armed so classical key cannot silently disable policies/guardians.
    auth_owner_or_pq(env, ACT_SET_MOD_ENABLED, &p, sig_mldsa);
    let (idx, mut m) = find_module(env, &module).unwrap_or_else(|| panic!("no_mod"));
    m.enabled = enabled;
    let mut mods = read_modules(env);
    mods.set(idx, m);
    write_modules(env, &mods);
    bump(env);
    ModuleToggled { module, enabled }.publish(env);
}

pub fn uninstall_module(
    env: &Env,
    module: Address,
    emergency: bool,
    sig_mldsa: Option<BytesN<2420>>,
) {
    if !emergency {
        require_not_frozen(env);
    }
    let mut p = strkey_bytes(&module);
    p.extend_from_slice(&[if emergency { 1u8 } else { 0u8 }]);
    auth_owner_or_pq(env, ACT_UNINSTALL_MOD, &p, sig_mldsa);
    let (idx, _) = find_module(env, &module).unwrap_or_else(|| panic!("no_mod"));
    let mut mods = read_modules(env);
    mods.remove(idx);
    write_modules(env, &mods);
    // Bump generation so reinstalling this module never inherits stale ModuleSpendCap entries (M-06).
    let next_gen = read_module_gen(env, &module).wrapping_add(1);
    let gkey = DataKey::ModuleGen(module.clone());
    let ps = env.storage().persistent();
    ps.set(&gkey, &next_gen);
    ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    // VOS-01: Purge any delayed PendingActions queued by the removed module.
    let pending = read_pending_actions(env);
    if !pending.is_empty() {
        let mut kept = Vec::new(env);
        for i in 0..pending.len() {
            let p = pending.get(i).unwrap();
            if p.initiated_by != module {
                kept.push_back(p);
            }
        }
        if kept.len() != pending.len() {
            write_pending_actions(env, &kept);
        }
    }
    if !emergency {
        let me = env.current_contract_address();
        enter_exec(env);
        invoke_on_uninstall(env, &module, &me);
        exit_exec(env);
    }
    bump(env);
    ModuleUninstalled { module, emergency }.publish(env);
}

pub fn set_module_spend_cap(
    env: &Env,
    module: Address,
    token: Address,
    limit: i128,
    window_ledgers: u32,
    sig_mldsa: Option<BytesN<2420>>,
) {
    require_not_frozen(env);
    if limit < 0 || (limit > 0 && window_ledgers == 0) {
        panic!("cap_cfg");
    }
    let mut p = strkey_bytes(&module);
    p.append(&strkey_bytes(&token));
    push_i128(&mut p, limit);
    push_u32(&mut p, window_ledgers);
    auth_owner_or_pq(env, ACT_SET_MOD_CAP, &p, sig_mldsa);
    if find_module(env, &module).is_none() {
        panic!("no_mod");
    }
    let gen = read_module_gen(env, &module);
    let key = DataKey::ModuleCap(module, gen, token);
    let ps = env.storage().persistent();
    if limit == 0 {
        ps.remove(&key);
    } else {
        ps.set(
            &key,
            &ModuleSpendCap {
                limit,
                window_ledgers,
                window_start: env.ledger().sequence(),
                spent: 0,
            },
        );
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
    bump(env);
}

pub fn get_module(env: &Env, module: Address) -> Option<InstalledModule> {
    find_module(env, &module).map(|(_, m)| m)
}

pub fn list_modules(env: &Env) -> Vec<InstalledModule> {
    read_modules(env)
}

pub fn get_module_spend_cap(env: &Env, module: Address, token: Address) -> Option<ModuleSpendCap> {
    let gen = read_module_gen(env, &module);
    env.storage()
        .persistent()
        .get(&DataKey::ModuleCap(module, gen, token))
}

pub fn get_pending_install(env: &Env) -> Option<PendingModuleInstall> {
    env.storage().instance().get(&DataKey::PendingInstall)
}
