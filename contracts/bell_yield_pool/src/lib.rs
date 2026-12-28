#![no_std]
//! Bell Testnet Auto-Yield Adapter Pool (Blend / DeFindex compatible withdraw ABI).
//! Hardened v4.0: tracks per-(depositor, token) balance ledger so arbitrary callers
//! can NEVER drain pool TVL belonging to other depositors.

use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env};

const TTL_THRESHOLD: u32 = 17_280;
const TTL_EXTEND_TO: u32 = 535_680;
const DEFAULT_APY_BPS: u32 = 0; // Honest 0% on testnet mock pool (no simulated yield)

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
    Deposited(Address, Address),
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

    /// Returns the recorded deposit balance for `(depositor, token)`.
    pub fn balance_of(env: Env, depositor: Address, token: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&Key::Deposited(depositor, token))
            .unwrap_or(0)
    }

    /// Deposits `amount` of `token` from `from`, crediting `Deposited(from, token)`.
    pub fn deposit(env: Env, from: Address, token: Address, amount: i128) {
        from.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        let me = env.current_contract_address();
        let client = token::TokenClient::new(&env, &token);
        let before = client.balance(&me);
        token::TokenClient::new(&env, &token).transfer(&from, &me, &amount);
        // v4.0.1: credit only what actually arrived (fee-on-transfer / rebasing tokens).
        let received = client.balance(&me).saturating_sub(before);
        if received <= 0 {
            panic!("no_received");
        }
        let key = Key::Deposited(from, token);
        let ps = env.storage().persistent();
        let prev: i128 = ps.get(&key).unwrap_or(0);
        let next = prev.checked_add(received).unwrap_or_else(|| panic!("overflow"));
        ps.set(&key, &next);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// Withdraws up to the caller's recorded `Deposited(to, token)` balance back to `to`.
    /// Requires cryptographic auth of `to` and strictly enforces per-depositor accounting.
    pub fn withdraw(env: Env, to: Address, token: Address, amount: i128) {
        to.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        let key = Key::Deposited(to.clone(), token.clone());
        let ps = env.storage().persistent();
        let deposited: i128 = ps.get(&key).unwrap_or(0);
        if amount > deposited {
            panic!("insufficient_deposit");
        }
        let client = token::TokenClient::new(&env, &token);
        let me = env.current_contract_address();
        let bal = client.balance(&me);
        if amount > bal {
            panic!("liquidity");
        }
        let rem = deposited - amount;
        if rem == 0 {
            ps.remove(&key);
        } else {
            ps.set(&key, &rem);
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        let next: u64 = env
            .storage()
            .instance()
            .get(&Key::Recalls)
            .unwrap_or(0u64)
            .saturating_add(1);
        env.storage().instance().set(&Key::Recalls, &next);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        let bal_before = client.balance(&to);
        client.transfer(&me, &to, &amount);
        // v4.0.1: the recipient must receive the full amount (fee-on-transfer safety).
        if client.balance(&to).saturating_sub(bal_before) < amount {
            panic!("short_transfer");
        }
    }

    pub fn extend_deposit(env: Env, depositor: Address, token: Address) {
        let key = Key::Deposited(depositor, token);
        let ps = env.storage().persistent();
        if ps.has(&key) {
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn extend(env: Env) {
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}
