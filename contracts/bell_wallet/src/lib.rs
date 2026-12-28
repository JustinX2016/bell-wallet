//! Bell Wallet v4.7.0 — Modular Post-Quantum Smart Wallet on Stellar Protocol 30.

#![cfg_attr(not(test), no_std)]

mod pending;
mod storage;
mod subcard;
mod upgrade;
mod webauthn;

pub use storage::*;

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl,
    crypto::Hash,
    token, vec, Address, Bytes, BytesN, Env, IntoVal, Symbol, TryFromVal, Vec,
};

#[contract]
pub struct BellWallet;

#[contractimpl]
impl BellWallet {
    pub fn init(env: Env, owner: Address, primary_token: Address, xlm_token: Address) {
        if inst_has(&env, DataKey::Owner) {
            panic!("init");
        }
        owner.require_auth();
        if primary_token == xlm_token {
            panic!("config");
        }
        let now = env.ledger().sequence();
        init_base(
            &env,
            &owner,
            MODE_STANDARD,
            &primary_token,
            &xlm_token,
            0,
            0,
            DAY_LEDGERS,
            MIN_EXIT_COOLDOWN,
            now,
        );
    }

    #[allow(clippy::too_many_arguments)]
    pub fn init_shielded(
        env: Env,
        owner: Address,
        token_primary: Address,
        token_xlm: Address,
        mldsa_pk: BytesN<1312>,
        daily_limit: i128,
        untrusted_limit: i128,
        window_ledgers: u32,
        exit_cooldown: u32,
    ) {
        if inst_has(&env, DataKey::Owner) {
            panic!("init");
        }
        owner.require_auth();
        if token_primary == token_xlm
            || daily_limit <= 0
            || untrusted_limit < 0
            || untrusted_limit > daily_limit
            || window_ledgers == 0
            || exit_cooldown < MIN_EXIT_COOLDOWN
        {
            panic!("config");
        }
        let now = env.ledger().sequence();
        let mut guardians = Vec::new(&env);
        guardians.push_back(mldsa_pk.clone());
        let store = env.storage().instance();
        store.set(&DataKey::MldsaPk, &mldsa_pk);
        store.set(&DataKey::Guardians, &guardians);
        set_i128(&env, DataKey::AssetDailyLimit(ASSET_XLM), daily_limit);
        set_i128(&env, DataKey::AssetUntrustedLimit(ASSET_XLM), untrusted_limit);
        set_i128(&env, DataKey::AssetSpent(ASSET_XLM), 0);
        set_u32(&env, DataKey::AssetWindowStart(ASSET_XLM), now);
        init_base(
            &env,
            &owner,
            MODE_SHIELD,
            &token_primary,
            &token_xlm,
            daily_limit,
            untrusted_limit,
            window_ledgers,
            exit_cooldown,
            now,
        );
    }

    #[allow(clippy::too_many_arguments)]
    pub fn enable_pq_shield(
        env: Env,
        mldsa_pk: BytesN<1312>,
        daily_limit: i128,
        budget_ledgers: u32,
        period: u32,
        veto_ledgers: u32,
        drip_ledgers: u32,
        exit_cooldown: u32,
    ) {
        require_init(&env);
        read_owner(&env).require_auth();
        if read_mode(&env) != MODE_STANDARD {
            panic!("mode");
        }
        if pending::has_pending_sends(&env) {
            panic!("pnd");
        }
        if daily_limit <= 0
            || budget_ledgers == 0
            || period == 0
            || veto_ledgers == 0
            || drip_ledgers == 0
            || exit_cooldown < MIN_EXIT_COOLDOWN
        {
            panic!("config");
        }
        let now = env.ledger().sequence();
        let mut guardians = Vec::new(&env);
        guardians.push_back(mldsa_pk.clone());
        let store = env.storage().instance();
        store.set(&DataKey::MldsaPk, &mldsa_pk);
        store.set(&DataKey::Guardians, &guardians);
        set_u32(&env, DataKey::Threshold, 1);
        set_u32(&env, DataKey::GuardianEpoch, 1);
        set_u32(&env, DataKey::RotationTimelock, MIN_ROTATION_TIMELOCK);
        set_u32(&env, DataKey::Mode, MODE_SHIELD);
        set_i128(&env, DataKey::DailyLimit, daily_limit);
        set_i128(&env, DataKey::AssetDailyLimit(ASSET_XLM), daily_limit);
        if asset_untrusted_limit(&env, ASSET_XLM) > daily_limit {
            set_i128(&env, DataKey::UntrustedLimit, daily_limit);
            set_i128(&env, DataKey::AssetUntrustedLimit(ASSET_XLM), daily_limit);
        }
        set_i128(&env, DataKey::AssetSpent(ASSET_XLM), 0);
        set_u32(&env, DataKey::AssetWindowStart(ASSET_XLM), now);
        set_u32(&env, DataKey::BudgetStart, now);
        set_u32(&env, DataKey::BudgetLedgers, budget_ledgers);
        set_i128(&env, DataKey::Spent, 0);
        set_u32(&env, DataKey::SpentEpoch, 0);
        set_u32(&env, DataKey::LastCheckin, now);
        set_u32(&env, DataKey::Period, period);
        set_u32(&env, DataKey::VetoLedgers, veto_ledgers);
        set_u32(&env, DataKey::DripLedgers, drip_ledgers);
        set_u32(&env, DataKey::ExitCooldown, exit_cooldown);
        bump(&env);
        ShieldMode { mode: MODE_SHIELD }.publish(&env);
    }

    pub fn disable_pq_shield(env: Env, sig_mldsa: BytesN<2420>) {
        require_shield_solo_active(&env);
        read_owner(&env).require_auth();
        authorize_guardian(&env, 0, ACT_DISABLE_SHIELD, &Bytes::new(&env), &sig_mldsa);
        do_disable_shield(&env);
    }

    pub fn extend(env: Env) {
        require_init(&env);
        bump(&env);
    }

    pub fn status(env: Env) -> WalletStatus {
        require_init(&env);
        let now = env.ledger().sequence();
        let pending: Option<PendingExit> = env.storage().instance().get(&DataKey::PendingExit);
        let (pending_exit, pending_exit_after) = match pending {
            Some(p) => (true, p.execute_after),
            None => (false, 0),
        };
        let (pending_send, pending_send_after) = match pending::get_oldest(&env) {
            Some(p) => (true, p.execute_after),
            None => (false, 0),
        };
        let guardians = read_guardians_opt(&env);
        let mode = read_mode(&env);
        let mldsa_pk_hash = if mode == MODE_SHIELD {
            match env
                .storage()
                .instance()
                .get::<_, BytesN<1312>>(&DataKey::MldsaPk)
            {
                Some(pk) => env
                    .crypto()
                    .sha256(&Bytes::from_slice(&env, &pk.to_array()))
                    .into(),
                None => BytesN::<32>::from_array(&env, &[0u8; 32]),
            }
        } else {
            BytesN::<32>::from_array(&env, &[0u8; 32])
        };
        WalletStatus {
            mode,
            frozen: is_frozen(&env),
            duress: env
                .storage()
                .instance()
                .get(&DataKey::Duress)
                .unwrap_or(false),
            phase: current_phase(&env, now),
            ledger: now,
            last_checkin: read_u32(&env, &DataKey::LastCheckin),
            period: read_u32(&env, &DataKey::Period),
            veto_ledgers: read_u32(&env, &DataKey::VetoLedgers),
            drip_ledgers: read_u32(&env, &DataKey::DripLedgers),
            exit_cooldown: read_u32(&env, &DataKey::ExitCooldown),
            daily_limit: asset_daily_limit(&env, ASSET_XLM),
            untrusted_limit: asset_untrusted_limit(&env, ASSET_XLM),
            spent: asset_allowance_spent(&env, ASSET_XLM, now),
            budget_ledgers: read_u32(&env, &DataKey::BudgetLedgers),
            budget_resets_at: next_budget_ledger(
                now,
                read_u32(&env, &DataKey::BudgetStart),
                read_u32(&env, &DataKey::BudgetLedgers),
            ),
            nonce: read_u64(&env, &DataKey::Nonce),
            passkey_enabled: inst_has(&env, DataKey::PasskeyPk),
            passkey_nonce: read_u64(&env, &DataKey::PasskeyNonce),
            passkey_policy: read_u32_or(&env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL),
            threshold: read_u32(&env, &DataKey::Threshold),
            guardian_count: guardians.len(),
            rotation_timelock: read_u32(&env, &DataKey::RotationTimelock),
            next_proposal_id: read_u64(&env, &DataKey::NextProposalId),
            balance_primary: token_balance(&env, ASSET_PRIMARY),
            balance_xlm: token_balance(&env, ASSET_XLM),
            extra_asset_count: read_extra_assets(&env).len(),
            yield_adapter_set: inst_has(&env, DataKey::YieldAdapter),
            yield_deployed: read_i128_or(&env, &DataKey::YieldDeployed, 0),
            trusted_count: read_u32_or(&env, &DataKey::TrustedCount, 0),
            pending_exit,
            pending_exit_after,
            claimed_bps: read_u32(&env, &DataKey::ClaimedBps),
            generation: read_u32(&env, &DataKey::Generation),
            heir_root: read_root(&env),
            mldsa_pk_hash,
            owner: read_owner(&env),
            swap_router_set: inst_has(&env, DataKey::SwapRouter),
            undo_delay: read_u32_or(&env, &DataKey::UndoDelay, 0),
            pending_send,
            pending_send_after,
            duress_key_set: inst_has(&env, DataKey::DuressKey),
        }
    }

    pub fn get_asset_limit(env: Env, asset: u32) -> AssetLimitInfo {
        require_init(&env);
        let _ = asset_id(&env, asset);
        let now = env.ledger().sequence();
        AssetLimitInfo {
            daily_limit: asset_daily_limit(&env, asset),
            untrusted_limit: asset_untrusted_limit(&env, asset),
            spent: asset_allowance_spent(&env, asset, now),
        }
    }

    pub fn pending_exit(env: Env) -> Option<PendingExit> {
        require_init(&env);
        env.storage().instance().get(&DataKey::PendingExit)
    }

    pub fn pending_send(env: Env) -> Option<PendingSend> {
        require_init(&env);
        pending::get_oldest(&env)
    }

    pub fn get_pending_sends(env: Env) -> Vec<PendingSend> {
        require_init(&env);
        pending::read_all(&env)
    }

    pub fn get_swap_router(env: Env) -> Option<Address> {
        require_init(&env);
        get_addr(&env, DataKey::SwapRouter)
    }

    pub fn get_proposal(env: Env, id: u64) -> Option<RecoveryProposal> {
        require_init(&env);
        env.storage().persistent().get(&DataKey::Proposal(id))
    }

    pub fn get_subcard(env: Env, holder: Address) -> Option<SubCard> {
        require_init(&env);
        env.storage().persistent().get(&DataKey::SubCard(holder))
    }

    pub fn get_subcard_spent(env: Env, holder: Address, asset: u32) -> i128 {
        subcard::get_subcard_spent(&env, holder, asset)
    }

    pub fn get_yield_adapter(env: Env) -> Option<Address> {
        require_init(&env);
        env.storage().instance().get(&DataKey::YieldAdapter)
    }

    pub fn get_pending_upgrade(env: Env) -> Option<PendingUpgrade> {
        require_init(&env);
        env.storage().instance().get(&DataKey::PendingUpgrade)
    }

    pub fn is_trusted(env: Env, addr: Address) -> bool {
        require_init(&env);
        env.storage()
            .persistent()
            .get(&DataKey::Trusted(addr))
            .unwrap_or(false)
    }

    pub fn assets(env: Env) -> Vec<Address> {
        require_init(&env);
        let mut out = Vec::new(&env);
        out.push_back(asset_id(&env, ASSET_PRIMARY));
        out.push_back(asset_id(&env, ASSET_XLM));
        let extra = read_extra_assets(&env);
        for i in 0..extra.len() {
            out.push_back(extra.get(i).unwrap());
        }
        out
    }

    pub fn heir(env: Env, heir: Address) -> Option<HeirState> {
        require_init(&env);
        env.storage().persistent().get(&DataKey::Heir(heir))
    }

    pub fn deposit(env: Env, from: Address, asset: u32, amount: i128) {
        require_init(&env);
        from.require_auth();
        if amount <= 0 {
            panic!("amount");
        }
        token::TokenClient::new(&env, &asset_id(&env, asset)).transfer(
            &from,
            &env.current_contract_address(),
            &amount,
        );
        bump(&env);
    }

    pub fn add_asset(env: Env, token_addr: Address, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        auth_owner_or_pq(&env, ACT_ADD_ASSET, &strkey_bytes(&token_addr), sig_mldsa);
        apply_add_asset(&env, token_addr);
        bump(&env);
    }

    pub fn set_passkey(env: Env, pk: BytesN<65>, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        auth_owner_or_pq(
            &env,
            ACT_SET_PASSKEY,
            &Bytes::from_slice(&env, &pk.to_array()),
            sig_mldsa,
        );
        apply_passkey(&env, pk);
        bump(&env);
    }

    pub fn set_webauthn_rp_id(env: Env, rp_id: Bytes, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        let len = rp_id.len() as usize;
        let mut buf = [0u8; 128];
        if len == 0 || len > buf.len() {
            panic!("rp_id");
        }
        rp_id.copy_into_slice(&mut buf[..len]);
        if !webauthn::is_valid_rp_id(&buf[..len]) {
            panic!("rp_id");
        }
        auth_owner_or_pq(&env, ACT_SET_WEBAUTHN_RP, &rp_id, sig_mldsa);
        env.storage().instance().set(&DataKey::WebAuthnRpId, &rp_id);
        bump(&env);
    }

    pub fn set_passkey_policy(env: Env, policy: u32, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        if policy > PASSKEY_POLICY_REQUIRED_2FA {
            panic!("config");
        }
        if policy == PASSKEY_POLICY_REQUIRED_2FA && !inst_has(&env, DataKey::PasskeyPk) {
            panic!("passkey");
        }
        auth_owner_or_pq(
            &env,
            ACT_SET_PASSKEY_POLICY,
            &Bytes::from_slice(&env, &policy.to_be_bytes()),
            sig_mldsa,
        );
        set_u32(&env, DataKey::PasskeyPolicy, policy);
        bump(&env);
    }

    // ---------- Track A: Trusted Contacts & Anti-Phishing Cap ----------

    pub fn set_trusted_contact(
        env: Env,
        contact: Address,
        trusted: bool,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        require_init(&env);
        let mut p = strkey_bytes(&contact);
        p.extend_from_slice(&[if trusted { 1 } else { 0 }]);
        auth_owner_or_pq(&env, ACT_SET_TRUSTED, &p, sig_mldsa);
        apply_trusted_contact(&env, contact, trusted);
        bump(&env);
    }

    pub fn set_untrusted_limit(env: Env, limit: i128, sig_mldsa: BytesN<2420>) {
        require_shield_solo_owner(&env);
        let daily = asset_daily_limit(&env, ASSET_XLM);
        if limit < 0 || limit > daily {
            panic!("config");
        }
        authorize_guardian(
            &env,
            0,
            ACT_SET_UNTRUSTED_CAP,
            &Bytes::from_slice(&env, &limit.to_be_bytes()),
            &sig_mldsa,
        );
        set_i128(&env, DataKey::UntrustedLimit, limit);
        set_i128(&env, DataKey::AssetUntrustedLimit(ASSET_XLM), limit);
        bump(&env);
    }

    pub fn set_asset_limit(
        env: Env,
        asset: u32,
        daily_limit: i128,
        untrusted_limit: i128,
        sig_mldsa: BytesN<2420>,
    ) {
        require_shield_solo_owner(&env);
        let _ = asset_id(&env, asset);
        if daily_limit < 0 || untrusted_limit < 0 || untrusted_limit > daily_limit {
            panic!("config");
        }
        let mut payload = Bytes::new(&env);
        push_u32(&mut payload, asset);
        push_i128(&mut payload, daily_limit);
        push_i128(&mut payload, untrusted_limit);
        authorize_guardian(&env, 0, ACT_SET_ASSET_LIMIT, &payload, &sig_mldsa);
        set_i128(&env, DataKey::AssetDailyLimit(asset), daily_limit);
        set_i128(&env, DataKey::AssetUntrustedLimit(asset), untrusted_limit);
        if asset == ASSET_XLM {
            set_i128(&env, DataKey::DailyLimit, daily_limit);
            set_i128(&env, DataKey::UntrustedLimit, untrusted_limit);
        }
        bump(&env);
    }

    pub fn set_swap_limit(env: Env, asset: u32, limit: i128, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        let _ = asset_id(&env, asset);
        if limit < 0 {
            panic!("config");
        }
        auth_asset_i128(&env, ACT_SET_SWAP_LIMIT, asset, limit, sig_mldsa);
        set_i128(&env, DataKey::SwapDailyLimit(asset), limit);
        bump(&env);
    }

    // ---------- Everyday Sending + Undo Send ----------

    pub fn send(env: Env, to: Address, asset: u32, amount: i128) {
        require_init(&env);
        read_owner(&env).require_auth();
        require_not_frozen(&env);
        if read_u32_or(&env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL)
            == PASSKEY_POLICY_REQUIRED_2FA
        {
            panic!("pk");
        }
        let mode_shield = read_mode(&env) == MODE_SHIELD;
        let mut counted_untrusted = false;
        if mode_shield {
            only_active(&env);
            counted_untrusted = enforce_untrusted_cap(&env, asset, &to, amount);
            take_allowance(&env, asset, amount);
        }
        pending::finalize_or_queue_send(&env, to, asset, amount, 0, mode_shield, counted_untrusted);
    }

    pub fn send_passkey_raw(env: Env, to: Address, asset: u32, amount: i128, sig: BytesN<64>) {
        require_init(&env);
        require_not_frozen(&env);
        if read_u32_or(&env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL)
            == PASSKEY_POLICY_REQUIRED_2FA
        {
            panic!("wa");
        }
        let mode_shield = read_mode(&env) == MODE_SHIELD;
        let mut counted_untrusted = false;
        if mode_shield {
            require_solo(&env);
            only_active(&env);
            counted_untrusted = enforce_untrusted_cap(&env, asset, &to, amount);
        }
        let payload = send_payload(&env, asset, amount, &to);
        verify_passkey_raw(&env, ACT_PASSKEY_SEND, &payload, &sig);
        if mode_shield {
            take_allowance(&env, asset, amount);
        }
        pending::finalize_or_queue_send(&env, to, asset, amount, 1, mode_shield, counted_untrusted);
    }

    pub fn send_passkey_webauthn(
        env: Env,
        to: Address,
        asset: u32,
        amount: i128,
        auth_data: Bytes,
        client_data_json: Bytes,
        sig: BytesN<64>,
    ) {
        do_webauthn_send(&env, to, asset, amount, auth_data, client_data_json, sig, false);
    }

    pub fn send_2fa(
        env: Env,
        to: Address,
        asset: u32,
        amount: i128,
        auth_data: Bytes,
        client_data_json: Bytes,
        sig: BytesN<64>,
    ) {
        do_webauthn_send(&env, to, asset, amount, auth_data, client_data_json, sig, true);
    }

    pub fn set_undo_delay(env: Env, delay_ledgers: u32, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        require_not_frozen(&env);
        if delay_ledgers > MAX_UNDO_DELAY {
            panic!("config");
        }
        auth_owner_or_pq(
            &env,
            ACT_SET_UNDO_DELAY,
            &Bytes::from_slice(&env, &delay_ledgers.to_be_bytes()),
            sig_mldsa,
        );
        set_u32(&env, DataKey::UndoDelay, delay_ledgers);
        bump(&env);
    }

    pub fn cancel_pending_send(env: Env, auth: CancelAuth) {
        let id = pending::oldest_id(&env);
        pending::cancel_slot(&env, id, auth, false);
    }

    pub fn cancel_pending_send_by_id(env: Env, send_id: u64, auth: CancelAuth) {
        pending::cancel_slot(&env, send_id, auth, true);
    }

    pub fn execute_pending_send(env: Env) {
        let id = pending::oldest_id(&env);
        pending::execute_slot(&env, id);
    }

    pub fn execute_pending_send_by_id(env: Env, send_id: u64) {
        pending::execute_slot(&env, send_id);
    }

    // ---------- Vault Swap (separate internal limit!) ----------

    pub fn set_swap_router(env: Env, router: Option<Address>, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        require_not_frozen(&env);
        let payload = match &router {
            Some(r) => {
                if *r == env.current_contract_address() || asset_index_of(&env, r).is_some() {
                    panic!("router");
                }
                strkey_bytes(r)
            }
            None => Bytes::new(&env),
        };
        auth_owner_or_pq(&env, ACT_SET_SWAP_ROUTER, &payload, sig_mldsa);
        let store = env.storage().instance();
        match router {
            Some(r) => store.set(&DataKey::SwapRouter, &r),
            None => store.remove(&DataKey::SwapRouter),
        }
        bump(&env);
    }

    pub fn swap_vault(
        env: Env,
        asset_in: u32,
        asset_out: u32,
        amount_in: i128,
        min_out: i128,
        deadline_ledger: u32,
        webauthn: Option<WebAuthnProof>,
    ) -> i128 {
        require_init(&env);
        read_owner(&env).require_auth();
        require_not_frozen(&env);
        if asset_in == asset_out || amount_in <= 0 || min_out <= 0 {
            panic!("config");
        }
        if env.ledger().sequence() > deadline_ledger {
            panic!("expired");
        }
        let token_in = asset_id(&env, asset_in);
        let token_out = asset_id(&env, asset_out);
        let router: Address = env
            .storage()
            .instance()
            .get(&DataKey::SwapRouter)
            .unwrap_or_else(|| panic!("router"));
        if read_u32_or(&env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL)
            == PASSKEY_POLICY_REQUIRED_2FA
            && webauthn.is_none()
        {
            panic!("pk");
        }
        let mode_shield = read_mode(&env) == MODE_SHIELD;
        if mode_shield {
            require_solo(&env);
            only_active(&env);
        }
        if let Some(p) = webauthn {
            let mut sp = Bytes::new(&env);
            push_u32(&mut sp, asset_in);
            push_u32(&mut sp, asset_out);
            push_i128(&mut sp, amount_in);
            push_i128(&mut sp, min_out);
            push_u32(&mut sp, deadline_ledger);
            verify_passkey_webauthn(
                &env,
                ACT_PASSKEY_SWAP,
                &sp,
                &p.auth_data,
                &p.client_data_json,
                &p.sig,
            );
        }
        if mode_shield {
            take_swap_allowance(&env, asset_in, amount_in);
        }
        let in_before = token_balance(&env, asset_in);
        let res_in = pending::reserved_for(&env, asset_in);
        if in_before.saturating_sub(res_in) < amount_in {
            panic!("reserved");
        }
        let out_before = token_balance(&env, asset_out);
        let me = env.current_contract_address();
        authorize_token_transfer(&env, &token_in, &router, amount_in);
        let reported_out: i128 = env.invoke_contract(
            &router,
            &Symbol::new(&env, "swap_exact_in"),
            vec![
                &env,
                me.into_val(&env),
                token_in.into_val(&env),
                token_out.into_val(&env),
                amount_in.into_val(&env),
                min_out.into_val(&env),
            ],
        );
        let in_after = token_balance(&env, asset_in);
        let spent_in = in_before.saturating_sub(in_after);
        if spent_in > amount_in || spent_in <= 0 || in_after < res_in {
            panic!("swp");
        }
        let received_out = token_balance(&env, asset_out).saturating_sub(out_before);
        if received_out < min_out || received_out <= 0 || reported_out < min_out {
            panic!("slippage");
        }
        passive_checkin(&env);
        bump(&env);
        SwapExecuted {
            router,
            asset_in,
            asset_out,
            amount_in: spent_in,
            amount_out: received_out,
        }
        .publish(&env);
        received_out
    }

    pub fn check_in(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        do_check_in(&env, 0);
    }

    pub fn check_in_webauthn(
        env: Env,
        auth_data: Bytes,
        client_data_json: Bytes,
        sig: BytesN<64>,
    ) {
        require_init(&env);
        require_not_frozen(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
        }
        verify_passkey_webauthn(
            &env,
            ACT_PASSKEY_CHECKIN,
            &Bytes::new(&env),
            &auth_data,
            &client_data_json,
            &sig,
        );
        do_check_in(&env, 2);
    }

    // ---------- Post-Quantum Vault Reserve, Panic Freeze & Duress Mode ----------

    pub fn send_pq(env: Env, to: Address, asset: u32, amount: i128, sig_mldsa: BytesN<2420>) {
        require_shield_solo_active(&env);
        let payload = send_payload(&env, asset, amount, &to);
        authorize_guardian(&env, 0, ACT_SEND_PQ, &payload, &sig_mldsa);
        pending::require_unreserved(&env, asset, amount);
        push(&env, asset, &to, amount);
        passive_checkin(&env);
        bump(&env);
        SentEvent {
            to,
            asset,
            amount,
            channel: 2,
        }
        .publish(&env);
    }

    pub fn set_daily_limit(
        env: Env,
        daily_limit: i128,
        budget_ledgers: u32,
        sig_mldsa: BytesN<2420>,
    ) {
        require_shield_solo_owner(&env);
        if daily_limit <= 0 || budget_ledgers < DAY_LEDGERS {
            panic!("config");
        }
        let mut payload = Bytes::new(&env);
        push_i128(&mut payload, daily_limit);
        push_u32(&mut payload, budget_ledgers);
        authorize_guardian(&env, 0, ACT_SET_LIMIT, &payload, &sig_mldsa);
        apply_daily_limit(&env, daily_limit, budget_ledgers);
        bump(&env);
    }

    pub fn set_schedule(
        env: Env,
        period: u32,
        veto_ledgers: u32,
        drip_ledgers: u32,
        exit_cooldown: u32,
        sig_mldsa: BytesN<2420>,
    ) {
        require_shield_solo_owner(&env);
        if period == 0
            || veto_ledgers == 0
            || drip_ledgers == 0
            || exit_cooldown < MIN_EXIT_COOLDOWN
        {
            panic!("config");
        }
        let mut payload = Bytes::new(&env);
        push_u32(&mut payload, period);
        push_u32(&mut payload, veto_ledgers);
        push_u32(&mut payload, drip_ledgers);
        push_u32(&mut payload, exit_cooldown);
        authorize_guardian(&env, 0, ACT_SET_SCHEDULE, &payload, &sig_mldsa);
        apply_schedule(&env, period, veto_ledgers, drip_ledgers, exit_cooldown);
        bump(&env);
    }

    pub fn rotate_mldsa(env: Env, new_pk: BytesN<1312>, sig_mldsa: BytesN<2420>) {
        require_shield_solo_owner(&env);
        authorize_guardian(
            &env,
            0,
            ACT_ROTATE_MLDSA,
            &Bytes::from_slice(&env, &new_pk.to_array()),
            &sig_mldsa,
        );
        set_single_pk(&env, 0, new_pk);
        bump(&env);
    }

    pub fn panic_freeze(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        set_bool(&env, DataKey::Frozen, true);
        clear_pending_all(&env);
        bump(&env);
        FrozenEvent { state: 1 }.publish(&env);
    }

    pub fn duress_lock(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        do_duress_lock(&env);
    }

    pub fn set_duress_key(env: Env, key: Option<Address>, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        require_not_frozen(&env);
        let payload = match &key {
            Some(k) => {
                if *k == env.current_contract_address() || *k == read_owner(&env) {
                    panic!("dk");
                }
                strkey_bytes(k)
            }
            None => Bytes::new(&env),
        };
        auth_owner_or_pq(&env, ACT_SET_DURESS_KEY, &payload, sig_mldsa);
        let store = env.storage().instance();
        match key {
            Some(k) => store.set(&DataKey::DuressKey, &k),
            None => store.remove(&DataKey::DuressKey),
        }
        bump(&env);
    }

    pub fn duress_lock_by_key(env: Env) {
        require_init(&env);
        let k: Address = env
            .storage()
            .instance()
            .get(&DataKey::DuressKey)
            .unwrap_or_else(|| panic!("dk"));
        k.require_auth();
        do_duress_lock(&env);
    }

    pub fn unfreeze_pq(env: Env, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            authorize_guardian(&env, 0, ACT_UNFREEZE, &Bytes::new(&env), &sig);
        } else {
            read_owner(&env).require_auth();
        }
        do_unfreeze(&env);
    }

    // ---------- Self-Sovereign Timelocked WASM Upgrades (v4.7a) ----------

    pub fn propose_upgrade(
        env: Env,
        new_wasm_hash: BytesN<32>,
        target_schema: u32,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        upgrade::propose_upgrade(&env, new_wasm_hash, target_schema, sig_mldsa);
    }

    pub fn cancel_upgrade(env: Env, sig_mldsa: Option<BytesN<2420>>) {
        upgrade::cancel_upgrade(&env, sig_mldsa);
    }

    pub fn execute_upgrade(env: Env) {
        upgrade::execute_upgrade(&env);
    }

    pub fn lock_upgrades_permanently(env: Env, sig_mldsa: Option<BytesN<2420>>) {
        upgrade::lock_upgrades_permanently(&env, sig_mldsa);
    }

    // ---------- Track B: Social Recovery Queue ----------

    pub fn set_guardians(
        env: Env,
        new_keys: Vec<BytesN<1312>>,
        threshold: u32,
        timelock: u32,
        sig_mldsa: BytesN<2420>,
    ) {
        require_shield_solo_owner(&env);
        let payload = guardians_payload(&env, &new_keys, threshold, timelock);
        authorize_guardian(&env, 0, ACT_SET_GUARDIANS, &payload, &sig_mldsa);
        apply_guardians(&env, &new_keys, threshold, timelock);
        bump(&env);
    }

    pub fn propose_recovery(
        env: Env,
        key_index: u32,
        action: u32,
        payload: Bytes,
        sig_mldsa: BytesN<2420>,
    ) -> u64 {
        require_init(&env);
        require_shield(&env);
        if key_index >= MAX_GUARDIANS || !is_recovery_action(action) {
            panic!("action");
        }
        if read_u32(&env, &DataKey::Threshold) == 1 {
            // SC-12: prevent solo-mode recovery proposal from bypassing owner.require_auth().
            read_owner(&env).require_auth();
        }
        authorize_guardian(&env, key_index, action, &payload, &sig_mldsa);
        let now = env.ledger().sequence();
        let delay = if is_timelocked_action(action) {
            read_u32(&env, &DataKey::RotationTimelock)
        } else {
            0
        };
        let id = read_u64(&env, &DataKey::NextProposalId);
        let next_id = id.checked_add(1).unwrap_or_else(|| panic!("id"));
        set_u64(&env, DataKey::NextProposalId, next_id);
        let prop = RecoveryProposal {
            id,
            action,
            payload,
            approvals: 1u32 << key_index,
            approval_count: 1,
            execute_after: now.saturating_add(delay),
            executed: false,
            guardian_epoch: read_u32_or(&env, &DataKey::GuardianEpoch, 0),
        };
        write_proposal(&env, &prop);
        bump(&env);
        RecoveryProposed {
            id,
            action,
            key_index,
            execute_after: prop.execute_after,
        }
        .publish(&env);
        id
    }

    pub fn approve_recovery(
        env: Env,
        proposal_id: u64,
        key_index: u32,
        sig_mldsa: BytesN<2420>,
    ) {
        require_init(&env);
        require_shield(&env);
        if key_index >= MAX_GUARDIANS {
            panic!("key");
        }
        let key = DataKey::Proposal(proposal_id);
        let mut prop: RecoveryProposal = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| panic!("proposal"));
        if prop.executed {
            panic!("closed");
        }
        let bit = 1u32 << key_index;
        if (prop.approvals & bit) != 0 {
            panic!("dup");
        }
        if prop.guardian_epoch != read_u32_or(&env, &DataKey::GuardianEpoch, 0) {
            panic!("stale");
        }
        let mut ap = Bytes::new(&env);
        ap.extend_from_slice(&proposal_id.to_be_bytes());
        push_u32(&mut ap, prop.action);
        ap.extend_from_slice(&env.crypto().sha256(&prop.payload).to_array());
        authorize_guardian(&env, key_index, ACT_APPROVE_REC, &ap, &sig_mldsa);
        prop.approvals |= bit;
        prop.approval_count = prop.approval_count.saturating_add(1);
        write_proposal(&env, &prop);
        bump(&env);
    }

    pub fn execute_recovery(env: Env, proposal_id: u64) {
        require_init(&env);
        require_shield(&env);
        let key = DataKey::Proposal(proposal_id);
        let mut prop: RecoveryProposal = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| panic!("proposal"));
        if prop.executed {
            panic!("closed");
        }
        if prop.guardian_epoch != read_u32_or(&env, &DataKey::GuardianEpoch, 0) {
            panic!("stale");
        }
        if prop.approval_count < read_u32(&env, &DataKey::Threshold) {
            panic!("threshold");
        }
        if env.ledger().sequence() < prop.execute_after {
            panic!("timelock");
        }
        prop.executed = true;
        write_proposal(&env, &prop);
        match prop.action {
            ACT_SEND_PQ => {
                require_not_frozen(&env);
                only_active(&env);
                let (asset, amount, to) = parse_send_payload(&env, &prop.payload);
                pending::require_unreserved(&env, asset, amount);
                push(&env, asset, &to, amount);
                SentEvent {
                    to,
                    asset,
                    amount,
                    channel: 2,
                }
                .publish(&env);
            }
            ACT_INSTANT_EXIT => {
                require_not_frozen(&env);
                only_owner_window(&env);
                let to = parse_address(&env, &prop.payload);
                do_exit(&env, to, 1);
            }
            ACT_ROTATE_OWNER => {
                only_owner_window(&env);
                let new_owner = parse_address(&env, &prop.payload);
                let store = env.storage().instance();
                if store.get::<_, Address>(&DataKey::DuressKey).as_ref() == Some(&new_owner) {
                    store.remove(&DataKey::DuressKey);
                }
                store.set(&DataKey::Owner, &new_owner);
            }
            ACT_ROTATE_MLDSA => {
                only_owner_window(&env);
                if prop.payload.len() != 4 + 1312 {
                    panic!("payload");
                }
                let mut b4 = [0u8; 4];
                prop.payload.slice(0..4).copy_into_slice(&mut b4);
                let idx = u32::from_be_bytes(b4);
                let mut pk = [0u8; 1312];
                prop.payload.slice(4..1316).copy_into_slice(&mut pk);
                set_single_pk(&env, idx, BytesN::from_array(&env, &pk));
            }
            ACT_SET_GUARDIANS => {
                only_owner_window(&env);
                let (keys, th, tl) = parse_guardians_payload(&env, &prop.payload);
                apply_guardians(&env, &keys, th, tl);
            }
            ACT_UNFREEZE => {
                do_unfreeze(&env);
            }
            ACT_DISABLE_SHIELD => {
                require_not_frozen(&env);
                only_active(&env);
                do_disable_shield(&env);
            }
            ACT_ABORT_INHERIT => {
                require_not_frozen(&env);
                do_abort_inheritance(&env);
            }
            ACT_PROPOSE_UPGRADE => {
                require_not_frozen(&env);
                let (h, s) = upgrade::parse_upgrade_payload(&env, &prop.payload);
                upgrade::apply_propose_upgrade(&env, h, s);
            }
            _ => panic!("action"),
        }
        bump(&env);
        RecoveryExecuted {
            id: proposal_id,
            action: prop.action,
        }
        .publish(&env);
    }

    // ---------- Track C: Family & AI Agent Sub-Cards ----------

    pub fn set_subcard(
        env: Env,
        holder: Address,
        limit: i128,
        window_ledgers: u32,
        allowed_recipients: Vec<Address>,
        enabled: bool,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        subcard::set_subcard(&env, holder, limit, window_ledgers, allowed_recipients, enabled, sig_mldsa);
    }

    pub fn set_subcard_asset_limit(
        env: Env,
        holder: Address,
        asset: u32,
        limit: i128,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        subcard::set_subcard_asset_limit(&env, holder, asset, limit, sig_mldsa);
    }

    pub fn revoke_subcard(env: Env, holder: Address) {
        subcard::revoke_subcard(&env, holder);
    }

    pub fn subcard_pay(env: Env, holder: Address, to: Address, asset: u32, amount: i128) {
        subcard::subcard_pay(&env, holder, to, asset, amount);
    }

    // ---------- Track C: Auto-Yield RWA Adapter + Auto-Unwind ----------

    pub fn set_yield_adapter(env: Env, adapter: Address, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        auth_owner_or_pq(&env, ACT_SET_YIELD, &strkey_bytes(&adapter), sig_mldsa);
        set_addr(&env, DataKey::YieldAdapter, &adapter);
        bump(&env);
    }

    pub fn yield_deposit(env: Env, asset: u32, amount: i128, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        require_not_frozen(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_active(&env);
            let mut p = Bytes::new(&env);
            p.extend_from_slice(&[asset as u8]);
            p.extend_from_slice(&amount.to_be_bytes());
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            authorize_guardian(&env, 0, ACT_YIELD_DEPOSIT, &p, &sig);
        } else {
            read_owner(&env).require_auth();
        }
        let adapter: Address = env
            .storage()
            .instance()
            .get(&DataKey::YieldAdapter)
            .unwrap_or_else(|| panic!("adapter"));
        if amount <= 0 {
            panic!("amount");
        }
        pending::require_unreserved(&env, asset, amount);
        let prev = read_i128_or(&env, &DataKey::YieldDeployed, 0);
        if prev > 0 {
            if let Some(cur_asset) = env.storage().instance().get::<_, u32>(&DataKey::YieldAsset) {
                if cur_asset != asset {
                    panic!("ya");
                }
            }
        }
        let me = env.current_contract_address();
        let token = asset_id(&env, asset);
        let before = token_balance(&env, asset);
        authorize_token_transfer(&env, &token, &adapter, amount);
        env.invoke_contract::<()>(
            &adapter,
            &Symbol::new(&env, "deposit"),
            vec![
                &env,
                me.into_val(&env),
                token.into_val(&env),
                amount.into_val(&env),
            ],
        );
        let after = token_balance(&env, asset);
        if before.saturating_sub(after) != amount {
            panic!("dep");
        }
        set_u32(&env, DataKey::YieldAsset, asset);
        let deployed = prev.checked_add(amount).unwrap_or_else(|| panic!("ovf"));
        set_i128(&env, DataKey::YieldDeployed, deployed);
        bump(&env);
        YieldMoved {
            adapter,
            asset,
            amount,
            direction: 1,
        }
        .publish(&env);
    }

    pub fn yield_recall(env: Env, asset: u32, amount: i128) {
        require_init(&env);
        let ph = current_phase(&env, env.ledger().sequence());
        if ph == PHASE_ACTIVE || ph == PHASE_VETO {
            read_owner(&env).require_auth();
        } else if ph != PHASE_CLAIMABLE {
            panic!("phase");
        } else {
            let yield_asset = read_u32_or(&env, &DataKey::YieldAsset, ASSET_XLM);
            if asset != yield_asset {
                panic!("ya");
            }
        }
        do_yield_recall(&env, asset, amount);
        bump(&env);
    }

    // ---------- Dual-Path Fast Full-Exit ----------

    pub fn instant_exit_all(env: Env, to: Address, sig_mldsa: BytesN<2420>) {
        require_shield_solo_owner(&env);
        require_not_frozen(&env);
        read_owner(&env).require_auth();
        authorize_guardian(&env, 0, ACT_INSTANT_EXIT, &strkey_bytes(&to), &sig_mldsa);
        do_exit(&env, to, 1);
    }

    pub fn request_fast_exit(env: Env, to: Address) -> u32 {
        require_shield_solo_active(&env);
        read_owner(&env).require_auth();
        let now = env.ledger().sequence();
        let execute_after = now.saturating_add(read_u32(&env, &DataKey::ExitCooldown));
        let req = PendingExit {
            to: to.clone(),
            requested_at: now,
            execute_after,
        };
        env.storage().instance().set(&DataKey::PendingExit, &req);
        bump(&env);
        ExitRequested { to, execute_after }.publish(&env);
        execute_after
    }

    pub fn cancel_fast_exit(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        env.storage().instance().remove(&DataKey::PendingExit);
        bump(&env);
    }

    pub fn execute_fast_exit(env: Env) {
        require_shield_solo_active(&env);
        read_owner(&env).require_auth();
        let req: PendingExit = env
            .storage()
            .instance()
            .get(&DataKey::PendingExit)
            .unwrap_or_else(|| panic!("no_exit"));
        if env.ledger().sequence() < req.execute_after {
            panic!("cooldown");
        }
        do_exit(&env, req.to, 3);
    }

    // ---------- Private Passkey Dead-Man's-Switch Inheritance ----------

    pub fn set_heir_root(env: Env, root: BytesN<32>, sig_mldsa: BytesN<2420>) {
        require_shield_solo_owner(&env);
        authorize_guardian(
            &env,
            0,
            ACT_SET_ROOT,
            &Bytes::from_slice(&env, &root.to_array()),
            &sig_mldsa,
        );
        env.storage().instance().set(&DataKey::HeirRoot, &root);
        bump(&env);
    }

    pub fn claim(
        env: Env,
        heir: Address,
        share_bps: u32,
        siblings: Vec<BytesN<32>>,
        sides: u32,
    ) {
        require_init(&env);
        require_shield(&env);
        heir.require_auth();
        if share_bps == 0 || i128::from(share_bps) > BPS_DENOM {
            panic!("bps");
        }
        let now = env.ledger().sequence();
        let ph = current_phase(&env, now);
        if ph != PHASE_CLAIMABLE && ph != PHASE_STREAMING {
            panic!("phase");
        }
        verify_proof(&env, &heir, share_bps, &siblings, sides);
        let generation = read_u32(&env, &DataKey::Generation);
        let key = DataKey::Heir(heir.clone());
        let ps = env.storage().persistent();
        if let Some(prev) = ps.get::<_, HeirState>(&key) {
            if prev.generation == generation {
                panic!("claimed");
            }
        }
        let mut snap_p = read_i128(&env, &DataKey::SnapshotPrimary);
        let mut snap_x = read_i128(&env, &DataKey::SnapshotXlm);
        let mut extra_snaps = read_extra_snapshots(&env);
        let extra_assets = read_extra_assets(&env);
        let mut claimed = read_u32(&env, &DataKey::ClaimedBps);
        if read_u32_or(&env, &DataKey::ClaimGen, 0) != generation {
            recall_all_yield(&env);
            snap_p = token_balance(&env, ASSET_PRIMARY);
            snap_x = token_balance(&env, ASSET_XLM);
            extra_snaps = Vec::new(&env);
            for i in 0..extra_assets.len() {
                extra_snaps.push_back(token_balance(&env, 3 + i));
            }
            let store = env.storage().instance();
            set_i128(&env, DataKey::SnapshotPrimary, snap_p);
            set_i128(&env, DataKey::SnapshotXlm, snap_x);
            store.set(&DataKey::ExtraSnapshots, &extra_snaps);
            set_u32(&env, DataKey::FirstClaim, now);
            set_u32(&env, DataKey::ClaimGen, generation);
            claimed = 0;
        }
        if claimed.saturating_add(share_bps) > 10_000 {
            panic!("bps");
        }
        let share_primary = bps_of(snap_p, share_bps);
        let share_xlm = bps_of(snap_x, share_bps);
        let mut extra_drips: Vec<ExtraDrip> = Vec::new(&env);
        let mut extra_sum: i128 = 0;
        for i in 0..extra_snaps.len() {
            let s = bps_of(extra_snaps.get(i).unwrap(), share_bps);
            extra_sum = extra_sum.saturating_add(s);
            extra_drips.push_back(ExtraDrip { share: s, paid: 0 });
        }
        if share_primary <= 0 && share_xlm <= 0 && extra_sum <= 0 {
            panic!("share");
        }
        claimed = claimed.saturating_add(share_bps);
        set_u32(&env, DataKey::ClaimedBps, claimed);
        let state = HeirState {
            share_bps,
            share_primary,
            paid_primary: 0,
            share_xlm,
            paid_xlm: 0,
            claim_ledger: now,
            generation,
        };
        write_heir(&env, &heir, &state, &extra_drips);
        bump(&env);
    }

    pub fn withdraw_drip(env: Env, heir: Address) {
        require_init(&env);
        require_shield(&env);
        heir.require_auth();
        let now = env.ledger().sequence();
        if current_phase(&env, now) != PHASE_STREAMING {
            panic!("phase");
        }
        let key = DataKey::Heir(heir.clone());
        let ps = env.storage().persistent();
        let mut state: HeirState = ps.get(&key).unwrap_or_else(|| panic!("heir"));
        if state.generation != read_u32(&env, &DataKey::Generation) {
            panic!("gen");
        }
        let elapsed = now.saturating_sub(state.claim_ledger);
        let window = read_u32(&env, &DataKey::DripLedgers);
        let pay_p = drip_pay(state.share_primary, elapsed, window, state.paid_primary);
        let pay_x = drip_pay(state.share_xlm, elapsed, window, state.paid_xlm);
        let ek = DataKey::HeirExtra(heir.clone());
        let mut extra_drips: Vec<ExtraDrip> =
            ps.get(&ek).unwrap_or_else(|| Vec::new(&env));
        let mut extra_pays: Vec<i128> = Vec::new(&env);
        let mut any_extra = false;
        for i in 0..extra_drips.len() {
            let mut item = extra_drips.get(i).unwrap();
            let p = drip_pay(item.share, elapsed, window, item.paid);
            if p > 0 {
                any_extra = true;
                item.paid = item.paid.checked_add(p).unwrap_or_else(|| panic!("ovf"));
                extra_drips.set(i, item);
            }
            extra_pays.push_back(p);
        }
        if pay_p <= 0 && pay_x <= 0 && !any_extra {
            panic!("nothing");
        }
        state.paid_primary = state
            .paid_primary
            .checked_add(pay_p)
            .unwrap_or_else(|| panic!("ovf"));
        state.paid_xlm = state
            .paid_xlm
            .checked_add(pay_x)
            .unwrap_or_else(|| panic!("ovf"));
        write_heir(&env, &heir, &state, &extra_drips);
        if pay_p > 0 {
            push(&env, ASSET_PRIMARY, &heir, pay_p);
        }
        if pay_x > 0 {
            push(&env, ASSET_XLM, &heir, pay_x);
        }
        for j in 0..extra_pays.len() {
            let p = extra_pays.get(j).unwrap();
            if p > 0 {
                push(&env, 3 + j, &heir, p);
            }
        }
        bump(&env);
    }

    pub fn abort_inheritance(env: Env, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        require_not_frozen(&env);
        authorize_guardian(&env, 0, ACT_ABORT_INHERIT, &Bytes::new(&env), &sig_mldsa);
        do_abort_inheritance(&env);
    }
}

#[contractimpl]
impl CustomAccountInterface for BellWallet {
    type Signature = WalletAuthSig;
    type Error = WalletAuthError;

    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signatures: WalletAuthSig,
        auth_contexts: Vec<Context>,
    ) -> Result<(), WalletAuthError> {
        if !inst_has(&env, DataKey::Owner) {
            return Err(WalletAuthError::NotInitialized);
        }
        if is_frozen(&env) {
            return Err(WalletAuthError::WalletFrozen);
        }
        if current_phase(&env, env.ledger().sequence()) != PHASE_ACTIVE {
            return Err(WalletAuthError::WalletNotActive);
        }
        let me = env.current_contract_address();
        for ctx in auth_contexts.iter() {
            match ctx {
                Context::Contract(c) => {
                    if c.contract == me {
                        return Err(WalletAuthError::SelfCallForbidden);
                    }
                }
                Context::CreateContractHostFn(_) | Context::CreateContractWithCtorHostFn(_) => {
                    return Err(WalletAuthError::UnsupportedContext);
                }
            }
        }
        match signatures {
            WalletAuthSig::Mldsa(sig) => {
                if read_mode(&env) != MODE_SHIELD {
                    return Err(WalletAuthError::MldsaNotEnabled);
                }
                if read_u32(&env, &DataKey::Threshold) != 1 {
                    return Err(WalletAuthError::MultisigRequired);
                }
                let pk: BytesN<1312> = env
                    .storage()
                    .instance()
                    .get(&DataKey::MldsaPk)
                    .ok_or(WalletAuthError::MldsaNotEnabled)?;
                env.crypto().ml_dsa_44_verify(
                    &pk,
                    &Bytes::from_slice(&env, &signature_payload.to_array()),
                    &sig,
                    &Bytes::from_slice(&env, CONTEXT),
                );
            }
            WalletAuthSig::PasskeyRaw(sig) => {
                if read_u32(&env, &DataKey::Threshold) != 1 {
                    return Err(WalletAuthError::MultisigRequired);
                }
                let pk: BytesN<65> = env
                    .storage()
                    .instance()
                    .get(&DataKey::PasskeyPk)
                    .ok_or(WalletAuthError::PasskeyNotSet)?;
                env.crypto().secp256r1_verify(&pk, &signature_payload, &sig);
                enforce_passkey_limits(&env, &auth_contexts)?;
            }
            WalletAuthSig::PasskeyWebAuthn(auth_data, client_data_json, sig) => {
                if read_u32(&env, &DataKey::Threshold) != 1 {
                    return Err(WalletAuthError::MultisigRequired);
                }
                let pk: BytesN<65> = env
                    .storage()
                    .instance()
                    .get(&DataKey::PasskeyPk)
                    .ok_or(WalletAuthError::PasskeyNotSet)?;
                if !webauthn::verify_webauthn_challenge(
                    &env,
                    &pk,
                    &signature_payload.to_array(),
                    &auth_data,
                    &client_data_json,
                    &sig,
                ) {
                    return Err(WalletAuthError::InvalidWebAuthn);
                }
                enforce_passkey_limits(&env, &auth_contexts)?;
            }
        }
        pending::enforce_pending_reservation(&env, &auth_contexts)?;
        Ok(())
    }
}

// ---------- Internal helpers ----------

#[inline(never)]
#[allow(clippy::too_many_arguments)]
fn do_webauthn_send(
    env: &Env,
    to: Address,
    asset: u32,
    amount: i128,
    auth_data: Bytes,
    client_data_json: Bytes,
    sig: BytesN<64>,
    require_owner: bool,
) {
    require_init(env);
    if require_owner {
        read_owner(env).require_auth();
    }
    require_not_frozen(env);
    if !require_owner
        && read_u32_or(env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL)
            == PASSKEY_POLICY_REQUIRED_2FA
    {
        panic!("2fa");
    }
    let mode_shield = read_mode(env) == MODE_SHIELD;
    let mut counted_untrusted = false;
    if mode_shield {
        require_solo(env);
        only_active(env);
        counted_untrusted = enforce_untrusted_cap(env, asset, &to, amount);
    }
    let payload = send_payload(env, asset, amount, &to);
    verify_passkey_webauthn(
        env,
        ACT_PASSKEY_SEND,
        &payload,
        &auth_data,
        &client_data_json,
        &sig,
    );
    if mode_shield {
        take_allowance(env, asset, amount);
    }
    let channel = if require_owner { 2 } else { 1 };
    pending::finalize_or_queue_send(env, to, asset, amount, channel, mode_shield, counted_untrusted);
}

#[inline(never)]
#[allow(clippy::too_many_arguments)]
fn init_base(
    env: &Env,
    owner: &Address,
    mode: u32,
    primary_token: &Address,
    xlm_token: &Address,
    daily_limit: i128,
    untrusted_limit: i128,
    budget_ledgers: u32,
    exit_cooldown: u32,
    now: u32,
) {
    set_addr(env, DataKey::Owner, owner);
    set_u32(env, DataKey::Mode, mode);
    set_bool(env, DataKey::Frozen, false);
    set_bool(env, DataKey::Duress, false);
    set_u32(env, DataKey::Threshold, 1);
    set_u32(env, DataKey::GuardianEpoch, 1);
    set_u32(env, DataKey::RotationTimelock, MIN_ROTATION_TIMELOCK);
    set_u64(env, DataKey::NextProposalId, 1);
    set_u64(env, DataKey::Nonce, 0);
    set_u64(env, DataKey::PasskeyNonce, 0);
    set_u32(env, DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL);
    set_addr(env, DataKey::PrimaryToken, primary_token);
    set_addr(env, DataKey::XlmToken, xlm_token);
    let store = env.storage().instance();
    store.set(&DataKey::ExtraAssets, &Vec::<Address>::new(env));
    set_i128(env, DataKey::DailyLimit, daily_limit);
    set_i128(env, DataKey::UntrustedLimit, untrusted_limit);
    set_u32(env, DataKey::TrustedCount, 0);
    set_u32(env, DataKey::BudgetStart, now);
    set_u32(env, DataKey::BudgetLedgers, budget_ledgers);
    set_i128(env, DataKey::Spent, 0);
    set_u32(env, DataKey::SpentEpoch, 0);
    set_u32(env, DataKey::LastCheckin, now);
    set_u32(env, DataKey::Period, 90 * DAY_LEDGERS);
    set_u32(env, DataKey::VetoLedgers, 14 * DAY_LEDGERS);
    set_u32(env, DataKey::DripLedgers, 90 * DAY_LEDGERS);
    set_u32(env, DataKey::ExitCooldown, exit_cooldown);
    store.set(&DataKey::HeirRoot, &BytesN::<32>::from_array(env, &[0u8; 32]));
    set_u32(env, DataKey::ClaimedBps, 0);
    set_i128(env, DataKey::SnapshotPrimary, 0);
    set_i128(env, DataKey::SnapshotXlm, 0);
    store.set(&DataKey::ExtraSnapshots, &Vec::<i128>::new(env));
    set_u32(env, DataKey::FirstClaim, 0);
    set_u32(env, DataKey::ClaimGen, 0);
    set_u32(env, DataKey::Generation, 1);
    set_i128(env, DataKey::YieldDeployed, 0);
    set_u32(env, DataKey::SchemaVersion, CONTRACT_SCHEMA_VERSION);
    set_bool(env, DataKey::UpgradesLocked, false);
    set_u64(env, DataKey::NextPendingId, 1);
    bump(env);
    ShieldMode { mode }.publish(env);
}

#[inline(never)]
fn clear_pending_all(env: &Env) {
    inst_del(env, DataKey::PendingExit);
    pending::clear_all(env);
}

#[inline(never)]
fn do_exit(env: &Env, to: Address, path: u32) {
    clear_pending_all(env);
    let (p, x) = sweep_all_assets(env, &to);
    bump(env);
    ExitExecuted {
        to,
        path,
        swept_primary: p,
        swept_xlm: x,
    }
    .publish(env);
}

#[inline(never)]
fn do_duress_lock(env: &Env) {
    let now = env.ledger().sequence();
    set_bool(env, DataKey::Frozen, true);
    set_bool(env, DataKey::Duress, true);
    clear_pending_all(env);
    bump(env);
    FrozenEvent { state: 1 }.publish(env);
    DuressAlert { ledger: now }.publish(env);
}

fn do_disable_shield(env: &Env) {
    set_u32(env, DataKey::Mode, MODE_STANDARD);
    env.storage().instance().remove(&DataKey::MldsaPk);
    clear_pending_all(env);
    bump(env);
    ShieldMode {
        mode: MODE_STANDARD,
    }
    .publish(env);
}

fn do_unfreeze(env: &Env) {
    set_bool(env, DataKey::Frozen, false);
    set_bool(env, DataKey::Duress, false);
    bump(env);
    FrozenEvent { state: 0 }.publish(env);
}

fn do_abort_inheritance(env: &Env) {
    let next = read_u32(env, &DataKey::Generation).saturating_add(1);
    let now = env.ledger().sequence();
    let store = env.storage().instance();
    set_u32(env, DataKey::Generation, next);
    set_u32(env, DataKey::ClaimedBps, 0);
    set_i128(env, DataKey::SnapshotPrimary, 0);
    set_i128(env, DataKey::SnapshotXlm, 0);
    store.set(&DataKey::ExtraSnapshots, &Vec::<i128>::new(env));
    set_u32(env, DataKey::FirstClaim, 0);
    set_u32(env, DataKey::ClaimGen, 0);
    set_u32(env, DataKey::LastCheckin, now);
    pending::clear_all(env);
    bump(env);
}

fn do_yield_recall(env: &Env, asset: u32, amount: i128) {
    if amount <= 0 {
        panic!("amount");
    }
    let adapter: Address = env
        .storage()
        .instance()
        .get(&DataKey::YieldAdapter)
        .unwrap_or_else(|| panic!("adapter"));
    let token = asset_id(env, asset);
    let me = env.current_contract_address();
    let prev = read_i128_or(env, &DataKey::YieldDeployed, 0);
    let next = if amount >= prev { 0 } else { prev - amount };
    let prev_balance = token_balance(env, asset);
    set_i128(env, DataKey::YieldDeployed, next);
    if next == 0 {
        env.storage().instance().remove(&DataKey::YieldAsset);
    }
    env.invoke_contract::<()>(
        &adapter,
        &Symbol::new(env, "withdraw"),
        vec![
            env,
            me.into_val(env),
            token.into_val(env),
            amount.into_val(env),
        ],
    );
    let delta = token_balance(env, asset).saturating_sub(prev_balance);
    if delta < amount {
        panic!("rec");
    }
    YieldMoved {
        adapter,
        asset,
        amount,
        direction: 2,
    }
    .publish(env);
}

fn asset_index_of(env: &Env, token_addr: &Address) -> Option<u32> {
    if let Some(p) = get_addr(env, DataKey::PrimaryToken) {
        if &p == token_addr {
            return Some(ASSET_PRIMARY);
        }
    }
    if let Some(x) = get_addr(env, DataKey::XlmToken) {
        if &x == token_addr {
            return Some(ASSET_XLM);
        }
    }
    let extra = read_extra_assets(env);
    for i in 0..extra.len() {
        if extra.get(i).unwrap() == *token_addr {
            return Some(3 + i);
        }
    }
    None
}

fn try_take_allowance(env: &Env, asset: u32, amount: i128) -> Result<(), WalletAuthError> {
    let now = env.ledger().sequence();
    let limit = asset_daily_limit(env, asset);
    let next = asset_allowance_spent(env, asset, now)
        .checked_add(amount)
        .ok_or(WalletAuthError::UnauthorizedTransfer)?;
    if next > limit {
        return Err(WalletAuthError::UnauthorizedTransfer);
    }
    let win_start = current_window_start(env, now);
    set_i128(env, DataKey::AssetSpent(asset), next);
    set_u32(env, DataKey::AssetWindowStart(asset), win_start);
    if asset == ASSET_XLM {
        let ep = budget_epoch(
            now,
            read_u32(env, &DataKey::BudgetStart),
            read_u32(env, &DataKey::BudgetLedgers),
        );
        set_i128(env, DataKey::Spent, next);
        set_u32(env, DataKey::SpentEpoch, ep);
    }
    Ok(())
}

fn enforce_passkey_limits(env: &Env, contexts: &Vec<Context>) -> Result<(), WalletAuthError> {
    if read_mode(env) != MODE_SHIELD {
        return Ok(());
    }
    if read_u32_or(env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL)
        == PASSKEY_POLICY_REQUIRED_2FA
    {
        return Err(WalletAuthError::UnauthorizedTransfer);
    }
    for ctx in contexts.iter() {
        if let Context::Contract(c) = ctx {
            let (is_xfer, to_opt, amt_idx) = match pending::sep41_indices(env, &c.fn_name) {
                Some(x) => x,
                None => continue,
            };
            if !is_xfer {
                return Err(WalletAuthError::UnauthorizedTransfer);
            }
            let asset = asset_index_of(env, &c.contract)
                .ok_or(WalletAuthError::UnauthorizedTransfer)?;
            let to_idx = to_opt.ok_or(WalletAuthError::UnauthorizedTransfer)?;
            let amount_val = c.args.get(amt_idx).ok_or(WalletAuthError::UnauthorizedTransfer)?;
            let amount = i128::try_from_val(env, &amount_val)
                .map_err(|_| WalletAuthError::UnauthorizedTransfer)?;
            if amount <= 0 {
                return Err(WalletAuthError::UnauthorizedTransfer);
            }
            let to_val = c.args.get(to_idx).ok_or(WalletAuthError::UnauthorizedTransfer)?;
            let to = Address::try_from_val(env, &to_val)
                .map_err(|_| WalletAuthError::UnauthorizedTransfer)?;
            let _ = checked_untrusted_cap(env, asset, &to, amount)?;
            try_take_allowance(env, asset, amount)?;
        }
    }
    Ok(())
}

fn recall_all_yield(env: &Env) {
    let deployed = read_i128_or(env, &DataKey::YieldDeployed, 0);
    if deployed > 0 && env.storage().instance().has(&DataKey::YieldAdapter) {
        let ya = read_u32_or(env, &DataKey::YieldAsset, ASSET_XLM);
        do_yield_recall(env, ya, deployed);
    }
}

fn sweep_all_assets(env: &Env, to: &Address) -> (i128, i128) {
    recall_all_yield(env);
    let p_bal = token_balance(env, ASSET_PRIMARY);
    if p_bal > 0 {
        push(env, ASSET_PRIMARY, to, p_bal);
    }
    let x_bal = token_balance(env, ASSET_XLM);
    if x_bal > 0 {
        push(env, ASSET_XLM, to, x_bal);
    }
    let extra = read_extra_assets(env);
    for i in 0..extra.len() {
        let eb = token_balance(env, 3 + i);
        if eb > 0 {
            push(env, 3 + i, to, eb);
        }
    }
    (p_bal, x_bal)
}

fn apply_trusted_contact(env: &Env, contact: Address, trusted: bool) {
    let key = DataKey::Trusted(contact);
    let ps = env.storage().persistent();
    let existed: bool = ps.get(&key).unwrap_or(false);
    let mut cnt = read_u32_or(env, &DataKey::TrustedCount, 0);
    if trusted {
        ps.set(&key, &true);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        if !existed {
            cnt = cnt.saturating_add(1);
        }
    } else if existed {
        ps.remove(&key);
        cnt = cnt.saturating_sub(1);
    }
    set_u32(env, DataKey::TrustedCount, cnt);
}

fn apply_add_asset(env: &Env, token_addr: Address) {
    if token_addr == asset_id(env, ASSET_PRIMARY) || token_addr == asset_id(env, ASSET_XLM) {
        panic!("dup");
    }
    if get_addr(env, DataKey::SwapRouter).as_ref() == Some(&token_addr) {
        panic!("asset");
    }
    let mut extra = read_extra_assets(env);
    if extra.len() >= MAX_EXTRA_ASSETS || vec_contains(&extra, &token_addr) {
        panic!("asset");
    }
    extra.push_back(token_addr);
    env.storage().instance().set(&DataKey::ExtraAssets, &extra);
}

fn apply_passkey(env: &Env, pk: BytesN<65>) {
    let zero = BytesN::<65>::from_array(env, &[0u8; 65]);
    let store = env.storage().instance();
    if pk == zero {
        store.remove(&DataKey::PasskeyPk);
        set_u32(env, DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL);
    } else {
        store.set(&DataKey::PasskeyPk, &pk);
    }
    set_u32(env, DataKey::PasskeySignCount, 0);
}

fn apply_daily_limit(env: &Env, daily_limit: i128, budget_ledgers: u32) {
    if pending::has_pending_sends(env) {
        panic!("pnd");
    }
    let now = env.ledger().sequence();
    set_u32(env, DataKey::BudgetStart, now);
    set_i128(env, DataKey::Spent, 0);
    set_u32(env, DataKey::SpentEpoch, 0);
    set_i128(env, DataKey::AssetSpent(ASSET_XLM), 0);
    set_u32(env, DataKey::AssetWindowStart(ASSET_XLM), now);
    set_i128(env, DataKey::DailyLimit, daily_limit);
    set_i128(env, DataKey::AssetDailyLimit(ASSET_XLM), daily_limit);
    set_u32(env, DataKey::BudgetLedgers, budget_ledgers);
    if asset_untrusted_limit(env, ASSET_XLM) > daily_limit {
        set_i128(env, DataKey::UntrustedLimit, daily_limit);
        set_i128(env, DataKey::AssetUntrustedLimit(ASSET_XLM), daily_limit);
    }
}

fn apply_schedule(env: &Env, period: u32, veto: u32, drip: u32, exit_cooldown: u32) {
    set_u32(env, DataKey::Period, period);
    set_u32(env, DataKey::VetoLedgers, veto);
    set_u32(env, DataKey::DripLedgers, drip);
    set_u32(env, DataKey::ExitCooldown, exit_cooldown);
}

fn set_single_pk(env: &Env, index: u32, new_pk: BytesN<1312>) {
    let mut guardians = read_guardians_opt(env);
    if index >= guardians.len() {
        panic!("key");
    }
    guardians.set(index, new_pk.clone());
    env.storage().instance().set(&DataKey::Guardians, &guardians);
    if index == 0 {
        env.storage().instance().set(&DataKey::MldsaPk, &new_pk);
    }
    let epoch = read_u32_or(env, &DataKey::GuardianEpoch, 0).saturating_add(1);
    set_u32(env, DataKey::GuardianEpoch, epoch);
}

fn apply_guardians(env: &Env, new_keys: &Vec<BytesN<1312>>, threshold: u32, timelock: u32) {
    let count = new_keys.len();
    if count == 0 || count > MAX_GUARDIANS || threshold == 0 || threshold > count {
        panic!("gov");
    }
    for i in 0..count {
        for j in (i + 1)..count {
            if new_keys.get(i).unwrap() == new_keys.get(j).unwrap() {
                panic!("dg");
            }
        }
    }
    if timelock < MIN_ROTATION_TIMELOCK {
        panic!("timelock");
    }
    let store = env.storage().instance();
    store.set(&DataKey::Guardians, new_keys);
    set_u32(env, DataKey::Threshold, threshold);
    set_u32(env, DataKey::RotationTimelock, timelock);
    store.set(&DataKey::MldsaPk, &new_keys.get(0).unwrap());
    let epoch = read_u32_or(env, &DataKey::GuardianEpoch, 0).saturating_add(1);
    set_u32(env, DataKey::GuardianEpoch, epoch);
}

fn is_recovery_action(action: u32) -> bool {
    matches!(
        action,
        ACT_SEND_PQ
            | ACT_INSTANT_EXIT
            | ACT_ROTATE_OWNER
            | ACT_ROTATE_MLDSA
            | ACT_SET_GUARDIANS
            | ACT_UNFREEZE
            | ACT_DISABLE_SHIELD
            | ACT_ABORT_INHERIT
            | ACT_PROPOSE_UPGRADE
    )
}

fn is_timelocked_action(action: u32) -> bool {
    matches!(
        action,
        ACT_ROTATE_OWNER
            | ACT_ROTATE_MLDSA
            | ACT_SET_GUARDIANS
            | ACT_DISABLE_SHIELD
            | ACT_PROPOSE_UPGRADE
    )
}

fn write_proposal(env: &Env, prop: &RecoveryProposal) {
    let key = DataKey::Proposal(prop.id);
    let ps = env.storage().persistent();
    ps.set(&key, prop);
    ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[cfg(test)]
pub(crate) fn subcard_payload(
    env: &Env,
    holder: &Address,
    limit: i128,
    window: u32,
    enabled: bool,
    recipients: &Vec<Address>,
) -> Bytes {
    subcard::subcard_payload(env, holder, limit, window, enabled, recipients)
}

fn guardians_payload(
    env: &Env,
    keys: &Vec<BytesN<1312>>,
    threshold: u32,
    timelock: u32,
) -> Bytes {
    let mut out = Bytes::new(env);
    push_u32(&mut out, threshold);
    push_u32(&mut out, timelock);
    push_u32(&mut out, keys.len());
    for i in 0..keys.len() {
        out.extend_from_slice(&keys.get(i).unwrap().to_array());
    }
    out
}

fn parse_guardians_payload(env: &Env, payload: &Bytes) -> (Vec<BytesN<1312>>, u32, u32) {
    if payload.len() < 12 {
        panic!("payload");
    }
    let mut b4 = [0u8; 4];
    payload.slice(0..4).copy_into_slice(&mut b4);
    let th = u32::from_be_bytes(b4);
    payload.slice(4..8).copy_into_slice(&mut b4);
    let tl = u32::from_be_bytes(b4);
    payload.slice(8..12).copy_into_slice(&mut b4);
    let cnt = u32::from_be_bytes(b4);
    if cnt == 0 || cnt > MAX_GUARDIANS || payload.len() != 12 + cnt * 1312 {
        panic!("payload");
    }
    let mut keys = Vec::new(env);
    for i in 0..cnt {
        let start = 12 + i * 1312;
        let mut pk = [0u8; 1312];
        payload.slice(start..(start + 1312)).copy_into_slice(&mut pk);
        keys.push_back(BytesN::from_array(env, &pk));
    }
    (keys, th, tl)
}

fn parse_send_payload(env: &Env, payload: &Bytes) -> (u32, i128, Address) {
    if payload.len() < 18 {
        panic!("payload");
    }
    let asset = payload.get(0).unwrap() as u32;
    let mut b16 = [0u8; 16];
    payload.slice(1..17).copy_into_slice(&mut b16);
    let amount = i128::from_be_bytes(b16);
    if amount <= 0 {
        panic!("amount");
    }
    let to = parse_address(env, &payload.slice(17..payload.len()));
    (asset, amount, to)
}

fn do_check_in(env: &Env, channel: u32) {
    let now = env.ledger().sequence();
    let ph = current_phase(env, now);
    if ph != PHASE_ACTIVE && ph != PHASE_VETO {
        panic!("phase");
    }
    set_u32(env, DataKey::LastCheckin, now);
    bump(env);
    CheckedInEvent {
        ledger: now,
        channel,
    }
    .publish(env);
}

#[inline(never)]
fn send_payload(env: &Env, asset: u32, amount: i128, to: &Address) -> Bytes {
    if asset == 0 || asset > 2 + MAX_EXTRA_ASSETS {
        panic!("asset");
    }
    if amount <= 0 {
        panic!("amount");
    }
    let mut out = Bytes::new(env);
    out.extend_from_slice(&[asset as u8]);
    push_i128(&mut out, amount);
    out.append(&strkey_bytes(to));
    out
}

pub(crate) fn drip_pay(share: i128, elapsed: u32, window: u32, already: i128) -> i128 {
    if window == 0 || share < 0 || already < 0 || already > share {
        panic!("drip");
    }
    let e = if elapsed > window { window } else { elapsed };
    let vested = if e == window {
        share
    } else {
        share
            .checked_mul(i128::from(e))
            .unwrap_or_else(|| panic!("ovf"))
            / i128::from(window)
    };
    if vested < already {
        panic!("drip");
    }
    vested - already
}

fn verify_proof(
    env: &Env,
    heir: &Address,
    share_bps: u32,
    siblings: &Vec<BytesN<32>>,
    sides: u32,
) {
    let count = siblings.len();
    if count > MAX_PROOF {
        panic!("depth");
    }
    let root = read_root(env);
    if root == BytesN::<32>::from_array(env, &[0u8; 32]) {
        panic!("root");
    }
    let mut body = Bytes::new(env);
    body.extend_from_slice(LEAF_DOM);
    body.append(&strkey_bytes(heir));
    body.extend_from_slice(&share_bps.to_be_bytes());
    let mut node: BytesN<32> = env.crypto().sha256(&body).into();
    for i in 0..count {
        let sib = siblings.get(i).unwrap();
        let on_right = ((sides >> i) & 1) == 1;
        let mut p = Bytes::new(env);
        p.extend_from_slice(NODE_DOM);
        if on_right {
            p.extend_from_slice(&sib.to_array());
            p.extend_from_slice(&node.to_array());
        } else {
            p.extend_from_slice(&node.to_array());
            p.extend_from_slice(&sib.to_array());
        }
        node = env.crypto().sha256(&p).into();
    }
    if node != root {
        panic!("proof");
    }
}

#[inline(never)]
fn auth_asset_i128(
    env: &Env,
    action: u32,
    asset: u32,
    limit: i128,
    sig_mldsa: Option<BytesN<2420>>,
) {
    let mut p = Bytes::new(env);
    push_u32(&mut p, asset);
    push_i128(&mut p, limit);
    auth_owner_or_pq(env, action, &p, sig_mldsa);
}

#[inline(never)]
fn write_heir(env: &Env, heir: &Address, state: &HeirState, extra: &Vec<ExtraDrip>) {
    let ps = env.storage().persistent();
    let k = DataKey::Heir(heir.clone());
    ps.set(&k, state);
    ps.extend_ttl(&k, TTL_THRESHOLD, TTL_EXTEND_TO);
    if !extra.is_empty() {
        let ek = DataKey::HeirExtra(heir.clone());
        ps.set(&ek, extra);
        ps.extend_ttl(&ek, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}

fn bps_of(amount: i128, share_bps: u32) -> i128 {
    amount
        .checked_mul(i128::from(share_bps))
        .unwrap_or_else(|| panic!("ovf"))
        / BPS_DENOM
}

#[cfg(test)]
pub(crate) use webauthn::base64url_32;

#[cfg(test)]
mod test;
