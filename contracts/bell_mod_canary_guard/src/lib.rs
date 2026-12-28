//! Bell Vault OS Reference Plugin — Canary Honeypot Guardian.
//! Multi-tenant singleton: when a vault's configured watcher signals a compromised
//! decoy/canary account, this module invokes `module_freeze` on the vault kernel.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    invoke_module_freeze, ModuleManifest, CAP_EMERGENCY_FREEZE, MODULE_KIND_GUARDIAN,
    TTL_EXTEND_TO, TTL_THRESHOLD, VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{contract, contractimpl, contracttype, Address, Bytes, Env, String, Symbol};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CanaryConfig {
    pub watcher: Address,
    pub armed: bool,
    pub triggered_count: u32,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    #[inline(always)]
    pub fn Canary(vault: Address) -> (u32, Address) {
        (1, vault)
    }
}

fn parse_address(env: &Env, raw: &Bytes) -> Address {
    let mut buf = [0u8; 64];
    let len = raw.len() as usize;
    if len == 0 || len > buf.len() {
        panic!("watcher_addr");
    }
    raw.copy_into_slice(&mut buf[..len]);
    Address::from_string(&String::from_bytes(env, &buf[..len]))
}

#[contract]
pub struct CanaryGuardModule;

#[contractimpl]
impl CanaryGuardModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "canary"),
            version: 1,
            kind_mask: MODULE_KIND_GUARDIAN,
            requested_caps: CAP_EMERGENCY_FREEZE,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        if !config.is_empty() {
            let watcher = parse_address(&env, &config);
            let key = DataKey::Canary(vault);
            let ps = env.storage().persistent();
            ps.set(
                &key,
                &CanaryConfig {
                    watcher,
                    armed: true,
                    triggered_count: 0,
                },
            );
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        env.storage().persistent().remove(&DataKey::Canary(vault));
    }

    pub fn extend(env: Env, vault: Address) {
        let key = DataKey::Canary(vault);
        let ps = env.storage().persistent();
        if ps.has(&key) {
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn set_canary(env: Env, vault: Address, watcher: Address, armed: bool) {
        vault.require_auth();
        let key = DataKey::Canary(vault);
        let ps = env.storage().persistent();
        let triggered_count = ps
            .get::<_, CanaryConfig>(&key)
            .map(|c| c.triggered_count)
            .unwrap_or(0);
        ps.set(
            &key,
            &CanaryConfig {
                watcher,
                armed,
                triggered_count,
            },
        );
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn get_canary(env: Env, vault: Address) -> Option<CanaryConfig> {
        env.storage().persistent().get(&DataKey::Canary(vault))
    }

    pub fn trigger_canary(env: Env, vault: Address, reason_code: u32) {
        let key = DataKey::Canary(vault.clone());
        let ps = env.storage().persistent();
        let mut cfg: CanaryConfig = ps.get(&key).unwrap_or_else(|| panic!("no_canary"));
        if !cfg.armed {
            panic!("disarmed");
        }
        cfg.watcher.require_auth();
        // Auto-disarm after firing so a compromised watcher cannot repeatedly re-freeze.
        cfg.armed = false;
        cfg.triggered_count = cfg.triggered_count.saturating_add(1);
        ps.set(&key, &cfg);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        invoke_module_freeze(&env, &vault, &env.current_contract_address(), reason_code);
    }
}
