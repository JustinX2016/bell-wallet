//! Bell Vault OS Reference Plugin — Reactive Money-Pipes.
//! Multi-tenant singleton enabling recurring allowances, treasury sweeps, and
//! permissionless keeper-triggered transfers bounded by the Kernel's rolling
//! `ModuleSpendCap` and a capped keeper tip (<= 5% of transfer amount).

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    ModuleManifest, CAP_EXEC_TRANSFER, MODULE_KIND_EXECUTOR, TTL_EXTEND_TO, TTL_THRESHOLD,
    VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, vec, Address, Bytes, Env, IntoVal, Symbol,
    Vec,
};

pub const MAX_PIPES_PER_LIST: u32 = 20;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PipeRule {
    pub id: u64,
    pub vault: Address,
    pub token: Address,
    pub recipient: Address,
    pub amount: i128,
    pub keeper_tip: i128,
    pub interval_ledgers: u32,
    pub next_run_ledger: u32,
    pub runs_completed: u32,
    pub max_runs: u32,
    pub enabled: bool,
    pub label: Symbol,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    #[inline(always)]
    pub fn MinInterval(vault: Address) -> (u32, Address) {
        (1, vault)
    }
    #[inline(always)]
    pub fn PipeCount(vault: Address) -> (u32, Address) {
        (2, vault)
    }
    #[inline(always)]
    pub fn Pipe(vault: Address, pipe_id: u64) -> (u32, Address, u64) {
        (3, vault, pipe_id)
    }
}

#[contractevent(topics = ["pipe_exec"], data_format = "vec")]
#[derive(Clone)]
pub struct PipeExecuted {
    pub vault: Address,
    pub pipe_id: u64,
    pub keeper: Address,
    pub recipient: Address,
    pub amount: i128,
    pub keeper_tip: i128,
    pub run_number: u32,
}

fn read_min_interval(env: &Env, vault: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::MinInterval(vault.clone()))
        .unwrap_or(1u32)
}

fn read_pipe_count(env: &Env, vault: &Address) -> u64 {
    env.storage()
        .persistent()
        .get(&DataKey::PipeCount(vault.clone()))
        .unwrap_or(0u64)
}

fn decode_min_interval(config: &Bytes) -> u32 {
    if config.is_empty() {
        return 1u32;
    }
    if config.len() != 4 {
        panic!("config_len");
    }
    let mut b = [0u8; 4];
    config.copy_into_slice(&mut b);
    let v = u32::from_be_bytes(b);
    if v == 0 {
        panic!("interval");
    }
    v
}

#[contract]
pub struct MoneyPipesModule;

#[contractimpl]
impl MoneyPipesModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "moneypipes"),
            version: 1,
            kind_mask: MODULE_KIND_EXECUTOR,
            requested_caps: CAP_EXEC_TRANSFER,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        let min_interval = decode_min_interval(&config);
        let key = DataKey::MinInterval(vault);
        let ps = env.storage().persistent();
        ps.set(&key, &min_interval);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        env.storage()
            .persistent()
            .remove(&DataKey::MinInterval(vault));
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_pipe(
        env: Env,
        vault: Address,
        token: Address,
        recipient: Address,
        amount: i128,
        keeper_tip: i128,
        interval_ledgers: u32,
        max_runs: u32,
        label: Symbol,
    ) -> u64 {
        vault.require_auth();
        if recipient == vault {
            panic!("self_pipe");
        }
        if amount <= 0 {
            panic!("amount");
        }
        if keeper_tip < 0 || keeper_tip.saturating_mul(20) > amount {
            panic!("tip_cap");
        }
        let min_int = read_min_interval(&env, &vault);
        if interval_ledgers < min_int {
            panic!("interval");
        }

        let ps = env.storage().persistent();
        let next_id = read_pipe_count(&env, &vault).saturating_add(1);
        let ckey = DataKey::PipeCount(vault.clone());
        ps.set(&ckey, &next_id);
        ps.extend_ttl(&ckey, TTL_THRESHOLD, TTL_EXTEND_TO);

        let now = env.ledger().sequence();
        let rule = PipeRule {
            id: next_id,
            vault: vault.clone(),
            token,
            recipient,
            amount,
            keeper_tip,
            interval_ledgers,
            next_run_ledger: now,
            runs_completed: 0,
            max_runs,
            enabled: true,
            label,
        };
        let pkey = DataKey::Pipe(vault, next_id);
        ps.set(&pkey, &rule);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);
        next_id
    }

    pub fn set_pipe_enabled(env: Env, vault: Address, pipe_id: u64, enabled: bool) {
        vault.require_auth();
        let ps = env.storage().persistent();
        let pkey = DataKey::Pipe(vault, pipe_id);
        let mut rule: PipeRule = ps.get(&pkey).unwrap_or_else(|| panic!("no_pipe"));
        rule.enabled = enabled;
        ps.set(&pkey, &rule);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn delete_pipe(env: Env, vault: Address, pipe_id: u64) {
        vault.require_auth();
        let ps = env.storage().persistent();
        let pkey = DataKey::Pipe(vault, pipe_id);
        if !ps.has(&pkey) {
            panic!("no_pipe");
        }
        ps.remove(&pkey);
    }

    pub fn trigger_pipe(env: Env, vault: Address, pipe_id: u64, keeper: Address) -> u32 {
        keeper.require_auth();
        let ps = env.storage().persistent();
        let pkey = DataKey::Pipe(vault.clone(), pipe_id);
        let mut rule: PipeRule = ps.get(&pkey).unwrap_or_else(|| panic!("no_pipe"));
        if !rule.enabled {
            panic!("pipe_off");
        }
        let now = env.ledger().sequence();
        if now < rule.next_run_ledger {
            panic!("too_soon");
        }
        if rule.max_runs != 0 && rule.runs_completed >= rule.max_runs {
            panic!("max_runs");
        }

        // Update state before external calls (CEI invariant).
        rule.runs_completed = rule.runs_completed.saturating_add(1);
        rule.next_run_ledger = now.saturating_add(rule.interval_ledgers);
        let run_number = rule.runs_completed;
        ps.set(&pkey, &rule);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);

        let me = env.current_contract_address();
        let fn_mt = Symbol::new(&env, "module_transfer");
        let ret: u64 = env.invoke_contract(
            &vault,
            &fn_mt,
            vec![
                &env,
                me.clone().into_val(&env),
                rule.token.clone().into_val(&env),
                rule.recipient.clone().into_val(&env),
                rule.amount.into_val(&env),
            ],
        );
        if ret != 0 {
            panic!("pipe_delayed");
        }

        if rule.keeper_tip > 0 && keeper != vault {
            let tip_ret: u64 = env.invoke_contract(
                &vault,
                &fn_mt,
                vec![
                    &env,
                    me.into_val(&env),
                    rule.token.clone().into_val(&env),
                    keeper.clone().into_val(&env),
                    rule.keeper_tip.into_val(&env),
                ],
            );
            if tip_ret != 0 {
                panic!("tip_delayed");
            }
        }

        PipeExecuted {
            vault,
            pipe_id,
            keeper,
            recipient: rule.recipient,
            amount: rule.amount,
            keeper_tip: rule.keeper_tip,
            run_number,
        }
        .publish(&env);

        run_number
    }

    pub fn get_pipe(env: Env, vault: Address, pipe_id: u64) -> Option<PipeRule> {
        env.storage()
            .persistent()
            .get(&DataKey::Pipe(vault, pipe_id))
    }

    pub fn get_pipe_count(env: Env, vault: Address) -> u64 {
        read_pipe_count(&env, &vault)
    }

    pub fn list_pipes(env: Env, vault: Address, start: u64, limit: u32) -> Vec<PipeRule> {
        let mut out = Vec::new(&env);
        let cap = limit.min(MAX_PIPES_PER_LIST);
        if cap == 0 {
            return out;
        }
        let total = read_pipe_count(&env, &vault);
        let first = if start == 0 { 1u64 } else { start };
        let ps = env.storage().persistent();
        let mut id = first;
        while id <= total && out.len() < cap {
            if let Some(rule) = ps.get::<_, PipeRule>(&DataKey::Pipe(vault.clone(), id)) {
                out.push_back(rule);
            }
            id = id.saturating_add(1);
        }
        out
    }
}
