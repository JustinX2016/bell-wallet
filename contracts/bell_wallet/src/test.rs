use super::*;
use fips204::ml_dsa_44::{self, PrivateKey};
use fips204::traits::{SerDes, Signer};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::auth::{Context, ContractContext};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::{token, vec, Address, Bytes, BytesN, Env, IntoVal, Symbol, Vec};

struct WalletWorld<'a> {
    id: Address,
    client: BellWalletClient<'a>,
    owner: Address,
    primary: Address,
    xlm: Address,
    pk: [u8; 1312],
    sk: PrivateKey,
}

fn set_seq(env: &Env, seq: u32) {
    env.ledger().with_mut(|info| {
        info.sequence_number = seq;
        info.protocol_version = 30;
    });
}

fn bytes_to_vec(b: &Bytes) -> std::vec::Vec<u8> {
    let mut out = std::vec::Vec::with_capacity(b.len() as usize);
    for i in 0..b.len() {
        out.push(b.get(i).unwrap());
    }
    out
}

fn strkey(a: &Address) -> std::vec::Vec<u8> {
    bytes_to_vec(&a.to_string().to_bytes())
}

fn make_msg(env: &Env, wallet: &Address, action: u32, nonce: u64, payload: &[u8]) -> std::vec::Vec<u8> {
    let mut out = std::vec::Vec::new();
    out.extend_from_slice(&env.ledger().network_id().to_array());
    out.extend_from_slice(&strkey(wallet));
    out.extend_from_slice(&action.to_be_bytes());
    out.extend_from_slice(&nonce.to_be_bytes());
    out.extend_from_slice(payload);
    out
}

fn sign_pq(
    env: &Env,
    wallet: &Address,
    sk: &PrivateKey,
    action: u32,
    nonce: u64,
    payload: &[u8],
) -> BytesN<2420> {
    let msg = make_msg(env, wallet, action, nonce, payload);
    let sig = sk.try_sign(&msg, CONTEXT).unwrap();
    BytesN::from_array(env, &sig)
}

fn make_webauthn(
    env: &Env,
    sk: &SigningKey,
    challenge: &[u8; 32],
) -> (Bytes, Bytes, BytesN<64>) {
    let b64 = super::base64url_32(challenge);
    let b64_str = core::str::from_utf8(&b64).unwrap();
    let cdj_str = std::format!(
        "{{\"type\":\"webauthn.get\",\"challenge\":\"{b64_str}\",\"origin\":\"https://bell.astroteam.site\"}}"
    );
    let mut auth_arr = [0u8; 37];
    auth_arr[32] = 0x05; // UP + UV
    let auth_data = Bytes::from_slice(env, &auth_arr);
    let cdj = Bytes::from_slice(env, cdj_str.as_bytes());
    let ch = env.crypto().sha256(&cdj).to_array();
    let mut signed = std::vec::Vec::from(auth_arr);
    signed.extend_from_slice(&ch);
    let digest = env.crypto().sha256(&Bytes::from_slice(env, &signed)).to_array();
    let sig_raw: Signature = sk.sign_prehash(&digest).unwrap();
    let sig_norm = sig_raw.normalize_s().unwrap_or(sig_raw);
    let sig_bytes: [u8; 64] = sig_norm.to_bytes().into();
    (auth_data, cdj, BytesN::from_array(env, &sig_bytes))
}

fn setup(env: &Env) -> WalletWorld<'_> {
    set_seq(env, 100);
    env.mock_all_auths();
    let owner = Address::generate(env);
    let primary = env.register_stellar_asset_contract_v2(Address::generate(env)).address();
    let xlm = env.register_stellar_asset_contract_v2(Address::generate(env)).address();
    let id = env.register(BellWallet, ());
    let client = BellWalletClient::new(env, &id);
    client.init(&owner, &primary, &xlm);
    let (pubk, sk) = ml_dsa_44::try_keygen().unwrap();
    token::StellarAssetClient::new(env, &primary).mint(&owner, &500_0000000);
    token::StellarAssetClient::new(env, &xlm).mint(&owner, &200_0000000);
    client.deposit(&owner, &ASSET_PRIMARY, &500_0000000);
    client.deposit(&owner, &ASSET_XLM, &200_0000000);
    WalletWorld {
        id,
        client,
        owner,
        primary,
        xlm,
        pk: pubk.into_bytes(),
        sk,
    }
}

fn enable_shield(env: &Env, w: &WalletWorld<'_>) {
    w.client.enable_pq_shield(
        &BytesN::from_array(env, &w.pk),
        &20_0000000, // daily limit 20
        &10,         // budget window 10 ledgers
        &20,         // check-in period 20 ledgers
        &10,         // veto 10 ledgers
        &20,         // drip 20 ledgers
        &5,          // fast-exit cooldown 5 ledgers
    );
}

#[test]
fn standard_mode_is_unrestricted_then_upgrades_to_pq_shield() {
    let env = Env::default();
    let w = setup(&env);
    let bob = Address::generate(&env);

    // Standard mode: can send 300 in one shot without any daily limit or ML-DSA key.
    assert_eq!(w.client.status().mode, MODE_STANDARD);
    w.client.send(&bob, &ASSET_PRIMARY, &300_0000000);
    assert_eq!(token::TokenClient::new(&env, &w.primary).balance(&bob), 300_0000000);

    // Upgrade to Quantum Shield (daily limit = 20).
    enable_shield(&env, &w);
    assert_eq!(w.client.status().mode, MODE_SHIELD);

    // Within daily limit works; exceeding reverts!
    w.client.send(&bob, &ASSET_PRIMARY, &15_0000000);
    assert!(w.client.try_send(&bob, &ASSET_PRIMARY, &10_0000000).is_err());

    // Large spend via ML-DSA-44 bypasses daily limit safely.
    let mut payload = std::vec::Vec::new();
    payload.push(ASSET_PRIMARY as u8);
    payload.extend_from_slice(&50_0000000i128.to_be_bytes());
    payload.extend_from_slice(&strkey(&bob));
    let sig = sign_pq(&env, &w.id, &w.sk, ACT_SEND_PQ, 0, &payload);
    w.client.send_pq(&bob, &ASSET_PRIMARY, &50_0000000, &sig);
    assert_eq!(token::TokenClient::new(&env, &w.primary).balance(&bob), 365_0000000);

    // Dynamic daily limit update via ML-DSA-44.
    let mut lim_p = std::vec::Vec::new();
    lim_p.extend_from_slice(&100_0000000i128.to_be_bytes());
    lim_p.extend_from_slice(&10u32.to_be_bytes());
    let lim_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_LIMIT, 1, &lim_p);
    w.client.set_daily_limit(&100_0000000, &10, &lim_sig);
    w.client.send(&bob, &ASSET_PRIMARY, &50_0000000);

    // Disable shield requires ML-DSA-44.
    let dis_sig = sign_pq(&env, &w.id, &w.sk, ACT_DISABLE_SHIELD, 2, &[]);
    w.client.disable_pq_shield(&dis_sig);
    assert_eq!(w.client.status().mode, MODE_STANDARD);
}

#[test]
fn gasless_passkey_spend_triggers_passive_checkin_without_resetting_budget() {
    let env = Env::default();
    let w = setup(&env);
    let bob = Address::generate(&env);

    // Register Passkey P-256 while in Standard mode (owner auth).
    let p256_sk = SigningKey::from_bytes((&[33u8; 32]).into()).unwrap();
    let pk65: [u8; 65] = p256_sk
        .verifying_key()
        .to_encoded_point(false)
        .as_bytes()
        .try_into()
        .unwrap();
    w.client.set_passkey(&BytesN::from_array(&env, &pk65), &None);
    enable_shield(&env, &w);

    // Move forward 7 ledgers (inside Active and same budget epoch) and spend 12 via WebAuthn Passkey.
    set_seq(&env, 107);
    let mut sp = std::vec::Vec::new();
    sp.push(ASSET_XLM as u8);
    sp.extend_from_slice(&12_0000000i128.to_be_bytes());
    sp.extend_from_slice(&strkey(&bob));
    let msg = make_msg(&env, &w.id, ACT_PASSKEY_SEND, 0, &sp);
    let ch = env.crypto().sha256(&Bytes::from_slice(&env, &msg)).to_array();
    let (ad, cdj, sig) = make_webauthn(&env, &p256_sk, &ch);
    w.client
        .send_passkey_webauthn(&bob, &ASSET_XLM, &12_0000000, &ad, &cdj, &sig);

    let st = w.client.status();
    // Passive check-in updated LastCheckin to 107!
    assert_eq!(st.last_checkin, 107);
    // Spent budget stayed at 12 (did NOT reset!).
    assert_eq!(st.spent, 12_0000000);
    assert_eq!(st.passkey_nonce, 1);

    // Trying to spend 10 more inside same window (12 + 10 > 20) MUST revert!
    assert!(w.client.try_send(&bob, &ASSET_XLM, &10_0000000).is_err());
}

#[test]
fn dual_path_fast_full_exit_instant_2fa_and_cooldown_with_panic_cancel() {
    let env = Env::default();
    let w = setup(&env);
    let rwa = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    w.client.add_asset(&rwa, &None);
    token::StellarAssetClient::new(&env, &rwa).mint(&w.owner, &90_0000000);
    w.client.deposit(&w.owner, &3, &90_0000000);

    // Register Passkey & enable Shield
    let p256_sk = SigningKey::from_bytes((&[44u8; 32]).into()).unwrap();
    let pk65: [u8; 65] = p256_sk
        .verifying_key()
        .to_encoded_point(false)
        .as_bytes()
        .try_into()
        .unwrap();
    w.client.set_passkey(&BytesN::from_array(&env, &pk65), &None);
    enable_shield(&env, &w);

    let safe_dest = Address::generate(&env);

    // --- Path B: Cooldown Fast Exit + Panic Freeze Cancel ---
    let exec_after = w.client.request_fast_exit(&safe_dest);
    assert_eq!(exec_after, 105);
    assert!(w.client.status().pending_exit);

    // Executing before cooldown MUST fail.
    set_seq(&env, 104);
    assert!(w.client.try_execute_fast_exit().is_err());

    // Owner sees Watchdog red alert and hits 1-tap Panic Freeze -> cancels exit & freezes wallet!
    w.client.panic_freeze();
    assert!(w.client.status().frozen);
    assert!(!w.client.status().pending_exit);
    assert!(w.client.try_send(&safe_dest, &ASSET_XLM, &1_0000000).is_err());

    // Unfreeze with ML-DSA-44.
    let unf_sig = sign_pq(&env, &w.id, &w.sk, ACT_UNFREEZE, 0, &[]);
    w.client.unfreeze_pq(&Some(unf_sig));
    assert!(!w.client.status().frozen);

    // --- Path A2: Instant 2FA Biometric WebAuthn + ML-DSA-44 Full Exit (~5s, 0 wait!) ---
    let dest_bytes = strkey(&safe_dest);
    let pk_msg = make_msg(&env, &w.id, ACT_PASSKEY_EXIT, 0, &dest_bytes);
    let pk_ch = env.crypto().sha256(&Bytes::from_slice(&env, &pk_msg)).to_array();
    let (ad, cdj, p256_sig) = make_webauthn(&env, &p256_sk, &pk_ch);
    let mldsa_sig = sign_pq(&env, &w.id, &w.sk, ACT_INSTANT_EXIT, 1, &dest_bytes);

    w.client
        .instant_exit_all_webauthn(&safe_dest, &ad, &cdj, &p256_sig, &mldsa_sig);

    // Swept 100% of ALL 3 assets cleanly in 1 ledger!
    assert_eq!(token::TokenClient::new(&env, &w.primary).balance(&safe_dest), 500_0000000);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&safe_dest), 200_0000000);
    assert_eq!(token::TokenClient::new(&env, &rwa).balance(&safe_dest), 90_0000000);
    assert_eq!(w.client.status().balance_primary, 0);
    assert_eq!(w.client.status().balance_xlm, 0);
}

#[test]
fn path_b_cooldown_exit_succeeds_after_cooldown_without_cold_key() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let dest = Address::generate(&env);

    w.client.request_fast_exit(&dest);
    set_seq(&env, 105);
    w.client.execute_fast_exit();

    assert_eq!(token::TokenClient::new(&env, &w.primary).balance(&dest), 500_0000000);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&dest), 200_0000000);
}

#[test]
fn passkey_inheritance_schedule_claim_drip_and_abort() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let heir = Address::generate(&env);

    // Commit single-heir Merkle root (50% = 5000 bps).
    let mut h = Sha256::new();
    h.update(LEAF_DOM);
    h.update(strkey(&heir));
    h.update(5000u32.to_be_bytes());
    let root: [u8; 32] = h.finalize().into();
    let root_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_ROOT, 0, &root);
    w.client
        .set_heir_root(&BytesN::from_array(&env, &root), &root_sig);

    // Past period(20) + veto(10) -> Claimable at ledger 130.
    set_seq(&env, 130);
    assert_eq!(w.client.status().phase, PHASE_CLAIMABLE);
    w.client.claim(&heir, &5000, &Vec::new(&env), &0);

    // Halfway drip (10 / 20 ledgers) pays 50% of heir share.
    set_seq(&env, 140);
    w.client.withdraw_drip(&heir);
    assert_eq!(token::TokenClient::new(&env, &w.primary).balance(&heir), 125_0000000);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&heir), 50_0000000);

    // Owner returns and aborts remaining unpaid drip with ML-DSA-44!
    let abort_sig = sign_pq(&env, &w.id, &w.sk, ACT_ABORT_INHERIT, 1, &[]);
    w.client.abort_inheritance(&abort_sig);
    assert_eq!(w.client.status().phase, PHASE_ACTIVE);
    assert!(w.client.try_withdraw_drip(&heir).is_err());
}

#[test]
fn cap46_smart_account_guards_frozen_and_veto() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let ext_dapp = Address::generate(&env);
    let payload = BytesN::from_array(&env, &[0x77; 32]);
    let ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: ext_dapp,
            fn_name: Symbol::new(&env, "swap"),
            args: vec![&env, 10_i128.into_val(&env)],
        }),
    ];
    let pq_sig = BytesN::from_array(&env, &w.sk.try_sign(&payload.to_array(), CONTEXT).unwrap());

    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &payload,
            WalletAuthSig::Mldsa(pq_sig.clone()).into_val(&env),
            &ctx,
        ),
        Ok(())
    );

    // Panic freeze immediately blocks CAP-46 __check_auth too!
    w.client.panic_freeze();
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &payload,
            WalletAuthSig::Mldsa(pq_sig).into_val(&env),
            &ctx,
        ),
        Err(Ok(WalletAuthError::WalletFrozen))
    );
}
