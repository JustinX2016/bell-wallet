//! Bell Vault OS Reference Plugin — M-of-N Team Treasury.
//! Multi-tenant singleton enabling multi-signer spend approvals with an optional
//! auto-limit policy hook (`pre_check` denies direct transfers above `auto_limit`).
//! Approvals explicitly bind `(expected_to, expected_amount)` to block front-run swaps,
//! execution is permissionless once quorum is met (Checks-Effects-Interactions), and
//! uninstalling or rotating signers bumps per-vault generation to void stale proposals.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    ActionSummary, ModuleManifest, PolicyVerdict, CAP_EXEC_TRANSFER, CAP_PRE_EXEC_HOOK,
    MODULE_KIND_EXECUTOR, MODULE_KIND_POLICY_HOOK, TTL_EXTEND_TO, TTL_THRESHOLD,
    VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, vec, Address, Bytes, Env, IntoVal, String,
    Symbol, Vec,
};

pub const MAX_SIGNERS: u32 = 7;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TreasuryConfig {
    pub signers: Vec<Address>,
    pub threshold: u32,
    pub auto_limit: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SpendProposal {
    pub id: u64,
    pub vault: Address,
    pub proposer: Address,
    pub token: Address,
    pub to: Address,
    pub amount: i128,
    pub memo: Symbol,
    pub approvals: Vec<Address>,
    pub created_at: u32,
    pub executed: bool,
    pub cancelled: bool,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    #[inline(always)]
    pub fn Config(vault: Address) -> (u32, Address) {
        (1, vault)
    }
    #[inline(always)]
    pub fn Gen(vault: Address) -> (u32, Address) {
        (2, vault)
    }
    #[inline(always)]
    pub fn PropCount(vault: Address) -> (u32, Address) {
        (3, vault)
    }
    #[inline(always)]
    pub fn Proposal(vault: Address, gen: u32, prop_id: u64) -> (u32, Address, u32, u64) {
        (4, vault, gen, prop_id)
    }
}

#[contractevent(topics = ["tr_prop"], data_format = "vec")]
#[derive(Clone)]
pub struct TreasuryProposed {
    pub vault: Address,
    pub proposal_id: u64,
    pub proposer: Address,
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["tr_exec"], data_format = "vec")]
#[derive(Clone)]
pub struct TreasuryExecuted {
    pub vault: Address,
    pub proposal_id: u64,
    pub to: Address,
    pub amount: i128,
}

fn contains_addr(list: &Vec<Address>, target: &Address) -> bool {
    for i in 0..list.len() {
        if let Some(item) = list.get(i) {
            if &item == target {
                return true;
            }
        }
    }
    false
}

fn read_gen(env: &Env, vault: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::Gen(vault.clone()))
        .unwrap_or(0u32)
}

fn read_prop_count(env: &Env, vault: &Address) -> u64 {
    env.storage()
        .persistent()
        .get(&DataKey::PropCount(vault.clone()))
        .unwrap_or(0u64)
}

fn validate_config(vault: &Address, signers: &Vec<Address>, threshold: u32, auto_limit: i128) {
    let count = signers.len();
    if count == 0 || count > MAX_SIGNERS {
        panic!("signer_count");
    }
    if threshold == 0 || threshold > count {
        panic!("threshold");
    }
    if auto_limit < 0 {
        panic!("auto_limit");
    }
    for i in 0..count {
        let s = signers.get(i).unwrap();
        if &s == vault {
            panic!("self_signer");
        }
        for j in (i + 1)..count {
            if s == signers.get(j).unwrap() {
                panic!("dup_signer");
            }
        }
    }
}

/// Binary install config:
/// threshold (u32 BE 4B) || auto_limit (i128 BE 16B) || count (u8 1B) || signer_1..N (56B StrKey each)
fn decode_install_cfg(env: &Env, vault: &Address, config: &Bytes) -> Option<TreasuryConfig> {
    if config.is_empty() {
        return None;
    }
    if config.len() < 21 {
        panic!("config_len");
    }
    let mut t_b = [0u8; 4];
    let mut lim_b = [0u8; 16];
    config.slice(0..4).copy_into_slice(&mut t_b);
    config.slice(4..20).copy_into_slice(&mut lim_b);
    let threshold = u32::from_be_bytes(t_b);
    let auto_limit = i128::from_be_bytes(lim_b);
    let count = config.get(20).unwrap() as u32;
    let expected = 21u32 + count * 56u32;
    if config.len() != expected {
        panic!("config_len");
    }
    let mut signers = Vec::new(env);
    for i in 0..count {
        let off = 21 + i * 56;
        let mut ab = [0u8; 56];
        config.slice(off..(off + 56)).copy_into_slice(&mut ab);
        let addr = Address::from_string(&String::from_bytes(env, &ab));
        signers.push_back(addr);
    }
    validate_config(vault, &signers, threshold, auto_limit);
    Some(TreasuryConfig {
        signers,
        threshold,
        auto_limit,
    })
}

fn read_cfg(env: &Env, vault: &Address) -> TreasuryConfig {
    env.storage()
        .persistent()
        .get(&DataKey::Config(vault.clone()))
        .unwrap_or_else(|| panic!("no_cfg"))
}

#[contract]
pub struct TeamTreasuryModule;

#[contractimpl]
impl TeamTreasuryModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "treasury"),
            version: 1,
            kind_mask: MODULE_KIND_EXECUTOR | MODULE_KIND_POLICY_HOOK,
            requested_caps: CAP_EXEC_TRANSFER | CAP_PRE_EXEC_HOOK,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        if let Some(cfg) = decode_install_cfg(&env, &vault, &config) {
            let ck = DataKey::Config(vault);
            let ps = env.storage().persistent();
            ps.set(&ck, &cfg);
            ps.extend_ttl(&ck, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        let ps = env.storage().persistent();
        ps.remove(&DataKey::Config(vault.clone()));
        let next_gen = read_gen(&env, &vault).wrapping_add(1);
        let gk = DataKey::Gen(vault);
        ps.set(&gk, &next_gen);
        ps.extend_ttl(&gk, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn extend(env: Env, vault: Address) {
        let ps = env.storage().persistent();
        let ck = DataKey::Config(vault.clone());
        if ps.has(&ck) {
            ps.extend_ttl(&ck, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let gk = DataKey::Gen(vault.clone());
        if ps.has(&gk) {
            ps.extend_ttl(&gk, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let pc = DataKey::PropCount(vault);
        if ps.has(&pc) {
            ps.extend_ttl(&pc, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn pre_check(
        env: Env,
        vault: Address,
        caller: Address,
        action: ActionSummary,
    ) -> PolicyVerdict {
        // C-02: Enforce treasury M-of-N across ALL value-moving actions (ACTION_TRANSFER,
        // ACTION_AUTH_TRANSFER, and SEP-41 ACTION_CALL).
        if action.amount <= 0 && action.token.is_none() {
            return PolicyVerdict::Allow;
        }
        if caller == env.current_contract_address() {
            return PolicyVerdict::Allow;
        }
        let ps = env.storage().persistent();
        // BLIND-02: Fail closed when config is missing/archived, and enforce auto_limit == 0
        // (0 direct spend = 100% M-of-N required).
        let cfg: TreasuryConfig = match ps.get(&DataKey::Config(vault)) {
            Some(c) => c,
            None => return PolicyVerdict::Deny(403),
        };
        if action.amount > cfg.auto_limit {
            return PolicyVerdict::Deny(403);
        }
        PolicyVerdict::Allow
    }

    pub fn configure_treasury(
        env: Env,
        vault: Address,
        signers: Vec<Address>,
        threshold: u32,
        auto_limit: i128,
    ) {
        vault.require_auth();
        validate_config(&vault, &signers, threshold, auto_limit);
        let ps = env.storage().persistent();
        let cfg = TreasuryConfig {
            signers,
            threshold,
            auto_limit,
        };
        let ck = DataKey::Config(vault.clone());
        ps.set(&ck, &cfg);
        ps.extend_ttl(&ck, TTL_THRESHOLD, TTL_EXTEND_TO);
        // Rotating signers or thresholds invalidates all prior pending proposals.
        let next_gen = read_gen(&env, &vault).wrapping_add(1);
        let gk = DataKey::Gen(vault);
        ps.set(&gk, &next_gen);
        ps.extend_ttl(&gk, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    #[allow(clippy::too_many_arguments)]
    pub fn propose_spend(
        env: Env,
        vault: Address,
        proposer: Address,
        token: Address,
        to: Address,
        amount: i128,
        memo: Symbol,
    ) -> u64 {
        proposer.require_auth();
        let cfg = read_cfg(&env, &vault);
        if !contains_addr(&cfg.signers, &proposer) {
            panic!("not_signer");
        }
        if amount <= 0 {
            panic!("amount");
        }
        if to == vault {
            panic!("self_transfer");
        }
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let next_id = read_prop_count(&env, &vault).saturating_add(1);
        let pck = DataKey::PropCount(vault.clone());
        ps.set(&pck, &next_id);
        ps.extend_ttl(&pck, TTL_THRESHOLD, TTL_EXTEND_TO);

        let mut approvals = Vec::new(&env);
        approvals.push_back(proposer.clone());
        let prop = SpendProposal {
            id: next_id,
            vault: vault.clone(),
            proposer: proposer.clone(),
            token,
            to: to.clone(),
            amount,
            memo,
            approvals,
            created_at: env.ledger().sequence(),
            executed: false,
            cancelled: false,
        };
        let pk = DataKey::Proposal(vault.clone(), gen, next_id);
        ps.set(&pk, &prop);
        ps.extend_ttl(&pk, TTL_THRESHOLD, TTL_EXTEND_TO);

        TreasuryProposed {
            vault,
            proposal_id: next_id,
            proposer,
            to,
            amount,
        }
        .publish(&env);

        next_id
    }

    pub fn approve_spend(
        env: Env,
        vault: Address,
        proposal_id: u64,
        signer: Address,
        expected_to: Address,
        expected_amount: i128,
    ) -> u32 {
        signer.require_auth();
        let cfg = read_cfg(&env, &vault);
        if !contains_addr(&cfg.signers, &signer) {
            panic!("not_signer");
        }
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let pk = DataKey::Proposal(vault, gen, proposal_id);
        let mut prop: SpendProposal = ps.get(&pk).unwrap_or_else(|| panic!("no_proposal"));
        if prop.executed || prop.cancelled {
            panic!("prop_closed");
        }
        // Explicit recipient/amount binding stops bait-and-switch front-running.
        if prop.to != expected_to || prop.amount != expected_amount {
            panic!("prop_mismatch");
        }
        if contains_addr(&prop.approvals, &signer) {
            panic!("dup_approval");
        }
        prop.approvals.push_back(signer);
        let count = prop.approvals.len();
        ps.set(&pk, &prop);
        ps.extend_ttl(&pk, TTL_THRESHOLD, TTL_EXTEND_TO);
        count
    }

    pub fn execute_spend(env: Env, vault: Address, proposal_id: u64) -> u64 {
        let cfg = read_cfg(&env, &vault);
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let pk = DataKey::Proposal(vault.clone(), gen, proposal_id);
        let mut prop: SpendProposal = ps.get(&pk).unwrap_or_else(|| panic!("no_proposal"));
        if prop.executed || prop.cancelled {
            panic!("prop_closed");
        }
        if prop.approvals.len() < cfg.threshold {
            panic!("quorum");
        }

        // Checks-Effects-Interactions: mark executed before calling vault.
        prop.executed = true;
        ps.set(&pk, &prop);
        ps.extend_ttl(&pk, TTL_THRESHOLD, TTL_EXTEND_TO);

        let me = env.current_contract_address();
        let fn_mt = Symbol::new(&env, "module_transfer");
        let ret: u64 = env.invoke_contract(
            &vault,
            &fn_mt,
            vec![
                &env,
                me.into_val(&env),
                prop.token.clone().into_val(&env),
                prop.to.clone().into_val(&env),
                prop.amount.into_val(&env),
            ],
        );

        TreasuryExecuted {
            vault,
            proposal_id,
            to: prop.to,
            amount: prop.amount,
        }
        .publish(&env);
        ret
    }

    pub fn cancel_spend(env: Env, vault: Address, proposal_id: u64, caller: Address) {
        caller.require_auth();
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let pk = DataKey::Proposal(vault.clone(), gen, proposal_id);
        let mut prop: SpendProposal = ps.get(&pk).unwrap_or_else(|| panic!("no_proposal"));
        if prop.executed || prop.cancelled {
            panic!("prop_closed");
        }
        if caller != vault && caller != prop.proposer {
            panic!("not_authorized");
        }
        prop.cancelled = true;
        ps.set(&pk, &prop);
        ps.extend_ttl(&pk, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn get_treasury(env: Env, vault: Address) -> Option<TreasuryConfig> {
        env.storage().persistent().get(&DataKey::Config(vault))
    }

    pub fn get_proposal(env: Env, vault: Address, proposal_id: u64) -> Option<SpendProposal> {
        let gen = read_gen(&env, &vault);
        env.storage()
            .persistent()
            .get(&DataKey::Proposal(vault, gen, proposal_id))
    }

    pub fn get_proposal_count(env: Env, vault: Address) -> u64 {
        read_prop_count(&env, &vault)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;
    use soroban_sdk::{contract, contractimpl, vec as svec};

    #[contract]
    struct MockVault;

    #[contractimpl]
    impl MockVault {
        pub fn module_transfer(
            _env: Env,
            _module: Address,
            _token: Address,
            _to: Address,
            _amount: i128,
        ) -> u64 {
            0
        }
    }

    #[test]
    fn treasury_quorum_and_policy_hook() {
        let env = Env::default();
        env.mock_all_auths();
        let mod_id = env.register(TeamTreasuryModule, ());
        let client = TeamTreasuryModuleClient::new(&env, &mod_id);
        let vault = env.register(MockVault, ());
        let token = Address::generate(&env);
        let to = Address::generate(&env);
        let s1 = Address::generate(&env);
        let s2 = Address::generate(&env);
        let s3 = Address::generate(&env);

        client.on_install(&vault, &Bytes::new(&env));
        client.configure_treasury(&vault, &svec![&env, s1.clone(), s2.clone(), s3.clone()], &2, &500);

        let small = ActionSummary {
            kind: bell_vault_sdk::ACTION_TRANSFER,
            target: token.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            token: Some(token.clone()),
            recipient: Some(to.clone()),
            amount: 400,
            auth_tier: 2,
        };
        assert_eq!(client.pre_check(&vault, &s1, &small), PolicyVerdict::Allow);

        let large = ActionSummary { amount: 600, ..small.clone() };
        assert_eq!(client.pre_check(&vault, &s1, &large), PolicyVerdict::Deny(403));
        assert_eq!(client.pre_check(&vault, &mod_id, &large), PolicyVerdict::Allow);

        // C-02: ACTION_CALL and ACTION_AUTH_TRANSFER above auto_limit MUST be denied.
        let large_call = ActionSummary { kind: bell_vault_sdk::ACTION_CALL, ..large.clone() };
        let large_auth = ActionSummary { kind: bell_vault_sdk::ACTION_AUTH_TRANSFER, ..large.clone() };
        assert_eq!(client.pre_check(&vault, &s1, &large_call), PolicyVerdict::Deny(403));
        assert_eq!(client.pre_check(&vault, &s1, &large_auth), PolicyVerdict::Deny(403));

        // BLIND-02: Missing config fails closed & auto_limit == 0 blocks all direct transfers.
        let uninit = Address::generate(&env);
        assert_eq!(client.pre_check(&uninit, &s1, &small), PolicyVerdict::Deny(403));
        client.configure_treasury(&vault, &svec![&env, s1.clone(), s2.clone(), s3], &2, &0);
        assert_eq!(client.pre_check(&vault, &s1, &small), PolicyVerdict::Deny(403));

        let pid = client.propose_spend(&vault, &s1, &token, &to, &2_000, &Symbol::new(&env, "payroll"));
        let count = client.approve_spend(&vault, &pid, &s2, &to, &2_000);
        assert_eq!(count, 2);
        assert_eq!(client.execute_spend(&vault, &pid), 0);
        assert!(client.get_proposal(&vault, &pid).unwrap().executed);
    }

    #[test]
    #[should_panic(expected = "prop_mismatch")]
    fn approve_binds_recipient_and_amount() {
        let env = Env::default();
        env.mock_all_auths();
        let mod_id = env.register(TeamTreasuryModule, ());
        let client = TeamTreasuryModuleClient::new(&env, &mod_id);
        let vault = env.register(MockVault, ());
        let token = Address::generate(&env);
        let to = Address::generate(&env);
        let s1 = Address::generate(&env);
        let s2 = Address::generate(&env);

        client.on_install(&vault, &Bytes::new(&env));
        client.configure_treasury(&vault, &svec![&env, s1.clone(), s2.clone()], &2, &100);
        let pid = client.propose_spend(&vault, &s1, &token, &to, &500, &Symbol::new(&env, "ops"));
        client.approve_spend(&vault, &pid, &s2, &to, &999);
    }

    #[test]
    #[should_panic(expected = "quorum")]
    fn execute_without_quorum_panics() {
        let env = Env::default();
        env.mock_all_auths();
        let mod_id = env.register(TeamTreasuryModule, ());
        let client = TeamTreasuryModuleClient::new(&env, &mod_id);
        let vault = env.register(MockVault, ());
        let token = Address::generate(&env);
        let to = Address::generate(&env);
        let s1 = Address::generate(&env);
        let s2 = Address::generate(&env);

        client.on_install(&vault, &Bytes::new(&env));
        client.configure_treasury(&vault, &svec![&env, s1.clone(), s2], &2, &100);
        let pid = client.propose_spend(&vault, &s1, &token, &to, &500, &Symbol::new(&env, "ops"));
        client.execute_spend(&vault, &pid);
    }

    #[test]
    #[should_panic(expected = "no_proposal")]
    fn signer_rotation_invalidates_stale_proposals() {
        let env = Env::default();
        env.mock_all_auths();
        let mod_id = env.register(TeamTreasuryModule, ());
        let client = TeamTreasuryModuleClient::new(&env, &mod_id);
        let vault = env.register(MockVault, ());
        let token = Address::generate(&env);
        let to = Address::generate(&env);
        let s1 = Address::generate(&env);
        let s2 = Address::generate(&env);
        let s3 = Address::generate(&env);

        client.on_install(&vault, &Bytes::new(&env));
        client.configure_treasury(&vault, &svec![&env, s1.clone(), s2.clone()], &2, &0);
        let pid = client.propose_spend(&vault, &s1, &token, &to, &500, &Symbol::new(&env, "ops"));
        client.configure_treasury(&vault, &svec![&env, s1, s3], &2, &0);
        client.execute_spend(&vault, &pid);
    }
}
