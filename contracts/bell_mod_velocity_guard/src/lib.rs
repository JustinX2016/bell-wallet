//! Bell Vault OS Reference Plugin — Rolling-Window Velocity & Micro-Drain Guard.
//! Pairs `pre_check` + `post_check` to defeat split-transaction draining attacks.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    ActionSummary, ModuleManifest, PolicyVerdict, AUTH_TIER_PQ, CAP_POST_EXEC_HOOK,
    CAP_PRE_EXEC_HOOK, DAY_LEDGERS, MODULE_KIND_POLICY_HOOK, TTL_EXTEND_TO, TTL_THRESHOLD,
    VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{contract, contractimpl, contracttype, Address, Bytes, Env, Symbol};

pub const DEFAULT_WINDOW_LEDGERS: u32 = DAY_LEDGERS;
pub const DEFAULT_MAX_TX_COUNT: u32 = 10;
pub const DEFAULT_MAX_VOLUME: i128 = 5_000_000_000; // 500 XLM (7 decimals)
pub const DEFAULT_COOLDOWN_LEDGERS: u32 = 360;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VelocityConfig {
    pub window_ledgers: u32,
    pub max_tx_count: u32,
    pub max_volume: i128,
    pub cooldown_ledgers: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VelocityState {
    pub window_start: u32,
    pub tx_count: u32,
    pub volume: i128,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    #[inline(always)]
    pub fn Config(vault: Address) -> (u32, Address) {
        (1, vault)
    }
    #[inline(always)]
    pub fn State(vault: Address) -> (u32, Address) {
        (2, vault)
    }
    #[inline(always)]
    pub fn TokenState(vault: Address, gen: u32, token: Address) -> (u32, Address, u32, Address) {
        (3, vault, gen, token)
    }
    #[inline(always)]
    pub fn Gen(vault: Address) -> (u32, Address) {
        (4, vault)
    }
}

fn read_gen(env: &Env, vault: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::Gen(vault.clone()))
        .unwrap_or(0u32)
}

fn validate_cfg(window_ledgers: u32, max_tx_count: u32, max_volume: i128, cooldown_ledgers: u32) {
    if window_ledgers == 0 || max_tx_count == 0 || max_volume <= 0 || cooldown_ledgers == 0 {
        panic!("vel_cfg");
    }
}

fn decode_cfg(config: &Bytes) -> VelocityConfig {
    if config.is_empty() {
        return VelocityConfig {
            window_ledgers: DEFAULT_WINDOW_LEDGERS,
            max_tx_count: DEFAULT_MAX_TX_COUNT,
            max_volume: DEFAULT_MAX_VOLUME,
            cooldown_ledgers: DEFAULT_COOLDOWN_LEDGERS,
        };
    }
    if config.len() != 28 {
        panic!("config_len");
    }
    let mut b4 = [0u8; 4];
    let mut b16 = [0u8; 16];
    config.slice(0..4).copy_into_slice(&mut b4);
    let window_ledgers = u32::from_be_bytes(b4);
    config.slice(4..8).copy_into_slice(&mut b4);
    let max_tx_count = u32::from_be_bytes(b4);
    config.slice(8..24).copy_into_slice(&mut b16);
    let max_volume = i128::from_be_bytes(b16);
    config.slice(24..28).copy_into_slice(&mut b4);
    let cooldown_ledgers = u32::from_be_bytes(b4);
    validate_cfg(window_ledgers, max_tx_count, max_volume, cooldown_ledgers);
    VelocityConfig {
        window_ledgers,
        max_tx_count,
        max_volume,
        cooldown_ledgers,
    }
}

fn effective_state_for(
    env: &Env,
    vault: &Address,
    token: Option<&Address>,
    window_ledgers: u32,
) -> (u32, u32, i128) {
    let now = env.ledger().sequence();
    let gen = read_gen(env, vault);
    let stored: Option<VelocityState> = match token {
        Some(t) => env
            .storage()
            .persistent()
            .get(&DataKey::TokenState(vault.clone(), gen, t.clone())),
        None => env
            .storage()
            .persistent()
            .get(&DataKey::State(vault.clone())),
    };
    match stored {
        Some(s) if now.saturating_sub(s.window_start) < window_ledgers => {
            (s.window_start, s.tx_count, s.volume)
        }
        _ => (now, 0, 0),
    }
}

#[contract]
pub struct VelocityGuardModule;

#[contractimpl]
impl VelocityGuardModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "velocity"),
            version: 1,
            kind_mask: MODULE_KIND_POLICY_HOOK,
            requested_caps: CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        let cfg = decode_cfg(&config);
        let key = DataKey::Config(vault);
        let ps = env.storage().persistent();
        ps.set(&key, &cfg);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        let ps = env.storage().persistent();
        ps.remove(&DataKey::Config(vault.clone()));
        ps.remove(&DataKey::State(vault.clone()));
        let next_gen = read_gen(&env, &vault).wrapping_add(1);
        let gkey = DataKey::Gen(vault);
        ps.set(&gkey, &next_gen);
        ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn extend(env: Env, vault: Address) {
        let ps = env.storage().persistent();
        let ckey = DataKey::Config(vault.clone());
        if ps.has(&ckey) {
            ps.extend_ttl(&ckey, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let skey = DataKey::State(vault.clone());
        if ps.has(&skey) {
            ps.extend_ttl(&skey, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let gkey = DataKey::Gen(vault);
        if ps.has(&gkey) {
            ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn set_config(
        env: Env,
        vault: Address,
        window_ledgers: u32,
        max_tx_count: u32,
        max_volume: i128,
        cooldown_ledgers: u32,
    ) {
        vault.require_auth();
        validate_cfg(window_ledgers, max_tx_count, max_volume, cooldown_ledgers);
        let key = DataKey::Config(vault);
        let ps = env.storage().persistent();
        ps.set(
            &key,
            &VelocityConfig {
                window_ledgers,
                max_tx_count,
                max_volume,
                cooldown_ledgers,
            },
        );
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn get_config(env: Env, vault: Address) -> Option<VelocityConfig> {
        env.storage().persistent().get(&DataKey::Config(vault))
    }

    pub fn get_state(env: Env, vault: Address) -> Option<VelocityState> {
        env.storage().persistent().get(&DataKey::State(vault))
    }

    pub fn get_token_state(env: Env, vault: Address, token: Address) -> Option<VelocityState> {
        let gen = read_gen(&env, &vault);
        env.storage()
            .persistent()
            .get(&DataKey::TokenState(vault, gen, token))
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
        let cfg: VelocityConfig = match env.storage().persistent().get(&DataKey::Config(vault.clone())) {
            Some(c) => c,
            // Fail closed if velocity config is missing/archived.
            None => return PolicyVerdict::RequireStepUp(AUTH_TIER_PQ),
        };
        let (_, tx_count, volume) =
            effective_state_for(&env, &vault, action.token.as_ref(), cfg.window_ledgers);
        if tx_count.saturating_add(1) > cfg.max_tx_count {
            return PolicyVerdict::RequireStepUp(AUTH_TIER_PQ);
        }
        // VOS-03: Once rolling window volume reaches/exceeds max_volume, hard-lock further
        // queued PendingAction executions in this window to PQ step-up so parallel PendingActions
        // cannot drain multiple times max_volume via execute_pending.
        if volume >= cfg.max_volume {
            return PolicyVerdict::RequireStepUp(AUTH_TIER_PQ);
        }
        let next_vol = volume.saturating_add(action.amount);
        if next_vol > cfg.max_volume {
            if action.amount > cfg.max_volume {
                return PolicyVerdict::RequireStepUp(AUTH_TIER_PQ);
            }
            return PolicyVerdict::RequireDelay(cfg.cooldown_ledgers);
        }
        PolicyVerdict::Allow
    }

    pub fn post_check(env: Env, vault: Address, _caller: Address, action: ActionSummary) {
        vault.require_auth();
        if action.amount <= 0 {
            return;
        }
        let cfg: VelocityConfig = match env.storage().persistent().get(&DataKey::Config(vault.clone())) {
            Some(c) => c,
            None => return,
        };
        let ps = env.storage().persistent();
        let gen = read_gen(&env, &vault);
        if let Some(ref tok) = action.token {
            let (win_start, tx_count, volume) =
                effective_state_for(&env, &vault, Some(tok), cfg.window_ledgers);
            let tkey = DataKey::TokenState(vault.clone(), gen, tok.clone());
            ps.set(
                &tkey,
                &VelocityState {
                    window_start: win_start,
                    tx_count: tx_count.saturating_add(1),
                    volume: volume.saturating_add(action.amount),
                },
            );
            ps.extend_ttl(&tkey, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        // Keep legacy aggregate State updated for backwards-compatible inspection.
        let (win_start, tx_count, volume) =
            effective_state_for(&env, &vault, None, cfg.window_ledgers);
        let key = DataKey::State(vault);
        ps.set(
            &key,
            &VelocityState {
                window_start: win_start,
                tx_count: tx_count.saturating_add(1),
                volume: volume.saturating_add(action.amount),
            },
        );
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}
