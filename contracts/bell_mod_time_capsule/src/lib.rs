//! Bell Vault OS Reference Plugin — Time Capsule & Linear Vesting Inheritance.
//! Multi-tenant singleton enabling dead-man-switch inheritance plans with optional
//! cliff and linear vesting. Enforces per-vault generation bumping on uninstall,
//! owner heartbeat resets before claims begin, and Checks-Effects-Interactions on claim.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    ModuleManifest, CAP_EXEC_TRANSFER, MODULE_KIND_EXECUTOR, TTL_EXTEND_TO, TTL_THRESHOLD,
    VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, vec, Address, Bytes, Env, IntoVal, Symbol,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CapsulePlan {
    pub vault: Address,
    pub token: Address,
    pub beneficiary: Address,
    pub total_amount: i128,
    pub claimed: i128,
    pub inactivity_ledgers: u32,
    pub cliff_ledgers: u32,
    pub vest_ledgers: u32,
    pub last_heartbeat: u32,
    pub active: bool,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    #[inline(always)]
    pub fn MinInactivity(vault: Address) -> (u32, Address) {
        (1, vault)
    }
    #[inline(always)]
    pub fn Plan(vault: Address, gen: u32) -> (u32, Address, u32) {
        (2, vault, gen)
    }
    #[inline(always)]
    pub fn Gen(vault: Address) -> (u32, Address) {
        (3, vault)
    }
}

#[contractevent(topics = ["cap_claim"], data_format = "vec")]
#[derive(Clone)]
pub struct CapsuleClaimed {
    pub vault: Address,
    pub beneficiary: Address,
    pub amount: i128,
    pub total_claimed: i128,
}

fn read_gen(env: &Env, vault: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::Gen(vault.clone()))
        .unwrap_or(0u32)
}

fn read_min_inactivity(env: &Env, vault: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::MinInactivity(vault.clone()))
        .unwrap_or(1u32)
}

fn decode_min_inactivity(config: &Bytes) -> u32 {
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
        panic!("inactivity");
    }
    v
}

#[contract]
pub struct TimeCapsuleModule;

#[contractimpl]
impl TimeCapsuleModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "timecap"),
            version: 1,
            kind_mask: MODULE_KIND_EXECUTOR,
            requested_caps: CAP_EXEC_TRANSFER,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        let min_inactivity = decode_min_inactivity(&config);
        let key = DataKey::MinInactivity(vault);
        let ps = env.storage().persistent();
        ps.set(&key, &min_inactivity);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        let ps = env.storage().persistent();
        ps.remove(&DataKey::MinInactivity(vault.clone()));
        let next_gen = read_gen(&env, &vault).wrapping_add(1);
        let gkey = DataKey::Gen(vault);
        ps.set(&gkey, &next_gen);
        ps.extend_ttl(&gkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn extend(env: Env, vault: Address) {
        let ps = env.storage().persistent();
        let mk = DataKey::MinInactivity(vault.clone());
        if ps.has(&mk) {
            ps.extend_ttl(&mk, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let gk = DataKey::Gen(vault.clone());
        let gen = ps.get(&gk).unwrap_or(0u32);
        if ps.has(&gk) {
            ps.extend_ttl(&gk, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let pk = DataKey::Plan(vault, gen);
        if ps.has(&pk) {
            ps.extend_ttl(&pk, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn configure_plan(
        env: Env,
        vault: Address,
        token: Address,
        beneficiary: Address,
        total_amount: i128,
        inactivity_ledgers: u32,
        cliff_ledgers: u32,
        vest_ledgers: u32,
    ) {
        vault.require_auth();
        if beneficiary == vault {
            panic!("self_beneficiary");
        }
        if total_amount <= 0 {
            panic!("amount");
        }
        let min_inact = read_min_inactivity(&env, &vault);
        if inactivity_ledgers == 0 || inactivity_ledgers < min_inact {
            panic!("inactivity");
        }
        if cliff_ledgers > vest_ledgers {
            panic!("cliff_gt_vest");
        }
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let plan = CapsulePlan {
            vault: vault.clone(),
            token,
            beneficiary,
            total_amount,
            claimed: 0,
            inactivity_ledgers,
            cliff_ledgers,
            vest_ledgers,
            last_heartbeat: env.ledger().sequence(),
            active: true,
        };
        let pkey = DataKey::Plan(vault, gen);
        ps.set(&pkey, &plan);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn heartbeat(env: Env, vault: Address) {
        vault.require_auth();
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let pkey = DataKey::Plan(vault, gen);
        let mut plan: CapsulePlan = ps.get(&pkey).unwrap_or_else(|| panic!("no_plan"));
        if !plan.active {
            panic!("plan_inactive");
        }
        if plan.claimed > 0 {
            panic!("already_claiming");
        }
        plan.last_heartbeat = env.ledger().sequence();
        ps.set(&pkey, &plan);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn cancel_plan(env: Env, vault: Address) {
        vault.require_auth();
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let pkey = DataKey::Plan(vault, gen);
        if !ps.has(&pkey) {
            panic!("no_plan");
        }
        ps.remove(&pkey);
    }

    pub fn claim(env: Env, vault: Address, beneficiary: Address) -> i128 {
        beneficiary.require_auth();
        let gen = read_gen(&env, &vault);
        let ps = env.storage().persistent();
        let pkey = DataKey::Plan(vault.clone(), gen);
        let mut plan: CapsulePlan = ps.get(&pkey).unwrap_or_else(|| panic!("no_plan"));
        if !plan.active {
            panic!("plan_inactive");
        }
        if plan.beneficiary != beneficiary {
            panic!("not_beneficiary");
        }
        let now = env.ledger().sequence();
        let unlock_at = plan.last_heartbeat.saturating_add(plan.inactivity_ledgers);
        if now < unlock_at {
            panic!("still_locked");
        }
        let vested = if plan.vest_ledgers == 0 {
            plan.total_amount
        } else {
            let elapsed = now.saturating_sub(unlock_at);
            if elapsed < plan.cliff_ledgers {
                panic!("cliff");
            }
            if elapsed >= plan.vest_ledgers {
                plan.total_amount
            } else {
                plan.total_amount
                    .checked_mul(elapsed as i128)
                    .unwrap_or_else(|| panic!("math_overflow"))
                    / (plan.vest_ledgers as i128)
            }
        };
        let claimable = vested.saturating_sub(plan.claimed);
        if claimable <= 0 {
            panic!("nothing_vested");
        }

        // Checks-Effects-Interactions: persist updated claimed balance before calling vault.
        plan.claimed = plan
            .claimed
            .checked_add(claimable)
            .unwrap_or_else(|| panic!("math_overflow"));
        if plan.claimed >= plan.total_amount {
            plan.active = false;
        }
        let total_claimed = plan.claimed;
        ps.set(&pkey, &plan);
        ps.extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND_TO);

        let me = env.current_contract_address();
        let fn_mt = Symbol::new(&env, "module_transfer");
        // M-04: Return claimable even when queued by AdaptivePolicy/VelocityGuard (ret > 0)
        // so deceased-owner inheritance claims are never permanently bricked.
        let _pending_id: u64 = env.invoke_contract(
            &vault,
            &fn_mt,
            vec![
                &env,
                me.into_val(&env),
                plan.token.clone().into_val(&env),
                beneficiary.clone().into_val(&env),
                claimable.into_val(&env),
            ],
        );

        CapsuleClaimed {
            vault,
            beneficiary,
            amount: claimable,
            total_claimed,
        }
        .publish(&env);

        claimable
    }

    pub fn get_plan(env: Env, vault: Address) -> Option<CapsulePlan> {
        let gen = read_gen(&env, &vault);
        env.storage().persistent().get(&DataKey::Plan(vault, gen))
    }

    pub fn get_beneficiary(env: Env, vault: Address) -> Option<Address> {
        let gen = read_gen(&env, &vault);
        env.storage()
            .persistent()
            .get::<_, CapsulePlan>(&DataKey::Plan(vault, gen))
            .map(|p| p.beneficiary)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger};
    use soroban_sdk::{contract, contractimpl};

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
    fn linear_vesting_and_heartbeat() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_sequence_number(100);
        let mod_id = env.register(TimeCapsuleModule, ());
        let client = TimeCapsuleModuleClient::new(&env, &mod_id);
        let vault = env.register(MockVault, ());
        let token = Address::generate(&env);
        let heir = Address::generate(&env);

        let cfg = Bytes::from_slice(&env, &10u32.to_be_bytes());
        client.on_install(&vault, &cfg);
        assert_eq!(client.manifest().id, Symbol::new(&env, "timecap"));
        assert_eq!(client.manifest().requested_caps, CAP_EXEC_TRANSFER);

        client.configure_plan(&vault, &token, &heir, &1_000, &100, &20, &100);
        assert_eq!(client.get_beneficiary(&vault), Some(heir.clone()));

        // Heartbeat resets countdown from 150 -> unlock at 250
        env.ledger().set_sequence_number(150);
        client.heartbeat(&vault);

        // At 250 + 50 (half vested) -> claims 500
        env.ledger().set_sequence_number(300);
        let c1 = client.claim(&vault, &heir);
        assert_eq!(c1, 500);

        // At 250 + 100 (fully vested) -> claims remaining 500, deactivates plan
        env.ledger().set_sequence_number(350);
        let c2 = client.claim(&vault, &heir);
        assert_eq!(c2, 500);
        let plan = client.get_plan(&vault).unwrap();
        assert!(!plan.active);
        assert_eq!(plan.claimed, 1_000);
    }

    #[test]
    #[should_panic(expected = "still_locked")]
    fn claim_before_unlock_panics() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_sequence_number(10);
        let mod_id = env.register(TimeCapsuleModule, ());
        let client = TimeCapsuleModuleClient::new(&env, &mod_id);
        let vault = env.register(MockVault, ());
        let token = Address::generate(&env);
        let heir = Address::generate(&env);

        client.on_install(&vault, &Bytes::new(&env));
        client.configure_plan(&vault, &token, &heir, &500, &50, &0, &0);
        env.ledger().set_sequence_number(59);
        client.claim(&vault, &heir);
    }

    #[test]
    #[should_panic(expected = "cliff")]
    fn claim_before_cliff_panics() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_sequence_number(10);
        let mod_id = env.register(TimeCapsuleModule, ());
        let client = TimeCapsuleModuleClient::new(&env, &mod_id);
        let vault = env.register(MockVault, ());
        let token = Address::generate(&env);
        let heir = Address::generate(&env);

        client.on_install(&vault, &Bytes::new(&env));
        client.configure_plan(&vault, &token, &heir, &1_000, &50, &30, &100);
        env.ledger().set_sequence_number(80);
        client.claim(&vault, &heir);
    }

    #[test]
    #[should_panic(expected = "no_plan")]
    fn uninstall_bumps_generation() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_sequence_number(10);
        let mod_id = env.register(TimeCapsuleModule, ());
        let client = TimeCapsuleModuleClient::new(&env, &mod_id);
        let vault = env.register(MockVault, ());
        let token = Address::generate(&env);
        let heir = Address::generate(&env);

        client.on_install(&vault, &Bytes::new(&env));
        client.configure_plan(&vault, &token, &heir, &1_000, &10, &0, &0);
        client.on_uninstall(&vault);
        client.on_install(&vault, &Bytes::new(&env));
        env.ledger().set_sequence_number(100);
        client.claim(&vault, &heir);
    }

    #[test]
    #[should_panic(expected = "not_beneficiary")]
    fn wrong_beneficiary_rejected() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_sequence_number(10);
        let mod_id = env.register(TimeCapsuleModule, ());
        let client = TimeCapsuleModuleClient::new(&env, &mod_id);
        let vault = env.register(MockVault, ());
        let token = Address::generate(&env);
        let heir = Address::generate(&env);
        let attacker = Address::generate(&env);

        client.on_install(&vault, &Bytes::new(&env));
        client.configure_plan(&vault, &token, &heir, &1_000, &10, &0, &0);
        env.ledger().set_sequence_number(50);
        client.claim(&vault, &attacker);
    }
}
