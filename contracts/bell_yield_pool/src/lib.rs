#![no_std]
//! Bell Testnet Auto-Yield Adapter Pool (Blend / DeFindex compatible withdraw ABI).
//! Deployed live on Stellar Protocol 30 Testnet for Bell Wallet `set_yield_adapter` / `yield_deposit` / `yield_recall`.

use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env};

const TTL_THRESHOLD: u32 = 17_280;
const TTL_EXTEND_TO: u32 = 535_680;
const DEFAULT_APY_BPS: u32 = 540; // 5.40% indicative Testnet RWA/DeFi yield

#[contracttype]
#[derive(Clone)]
pub struct PoolInfo {
    pub tvl: i128,
    pub apy_bps: u32,
    pub recalls: u64,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Recalls,
}

#[contract]
pub struct BellYieldPool;

#[contractimpl]
impl BellYieldPool {
    /// Returns live pool balance (TVL) for `token`, indicative APY bps, and total recall count.
    pub fn pool_info(env: Env, token: Address) -> PoolInfo {
        let tvl = token::TokenClient::new(&env, &token).balance(&env.current_contract_address());
        let recalls: u64 = env.storage().instance().get(&Key::Recalls).unwrap_or(0);
        PoolInfo {
            tvl,
            apy_bps: DEFAULT_APY_BPS,
            recalls,
        }
    }

    /// Withdraws `amount` of `token` back to calling wallet `to`.
    /// Requires cryptographic auth of `to` (satisfied automatically when Bell Wallet invokes cross-contract).
    pub fn withdraw(env: Env, to: Address, token: Address, amount: i128) {
        to.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        let client = token::TokenClient::new(&env, &token);
        let me = env.current_contract_address();
        let bal = client.balance(&me);
        if amount > bal {
            panic!("liquidity");
        }
        client.transfer(&me, &to, &amount);
        let next: u64 = env
            .storage()
            .instance()
            .get(&Key::Recalls)
            .unwrap_or(0u64)
            .saturating_add(1);
        env.storage().instance().set(&Key::Recalls, &next);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn extend(env: Env) {
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}
