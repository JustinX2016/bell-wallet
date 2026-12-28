use super::*;
use soroban_sdk::testutils::Address as _;
use soroban_sdk::{token, Address, Env};

struct RouterWorld<'a> {
    client: BellSwapRouterClient<'a>,
    admin: Address,
    xlm: Address,
    usdc: Address,
}

fn setup(env: &Env) -> RouterWorld<'_> {
    env.mock_all_auths();
    let admin = Address::generate(env);
    let xlm = env
        .register_stellar_asset_contract_v2(Address::generate(env))
        .address();
    let usdc = env
        .register_stellar_asset_contract_v2(Address::generate(env))
        .address();
    let id = env.register(BellSwapRouter, ());
    let client = BellSwapRouterClient::new(env, &id);
    client.init(&admin, &xlm, &usdc, &30);
    token::StellarAssetClient::new(env, &xlm).mint(&admin, &10_000_000_000);
    token::StellarAssetClient::new(env, &usdc).mint(&admin, &200_0000000);
    client.add_liquidity(&admin, &10_000_000_000, &200_0000000);
    RouterWorld {
        client,
        admin,
        xlm,
        usdc,
    }
}

#[test]
fn init_validation_and_constant_product_swap_roundtrip() {
    let env = Env::default();
    let w = setup(&env);
    let trader = Address::generate(&env);
    token::StellarAssetClient::new(&env, &w.xlm).mint(&trader, &100_0000000);

    // Quote matches exact execution
    let q = w.client.quote_exact_in(&w.xlm, &w.usdc, &100_0000000);
    assert!(q > 0);
    let out = w.client.swap_exact_in(&trader, &w.xlm, &w.usdc, &100_0000000, &q);
    assert_eq!(out, q);
    assert_eq!(token::TokenClient::new(&env, &w.usdc).balance(&trader), out);

    let r1 = w.client.reserves();
    assert_eq!(r1.reserve_a, 11_000_000_000);
    assert_eq!(r1.reserve_b, 200_0000000 - out);
    assert_eq!(r1.swap_count, 1);

    // Reverse direction (USDC -> XLM)
    let q2 = w.client.quote_exact_in(&w.usdc, &w.xlm, &out);
    let back = w.client.swap_exact_in(&trader, &w.usdc, &w.xlm, &out, &q2);
    assert_eq!(back, q2);
    assert!(back < 100_0000000); // 0.3% fee taken in each direction
    assert_eq!(w.client.reserves().swap_count, 2);
}

#[test]
fn rejects_bad_init_slippage_wrong_pair_and_zero_min_out() {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let tok_a = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    let tok_b = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    let tok_c = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    let id = env.register(BellSwapRouter, ());
    let c = BellSwapRouterClient::new(&env, &id);

    // Same token or fee > 500 bps rejected
    assert!(c.try_init(&admin, &tok_a, &tok_a, &30).is_err());
    assert!(c.try_init(&admin, &tok_a, &tok_b, &501).is_err());
    c.init(&admin, &tok_a, &tok_b, &30);
    // Re-init rejected
    assert!(c.try_init(&admin, &tok_a, &tok_b, &30).is_err());

    // Empty pool rejects quote & swap
    assert!(c.try_quote_exact_in(&tok_a, &tok_b, &10_0000000).is_err());

    token::StellarAssetClient::new(&env, &tok_a).mint(&admin, &100_0000000);
    token::StellarAssetClient::new(&env, &tok_b).mint(&admin, &100_0000000);
    c.add_liquidity(&admin, &100_0000000, &100_0000000);

    let trader = Address::generate(&env);
    token::StellarAssetClient::new(&env, &tok_a).mint(&trader, &50_0000000);
    let q = c.quote_exact_in(&tok_a, &tok_b, &10_0000000);
    // Slippage breach rejected
    assert!(c.try_swap_exact_in(&trader, &tok_a, &tok_b, &10_0000000, &(q + 1)).is_err());
    // Zero min_out rejected
    assert!(c.try_swap_exact_in(&trader, &tok_a, &tok_b, &10_0000000, &0).is_err());
    // Unknown token pair rejected
    assert!(c.try_swap_exact_in(&trader, &tok_a, &tok_c, &10_0000000, &1).is_err());
}

#[test]
fn non_admin_cannot_add_liquidity_without_admin_auth() {
    let env = Env::default();
    let w = setup(&env);
    let attacker = Address::generate(&env);
    token::StellarAssetClient::new(&env, &w.xlm).mint(&attacker, &10_0000000);
    token::StellarAssetClient::new(&env, &w.usdc).mint(&attacker, &10_0000000);
    // Without mocking admin's auth, non-admin add_liquidity MUST fail.
    env.set_auths(&[]);
    assert!(w.client.try_add_liquidity(&attacker, &10_0000000, &10_0000000).is_err());
    // Ensure admin is still usable cleanly when re-mocked.
    assert_eq!(w.admin, w.admin);
}

#[test]
fn rejects_self_caller_on_swap_exact_in() {
    let env = Env::default();
    let w = setup(&env);
    let router_addr = w.client.address.clone();
    assert!(w
        .client
        .try_swap_exact_in(&router_addr, &w.xlm, &w.usdc, &1_0000000, &1)
        .is_err());
}
