//! Bell Vault OS Reference Plugin v2 — Agent Trust Protocol (ATP):
//! Optimistic AI x402 Escrow + Merchant Bond & Slashing + Dual-Agent Consensus + Reputation.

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
pub const STATUS_PENDING_AUDITOR: u32 = 4;
pub const SLASH_BPS: i128 = 2_000; // 20% fraud penalty on top of principal refund
pub const BPS_DENOM: i128 = 10_000;
pub const MAX_ALLOWLIST: u32 = 8;
pub const DEFAULT_MAX_PER_TX: i128 = 100_000_000; // 10 XLM (7 decimals)
pub const DEFAULT_DISPUTE_WINDOW: u32 = 60; // ~5 min at 5s ledgers
pub const MAX_DISPUTE_WINDOW: u32 = 17_280; // ~24h cap at 5s ledgers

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
pub struct MerchantBond {
    pub staked: i128,
    pub locked: i128,
    pub settled_count: u32,
    pub disputed_count: u32,
    pub total_volume: i128,
    pub slashed_total: i128,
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
    pub bonded_instant: bool,
    pub auditor: Option<Address>,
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
    pub fn Agent(vault: Address, gen: u32, agent: Address) -> (u32, Address, u32, Address) {
        (2, vault, gen, agent)
    }
    #[inline(always)]
    pub fn Escrow(id: u64) -> (u32, u64) {
        (3, id)
    }
    #[inline(always)]
    pub fn Consensus(vault: Address, gen: u32, agent: Address) -> (u32, Address, u32, Address) {
        (4, vault, gen, agent)
    }
    #[inline(always)]
    pub fn Bond(merchant: Address, token: Address) -> (u32, Address, Address) {
        (5, merchant, token)
    }
    #[inline(always)]
    pub fn Gen(vault: Address) -> (u32, Address) {
        (6, vault)
    }
}

fn read_gen(env: &Env, vault: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::Gen(vault.clone()))
        .unwrap_or(0u32)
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
    pub status: u32,
    pub bonded_instant: bool,
}

#[contractevent(topics = ["esc_close"], data_format = "vec")]
#[derive(Clone)]
pub struct EscrowClosed {
    pub id: u64,
    pub status: u32,
}

#[contractevent(topics = ["bond_slash"], data_format = "vec")]
#[derive(Clone)]
pub struct BondSlashed {
    pub merchant: Address,
    pub vault: Address,
    pub principal: i128,
    pub penalty: i128,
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
    if max_per_tx <= 0 || dispute_window == 0 || dispute_window > MAX_DISPUTE_WINDOW {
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

fn read_bond(env: &Env, merchant: &Address, token_addr: &Address) -> MerchantBond {
    env.storage()
        .persistent()
        .get(&DataKey::Bond(merchant.clone(), token_addr.clone()))
        .unwrap_or(MerchantBond {
            staked: 0,
            locked: 0,
            settled_count: 0,
            disputed_count: 0,
            total_volume: 0,
            slashed_total: 0,
        })
}

fn write_bond(env: &Env, merchant: &Address, token_addr: &Address, bond: &MerchantBond) {
    let key = DataKey::Bond(merchant.clone(), token_addr.clone());
    let ps = env.storage().persistent();
    ps.set(&key, bond);
    ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn bond_amounts(amount: i128) -> (i128, i128) {
    let penalty = amount
        .checked_mul(SLASH_BPS)
        .unwrap_or_else(|| panic!("overflow"))
        / BPS_DENOM;
    let locked_total = amount
        .checked_add(penalty)
        .unwrap_or_else(|| panic!("overflow"));
    (penalty, locked_total)
}

#[contract]
pub struct AgentEscrowModule;

#[contractimpl]
impl AgentEscrowModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "x402escrow"),
            version: 2,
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
        let ps = env.storage().persistent();
        ps.remove(&DataKey::Defaults(vault.clone()));
        // Bump generation so prior agent policies and consensus thresholds are cleared on reinstall.
        let next_gen = read_gen(&env, &vault).wrapping_add(1);
        let gkey = DataKey::Gen(vault);
        ps.set(&gkey, &next_gen);
        ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn extend(env: Env, vault: Address) {
        let ps = env.storage().persistent();
        let dk = DataKey::Defaults(vault.clone());
        if ps.has(&dk) {
            ps.extend_ttl(&dk, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let gk = DataKey::Gen(vault);
        if ps.has(&gk) {
            ps.extend_ttl(&gk, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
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
        if enabled
            && (max_per_tx <= 0
                || dispute_window == 0
                || dispute_window > MAX_DISPUTE_WINDOW
                || allowlist.len() > MAX_ALLOWLIST
                || auditor.as_ref() == Some(&agent))
        {
            panic!("agent_cfg");
        }
        let gen = read_gen(&env, &vault);
        let key = DataKey::Agent(vault, gen, agent.clone());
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

    pub fn set_consensus_threshold(env: Env, vault: Address, agent: Address, threshold: i128) {
        vault.require_auth();
        if threshold < 0 {
            panic!("threshold");
        }
        let gen = read_gen(&env, &vault);
        let key = DataKey::Consensus(vault, gen, agent);
        let ps = env.storage().persistent();
        if threshold == 0 {
            ps.remove(&key);
        } else {
            ps.set(&key, &threshold);
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn get_consensus_threshold(env: Env, vault: Address, agent: Address) -> i128 {
        let gen = read_gen(&env, &vault);
        env.storage()
            .persistent()
            .get(&DataKey::Consensus(vault, gen, agent))
            .unwrap_or(0)
    }

    pub fn kill_agent(env: Env, vault: Address, agent: Address) {
        vault.require_auth();
        let gen = read_gen(&env, &vault);
        let key = DataKey::Agent(vault, gen, agent);
        let ps = env.storage().persistent();
        let mut pol: AgentPolicy = ps.get(&key).unwrap_or_else(|| panic!("no_agent"));
        pol.enabled = false;
        ps.set(&key, &pol);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    // ---------- Merchant Bond Staking & Reputation ----------

    pub fn stake_bond(env: Env, merchant: Address, token_addr: Address, amount: i128) {
        merchant.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        let me = env.current_contract_address();
        let tc = token::TokenClient::new(&env, &token_addr);
        let before = tc.balance(&me);
        tc.transfer(&merchant, &me, &amount);
        let after = tc.balance(&me);
        let received = after.saturating_sub(before);
        if received <= 0 {
            panic!("amount");
        }
        let mut bond = read_bond(&env, &merchant, &token_addr);
        bond.staked = bond.staked.checked_add(received).unwrap_or_else(|| panic!("overflow"));
        write_bond(&env, &merchant, &token_addr, &bond);
    }

    pub fn withdraw_bond(env: Env, merchant: Address, token_addr: Address, amount: i128) {
        merchant.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        let mut bond = read_bond(&env, &merchant, &token_addr);
        let free = bond.staked.saturating_sub(bond.locked);
        if amount > free {
            panic!("bond_locked");
        }
        bond.staked = bond.staked.saturating_sub(amount);
        write_bond(&env, &merchant, &token_addr, &bond);
        token::TokenClient::new(&env, &token_addr).transfer(
            &env.current_contract_address(),
            &merchant,
            &amount,
        );
    }

    pub fn get_merchant_bond(
        env: Env,
        merchant: Address,
        token_addr: Address,
    ) -> Option<MerchantBond> {
        env.storage()
            .persistent()
            .get(&DataKey::Bond(merchant, token_addr))
    }

    // ---------- Payment Proposals (Standard, Bonded Instant, Dual-Agent Consensus) ----------

    pub fn propose_payment(
        env: Env,
        vault: Address,
        agent: Address,
        token_addr: Address,
        merchant: Address,
        amount: i128,
        memo_hash: BytesN<32>,
    ) -> u64 {
        Self::propose_bonded_payment(env, vault, agent, token_addr, merchant, amount, memo_hash, false)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn propose_bonded_payment(
        env: Env,
        vault: Address,
        agent: Address,
        token_addr: Address,
        merchant: Address,
        amount: i128,
        memo_hash: BytesN<32>,
        instant_bond: bool,
    ) -> u64 {
        agent.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let pol: AgentPolicy = ps
            .get(&DataKey::Agent(vault.clone(), gen, agent.clone()))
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
        if merchant == me || merchant == vault {
            panic!("merchant");
        }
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

        let threshold: i128 = ps
            .get(&DataKey::Consensus(vault.clone(), gen, agent.clone()))
            .unwrap_or(0);
        let need_consensus = threshold > 0 && amount > threshold;
        let (status, bonded_instant) = if need_consensus {
            if pol.auditor.is_none() {
                panic!("no_auditor");
            }
            (STATUS_PENDING_AUDITOR, false)
        } else if instant_bond {
            // C-01: Bonded-instant slashing requires a pre-agreed neutral auditor snapshotted at creation.
            if pol.auditor.is_none() {
                panic!("no_auditor");
            }
            // Merchant must explicitly opt into bonded instant settlement and collateralize 1.2x (principal + penalty).
            merchant.require_auth();
            let (_, required_bond) = bond_amounts(amount);
            let mut bond = read_bond(&env, &merchant, &token_addr);
            if bond.staked.saturating_sub(bond.locked) < required_bond {
                panic!("insufficient_bond");
            }
            bond.locked = bond
                .locked
                .checked_add(required_bond)
                .unwrap_or_else(|| panic!("overflow"));
            write_bond(&env, &merchant, &token_addr, &bond);
            tc.transfer(&me, &merchant, &amount);
            (STATUS_OPEN, true)
        } else {
            (STATUS_OPEN, false)
        };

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
            status,
            memo_hash,
            bonded_instant,
            auditor: pol.auditor.clone(),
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
            status,
            bonded_instant,
        }
        .publish(&env);
        id
    }

    pub fn auditor_approve(env: Env, escrow_id: u64, auditor: Address) {
        auditor.require_auth();
        let ps = env.storage().persistent();
        let ekey = DataKey::Escrow(escrow_id);
        let mut rec: EscrowRecord = ps.get(&ekey).unwrap_or_else(|| panic!("no_escrow"));
        if rec.status != STATUS_PENDING_AUDITOR {
            panic!("not_pending_auditor");
        }
        if rec.auditor != Some(auditor) {
            panic!("unauthorized");
        }
        let gen = read_gen(&env, &rec.vault);
        let window = ps
            .get::<_, AgentPolicy>(&DataKey::Agent(rec.vault.clone(), gen, rec.agent.clone()))
            .map(|p| p.dispute_window)
            .unwrap_or(DEFAULT_DISPUTE_WINDOW);
        rec.status = STATUS_OPEN;
        rec.settle_after = env.ledger().sequence().saturating_add(window);
        ps.set(&ekey, &rec);
        ps.extend_ttl(&ekey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn dispute(env: Env, escrow_id: u64, caller: Address) {
        caller.require_auth();
        let ps = env.storage().persistent();
        let ekey = DataKey::Escrow(escrow_id);
        let mut rec: EscrowRecord = ps.get(&ekey).unwrap_or_else(|| panic!("no_escrow"));
        let prev_status = rec.status;
        if prev_status != STATUS_OPEN && prev_status != STATUS_PENDING_AUDITOR {
            panic!("closed");
        }
        if prev_status == STATUS_OPEN && env.ledger().sequence() >= rec.settle_after {
            panic!("window_closed");
        }
        // C-01: Use immutable snapshotted auditor from EscrowRecord (never live DataKey::Agent).
        let auditor_opt = rec.auditor.clone();
        let is_auditor = auditor_opt.as_ref().map(|a| *a == caller).unwrap_or(false);
        if rec.bonded_instant {
            if !is_auditor {
                panic!("auditor_required");
            }
        } else if caller != rec.vault && !is_auditor {
            panic!("unauthorized");
        }
        rec.status = STATUS_DISPUTED;
        ps.set(&ekey, &rec);
        ps.extend_ttl(&ekey, TTL_THRESHOLD, TTL_EXTEND_TO);

        let mut bond = read_bond(&env, &rec.merchant, &rec.token);
        let mut refund = rec.amount;
        let penalty: i128;
        if rec.bonded_instant && prev_status == STATUS_OPEN {
            let (pen, locked_total) = bond_amounts(rec.amount);
            penalty = pen;
            bond.locked = bond
                .locked
                .checked_sub(locked_total)
                .unwrap_or_else(|| panic!("bond_underflow"));
            bond.staked = bond
                .staked
                .checked_sub(locked_total)
                .unwrap_or_else(|| panic!("bond_underflow"));
            bond.slashed_total = bond.slashed_total.saturating_add(locked_total);
            refund = locked_total;
            bond.disputed_count = bond.disputed_count.saturating_add(1);
            write_bond(&env, &rec.merchant, &rec.token, &bond);
        } else {
            // Never slash merchant bond or mutate global reputation for unbonded / PENDING_AUDITOR escrows.
            penalty = 0;
        }

        token::TokenClient::new(&env, &rec.token).transfer(
            &env.current_contract_address(),
            &rec.vault,
            &refund,
        );
        if penalty > 0 || rec.bonded_instant {
            BondSlashed {
                merchant: rec.merchant,
                vault: rec.vault,
                principal: rec.amount,
                penalty,
            }
            .publish(&env);
        }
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

        if rec.bonded_instant {
            let mut bond = read_bond(&env, &rec.merchant, &rec.token);
            bond.settled_count = bond.settled_count.saturating_add(1);
            bond.total_volume = bond.total_volume.saturating_add(rec.amount);
            let (_, locked_total) = bond_amounts(rec.amount);
            bond.locked = bond
                .locked
                .checked_sub(locked_total)
                .unwrap_or_else(|| panic!("bond_underflow"));
            write_bond(&env, &rec.merchant, &rec.token, &bond);
        }

        if !rec.bonded_instant {
            token::TokenClient::new(&env, &rec.token).transfer(
                &env.current_contract_address(),
                &rec.merchant,
                &rec.amount,
            );
        }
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
        let gen = read_gen(&env, &vault);
        env.storage()
            .persistent()
            .get(&DataKey::Agent(vault, gen, agent))
    }

    pub fn get_escrow(env: Env, escrow_id: u64) -> Option<EscrowRecord> {
        env.storage().persistent().get(&DataKey::Escrow(escrow_id))
    }
}
