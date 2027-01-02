//! Bell Vault OS v1.0 — Modular Smart-Account Micro-Kernel on Stellar Soroban.

#![cfg_attr(not(test), no_std)]

mod exec;
mod modules;
mod storage;
mod upgrade;

use bell_vault_sdk::{
    invoke_pre_check, invoke_validate_auth, ActionSummary, Execution, InstalledModule,
    ModuleSpendCap, PendingAction, PendingModuleInstall, PendingUpgrade, PolicyVerdict,
    VaultAuthError, VaultAuthSig, VaultOsStatus, ACTION_AUTH_TRANSFER, AUTH_TIER_PASSKEY,
    AUTH_TIER_PQ, CAP_POST_EXEC_HOOK, CAP_PRE_EXEC_HOOK, CAP_VALIDATE_AUTH, MIN_MODULE_TIMELOCK,
};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl,
    crypto::Hash,
    token, Address, Bytes, BytesN, Env, Map, Val, Vec,
};

use crate::storage::{
    auth_owner_or_pq, bump, enter_exec, exit_exec, find_module, is_frozen, push_u32, read_modules,
    read_owner, read_pending_actions, read_u32_or, read_u64_or, require_init, require_not_frozen,
    strkey_bytes, DataKey, VaultFrozen, ACT_ROTATE_OWNER, ACT_SET_MOD_TIMELOCK, ACT_SET_PQ,
    ACT_SET_REGISTRY, ACT_UNFREEZE, CONTEXT, SCHEMA_VERSION,
};

#[contract]
pub struct BellVaultOs;

#[contractimpl]
impl BellVaultOs {
    pub fn init(
        env: Env,
        owner: Address,
        mldsa_pk: Option<BytesN<1312>>,
        registry: Option<Address>,
        require_registry: bool,
    ) {
        let store = env.storage().instance();
        if store.has(&DataKey::Owner) {
            panic!("init");
        }
        if owner == env.current_contract_address() {
            panic!("self_owner");
        }
        owner.require_auth();
        if require_registry && registry.is_none() {
            panic!("no_registry");
        }
        store.set(&DataKey::Owner, &owner);
        if let Some(pk) = mldsa_pk {
            store.set(&DataKey::MldsaPk, &pk);
        }
        if let Some(reg) = registry {
            store.set(&DataKey::Registry, &reg);
        }
        store.set(&DataKey::RequireRegistry, &require_registry);
        store.set(&DataKey::Frozen, &false);
        store.set(&DataKey::Nonce, &0u64);
        store.set(&DataKey::NextActionId, &1u64);
        store.set(&DataKey::Modules, &Vec::<InstalledModule>::new(&env));
        store.set(&DataKey::ModuleTimelock, &0u32);
        store.set(&DataKey::UpgradesLocked, &false);
        store.set(&DataKey::SchemaVersion, &SCHEMA_VERSION);
        bump(&env);
    }

    pub fn extend(env: Env) {
        require_init(&env);
        bump(&env);
    }

    pub fn status(env: Env) -> VaultOsStatus {
        require_init(&env);
        let store = env.storage().instance();
        VaultOsStatus {
            schema_version: read_u32_or(&env, DataKey::SchemaVersion, SCHEMA_VERSION),
            owner: read_owner(&env),
            frozen: is_frozen(&env),
            pq_enabled: store.has(&DataKey::MldsaPk),
            nonce: read_u64_or(&env, DataKey::Nonce, 0),
            module_count: read_modules(&env).len(),
            pending_action_count: read_pending_actions(&env).len(),
            registry: store.get(&DataKey::Registry),
            require_registry: store.get(&DataKey::RequireRegistry).unwrap_or(false),
            upgrades_locked: store.get(&DataKey::UpgradesLocked).unwrap_or(false),
            module_timelock: read_u32_or(&env, DataKey::ModuleTimelock, 0),
        }
    }

    pub fn deposit(env: Env, from: Address, token_addr: Address, amount: i128) {
        require_init(&env);
        from.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        token::TokenClient::new(&env, &token_addr).transfer(
            &from,
            &env.current_contract_address(),
            &amount,
        );
        bump(&env);
    }

    // ---------- Core Governance & Emergency Controls ----------

    pub fn set_mldsa_pk(
        env: Env,
        new_pk: BytesN<1312>,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        require_init(&env);
        require_not_frozen(&env);
        let p = Bytes::from_slice(&env, &new_pk.to_array());
        auth_owner_or_pq(&env, ACT_SET_PQ, &p, sig_mldsa);
        env.storage().instance().set(&DataKey::MldsaPk, &new_pk);
        bump(&env);
    }

    pub fn rotate_owner(env: Env, new_owner: Address, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        require_not_frozen(&env);
        if new_owner == env.current_contract_address() {
            panic!("self_owner");
        }
        let p = strkey_bytes(&new_owner);
        auth_owner_or_pq(&env, ACT_ROTATE_OWNER, &p, sig_mldsa);
        let store = env.storage().instance();
        store.set(&DataKey::Owner, &new_owner);
        store.remove(&DataKey::PendingActions);
        store.remove(&DataKey::PendingInstall);
        store.remove(&DataKey::PendingUpgrade);
        bump(&env);
    }

    pub fn set_registry(
        env: Env,
        registry: Option<Address>,
        require_registry: bool,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        require_init(&env);
        require_not_frozen(&env);
        if require_registry && registry.is_none() {
            panic!("no_registry");
        }
        let mut p = match &registry {
            Some(r) => strkey_bytes(r),
            None => Bytes::new(&env),
        };
        p.extend_from_slice(&[if require_registry { 1u8 } else { 0u8 }]);
        auth_owner_or_pq(&env, ACT_SET_REGISTRY, &p, sig_mldsa);
        let store = env.storage().instance();
        match registry {
            Some(r) => store.set(&DataKey::Registry, &r),
            None => store.remove(&DataKey::Registry),
        }
        store.set(&DataKey::RequireRegistry, &require_registry);
        bump(&env);
    }

    pub fn set_module_timelock(env: Env, timelock: u32, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        require_not_frozen(&env);
        if timelock != 0 && timelock < MIN_MODULE_TIMELOCK {
            panic!("timelock");
        }
        let cur = read_u32_or(&env, DataKey::ModuleTimelock, 0);
        if cur > 0 && timelock < cur && sig_mldsa.is_none() {
            panic!("timelock_pq");
        }
        let mut p = Bytes::new(&env);
        push_u32(&mut p, timelock);
        auth_owner_or_pq(&env, ACT_SET_MOD_TIMELOCK, &p, sig_mldsa);
        env.storage()
            .instance()
            .set(&DataKey::ModuleTimelock, &timelock);
        bump(&env);
    }

    pub fn freeze(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        let store = env.storage().instance();
        store.set(&DataKey::Frozen, &true);
        store.remove(&DataKey::PendingActions);
        store.remove(&DataKey::PendingInstall);
        store.remove(&DataKey::PendingUpgrade);
        bump(&env);
        VaultFrozen {
            frozen: true,
            reason_code: 0,
        }
        .publish(&env);
    }

    pub fn unfreeze(env: Env, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        auth_owner_or_pq(&env, ACT_UNFREEZE, &Bytes::new(&env), sig_mldsa);
        env.storage().instance().set(&DataKey::Frozen, &false);
        bump(&env);
        VaultFrozen {
            frozen: false,
            reason_code: 0,
        }
        .publish(&env);
    }

    // ---------- Module Lifecycle ----------

    pub fn install_module(
        env: Env,
        module: Address,
        granted_caps: u32,
        config: Bytes,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        require_init(&env);
        modules::install_module(&env, module, granted_caps, config, sig_mldsa);
    }

    pub fn propose_module_install(
        env: Env,
        module: Address,
        granted_caps: u32,
        config: Bytes,
        sig_mldsa: Option<BytesN<2420>>,
    ) -> u32 {
        require_init(&env);
        modules::propose_module_install(&env, module, granted_caps, config, sig_mldsa)
    }

    pub fn cancel_module_install(env: Env, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        modules::cancel_module_install(&env, sig_mldsa);
    }

    pub fn execute_module_install(env: Env) {
        require_init(&env);
        modules::execute_module_install(&env);
    }

    pub fn set_module_enabled(
        env: Env,
        module: Address,
        enabled: bool,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        require_init(&env);
        modules::set_module_enabled(&env, module, enabled, sig_mldsa);
    }

    pub fn uninstall_module(env: Env, module: Address, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        modules::uninstall_module(&env, module, false, sig_mldsa);
    }

    pub fn emergency_uninstall_module(
        env: Env,
        module: Address,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        require_init(&env);
        modules::uninstall_module(&env, module, true, sig_mldsa);
    }

    pub fn set_module_spend_cap(
        env: Env,
        module: Address,
        token: Address,
        limit: i128,
        window_ledgers: u32,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        require_init(&env);
        modules::set_module_spend_cap(&env, module, token, limit, window_ledgers, sig_mldsa);
    }

    pub fn get_module(env: Env, module: Address) -> Option<InstalledModule> {
        require_init(&env);
        modules::get_module(&env, module)
    }

    pub fn list_modules(env: Env) -> Vec<InstalledModule> {
        require_init(&env);
        modules::list_modules(&env)
    }

    pub fn get_module_spend_cap(
        env: Env,
        module: Address,
        token: Address,
    ) -> Option<ModuleSpendCap> {
        require_init(&env);
        modules::get_module_spend_cap(&env, module, token)
    }

    pub fn get_pending_install(env: Env) -> Option<PendingModuleInstall> {
        require_init(&env);
        modules::get_pending_install(&env)
    }

    // ---------- Execution & Module Syscalls ----------

    pub fn transfer(
        env: Env,
        token: Address,
        to: Address,
        amount: i128,
        sig_mldsa: Option<BytesN<2420>>,
    ) -> u64 {
        require_init(&env);
        exec::transfer(&env, token, to, amount, sig_mldsa)
    }

    pub fn execute(env: Env, exec_call: Execution, sig_mldsa: Option<BytesN<2420>>) -> Val {
        require_init(&env);
        exec::execute(&env, exec_call, sig_mldsa)
    }

    pub fn execute_batch(
        env: Env,
        execs: Vec<Execution>,
        sig_mldsa: Option<BytesN<2420>>,
    ) -> Vec<Val> {
        require_init(&env);
        exec::execute_batch(&env, execs, sig_mldsa)
    }

    pub fn module_transfer(
        env: Env,
        module: Address,
        token: Address,
        to: Address,
        amount: i128,
    ) -> u64 {
        require_init(&env);
        exec::module_transfer(&env, module, token, to, amount)
    }

    pub fn module_execute(env: Env, module: Address, exec_call: Execution) -> Val {
        require_init(&env);
        exec::module_execute(&env, module, exec_call)
    }

    pub fn module_freeze(env: Env, module: Address, reason_code: u32) {
        require_init(&env);
        exec::module_freeze(&env, module, reason_code);
    }

    pub fn module_rotate_owner(env: Env, module: Address, new_owner: Address) {
        require_init(&env);
        exec::module_rotate_owner(&env, module, new_owner);
    }

    pub fn module_unfreeze(env: Env, module: Address) {
        require_init(&env);
        exec::module_unfreeze(&env, module);
    }

    pub fn module_reset_pq(env: Env, module: Address) {
        require_init(&env);
        exec::module_reset_pq(&env, module);
    }

    pub fn execute_pending(env: Env, action_id: u64) {
        require_init(&env);
        exec::execute_pending(&env, action_id);
    }

    pub fn cancel_pending(env: Env, action_id: u64, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        exec::cancel_pending(&env, action_id, sig_mldsa);
    }

    pub fn get_pending_actions(env: Env) -> Vec<PendingAction> {
        require_init(&env);
        read_pending_actions(&env)
    }

    // ---------- Self-Sovereign Timelocked WASM Upgrade ----------

    pub fn propose_upgrade(
        env: Env,
        new_wasm_hash: BytesN<32>,
        target_schema: u32,
        sig_mldsa: Option<BytesN<2420>>,
    ) -> u32 {
        require_init(&env);
        upgrade::propose_upgrade(&env, new_wasm_hash, target_schema, sig_mldsa)
    }

    pub fn cancel_upgrade(env: Env, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        upgrade::cancel_upgrade(&env, sig_mldsa);
    }

    pub fn execute_upgrade(env: Env) {
        require_init(&env);
        upgrade::execute_upgrade(&env);
    }

    pub fn lock_upgrades_permanently(env: Env, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        upgrade::lock_upgrades_permanently(&env, sig_mldsa);
    }

    pub fn get_pending_upgrade(env: Env) -> Option<PendingUpgrade> {
        require_init(&env);
        upgrade::get_pending_upgrade(&env)
    }
}

#[contractimpl]
impl CustomAccountInterface for BellVaultOs {
    type Signature = VaultAuthSig;
    type Error = VaultAuthError;

    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signatures: VaultAuthSig,
        auth_contexts: Vec<Context>,
    ) -> Result<(), VaultAuthError> {
        if !env.storage().instance().has(&DataKey::Owner) {
            return Err(VaultAuthError::NotInitialized);
        }
        if is_frozen(&env) {
            return Err(VaultAuthError::VaultFrozen);
        }
        let me = env.current_contract_address();
        for ctx in auth_contexts.iter() {
            match ctx {
                Context::Contract(c) => {
                    if c.contract == me {
                        return Err(VaultAuthError::SelfCallForbidden);
                    }
                }
                Context::CreateContractHostFn(_) | Context::CreateContractWithCtorHostFn(_) => {
                    return Err(VaultAuthError::UnsupportedContext);
                }
            }
        }

        let auth_tier = match signatures {
            VaultAuthSig::Mldsa(sig) => {
                let pk: BytesN<1312> = env
                    .storage()
                    .instance()
                    .get(&DataKey::MldsaPk)
                    .ok_or(VaultAuthError::MldsaNotEnabled)?;
                env.crypto().ml_dsa_44_verify(
                    &pk,
                    &Bytes::from_slice(&env, &signature_payload.to_array()),
                    &sig,
                    &Bytes::from_slice(&env, CONTEXT),
                );
                AUTH_TIER_PQ
            }
            VaultAuthSig::Validator(mod_addr, sig_data) => {
                let (_, m) = find_module(&env, &mod_addr)
                    .ok_or(VaultAuthError::ValidatorNotInstalled)?;
                if !m.enabled || (m.granted_caps & CAP_VALIDATE_AUTH) == 0 {
                    return Err(VaultAuthError::ValidatorNotInstalled);
                }
                let digest = BytesN::<32>::from_array(&env, &signature_payload.to_array());
                enter_exec(&env);
                let ok = invoke_validate_auth(&env, &mod_addr, &me, &digest, &sig_data);
                exit_exec(&env);
                if !ok {
                    return Err(VaultAuthError::ValidatorRejected);
                }
                AUTH_TIER_PASSKEY
            }
        };

        let has_pq_key = env.storage().instance().has(&DataKey::MldsaPk);
        let mods = read_modules(&env);
        let mut cumulative: Map<Address, i128> = Map::new(&env);
        for ctx in auth_contexts.iter() {
            if let Context::Contract(c) = ctx {
                let parsed = exec::parse_sep41_action(&env, &c.contract, &c.fn_name, &c.args);
                // BLIND-01: Classical validators MUST NOT invoke installed module admin/lifecycle
                // entrypoints or arbitrary non-SEP-41 contracts that bypass policy hooks & PQ Shield.
                if auth_tier < AUTH_TIER_PQ {
                    if find_module(&env, &c.contract).is_some() {
                        return Err(VaultAuthError::PolicyDenied);
                    }
                    if parsed.is_none() {
                        return Err(if has_pq_key {
                            VaultAuthError::StepUpRequired
                        } else {
                            VaultAuthError::UnsupportedContext
                        });
                    }
                }
                let (to_opt, amount) = match parsed {
                    Some((to, a)) if a > 0 => (to, a),
                    _ => continue,
                };
                let prev = cumulative.get(c.contract.clone()).unwrap_or(0);
                let next = prev.saturating_add(amount);
                cumulative.set(c.contract.clone(), next);
                let res = exec::reserved_for_token(&env, &c.contract);
                if res > 0 {
                    let bal = token::TokenClient::new(&env, &c.contract).balance(&me);
                    if bal.saturating_sub(res) < next {
                        return Err(VaultAuthError::ReservedBalance);
                    }
                }
                let action = ActionSummary {
                    kind: ACTION_AUTH_TRANSFER,
                    target: c.contract.clone(),
                    fn_name: c.fn_name.clone(),
                    token: Some(c.contract.clone()),
                    recipient: to_opt,
                    amount,
                    auth_tier,
                };
                for i in 0..mods.len() {
                    let m = mods.get(i).unwrap();
                    if !m.enabled || (m.granted_caps & CAP_PRE_EXEC_HOOK) == 0 {
                        continue;
                    }
                    enter_exec(&env);
                    let verdict = invoke_pre_check(&env, &m.addr, &me, &me, &action);
                    exit_exec(&env);
                    match verdict {
                        PolicyVerdict::Allow => {}
                        PolicyVerdict::Deny(_) | PolicyVerdict::RequireDelay(_) => {
                            return Err(VaultAuthError::PolicyDenied);
                        }
                        PolicyVerdict::RequireStepUp(req) => {
                            if auth_tier < req {
                                return Err(VaultAuthError::StepUpRequired);
                            }
                        }
                    }
                }
                for i in 0..mods.len() {
                    let m = mods.get(i).unwrap();
                    if !m.enabled || (m.granted_caps & CAP_POST_EXEC_HOOK) == 0 {
                        continue;
                    }
                    enter_exec(&env);
                    bell_vault_sdk::invoke_post_check(&env, &m.addr, &me, &me, &action);
                    exit_exec(&env);
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod test;
