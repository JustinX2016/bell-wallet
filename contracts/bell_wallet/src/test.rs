use super::*;
use fips204::ml_dsa_44::{self, PrivateKey};
use fips204::traits::{SerDes, Signer};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::auth::{Context, ContractContext};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::{token, vec, Address, Bytes, BytesN, Env, IntoVal, Symbol, Vec};

#[contract]
struct MockYieldPool;

#[contractimpl]
impl MockYieldPool {
    pub fn withdraw(env: Env, to: Address, token_addr: Address, amount: i128) {
        token::TokenClient::new(&env, &token_addr).transfer(
            &env.current_contract_address(),
            &to,
            &amount,
        );
    }
}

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

fn make_webauthn_custom(
    env: &Env,
    sk: &SigningKey,
    challenge: &[u8; 32],
    up_flag: u8,
    extra_json: &str,
) -> (Bytes, Bytes, BytesN<64>) {
    let b64 = super::base64url_32(challenge);
    let b64_str = core::str::from_utf8(&b64).unwrap();
    let cdj_str = std::format!(
        "{{\"type\":\"webauthn.get\",\"challenge\":\"{b64_str}\",\"origin\":\"https://bell.astroteam.site\"{extra_json}}}"
    );
    let mut auth_arr = [0u8; 37];
    auth_arr[32] = up_flag;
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
        &20_0000000,
        &10,
        &20,
        &10,
        &20,
        &5,
    );
}

#[test]
fn standard_mode_is_unrestricted_then_upgrades_to_pq_shield() {
    let env = Env::default();
    let w = setup(&env);
    let bob = Address::generate(&env);

    assert_eq!(w.client.status().mode, MODE_STANDARD);
    w.client.send(&bob, &ASSET_PRIMARY, &300_0000000);
    enable_shield(&env, &w);
    assert_eq!(w.client.status().mode, MODE_SHIELD);

    w.client.send(&bob, &ASSET_PRIMARY, &15_0000000);
    assert!(w.client.try_send(&bob, &ASSET_PRIMARY, &10_0000000).is_err());

    let mut payload = std::vec::Vec::new();
    payload.push(ASSET_PRIMARY as u8);
    payload.extend_from_slice(&50_0000000i128.to_be_bytes());
    payload.extend_from_slice(&strkey(&bob));
    let sig = sign_pq(&env, &w.id, &w.sk, ACT_SEND_PQ, 0, &payload);
    w.client.send_pq(&bob, &ASSET_PRIMARY, &50_0000000, &sig);

    let dis_sig = sign_pq(&env, &w.id, &w.sk, ACT_DISABLE_SHIELD, 1, &[]);
    w.client.disable_pq_shield(&dis_sig);
    assert_eq!(w.client.status().mode, MODE_STANDARD);
}

#[test]
fn trusted_contacts_and_untrusted_phishing_cap_enforced() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let stranger = Address::generate(&env);
    let trusted_friend = Address::generate(&env);

    // Set anti-phishing cap for unknown addresses = 5 XLM (daily limit is 20).
    let cap_sig = sign_pq(
        &env,
        &w.id,
        &w.sk,
        ACT_SET_UNTRUSTED_CAP,
        0,
        &5_0000000i128.to_be_bytes(),
    );
    w.client.set_untrusted_limit(&5_0000000, &cap_sig);

    // Sending 8 to unknown address reverts ("untrusted_cap"), while 4 succeeds!
    assert!(w.client.try_send(&stranger, &ASSET_XLM, &8_0000000).is_err());
    w.client.send(&stranger, &ASSET_XLM, &4_0000000);

    // Add trusted_friend via ML-DSA-44 -> can send 15 in one shot (inside daily limit 20).
    let mut tp = strkey(&trusted_friend);
    tp.push(1);
    let t_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_TRUSTED, 1, &tp);
    w.client.set_trusted_contact(&trusted_friend, &true, &Some(t_sig));
    assert!(w.client.is_trusted(&trusted_friend));
    assert_eq!(w.client.status().trusted_count, 1);
    w.client.send(&trusted_friend, &ASSET_XLM, &15_0000000);
}

#[test]
fn duress_lock_blocks_all_spending_and_instant_exit_until_pq_unfreeze() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let attacker = Address::generate(&env);

    // Owner enters Duress PIN -> silent duress_lock()!
    w.client.duress_lock();
    let st = w.client.status();
    assert!(st.frozen);
    assert!(st.duress);

    // Security audit check: even instant_exit_all MUST be blocked while frozen/duress!
    let exit_sig = sign_pq(&env, &w.id, &w.sk, ACT_INSTANT_EXIT, 0, &strkey(&attacker));
    assert!(w.client.try_instant_exit_all(&attacker, &exit_sig).is_err());
    assert!(w.client.try_send(&attacker, &ASSET_XLM, &1_0000000).is_err());
    assert!(w.client.try_request_fast_exit(&attacker).is_err());

    // Deliberate unfreeze with ML-DSA-44 clears both frozen & duress.
    let unf_sig = sign_pq(&env, &w.id, &w.sk, ACT_UNFREEZE, 0, &[]);
    w.client.unfreeze_pq(&Some(unf_sig));
    assert!(!w.client.status().frozen);
    assert!(!w.client.status().duress);
}

#[test]
fn two_of_three_social_recovery_blocks_solo_bypass_and_rotates_owner_with_timelock() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);

    let (pk2, sk2) = ml_dsa_44::try_keygen().unwrap();
    let (pk3, _sk3) = ml_dsa_44::try_keygen().unwrap();
    let pk2_b = pk2.into_bytes();
    let pk3_b = pk3.into_bytes();

    // Security check: duplicate guardian keys MUST be rejected!
    let mut dup_keys = Vec::new(&env);
    dup_keys.push_back(BytesN::from_array(&env, &w.pk));
    dup_keys.push_back(BytesN::from_array(&env, &w.pk));
    let dup_p = env.as_contract(&w.id, || bytes_to_vec(&guardians_payload(&env, &dup_keys, 2, 6)));
    let dup_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_GUARDIANS, 0, &dup_p);
    assert!(w.client.try_set_guardians(&dup_keys, &2, &6, &dup_sig).is_err());

    // Valid 2-of-3 guardians (Device + NFC Card + Family) with 6-ledger rotation timelock.
    let mut keys = Vec::new(&env);
    keys.push_back(BytesN::from_array(&env, &w.pk));
    keys.push_back(BytesN::from_array(&env, &pk2_b));
    keys.push_back(BytesN::from_array(&env, &pk3_b));
    let gov_p = env.as_contract(&w.id, || bytes_to_vec(&guardians_payload(&env, &keys, 2, 6)));
    let gov_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_GUARDIANS, 0, &gov_p);
    w.client.set_guardians(&keys, &2, &6, &gov_sig);
    assert_eq!(w.client.status().threshold, 2);
    assert_eq!(w.client.status().guardian_count, 3);

    // Security audit check: solo instant_exit_all MUST REVERT when threshold >= 2!
    let bob = Address::generate(&env);
    let solo_exit = sign_pq(&env, &w.id, &w.sk, ACT_INSTANT_EXIT, 1, &strkey(&bob));
    assert!(w.client.try_instant_exit_all(&bob, &solo_exit).is_err());

    // Social Recovery: Guardian #1 proposes rotating lost Owner to new_owner!
    let new_owner = Address::generate(&env);
    let rot_p = strkey(&new_owner);
    let prop_sig = sign_pq(&env, &w.id, &w.sk, ACT_ROTATE_OWNER, 1, &rot_p);
    let prop_id = w.client.propose_recovery(
        &0,
        &ACT_ROTATE_OWNER,
        &Bytes::from_slice(&env, &rot_p),
        &prop_sig,
    );

    // Double approval by Guardian #1 MUST revert ("dup").
    let mut ap = std::vec::Vec::new();
    ap.extend_from_slice(&prop_id.to_be_bytes());
    ap.extend_from_slice(&ACT_ROTATE_OWNER.to_be_bytes());
    ap.extend_from_slice(&env.crypto().sha256(&Bytes::from_slice(&env, &rot_p)).to_array());
    let dup_appr = sign_pq(&env, &w.id, &w.sk, ACT_APPROVE_REC, 2, &ap);
    assert!(w.client.try_approve_recovery(&prop_id, &0, &dup_appr).is_err());

    // Guardian #2 (e.g. NFC Cold Card / Family) approves!
    let g2_appr = sign_pq(&env, &w.id, &sk2, ACT_APPROVE_REC, 2, &ap);
    w.client.approve_recovery(&prop_id, &1, &g2_appr);

    // Executing BEFORE rotation_timelock (6 ledgers) MUST revert!
    set_seq(&env, 105);
    assert!(w.client.try_execute_recovery(&prop_id).is_err());

    // At ledger 106 timelock expires -> new_owner takes over cleanly!
    set_seq(&env, 106);
    w.client.execute_recovery(&prop_id);
    assert_eq!(w.client.status().owner, new_owner);
}

#[test]
fn family_and_ai_agent_subcard_enforces_whitelist_budget_and_killswitch() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let ai_agent = Address::generate(&env);
    let merchant_ok = Address::generate(&env);
    let merchant_bad = Address::generate(&env);

    let mut wl = Vec::new(&env);
    wl.push_back(merchant_ok.clone());
    let p = env.as_contract(&w.id, || {
        bytes_to_vec(&subcard_payload(&env, &ai_agent, 10_0000000, 10, true, &wl))
    });
    let sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SUBCARD, 0, &p);
    w.client
        .set_subcard(&ai_agent, &10_0000000, &10, &wl, &true, &Some(sig));

    // Approved merchant inside limit passes.
    w.client.subcard_pay(&ai_agent, &merchant_ok, &ASSET_XLM, &6_0000000);
    // Unapproved merchant reverts.
    assert!(w.client.try_subcard_pay(&ai_agent, &merchant_bad, &ASSET_XLM, &1_0000000).is_err());
    // Over-limit reverts.
    assert!(w.client.try_subcard_pay(&ai_agent, &merchant_ok, &ASSET_XLM, &5_0000000).is_err());
    // Owner hits 1-tap kill-switch -> immediate freeze of sub-card!
    w.client.revoke_subcard(&ai_agent);
    assert!(w.client.try_subcard_pay(&ai_agent, &merchant_ok, &ASSET_XLM, &1_0000000).is_err());
}

#[test]
fn auto_yield_adapter_unwinds_automatically_on_instant_exit() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let pool = env.register(MockYieldPool, ());
    let dest = Address::generate(&env);

    let s1 = sign_pq(&env, &w.id, &w.sk, ACT_SET_YIELD, 0, &strkey(&pool));
    w.client.set_yield_adapter(&pool, &Some(s1));

    let mut yp = std::vec::Vec::new();
    yp.push(ASSET_PRIMARY as u8);
    yp.extend_from_slice(&300_0000000i128.to_be_bytes());
    let s2 = sign_pq(&env, &w.id, &w.sk, ACT_YIELD_DEPOSIT, 1, &yp);
    w.client.yield_deposit(&ASSET_PRIMARY, &300_0000000, &Some(s2));
    assert_eq!(w.client.status().yield_deployed, 300_0000000);
    assert_eq!(w.client.status().balance_primary, 200_0000000);

    // Calling instant_exit_all AUTOMATICALLY unwinds 300 from Yield Pool + sweeps all 500 Primary + 200 XLM!
    let s3 = sign_pq(&env, &w.id, &w.sk, ACT_INSTANT_EXIT, 2, &strkey(&dest));
    w.client.instant_exit_all(&dest, &s3);

    assert_eq!(w.client.status().yield_deployed, 0);
    assert_eq!(token::TokenClient::new(&env, &w.primary).balance(&dest), 500_0000000);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&dest), 200_0000000);
}

#[test]
fn adversarial_webauthn_cross_origin_and_missing_up_rejected() {
    let env = Env::default();
    let w = setup(&env);
    let p256_sk = SigningKey::from_bytes((&[71u8; 32]).into()).unwrap();
    let pk65: [u8; 65] = p256_sk
        .verifying_key()
        .to_encoded_point(false)
        .as_bytes()
        .try_into()
        .unwrap();
    w.client.set_passkey(&BytesN::from_array(&env, &pk65), &None);
    enable_shield(&env, &w);

    let msg = make_msg(&env, &w.id, ACT_PASSKEY_CHECKIN, 0, &[]);
    let ch = env.crypto().sha256(&Bytes::from_slice(&env, &msg)).to_array();

    // Attack 1: crossOrigin:true phishing iframe MUST be rejected!
    let (ad1, cdj1, sig1) = make_webauthn_custom(&env, &p256_sk, &ch, 0x05, ",\"crossOrigin\":true");
    assert!(w.client.try_check_in_webauthn(&ad1, &cdj1, &sig1).is_err());

    // Attack 2: User Present (UP) bit 0 unset MUST be rejected!
    let (ad2, cdj2, sig2) = make_webauthn_custom(&env, &p256_sk, &ch, 0x00, "");
    assert!(w.client.try_check_in_webauthn(&ad2, &cdj2, &sig2).is_err());

    // Valid WebAuthn succeeds, then replay MUST revert!
    let (ad3, cdj3, sig3) = make_webauthn_custom(&env, &p256_sk, &ch, 0x05, "");
    w.client.check_in_webauthn(&ad3, &cdj3, &sig3);
    assert!(w.client.try_check_in_webauthn(&ad3, &cdj3, &sig3).is_err());
}

#[test]
fn adversarial_cross_wallet_and_wrong_context_replay_rejected() {
    let env = Env::default();
    let w1 = setup(&env);
    enable_shield(&env, &w1);

    // Deploy second wallet sharing the EXACT same ML-DSA-44 public key!
    let id2 = env.register(BellWallet, ());
    let c2 = BellWalletClient::new(&env, &id2);
    c2.init(&w1.owner, &w1.primary, &w1.xlm);
    c2.enable_pq_shield(
        &BytesN::from_array(&env, &w1.pk),
        &20_0000000,
        &10,
        &20,
        &10,
        &20,
        &5,
    );

    // Attack 1: Replay valid signature from Wallet 1 on Wallet 2 MUST fail!
    let sig_w1 = sign_pq(&env, &w1.id, &w1.sk, ACT_DISABLE_SHIELD, 0, &[]);
    assert!(c2.try_disable_pq_shield(&sig_w1).is_err());

    // Attack 2: Signature signed with old Bell Vault context ("bell-vault-v2") MUST fail!
    let msg = make_msg(&env, &w1.id, ACT_DISABLE_SHIELD, 0, &[]);
    let wrong_ctx_sig = BytesN::from_array(&env, &w1.sk.try_sign(&msg, b"bell-vault-v2").unwrap());
    assert!(w1.client.try_disable_pq_shield(&wrong_ctx_sig).is_err());
    // Nonce MUST NOT have incremented after failed verification.
    assert_eq!(w1.client.status().nonce, 0);
}

#[test]
fn cap46_smart_account_guards_frozen_selfcall_and_multisig() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let ext_dapp = Address::generate(&env);
    let payload = BytesN::from_array(&env, &[0x99; 32]);
    let ext_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: ext_dapp,
            fn_name: Symbol::new(&env, "swap"),
            args: vec![&env, 10_i128.into_val(&env)],
        }),
    ];
    let self_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: w.id.clone(),
            fn_name: Symbol::new(&env, "send"),
            args: vec![&env],
        }),
    ];
    let pq_sig = BytesN::from_array(&env, &w.sk.try_sign(&payload.to_array(), CONTEXT).unwrap());

    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &payload,
            WalletAuthSig::Mldsa(pq_sig.clone()).into_val(&env),
            &ext_ctx,
        ),
        Ok(())
    );
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &payload,
            WalletAuthSig::Mldsa(pq_sig.clone()).into_val(&env),
            &self_ctx,
        ),
        Err(Ok(WalletAuthError::SelfCallForbidden))
    );
    w.client.duress_lock();
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &payload,
            WalletAuthSig::Mldsa(pq_sig).into_val(&env),
            &ext_ctx,
        ),
        Err(Ok(WalletAuthError::WalletFrozen))
    );
}

#[test]
fn passkey_inheritance_and_10000_case_property_fuzzing() {
    // 1) Full Merkle Inheritance + Abort integration test
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let heir = Address::generate(&env);
    let mut h = Sha256::new();
    h.update(LEAF_DOM);
    h.update(strkey(&heir));
    h.update(5000u32.to_be_bytes());
    let root: [u8; 32] = h.finalize().into();
    let root_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_ROOT, 0, &root);
    w.client.set_heir_root(&BytesN::from_array(&env, &root), &root_sig);

    set_seq(&env, 130);
    w.client.claim(&heir, &5000, &Vec::new(&env), &0);
    set_seq(&env, 140);
    w.client.withdraw_drip(&heir);
    assert_eq!(token::TokenClient::new(&env, &w.primary).balance(&heir), 125_0000000);

    let abort_sig = sign_pq(&env, &w.id, &w.sk, ACT_ABORT_INHERIT, 1, &[]);
    w.client.abort_inheritance(&abort_sig);
    assert!(w.client.try_withdraw_drip(&heir).is_err());

    // 2) 10,000-case deterministic property fuzzing on drip conservation & budget_epoch
    let mut seed = 0xCAFE_BEEF_9988_7766u64;
    let next_r = |s: &mut u64| {
        let mut x = *s;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        *s = x;
        x
    };
    for _ in 0..5_000 {
        let share = (next_r(&mut seed) % 5_000_000_000_000) as i128;
        let win = ((next_r(&mut seed) % 400) + 1) as u32;
        let mut elap = 0u32;
        let mut paid = 0i128;
        for _ in 0..8 {
            elap = elap.saturating_add((next_r(&mut seed) % (win as u64 + 3)) as u32);
            let p = super::drip_pay(share, elap, win, paid);
            assert!(p >= 0);
            paid += p;
            assert!(paid <= share);
        }
        let rem = super::drip_pay(share, win, win, paid);
        assert_eq!(paid + rem, share);
    }
    for _ in 0..5_000 {
        let start = (next_r(&mut seed) % 2_000_000) as u32;
        let win = ((next_r(&mut seed) % 50_000) + 1) as u32;
        let now = start.saturating_add((next_r(&mut seed) % 4_000_000) as u32);
        let ep = super::budget_epoch(now, start, win);
        let boundary = super::next_budget_ledger(now, start, win);
        assert!(boundary > now);
        assert_eq!(super::budget_epoch(boundary - 1, start, win), ep);
        assert_eq!(super::budget_epoch(boundary, start, win), ep + 1);
    }
}
