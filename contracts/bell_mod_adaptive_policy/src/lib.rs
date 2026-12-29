//! Bell Vault OS Reference Plugin — Adaptive Security Gravity Policy Hook.
//! Multi-tenant singleton: stores per-vault soft/hard limits, cooldown, and trusted recipients.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    ActionSummary, ModuleManifest, PolicyVerdict, AUTH_TIER_PQ, CAP_POST_EXEC_HOOK,
    CAP_PRE_EXEC_HOOK, MODULE_KIND_POLICY_HOOK, TTL_EXTEND_TO, TTL_THRESHOLD,
    VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{contract, contractimpl, contracttype, Address, Bytes, Env, Symbol};

pub const DEFAULT_SOFT_LIMIT: i128 = 1_000_000_000; // 100 units (7 decimals)
pub const DEFAULT_HARD_LIMIT: i128 = 10_000_000_000; // 1,000 units (7 decimals)
pub const DEFAULT_COOLDOWN_LEDGERS: u32 = 360; // ~30 min at 5s ledgers

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyConfig {
    pub soft_limit: i128,
    pub hard_limit: i128,
    pub cooldown_ledgers: u32,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    #[inline(always)]
    pub fn Policy(vault: Address) -> (u32, Address) {
        (1, vault)
    }
    #[inline(always)]
    pub fn Trusted(vault: Address, gen: u32, recipient: Address) -> (u32, Address, u32, Address) {
        (2, vault, gen, recipient)
    }
    #[inline(always)]
    pub fn Gen(vault: Address) -> (u32, Address) {
        (3, vault)
    }
}

fn read_gen(env: &Env, vault: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::Gen(vault.clone()))
        .unwrap_or(0u32)
}

fn validate_cfg(soft_limit: i128, hard_limit: i128, cooldown_ledgers: u32) {
    if soft_limit < 0 || hard_limit < soft_limit || cooldown_ledgers == 0 {
        panic!("policy_cfg");
    }
}

fn decode_config(config: &Bytes) -> PolicyConfig {
    if config.is_empty() {
        return PolicyConfig {
            soft_limit: DEFAULT_SOFT_LIMIT,
            hard_limit: DEFAULT_HARD_LIMIT,
            cooldown_ledgers: DEFAULT_COOLDOWN_LEDGERS,
        };
    }
    if config.len() != 36 {
        panic!("config_len");
    }
    let mut b16 = [0u8; 16];
    let mut b4 = [0u8; 4];
    config.slice(0..16).copy_into_slice(&mut b16);
    let soft_limit = i128::from_be_bytes(b16);
    config.slice(16..32).copy_into_slice(&mut b16);
    let hard_limit = i128::from_be_bytes(b16);
    config.slice(32..36).copy_into_slice(&mut b4);
    let cooldown_ledgers = u32::from_be_bytes(b4);
    validate_cfg(soft_limit, hard_limit, cooldown_ledgers);
    PolicyConfig {
        soft_limit,
        hard_limit,
        cooldown_ledgers,
    }
}

#[contract]
pub struct AdaptivePolicyModule;

#[contractimpl]
impl AdaptivePolicyModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "adaptive"),
            version: 1,
            kind_mask: MODULE_KIND_POLICY_HOOK,
            requested_caps: CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        let cfg = decode_config(&config);
        let key = DataKey::Policy(vault);
        let ps = env.storage().persistent();
        ps.set(&key, &cfg);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        let ps = env.storage().persistent();
        ps.remove(&DataKey::Policy(vault.clone()));
        // Bump generation so all prior Trusted entries are atomically invalidated on reinstall.
        let next_gen = read_gen(&env, &vault).wrapping_add(1);
        let gkey = DataKey::Gen(vault);
        ps.set(&gkey, &next_gen);
        ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn extend(env: Env, vault: Address) {
        let ps = env.storage().persistent();
        let pkey = DataKey::Policy(vault.clone());
        if ps.has(&pkey) {
            ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let gkey = DataKey::Gen(vault);
        if ps.has(&gkey) {
            ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn set_policy(
        env: Env,
        vault: Address,
        soft_limit: i128,
        hard_limit: i128,
        cooldown_ledgers: u32,
    ) {
        vault.require_auth();
        validate_cfg(soft_limit, hard_limit, cooldown_ledgers);
        let key = DataKey::Policy(vault);
        let ps = env.storage().persistent();
        ps.set(
            &key,
            &PolicyConfig {
                soft_limit,
                hard_limit,
                cooldown_ledgers,
            },
        );
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn set_trusted(env: Env, vault: Address, recipient: Address, trusted: bool) {
        vault.require_auth();
        let gen = read_gen(&env, &vault);
        let key = DataKey::Trusted(vault, gen, recipient);
        let ps = env.storage().persistent();
        if trusted {
            ps.set(&key, &true);
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        } else {
            ps.remove(&key);
        }
    }

    pub fn get_policy(env: Env, vault: Address) -> Option<PolicyConfig> {
        env.storage().persistent().get(&DataKey::Policy(vault))
    }

    pub fn is_trusted(env: Env, vault: Address, recipient: Address) -> bool {
        let gen = read_gen(&env, &vault);
        env.storage()
            .persistent()
            .get(&DataKey::Trusted(vault, gen, recipient))
            .unwrap_or(false)
    }

    pub fn pre_check(
        env: Env,
        vault: Address,
        _caller: Address,
        action: ActionSummary,
    ) -> PolicyVerdict {
        if action.amount <= 0 {
            return PolicyVerdict::Allow;
        }
        let cfg: PolicyConfig = match env.storage().persistent().get(&DataKey::Policy(vault.clone()))
        {
            Some(c) => c,
            // Fail closed if policy config is missing/archived.
            None => return PolicyVerdict::RequireStepUp(AUTH_TIER_PQ),
        };
        if action.amount > cfg.hard_limit {
            return PolicyVerdict::RequireStepUp(AUTH_TIER_PQ);
        }
        if action.amount > cfg.soft_limit {
            return PolicyVerdict::RequireDelay(cfg.cooldown_ledgers);
        }
        if let Some(recipient) = action.recipient {
            let gen = read_gen(&env, &vault);
            let trusted: bool = env
                .storage()
                .persistent()
                .get(&DataKey::Trusted(vault, gen, recipient))
                .unwrap_or(false);
            if !trusted && action.amount > cfg.soft_limit / 2 {
                return PolicyVerdict::RequireDelay(cfg.cooldown_ledgers);
            }
        } else if action.amount > cfg.soft_limit / 2 {
            // H-05: Unknown/unparseable recipient is treated as untrusted (fail closed).
            return PolicyVerdict::RequireDelay(cfg.cooldown_ledgers);
        }
        PolicyVerdict::Allow
    }

    pub fn post_check(_env: Env, _vault: Address, _caller: Address, _action: ActionSummary) {
        // Reserved for velocity/EMA tracking extensions.
    }
}
