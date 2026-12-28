#![cfg_attr(not(test), no_std)]
//! Bell Testnet Constant-Product AMM Swap Router (Soroswap-adapter compatible ABI).
//! Enforces admin-gated liquidity, exact balance-delta accounting, and slippage checks.

use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env};

const TTL_THRESHOLD: u32 = 17_280;
const TTL_EXTEND_TO: u32 = 535_680;
const BPS_DENOM: i128 = 10_000;
const MAX_FEE_BPS: u32 = 500;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolReserves {
    pub token_a: Address,
    pub token_b: Address,
    pub reserve_a: i128,
    pub reserve_b: i128,
    pub fee_bps: u32,
    pub swap_count: u64,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Admin,
    TokenA,
    TokenB,
    ReserveA,
    ReserveB,
    FeeBps,
    SwapCount,
}

#[contract]
pub struct BellSwapRouter;

#[contractimpl]
impl BellSwapRouter {
    pub fn init(env: Env, admin: Address, token_a: Address, token_b: Address, fee_bps: u32) {
        let store = env.storage().instance();
        if store.has(&Key::Admin) {
            panic!("init");
        }
        admin.require_auth();
        if token_a == token_b || fee_bps > MAX_FEE_BPS {
            panic!("config");
        }
        store.set(&Key::Admin, &admin);
        store.set(&Key::TokenA, &token_a);
        store.set(&Key::TokenB, &token_b);
        store.set(&Key::ReserveA, &0i128);
        store.set(&Key::ReserveB, &0i128);
        store.set(&Key::FeeBps, &fee_bps);
        store.set(&Key::SwapCount, &0u64);
        bump(&env);
    }

    pub fn add_liquidity(env: Env, provider: Address, amount_a: i128, amount_b: i128) {
        require_init(&env);
        let store = env.storage().instance();
        let admin: Address = store.get(&Key::Admin).unwrap();
        admin.require_auth();
        if provider != admin {
            provider.require_auth();
        }
        if amount_a <= 0 || amount_b <= 0 {
            panic!("amount");
        }
        let me = env.current_contract_address();
        let token_a: Address = store.get(&Key::TokenA).unwrap();
        let token_b: Address = store.get(&Key::TokenB).unwrap();

        let got_a = pull_checked(&env, &token_a, &provider, &me, amount_a);
        let got_b = pull_checked(&env, &token_b, &provider, &me, amount_b);

        let res_a: i128 = store.get(&Key::ReserveA).unwrap_or(0);
        let res_b: i128 = store.get(&Key::ReserveB).unwrap_or(0);
        let next_a = res_a.checked_add(got_a).unwrap_or_else(|| panic!("overflow"));
        let next_b = res_b.checked_add(got_b).unwrap_or_else(|| panic!("overflow"));
        store.set(&Key::ReserveA, &next_a);
        store.set(&Key::ReserveB, &next_b);
        bump(&env);
    }

    pub fn quote_exact_in(
        env: Env,
        token_in: Address,
        token_out: Address,
        amount_in: i128,
    ) -> i128 {
        require_init(&env);
        if amount_in <= 0 {
            panic!("amount");
        }
        let store = env.storage().instance();
        let (_, res_in, res_out) = resolve_pair(&env, &token_in, &token_out);
        let fee_bps: u32 = store.get(&Key::FeeBps).unwrap();
        compute_amount_out(amount_in, res_in, res_out, fee_bps)
    }

    pub fn reserves(env: Env) -> PoolReserves {
        require_init(&env);
        let store = env.storage().instance();
        PoolReserves {
            token_a: store.get(&Key::TokenA).unwrap(),
            token_b: store.get(&Key::TokenB).unwrap(),
            reserve_a: store.get(&Key::ReserveA).unwrap_or(0),
            reserve_b: store.get(&Key::ReserveB).unwrap_or(0),
            fee_bps: store.get(&Key::FeeBps).unwrap_or(0),
            swap_count: store.get(&Key::SwapCount).unwrap_or(0),
        }
    }

    pub fn swap_exact_in(
        env: Env,
        caller: Address,
        token_in: Address,
        token_out: Address,
        amount_in: i128,
        min_out: i128,
    ) -> i128 {
        require_init(&env);
        caller.require_auth();
        if amount_in <= 0 || min_out <= 0 {
            panic!("amount");
        }
        let (a_to_b, res_in, res_out) = resolve_pair(&env, &token_in, &token_out);
        if res_in <= 0 || res_out <= 0 {
            panic!("liquidity");
        }
        let store = env.storage().instance();
        let fee_bps: u32 = store.get(&Key::FeeBps).unwrap();
        let me = env.current_contract_address();
        if caller == me {
            panic!("caller");
        }

        let received_in = pull_checked(&env, &token_in, &caller, &me, amount_in);
        let amount_out = compute_amount_out(received_in, res_in, res_out, fee_bps);
        if amount_out <= 0 || amount_out < min_out {
            panic!("slippage");
        }
        if amount_out >= res_out {
            panic!("liquidity");
        }
        let out_client = token::TokenClient::new(&env, &token_out);
        if out_client.balance(&me) < amount_out {
            panic!("liquidity");
        }

        let next_in = res_in
            .checked_add(received_in)
            .unwrap_or_else(|| panic!("overflow"));
        let next_out = res_out - amount_out;
        if a_to_b {
            store.set(&Key::ReserveA, &next_in);
            store.set(&Key::ReserveB, &next_out);
        } else {
            store.set(&Key::ReserveB, &next_in);
            store.set(&Key::ReserveA, &next_out);
        }
        let swaps: u64 = store.get(&Key::SwapCount).unwrap_or(0u64).saturating_add(1);
        store.set(&Key::SwapCount, &swaps);
        bump(&env);

        let caller_before = out_client.balance(&caller);
        out_client.transfer(&me, &caller, &amount_out);
        if out_client.balance(&caller).saturating_sub(caller_before) < amount_out {
            panic!("short_transfer");
        }
        amount_out
    }

    pub fn extend(env: Env) {
        require_init(&env);
        bump(&env);
    }
}

fn require_init(env: &Env) {
    if !env.storage().instance().has(&Key::Admin) {
        panic!("init");
    }
}

fn bump(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn resolve_pair(env: &Env, token_in: &Address, token_out: &Address) -> (bool, i128, i128) {
    let store = env.storage().instance();
    let token_a: Address = store.get(&Key::TokenA).unwrap();
    let token_b: Address = store.get(&Key::TokenB).unwrap();
    let res_a: i128 = store.get(&Key::ReserveA).unwrap_or(0);
    let res_b: i128 = store.get(&Key::ReserveB).unwrap_or(0);
    if *token_in == token_a && *token_out == token_b {
        (true, res_a, res_b)
    } else if *token_in == token_b && *token_out == token_a {
        (false, res_b, res_a)
    } else {
        panic!("pair");
    }
}

fn pull_checked(env: &Env, token_addr: &Address, from: &Address, to: &Address, amount: i128) -> i128 {
    let client = token::TokenClient::new(env, token_addr);
    let before = client.balance(to);
    client.transfer(from, to, &amount);
    let received = client.balance(to).saturating_sub(before);
    if received <= 0 {
        panic!("no_received");
    }
    received
}

fn compute_amount_out(amount_in: i128, res_in: i128, res_out: i128, fee_bps: u32) -> i128 {
    if res_in <= 0 || res_out <= 0 {
        panic!("liquidity");
    }
    let in_after_fee = amount_in
        .checked_mul(BPS_DENOM - i128::from(fee_bps))
        .unwrap_or_else(|| panic!("overflow"));
    let num = in_after_fee
        .checked_mul(res_out)
        .unwrap_or_else(|| panic!("overflow"));
    let den = res_in
        .checked_mul(BPS_DENOM)
        .and_then(|v| v.checked_add(in_after_fee))
        .unwrap_or_else(|| panic!("overflow"));
    if den <= 0 {
        panic!("liquidity");
    }
    let out = num / den;
    if out >= res_out {
        panic!("liquidity");
    }
    out
}

#[cfg(test)]
mod test;
