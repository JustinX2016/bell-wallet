use super::*;
use fips204::ml_dsa_44::{self, PrivateKey};
use fips204::traits::{SerDes, Signer};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::auth::{Context, ContractContext};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::{token, vec, Address, Bytes, BytesN, Env, IntoVal, Symbol, Vec};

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

    // v4.0.1: the sub-card can no longer spend without the second guardian signature.
    assert!(w.client.try_subcard_pay(&agent, &merchant, &ASSET_XLM, &1_0000000).is_err());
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

    // passkey-only instant exit must revert (marker: use_instant_exit_all)
    let dest = Address::generate(&env);
    let exit_payload = strkey(&dest);
    let exit_msg = make_msg(&env, &w.id, ACT_PASSKEY_EXIT, 0, &exit_payload);
    let exit_ch = env.crypto().sha256(&Bytes::from_slice(&env, &exit_msg)).to_array();
    let (ad2, cdj2, sig2) = make_webauthn_custom(&env, &p256_sk, &exit_ch, 0x05, "");
    let exit_pq = sign_pq(&env, &w.id, &w.sk, ACT_INSTANT_EXIT, 1, &exit_payload);
    assert!(w
        .client
        .try_instant_exit_all_webauthn(&dest, &ad2, &cdj2, &sig2, &exit_pq)
        .is_err());

    // The dual-factor send still works, and the ML-DSA escape hatch still works.
    let (ad3, cdj3, sig3) = make_webauthn_custom(&env, &p256_sk, &send_ch, 0x05, "");
    w.client
        .send_2fa(&bob, &ASSET_XLM, &1_0000000, &ad3, &cdj3, &sig3);
    assert_eq!(token::TokenClient::new(&env, &w.xlm).balance(&bob), 1_0000000);

    let pq_sig = sign_pq(&env, &w.id, &w.sk, ACT_SEND_PQ, 1, &payload);
    w.client.send_pq(&bob, &ASSET_XLM, &1_0000000, &pq_sig);
}
