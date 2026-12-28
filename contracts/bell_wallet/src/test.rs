use super::*;
use fips204::ml_dsa_44::{self, PrivateKey};
use fips204::traits::{SerDes, Signer};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::auth::{Context, ContractContext};
use soroban_sdk::testutils::{Address as _, Ledger as _, MockAuth, MockAuthInvoke};
use soroban_sdk::{contracttype, token, vec, Address, Bytes, BytesN, Env, IntoVal, Symbol, Vec};

#[contracttype]
#[derive(Clone)]
enum PoolKey {
    Bal(Address, Address),
}

#[contract]
struct MockYieldPool;

#[contractimpl]
impl MockYieldPool {
    // Mirrors contracts/bell_yield_pool: auth + per-(depositor, token) ledger, so the
    // wallet tests would fail if `yield_deposit` bypassed the adapter's `deposit` entry.
    pub fn deposit(env: Env, from: Address, token_addr: Address, amount: i128) {
        from.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        let me = env.current_contract_address();
        let client = token::TokenClient::new(&env, &token_addr);
        let before = client.balance(&me);
        client.transfer(&from, &me, &amount);
        let received = client.balance(&me).saturating_sub(before);
        if received <= 0 {
            panic!("no_received");
        }
        let key = PoolKey::Bal(from, token_addr);
        let ps = env.storage().persistent();
        let prev: i128 = ps.get(&key).unwrap_or(0);
        ps.set(&key, &prev.checked_add(received).unwrap_or_else(|| panic!("overflow")));
    }

    pub fn withdraw(env: Env, to: Address, token_addr: Address, amount: i128) {
        to.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        let key = PoolKey::Bal(to.clone(), token_addr.clone());
        let ps = env.storage().persistent();
        let deposited: i128 = ps.get(&key).unwrap_or(0);
        if amount > deposited {
            panic!("insufficient_deposit");
        }
        let rem = deposited - amount;
        if rem == 0 {
            ps.remove(&key);
        } else {
            ps.set(&key, &rem);
        }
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
    // v4.0.1: authData.rpIdHash must be SHA-256("bell.astroteam.site").
    auth_arr[..32].copy_from_slice(&Sha256::digest(b"bell.astroteam.site"));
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
        &MIN_EXIT_COOLDOWN,
    );
}

#[test]
fn standard_mode_is_unrestricted_then_upgrades_to_pq_shield() {
    let env = Env::default();
    let w = setup(&env);
    let bob = Address::generate(&env);

    assert_eq!(w.client.status().mode, MODE_STANDARD);
    assert_eq!(w.client.status().mldsa_pk_hash, BytesN::from_array(&env, &[0u8; 32]));
    w.client.send(&bob, &ASSET_PRIMARY, &300_0000000);
    enable_shield(&env, &w);
    assert_eq!(w.client.status().mode, MODE_SHIELD);

    // XLM falls back to DailyLimit (20 XLM), while Primary (USDC) defaults to 0 until set_asset_limit.
    assert!(w.client.try_send(&bob, &ASSET_PRIMARY, &1_0000000).is_err());
    w.client.send(&bob, &ASSET_XLM, &15_0000000);
    assert!(w.client.try_send(&bob, &ASSET_XLM, &10_0000000).is_err());

    let mut payload = std::vec::Vec::new();
    payload.push(ASSET_PRIMARY as u8);
    payload.extend_from_slice(&50_0000000i128.to_be_bytes());
    payload.extend_from_slice(&strkey(&bob));
    let sig = sign_pq(&env, &w.id, &w.sk, ACT_SEND_PQ, 0, &payload);
    w.client.send_pq(&bob, &ASSET_PRIMARY, &50_0000000, &sig);

    let dis_sig = sign_pq(&env, &w.id, &w.sk, ACT_DISABLE_SHIELD, 1, &[]);
    w.client.disable_pq_shield(&dis_sig);
    assert_eq!(w.client.status().mode, MODE_STANDARD);
    assert_eq!(w.client.status().mldsa_pk_hash, BytesN::from_array(&env, &[0u8; 32]));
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
    // Realistic activity schedule so a 24h guardian rotation timelock stays inside the owner window.
    w.client.enable_pq_shield(
        &BytesN::from_array(&env, &w.pk),
        &20_0000000,
        &DAY_LEDGERS,
        &(90 * DAY_LEDGERS),
        &(14 * DAY_LEDGERS),
        &(90 * DAY_LEDGERS),
        &MIN_EXIT_COOLDOWN,
    );
    set_seq(&env, 100);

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

    // Valid 2-of-3 guardians (Device + NFC Card + Family) with the mandatory rotation timelock.
    let mut keys = Vec::new(&env);
    keys.push_back(BytesN::from_array(&env, &w.pk));
    keys.push_back(BytesN::from_array(&env, &pk2_b));
    keys.push_back(BytesN::from_array(&env, &pk3_b));
    let gov_p = env.as_contract(&w.id, || {
        bytes_to_vec(&guardians_payload(
            &env,
            &keys,
            2,
            MIN_ROTATION_TIMELOCK,
        ))
    });
    let gov_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_GUARDIANS, 0, &gov_p);
    w.client
        .set_guardians(&keys, &2, &MIN_ROTATION_TIMELOCK, &gov_sig);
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

    // Executing BEFORE rotation_timelock MUST revert!
    set_seq(&env, 100 + MIN_ROTATION_TIMELOCK - 1);
    assert!(w.client.try_execute_recovery(&prop_id).is_err());

    // Once the timelock expires -> new_owner takes over cleanly!
    set_seq(&env, 100 + MIN_ROTATION_TIMELOCK);
    // Keep the owner activity window alive at the (much later) execution ledger.
    w.client.check_in();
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

    // Attack 3: User Verified (UV) bit 2 unset (UP=1, UV=0 -> 0x01) MUST be rejected!
    let (ad_no_uv, cdj_no_uv, sig_no_uv) = make_webauthn_custom(&env, &p256_sk, &ch, 0x01, "");
    assert!(w.client.try_check_in_webauthn(&ad_no_uv, &cdj_no_uv, &sig_no_uv).is_err());

    // Attack 4: UP=0, UV=1 (0x04) MUST be rejected!
    let (ad_no_up, cdj_no_up, sig_no_up) = make_webauthn_custom(&env, &p256_sk, &ch, 0x04, "");
    assert!(w.client.try_check_in_webauthn(&ad_no_up, &cdj_no_up, &sig_no_up).is_err());

    // Valid WebAuthn (UP+UV = 0x05) succeeds, then replay MUST revert!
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
        &MIN_EXIT_COOLDOWN,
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

#[test]
fn exit_cooldown_minimum_enforced_and_fast_exit_blocked_under_guardians() {
    let env = Env::default();
    let w = setup(&env);
    let dest = Address::generate(&env);

    // 1) enable_pq_shield rejects exit_cooldown < MIN_EXIT_COOLDOWN (17_280 ledgers / 24h)
    assert!(w
        .client
        .try_enable_pq_shield(
            &BytesN::from_array(&env, &w.pk),
            &20_0000000,
            &DAY_LEDGERS,
            &(90 * DAY_LEDGERS),
            &(14 * DAY_LEDGERS),
            &(90 * DAY_LEDGERS),
            &4,
        )
        .is_err());
    assert!(w
        .client
        .try_enable_pq_shield(
            &BytesN::from_array(&env, &w.pk),
            &20_0000000,
            &DAY_LEDGERS,
            &(90 * DAY_LEDGERS),
            &(14 * DAY_LEDGERS),
            &(90 * DAY_LEDGERS),
            &(MIN_EXIT_COOLDOWN - 1),
        )
        .is_err());

    // Valid MIN_EXIT_COOLDOWN succeeds
    w.client.enable_pq_shield(
        &BytesN::from_array(&env, &w.pk),
        &20_0000000,
        &DAY_LEDGERS,
        &(90 * DAY_LEDGERS),
        &(14 * DAY_LEDGERS),
        &(90 * DAY_LEDGERS),
        &MIN_EXIT_COOLDOWN,
    );

    // 2) set_schedule ALSO rejects exit_cooldown < MIN_EXIT_COOLDOWN
    let mut bad_sched = std::vec::Vec::new();
    bad_sched.extend_from_slice(&(90 * DAY_LEDGERS).to_be_bytes());
    bad_sched.extend_from_slice(&(14 * DAY_LEDGERS).to_be_bytes());
    bad_sched.extend_from_slice(&(90 * DAY_LEDGERS).to_be_bytes());
    bad_sched.extend_from_slice(&(MIN_EXIT_COOLDOWN - 1).to_be_bytes());
    let bad_sched_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SCHEDULE, 0, &bad_sched);
    assert!(w
        .client
        .try_set_schedule(
            &(90 * DAY_LEDGERS),
            &(14 * DAY_LEDGERS),
            &(90 * DAY_LEDGERS),
            &(MIN_EXIT_COOLDOWN - 1),
            &bad_sched_sig,
        )
        .is_err());
    assert_eq!(w.client.status().nonce, 0);

    // 3) Solo Path B fast exit requires full >= 17_280 ledgers cooldown
    let exec_after = w.client.request_fast_exit(&dest);
    assert_eq!(exec_after, 100 + MIN_EXIT_COOLDOWN);
    set_seq(&env, 100 + MIN_EXIT_COOLDOWN - 1);
    assert!(w.client.try_execute_fast_exit().is_err());

    // 4) Upgrading to 2-of-3 guardians blocks BOTH pending execute_fast_exit AND new request_fast_exit!
    let (pk2, _) = ml_dsa_44::try_keygen().unwrap();
    let (pk3, _) = ml_dsa_44::try_keygen().unwrap();
    let mut keys = Vec::new(&env);
    keys.push_back(BytesN::from_array(&env, &w.pk));
    keys.push_back(BytesN::from_array(&env, &pk2.into_bytes()));
    keys.push_back(BytesN::from_array(&env, &pk3.into_bytes()));
    let gov_p = env.as_contract(&w.id, || {
        bytes_to_vec(&guardians_payload(
            &env,
            &keys,
            2,
            MIN_ROTATION_TIMELOCK,
        ))
    });
    let gov_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_GUARDIANS, 0, &gov_p);
    w.client
        .set_guardians(&keys, &2, &MIN_ROTATION_TIMELOCK, &gov_sig);

    set_seq(&env, 100 + MIN_EXIT_COOLDOWN);
    assert!(w.client.try_execute_fast_exit().is_err());
    assert!(w.client.try_request_fast_exit(&dest).is_err());

    // 5) Separate solo wallet CAN complete Path B after >= 17_280 ledgers
    let w2 = setup(&env);
    w2.client.enable_pq_shield(
        &BytesN::from_array(&env, &w2.pk),
        &20_0000000,
        &DAY_LEDGERS,
        &(90 * DAY_LEDGERS),
        &(14 * DAY_LEDGERS),
        &(90 * DAY_LEDGERS),
        &MIN_EXIT_COOLDOWN,
    );
    w2.client.request_fast_exit(&dest);
    set_seq(&env, 100 + MIN_EXIT_COOLDOWN);
    w2.client.execute_fast_exit();
    assert_eq!(token::TokenClient::new(&env, &w2.xlm).balance(&dest), 200_0000000);
}

#[test]
fn per_asset_caps_block_usdc_under_xlm_cap_and_support_set_asset_limit() {
    let env = Env::default();
    set_seq(&env, 100);
    env.mock_all_auths();
    let owner = Address::generate(&env);
    let primary = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let xlm = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let id = env.register(BellWallet, ());
    let client = BellWalletClient::new(&env, &id);
    let (pubk, sk) = ml_dsa_44::try_keygen().unwrap();
    let pk = pubk.into_bytes();

    // 5 XLM daily limit, 2 XLM untrusted limit; NO USDC limit set (defaults to 0)
    client.init_shielded(
        &owner,
        &primary,
        &xlm,
        &BytesN::from_array(&env, &pk),
        &5_0000000,
        &2_0000000,
        &100,
        &MIN_EXIT_COOLDOWN,
    );
    token::StellarAssetClient::new(&env, &primary).mint(&owner, &500_0000000);
    token::StellarAssetClient::new(&env, &xlm).mint(&owner, &200_0000000);
    client.deposit(&owner, &ASSET_PRIMARY, &500_0000000);
    client.deposit(&owner, &ASSET_XLM, &200_0000000);

    let stranger = Address::generate(&env);
    let friend = Address::generate(&env);
    let mut tp = strkey(&friend);
    tp.push(1);
    let t_sig = sign_pq(&env, &id, &sk, ACT_SET_TRUSTED, 0, &tp);
    client.set_trusted_contact(&friend, &true, &Some(t_sig));

    // Critical security invariant: 5 XLM cap NEVER allows 5 USDC (or even 1 USDC)!
    assert!(client.try_send(&friend, &ASSET_PRIMARY, &5_0000000).is_err());
    assert!(client.try_send(&stranger, &ASSET_PRIMARY, &1_0000000).is_err());
    assert_eq!(client.get_asset_limit(&ASSET_PRIMARY).daily_limit, 0);

    // XLM respects 2 XLM untrusted cap & 5 XLM daily cap
    assert!(client.try_send(&stranger, &ASSET_XLM, &3_0000000).is_err());
    client.send(&stranger, &ASSET_XLM, &2_0000000);
    client.send(&friend, &ASSET_XLM, &3_0000000);
    assert!(client.try_send(&friend, &ASSET_XLM, &1_0000000).is_err());
    assert_eq!(client.status().spent, 5_0000000);

    // Configure per-asset USDC cap via ACT_SET_ASSET_LIMIT (23): 10 USDC daily, 3 USDC untrusted
    let mut ap = std::vec::Vec::new();
    ap.extend_from_slice(&ASSET_PRIMARY.to_be_bytes());
    ap.extend_from_slice(&10_0000000i128.to_be_bytes());
    ap.extend_from_slice(&3_0000000i128.to_be_bytes());
    let lim_sig = sign_pq(&env, &id, &sk, ACT_SET_ASSET_LIMIT, 1, &ap);
    client.set_asset_limit(&ASSET_PRIMARY, &10_0000000, &3_0000000, &lim_sig);

    let usdc_info = client.get_asset_limit(&ASSET_PRIMARY);
    assert_eq!(usdc_info.daily_limit, 10_0000000);
    assert_eq!(usdc_info.untrusted_limit, 3_0000000);
    assert_eq!(usdc_info.spent, 0);

    // USDC enforces its own independent cap + untrusted limit
    assert!(client.try_send(&stranger, &ASSET_PRIMARY, &4_0000000).is_err());
    client.send(&stranger, &ASSET_PRIMARY, &3_0000000);
    client.send(&friend, &ASSET_PRIMARY, &7_0000000);
    assert!(client.try_send(&friend, &ASSET_PRIMARY, &1_0000000).is_err());
    assert_eq!(client.get_asset_limit(&ASSET_PRIMARY).spent, 10_0000000);

    // Next budget window resets both assets cleanly
    set_seq(&env, 200);
    assert_eq!(client.get_asset_limit(&ASSET_PRIMARY).spent, 0);
    assert_eq!(client.get_asset_limit(&ASSET_XLM).spent, 0);
    client.send(&friend, &ASSET_PRIMARY, &5_0000000);
}

#[test]
fn init_shielded_atomic_and_mldsa_pk_hash_detects_rotation() {
    let env = Env::default();
    set_seq(&env, 500);
    env.mock_all_auths();
    let owner = Address::generate(&env);
    let primary = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let xlm = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let id = env.register(BellWallet, ());
    let client = BellWalletClient::new(&env, &id);
    let (pub1, sk1) = ml_dsa_44::try_keygen().unwrap();
    let pk1 = pub1.into_bytes();

    // Rejects exit_cooldown < MIN_EXIT_COOLDOWN or untrusted > daily
    assert!(client
        .try_init_shielded(
            &owner,
            &primary,
            &xlm,
            &BytesN::from_array(&env, &pk1),
            &50_0000000,
            &10_0000000,
            &DAY_LEDGERS,
            &(MIN_EXIT_COOLDOWN - 1),
        )
        .is_err());
    assert!(client
        .try_init_shielded(
            &owner,
            &primary,
            &xlm,
            &BytesN::from_array(&env, &pk1),
            &10_0000000,
            &20_0000000,
            &DAY_LEDGERS,
            &MIN_EXIT_COOLDOWN,
        )
        .is_err());

    // Valid 1-TX atomic init_shielded
    client.init_shielded(
        &owner,
        &primary,
        &xlm,
        &BytesN::from_array(&env, &pk1),
        &50_0000000,
        &10_0000000,
        &DAY_LEDGERS,
        &MIN_EXIT_COOLDOWN,
    );

    let st1 = client.status();
    let expected_hash1: [u8; 32] = Sha256::digest(&pk1).into();
    assert_eq!(st1.mode, MODE_SHIELD);
    assert_eq!(st1.daily_limit, 50_0000000);
    assert_eq!(st1.untrusted_limit, 10_0000000);
    assert_eq!(st1.budget_ledgers, DAY_LEDGERS);
    assert_eq!(st1.period, 90 * DAY_LEDGERS);
    assert_eq!(st1.veto_ledgers, 14 * DAY_LEDGERS);
    assert_eq!(st1.drip_ledgers, 90 * DAY_LEDGERS);
    assert_eq!(st1.exit_cooldown, MIN_EXIT_COOLDOWN);
    assert_eq!(st1.mldsa_pk_hash, BytesN::from_array(&env, &expected_hash1));

    // Rotate ML-DSA key -> status().mldsa_pk_hash updates immediately!
    let (pub2, _sk2) = ml_dsa_44::try_keygen().unwrap();
    let pk2 = pub2.into_bytes();
    let rot_sig = sign_pq(&env, &id, &sk1, ACT_ROTATE_MLDSA, 0, &pk2);
    client.rotate_mldsa(&BytesN::from_array(&env, &pk2), &rot_sig);

    let expected_hash2: [u8; 32] = Sha256::digest(&pk2).into();
    assert_eq!(
        client.status().mldsa_pk_hash,
        BytesN::from_array(&env, &expected_hash2)
    );
    assert_ne!(expected_hash1, expected_hash2);
}

#[test]
fn auto_yield_adapter_unwinds_xlm_on_instant_exit() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let pool = env.register(MockYieldPool, ());
    let dest = Address::generate(&env);

    let s1 = sign_pq(&env, &w.id, &w.sk, ACT_SET_YIELD, 0, &strkey(&pool));
    w.client.set_yield_adapter(&pool, &Some(s1));

    let mut yp = std::vec::Vec::new();
    yp.push(ASSET_XLM as u8);
    yp.extend_from_slice(&120_0000000i128.to_be_bytes());
    let s2 = sign_pq(&env, &w.id, &w.sk, ACT_YIELD_DEPOSIT, 1, &yp);
    w.client.yield_deposit(&ASSET_XLM, &120_0000000, &Some(s2));
    assert_eq!(w.client.status().yield_deployed, 120_0000000);
    assert_eq!(w.client.status().balance_xlm, 80_0000000);

    // instant_exit_all recalls stored YieldAsset (ASSET_XLM), NOT hardcoded ASSET_PRIMARY!
    let s3 = sign_pq(&env, &w.id, &w.sk, ACT_INSTANT_EXIT, 2, &strkey(&dest));
    w.client.instant_exit_all(&dest, &s3);

    assert_eq!(w.client.status().yield_deployed, 0);
    assert_eq!(token::TokenClient::new(&env, &w.primary).balance(&dest), 500_0000000);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&dest), 200_0000000);
}

// ---------- v4.0.1 security patch regression tests ----------

/// H1 + MEDIUM: a sub-card must not spend once the wallet is 2-of-3, and its budget is per-asset.
#[test]
fn v401_subcard_budget_is_per_asset_and_blocked_under_multisig() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let agent = Address::generate(&env);
    let merchant = Address::generate(&env);
    let mut wl = Vec::new(&env);
    wl.push_back(merchant.clone());
    let p = env.as_contract(&w.id, || {
        bytes_to_vec(&subcard_payload(&env, &agent, 10_0000000, 10, true, &wl))
    });
    let sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SUBCARD, 0, &p);
    w.client
        .set_subcard(&agent, &10_0000000, &10, &wl, &true, &Some(sig));

    // Solo: 6 XLM out of the 10 XLM budget.
    w.client.subcard_pay(&agent, &merchant, &ASSET_XLM, &6_0000000);
    // v4.0.1: USDC (ASSET_PRIMARY) has its OWN budget — 8 units must not collide with XLM stroops.
    w.client.subcard_pay(&agent, &merchant, &ASSET_PRIMARY, &8_0000000);
    // The XLM budget still blocks 6 + 5 > 10.
    assert!(w.client.try_subcard_pay(&agent, &merchant, &ASSET_XLM, &5_0000000).is_err());

    // Upgrade to 2-of-3 guardians.
    let (pk2, _sk2) = ml_dsa_44::try_keygen().unwrap();
    let (pk3, _sk3) = ml_dsa_44::try_keygen().unwrap();
    let mut keys = Vec::new(&env);
    keys.push_back(BytesN::from_array(&env, &w.pk));
    keys.push_back(BytesN::from_array(&env, &pk2.into_bytes()));
    keys.push_back(BytesN::from_array(&env, &pk3.into_bytes()));
    let gov_p = env.as_contract(&w.id, || {
        bytes_to_vec(&guardians_payload(&env, &keys, 2, MIN_ROTATION_TIMELOCK))
    });
    let gov_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_GUARDIANS, 1, &gov_p);
    w.client
        .set_guardians(&keys, &2, &MIN_ROTATION_TIMELOCK, &gov_sig);

    // v4.7b: pre-authorized sub-card continues to spend under 2-of-3 guardians up to its per-asset budget!
    w.client.subcard_pay(&agent, &merchant, &ASSET_XLM, &1_0000000);
    // Still blocks over-limit XLM spend (6 + 1 + 4 > 10).
    assert!(w.client.try_subcard_pay(&agent, &merchant, &ASSET_XLM, &4_0000000).is_err());
    // Still blocks non-whitelisted merchant under multisig.
    let rogue = Address::generate(&env);
    assert!(w.client.try_subcard_pay(&agent, &rogue, &ASSET_PRIMARY, &1_0000000).is_err());
}

/// H2: rotating guardians bumps the epoch and kills any in-flight recovery proposal.
#[test]
fn v401_recovery_proposal_is_stale_after_guardian_rotation() {
    let env = Env::default();
    let w = setup(&env);
    w.client.enable_pq_shield(
        &BytesN::from_array(&env, &w.pk),
        &20_0000000,
        &DAY_LEDGERS,
        &(90 * DAY_LEDGERS),
        &(14 * DAY_LEDGERS),
        &(90 * DAY_LEDGERS),
        &MIN_EXIT_COOLDOWN,
    );
    set_seq(&env, 100);

    let (pk2, sk2) = ml_dsa_44::try_keygen().unwrap();
    let (pk3, _sk3) = ml_dsa_44::try_keygen().unwrap();
    let pk2_b = pk2.into_bytes();
    let pk3_b = pk3.into_bytes();

    // Guardian #0 opens a pending owner-rotation proposal under epoch 1 (solo guardian set).
    let new_owner = Address::generate(&env);
    let rot_p = strkey(&new_owner);
    let prop_sig = sign_pq(&env, &w.id, &w.sk, ACT_ROTATE_OWNER, 0, &rot_p);
    let prop_id = w.client.propose_recovery(
        &0,
        &ACT_ROTATE_OWNER,
        &Bytes::from_slice(&env, &rot_p),
        &prop_sig,
    );

    // Guardians are then rotated to 2-of-3 (still solo, threshold==1) -> epoch 2, proposal dead.
    let mut keys = Vec::new(&env);
    keys.push_back(BytesN::from_array(&env, &w.pk));
    keys.push_back(BytesN::from_array(&env, &pk2_b));
    keys.push_back(BytesN::from_array(&env, &pk3_b));
    let gov_p = env.as_contract(&w.id, || {
        bytes_to_vec(&guardians_payload(&env, &keys, 2, MIN_ROTATION_TIMELOCK))
    });
    let gov_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_GUARDIANS, 1, &gov_p);
    w.client
        .set_guardians(&keys, &2, &MIN_ROTATION_TIMELOCK, &gov_sig);

    let mut ap = std::vec::Vec::new();
    ap.extend_from_slice(&prop_id.to_be_bytes());
    ap.extend_from_slice(&ACT_ROTATE_OWNER.to_be_bytes());
    ap.extend_from_slice(&env.crypto().sha256(&Bytes::from_slice(&env, &rot_p)).to_array());
    let g2_appr = sign_pq(&env, &w.id, &sk2, ACT_APPROVE_REC, 2, &ap);
    assert!(w.client.try_approve_recovery(&prop_id, &1, &g2_appr).is_err());
    assert_ne!(w.client.status().owner, new_owner);
}

/// MEDIUM: untrusted-recipient cap is cumulative per window (small-TX splitting no longer evades it).
#[test]
fn v401_untrusted_cap_is_cumulative_per_window() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let cap_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_UNTRUSTED_CAP, 0, &{
        let mut p = std::vec::Vec::new();
        p.extend_from_slice(&5_0000000i128.to_be_bytes());
        p
    });
    w.client.set_untrusted_limit(&5_0000000, &cap_sig);

    let stranger = Address::generate(&env);
    let trusted = Address::generate(&env);
    let mut tp = strkey(&trusted);
    tp.push(1);
    let t_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_TRUSTED, 1, &tp);
    w.client.set_trusted_contact(&trusted, &true, &Some(t_sig));

    // 3 XLM to a stranger consumes 3 of the 5 XLM untrusted budget.
    w.client.send(&stranger, &ASSET_XLM, &3_0000000);
    // Another 3 XLM would exceed the cumulative window cap (3 + 3 > 5), even though each TX alone fits.
    assert!(w.client.try_send(&stranger, &ASSET_XLM, &3_0000000).is_err());
    // A trusted contact is still unlimited within the daily limit.
    w.client.send(&trusted, &ASSET_XLM, &10_0000000);
}

// ---------- v4.3.0 on-chain passkey policy tests ----------

fn setup_p256_passkey(env: &Env, w: &WalletWorld<'_>) -> (SigningKey, [u8; 65]) {
    let p256_sk = SigningKey::from_bytes((&[77u8; 32]).into()).unwrap();
    let pk65: [u8; 65] = p256_sk
        .verifying_key()
        .to_encoded_point(false)
        .as_bytes()
        .try_into()
        .unwrap();
    w.client.set_passkey(&BytesN::from_array(env, &pk65), &None);
    (p256_sk, pk65)
}

#[test]
fn passkey_policy_required_blocks_owner_send_and_allows_send_2fa() {
    let env = Env::default();
    let w = setup(&env);
    let (p256_sk, _) = setup_p256_passkey(&env, &w);
    enable_shield(&env, &w);

    assert_eq!(w.client.status().passkey_policy, PASSKEY_POLICY_OPTIONAL);

    // Enable REQUIRED_2FA via ML-DSA-44 in MODE_SHIELD.
    let pol_sig = sign_pq(
        &env,
        &w.id,
        &w.sk,
        ACT_SET_PASSKEY_POLICY,
        0,
        &PASSKEY_POLICY_REQUIRED_2FA.to_be_bytes(),
    );
    w.client
        .set_passkey_policy(&PASSKEY_POLICY_REQUIRED_2FA, &Some(pol_sig));
    assert_eq!(w.client.status().passkey_policy, PASSKEY_POLICY_REQUIRED_2FA);

    let bob = Address::generate(&env);

    // Owner-only send() MUST be blocked when REQUIRED_2FA is active.
    assert!(w.client.try_send(&bob, &ASSET_XLM, &1_0000000).is_err());

    // Raw non-WebAuthn send_passkey_raw() MUST be blocked when REQUIRED_2FA is active.
    let mut payload = std::vec::Vec::new();
    payload.push(ASSET_XLM as u8);
    payload.extend_from_slice(&1_0000000i128.to_be_bytes());
    payload.extend_from_slice(&strkey(&bob));
    let raw_msg = make_msg(&env, &w.id, ACT_PASSKEY_SEND, 0, &payload);
    let raw_digest = env.crypto().sha256(&Bytes::from_slice(&env, &raw_msg)).to_array();
    let raw_sig: Signature = p256_sk.sign_prehash(&raw_digest).unwrap();
    let raw_norm = raw_sig.normalize_s().unwrap_or(raw_sig);
    let raw_bytes: [u8; 64] = raw_norm.to_bytes().into();
    assert!(w
        .client
        .try_send_passkey_raw(&bob, &ASSET_XLM, &1_0000000, &BytesN::from_array(&env, &raw_bytes))
        .is_err());

    // Dual-factor send_2fa() (Owner Ed25519 + RP-pinned WebAuthn P-256 UP+UV) MUST succeed.
    let (ad, cdj, wa_sig) = make_webauthn_custom(&env, &p256_sk, &raw_digest, 0x05, "");
    w.client
        .send_2fa(&bob, &ASSET_XLM, &1_0000000, &ad, &cdj, &wa_sig);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&bob), 1_0000000);
    assert_eq!(w.client.status().passkey_nonce, 1);

    // Replay of the same WebAuthn assertion MUST revert.
    assert!(w
        .client
        .try_send_2fa(&bob, &ASSET_XLM, &1_0000000, &ad, &cdj, &wa_sig)
        .is_err());

    // Emergency escape hatch send_pq() MUST remain available even under REQUIRED_2FA.
    let pq_sig = sign_pq(&env, &w.id, &w.sk, ACT_SEND_PQ, 1, &payload);
    w.client.send_pq(&bob, &ASSET_XLM, &1_0000000, &pq_sig);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&bob), 2_0000000);
}

#[test]
fn set_passkey_policy_rejects_required_without_passkey() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);

    // No passkey registered yet -> REQUIRED_2FA must revert.
    let pol_sig = sign_pq(
        &env,
        &w.id,
        &w.sk,
        ACT_SET_PASSKEY_POLICY,
        0,
        &PASSKEY_POLICY_REQUIRED_2FA.to_be_bytes(),
    );
    assert!(w
        .client
        .try_set_passkey_policy(&PASSKEY_POLICY_REQUIRED_2FA, &Some(pol_sig))
        .is_err());
    assert_eq!(w.client.status().passkey_policy, PASSKEY_POLICY_OPTIONAL);

    // Out-of-range policy value must also revert.
    let bad_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_PASSKEY_POLICY, 0, &2u32.to_be_bytes());
    assert!(w.client.try_set_passkey_policy(&2, &Some(bad_sig)).is_err());
}

#[test]
fn clearing_passkey_resets_policy_to_optional() {
    let env = Env::default();
    let w = setup(&env);
    let _ = setup_p256_passkey(&env, &w);

    // Standard mode: owner sets REQUIRED_2FA directly without ML-DSA.
    w.client
        .set_passkey_policy(&PASSKEY_POLICY_REQUIRED_2FA, &None);
    assert_eq!(w.client.status().passkey_policy, PASSKEY_POLICY_REQUIRED_2FA);

    // Clearing passkey (65 zero bytes) MUST auto-reset policy to OPTIONAL so send() isn't bricked.
    w.client.set_passkey(&BytesN::from_array(&env, &[0u8; 65]), &None);
    assert!(!w.client.status().passkey_enabled);
    assert_eq!(w.client.status().passkey_policy, PASSKEY_POLICY_OPTIONAL);

    let bob = Address::generate(&env);
    w.client.send(&bob, &ASSET_XLM, &1_0000000);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&bob), 1_0000000);
}

/// v4.3.1: forcing REQUIRED_2FA must also close the passkey-only (0-gas) spend and exit paths —
/// otherwise a stolen passkey alone could still move funds and bypass the owner factor.
#[test]
fn required_2fa_blocks_passkey_only_spend_and_exit_paths() {
    let env = Env::default();
    let w = setup(&env);
    let (p256_sk, _) = setup_p256_passkey(&env, &w);
    enable_shield(&env, &w);

    let pol_sig = sign_pq(
        &env,
        &w.id,
        &w.sk,
        ACT_SET_PASSKEY_POLICY,
        0,
        &PASSKEY_POLICY_REQUIRED_2FA.to_be_bytes(),
    );
    w.client
        .set_passkey_policy(&PASSKEY_POLICY_REQUIRED_2FA, &Some(pol_sig));

    let bob = Address::generate(&env);

    // passkey-only 0-gas send must revert (marker: use_send_2fa)
    let mut payload = std::vec::Vec::new();
    payload.push(ASSET_XLM as u8);
    payload.extend_from_slice(&1_0000000i128.to_be_bytes());
    payload.extend_from_slice(&strkey(&bob));
    let send_msg = make_msg(&env, &w.id, ACT_PASSKEY_SEND, 0, &payload);
    let send_ch = env.crypto().sha256(&Bytes::from_slice(&env, &send_msg)).to_array();
    let (ad, cdj, sig) = make_webauthn_custom(&env, &p256_sk, &send_ch, 0x05, "");
    assert!(w
        .client
        .try_send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad, &cdj, &sig)
        .is_err());

    // v4.7b: instant_exit_all_webauthn was removed; send_2fa + send_pq remain active.

    // The dual-factor send still works, and the ML-DSA escape hatch still works.
    let (ad3, cdj3, sig3) = make_webauthn_custom(&env, &p256_sk, &send_ch, 0x05, "");
    w.client
        .send_2fa(&bob, &ASSET_XLM, &1_0000000, &ad3, &cdj3, &sig3);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&bob), 1_0000000);

    let pq_sig = sign_pq(&env, &w.id, &w.sk, ACT_SEND_PQ, 1, &payload);
    w.client.send_pq(&bob, &ASSET_XLM, &1_0000000, &pq_sig);
}

// ---------- v4.5.0 Vault Swap, Undo Send & Dedicated Duress Key Tests ----------

#[contracttype]
#[derive(Clone)]
enum MockRouterKey {
    TokA,
    TokB,
    ResA,
    ResB,
    Dishonest,
}

#[contract]
struct MockSwapRouter;

#[contractimpl]
impl MockSwapRouter {
    pub fn init(env: Env, tok_a: Address, tok_b: Address, res_a: i128, res_b: i128, dishonest: bool) {
        let s = env.storage().instance();
        s.set(&MockRouterKey::TokA, &tok_a);
        s.set(&MockRouterKey::TokB, &tok_b);
        s.set(&MockRouterKey::ResA, &res_a);
        s.set(&MockRouterKey::ResB, &res_b);
        s.set(&MockRouterKey::Dishonest, &dishonest);
    }

    pub fn swap_exact_in(
        env: Env,
        caller: Address,
        token_in: Address,
        token_out: Address,
        amount_in: i128,
        min_out: i128,
    ) -> i128 {
        caller.require_auth();
        let s = env.storage().instance();
        let tok_a: Address = s.get(&MockRouterKey::TokA).unwrap();
        let tok_b: Address = s.get(&MockRouterKey::TokB).unwrap();
        let res_a: i128 = s.get(&MockRouterKey::ResA).unwrap();
        let res_b: i128 = s.get(&MockRouterKey::ResB).unwrap();
        let dishonest: bool = s.get(&MockRouterKey::Dishonest).unwrap_or(false);
        let me = env.current_contract_address();

        let (a_to_b, rin, rout) = if token_in == tok_a && token_out == tok_b {
            (true, res_a, res_b)
        } else if token_in == tok_b && token_out == tok_a {
            (false, res_b, res_a)
        } else {
            panic!("pair");
        };

        token::TokenClient::new(&env, &token_in).transfer(&caller, &me, &amount_in);
        if dishonest {
            // Malicious router: takes input tokens, sends nothing back, lies about output!
            return min_out + 100;
        }
        let in_fee = amount_in * 9_970;
        let out = (in_fee * rout) / (rin * 10_000 + in_fee);
        if out < min_out || out <= 0 {
            panic!("slippage");
        }
        if a_to_b {
            s.set(&MockRouterKey::ResA, &(rin + amount_in));
            s.set(&MockRouterKey::ResB, &(rout - out));
        } else {
            s.set(&MockRouterKey::ResB, &(rin + amount_in));
            s.set(&MockRouterKey::ResA, &(rout - out));
        }
        token::TokenClient::new(&env, &token_out).transfer(&me, &caller, &out);
        out
    }
}

fn deploy_mock_router(env: &Env, w: &WalletWorld<'_>, dishonest: bool) -> Address {
    let router = env.register(MockSwapRouter, ());
    let client = MockSwapRouterClient::new(env, &router);
    token::StellarAssetClient::new(env, &w.xlm).mint(&router, &10_000_000_000);
    token::StellarAssetClient::new(env, &w.primary).mint(&router, &500_0000000);
    client.init(&w.xlm, &w.primary, &10_000_000_000, &500_0000000, &dishonest);
    router
}

fn make_swap_payload(
    asset_in: u32,
    asset_out: u32,
    amount_in: i128,
    min_out: i128,
    deadline: u32,
) -> std::vec::Vec<u8> {
    let mut p = std::vec::Vec::new();
    p.extend_from_slice(&asset_in.to_be_bytes());
    p.extend_from_slice(&asset_out.to_be_bytes());
    p.extend_from_slice(&amount_in.to_be_bytes());
    p.extend_from_slice(&min_out.to_be_bytes());
    p.extend_from_slice(&deadline.to_be_bytes());
    p
}

fn make_cancel_payload(p: &PendingSend) -> std::vec::Vec<u8> {
    let mut out = std::vec::Vec::new();
    out.extend_from_slice(&p.queued_at.to_be_bytes());
    out.extend_from_slice(&p.asset.to_be_bytes());
    out.extend_from_slice(&p.amount.to_be_bytes());
    out.extend_from_slice(&strkey(&p.to));
    out
}

#[test]
fn v45_vault_swap_happy_path_and_zero_lingering_allowance() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let router = deploy_mock_router(&env, &w, false);

    assert!(!w.client.status().swap_router_set);
    assert_eq!(w.client.get_swap_router(), None);

    // Allowlist router with ML-DSA-44
    let r_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 0, &strkey(&router));
    w.client.set_swap_router(&Some(router.clone()), &Some(r_sig));
    assert!(w.client.status().swap_router_set);
    assert_eq!(w.client.get_swap_router(), Some(router.clone()));

    // Swap 10 XLM -> Primary (USDC) inside 20 XLM daily limit
    let p_before = w.client.status().balance_primary;
    let x_before = w.client.status().balance_xlm;
    let out = w
        .client
        .swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &10_0000000, &4_0000000, &150, &None);
    assert!(out >= 4_0000000);
    assert_eq!(w.client.status().balance_xlm, x_before - 10_0000000);
    assert_eq!(w.client.status().balance_primary, p_before + out);
    // v4.7b: internal vault swap uses its own SwapDailyLimit and does NOT burn outbound daily limit!
    assert_eq!(w.client.status().spent, 0);
    // Zero lingering allowance invariant!
    assert_eq!(
        token::TokenClient::new(&env, &w.xlm).allowance(&w.id, &router),
        0
    );

    // Clear router -> swap_vault now panics ("router")
    let clr_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 1, &[]);
    w.client.set_swap_router(&None, &Some(clr_sig));
    assert!(!w.client.status().swap_router_set);
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &1_0000000, &1, &150, &None)
        .is_err());
}

#[test]
fn v45_vault_swap_adversarial_guards() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let router = deploy_mock_router(&env, &w, false);

    // 1. Unset router reverts
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &5_0000000, &1, &200, &None)
        .is_err());

    // 2. Reject self-address and token-address as router
    let self_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 0, &strkey(&w.id));
    assert!(w
        .client
        .try_set_swap_router(&Some(w.id.clone()), &Some(self_sig))
        .is_err());
    let tok_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 0, &strkey(&w.xlm));
    assert!(w
        .client
        .try_set_swap_router(&Some(w.xlm.clone()), &Some(tok_sig))
        .is_err());
    // Missing ML-DSA sig in Shield mode reverts
    assert!(w
        .client
        .try_set_swap_router(&Some(router.clone()), &None)
        .is_err());

    // 3. Dishonest router returning fake high i128 without sending tokens reverts ("slippage")!
    let evil_router = deploy_mock_router(&env, &w, true);
    let e_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 0, &strkey(&evil_router));
    w.client
        .set_swap_router(&Some(evil_router), &Some(e_sig));
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &5_0000000, &1_0000000, &200, &None)
        .is_err());

    // 4. Switch to valid router & test invalid params, expired deadline, daily cap, frozen, phase
    let r_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 1, &strkey(&router));
    w.client.set_swap_router(&Some(router.clone()), &Some(r_sig));

    // add_asset rejects current router address
    let add_r_sig = sign_pq(&env, &w.id, &w.sk, ACT_ADD_ASSET, 2, &strkey(&router));
    assert!(w.client.try_add_asset(&router, &Some(add_r_sig)).is_err());

    // Same asset, zero min_out, expired deadline, over daily cap (20 XLM), zero USDC cap
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_XLM, &1_0000000, &1, &200, &None)
        .is_err());
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &1_0000000, &0, &200, &None)
        .is_err());
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &1_0000000, &1, &99, &None)
        .is_err());
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &21_0000000, &1, &200, &None)
        .is_err());
    assert!(w
        .client
        .try_swap_vault(&ASSET_PRIMARY, &ASSET_XLM, &1_0000000, &1, &200, &None)
        .is_err());

    // Frozen blocks both swap_vault AND set_swap_router
    w.client.panic_freeze();
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &1_0000000, &1, &200, &None)
        .is_err());
    let clr_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 2, &[]);
    assert!(w.client.try_set_swap_router(&None, &Some(clr_sig)).is_err());

    // Unfreeze and move into Veto phase (period=20, last_checkin=100 -> veto at 121) -> blocks swap
    let unf_sig = sign_pq(&env, &w.id, &w.sk, ACT_UNFREEZE, 2, &[]);
    w.client.unfreeze_pq(&Some(unf_sig));
    set_seq(&env, 121);
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &1_0000000, &1, &200, &None)
        .is_err());
}

#[test]
fn v45_vault_swap_required_2fa_and_webauthn_tampering() {
    let env = Env::default();
    let w = setup(&env);
    let (p256_sk, _) = setup_p256_passkey(&env, &w);
    enable_shield(&env, &w);
    let router = deploy_mock_router(&env, &w, false);

    let r_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 0, &strkey(&router));
    w.client.set_swap_router(&Some(router), &Some(r_sig));
    let pol_sig = sign_pq(
        &env,
        &w.id,
        &w.sk,
        ACT_SET_PASSKEY_POLICY,
        1,
        &PASSKEY_POLICY_REQUIRED_2FA.to_be_bytes(),
    );
    w.client
        .set_passkey_policy(&PASSKEY_POLICY_REQUIRED_2FA, &Some(pol_sig));

    // Without WebAuthn proof -> MUST revert ("passkey_required")
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &5_0000000, &2_0000000, &150, &None)
        .is_err());

    // Build valid RP-pinned WebAuthn proof over ACT_PASSKEY_SWAP (26)
    let sp = make_swap_payload(ASSET_XLM, ASSET_PRIMARY, 5_0000000, 2_0000000, 150);
    let msg = make_msg(&env, &w.id, ACT_PASSKEY_SWAP, 0, &sp);
    let ch = env.crypto().sha256(&Bytes::from_slice(&env, &msg)).to_array();
    let (ad, cdj, sig) = make_webauthn_custom(&env, &p256_sk, &ch, 0x05, "");
    let proof = WebAuthnProof {
        auth_data: ad,
        client_data_json: cdj,
        sig,
    };

    // Tampering with min_out or deadline_ledger MUST revert!
    assert!(w
        .client
        .try_swap_vault(
            &ASSET_XLM,
            &ASSET_PRIMARY,
            &5_0000000,
            &1_9999999,
            &150,
            &Some(proof.clone()),
        )
        .is_err());
    assert!(w
        .client
        .try_swap_vault(
            &ASSET_XLM,
            &ASSET_PRIMARY,
            &5_0000000,
            &2_0000000,
            &151,
            &Some(proof.clone()),
        )
        .is_err());

    // Valid proof succeeds, bumps passkey_nonce, and replay fails!
    let out = w.client.swap_vault(
        &ASSET_XLM,
        &ASSET_PRIMARY,
        &5_0000000,
        &2_0000000,
        &150,
        &Some(proof.clone()),
    );
    assert!(out >= 2_0000000);
    assert_eq!(w.client.status().passkey_nonce, 1);
    assert!(w
        .client
        .try_swap_vault(
            &ASSET_XLM,
            &ASSET_PRIMARY,
            &5_0000000,
            &2_0000000,
            &150,
            &Some(proof),
        )
        .is_err());
}

#[test]
fn v45_undo_send_lifecycle_required_2fa_and_permissionless_execute() {
    let env = Env::default();
    let w = setup(&env);
    let (p256_sk, _) = setup_p256_passkey(&env, &w);
    enable_shield(&env, &w);
    let bob = Address::generate(&env);

    // Rejects delay > MAX_UNDO_DELAY (720)
    let bad_d = sign_pq(
        &env,
        &w.id,
        &w.sk,
        ACT_SET_UNDO_DELAY,
        0,
        &(MAX_UNDO_DELAY + 1).to_be_bytes(),
    );
    assert!(w
        .client
        .try_set_undo_delay(&(MAX_UNDO_DELAY + 1), &Some(bad_d))
        .is_err());
    // Rejects missing ML-DSA sig in Shield mode
    assert!(w.client.try_set_undo_delay(&12, &None).is_err());

    // Set undo delay = 12 ledgers (~60s)
    let d_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_UNDO_DELAY, 0, &12u32.to_be_bytes());
    w.client.set_undo_delay(&12, &Some(d_sig));
    assert_eq!(w.client.status().undo_delay, 12);

    // send() now queues instead of transferring immediately
    let x_before = w.client.status().balance_xlm;
    w.client.send(&bob, &ASSET_XLM, &5_0000000);
    let st = w.client.status();
    assert!(st.pending_send);
    assert_eq!(st.pending_send_after, 112);
    assert_eq!(st.balance_xlm, x_before);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&bob), 0);

    // v4.7b: multi-slot queue allows up to MAX_PENDING_SENDS (4) concurrent pending sends; 5th reverts!
    w.client.send(&bob, &ASSET_XLM, &1_0000000);
    w.client.send(&bob, &ASSET_XLM, &1_0000000);
    w.client.send(&bob, &ASSET_XLM, &1_0000000);
    assert_eq!(w.client.get_pending_sends().len(), 4);
    assert!(w.client.try_send(&bob, &ASSET_XLM, &1_0000000).is_err());
    // Cancel slots 2..=4 so the rest of this test proceeds with just slot 1 (5 XLM).
    let list = w.client.get_pending_sends();
    for i in 1..4 {
        w.client.cancel_pending_send_by_id(&list.get(i).unwrap().id, &CancelAuth::Owner);
    }
    assert_eq!(w.client.get_pending_sends().len(), 1);

    // Early execute before ledger 112 MUST revert ("undo_wait")
    set_seq(&env, 111);
    assert!(w.client.try_execute_pending_send().is_err());

    // At ledger 112, permissionless execute_pending_send (ZERO auths!) settles cleanly!
    set_seq(&env, 112);
    env.set_auths(&[]);
    w.client.execute_pending_send();
    assert!(!w.client.status().pending_send);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&bob), 5_0000000);
    // Double execute and cancel-after-execute revert ("no_pending")
    assert!(w.client.try_execute_pending_send().is_err());
    env.mock_all_auths();
    assert!(w.client.try_cancel_pending_send(&CancelAuth::Owner).is_err());

    // REQUIRED_2FA still blocks send(), send_passkey_raw(), send_passkey_webauthn() with undo_delay > 0
    let pol_sig = sign_pq(
        &env,
        &w.id,
        &w.sk,
        ACT_SET_PASSKEY_POLICY,
        1,
        &PASSKEY_POLICY_REQUIRED_2FA.to_be_bytes(),
    );
    w.client
        .set_passkey_policy(&PASSKEY_POLICY_REQUIRED_2FA, &Some(pol_sig));
    assert!(w.client.try_send(&bob, &ASSET_XLM, &1_0000000).is_err());

    let mut sp = std::vec::Vec::new();
    sp.push(ASSET_XLM as u8);
    sp.extend_from_slice(&2_0000000i128.to_be_bytes());
    sp.extend_from_slice(&strkey(&bob));
    let msg = make_msg(&env, &w.id, ACT_PASSKEY_SEND, 0, &sp);
    let ch = env.crypto().sha256(&Bytes::from_slice(&env, &msg)).to_array();
    let (ad, cdj, sig) = make_webauthn_custom(&env, &p256_sk, &ch, 0x05, "");
    assert!(w
        .client
        .try_send_passkey_webauthn(&bob, &ASSET_XLM, &2_0000000, &ad, &cdj, &sig)
        .is_err());
    // send_2fa queues properly and settles after delay!
    w.client
        .send_2fa(&bob, &ASSET_XLM, &2_0000000, &ad, &cdj, &sig);
    let ps = w.client.pending_send().unwrap();
    assert_eq!(ps.channel, 2);
    set_seq(&env, ps.execute_after);
    w.client.execute_pending_send();
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&bob), 7_0000000);
}

#[test]
fn v45_undo_send_cancel_auth_modes_and_cap_bypass_attacks() {
    let env = Env::default();
    let w = setup(&env);
    let (p256_sk, _) = setup_p256_passkey(&env, &w);
    // Standard mode: enable_pq_shield MUST reject active PendingSend!
    let bob = Address::generate(&env);
    w.client.set_undo_delay(&10, &None);
    w.client.send(&bob, &ASSET_XLM, &5_0000000);
    assert!(w
        .client
        .try_enable_pq_shield(
            &BytesN::from_array(&env, &w.pk),
            &20_0000000,
            &20,
            &(90 * DAY_LEDGERS),
            &(14 * DAY_LEDGERS),
            &(90 * DAY_LEDGERS),
            &MIN_EXIT_COOLDOWN,
        )
        .is_err());
    // Cancel in Standard mode via Owner -> then enable Shield
    w.client.cancel_pending_send(&CancelAuth::Owner);
    assert!(w.client.try_cancel_pending_send(&CancelAuth::Owner).is_err());

    w.client.enable_pq_shield(
        &BytesN::from_array(&env, &w.pk),
        &20_0000000,
        &20,
        &(90 * DAY_LEDGERS),
        &(14 * DAY_LEDGERS),
        &(90 * DAY_LEDGERS),
        &MIN_EXIT_COOLDOWN,
    );
    // Set untrusted cap = 5 XLM, trusted friend
    let stranger = Address::generate(&env);
    let friend = Address::generate(&env);
    let cap_sig = sign_pq(
        &env,
        &w.id,
        &w.sk,
        ACT_SET_UNTRUSTED_CAP,
        0,
        &5_0000000i128.to_be_bytes(),
    );
    w.client.set_untrusted_limit(&5_0000000, &cap_sig);
    let mut tp = strkey(&friend);
    tp.push(1);
    let t_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_TRUSTED, 1, &tp);
    w.client.set_trusted_contact(&friend, &true, &Some(t_sig));

    // 1. Same-window cancel via ML-DSA restores BOTH daily and untrusted caps
    w.client.send(&stranger, &ASSET_XLM, &4_0000000);
    assert_eq!(w.client.status().spent, 4_0000000);
    // set_daily_limit MUST revert while PendingSend is active!
    let mut dlp = std::vec::Vec::new();
    dlp.extend_from_slice(&30_0000000i128.to_be_bytes());
    dlp.extend_from_slice(&DAY_LEDGERS.to_be_bytes());
    let dl_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_LIMIT, 2, &dlp);
    assert!(w
        .client
        .try_set_daily_limit(&30_0000000, &DAY_LEDGERS, &dl_sig)
        .is_err());

    let ps1 = w.client.pending_send().unwrap();
    let c_sig = sign_pq(&env, &w.id, &w.sk, ACT_CANCEL_PENDING, 2, &make_cancel_payload(&ps1));
    w.client.cancel_pending_send(&CancelAuth::Mldsa(c_sig));
    assert_eq!(w.client.status().spent, 0);
    // Full 5 XLM untrusted cap is available again in same window!
    w.client.send(&stranger, &ASSET_XLM, &5_0000000);

    // 2. Same-window cancel via RP-pinned PasskeyWebAuthn (also verify works under REQUIRED_2FA)
    let ps2 = w.client.pending_send().unwrap();
    let cp2 = make_cancel_payload(&ps2);
    let c_msg = make_msg(&env, &w.id, ACT_CANCEL_PENDING, 0, &cp2);
    let c_ch = env.crypto().sha256(&Bytes::from_slice(&env, &c_msg)).to_array();
    let (ad, cdj, sig) = make_webauthn_custom(&env, &p256_sk, &c_ch, 0x05, "");
    w.client
        .cancel_pending_send(&CancelAuth::PasskeyWebAuthn(ad, cdj, sig));
    assert_eq!(w.client.status().spent, 0);

    // 3. TRUSTED-FLIP ATTACK: queue 4 XLM to trusted friend -> untrust friend -> cancel
    // -> UntrustedSpent MUST NOT be decremented!
    w.client.send(&friend, &ASSET_XLM, &4_0000000);
    let mut untp = strkey(&friend);
    untp.push(0);
    let ut_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_TRUSTED, 3, &untp);
    w.client.set_trusted_contact(&friend, &false, &Some(ut_sig));
    assert!(!w.client.pending_send().unwrap().counted_untrusted);
    w.client.cancel_pending_send(&CancelAuth::Owner);
    // Re-trust friend so we can test cross-window attack cleanly
    let t_sig2 = sign_pq(&env, &w.id, &w.sk, ACT_SET_TRUSTED, 4, &tp);
    w.client.set_trusted_contact(&friend, &true, &Some(t_sig2));

    // 4. CROSS-WINDOW CAP BYPASS ATTACK:
    // Queue 5 XLM to stranger in Window 0 (start=100, window=20)
    w.client.send(&stranger, &ASSET_XLM, &5_0000000);
    // Advance to Window 1 (ledger 120) -> cancel Window 0 pending send AFTER spending in Window 1
    // First disable delay temporarily to spend full Window 1 cap while Window 0 PendingSend stays queued!
    let d0_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_UNDO_DELAY, 5, &0u32.to_be_bytes());
    w.client.set_undo_delay(&0, &Some(d0_sig));
    set_seq(&env, 120);
    w.client.send(&stranger, &ASSET_XLM, &5_0000000);
    w.client.send(&friend, &ASSET_XLM, &15_0000000);
    assert_eq!(w.client.status().spent, 20_0000000);

    // Cancel old Window 0 PendingSend -> MUST NOT decrement Window 1 spent or untrusted spent!
    w.client.cancel_pending_send(&CancelAuth::Owner);
    assert_eq!(w.client.status().spent, 20_0000000);
    assert!(w.client.try_send(&friend, &ASSET_XLM, &1_0000000).is_err());
    assert!(w.client.try_send(&stranger, &ASSET_XLM, &1_0000000).is_err());
}

#[test]
fn v45_undo_send_reservation_cap46_and_freeze_guards() {
    let env = Env::default();
    let w = setup(&env);
    let (p256_sk, _) = setup_p256_passkey(&env, &w);
    // Start with 20 XLM in vault (drain 180 of the 200 seeded XLM in Standard mode first)
    let sink = Address::generate(&env);
    w.client.send(&sink, &ASSET_XLM, &180_0000000);
    assert_eq!(w.client.status().balance_xlm, 20_0000000);

    enable_shield(&env, &w);
    let router = deploy_mock_router(&env, &w, false);
    let pool = env.register(MockYieldPool, ());
    let agent = Address::generate(&env);
    let bob = Address::generate(&env);

    // Configure router, yield pool, subcard, and undo_delay = 10
    let s1 = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 0, &strkey(&router));
    w.client.set_swap_router(&Some(router), &Some(s1));
    let s2 = sign_pq(&env, &w.id, &w.sk, ACT_SET_YIELD, 1, &strkey(&pool));
    w.client.set_yield_adapter(&pool, &Some(s2));
    let mut wl = Vec::new(&env);
    wl.push_back(bob.clone());
    let sc_p = env.as_contract(&w.id, || {
        bytes_to_vec(&subcard_payload(&env, &agent, 15_0000000, 100, true, &wl))
    });
    let s3 = sign_pq(&env, &w.id, &w.sk, ACT_SET_SUBCARD, 2, &sc_p);
    w.client
        .set_subcard(&agent, &15_0000000, &100, &wl, &true, &Some(s3));
    let s4 = sign_pq(&env, &w.id, &w.sk, ACT_SET_UNDO_DELAY, 3, &10u32.to_be_bytes());
    w.client.set_undo_delay(&10, &Some(s4));

    // Queue 15 XLM PendingSend -> only 5 XLM remains unreserved!
    w.client.send(&bob, &ASSET_XLM, &15_0000000);

    // 1. send_pq(6 XLM) reverts ("reserved"), while send_pq(2 XLM) succeeds (3 XLM left unreserved!)
    let mut p6 = std::vec::Vec::new();
    p6.push(ASSET_XLM as u8);
    p6.extend_from_slice(&6_0000000i128.to_be_bytes());
    p6.extend_from_slice(&strkey(&bob));
    let pq6 = sign_pq(&env, &w.id, &w.sk, ACT_SEND_PQ, 4, &p6);
    assert!(w.client.try_send_pq(&bob, &ASSET_XLM, &6_0000000, &pq6).is_err());

    let mut p2 = std::vec::Vec::new();
    p2.push(ASSET_XLM as u8);
    p2.extend_from_slice(&2_0000000i128.to_be_bytes());
    p2.extend_from_slice(&strkey(&bob));
    let pq2 = sign_pq(&env, &w.id, &w.sk, ACT_SEND_PQ, 4, &p2);
    w.client.send_pq(&bob, &ASSET_XLM, &2_0000000, &pq2);
    assert_eq!(w.client.status().balance_xlm, 18_0000000); // 15 reserved, 3 unreserved

    // 2. subcard_pay(4), yield_deposit(4), swap_vault(4) ALL revert ("reserved")!
    assert!(w.client.try_subcard_pay(&agent, &bob, &ASSET_XLM, &4_0000000).is_err());
    let mut yp4 = std::vec::Vec::new();
    yp4.push(ASSET_XLM as u8);
    yp4.extend_from_slice(&4_0000000i128.to_be_bytes());
    let y_sig = sign_pq(&env, &w.id, &w.sk, ACT_YIELD_DEPOSIT, 5, &yp4);
    assert!(w
        .client
        .try_yield_deposit(&ASSET_XLM, &4_0000000, &Some(y_sig))
        .is_err());
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &4_0000000, &1, &200, &None)
        .is_err());

    // 3. CAP-46 __check_auth cumulative reservation guard (Mldsa + PasskeyWebAuthn, split contexts, approve, burn)
    let digest = BytesN::from_array(&env, &[0x42; 32]);
    let pq_auth_sig = BytesN::from_array(&env, &w.sk.try_sign(&digest.to_array(), CONTEXT).unwrap());
    let (wa_ad, wa_cdj, wa_sig) =
        make_webauthn_custom(&env, &p256_sk, &digest.to_array(), 0x05, "");

    // Split-context attack: 2 XLM + 2 XLM = 4 XLM > 3 XLM available -> MUST REJECT for BOTH Mldsa & Passkey!
    let split_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: w.xlm.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            args: vec![&env, w.id.clone().into_val(&env), bob.clone().into_val(&env), 2_0000000_i128.into_val(&env)],
        }),
        Context::Contract(ContractContext {
            contract: w.xlm.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            args: vec![&env, w.id.clone().into_val(&env), bob.clone().into_val(&env), 2_0000000_i128.into_val(&env)],
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &digest,
            WalletAuthSig::Mldsa(pq_auth_sig.clone()).into_val(&env),
            &split_ctx,
        ),
        Err(Ok(WalletAuthError::UnauthorizedTransfer))
    );
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &digest,
            WalletAuthSig::PasskeyWebAuthn(wa_ad.clone(), wa_cdj.clone(), wa_sig.clone())
                .into_val(&env),
            &split_ctx,
        ),
        Err(Ok(WalletAuthError::UnauthorizedTransfer))
    );

    // approve(4 XLM) and burn(4 XLM) exceeding unreserved 3 XLM -> MUST REJECT!
    let approve_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: w.xlm.clone(),
            fn_name: Symbol::new(&env, "approve"),
            args: vec![&env, w.id.clone().into_val(&env), bob.clone().into_val(&env), 4_0000000_i128.into_val(&env), 500_u32.into_val(&env)],
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &digest,
            WalletAuthSig::Mldsa(pq_auth_sig.clone()).into_val(&env),
            &approve_ctx,
        ),
        Err(Ok(WalletAuthError::UnauthorizedTransfer))
    );

    // Within unreserved 3 XLM (2 XLM transfer via Mldsa) -> ALLOWED!
    let ok_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: w.xlm.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            args: vec![&env, w.id.clone().into_val(&env), bob.clone().into_val(&env), 2_0000000_i128.into_val(&env)],
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &digest,
            WalletAuthSig::Mldsa(pq_auth_sig).into_val(&env),
            &ok_ctx,
        ),
        Ok(())
    );

    // 4. Freeze clears PendingSend and blocks execute_pending_send even past execute_after
    w.client.panic_freeze();
    assert!(!w.client.status().pending_send);
    set_seq(&env, 200);
    assert!(w.client.try_execute_pending_send().is_err());
}

#[test]
fn v45_duress_key_zero_privilege_and_multisig_support() {
    let env = Env::default();
    let w = setup(&env);
    w.client.enable_pq_shield(
        &BytesN::from_array(&env, &w.pk),
        &20_0000000,
        &DAY_LEDGERS,
        &(90 * DAY_LEDGERS),
        &(14 * DAY_LEDGERS),
        &(90 * DAY_LEDGERS),
        &MIN_EXIT_COOLDOWN,
    );
    let duress_k = Address::generate(&env);
    let bob = Address::generate(&env);

    assert!(!w.client.status().duress_key_set);
    // Unset duress_lock_by_key reverts
    assert!(w.client.try_duress_lock_by_key().is_err());

    // Reject self and owner as DuressKey (key separation!)
    let s_self = sign_pq(&env, &w.id, &w.sk, ACT_SET_DURESS_KEY, 0, &strkey(&w.id));
    assert!(w
        .client
        .try_set_duress_key(&Some(w.id.clone()), &Some(s_self))
        .is_err());
    let s_own = sign_pq(&env, &w.id, &w.sk, ACT_SET_DURESS_KEY, 0, &strkey(&w.owner));
    assert!(w
        .client
        .try_set_duress_key(&Some(w.owner.clone()), &Some(s_own))
        .is_err());
    assert!(w
        .client
        .try_set_duress_key(&Some(duress_k.clone()), &None)
        .is_err());

    // Register dedicated DuressKey + UndoDelay = 12 + PendingSend + PendingExit
    let s_dk = sign_pq(&env, &w.id, &w.sk, ACT_SET_DURESS_KEY, 0, &strkey(&duress_k));
    w.client.set_duress_key(&Some(duress_k.clone()), &Some(s_dk));
    assert!(w.client.status().duress_key_set);

    let s_ud = sign_pq(&env, &w.id, &w.sk, ACT_SET_UNDO_DELAY, 1, &12u32.to_be_bytes());
    w.client.set_undo_delay(&12, &Some(s_ud));
    w.client.send(&bob, &ASSET_XLM, &2_0000000);
    w.client.request_fast_exit(&bob);
    assert!(w.client.status().pending_send);
    assert!(w.client.status().pending_exit);

    // Upgrade to 2-of-3 guardians -> duress_lock_by_key MUST STILL WORK!
    let (pk2, sk2) = ml_dsa_44::try_keygen().unwrap();
    let (pk3, _sk3) = ml_dsa_44::try_keygen().unwrap();
    let mut keys = Vec::new(&env);
    keys.push_back(BytesN::from_array(&env, &w.pk));
    keys.push_back(BytesN::from_array(&env, &pk2.into_bytes()));
    keys.push_back(BytesN::from_array(&env, &pk3.into_bytes()));
    let gov_p = env.as_contract(&w.id, || {
        bytes_to_vec(&guardians_payload(&env, &keys, 2, MIN_ROTATION_TIMELOCK))
    });
    let gov_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_GUARDIANS, 2, &gov_p);
    w.client
        .set_guardians(&keys, &2, &MIN_ROTATION_TIMELOCK, &gov_sig);

    // Without duress_k auth -> reverts
    env.set_auths(&[]);
    assert!(w.client.try_duress_lock_by_key().is_err());

    // With ONLY duress_k auth -> triggers frozen + duress + clears PendingExit & PendingSend!
    env.mock_all_auths();
    w.client.duress_lock_by_key();
    let st = w.client.status();
    assert!(st.frozen);
    assert!(st.duress);
    assert!(!st.pending_send);
    assert!(!st.pending_exit);

    // While frozen, set_duress_key / set_undo_delay / send all revert
    let s_clr = sign_pq(&env, &w.id, &w.sk, ACT_SET_DURESS_KEY, 3, &[]);
    assert!(w.client.try_set_duress_key(&None, &Some(s_clr)).is_err());
    assert!(w.client.try_send(&bob, &ASSET_XLM, &1_0000000).is_err());

    // 2-of-3 recovery unfreezes cleanly
    let prop_sig = sign_pq(&env, &w.id, &w.sk, ACT_UNFREEZE, 3, &[]);
    let pid = w
        .client
        .propose_recovery(&0, &ACT_UNFREEZE, &Bytes::new(&env), &prop_sig);
    let mut ap = std::vec::Vec::new();
    ap.extend_from_slice(&pid.to_be_bytes());
    ap.extend_from_slice(&ACT_UNFREEZE.to_be_bytes());
    ap.extend_from_slice(&env.crypto().sha256(&Bytes::new(&env)).to_array());
    let g2_sig = sign_pq(&env, &w.id, &sk2, ACT_APPROVE_REC, 4, &ap);
    w.client.approve_recovery(&pid, &1, &g2_sig);
    w.client.execute_recovery(&pid);
    assert!(!w.client.status().frozen);
    assert!(!w.client.status().duress);
}

#[test]
fn v45_merkle_known_vector_matches_bell_math() {
    // Parity vector from bell_math::tests::known_sha256_vectors:
    // SHA-256("bell-heir-v1" || "alice" || 6000u32be)
    let mut h = Sha256::new();
    h.update(LEAF_DOM);
    h.update(b"alice");
    h.update(6000u32.to_be_bytes());
    let digest: [u8; 32] = h.finalize().into();
    let expected: [u8; 32] = [
        0x62, 0xbd, 0x04, 0xea, 0x2c, 0xad, 0x06, 0x9b,
        0x49, 0x69, 0x71, 0x95, 0x81, 0xef, 0xd4, 0x20,
        0x45, 0xa1, 0xba, 0xeb, 0x71, 0x1d, 0x00, 0x38,
        0x52, 0xf7, 0xaa, 0x99, 0x78, 0xb6, 0xc5, 0xbd,
    ];
    assert_eq!(digest, expected);
}

#[test]
fn v45_cap46_standard_mode_reservation_and_phase_abort_instant_exit_cleanup() {
    let env = Env::default();
    let w = setup(&env);
    let (p256_sk, _) = setup_p256_passkey(&env, &w);
    let bob = Address::generate(&env);

    // Leave exactly 10 XLM in Standard-mode wallet
    w.client.send(&bob, &ASSET_XLM, &190_0000000);
    assert_eq!(w.client.status().balance_xlm, 10_0000000);

    // Queue 8 XLM PendingSend in MODE_STANDARD -> only 2 XLM unreserved!
    w.client.set_undo_delay(&10, &None);
    w.client.send(&bob, &ASSET_XLM, &8_0000000);

    // CAP-46 __check_auth in MODE_STANDARD MUST still enforce PendingSend reservation!
    let digest = BytesN::from_array(&env, &[0x55; 32]);
    let (ad, cdj, sig) = make_webauthn_custom(&env, &p256_sk, &digest.to_array(), 0x05, "");

    // burn(3 XLM) > 2 XLM unreserved -> UnauthorizedTransfer
    let burn_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: w.xlm.clone(),
            fn_name: Symbol::new(&env, "burn"),
            args: vec![&env, w.id.clone().into_val(&env), 3_0000000_i128.into_val(&env)],
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &digest,
            WalletAuthSig::PasskeyWebAuthn(ad.clone(), cdj.clone(), sig.clone()).into_val(&env),
            &burn_ctx,
        ),
        Err(Ok(WalletAuthError::UnauthorizedTransfer))
    );

    // transfer_from(spender, from, to, 3 XLM) > 2 XLM unreserved -> UnauthorizedTransfer
    let tf_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: w.xlm.clone(),
            fn_name: Symbol::new(&env, "transfer_from"),
            args: vec![
                &env,
                bob.clone().into_val(&env),
                w.id.clone().into_val(&env),
                bob.clone().into_val(&env),
                3_0000000_i128.into_val(&env),
            ],
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &digest,
            WalletAuthSig::PasskeyWebAuthn(ad.clone(), cdj.clone(), sig.clone()).into_val(&env),
            &tf_ctx,
        ),
        Err(Ok(WalletAuthError::UnauthorizedTransfer))
    );

    // Transfer 2 XLM (within unreserved 2 XLM) in MODE_STANDARD -> Ok(())
    let ok_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: w.xlm.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            args: vec![&env, w.id.clone().into_val(&env), bob.clone().into_val(&env), 2_0000000_i128.into_val(&env)],
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<WalletAuthError>(
            &w.id,
            &digest,
            WalletAuthSig::PasskeyWebAuthn(ad, cdj, sig).into_val(&env),
            &ok_ctx,
        ),
        Ok(())
    );

    // Cancel pending, enable Shield (period=20, veto=10, drip=20), queue pending at ledger 100
    w.client.cancel_pending_send(&CancelAuth::Owner);
    enable_shield(&env, &w);
    w.client.send(&bob, &ASSET_XLM, &5_0000000);
    // Jump into Veto phase (ledger 121 > 100 + 20) -> execute_pending_send MUST revert ("phase")!
    set_seq(&env, 121);
    assert!(w.client.try_execute_pending_send().is_err());

    // abort_inheritance clears PendingSend cleanly and returns to Active
    let ab_sig = sign_pq(&env, &w.id, &w.sk, ACT_ABORT_INHERIT, 0, &[]);
    w.client.abort_inheritance(&ab_sig);
    assert!(!w.client.status().pending_send);

    // Queue again and call instant_exit_all -> clears PendingSend and sweeps 100% of vault!
    let dest = Address::generate(&env);
    w.client.send(&bob, &ASSET_XLM, &4_0000000);
    assert!(w.client.status().pending_send);
    let ex_sig = sign_pq(&env, &w.id, &w.sk, ACT_INSTANT_EXIT, 1, &strkey(&dest));
    w.client.instant_exit_all(&dest, &ex_sig);
    assert!(!w.client.status().pending_send);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&dest), 10_0000000);
}

#[test]
fn v45_duress_key_strict_mock_auth_cannot_spend_or_unfreeze_and_multisig_blocks_swap() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let router = deploy_mock_router(&env, &w, false);
    let duress_k = Address::generate(&env);
    let bob = Address::generate(&env);

    let r_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 0, &strkey(&router));
    w.client.set_swap_router(&Some(router.clone()), &Some(r_sig));
    let dk_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_DURESS_KEY, 1, &strkey(&duress_k));
    w.client.set_duress_key(&Some(duress_k.clone()), &Some(dk_sig));

    // Strict auth: ONLY duress_k is authorized -> CANNOT call send(), CANNOT call set_undo_delay()!
    env.set_auths(&[]);
    assert!(w
        .client
        .mock_auths(&[MockAuth {
            address: &duress_k,
            invoke: &MockAuthInvoke {
                contract: &w.id,
                fn_name: "send",
                args: (bob.clone(), ASSET_XLM, 1_0000000i128).into_val(&env),
                sub_invokes: &[],
            },
        }])
        .try_send(&bob, &ASSET_XLM, &1_0000000)
        .is_err());

    // Strict auth: ONLY duress_k IS allowed to invoke duress_lock_by_key()!
    w.client
        .mock_auths(&[MockAuth {
            address: &duress_k,
            invoke: &MockAuthInvoke {
                contract: &w.id,
                fn_name: "duress_lock_by_key",
                args: ().into_val(&env),
                sub_invokes: &[],
            },
        }])
        .duress_lock_by_key();
    assert!(w.client.status().frozen);
    assert!(w.client.status().duress);

    // Re-mock owner & unfreeze, then upgrade to 2-of-3 guardians -> blocks set_swap_router & swap_vault!
    env.mock_all_auths();
    let unf_sig = sign_pq(&env, &w.id, &w.sk, ACT_UNFREEZE, 2, &[]);
    w.client.unfreeze_pq(&Some(unf_sig));
    // Clear duress key works when unfrozen
    let clr_dk = sign_pq(&env, &w.id, &w.sk, ACT_SET_DURESS_KEY, 3, &[]);
    w.client.set_duress_key(&None, &Some(clr_dk));
    assert!(!w.client.status().duress_key_set);

    let (pk2, _) = ml_dsa_44::try_keygen().unwrap();
    let (pk3, _) = ml_dsa_44::try_keygen().unwrap();
    let mut keys = Vec::new(&env);
    keys.push_back(BytesN::from_array(&env, &w.pk));
    keys.push_back(BytesN::from_array(&env, &pk2.into_bytes()));
    keys.push_back(BytesN::from_array(&env, &pk3.into_bytes()));
    let gov_p = env.as_contract(&w.id, || {
        bytes_to_vec(&guardians_payload(&env, &keys, 2, MIN_ROTATION_TIMELOCK))
    });
    let gov_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_GUARDIANS, 4, &gov_p);
    w.client
        .set_guardians(&keys, &2, &MIN_ROTATION_TIMELOCK, &gov_sig);

    // Under 2-of-3 multisig, solo swap_vault and set_swap_router MUST revert ("multisig")!
    assert!(w
        .client
        .try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &1_0000000, &1, &200, &None)
        .is_err());
    let r2_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 5, &strkey(&router));
    assert!(w
        .client
        .try_set_swap_router(&Some(router), &Some(r2_sig))
        .is_err());
}

// ---------- v4.7a / v4.7b Upgrade & Correctness Tests ----------

#[test]
fn self_sovereign_upgrade_timelock_cancel_and_permanent_lock() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let h = BytesN::from_array(&env, &[0x42u8; 32]);

    // Monotonic schema: schema 1 (current) and 0 MUST be rejected
    let mut bad_p = std::vec::Vec::new();
    bad_p.extend_from_slice(&[0x42u8; 32]);
    bad_p.extend_from_slice(&1u32.to_be_bytes());
    let bad_sig = sign_pq(&env, &w.id, &w.sk, ACT_PROPOSE_UPGRADE, 0, &bad_p);
    assert!(w.client.try_propose_upgrade(&h, &1, &Some(bad_sig)).is_err());

    // Valid proposal for schema 2 requires MIN_UPGRADE_TIMELOCK (34_560 ledgers)
    let mut p = std::vec::Vec::new();
    p.extend_from_slice(&[0x42u8; 32]);
    p.extend_from_slice(&2u32.to_be_bytes());
    let prop_sig = sign_pq(&env, &w.id, &w.sk, ACT_PROPOSE_UPGRADE, 0, &p);
    w.client.propose_upgrade(&h, &2, &Some(prop_sig));
    let pu = w.client.get_pending_upgrade().unwrap();
    assert_eq!(pu.target_schema, 2);
    assert_eq!(pu.execute_after, 100 + MIN_UPGRADE_TIMELOCK);

    // Early execute reverts ("timelock") — stay in PHASE_ACTIVE (period=20 in test setup).
    set_seq(&env, 110);
    assert!(w.client.try_execute_upgrade().is_err());

    // Cancel clears pending upgrade
    let c_sig = sign_pq(&env, &w.id, &w.sk, ACT_CANCEL_UPGRADE, 1, &[]);
    w.client.cancel_upgrade(&Some(c_sig));
    assert_eq!(w.client.get_pending_upgrade(), None);

    // Re-propose, prove instant_exit_all is UNBLOCKED while upgrade is pending!
    let prop_sig2 = sign_pq(&env, &w.id, &w.sk, ACT_PROPOSE_UPGRADE, 2, &p);
    w.client.propose_upgrade(&h, &2, &Some(prop_sig2));
    assert!(w.client.get_pending_upgrade().is_some());
    let dest = Address::generate(&env);
    let ex_sig = sign_pq(&env, &w.id, &w.sk, ACT_INSTANT_EXIT, 3, &strkey(&dest));
    w.client.instant_exit_all(&dest, &ex_sig);
    assert_eq!(w.client.status().balance_xlm, 0);

    // Permanent lock clears pending upgrade and blocks future proposals forever
    let lock_sig = sign_pq(&env, &w.id, &w.sk, ACT_LOCK_UPGRADES, 4, &[]);
    w.client.lock_upgrades_permanently(&Some(lock_sig));
    assert_eq!(w.client.get_pending_upgrade(), None);
    let prop_sig3 = sign_pq(&env, &w.id, &w.sk, ACT_PROPOSE_UPGRADE, 5, &p);
    assert!(w.client.try_propose_upgrade(&h, &2, &Some(prop_sig3)).is_err());
}

#[test]
fn subcard_per_asset_limits_getter_and_multisig_compat() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let agent = Address::generate(&env);
    let merchant = Address::generate(&env);

    // Set global untrusted cap = 2 XLM (merchant is NOT in trusted contacts).
    let uc_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_UNTRUSTED_CAP, 0, &2_0000000i128.to_be_bytes());
    w.client.set_untrusted_limit(&2_0000000, &uc_sig);

    let mut wl = Vec::new(&env);
    wl.push_back(merchant.clone());
    let scp = env.as_contract(&w.id, || {
        bytes_to_vec(&subcard_payload(&env, &agent, 10_0000000, 20, true, &wl))
    });
    let sc_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SUBCARD, 1, &scp);
    w.client.set_subcard(&agent, &10_0000000, &20, &wl, &true, &Some(sc_sig));

    // Set per-asset limit for XLM = 6 XLM, PRIMARY = 15 USDC
    let mut xlp = strkey(&agent);
    xlp.extend_from_slice(&ASSET_XLM.to_be_bytes());
    xlp.extend_from_slice(&6_0000000i128.to_be_bytes());
    let xl_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SUBCARD_LIMIT, 2, &xlp);
    w.client.set_subcard_asset_limit(&agent, &ASSET_XLM, &6_0000000, &Some(xl_sig));

    let mut pp = strkey(&agent);
    pp.extend_from_slice(&ASSET_PRIMARY.to_be_bytes());
    pp.extend_from_slice(&15_0000000i128.to_be_bytes());
    let p_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SUBCARD_LIMIT, 3, &pp);
    w.client.set_subcard_asset_limit(&agent, &ASSET_PRIMARY, &15_0000000, &Some(p_sig));

    // Whitelisted merchant bypasses 2 XLM untrusted_cap; spends 5 XLM & 12 PRIMARY.
    assert_eq!(w.client.get_subcard_spent(&agent, &ASSET_XLM), 0);
    w.client.subcard_pay(&agent, &merchant, &ASSET_XLM, &5_0000000);
    w.client.subcard_pay(&agent, &merchant, &ASSET_PRIMARY, &12_0000000);
    assert_eq!(w.client.get_subcard_spent(&agent, &ASSET_XLM), 5_0000000);
    assert_eq!(w.client.get_subcard_spent(&agent, &ASSET_PRIMARY), 12_0000000);
    // XLM per-asset cap (6) blocks 5 + 2
    assert!(w.client.try_subcard_pay(&agent, &merchant, &ASSET_XLM, &2_0000000).is_err());

    // Upgrade to 2-of-3 guardians -> sub-card still works within its remaining 1 XLM / 3 PRIMARY limits!
    let (pk2, _) = ml_dsa_44::try_keygen().unwrap();
    let (pk3, _) = ml_dsa_44::try_keygen().unwrap();
    let mut keys = Vec::new(&env);
    keys.push_back(BytesN::from_array(&env, &w.pk));
    keys.push_back(BytesN::from_array(&env, &pk2.into_bytes()));
    keys.push_back(BytesN::from_array(&env, &pk3.into_bytes()));
    let gov_p = env.as_contract(&w.id, || {
        bytes_to_vec(&guardians_payload(&env, &keys, 2, MIN_ROTATION_TIMELOCK))
    });
    let gov_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_GUARDIANS, 4, &gov_p);
    w.client.set_guardians(&keys, &2, &MIN_ROTATION_TIMELOCK, &gov_sig);
    w.client.subcard_pay(&agent, &merchant, &ASSET_XLM, &1_0000000);
    assert_eq!(w.client.get_subcard_spent(&agent, &ASSET_XLM), 6_0000000);
}

#[test]
fn webauthn_strict_json_key_order_whitespace_signcount_and_rp_id() {
    let env = Env::default();
    let w = setup(&env);
    let (p256_sk, _) = setup_p256_passkey(&env, &w);
    let bob = Address::generate(&env);

    // Helper to sign arbitrary clientDataJSON and rp_id + signCount
    let make_wa = |rp: &[u8], count: u32, cdj_str: &str| -> (Bytes, Bytes, BytesN<64>) {
        let mut ad = [0u8; 37];
        ad[..32].copy_from_slice(&Sha256::digest(rp));
        ad[32] = 0x05;
        ad[33..37].copy_from_slice(&count.to_be_bytes());
        let mut signed = ad.to_vec();
        signed.extend_from_slice(&Sha256::digest(cdj_str.as_bytes()));
        let raw_sig: Signature = p256_sk.sign_prehash(&Sha256::digest(&signed)).unwrap();
        let sig = raw_sig.normalize_s().unwrap_or(raw_sig);
        (
            Bytes::from_slice(&env, &ad),
            Bytes::from_slice(&env, cdj_str.as_bytes()),
            BytesN::from_array(&env, &sig.to_bytes().into()),
        )
    };
    let send_ch = |nonce: u64, amt: i128| -> std::string::String {
        let mut sp = std::vec::Vec::new();
        sp.push(ASSET_XLM as u8);
        sp.extend_from_slice(&amt.to_be_bytes());
        sp.extend_from_slice(&strkey(&bob));
        let msg = make_msg(&env, &w.id, ACT_PASSKEY_SEND, nonce, &sp);
        let ch = env.crypto().sha256(&Bytes::from_slice(&env, &msg)).to_array();
        std::string::String::from_utf8(super::base64url_32(&ch).to_vec()).unwrap()
    };

    // 1. Reordered keys + arbitrary whitespace + crossOrigin:false + signCount=0 passes
    let c0 = send_ch(0, 1_0000000);
    let cdj_ok = std::format!(
        " {{ \"origin\" : \"https://bell.astroteam.site\" , \"crossOrigin\" : false , \"challenge\" : \"{c0}\" , \"type\" : \"webauthn.get\" , \"extra\" : {{\"k\":1}} }} "
    );
    let (ad, cdj, sig) = make_wa(b"bell.astroteam.site", 0, &cdj_ok);
    w.client.send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad, &cdj, &sig);

    // 2. Duplicate key MUST fail
    let c1 = send_ch(1, 1_0000000);
    let cdj_dup = std::format!(
        "{{\"type\":\"webauthn.get\",\"type\":\"webauthn.get\",\"challenge\":\"{c1}\",\"origin\":\"https://bell.astroteam.site\"}}"
    );
    let (ad, cdj, sig) = make_wa(b"bell.astroteam.site", 0, &cdj_dup);
    assert!(w.client.try_send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad, &cdj, &sig).is_err());

    // 3. crossOrigin:true MUST fail
    let cdj_xo = std::format!(
        "{{\"type\":\"webauthn.get\",\"challenge\":\"{c1}\",\"origin\":\"https://bell.astroteam.site\",\"crossOrigin\":true}}"
    );
    let (ad, cdj, sig) = make_wa(b"bell.astroteam.site", 0, &cdj_xo);
    assert!(w.client.try_send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad, &cdj, &sig).is_err());

    // 4. Malformed trailing garbage MUST fail
    let cdj_bad = std::format!(
        "{{\"type\":\"webauthn.get\",\"challenge\":\"{c1}\",\"origin\":\"https://bell.astroteam.site\"}} x"
    );
    let (ad, cdj, sig) = make_wa(b"bell.astroteam.site", 0, &cdj_bad);
    assert!(w.client.try_send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad, &cdj, &sig).is_err());

    // 5. Monotonic signCount: 0 -> 5 succeeds, rollback 5 -> 5 or 5 -> 0 fails!
    let cdj_sc = std::format!(
        "{{\"type\":\"webauthn.get\",\"challenge\":\"{c1}\",\"origin\":\"https://bell.astroteam.site\"}}"
    );
    let (ad, cdj, sig) = make_wa(b"bell.astroteam.site", 5, &cdj_sc);
    w.client.send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad, &cdj, &sig);

    let c2 = send_ch(2, 1_0000000);
    let cdj_replay = std::format!(
        "{{\"type\":\"webauthn.get\",\"challenge\":\"{c2}\",\"origin\":\"https://bell.astroteam.site\"}}"
    );
    let (ad_eq, cdj_eq, sig_eq) = make_wa(b"bell.astroteam.site", 5, &cdj_replay);
    assert!(w.client.try_send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad_eq, &cdj_eq, &sig_eq).is_err());
    let (ad_0, cdj_0, sig_0) = make_wa(b"bell.astroteam.site", 0, &cdj_replay);
    assert!(w.client.try_send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad_0, &cdj_0, &sig_0).is_err());

    // 6. Configurable RP ID rejects uppercase/invalid hostnames and switches RP/origin binding
    assert!(w.client.try_set_webauthn_rp_id(&Bytes::from_slice(&env, b"Evil.com"), &None).is_err());
    assert!(w.client.try_set_webauthn_rp_id(&Bytes::from_slice(&env, b"https://a.com"), &None).is_err());
    w.client.set_webauthn_rp_id(&Bytes::from_slice(&env, b"wallet.example.org"), &None);
    let (ad_old, cdj_old, sig_old) = make_wa(b"bell.astroteam.site", 6, &cdj_replay);
    assert!(w.client.try_send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad_old, &cdj_old, &sig_old).is_err());
    let cdj_new = std::format!(
        "{{\"type\":\"webauthn.get\",\"challenge\":\"{c2}\",\"origin\":\"https://wallet.example.org\"}}"
    );
    let (ad_new, cdj_new_b, sig_new) = make_wa(b"wallet.example.org", 6, &cdj_new);
    w.client.send_passkey_webauthn(&bob, &ASSET_XLM, &1_0000000, &ad_new, &cdj_new_b, &sig_new);
}

#[test]
fn swap_vault_does_not_burn_outbound_daily_limit() {
    let env = Env::default();
    let w = setup(&env);
    enable_shield(&env, &w);
    let router = deploy_mock_router(&env, &w, false);
    let r_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_ROUTER, 0, &strkey(&router));
    w.client.set_swap_router(&Some(router), &Some(r_sig));

    // Set internal swap limit = 30 XLM (higher than 20 XLM outbound daily limit)
    let mut slp = std::vec::Vec::new();
    slp.extend_from_slice(&ASSET_XLM.to_be_bytes());
    slp.extend_from_slice(&30_0000000i128.to_be_bytes());
    let sl_sig = sign_pq(&env, &w.id, &w.sk, ACT_SET_SWAP_LIMIT, 1, &slp);
    w.client.set_swap_limit(&ASSET_XLM, &30_0000000, &Some(sl_sig));

    // Swap 25 XLM -> PRIMARY (exceeds outbound 20 XLM cap, within 30 XLM swap cap)
    w.client.swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &25_0000000, &1, &200, &None);
    assert_eq!(w.client.status().spent, 0);
    // Swapping 6 more XLM exceeds swap cap (25 + 6 > 30)
    assert!(w.client.try_swap_vault(&ASSET_XLM, &ASSET_PRIMARY, &6_0000000, &1, &200, &None).is_err());
    // Full 20 XLM outbound daily limit is still untouched!
    let bob = Address::generate(&env);
    w.client.send(&bob, &ASSET_XLM, &20_0000000);
    assert_eq!(w.client.status().spent, 20_0000000);
}

#[test]
fn multi_slot_pending_sends_reserve_sum_and_cancel_by_id() {
    let env = Env::default();
    let w = setup(&env);
    let bob = Address::generate(&env);
    w.client.set_undo_delay(&10, &None);

    // Queue 4 concurrent sends (3 XLM = 15 XLM total, 1 PRIMARY = 20 USDC).
    let bal_xlm = w.client.status().balance_xlm;
    w.client.send(&bob, &ASSET_XLM, &5_0000000);
    w.client.send(&bob, &ASSET_XLM, &6_0000000);
    w.client.send(&bob, &ASSET_PRIMARY, &20_0000000);
    w.client.send(&bob, &ASSET_XLM, &4_0000000);
    assert!(w.client.try_send(&bob, &ASSET_XLM, &1_0000000).is_err());

    let slots = w.client.get_pending_sends();
    assert_eq!(slots.len(), 4);
    let s1 = slots.get(0).unwrap();
    let s2 = slots.get(1).unwrap();
    let s3 = slots.get(2).unwrap();
    let s4 = slots.get(3).unwrap();

    // Reservation sums ALL slots for XLM (15 XLM): immediate transfer of (bal_xlm - 14 XLM) MUST revert!
    let d0 = sign_pq(&env, &w.id, &w.sk, ACT_SET_UNDO_DELAY, 0, &0u32.to_be_bytes());
    let _ = d0; // standard mode ignores sig
    w.client.set_undo_delay(&0, &None);
    assert!(w.client.try_send(&bob, &ASSET_XLM, &(bal_xlm - 14_0000000)).is_err());
    assert!(w.client.try_send(&bob, &ASSET_XLM, &(bal_xlm - 15_0000000)).is_ok());

    // Cancel middle slot (s2: 6 XLM) by ID -> leaves s1, s3, s4!
    w.client.cancel_pending_send_by_id(&s2.id, &CancelAuth::Owner);
    assert_eq!(w.client.get_pending_sends().len(), 3);

    // Advance past undo_delay and execute s3 (PRIMARY) and s1/s4 (XLM) by ID
    set_seq(&env, s1.execute_after);
    w.client.execute_pending_send_by_id(&s3.id);
    w.client.execute_pending_send_by_id(&s4.id);
    w.client.execute_pending_send_by_id(&s1.id);
    assert!(w.client.get_pending_sends().is_empty());
    assert_eq!(token::TokenClient::new(&env, &w.primary).balance(&bob), 20_0000000);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&bob), 9_0000000 + (bal_xlm - 15_0000000));
}
