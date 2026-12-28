//! Bell Vault OS Reference Plugin — Optimistic AI x402 Escrow.
//! Multi-tenant singleton: AI agents propose payments bounded by per-tx cap and optional
//! merchant allowlist; funds sit in escrow for `dispute_window` ledgers so the vault owner
//! or a designated auditor can dispute & refund before permissionless settlement.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    ActionSummary, ModuleManifest, PolicyVerdict, CAP_EXEC_TRANSFER, CAP_PRE_EXEC_HOOK,
    MODULE_KIND_EXECUTOR, MODULE_KIND_POLICY_HOOK, TTL_EXTEND_TO, TTL_THRESHOLD,
    VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, token, vec, Address, Bytes, BytesN, Env,
    IntoVal, Symbol, Vec,
};

pub const STATUS_OPEN: u32 = 1;
pub const STATUS_SETTLED: u32 = 2;
pub const STATUS_DISPUTED: u32 = 3;
pub const MAX_ALLOWLIST: u32 = 8;
pub const DEFAULT_MAX_PER_TX: i128 = 100_000_000; // 10 XLM (7 decimals)
pub const DEFAULT_DISPUTE_WINDOW: u32 = 60; // ~5 min at 5s ledgers

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowDefaults {
    pub max_per_tx: i128,
    pub dispute_window: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentPolicy {
    pub agent: Address,
    pub max_per_tx: i128,
    pub dispute_window: u32,
    pub auditor: Option<Address>,
    pub allowlist: Vec<Address>,
    pub enabled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowRecord {
    pub id: u64,
    pub vault: Address,
    pub agent: Address,
    pub token: Address,
    pub merchant: Address,
    pub amount: i128,
    pub created_at: u32,
    pub settle_after: u32,
    pub status: u32,
    pub memo_hash: BytesN<32>,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    pub const NextId: u32 = 1;
    #[inline(always)]
    pub fn Defaults(vault: Address) -> (u32, Address) {
        (1, vault)
    }
    #[inline(always)]
    pub fn Agent(vault: Address, agent: Address) -> (u32, Address, Address) {
        (2, vault, agent)
    }
    #[inline(always)]
    pub fn Escrow(id: u64) -> (u32, u64) {
        (3, id)
    }
}

#[contractevent(topics = ["esc_open"], data_format = "vec")]
#[derive(Clone)]
pub struct EscrowOpened {
    pub id: u64,
    pub vault: Address,
    pub agent: Address,
    pub merchant: Address,
    pub amount: i128,
    pub settle_after: u32,
}

#[contractevent(topics = ["esc_close"], data_format = "vec")]
#[derive(Clone)]
pub struct EscrowClosed {
    pub id: u64,
    pub status: u32,
}

fn decode_defaults(config: &Bytes) -> EscrowDefaults {
    if config.is_empty() {
        return EscrowDefaults {
            max_per_tx: DEFAULT_MAX_PER_TX,
            dispute_window: DEFAULT_DISPUTE_WINDOW,
        };
    }
    if config.len() != 20 {
        panic!("config_len");
    }
    let mut b16 = [0u8; 16];
    let mut b4 = [0u8; 4];
    config.slice(0..16).copy_into_slice(&mut b16);
    config.slice(16..20).copy_into_slice(&mut b4);
    let max_per_tx = i128::from_be_bytes(b16);
    let dispute_window = u32::from_be_bytes(b4);
    if max_per_tx <= 0 || dispute_window == 0 {
        panic!("esc_cfg");
    }
    EscrowDefaults {
        max_per_tx,
        dispute_window,
    }
}

fn vec_has(list: &Vec<Address>, target: &Address) -> bool {
    for i in 0..list.len() {
        if list.get(i).unwrap() == *target {
            return true;
        }
    }
    false
}

#[contract]
pub struct AgentEscrowModule;

#[contractimpl]
impl AgentEscrowModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "x402escrow"),
            version: 1,
            kind_mask: MODULE_KIND_EXECUTOR | MODULE_KIND_POLICY_HOOK,
            requested_caps: CAP_EXEC_TRANSFER | CAP_PRE_EXEC_HOOK,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        let def = decode_defaults(&config);
        let key = DataKey::Defaults(vault);
        let ps = env.storage().persistent();
        ps.set(&key, &def);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        env.storage().persistent().remove(&DataKey::Defaults(vault));
    }

    #[allow(clippy::too_many_arguments)]
    pub fn set_agent(
        env: Env,
        vault: Address,
        agent: Address,
        max_per_tx: i128,
        dispute_window: u32,
        auditor: Option<Address>,
        allowlist: Vec<Address>,
        enabled: bool,
    ) {
        vault.require_auth();
        if enabled && (max_per_tx <= 0 || dispute_window == 0 || allowlist.len() > MAX_ALLOWLIST) {
            panic!("agent_cfg");
        }
        let key = DataKey::Agent(vault, agent.clone());
        let ps = env.storage().persistent();
        ps.set(
            &key,
            &AgentPolicy {
                agent,
                max_per_tx,
                dispute_window,
                auditor,
                allowlist,
                enabled,
            },
        );
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn kill_agent(env: Env, vault: Address, agent: Address) {
        vault.require_auth();
        let key = DataKey::Agent(vault, agent);
        let ps = env.storage().persistent();
        let mut pol: AgentPolicy = ps.get(&key).unwrap_or_else(|| panic!("no_agent"));
        pol.enabled = false;
        ps.set(&key, &pol);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn propose_payment(
        env: Env,
        vault: Address,
        agent: Address,
        token_addr: Address,
        merchant: Address,
        amount: i128,
        memo_hash: BytesN<32>,
    ) -> u64 {
        agent.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        let ps = env.storage().persistent();
        let pol: AgentPolicy = ps
            .get(&DataKey::Agent(vault.clone(), agent.clone()))
            .unwrap_or_else(|| panic!("no_agent"));
        if !pol.enabled {
            panic!("agent_off");
        }
        if amount > pol.max_per_tx {
            panic!("max_per_tx");
        }
        if !pol.allowlist.is_empty() && !vec_has(&pol.allowlist, &merchant) {
            panic!("merchant");
        }
        let me = env.current_contract_address();
        let tc = token::TokenClient::new(&env, &token_addr);
        let before = tc.balance(&me);
        let ret: u64 = env.invoke_contract(
            &vault,
            &Symbol::new(&env, "module_transfer"),
            vec![
                &env,
                me.into_val(&env),
                token_addr.into_val(&env),
                me.into_val(&env),
                amount.into_val(&env),
            ],
        );
        let after = tc.balance(&me);
        if ret != 0 || after.saturating_sub(before) < amount {
            panic!("escrow_delayed");
        }
        let store = env.storage().instance();
        let id: u64 = store.get(&DataKey::NextId).unwrap_or(1);
        store.set(&DataKey::NextId, &id.saturating_add(1));
        store.extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        let now = env.ledger().sequence();
        let settle_after = now.saturating_add(pol.dispute_window);
        let rec = EscrowRecord {
            id,
            vault: vault.clone(),
            agent: agent.clone(),
            token: token_addr,
            merchant: merchant.clone(),
            amount,
            created_at: now,
            settle_after,
            status: STATUS_OPEN,
            memo_hash,
        };
        let ekey = DataKey::Escrow(id);
        ps.set(&ekey, &rec);
        ps.extend_ttl(&ekey, TTL_THRESHOLD, TTL_EXTEND_TO);
        EscrowOpened {
            id,
            vault,
            agent,
            merchant,
            amount,
            settle_after,
        }
        .publish(&env);
        id
    }

    pub fn dispute(env: Env, escrow_id: u64, caller: Address) {
        caller.require_auth();
        let ps = env.storage().persistent();
        let ekey = DataKey::Escrow(escrow_id);
        let mut rec: EscrowRecord = ps.get(&ekey).unwrap_or_else(|| panic!("no_escrow"));
        if rec.status != STATUS_OPEN {
            panic!("closed");
        }
        if env.ledger().sequence() >= rec.settle_after {
            panic!("window_closed");
        }
        let is_auditor = ps
            .get::<_, AgentPolicy>(&DataKey::Agent(rec.vault.clone(), rec.agent.clone()))
            .and_then(|p| p.auditor)
            .map(|a| a == caller)
            .unwrap_or(false);
        if caller != rec.vault && !is_auditor {
            panic!("unauthorized");
        }
        rec.status = STATUS_DISPUTED;
        ps.set(&ekey, &rec);
        ps.extend_ttl(&ekey, TTL_THRESHOLD, TTL_EXTEND_TO);
        token::TokenClient::new(&env, &rec.token).transfer(
            &env.current_contract_address(),
            &rec.vault,
            &rec.amount,
        );
        EscrowClosed {
            id: escrow_id,
            status: STATUS_DISPUTED,
        }
        .publish(&env);
    }

    pub fn settle(env: Env, escrow_id: u64) {
        let ps = env.storage().persistent();
        let ekey = DataKey::Escrow(escrow_id);
        let mut rec: EscrowRecord = ps.get(&ekey).unwrap_or_else(|| panic!("no_escrow"));
        if rec.status != STATUS_OPEN {
            panic!("closed");
        }
        if env.ledger().sequence() < rec.settle_after {
            panic!("escrow_wait");
        }
        rec.status = STATUS_SETTLED;
        ps.set(&ekey, &rec);
        ps.extend_ttl(&ekey, TTL_THRESHOLD, TTL_EXTEND_TO);
        token::TokenClient::new(&env, &rec.token).transfer(
            &env.current_contract_address(),
            &rec.merchant,
            &rec.amount,
        );
        EscrowClosed {
            id: escrow_id,
            status: STATUS_SETTLED,
        }
        .publish(&env);
    }

    pub fn pre_check(
        _env: Env,
        _vault: Address,
        _caller: Address,
        _action: ActionSummary,
    ) -> PolicyVerdict {
        PolicyVerdict::Allow
    }

    pub fn get_defaults(env: Env, vault: Address) -> Option<EscrowDefaults> {
        env.storage().persistent().get(&DataKey::Defaults(vault))
    }

    pub fn get_agent(env: Env, vault: Address, agent: Address) -> Option<AgentPolicy> {
        env.storage().persistent().get(&DataKey::Agent(vault, agent))
    }

    pub fn get_escrow(env: Env, escrow_id: u64) -> Option<EscrowRecord> {
        env.storage().persistent().get(&DataKey::Escrow(escrow_id))
    }
}
