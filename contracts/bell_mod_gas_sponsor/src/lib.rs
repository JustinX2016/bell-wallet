//! Bell Vault OS Reference Plugin — Gasless USDC/Token Paymaster Reimbursement.
//! Allows a vault owner (via Passkey, PQ, or Ed25519) to reimburse a gas-sponsoring
//! relayer in USDC (or any configured token) bounded by `max_fee_per_tx`, replay-safe
//! nonce, optional relayer allowlist, and the Kernel's rolling `ModuleSpendCap`.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    ModuleManifest, CAP_EXEC_TRANSFER, MODULE_KIND_EXECUTOR, TTL_EXTEND_TO, TTL_THRESHOLD,
    VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, vec, Address, Bytes, Env, IntoVal, String,
    Symbol,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SponsorConfig {
    pub fee_token: Address,
    pub max_fee_per_tx: i128,
    pub allowed_relayer: Option<Address>,
    pub enabled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SponsorStats {
    pub nonce: u64,
    pub tx_count: u32,
    pub total_reimbursed: i128,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    #[inline(always)]
    pub fn Config(vault: Address) -> (u32, Address) {
        (1, vault)
    }
    #[inline(always)]
    pub fn Stats(vault: Address) -> (u32, Address) {
        (2, vault)
    }
}

#[contractevent(topics = ["gas_reimb"], data_format = "vec")]
#[derive(Clone)]
pub struct GasReimbursed {
    pub vault: Address,
    pub relayer: Address,
    pub token: Address,
    pub fee_amount: i128,
    pub nonce: u64,
}

fn decode_install_cfg(env: &Env, config: &Bytes) -> Option<SponsorConfig> {
    if config.is_empty() {
        return None;
    }
    if config.len() != 72 {
        panic!("config_len");
    }
    let mut addr_b = [0u8; 56];
    config.slice(0..56).copy_into_slice(&mut addr_b);
    let fee_token = Address::from_string(&String::from_bytes(env, &addr_b));
    let mut amt_b = [0u8; 16];
    config.slice(56..72).copy_into_slice(&mut amt_b);
    let max_fee_per_tx = i128::from_be_bytes(amt_b);
    if max_fee_per_tx <= 0 {
        panic!("max_fee");
    }
    Some(SponsorConfig {
        fee_token,
        max_fee_per_tx,
        allowed_relayer: None,
        enabled: true,
    })
}

fn read_stats(env: &Env, vault: &Address) -> SponsorStats {
    env.storage()
        .persistent()
        .get(&DataKey::Stats(vault.clone()))
        .unwrap_or(SponsorStats {
            nonce: 0,
            tx_count: 0,
            total_reimbursed: 0,
        })
}

#[contract]
pub struct GasSponsorModule;

#[contractimpl]
impl GasSponsorModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "gassponsor"),
            version: 1,
            kind_mask: MODULE_KIND_EXECUTOR,
            requested_caps: CAP_EXEC_TRANSFER,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        if let Some(cfg) = decode_install_cfg(&env, &config) {
            let key = DataKey::Config(vault);
            let ps = env.storage().persistent();
            ps.set(&key, &cfg);
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        env.storage().persistent().remove(&DataKey::Config(vault));
    }

    pub fn extend(env: Env, vault: Address) {
        let ps = env.storage().persistent();
        let ckey = DataKey::Config(vault.clone());
        if ps.has(&ckey) {
            ps.extend_ttl(&ckey, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let skey = DataKey::Stats(vault);
        if ps.has(&skey) {
            ps.extend_ttl(&skey, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn set_sponsor_config(
        env: Env,
        vault: Address,
        fee_token: Address,
        max_fee_per_tx: i128,
        allowed_relayer: Option<Address>,
        enabled: bool,
    ) {
        vault.require_auth();
        if enabled && max_fee_per_tx <= 0 {
            panic!("max_fee");
        }
        let key = DataKey::Config(vault);
        let ps = env.storage().persistent();
        ps.set(
            &key,
            &SponsorConfig {
                fee_token,
                max_fee_per_tx,
                allowed_relayer,
                enabled,
            },
        );
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn reimburse_relayer(
        env: Env,
        vault: Address,
        relayer: Address,
        fee_amount: i128,
        expected_nonce: u64,
    ) {
        vault.require_auth();
        // Relayer must co-sign to prevent unauthorized third-party reimbursement spoofing/griefing.
        relayer.require_auth();
        if fee_amount <= 0 {
            panic!("amount");
        }
        let ps = env.storage().persistent();
        let cfg: SponsorConfig = ps
            .get(&DataKey::Config(vault.clone()))
            .unwrap_or_else(|| panic!("no_sponsor_cfg"));
        if !cfg.enabled {
            panic!("sponsor_off");
        }
        if fee_amount > cfg.max_fee_per_tx {
            panic!("max_fee_exceeded");
        }
        if let Some(ref allowed) = cfg.allowed_relayer {
            if allowed != &relayer {
                panic!("relayer");
            }
        }
        let mut stats = read_stats(&env, &vault);
        if stats.nonce != expected_nonce {
            panic!("nonce");
        }
        stats.nonce = stats.nonce.saturating_add(1);
        stats.tx_count = stats.tx_count.saturating_add(1);
        stats.total_reimbursed = stats.total_reimbursed.saturating_add(fee_amount);
        let skey = DataKey::Stats(vault.clone());
        ps.set(&skey, &stats);
        ps.extend_ttl(&skey, TTL_THRESHOLD, TTL_EXTEND_TO);

        // M-04: Return pending action ID cleanly if policy delays sponsorship reimbursement.
        let _ret: u64 = env.invoke_contract(
            &vault,
            &Symbol::new(&env, "module_transfer"),
            vec![
                &env,
                env.current_contract_address().into_val(&env),
                cfg.fee_token.clone().into_val(&env),
                relayer.clone().into_val(&env),
                fee_amount.into_val(&env),
            ],
        );
        GasReimbursed {
            vault,
            relayer,
            token: cfg.fee_token,
            fee_amount,
            nonce: expected_nonce,
        }
        .publish(&env);
    }

    pub fn get_sponsor_config(env: Env, vault: Address) -> Option<SponsorConfig> {
        env.storage().persistent().get(&DataKey::Config(vault))
    }

    pub fn get_sponsor_stats(env: Env, vault: Address) -> SponsorStats {
        read_stats(&env, &vault)
    }
}
