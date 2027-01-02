//! Bell Vault OS Reference Plugin — Social Recovery (M-of-N Guardians + Timelock).
//! Multi-tenant singleton providing seedless guardian quorum recovery, single-use
//! validator auth (`social-recovery-v1`), and instant guardian emergency freeze.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    invoke_module_freeze, invoke_module_reset_pq, invoke_module_rotate_owner,
    invoke_module_unfreeze, ModuleManifest, CAP_EMERGENCY_FREEZE, CAP_RECOVERY, CAP_VALIDATE_AUTH,
    MODULE_KIND_GUARDIAN, MODULE_KIND_VALIDATOR, TTL_EXTEND_TO, TTL_THRESHOLD,
    VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, Address, Bytes, BytesN, Env, String,
    Symbol, Vec,
};

pub const MAX_GUARDIANS: u32 = 7;
pub const VALIDATOR_MARKER: &[u8] = b"social-recovery-v1";

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RecoveryConfig {
    pub guardians: Vec<Address>,
    pub threshold: u32,
    pub timelock_ledgers: u32,
    pub enabled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RecoveryProposal {
    pub id: u64,
    pub new_owner: Address,
    pub approved_digest: Option<BytesN<32>>,
    pub approvals: Vec<Address>,
    pub proposed_at: u32,
    pub executable_at: u32,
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
    pub fn Proposal(vault: Address, gen: u32, prop_id: u64) -> (u32, Address, u32, u64) {
        (2, vault, gen, prop_id)
    }
    #[inline(always)]
    pub fn NextPropId(vault: Address) -> (u32, Address) {
        (3, vault)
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

fn read_next_prop_id(env: &Env, vault: &Address) -> u64 {
    env.storage()
        .persistent()
        .get(&DataKey::NextPropId(vault.clone()))
        .unwrap_or(0u64)
}

#[contractevent(topics = ["rec_prop"], data_format = "vec")]
#[derive(Clone)]
pub struct RecoveryProposed {
    pub vault: Address,
    pub proposal_id: u64,
    pub guardian: Address,
    pub new_owner: Address,
    pub has_digest: bool,
    pub executable_at: u32,
}

#[contractevent(topics = ["rec_appr"], data_format = "vec")]
#[derive(Clone)]
pub struct RecoveryApproved {
    pub vault: Address,
    pub proposal_id: u64,
    pub guardian: Address,
    pub approvals: u32,
}

#[contractevent(topics = ["rec_done"], data_format = "vec")]
#[derive(Clone)]
pub struct RecoveryFinalized {
    pub vault: Address,
    pub proposal_id: u64,
    pub new_owner: Address,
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

fn validate_config(
    vault: &Address,
    guardians: &Vec<Address>,
    threshold: u32,
    timelock_ledgers: u32,
) {
    let count = guardians.len();
    if count == 0 || count > MAX_GUARDIANS {
        panic!("guardian_count");
    }
    if threshold == 0 || threshold > count {
        panic!("threshold");
    }
    if timelock_ledgers == 0 {
        panic!("timelock");
    }
    for i in 0..count {
        let g = guardians.get(i).unwrap();
        if &g == vault {
            panic!("self_guardian");
        }
        for j in (i + 1)..count {
            if g == guardians.get(j).unwrap() {
                panic!("dup_guardian");
            }
        }
    }
}

fn decode_install_cfg(env: &Env, vault: &Address, config: &Bytes) -> Option<RecoveryConfig> {
    if config.is_empty() {
        return None;
    }
    if config.len() < 9 {
        panic!("config_len");
    }
    let mut t_b = [0u8; 4];
    let mut tl_b = [0u8; 4];
    config.slice(0..4).copy_into_slice(&mut t_b);
    config.slice(4..8).copy_into_slice(&mut tl_b);
    let threshold = u32::from_be_bytes(t_b);
    let timelock_ledgers = u32::from_be_bytes(tl_b);
    let count = config.get(8).unwrap() as u32;
    let expected = 9u32 + count * 56u32;
    if config.len() != expected {
        panic!("config_len");
    }
    let mut guardians = Vec::new(env);
    for i in 0..count {
        let off = 9 + i * 56;
        let mut ab = [0u8; 56];
        config.slice(off..(off + 56)).copy_into_slice(&mut ab);
        let addr = Address::from_string(&String::from_bytes(env, &ab));
        guardians.push_back(addr);
    }
    validate_config(vault, &guardians, threshold, timelock_ledgers);
    Some(RecoveryConfig {
        guardians,
        threshold,
        timelock_ledgers,
        enabled: true,
    })
}

fn read_cfg(env: &Env, vault: &Address) -> RecoveryConfig {
    env.storage()
        .persistent()
        .get(&DataKey::Config(vault.clone()))
        .unwrap_or_else(|| panic!("no_cfg"))
}

fn is_ready_inner(env: &Env, cfg: &RecoveryConfig, prop: &RecoveryProposal) -> bool {
    cfg.enabled
        && !prop.executed
        && !prop.cancelled
        && prop.approvals.len() >= cfg.threshold
        && env.ledger().sequence() >= prop.executable_at
}

#[contract]
pub struct SocialRecoveryModule;

#[contractimpl]
impl SocialRecoveryModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "socialrec"),
            version: 2,
            kind_mask: MODULE_KIND_GUARDIAN | MODULE_KIND_VALIDATOR,
            requested_caps: CAP_EMERGENCY_FREEZE | CAP_VALIDATE_AUTH | CAP_RECOVERY,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        if let Some(cfg) = decode_install_cfg(&env, &vault, &config) {
            let key = DataKey::Config(vault);
            let ps = env.storage().persistent();
            ps.set(&key, &cfg);
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        let ps = env.storage().persistent();
        ps.remove(&DataKey::Config(vault.clone()));
        let next_gen = read_gen(&env, &vault).wrapping_add(1);
        let gkey = DataKey::Gen(vault);
        ps.set(&gkey, &next_gen);
        ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);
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
        let nk = DataKey::NextPropId(vault);
        if ps.has(&nk) {
            ps.extend_ttl(&nk, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn set_guardians(
        env: Env,
        vault: Address,
        guardians: Vec<Address>,
        threshold: u32,
        timelock_ledgers: u32,
    ) {
        vault.require_auth();
        validate_config(&vault, &guardians, threshold, timelock_ledgers);
        let ps = env.storage().persistent();
        let ckey = DataKey::Config(vault.clone());
        ps.set(
            &ckey,
            &RecoveryConfig {
                guardians,
                threshold,
                timelock_ledgers,
                enabled: true,
            },
        );
        ps.extend_ttl(&ckey, TTL_THRESHOLD, TTL_EXTEND_TO);
        // Bump generation to atomically invalidate all prior proposals.
        let next_gen = read_gen(&env, &vault).wrapping_add(1);
        let gkey = DataKey::Gen(vault);
        ps.set(&gkey, &next_gen);
        ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn guardian_freeze(env: Env, vault: Address, guardian: Address, reason_code: u32) {
        guardian.require_auth();
        let cfg = read_cfg(&env, &vault);
        if !cfg.enabled || !contains_addr(&cfg.guardians, &guardian) {
            panic!("not_guardian");
        }
        invoke_module_freeze(&env, &vault, &env.current_contract_address(), reason_code);
    }

    pub fn propose_recovery(
        env: Env,
        vault: Address,
        guardian: Address,
        new_owner: Address,
        recovery_digest: Option<BytesN<32>>,
    ) -> u64 {
        guardian.require_auth();
        let cfg = read_cfg(&env, &vault);
        if !cfg.enabled || !contains_addr(&cfg.guardians, &guardian) {
            panic!("not_guardian");
        }
        if new_owner == vault {
            panic!("self_owner");
        }
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let id_key = DataKey::NextPropId(vault.clone());
        let prop_id = ps.get::<_, u64>(&id_key).unwrap_or(0u64).saturating_add(1);
        ps.set(&id_key, &prop_id);
        ps.extend_ttl(&id_key, TTL_THRESHOLD, TTL_EXTEND_TO);

        let now = env.ledger().sequence();
        let executable_at = now.saturating_add(cfg.timelock_ledgers);
        let mut approvals = Vec::new(&env);
        approvals.push_back(guardian.clone());

        let has_digest = recovery_digest.is_some();
        let prop = RecoveryProposal {
            id: prop_id,
            new_owner: new_owner.clone(),
            approved_digest: recovery_digest,
            approvals,
            proposed_at: now,
            executable_at,
            executed: false,
            cancelled: false,
        };
        let pkey = DataKey::Proposal(vault.clone(), gen, prop_id);
        ps.set(&pkey, &prop);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);

        RecoveryProposed {
            vault,
            proposal_id: prop_id,
            guardian,
            new_owner,
            has_digest,
            executable_at,
        }
        .publish(&env);

        prop_id
    }

    pub fn approve_recovery(
        env: Env,
        vault: Address,
        proposal_id: u64,
        guardian: Address,
        expected_new_owner: Address,
        expected_digest: Option<BytesN<32>>,
    ) -> u32 {
        guardian.require_auth();
        let cfg = read_cfg(&env, &vault);
        if !cfg.enabled || !contains_addr(&cfg.guardians, &guardian) {
            panic!("not_guardian");
        }
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let pkey = DataKey::Proposal(vault.clone(), gen, proposal_id);
        let mut prop: RecoveryProposal = ps.get(&pkey).unwrap_or_else(|| panic!("no_proposal"));
        if prop.executed || prop.cancelled {
            panic!("proposal_closed");
        }
        if prop.new_owner != expected_new_owner {
            panic!("owner_mismatch");
        }
        // H-04: Bind approved_digest so a rogue guardian cannot attach an arbitrary auth digest.
        if prop.approved_digest != expected_digest {
            panic!("digest_mismatch");
        }
        if contains_addr(&prop.approvals, &guardian) {
            panic!("already_approved");
        }
        prop.approvals.push_back(guardian.clone());
        let count = prop.approvals.len();
        ps.set(&pkey, &prop);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);

        RecoveryApproved {
            vault,
            proposal_id: prop.id,
            guardian,
            approvals: count,
        }
        .publish(&env);

        count
    }

    pub fn cancel_recovery(env: Env, vault: Address, proposal_id: u64) {
        vault.require_auth();
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let pkey = DataKey::Proposal(vault, gen, proposal_id);
        let mut prop: RecoveryProposal = ps.get(&pkey).unwrap_or_else(|| panic!("no_proposal"));
        if prop.executed {
            panic!("proposal_closed");
        }
        prop.cancelled = true;
        ps.set(&pkey, &prop);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// Read-only validator check (never mutates state on unauthenticated calls).
    /// Accepts `VALIDATOR_MARKER` (legacy, checks latest proposal) or
    /// `VALIDATOR_MARKER || proposal_id_be_u64` (recommended, immune to single-guardian DoS).
    pub fn validate_auth(env: Env, vault: Address, digest: BytesN<32>, sig_data: Bytes) -> bool {
        let marker_len = VALIDATOR_MARKER.len() as u32;
        if sig_data.len() != marker_len && sig_data.len() != marker_len + 8 {
            return false;
        }
        let prefix = sig_data.slice(0..marker_len);
        if prefix != Bytes::from_slice(&env, VALIDATOR_MARKER) {
            return false;
        }
        let ps = env.storage().persistent();
        let cfg: RecoveryConfig = match ps.get(&DataKey::Config(vault.clone())) {
            Some(c) => c,
            None => return false,
        };
        let gen = read_gen(&env, &vault);
        let target_id = if sig_data.len() == marker_len + 8 {
            let mut id_bytes = [0u8; 8];
            sig_data.slice(marker_len..marker_len + 8).copy_into_slice(&mut id_bytes);
            u64::from_be_bytes(id_bytes)
        } else {
            read_next_prop_id(&env, &vault)
        };
        if target_id == 0 {
            return false;
        }
        let prop: RecoveryProposal = match ps.get(&DataKey::Proposal(vault, gen, target_id)) {
            Some(p) => p,
            None => return false,
        };
        is_ready_inner(&env, &cfg, &prop) && prop.approved_digest.as_ref() == Some(&digest)
    }

    pub fn finalize_recovery(env: Env, vault: Address, proposal_id: u64) -> Address {
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let cfg = read_cfg(&env, &vault);
        let pkey = DataKey::Proposal(vault.clone(), gen, proposal_id);
        let mut prop: RecoveryProposal = ps.get(&pkey).unwrap_or_else(|| panic!("no_proposal"));
        if prop.approved_digest.is_some() {
            panic!("digest_proposal");
        }
        if !is_ready_inner(&env, &cfg, &prop) {
            panic!("not_ready");
        }
        prop.executed = true;
        ps.set(&pkey, &prop);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);
        // VOS-04: Bump generation on recovery finalization to atomically invalidate all other
        // concurrent recovery proposals and digest-validator approvals from the old owner epoch.
        let next_gen = gen.wrapping_add(1);
        let gkey = DataKey::Gen(vault.clone());
        ps.set(&gkey, &next_gen);
        ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);

        let me = env.current_contract_address();
        invoke_module_unfreeze(&env, &vault, &me);
        invoke_module_rotate_owner(&env, &vault, &me, &prop.new_owner);
        // H-04: Clear stale ML-DSA-44 key so the recovered owner can immediately re-arm PQ Shield.
        invoke_module_reset_pq(&env, &vault, &me);

        RecoveryFinalized {
            vault,
            proposal_id: prop.id,
            new_owner: prop.new_owner.clone(),
        }
        .publish(&env);
        prop.new_owner
    }

    pub fn get_config(env: Env, vault: Address) -> Option<RecoveryConfig> {
        env.storage().persistent().get(&DataKey::Config(vault))
    }

    pub fn get_proposal(env: Env, vault: Address, proposal_id: u64) -> Option<RecoveryProposal> {
        let gen = read_gen(&env, &vault);
        env.storage()
            .persistent()
            .get(&DataKey::Proposal(vault, gen, proposal_id))
    }

    pub fn is_recovery_ready(env: Env, vault: Address, proposal_id: u64) -> bool {
        let ps = env.storage().persistent();
        let cfg: RecoveryConfig = match ps.get(&DataKey::Config(vault.clone())) {
            Some(c) => c,
            None => return false,
        };
        let gen = read_gen(&env, &vault);
        let prop: RecoveryProposal = match ps.get(&DataKey::Proposal(vault, gen, proposal_id)) {
            Some(p) => p,
            None => return false,
        };
        is_ready_inner(&env, &cfg, &prop)
    }
}
