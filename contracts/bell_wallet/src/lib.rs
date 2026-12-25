//! Bell Wallet — Consumer Post-Quantum Smart Wallet on Stellar Protocol 30.
//!
//! * Dual Mode:
//!   - `MODE_STANDARD (0)`: Everyday zero-friction Stellar wallet (unrestricted sends,
//!     optional gasless Passkey spending, no ML-DSA cold key required yet).
//!   - `MODE_SHIELD (1)`: Full Post-Quantum Protection (`CAP-87` `ML-DSA-44`),
//!     fixed-window daily spending limit (`budget_epoch`), 1-tap `panic_freeze`,
//!     Passive Passkey Check-In (`0 XLM` gas via Relayer), and Private Merkle Inheritance
//!     configurable in weeks or months.
//! * Dual-Path Fast Full-Exit (`Rút tất cả tiền nhanh mà vẫn cực an toàn`):
//!   - Path A (`instant_exit_all` / `instant_exit_all_webauthn`): ~5s 1-ledger sweep of 100%
//!     of ALL wallet tokens requiring TWO independent cryptographic factors
//!     (Owner/WebAuthn Passkey + Post-Quantum `ML-DSA-44`).
//!   - Path B (`request_fast_exit` -> short `exit_cooldown` + Watchdog Alert -> `execute_fast_exit`):
//!     Convenient when the user does not have their cold key on hand, while guaranteeing
//!     an alert + `cancel_fast_exit` / `panic_freeze` window against device theft.

#![cfg_attr(not(test), no_std)]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::Hash,
    token, Address, Bytes, BytesN, Env, String, Vec,
};

pub const CONTEXT: &[u8] = b"bell-wallet-v1";
pub const LEAF_DOM: &[u8] = b"bell-heir-v1";
pub const NODE_DOM: &[u8] = b"bell-node-v1";
pub const DAY_LEDGERS: u32 = 17_280;
pub const TTL_THRESHOLD: u32 = 30 * DAY_LEDGERS;
pub const TTL_EXTEND_TO: u32 = 120 * DAY_LEDGERS;
pub const BPS_DENOM: i128 = 10_000;

pub const MODE_STANDARD: u32 = 0;
pub const MODE_SHIELD: u32 = 1;

pub const PHASE_ACTIVE: u32 = 0;
pub const PHASE_VETO: u32 = 1;
pub const PHASE_CLAIMABLE: u32 = 2;
pub const PHASE_STREAMING: u32 = 3;

pub const ASSET_PRIMARY: u32 = 1;
pub const ASSET_XLM: u32 = 2;
const MAX_EXTRA_ASSETS: u32 = 4;
const MAX_PROOF: u32 = 8;

pub const ACT_SEND_PQ: u32 = 1;
pub const ACT_SET_ROOT: u32 = 2;
pub const ACT_SET_LIMIT: u32 = 3;
pub const ACT_SET_SCHEDULE: u32 = 4;
pub const ACT_SET_PASSKEY: u32 = 5;
pub const ACT_UNFREEZE: u32 = 6;
pub const ACT_INSTANT_EXIT: u32 = 7;
pub const ACT_DISABLE_SHIELD: u32 = 8;
pub const ACT_ROTATE_MLDSA: u32 = 9;
pub const ACT_ADD_ASSET: u32 = 10;
pub const ACT_ABORT_INHERIT: u32 = 11;

pub const ACT_PASSKEY_CHECKIN: u32 = 20;
pub const ACT_PASSKEY_SEND: u32 = 21;
pub const ACT_PASSKEY_EXIT: u32 = 22;

#[contract]
pub struct BellWallet;

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Owner,
    Mode,
    Frozen,
    MldsaPk,
    PasskeyPk,
    Nonce,
    PasskeyNonce,
    PrimaryToken,
    XlmToken,
    ExtraAssets,
    DailyLimit,
    BudgetStart,
    BudgetLedgers,
    Spent,
    SpentEpoch,
    LastCheckin,
    Period,
    VetoLedgers,
    DripLedgers,
    ExitCooldown,
    PendingExit,
    HeirRoot,
    ClaimedBps,
    SnapshotPrimary,
    SnapshotXlm,
    ExtraSnapshots,
    FirstClaim,
    ClaimGen,
    Generation,
    Heir(Address),
    HeirExtra(Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum WalletAuthError {
    NotInitialized = 1,
    WalletFrozen = 2,
    WalletNotActive = 3,
    SelfCallForbidden = 4,
    UnsupportedContext = 5,
    MldsaNotEnabled = 6,
    PasskeyNotSet = 7,
    InvalidWebAuthn = 8,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WalletAuthSig {
    Mldsa(BytesN<2420>),
    PasskeyRaw(BytesN<64>),
    PasskeyWebAuthn(Bytes, Bytes, BytesN<64>),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingExit {
    pub to: Address,
    pub requested_at: u32,
    pub execute_after: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExtraDrip {
    pub share: i128,
    pub paid: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HeirState {
    pub share_bps: u32,
    pub share_primary: i128,
    pub paid_primary: i128,
    pub share_xlm: i128,
    pub paid_xlm: i128,
    pub claim_ledger: u32,
    pub generation: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WalletStatus {
    pub mode: u32,
    pub frozen: bool,
    pub phase: u32,
    pub ledger: u32,
    pub last_checkin: u32,
    pub period: u32,
    pub veto_ledgers: u32,
    pub drip_ledgers: u32,
    pub exit_cooldown: u32,
    pub daily_limit: i128,
    pub spent: i128,
    pub budget_ledgers: u32,
    pub budget_resets_at: u32,
    pub nonce: u64,
    pub passkey_enabled: bool,
    pub passkey_nonce: u64,
    pub balance_primary: i128,
    pub balance_xlm: i128,
    pub extra_asset_count: u32,
    pub pending_exit: bool,
    pub pending_exit_after: u32,
    pub claimed_bps: u32,
    pub generation: u32,
    pub heir_root: BytesN<32>,
    pub owner: Address,
}

#[contractevent(topics = ["shield"], data_format = "single-value")]
#[derive(Clone)]
struct ShieldMode {
    mode: u32,
}

#[contractevent(topics = ["frozen"], data_format = "single-value")]
#[derive(Clone)]
struct FrozenEvent {
    state: u32,
}

#[contractevent(topics = ["sent"], data_format = "vec")]
#[derive(Clone)]
struct SentEvent {
    to: Address,
    asset: u32,
    amount: i128,
    channel: u32, // 0=owner, 1=passkey, 2=pq
}

#[contractevent(topics = ["checked_in"], data_format = "vec")]
#[derive(Clone)]
struct CheckedInEvent {
    ledger: u32,
    channel: u32, // 0=owner, 1=passkey_raw, 2=webauthn, 3=passive_spend
}

#[contractevent(topics = ["exit_req"], data_format = "vec")]
#[derive(Clone)]
struct ExitRequested {
    to: Address,
    execute_after: u32,
}

#[contractevent(topics = ["exit_done"], data_format = "vec")]
#[derive(Clone)]
struct ExitExecuted {
    to: Address,
    path: u32, // 1=instant_2fa_owner_pq, 2=instant_2fa_webauthn_pq, 3=cooldown_exit
    swept_primary: i128,
    swept_xlm: i128,
}

#[contractevent(topics = ["claimed"], data_format = "vec")]
#[derive(Clone)]
struct ClaimedEvent {
    heir: Address,
    share_bps: u32,
    share_primary: i128,
    share_xlm: i128,
}

#[contractevent(topics = ["dripped"], data_format = "vec")]
#[derive(Clone)]
struct DrippedEvent {
    heir: Address,
    pay_primary: i128,
    pay_xlm: i128,
}

#[contractimpl]
impl BellWallet {
    /// Initialize as a standard zero-friction Stellar smart wallet (`MODE_STANDARD`).
    /// Users can immediately send/receive freely, or upgrade to `MODE_SHIELD` anytime.
    pub fn init(env: Env, owner: Address, primary_token: Address, xlm_token: Address) {
        if env.storage().instance().has(&DataKey::Owner) {
            panic!("init");
        }
        owner.require_auth();
        if primary_token == xlm_token {
            panic!("config");
        }
        let now = env.ledger().sequence();
        let store = env.storage().instance();
        store.set(&DataKey::Owner, &owner);
        store.set(&DataKey::Mode, &MODE_STANDARD);
        store.set(&DataKey::Frozen, &false);
        store.set(&DataKey::Nonce, &0u64);
        store.set(&DataKey::PasskeyNonce, &0u64);
        store.set(&DataKey::PrimaryToken, &primary_token);
        store.set(&DataKey::XlmToken, &xlm_token);
        store.set(&DataKey::ExtraAssets, &Vec::<Address>::new(&env));
        store.set(&DataKey::DailyLimit, &0i128);
        store.set(&DataKey::BudgetStart, &now);
        store.set(&DataKey::BudgetLedgers, &DAY_LEDGERS);
        store.set(&DataKey::Spent, &0i128);
        store.set(&DataKey::SpentEpoch, &0u32);
        store.set(&DataKey::LastCheckin, &now);
        store.set(&DataKey::Period, &(90 * DAY_LEDGERS));
        store.set(&DataKey::VetoLedgers, &(14 * DAY_LEDGERS));
        store.set(&DataKey::DripLedgers, &(90 * DAY_LEDGERS));
        store.set(&DataKey::ExitCooldown, &720u32); // ~1 hour default
        store.set(&DataKey::HeirRoot, &BytesN::<32>::from_array(&env, &[0u8; 32]));
        store.set(&DataKey::ClaimedBps, &0u32);
        store.set(&DataKey::SnapshotPrimary, &0i128);
        store.set(&DataKey::SnapshotXlm, &0i128);
        store.set(&DataKey::ExtraSnapshots, &Vec::<i128>::new(&env));
        store.set(&DataKey::FirstClaim, &0u32);
        store.set(&DataKey::ClaimGen, &0u32);
        store.set(&DataKey::Generation, &1u32);
        bump(&env);
        ShieldMode {
            mode: MODE_STANDARD,
        }
        .publish(&env);
    }

    /// Upgrade from Standard Wallet into full Post-Quantum Shield (`MODE_SHIELD`) in 1 TX.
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
        if daily_limit <= 0
            || budget_ledgers == 0
            || period == 0
            || veto_ledgers == 0
            || drip_ledgers == 0
            || exit_cooldown == 0
        {
            panic!("config");
        }
        let now = env.ledger().sequence();
        let store = env.storage().instance();
        store.set(&DataKey::MldsaPk, &mldsa_pk);
        store.set(&DataKey::Mode, &MODE_SHIELD);
        store.set(&DataKey::DailyLimit, &daily_limit);
        store.set(&DataKey::BudgetStart, &now);
        store.set(&DataKey::BudgetLedgers, &budget_ledgers);
        store.set(&DataKey::Spent, &0i128);
        store.set(&DataKey::SpentEpoch, &0u32);
        store.set(&DataKey::LastCheckin, &now);
        store.set(&DataKey::Period, &period);
        store.set(&DataKey::VetoLedgers, &veto_ledgers);
        store.set(&DataKey::DripLedgers, &drip_ledgers);
        store.set(&DataKey::ExitCooldown, &exit_cooldown);
        bump(&env);
        ShieldMode { mode: MODE_SHIELD }.publish(&env);
    }

    /// Downgrade back to Standard Wallet (requires Owner + Post-Quantum ML-DSA-44).
    pub fn disable_pq_shield(env: Env, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        read_owner(&env).require_auth();
        require_not_frozen(&env);
        only_active(&env);
        verify_mldsa(&env, ACT_DISABLE_SHIELD, &Bytes::new(&env), &sig_mldsa);
        let store = env.storage().instance();
        store.set(&DataKey::Mode, &MODE_STANDARD);
        store.remove(&DataKey::PendingExit);
        bump(&env);
        ShieldMode {
            mode: MODE_STANDARD,
        }
        .publish(&env);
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
        WalletStatus {
            mode: read_mode(&env),
            frozen: is_frozen(&env),
            phase: current_phase(&env, now),
            ledger: now,
            last_checkin: read_u32(&env, &DataKey::LastCheckin),
            period: read_u32(&env, &DataKey::Period),
            veto_ledgers: read_u32(&env, &DataKey::VetoLedgers),
            drip_ledgers: read_u32(&env, &DataKey::DripLedgers),
            exit_cooldown: read_u32(&env, &DataKey::ExitCooldown),
            daily_limit: read_i128(&env, &DataKey::DailyLimit),
            spent: allowance_spent(&env, now),
            budget_ledgers: read_u32(&env, &DataKey::BudgetLedgers),
            budget_resets_at: next_budget_ledger(
                now,
                read_u32(&env, &DataKey::BudgetStart),
                read_u32(&env, &DataKey::BudgetLedgers),
            ),
            nonce: read_u64(&env, &DataKey::Nonce),
            passkey_enabled: env.storage().instance().has(&DataKey::PasskeyPk),
            passkey_nonce: read_u64(&env, &DataKey::PasskeyNonce),
            balance_primary: token_balance(&env, ASSET_PRIMARY),
            balance_xlm: token_balance(&env, ASSET_XLM),
            extra_asset_count: read_extra_assets(&env).len(),
            pending_exit,
            pending_exit_after,
            claimed_bps: read_u32(&env, &DataKey::ClaimedBps),
            generation: read_u32(&env, &DataKey::Generation),
            heir_root: read_root(&env),
            owner: read_owner(&env),
        }
    }

    pub fn pending_exit(env: Env) -> Option<PendingExit> {
        require_init(&env);
        env.storage().instance().get(&DataKey::PendingExit)
    }

    pub fn assets(env: Env) -> Vec<Address> {
        require_init(&env);
        let mut out = Vec::new(&env);
        out.push_back(asset_id(&env, ASSET_PRIMARY));
        out.push_back(asset_id(&env, ASSET_XLM));
        let extra = read_extra_assets(&env);
        let mut i = 0u32;
        while i < extra.len() {
            out.push_back(extra.get(i).unwrap());
            i += 1;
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

    /// Add extra SEP-41 asset (Standard mode: owner auth; Shield mode: ML-DSA-44).
    pub fn add_asset(env: Env, token_addr: Address, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        if read_mode(&env) == MODE_SHIELD {
            only_owner_window(&env);
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            verify_mldsa(&env, ACT_ADD_ASSET, &strkey_bytes(&token_addr), &sig);
        } else {
            read_owner(&env).require_auth();
        }
        let p = asset_id(&env, ASSET_PRIMARY);
        let x = asset_id(&env, ASSET_XLM);
        if token_addr == p || token_addr == x {
            panic!("dup");
        }
        let mut extra = read_extra_assets(&env);
        if extra.len() >= MAX_EXTRA_ASSETS {
            panic!("max_assets");
        }
        let mut i = 0u32;
        while i < extra.len() {
            if extra.get(i).unwrap() == token_addr {
                panic!("dup");
            }
            i += 1;
        }
        extra.push_back(token_addr);
        env.storage().instance().set(&DataKey::ExtraAssets, &extra);
        bump(&env);
    }

    /// Register or clear (65 zero bytes) Passkey P-256 public key.
    /// In Standard mode: owner auth. In Shield mode: ML-DSA-44 required.
    pub fn set_passkey(env: Env, pk: BytesN<65>, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        if read_mode(&env) == MODE_SHIELD {
            only_owner_window(&env);
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            verify_mldsa(
                &env,
                ACT_SET_PASSKEY,
                &Bytes::from_slice(&env, &pk.to_array()),
                &sig,
            );
        } else {
            read_owner(&env).require_auth();
        }
        let zero = BytesN::<65>::from_array(&env, &[0u8; 65]);
        if pk == zero {
            env.storage().instance().remove(&DataKey::PasskeyPk);
        } else {
            env.storage().instance().set(&DataKey::PasskeyPk, &pk);
        }
        bump(&env);
    }

    // ---------- Everyday Sending + Passive Check-In ----------

    /// Everyday send by owner key.
    /// * Standard mode: unrestricted amount.
    /// * Shield mode: enforces fixed-window `daily_limit` and silently refreshes `LastCheckin`
    ///   (without resetting spent budget!).
    pub fn send(env: Env, to: Address, asset: u32, amount: i128) {
        require_init(&env);
        read_owner(&env).require_auth();
        require_not_frozen(&env);
        if read_mode(&env) == MODE_SHIELD {
            only_active(&env);
            take_allowance(&env, amount);
        }
        push(&env, asset, &to, amount);
        passive_checkin(&env);
        bump(&env);
        SentEvent {
            to,
            asset,
            amount,
            channel: 0,
        }
        .publish(&env);
    }

    /// Gasless raw P-256 Passkey everyday spend + automatic passive check-in.
    pub fn send_passkey_raw(env: Env, to: Address, asset: u32, amount: i128, sig: BytesN<64>) {
        require_init(&env);
        require_not_frozen(&env);
        if read_mode(&env) == MODE_SHIELD {
            only_active(&env);
        }
        let payload = send_payload(&env, asset, amount, &to);
        verify_passkey_raw(&env, ACT_PASSKEY_SEND, &payload, &sig);
        if read_mode(&env) == MODE_SHIELD {
            take_allowance(&env, amount);
        }
        push(&env, asset, &to, amount);
        passive_checkin(&env);
        bump(&env);
        SentEvent {
            to,
            asset,
            amount,
            channel: 1,
        }
        .publish(&env);
    }

    /// Gasless W3C WebAuthn Passkey (FaceID / TouchID / Windows Hello) everyday spend
    /// + automatic passive check-in in a single 0-XLM user-fee transaction!
    pub fn send_passkey_webauthn(
        env: Env,
        to: Address,
        asset: u32,
        amount: i128,
        auth_data: Bytes,
        client_data_json: Bytes,
        sig: BytesN<64>,
    ) {
        require_init(&env);
        require_not_frozen(&env);
        if read_mode(&env) == MODE_SHIELD {
            only_active(&env);
        }
        let payload = send_payload(&env, asset, amount, &to);
        verify_passkey_webauthn(&env, ACT_PASSKEY_SEND, &payload, &auth_data, &client_data_json, &sig);
        if read_mode(&env) == MODE_SHIELD {
            take_allowance(&env, amount);
        }
        push(&env, asset, &to, amount);
        passive_checkin(&env);
        bump(&env);
        SentEvent {
            to,
            asset,
            amount,
            channel: 1,
        }
        .publish(&env);
    }

    /// Explicit check-in (Owner, Raw Passkey, or W3C WebAuthn). Restarts liveness clock
    /// during Active or Veto; NEVER resets the daily spending budget.
    pub fn check_in(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        do_check_in(&env, 0);
    }

    pub fn check_in_passkey(env: Env, sig: BytesN<64>) {
        require_init(&env);
        verify_passkey_raw(&env, ACT_PASSKEY_CHECKIN, &Bytes::new(&env), &sig);
        do_check_in(&env, 1);
    }

    pub fn check_in_webauthn(
        env: Env,
        auth_data: Bytes,
        client_data_json: Bytes,
        sig: BytesN<64>,
    ) {
        require_init(&env);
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

    // ---------- Post-Quantum Vault Reserve, Dynamic Limits & Panic Freeze ----------

    /// Withdraw above daily limit directly from the Quantum Vault Reserve using ML-DSA-44.
    pub fn send_pq(env: Env, to: Address, asset: u32, amount: i128, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        require_not_frozen(&env);
        only_active(&env);
        let payload = send_payload(&env, asset, amount, &to);
        verify_mldsa(&env, ACT_SEND_PQ, &payload, &sig_mldsa);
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

    /// Update daily spending limit & window anytime using ML-DSA-44.
    pub fn set_daily_limit(
        env: Env,
        daily_limit: i128,
        budget_ledgers: u32,
        sig_mldsa: BytesN<2420>,
    ) {
        require_init(&env);
        require_shield(&env);
        only_owner_window(&env);
        if daily_limit <= 0 || budget_ledgers == 0 {
            panic!("config");
        }
        let mut payload = Bytes::new(&env);
        payload.append(&Bytes::from_slice(&env, &daily_limit.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &budget_ledgers.to_be_bytes()));
        verify_mldsa(&env, ACT_SET_LIMIT, &payload, &sig_mldsa);
        let store = env.storage().instance();
        store.set(&DataKey::DailyLimit, &daily_limit);
        store.set(&DataKey::BudgetLedgers, &budget_ledgers);
        bump(&env);
    }

    /// Update inheritance check-in schedule (weeks/months), veto, drip & fast-exit cooldown.
    pub fn set_schedule(
        env: Env,
        period: u32,
        veto_ledgers: u32,
        drip_ledgers: u32,
        exit_cooldown: u32,
        sig_mldsa: BytesN<2420>,
    ) {
        require_init(&env);
        require_shield(&env);
        only_owner_window(&env);
        if period == 0 || veto_ledgers == 0 || drip_ledgers == 0 || exit_cooldown == 0 {
            panic!("config");
        }
        let mut payload = Bytes::new(&env);
        payload.append(&Bytes::from_slice(&env, &period.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &veto_ledgers.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &drip_ledgers.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &exit_cooldown.to_be_bytes()));
        verify_mldsa(&env, ACT_SET_SCHEDULE, &payload, &sig_mldsa);
        let store = env.storage().instance();
        store.set(&DataKey::Period, &period);
        store.set(&DataKey::VetoLedgers, &veto_ledgers);
        store.set(&DataKey::DripLedgers, &drip_ledgers);
        store.set(&DataKey::ExitCooldown, &exit_cooldown);
        bump(&env);
    }

    pub fn rotate_mldsa(env: Env, new_pk: BytesN<1312>, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        only_owner_window(&env);
        verify_mldsa(
            &env,
            ACT_ROTATE_MLDSA,
            &Bytes::from_slice(&env, &new_pk.to_array()),
            &sig_mldsa,
        );
        env.storage().instance().set(&DataKey::MldsaPk, &new_pk);
        bump(&env);
    }

    /// 1-Tap Emergency Panic Freeze: immediately locks all spending, CAP-46 dApp auth,
    /// and cancels any pending cooldown fast-exit!
    pub fn panic_freeze(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        let store = env.storage().instance();
        store.set(&DataKey::Frozen, &true);
        store.remove(&DataKey::PendingExit);
        bump(&env);
        FrozenEvent { state: 1 }.publish(&env);
    }

    /// Only Post-Quantum ML-DSA-44 can unfreeze a panicked wallet (or Owner in Standard mode).
    pub fn unfreeze_pq(env: Env, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        if read_mode(&env) == MODE_SHIELD {
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            verify_mldsa(&env, ACT_UNFREEZE, &Bytes::new(&env), &sig);
        } else {
            read_owner(&env).require_auth();
        }
        env.storage().instance().set(&DataKey::Frozen, &false);
        bump(&env);
        FrozenEvent { state: 0 }.publish(&env);
    }

    // ---------- Dual-Path Fast Full-Exit (Withdraw 100% Fast & Safely) ----------

    /// Path A1 — Instant 2FA Full Exit (~5 seconds, 0 wait):
    /// Sweeps 100% of ALL wallet assets in 1 ledger by verifying BOTH:
    /// Factor 1 (`owner.require_auth()`) AND Factor 2 (`ML-DSA-44` host verification).
    pub fn instant_exit_all(env: Env, to: Address, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        only_owner_window(&env);
        read_owner(&env).require_auth();
        verify_mldsa(&env, ACT_INSTANT_EXIT, &strkey_bytes(&to), &sig_mldsa);
        env.storage().instance().remove(&DataKey::PendingExit);
        let (p, x) = sweep_all_assets(&env, &to);
        bump(&env);
        ExitExecuted {
            to,
            path: 1,
            swept_primary: p,
            swept_xlm: x,
        }
        .publish(&env);
    }

    /// Path A2 — Instant 2FA Biometric WebAuthn + ML-DSA-44 Full Exit (~5s, 0 XLM Gas via Relayer):
    /// Proves BOTH hardware Passkey (TouchID/FaceID) AND Post-Quantum ML-DSA-44 in 1 TX!
    pub fn instant_exit_all_webauthn(
        env: Env,
        to: Address,
        auth_data: Bytes,
        client_data_json: Bytes,
        p256_sig: BytesN<64>,
        sig_mldsa: BytesN<2420>,
    ) {
        require_init(&env);
        require_shield(&env);
        only_owner_window(&env);
        let payload = strkey_bytes(&to);
        verify_passkey_webauthn(
            &env,
            ACT_PASSKEY_EXIT,
            &payload,
            &auth_data,
            &client_data_json,
            &p256_sig,
        );
        verify_mldsa(&env, ACT_INSTANT_EXIT, &payload, &sig_mldsa);
        env.storage().instance().remove(&DataKey::PendingExit);
        let (p, x) = sweep_all_assets(&env, &to);
        bump(&env);
        ExitExecuted {
            to,
            path: 2,
            swept_primary: p,
            swept_xlm: x,
        }
        .publish(&env);
    }

    /// Path B1 — Request Cooldown Fast-Exit (when cold ML-DSA key is NOT on hand):
    /// Starts a short `exit_cooldown` timer and emits `ExitRequested` for 24/7 Watchdog red alert.
    pub fn request_fast_exit(env: Env, to: Address) -> u32 {
        require_init(&env);
        require_shield(&env);
        require_not_frozen(&env);
        only_active(&env);
        read_owner(&env).require_auth();
        let now = env.ledger().sequence();
        let cooldown = read_u32(&env, &DataKey::ExitCooldown);
        let execute_after = now.saturating_add(cooldown);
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

    /// Path B2 — Cancel pending cooldown fast-exit immediately (owner or ML-DSA).
    pub fn cancel_fast_exit(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        env.storage().instance().remove(&DataKey::PendingExit);
        bump(&env);
    }

    /// Path B3 — Execute pending fast-exit once cooldown elapsed and wallet wasn't frozen/cancelled.
    pub fn execute_fast_exit(env: Env) {
        require_init(&env);
        require_shield(&env);
        require_not_frozen(&env);
        only_active(&env);
        read_owner(&env).require_auth();
        let req: PendingExit = env
            .storage()
            .instance()
            .get(&DataKey::PendingExit)
            .unwrap_or_else(|| panic!("no_exit"));
        if env.ledger().sequence() < req.execute_after {
            panic!("cooldown");
        }
        env.storage().instance().remove(&DataKey::PendingExit);
        let (p, x) = sweep_all_assets(&env, &req.to);
        bump(&env);
        ExitExecuted {
            to: req.to,
            path: 3,
            swept_primary: p,
            swept_xlm: x,
        }
        .publish(&env);
    }

    // ---------- Private Passkey Dead-Man's-Switch Inheritance ----------

    pub fn set_heir_root(env: Env, root: BytesN<32>, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        only_owner_window(&env);
        verify_mldsa(
            &env,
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
        if let Some(prev) = env.storage().persistent().get::<_, HeirState>(&key) {
            if prev.generation == generation {
                panic!("claimed");
            }
        }
        let mut snap_p = read_i128(&env, &DataKey::SnapshotPrimary);
        let mut snap_x = read_i128(&env, &DataKey::SnapshotXlm);
        let mut extra_snaps = read_extra_snapshots(&env);
        let extra_assets = read_extra_assets(&env);
        let mut claimed = read_u32(&env, &DataKey::ClaimedBps);
        if read_u32(&env, &DataKey::ClaimGen) != generation {
            snap_p = token_balance(&env, ASSET_PRIMARY);
            snap_x = token_balance(&env, ASSET_XLM);
            extra_snaps = Vec::new(&env);
            let mut i = 0u32;
            while i < extra_assets.len() {
                extra_snaps.push_back(token_balance(&env, 3 + i));
                i += 1;
            }
            let store = env.storage().instance();
            store.set(&DataKey::SnapshotPrimary, &snap_p);
            store.set(&DataKey::SnapshotXlm, &snap_x);
            store.set(&DataKey::ExtraSnapshots, &extra_snaps);
            store.set(&DataKey::FirstClaim, &now);
            store.set(&DataKey::ClaimGen, &generation);
            claimed = 0;
        }
        if claimed.saturating_add(share_bps) > 10_000 {
            panic!("bps");
        }
        let share_primary = bps_of(snap_p, share_bps);
        let share_xlm = bps_of(snap_x, share_bps);
        let mut extra_drips: Vec<ExtraDrip> = Vec::new(&env);
        let mut extra_sum: i128 = 0;
        let mut i = 0u32;
        while i < extra_snaps.len() {
            let s = bps_of(extra_snaps.get(i).unwrap(), share_bps);
            extra_sum = extra_sum.saturating_add(s);
            extra_drips.push_back(ExtraDrip { share: s, paid: 0 });
            i += 1;
        }
        if share_primary <= 0 && share_xlm <= 0 && extra_sum <= 0 {
            panic!("share");
        }
        claimed = claimed.saturating_add(share_bps);
        env.storage()
            .instance()
            .set(&DataKey::ClaimedBps, &claimed);
        let state = HeirState {
            share_bps,
            share_primary,
            paid_primary: 0,
            share_xlm,
            paid_xlm: 0,
            claim_ledger: now,
            generation,
        };
        let pstore = env.storage().persistent();
        pstore.set(&key, &state);
        pstore.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        if !extra_drips.is_empty() {
            let ek = DataKey::HeirExtra(heir.clone());
            pstore.set(&ek, &extra_drips);
            pstore.extend_ttl(&ek, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        bump(&env);
        ClaimedEvent {
            heir,
            share_bps,
            share_primary,
            share_xlm,
        }
        .publish(&env);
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
        let mut state: HeirState = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| panic!("heir"));
        if state.generation != read_u32(&env, &DataKey::Generation) {
            panic!("generation");
        }
        let elapsed = now.saturating_sub(state.claim_ledger);
        let window = read_u32(&env, &DataKey::DripLedgers);
        let pay_p = drip_pay(state.share_primary, elapsed, window, state.paid_primary);
        let pay_x = drip_pay(state.share_xlm, elapsed, window, state.paid_xlm);

        let ek = DataKey::HeirExtra(heir.clone());
        let mut extra_drips: Vec<ExtraDrip> = env
            .storage()
            .persistent()
            .get(&ek)
            .unwrap_or_else(|| Vec::new(&env));
        let mut extra_pays: Vec<i128> = Vec::new(&env);
        let mut any_extra = false;
        let mut i = 0u32;
        while i < extra_drips.len() {
            let mut item = extra_drips.get(i).unwrap();
            let p = drip_pay(item.share, elapsed, window, item.paid);
            if p > 0 {
                any_extra = true;
                item.paid = item.paid.checked_add(p).unwrap_or_else(|| panic!("overflow"));
                extra_drips.set(i, item);
            }
            extra_pays.push_back(p);
            i += 1;
        }
        if pay_p <= 0 && pay_x <= 0 && !any_extra {
            panic!("nothing");
        }
        state.paid_primary = state
            .paid_primary
            .checked_add(pay_p)
            .unwrap_or_else(|| panic!("overflow"));
        state.paid_xlm = state
            .paid_xlm
            .checked_add(pay_x)
            .unwrap_or_else(|| panic!("overflow"));
        let pstore = env.storage().persistent();
        pstore.set(&key, &state);
        pstore.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        if !extra_drips.is_empty() {
            pstore.set(&ek, &extra_drips);
            pstore.extend_ttl(&ek, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        if pay_p > 0 {
            push(&env, ASSET_PRIMARY, &heir, pay_p);
        }
        if pay_x > 0 {
            push(&env, ASSET_XLM, &heir, pay_x);
        }
        let mut j = 0u32;
        while j < extra_pays.len() {
            let p = extra_pays.get(j).unwrap();
            if p > 0 {
                push(&env, 3 + j, &heir, p);
            }
            j += 1;
        }
        bump(&env);
        DrippedEvent {
            heir,
            pay_primary: pay_p,
            pay_xlm: pay_x,
        }
        .publish(&env);
    }

    pub fn abort_inheritance(env: Env, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        verify_mldsa(&env, ACT_ABORT_INHERIT, &Bytes::new(&env), &sig_mldsa);
        let next = read_u32(&env, &DataKey::Generation).saturating_add(1);
        let now = env.ledger().sequence();
        let store = env.storage().instance();
        store.set(&DataKey::Generation, &next);
        store.set(&DataKey::ClaimedBps, &0u32);
        store.set(&DataKey::SnapshotPrimary, &0i128);
        store.set(&DataKey::SnapshotXlm, &0i128);
        store.set(&DataKey::ExtraSnapshots, &Vec::<i128>::new(&env));
        store.set(&DataKey::FirstClaim, &0u32);
        store.set(&DataKey::ClaimGen, &0u32);
        store.set(&DataKey::LastCheckin, &now);
        bump(&env);
    }
}

/// CAP-46 Soroban Custom Smart Account (`__check_auth`) for external Stellar dApp interaction.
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
        if !env.storage().instance().has(&DataKey::Owner) {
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
                Ok(())
            }
            WalletAuthSig::PasskeyRaw(sig) => {
                let pk: BytesN<65> = env
                    .storage()
                    .instance()
                    .get(&DataKey::PasskeyPk)
                    .ok_or(WalletAuthError::PasskeyNotSet)?;
                env.crypto()
                    .secp256r1_verify(&pk, &signature_payload, &sig);
                Ok(())
            }
            WalletAuthSig::PasskeyWebAuthn(auth_data, client_data_json, sig) => {
                let pk: BytesN<65> = env
                    .storage()
                    .instance()
                    .get(&DataKey::PasskeyPk)
                    .ok_or(WalletAuthError::PasskeyNotSet)?;
                if !verify_webauthn_challenge(
                    &env,
                    &pk,
                    &signature_payload.to_array(),
                    &auth_data,
                    &client_data_json,
                    &sig,
                ) {
                    return Err(WalletAuthError::InvalidWebAuthn);
                }
                Ok(())
            }
        }
    }
}

// ---------- Internal Helpers ----------

fn sweep_all_assets(env: &Env, to: &Address) -> (i128, i128) {
    let p_bal = token_balance(env, ASSET_PRIMARY);
    if p_bal > 0 {
        push(env, ASSET_PRIMARY, to, p_bal);
    }
    let x_bal = token_balance(env, ASSET_XLM);
    if x_bal > 0 {
        push(env, ASSET_XLM, to, x_bal);
    }
    let extra = read_extra_assets(env);
    let mut i = 0u32;
    while i < extra.len() {
        let eb = token_balance(env, 3 + i);
        if eb > 0 {
            push(env, 3 + i, to, eb);
        }
        i += 1;
    }
    (p_bal, x_bal)
}

fn passive_checkin(env: &Env) {
    let now = env.ledger().sequence();
    env.storage().instance().set(&DataKey::LastCheckin, &now);
    CheckedInEvent {
        ledger: now,
        channel: 3,
    }
    .publish(env);
}

fn do_check_in(env: &Env, channel: u32) {
    let now = env.ledger().sequence();
    let ph = current_phase(env, now);
    if ph != PHASE_ACTIVE && ph != PHASE_VETO {
        panic!("phase");
    }
    env.storage().instance().set(&DataKey::LastCheckin, &now);
    bump(env);
    CheckedInEvent {
        ledger: now,
        channel,
    }
    .publish(env);
}

fn wallet_message(env: &Env, action: u32, nonce: u64, payload: &Bytes) -> Bytes {
    let mut msg = Bytes::new(env);
    msg.append(&Bytes::from_slice(
        env,
        &env.ledger().network_id().to_array(),
    ));
    msg.append(&strkey_bytes(&env.current_contract_address()));
    msg.append(&Bytes::from_slice(env, &action.to_be_bytes()));
    msg.append(&Bytes::from_slice(env, &nonce.to_be_bytes()));
    msg.append(payload);
    msg
}

fn verify_mldsa(env: &Env, action: u32, payload: &Bytes, sig: &BytesN<2420>) {
    let pk: BytesN<1312> = env
        .storage()
        .instance()
        .get(&DataKey::MldsaPk)
        .unwrap_or_else(|| panic!("mldsa"));
    let nonce = read_u64(env, &DataKey::Nonce);
    let msg = wallet_message(env, action, nonce, payload);
    env.crypto()
        .ml_dsa_44_verify(&pk, &msg, sig, &Bytes::from_slice(env, CONTEXT));
    let next = nonce.checked_add(1).unwrap_or_else(|| panic!("nonce"));
    env.storage().instance().set(&DataKey::Nonce, &next);
}

fn verify_passkey_raw(env: &Env, action: u32, payload: &Bytes, sig: &BytesN<64>) {
    let pk: BytesN<65> = env
        .storage()
        .instance()
        .get(&DataKey::PasskeyPk)
        .unwrap_or_else(|| panic!("passkey"));
    let nonce = read_u64(env, &DataKey::PasskeyNonce);
    let msg = wallet_message(env, action, nonce, payload);
    let digest = env.crypto().sha256(&msg);
    env.crypto().secp256r1_verify(&pk, &digest, sig);
    let next = nonce.checked_add(1).unwrap_or_else(|| panic!("nonce"));
    env.storage().instance().set(&DataKey::PasskeyNonce, &next);
}

fn verify_passkey_webauthn(
    env: &Env,
    action: u32,
    payload: &Bytes,
    auth_data: &Bytes,
    client_data_json: &Bytes,
    sig: &BytesN<64>,
) {
    let pk: BytesN<65> = env
        .storage()
        .instance()
        .get(&DataKey::PasskeyPk)
        .unwrap_or_else(|| panic!("passkey"));
    let nonce = read_u64(env, &DataKey::PasskeyNonce);
    let msg = wallet_message(env, action, nonce, payload);
    let challenge = env.crypto().sha256(&msg).to_array();
    if !verify_webauthn_challenge(env, &pk, &challenge, auth_data, client_data_json, sig) {
        panic!("webauthn");
    }
    let next = nonce.checked_add(1).unwrap_or_else(|| panic!("nonce"));
    env.storage().instance().set(&DataKey::PasskeyNonce, &next);
}

fn verify_webauthn_challenge(
    env: &Env,
    pk: &BytesN<65>,
    challenge_raw: &[u8; 32],
    auth_data: &Bytes,
    client_data_json: &Bytes,
    sig: &BytesN<64>,
) -> bool {
    if auth_data.len() < 37 || client_data_json.len() == 0 || client_data_json.len() > 1024 {
        return false;
    }
    if (auth_data.get(32).unwrap() & 0x01) == 0 {
        return false;
    }
    let challenge_b64 = base64url_32(challenge_raw);
    let mut cdj_buf = [0u8; 1024];
    let cdj_len = client_data_json.len() as usize;
    client_data_json.copy_into_slice(&mut cdj_buf[..cdj_len]);
    let cdj = &cdj_buf[..cdj_len];
    if !contains_bytes(cdj, b"\"type\":\"webauthn.get\"") {
        return false;
    }
    let mut needle = [0u8; 13 + 43 + 1];
    needle[..13].copy_from_slice(b"\"challenge\":\"");
    needle[13..56].copy_from_slice(&challenge_b64);
    needle[56] = b'"';
    if !contains_bytes(cdj, &needle) {
        return false;
    }
    let client_hash = env.crypto().sha256(client_data_json).to_array();
    let mut signed = auth_data.clone();
    signed.append(&Bytes::from_slice(env, &client_hash));
    let digest = env.crypto().sha256(&signed);
    env.crypto().secp256r1_verify(pk, &digest, sig);
    true
}

fn send_payload(env: &Env, asset: u32, amount: i128, to: &Address) -> Bytes {
    if asset == 0 || asset > 2 + MAX_EXTRA_ASSETS {
        panic!("asset");
    }
    if amount <= 0 {
        panic!("amount");
    }
    let mut out = Bytes::new(env);
    out.append(&Bytes::from_slice(env, &[asset as u8]));
    out.append(&Bytes::from_slice(env, &amount.to_be_bytes()));
    out.append(&strkey_bytes(to));
    out
}

fn budget_epoch(now: u32, start: u32, window: u32) -> u32 {
    if window == 0 {
        return 0;
    }
    now.saturating_sub(start) / window
}

fn next_budget_ledger(now: u32, start: u32, window: u32) -> u32 {
    let next = budget_epoch(now, start, window).saturating_add(1);
    start.saturating_add(next.saturating_mul(window))
}

fn allowance_spent(env: &Env, now: u32) -> i128 {
    let ep = budget_epoch(
        now,
        read_u32(env, &DataKey::BudgetStart),
        read_u32(env, &DataKey::BudgetLedgers),
    );
    if read_u32(env, &DataKey::SpentEpoch) != ep {
        0
    } else {
        read_i128(env, &DataKey::Spent)
    }
}

fn take_allowance(env: &Env, amount: i128) {
    if amount <= 0 {
        panic!("amount");
    }
    let now = env.ledger().sequence();
    let limit = read_i128(env, &DataKey::DailyLimit);
    let next = allowance_spent(env, now)
        .checked_add(amount)
        .unwrap_or_else(|| panic!("overflow"));
    if next > limit {
        panic!("limit");
    }
    let ep = budget_epoch(
        now,
        read_u32(env, &DataKey::BudgetStart),
        read_u32(env, &DataKey::BudgetLedgers),
    );
    let store = env.storage().instance();
    store.set(&DataKey::Spent, &next);
    store.set(&DataKey::SpentEpoch, &ep);
}

fn current_phase(env: &Env, now: u32) -> u32 {
    if read_mode(env) == MODE_STANDARD {
        return PHASE_ACTIVE;
    }
    let generation = read_u32(env, &DataKey::Generation);
    if read_u32(env, &DataKey::ClaimGen) == generation
        && read_u32(env, &DataKey::FirstClaim) != 0
    {
        return PHASE_STREAMING;
    }
    let last = read_u32(env, &DataKey::LastCheckin);
    let active_end = last.saturating_add(read_u32(env, &DataKey::Period));
    let veto_end = active_end.saturating_add(read_u32(env, &DataKey::VetoLedgers));
    if now <= active_end {
        PHASE_ACTIVE
    } else if now < veto_end {
        PHASE_VETO
    } else {
        PHASE_CLAIMABLE
    }
}

fn drip_pay(share: i128, elapsed: u32, window: u32, already: i128) -> i128 {
    if window == 0 || share < 0 || already < 0 || already > share {
        panic!("drip");
    }
    let e = if elapsed > window { window } else { elapsed };
    let vested = if e == window {
        share
    } else {
        share
            .checked_mul(i128::from(e))
            .unwrap_or_else(|| panic!("overflow"))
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
    body.append(&Bytes::from_slice(env, LEAF_DOM));
    body.append(&strkey_bytes(heir));
    body.append(&Bytes::from_slice(env, &share_bps.to_be_bytes()));
    let mut node: BytesN<32> = env.crypto().sha256(&body).into();
    let mut i = 0u32;
    while i < count {
        let sib = siblings.get(i).unwrap();
        let on_right = ((sides >> i) & 1) == 1;
        let mut p = Bytes::new(env);
        p.append(&Bytes::from_slice(env, NODE_DOM));
        if on_right {
            p.append(&Bytes::from_slice(env, &sib.to_array()));
            p.append(&Bytes::from_slice(env, &node.to_array()));
        } else {
            p.append(&Bytes::from_slice(env, &node.to_array()));
            p.append(&Bytes::from_slice(env, &sib.to_array()));
        }
        node = env.crypto().sha256(&p).into();
        i += 1;
    }
    if node != root {
        panic!("proof");
    }
}

fn contains_bytes(haystack: &[u8], needle: &[u8]) -> bool {
    if needle.is_empty() || needle.len() > haystack.len() {
        return false;
    }
    let mut i = 0;
    let end = haystack.len() - needle.len();
    while i <= end {
        let mut j = 0;
        while j < needle.len() && haystack[i + j] == needle[j] {
            j += 1;
        }
        if j == needle.len() {
            return true;
        }
        i += 1;
    }
    false
}

fn base64url_32(input: &[u8; 32]) -> [u8; 43] {
    const TBL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = [0u8; 43];
    let mut i = 0;
    let mut o = 0;
    while i < 30 {
        let b0 = input[i] as usize;
        let b1 = input[i + 1] as usize;
        let b2 = input[i + 2] as usize;
        out[o] = TBL[b0 >> 2];
        out[o + 1] = TBL[((b0 & 0x03) << 4) | (b1 >> 4)];
        out[o + 2] = TBL[((b1 & 0x0f) << 2) | (b2 >> 6)];
        out[o + 3] = TBL[b2 & 0x3f];
        i += 3;
        o += 4;
    }
    let b0 = input[30] as usize;
    let b1 = input[31] as usize;
    out[40] = TBL[b0 >> 2];
    out[41] = TBL[((b0 & 0x03) << 4) | (b1 >> 4)];
    out[42] = TBL[(b1 & 0x0f) << 2];
    out
}

fn bps_of(amount: i128, share_bps: u32) -> i128 {
    amount
        .checked_mul(i128::from(share_bps))
        .unwrap_or_else(|| panic!("overflow"))
        / BPS_DENOM
}

fn asset_id(env: &Env, asset: u32) -> Address {
    match asset {
        ASSET_PRIMARY => env.storage().instance().get(&DataKey::PrimaryToken).unwrap(),
        ASSET_XLM => env.storage().instance().get(&DataKey::XlmToken).unwrap(),
        n if n >= 3 => {
            let extra = read_extra_assets(env);
            let idx = n - 3;
            if idx >= extra.len() {
                panic!("asset");
            }
            extra.get(idx).unwrap()
        }
        _ => panic!("asset"),
    }
}

fn token_balance(env: &Env, asset: u32) -> i128 {
    token::TokenClient::new(env, &asset_id(env, asset)).balance(&env.current_contract_address())
}

fn push(env: &Env, asset: u32, to: &Address, amount: i128) {
    if amount <= 0 {
        panic!("amount");
    }
    token::TokenClient::new(env, &asset_id(env, asset)).transfer(
        &env.current_contract_address(),
        to,
        &amount,
    );
}

fn strkey_bytes(addr: &Address) -> Bytes {
    let s: String = addr.to_string();
    s.to_bytes()
}

fn bump(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn require_init(env: &Env) {
    if !env.storage().instance().has(&DataKey::Owner) {
        panic!("init");
    }
}

fn require_shield(env: &Env) {
    if read_mode(env) != MODE_SHIELD {
        panic!("shield_off");
    }
}

fn require_not_frozen(env: &Env) {
    if is_frozen(env) {
        panic!("frozen");
    }
}

fn only_active(env: &Env) {
    if current_phase(env, env.ledger().sequence()) != PHASE_ACTIVE {
        panic!("phase");
    }
}

fn only_owner_window(env: &Env) {
    let ph = current_phase(env, env.ledger().sequence());
    if ph != PHASE_ACTIVE && ph != PHASE_VETO {
        panic!("phase");
    }
}

fn read_owner(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Owner).unwrap()
}

fn read_mode(env: &Env) -> u32 {
    env.storage().instance().get(&DataKey::Mode).unwrap()
}

fn is_frozen(env: &Env) -> bool {
    env.storage().instance().get(&DataKey::Frozen).unwrap_or(false)
}

fn read_root(env: &Env) -> BytesN<32> {
    env.storage().instance().get(&DataKey::HeirRoot).unwrap()
}

fn read_extra_assets(env: &Env) -> Vec<Address> {
    env.storage()
        .instance()
        .get(&DataKey::ExtraAssets)
        .unwrap_or_else(|| Vec::new(env))
}

fn read_extra_snapshots(env: &Env) -> Vec<i128> {
    env.storage()
        .instance()
        .get(&DataKey::ExtraSnapshots)
        .unwrap_or_else(|| Vec::new(env))
}

fn read_u32(env: &Env, k: &DataKey) -> u32 {
    env.storage().instance().get(k).unwrap()
}

fn read_u64(env: &Env, k: &DataKey) -> u64 {
    env.storage().instance().get(k).unwrap()
}

fn read_i128(env: &Env, k: &DataKey) -> i128 {
    env.storage().instance().get(k).unwrap()
}

#[cfg(test)]
mod test;
