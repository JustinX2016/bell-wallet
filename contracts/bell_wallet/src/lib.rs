//! Bell Wallet v2.0.0 — Consumer Post-Quantum Smart Wallet on Stellar Protocol 30.
//!
//! * Track A (Consumer UX & Anti-Phishing):
//!   - Dual Mode: `MODE_STANDARD (0)` zero-friction everyday wallet <-> `MODE_SHIELD (1)`
//!     post-quantum vault (`ML-DSA-44`, CAP-87) with fixed-window daily spending limits.
//!   - Gasless WebAuthn Passkey spending (`send_passkey_webauthn` / `send_passkey_raw`) with
//!     automatic Passive Check-In (never resets daily spent budget!).
//!   - On-chain Trusted Contacts (`set_trusted_contact`) & `untrusted_limit` cap preventing
//!     clipboard-hijack / phishing drains to brand-new addresses.
//! * Track B (Next-Gen Security & Social Recovery):
//!   - Dual-Path Fast Full-Exit:
//!       Path A (`instant_exit_all` / `instant_exit_all_webauthn`): ~5s 1-ledger 2FA sweep of
//!       100% of ALL tokens (automatically unwinding deployed yield first!).
//!       Path B (`request_fast_exit` -> cooldown + Watchdog alert -> `execute_fast_exit`).
//!   - Institutional / Social Recovery (`2-of-3` up to `5` `ML-DSA-44` guardians) via
//!     `propose_recovery` -> `approve_recovery` -> `execute_recovery` (1 PQ sig/TX,
//!     duplicate-guardian bitmask, mandatory `rotation_timelock`, plus `ACT_ROTATE_OWNER`).
//!   - Duress Mode (`duress_lock`) & 1-Tap `panic_freeze`: instantly freezes all spending,
//!     sub-cards, fast-exits, and CAP-46 `__check_auth`, and emits `DuressAlert` for Watchdog.
//! * Track C (Family / AI Agent Sub-Cards, Auto-Yield & Private Inheritance):
//!   - Sub-Cards (`set_subcard`, `subcard_pay`, `revoke_subcard`) for Family or AI Agents
//!     (`x402` / `MPP`) with per-card fixed-window budgets, merchant whitelists & kill-switch.
//!   - Auto-Yield RWA Adapter (`set_yield_adapter`, `yield_deposit`, `yield_recall`) with
//!     permissionless unwind in `Claimable` phase AND automatic unwind during Fast Full-Exit.
//!   - Private SHA-256 Merkle Inheritance across up to 6 SEP-41 tokens + `abort_inheritance`.

#![cfg_attr(not(test), no_std)]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface, ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::Hash,
    token, vec, Address, Bytes, BytesN, Env, IntoVal, String, Symbol, TryFromVal, Vec,
};

pub const CONTEXT: &[u8] = b"bell-wallet-v2";
pub const LEAF_DOM: &[u8] = b"bell-heir-v1";
pub const NODE_DOM: &[u8] = b"bell-node-v1";
pub const DAY_LEDGERS: u32 = 17_280;
pub const MIN_EXIT_COOLDOWN: u32 = 17_280;
/// v4.0.1: hard floor for guardian rotation timelock (~24h at 5s ledgers).
pub const MIN_ROTATION_TIMELOCK: u32 = 17_280;
/// v4.0.1: fixed Relying Party binding for on-chain WebAuthn assertions.
pub const WEBAUTHN_RP_ID: &[u8] = b"bell.astroteam.site";
pub const WEBAUTHN_ORIGIN_SNIPPET: &[u8] = b"\"origin\":\"https://bell.astroteam.site\"";
pub const TTL_THRESHOLD: u32 = 30 * DAY_LEDGERS;
pub const TTL_EXTEND_TO: u32 = 120 * DAY_LEDGERS;
pub const BPS_DENOM: i128 = 10_000;

pub const MODE_STANDARD: u32 = 0;
pub const MODE_SHIELD: u32 = 1;

pub const PASSKEY_POLICY_OPTIONAL: u32 = 0;
pub const PASSKEY_POLICY_REQUIRED_2FA: u32 = 1;

pub const PHASE_ACTIVE: u32 = 0;
pub const PHASE_VETO: u32 = 1;
pub const PHASE_CLAIMABLE: u32 = 2;
pub const PHASE_STREAMING: u32 = 3;

pub const ASSET_PRIMARY: u32 = 1;
pub const ASSET_XLM: u32 = 2;
const MAX_EXTRA_ASSETS: u32 = 4;
const MAX_PROOF: u32 = 8;
const MAX_GUARDIANS: u32 = 5;
const MAX_SUBCARD_MERCHANTS: u32 = 8;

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
pub const ACT_SET_SUBCARD: u32 = 12;
pub const ACT_SET_YIELD: u32 = 13;
pub const ACT_YIELD_DEPOSIT: u32 = 14;
pub const ACT_ROTATE_OWNER: u32 = 15;
pub const ACT_SET_GUARDIANS: u32 = 16;
pub const ACT_APPROVE_REC: u32 = 17;
pub const ACT_SET_TRUSTED: u32 = 18;
pub const ACT_SET_UNTRUSTED_CAP: u32 = 19;

pub const ACT_PASSKEY_CHECKIN: u32 = 20;
pub const ACT_PASSKEY_SEND: u32 = 21;
pub const ACT_PASSKEY_EXIT: u32 = 22;
pub const ACT_SET_ASSET_LIMIT: u32 = 23;
pub const ACT_SET_PASSKEY_POLICY: u32 = 24;

#[contract]
pub struct BellWallet;

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Owner,
    Mode,
    Frozen,
    Duress,
    MldsaPk,
    Guardians,
    Threshold,
    RotationTimelock,
    NextProposalId,
    Proposal(u64),
    PasskeyPk,
    Nonce,
    PasskeyNonce,
    PrimaryToken,
    XlmToken,
    ExtraAssets,
    DailyLimit,
    UntrustedLimit,
    AssetDailyLimit(u32),
    AssetUntrustedLimit(u32),
    AssetSpent(u32),
    AssetWindowStart(u32),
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
    Trusted(Address),
    TrustedCount,
    SubCard(Address),
    YieldAdapter,
    YieldDeployed,
    YieldAsset,
    // --- v4.0.1 hardening ---
    GuardianEpoch,
    UntrustedSpent(u32),
    UntrustedWindowStart(u32),
    SubCardAssetSpent(Address, u32),
    SubCardAssetStart(Address, u32),
    // --- v4.3.0 on-chain passkey policy ---
    PasskeyPolicy,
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
    MultisigRequired = 7,
    PasskeyNotSet = 8,
    InvalidWebAuthn = 9,
    UnauthorizedTransfer = 10,
    StaleProposal = 11,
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
pub struct RecoveryProposal {
    pub id: u64,
    pub action: u32,
    pub payload: Bytes,
    pub approvals: u32,
    pub approval_count: u32,
    pub execute_after: u32,
    pub executed: bool,
    /// v4.0.1: guardian set generation this proposal was created under (stale proposals are dead).
    pub guardian_epoch: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SubCard {
    pub limit: i128,
    pub window_ledgers: u32,
    pub start_ledger: u32,
    pub spent: i128,
    pub spent_epoch: u32,
    pub allowed_recipients: Vec<Address>,
    pub enabled: bool,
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
pub struct AssetLimitInfo {
    pub daily_limit: i128,
    pub untrusted_limit: i128,
    pub spent: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WalletStatus {
    pub mode: u32,
    pub frozen: bool,
    pub duress: bool,
    pub phase: u32,
    pub ledger: u32,
    pub last_checkin: u32,
    pub period: u32,
    pub veto_ledgers: u32,
    pub drip_ledgers: u32,
    pub exit_cooldown: u32,
    pub daily_limit: i128,
    pub untrusted_limit: i128,
    pub spent: i128,
    pub budget_ledgers: u32,
    pub budget_resets_at: u32,
    pub nonce: u64,
    pub passkey_enabled: bool,
    pub passkey_nonce: u64,
    pub passkey_policy: u32,
    pub threshold: u32,
    pub guardian_count: u32,
    pub rotation_timelock: u32,
    pub next_proposal_id: u64,
    pub balance_primary: i128,
    pub balance_xlm: i128,
    pub extra_asset_count: u32,
    pub yield_adapter_set: bool,
    pub yield_deployed: i128,
    pub trusted_count: u32,
    pub pending_exit: bool,
    pub pending_exit_after: u32,
    pub claimed_bps: u32,
    pub generation: u32,
    pub heir_root: BytesN<32>,
    pub mldsa_pk_hash: BytesN<32>,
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

#[contractevent(topics = ["duress"], data_format = "single-value")]
#[derive(Clone)]
struct DuressAlert {
    ledger: u32,
}

#[contractevent(topics = ["sent"], data_format = "vec")]
#[derive(Clone)]
struct SentEvent {
    to: Address,
    asset: u32,
    amount: i128,
    channel: u32,
}

#[contractevent(topics = ["checked_in"], data_format = "vec")]
#[derive(Clone)]
struct CheckedInEvent {
    ledger: u32,
    channel: u32,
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
    path: u32,
    swept_primary: i128,
    swept_xlm: i128,
}

#[contractevent(topics = ["subcard_paid"], data_format = "vec")]
#[derive(Clone)]
struct SubCardPaid {
    holder: Address,
    to: Address,
    asset: u32,
    amount: i128,
}

#[contractevent(topics = ["yield_moved"], data_format = "vec")]
#[derive(Clone)]
struct YieldMoved {
    adapter: Address,
    asset: u32,
    amount: i128,
    direction: u32,
}

#[contractevent(topics = ["rec_prop"], data_format = "vec")]
#[derive(Clone)]
struct RecoveryProposed {
    id: u64,
    action: u32,
    key_index: u32,
    execute_after: u32,
}

#[contractevent(topics = ["rec_exec"], data_format = "vec")]
#[derive(Clone)]
struct RecoveryExecuted {
    id: u64,
    action: u32,
}

#[contractimpl]
impl BellWallet {
    /// Initialize as a zero-friction Standard Stellar Smart Wallet (`MODE_STANDARD`).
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
        store.set(&DataKey::Duress, &false);
        store.set(&DataKey::Threshold, &1u32);
        store.set(&DataKey::GuardianEpoch, &1u32);
        store.set(&DataKey::RotationTimelock, &MIN_ROTATION_TIMELOCK);
        store.set(&DataKey::NextProposalId, &1u64);
        store.set(&DataKey::Nonce, &0u64);
        store.set(&DataKey::PasskeyNonce, &0u64);
        store.set(&DataKey::PasskeyPolicy, &PASSKEY_POLICY_OPTIONAL);
        store.set(&DataKey::PrimaryToken, &primary_token);
        store.set(&DataKey::XlmToken, &xlm_token);
        store.set(&DataKey::ExtraAssets, &Vec::<Address>::new(&env));
        store.set(&DataKey::DailyLimit, &0i128);
        store.set(&DataKey::UntrustedLimit, &0i128);
        store.set(&DataKey::TrustedCount, &0u32);
        store.set(&DataKey::BudgetStart, &now);
        store.set(&DataKey::BudgetLedgers, &DAY_LEDGERS);
        store.set(&DataKey::Spent, &0i128);
        store.set(&DataKey::SpentEpoch, &0u32);
        store.set(&DataKey::LastCheckin, &now);
        store.set(&DataKey::Period, &(90 * DAY_LEDGERS));
        store.set(&DataKey::VetoLedgers, &(14 * DAY_LEDGERS));
        store.set(&DataKey::DripLedgers, &(90 * DAY_LEDGERS));
        store.set(&DataKey::ExitCooldown, &MIN_EXIT_COOLDOWN);
        store.set(&DataKey::HeirRoot, &BytesN::<32>::from_array(&env, &[0u8; 32]));
        store.set(&DataKey::ClaimedBps, &0u32);
        store.set(&DataKey::SnapshotPrimary, &0i128);
        store.set(&DataKey::SnapshotXlm, &0i128);
        store.set(&DataKey::ExtraSnapshots, &Vec::<i128>::new(&env));
        store.set(&DataKey::FirstClaim, &0u32);
        store.set(&DataKey::ClaimGen, &0u32);
        store.set(&DataKey::Generation, &1u32);
        store.set(&DataKey::YieldDeployed, &0i128);
        bump(&env);
        ShieldMode {
            mode: MODE_STANDARD,
        }
        .publish(&env);
    }

    /// 1-TX Atomic Initialization + Quantum Shield (`MODE_SHIELD`) + Anti-Phishing Cap.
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
        if env.storage().instance().has(&DataKey::Owner) {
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
        store.set(&DataKey::Owner, &owner);
        store.set(&DataKey::Mode, &MODE_SHIELD);
        store.set(&DataKey::Frozen, &false);
        store.set(&DataKey::Duress, &false);
        store.set(&DataKey::MldsaPk, &mldsa_pk);
        store.set(&DataKey::Guardians, &guardians);
        store.set(&DataKey::Threshold, &1u32);
        store.set(&DataKey::GuardianEpoch, &1u32);
        store.set(&DataKey::RotationTimelock, &MIN_ROTATION_TIMELOCK);
        store.set(&DataKey::NextProposalId, &1u64);
        store.set(&DataKey::Nonce, &0u64);
        store.set(&DataKey::PasskeyNonce, &0u64);
        store.set(&DataKey::PasskeyPolicy, &PASSKEY_POLICY_OPTIONAL);
        store.set(&DataKey::PrimaryToken, &token_primary);
        store.set(&DataKey::XlmToken, &token_xlm);
        store.set(&DataKey::ExtraAssets, &Vec::<Address>::new(&env));
        store.set(&DataKey::DailyLimit, &daily_limit);
        store.set(&DataKey::UntrustedLimit, &untrusted_limit);
        store.set(&DataKey::AssetDailyLimit(ASSET_XLM), &daily_limit);
        store.set(&DataKey::AssetUntrustedLimit(ASSET_XLM), &untrusted_limit);
        store.set(&DataKey::AssetSpent(ASSET_XLM), &0i128);
        store.set(&DataKey::AssetWindowStart(ASSET_XLM), &now);
        store.set(&DataKey::TrustedCount, &0u32);
        store.set(&DataKey::BudgetStart, &now);
        store.set(&DataKey::BudgetLedgers, &window_ledgers);
        store.set(&DataKey::Spent, &0i128);
        store.set(&DataKey::SpentEpoch, &0u32);
        store.set(&DataKey::LastCheckin, &now);
        store.set(&DataKey::Period, &(90 * DAY_LEDGERS));
        store.set(&DataKey::VetoLedgers, &(14 * DAY_LEDGERS));
        store.set(&DataKey::DripLedgers, &(90 * DAY_LEDGERS));
        store.set(&DataKey::ExitCooldown, &exit_cooldown);
        store.set(&DataKey::HeirRoot, &BytesN::<32>::from_array(&env, &[0u8; 32]));
        store.set(&DataKey::ClaimedBps, &0u32);
        store.set(&DataKey::SnapshotPrimary, &0i128);
        store.set(&DataKey::SnapshotXlm, &0i128);
        store.set(&DataKey::ExtraSnapshots, &Vec::<i128>::new(&env));
        store.set(&DataKey::FirstClaim, &0u32);
        store.set(&DataKey::ClaimGen, &0u32);
        store.set(&DataKey::Generation, &1u32);
        store.set(&DataKey::YieldDeployed, &0i128);
        bump(&env);
        ShieldMode { mode: MODE_SHIELD }.publish(&env);
    }

    /// Upgrade from Standard Wallet to Post-Quantum Shield (`MODE_SHIELD`) in 1 TX.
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
        store.set(&DataKey::Threshold, &1u32);
        store.set(&DataKey::GuardianEpoch, &1u32);
        store.set(&DataKey::RotationTimelock, &MIN_ROTATION_TIMELOCK);
        store.set(&DataKey::Mode, &MODE_SHIELD);
        store.set(&DataKey::DailyLimit, &daily_limit);
        store.set(&DataKey::AssetDailyLimit(ASSET_XLM), &daily_limit);
        let ucap = asset_untrusted_limit(&env, ASSET_XLM);
        if ucap > daily_limit {
            store.set(&DataKey::UntrustedLimit, &daily_limit);
            store.set(&DataKey::AssetUntrustedLimit(ASSET_XLM), &daily_limit);
        }
        store.set(&DataKey::AssetSpent(ASSET_XLM), &0i128);
        store.set(&DataKey::AssetWindowStart(ASSET_XLM), &now);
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

    pub fn disable_pq_shield(env: Env, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        read_owner(&env).require_auth();
        require_not_frozen(&env);
        only_active(&env);
        authorize_guardian(&env, 0, ACT_DISABLE_SHIELD, &Bytes::new(&env), &sig_mldsa);
        do_disable_shield(&env);
    }

    pub fn extend(env: Env) {
        require_init(&env);
        bump(&env);
    }

    pub fn extend_heir(env: Env, heir: Address) {
        require_init(&env);
        let key = DataKey::Heir(heir.clone());
        if !env.storage().persistent().has(&key) {
            panic!("heir");
        }
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        let ek = DataKey::HeirExtra(heir);
        if env.storage().persistent().has(&ek) {
            env.storage()
                .persistent()
                .extend_ttl(&ek, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn status(env: Env) -> WalletStatus {
        require_init(&env);
        let now = env.ledger().sequence();
        let pending: Option<PendingExit> = env.storage().instance().get(&DataKey::PendingExit);
        let (pending_exit, pending_exit_after) = match pending {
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
            passkey_enabled: env.storage().instance().has(&DataKey::PasskeyPk),
            passkey_nonce: read_u64(&env, &DataKey::PasskeyNonce),
            passkey_policy: read_u32_or(&env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL),
            threshold: read_u32(&env, &DataKey::Threshold),
            guardian_count: guardians.len(),
            rotation_timelock: read_u32(&env, &DataKey::RotationTimelock),
            next_proposal_id: read_u64(&env, &DataKey::NextProposalId),
            balance_primary: token_balance(&env, ASSET_PRIMARY),
            balance_xlm: token_balance(&env, ASSET_XLM),
            extra_asset_count: read_extra_assets(&env).len(),
            yield_adapter_set: env.storage().instance().has(&DataKey::YieldAdapter),
            yield_deployed: read_i128_or(&env, &DataKey::YieldDeployed, 0),
            trusted_count: read_u32_or(&env, &DataKey::TrustedCount, 0),
            pending_exit,
            pending_exit_after,
            claimed_bps: read_u32(&env, &DataKey::ClaimedBps),
            generation: read_u32(&env, &DataKey::Generation),
            heir_root: read_root(&env),
            mldsa_pk_hash,
            owner: read_owner(&env),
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

    pub fn get_proposal(env: Env, id: u64) -> Option<RecoveryProposal> {
        require_init(&env);
        env.storage().persistent().get(&DataKey::Proposal(id))
    }

    pub fn get_subcard(env: Env, holder: Address) -> Option<SubCard> {
        require_init(&env);
        env.storage().persistent().get(&DataKey::SubCard(holder))
    }

    pub fn get_yield_adapter(env: Env) -> Option<Address> {
        require_init(&env);
        env.storage().instance().get(&DataKey::YieldAdapter)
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
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_owner_window(&env);
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            authorize_guardian(&env, 0, ACT_ADD_ASSET, &strkey_bytes(&token_addr), &sig);
        } else {
            read_owner(&env).require_auth();
        }
        apply_add_asset(&env, token_addr);
        bump(&env);
    }

    pub fn set_passkey(env: Env, pk: BytesN<65>, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_owner_window(&env);
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            authorize_guardian(
                &env,
                0,
                ACT_SET_PASSKEY,
                &Bytes::from_slice(&env, &pk.to_array()),
                &sig,
            );
        } else {
            read_owner(&env).require_auth();
        }
        apply_passkey(&env, pk);
        bump(&env);
    }

    /// v4.3.0: Configure on-chain passkey policy (`0 = optional`, `1 = required 2FA`).
    /// When `1`, owner-only `send()` and `send_passkey_raw()` revert; use `send_2fa()` (or emergency
    /// `send_pq` / `instant_exit_all` / recovery escape hatches).
    pub fn set_passkey_policy(env: Env, policy: u32, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        if policy > PASSKEY_POLICY_REQUIRED_2FA {
            panic!("config");
        }
        if policy == PASSKEY_POLICY_REQUIRED_2FA
            && !env.storage().instance().has(&DataKey::PasskeyPk)
        {
            panic!("passkey");
        }
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_owner_window(&env);
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            authorize_guardian(
                &env,
                0,
                ACT_SET_PASSKEY_POLICY,
                &Bytes::from_slice(&env, &policy.to_be_bytes()),
                &sig,
            );
        } else {
            read_owner(&env).require_auth();
        }
        env.storage()
            .instance()
            .set(&DataKey::PasskeyPolicy, &policy);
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
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_owner_window(&env);
            let mut p = strkey_bytes(&contact);
            p.append(&Bytes::from_slice(&env, &[if trusted { 1 } else { 0 }]));
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            authorize_guardian(&env, 0, ACT_SET_TRUSTED, &p, &sig);
        } else {
            read_owner(&env).require_auth();
        }
        apply_trusted_contact(&env, contact, trusted);
        bump(&env);
    }

    /// Cap single-transaction sends to unknown/untrusted addresses (0 disables cap).
    pub fn set_untrusted_limit(env: Env, limit: i128, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        only_owner_window(&env);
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
        let store = env.storage().instance();
        store.set(&DataKey::UntrustedLimit, &limit);
        store.set(&DataKey::AssetUntrustedLimit(ASSET_XLM), &limit);
        bump(&env);
    }

    /// Configure per-asset daily spending limit and untrusted-recipient cap (ML-DSA-44 authorized).
    /// Payload = `u32be(asset) || i128be(daily_limit) || i128be(untrusted_limit)`.
    pub fn set_asset_limit(
        env: Env,
        asset: u32,
        daily_limit: i128,
        untrusted_limit: i128,
        sig_mldsa: BytesN<2420>,
    ) {
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        only_owner_window(&env);
        let _ = asset_id(&env, asset);
        if daily_limit < 0 || untrusted_limit < 0 || untrusted_limit > daily_limit {
            panic!("config");
        }
        let mut payload = Bytes::new(&env);
        payload.append(&Bytes::from_slice(&env, &asset.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &daily_limit.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &untrusted_limit.to_be_bytes()));
        authorize_guardian(&env, 0, ACT_SET_ASSET_LIMIT, &payload, &sig_mldsa);
        let store = env.storage().instance();
        store.set(&DataKey::AssetDailyLimit(asset), &daily_limit);
        store.set(&DataKey::AssetUntrustedLimit(asset), &untrusted_limit);
        if asset == ASSET_XLM {
            store.set(&DataKey::DailyLimit, &daily_limit);
            store.set(&DataKey::UntrustedLimit, &untrusted_limit);
        }
        bump(&env);
    }

    // ---------- Everyday Sending + Passive Check-In ----------

    pub fn send(env: Env, to: Address, asset: u32, amount: i128) {
        require_init(&env);
        read_owner(&env).require_auth();
        require_not_frozen(&env);
        if read_u32_or(&env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL)
            == PASSKEY_POLICY_REQUIRED_2FA
        {
            panic!("passkey_required");
        }
        if read_mode(&env) == MODE_SHIELD {
            only_active(&env);
            enforce_untrusted_cap(&env, asset, &to, amount);
            take_allowance(&env, asset, amount);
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

    pub fn send_passkey_raw(env: Env, to: Address, asset: u32, amount: i128, sig: BytesN<64>) {
        require_init(&env);
        require_not_frozen(&env);
        if read_u32_or(&env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL)
            == PASSKEY_POLICY_REQUIRED_2FA
        {
            panic!("webauthn_required");
        }
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_active(&env);
            enforce_untrusted_cap(&env, asset, &to, amount);
        }
        let payload = send_payload(&env, asset, amount, &to);
        verify_passkey_raw(&env, ACT_PASSKEY_SEND, &payload, &sig);
        if read_mode(&env) == MODE_SHIELD {
            take_allowance(&env, asset, amount);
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
        // v4.3.1: when the wallet has opted into REQUIRED_2FA, a passkey-only (0-gas) spend would
        // silently drop the owner factor. Force the dual-factor `send_2fa` path instead.
        if read_u32_or(&env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL)
            == PASSKEY_POLICY_REQUIRED_2FA
        {
            panic!("use_send_2fa");
        }
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_active(&env);
            enforce_untrusted_cap(&env, asset, &to, amount);
        }
        let payload = send_payload(&env, asset, amount, &to);
        verify_passkey_webauthn(
            &env,
            ACT_PASSKEY_SEND,
            &payload,
            &auth_data,
            &client_data_json,
            &sig,
        );
        if read_mode(&env) == MODE_SHIELD {
            take_allowance(&env, asset, amount);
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

    /// v4.3.0: Dual-factor send requiring Owner Ed25519 signature AND RP-pinned WebAuthn P-256 assertion.
    pub fn send_2fa(
        env: Env,
        to: Address,
        asset: u32,
        amount: i128,
        auth_data: Bytes,
        client_data_json: Bytes,
        sig: BytesN<64>,
    ) {
        require_init(&env);
        read_owner(&env).require_auth();
        require_not_frozen(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_active(&env);
            enforce_untrusted_cap(&env, asset, &to, amount);
        }
        let payload = send_payload(&env, asset, amount, &to);
        verify_passkey_webauthn(
            &env,
            ACT_PASSKEY_SEND,
            &payload,
            &auth_data,
            &client_data_json,
            &sig,
        );
        if read_mode(&env) == MODE_SHIELD {
            take_allowance(&env, asset, amount);
        }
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

    pub fn check_in(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        do_check_in(&env, 0);
    }

    pub fn check_in_passkey(env: Env, sig: BytesN<64>) {
        require_init(&env);
        require_not_frozen(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
        }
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
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        require_not_frozen(&env);
        only_active(&env);
        let payload = send_payload(&env, asset, amount, &to);
        authorize_guardian(&env, 0, ACT_SEND_PQ, &payload, &sig_mldsa);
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
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        only_owner_window(&env);
        if daily_limit <= 0 || budget_ledgers < DAY_LEDGERS {
            panic!("config");
        }
        let mut payload = Bytes::new(&env);
        payload.append(&Bytes::from_slice(&env, &daily_limit.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &budget_ledgers.to_be_bytes()));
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
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        only_owner_window(&env);
        if period == 0
            || veto_ledgers == 0
            || drip_ledgers == 0
            || exit_cooldown < MIN_EXIT_COOLDOWN
        {
            panic!("config");
        }
        let mut payload = Bytes::new(&env);
        payload.append(&Bytes::from_slice(&env, &period.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &veto_ledgers.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &drip_ledgers.to_be_bytes()));
        payload.append(&Bytes::from_slice(&env, &exit_cooldown.to_be_bytes()));
        authorize_guardian(&env, 0, ACT_SET_SCHEDULE, &payload, &sig_mldsa);
        apply_schedule(&env, period, veto_ledgers, drip_ledgers, exit_cooldown);
        bump(&env);
    }

    pub fn rotate_mldsa(env: Env, new_pk: BytesN<1312>, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        only_owner_window(&env);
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

    /// 1-Tap Emergency Panic Freeze.
    pub fn panic_freeze(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        let store = env.storage().instance();
        store.set(&DataKey::Frozen, &true);
        store.remove(&DataKey::PendingExit);
        bump(&env);
        FrozenEvent { state: 1 }.publish(&env);
    }

    /// Silent Duress Mode lock: freezes all funds, cancels exits, sets `duress=true`
    /// and emits `DuressAlert` so 24/7 Watchdog immediately escalates an emergency alert.
    pub fn duress_lock(env: Env) {
        require_init(&env);
        read_owner(&env).require_auth();
        let now = env.ledger().sequence();
        let store = env.storage().instance();
        store.set(&DataKey::Frozen, &true);
        store.set(&DataKey::Duress, &true);
        store.remove(&DataKey::PendingExit);
        bump(&env);
        FrozenEvent { state: 1 }.publish(&env);
        DuressAlert { ledger: now }.publish(&env);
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

    // ---------- Track B: 2-of-3 Post-Quantum Social Recovery Queue (1 PQ sig/TX) ----------

    pub fn set_guardians(
        env: Env,
        new_keys: Vec<BytesN<1312>>,
        threshold: u32,
        timelock: u32,
        sig_mldsa: BytesN<2420>,
    ) {
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        only_owner_window(&env);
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
        authorize_guardian(&env, key_index, action, &payload, &sig_mldsa);
        let now = env.ledger().sequence();
        let delay = if is_timelocked_action(action) {
            read_u32(&env, &DataKey::RotationTimelock)
        } else {
            0
        };
        let id = read_u64(&env, &DataKey::NextProposalId);
        let next_id = id.checked_add(1).unwrap_or_else(|| panic!("id"));
        env.storage()
            .instance()
            .set(&DataKey::NextProposalId, &next_id);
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
        // v4.0.1: a proposal votes only for the guardian set that existed when it was opened.
        if prop.guardian_epoch != read_u32_or(&env, &DataKey::GuardianEpoch, 0) {
            panic!("stale");
        }
        // Hardened approval binding: proposal_id || action || sha256(payload)
        let mut ap = Bytes::new(&env);
        ap.append(&Bytes::from_slice(&env, &proposal_id.to_be_bytes()));
        ap.append(&Bytes::from_slice(&env, &prop.action.to_be_bytes()));
        ap.append(&Bytes::from_slice(
            &env,
            &env.crypto().sha256(&prop.payload).to_array(),
        ));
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
        // Checks-effects-interactions
        prop.executed = true;
        write_proposal(&env, &prop);

        match prop.action {
            ACT_SEND_PQ => {
                require_not_frozen(&env);
                only_active(&env);
                let (asset, amount, to) = parse_send_payload(&env, &prop.payload);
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
                env.storage().instance().remove(&DataKey::PendingExit);
                let (p, x) = sweep_all_assets(&env, &to);
                ExitExecuted {
                    to,
                    path: 1,
                    swept_primary: p,
                    swept_xlm: x,
                }
                .publish(&env);
            }
            ACT_ROTATE_OWNER => {
                only_owner_window(&env);
                let new_owner = parse_address(&env, &prop.payload);
                env.storage().instance().set(&DataKey::Owner, &new_owner);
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
            _ => panic!("action"),
        }
        bump(&env);
        RecoveryExecuted {
            id: proposal_id,
            action: prop.action,
        }
        .publish(&env);
    }

    // ---------- Track C: Family & AI Agent Sub-Cards (x402 / MPP) ----------

    pub fn set_subcard(
        env: Env,
        holder: Address,
        limit: i128,
        window_ledgers: u32,
        allowed_recipients: Vec<Address>,
        enabled: bool,
        sig_mldsa: Option<BytesN<2420>>,
    ) {
        require_init(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_owner_window(&env);
            let p = subcard_payload(
                &env,
                &holder,
                limit,
                window_ledgers,
                enabled,
                &allowed_recipients,
            );
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            authorize_guardian(&env, 0, ACT_SET_SUBCARD, &p, &sig);
        } else {
            read_owner(&env).require_auth();
        }
        if enabled && (limit <= 0 || window_ledgers == 0 || allowed_recipients.len() > MAX_SUBCARD_MERCHANTS) {
            panic!("config");
        }
        let card = SubCard {
            limit,
            window_ledgers,
            start_ledger: env.ledger().sequence(),
            spent: 0,
            spent_epoch: 0,
            allowed_recipients,
            enabled,
        };
        let key = DataKey::SubCard(holder);
        let ps = env.storage().persistent();
        ps.set(&key, &card);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        bump(&env);
    }

    pub fn revoke_subcard(env: Env, holder: Address) {
        require_init(&env);
        read_owner(&env).require_auth();
        let key = DataKey::SubCard(holder);
        let mut card: SubCard = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| panic!("subcard"));
        card.enabled = false;
        let ps = env.storage().persistent();
        ps.set(&key, &card);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        bump(&env);
    }

    pub fn subcard_pay(env: Env, holder: Address, to: Address, asset: u32, amount: i128) {
        require_init(&env);
        require_not_frozen(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_active(&env);
            enforce_untrusted_cap(&env, asset, &to, amount);
        }
        holder.require_auth();
        if amount <= 0 || asset == 0 || asset > 2 + MAX_EXTRA_ASSETS {
            panic!("amount");
        }
        let key = DataKey::SubCard(holder.clone());
        let mut card: SubCard = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| panic!("subcard"));
        if !card.enabled {
            panic!("subcard");
        }
        if !card.allowed_recipients.is_empty() && !vec_contains(&card.allowed_recipients, &to) {
            panic!("merchant");
        }
        let now = env.ledger().sequence();
        let ep = budget_epoch(now, card.start_ledger, card.window_ledgers);
        // v4.0.1: per-asset sub-card budget (XLM stroops must never be compared to USDC units).
        let akey = DataKey::SubCardAssetSpent(holder.clone(), asset);
        let astart = DataKey::SubCardAssetStart(holder.clone(), asset);
        let ps = env.storage().persistent();
        let saved_ep: u32 = ps.get(&astart).unwrap_or(u32::MAX);
        let prev_asset = if saved_ep == ep {
            ps.get::<_, i128>(&akey).unwrap_or(0)
        } else {
            0
        };
        let next_asset = prev_asset.checked_add(amount).unwrap_or_else(|| panic!("overflow"));
        if next_asset > card.limit {
            panic!("card_limit");
        }
        let prev_total = if card.spent_epoch == ep { card.spent } else { 0 };
        card.spent = prev_total.checked_add(amount).unwrap_or_else(|| panic!("overflow"));
        card.spent_epoch = ep;
        ps.set(&key, &card);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        ps.set(&akey, &next_asset);
        ps.extend_ttl(&akey, TTL_THRESHOLD, TTL_EXTEND_TO);
        ps.set(&astart, &ep);
        ps.extend_ttl(&astart, TTL_THRESHOLD, TTL_EXTEND_TO);
        push(&env, asset, &to, amount);
        bump(&env);
        SubCardPaid {
            holder,
            to,
            asset,
            amount,
        }
        .publish(&env);
    }

    // ---------- Track C: Auto-Yield RWA Adapter + Auto-Unwind ----------

    pub fn set_yield_adapter(env: Env, adapter: Address, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_owner_window(&env);
            let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
            authorize_guardian(&env, 0, ACT_SET_YIELD, &strkey_bytes(&adapter), &sig);
        } else {
            read_owner(&env).require_auth();
        }
        env.storage().instance().set(&DataKey::YieldAdapter, &adapter);
        bump(&env);
    }

    pub fn yield_deposit(env: Env, asset: u32, amount: i128, sig_mldsa: Option<BytesN<2420>>) {
        require_init(&env);
        require_not_frozen(&env);
        if read_mode(&env) == MODE_SHIELD {
            require_solo(&env);
            only_active(&env);
            let mut p = Bytes::new(&env);
            p.append(&Bytes::from_slice(&env, &[asset as u8]));
            p.append(&Bytes::from_slice(&env, &amount.to_be_bytes()));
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
        let prev = read_i128_or(&env, &DataKey::YieldDeployed, 0);
        if prev > 0 {
            if let Some(cur_asset) = env.storage().instance().get::<_, u32>(&DataKey::YieldAsset) {
                if cur_asset != asset {
                    panic!("yield_asset");
                }
            }
        }
        // v4.0.1b (post-deploy fix): route through the adapter's `deposit` entry point.
        // The hardened adapter only lets a depositor withdraw what its per-(depositor, token)
        // ledger credits, so a bare token push would strand the principal. The adapter's
        // `from.require_auth()` is satisfied because this contract is the immediate invoker.
        // Compensating control: verify our own balance actually decreased by `amount`.
        let me = env.current_contract_address();
        let token = asset_id(&env, asset);
        let before = token_balance(&env, asset);
        // Record, as an ancestor in the call stack, the exact nested auth the adapter will need:
        // token.transfer(from = this wallet, to = adapter, amount).
        env.authorize_as_current_contract(vec![
            &env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: token.clone(),
                    fn_name: Symbol::new(&env, "transfer"),
                    args: vec![
                        &env,
                        me.into_val(&env),
                        adapter.into_val(&env),
                        amount.into_val(&env),
                    ],
                },
                sub_invocations: vec![&env],
            }),
        ]);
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
            panic!("deposit_delta");
        }
        env.storage().instance().set(&DataKey::YieldAsset, &asset);
        let deployed = prev.checked_add(amount).unwrap_or_else(|| panic!("overflow"));
        env.storage()
            .instance()
            .set(&DataKey::YieldDeployed, &deployed);
        bump(&env);
        YieldMoved {
            adapter,
            asset,
            amount,
            direction: 1,
        }
        .publish(&env);
    }

    /// Recall deployed funds from the yield adapter.
    /// Owner may recall in Active/Veto; permissionless auto-unwind allowed in Claimable.
    pub fn yield_recall(env: Env, asset: u32, amount: i128) {
        require_init(&env);
        let ph = current_phase(&env, env.ledger().sequence());
        if ph == PHASE_ACTIVE || ph == PHASE_VETO {
            read_owner(&env).require_auth();
        } else if ph != PHASE_CLAIMABLE {
            panic!("phase");
        } else {
            // v4.0.1: permissionless auto-unwind may only touch the configured YieldAsset.
            let yield_asset = read_u32_or(&env, &DataKey::YieldAsset, ASSET_XLM);
            if asset != yield_asset {
                panic!("yield_asset");
            }
        }
        do_yield_recall(&env, asset, amount);
        bump(&env);
    }

    // ---------- Dual-Path Fast Full-Exit (Hardened!) ----------

    /// Path A1 — Instant 2FA Full Exit (~5s, 0 wait):
    /// Hardened: blocked when `frozen` (e.g. Duress lock) or `threshold >= 2` (requires 2-of-3!).
    /// Automatically unwinds deployed yield principal before sweeping 100% of ALL tokens.
    pub fn instant_exit_all(env: Env, to: Address, sig_mldsa: BytesN<2420>) {
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        require_not_frozen(&env);
        only_owner_window(&env);
        read_owner(&env).require_auth();
        authorize_guardian(&env, 0, ACT_INSTANT_EXIT, &strkey_bytes(&to), &sig_mldsa);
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

    /// Path A2 — Instant 2FA WebAuthn Passkey + ML-DSA-44 Full Exit (~5s, 0 XLM via Relayer).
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
        require_solo(&env);
        require_not_frozen(&env);
        only_owner_window(&env);
        // v4.3.1: passkey-only exits bypass REQUIRED_2FA. Keep the designated escape hatch
        // `instant_exit_all` (Owner + ML-DSA-44) available instead.
        if read_u32_or(&env, &DataKey::PasskeyPolicy, PASSKEY_POLICY_OPTIONAL)
            == PASSKEY_POLICY_REQUIRED_2FA
        {
            panic!("use_instant_exit_all");
        }
        let payload = strkey_bytes(&to);
        verify_passkey_webauthn(
            &env,
            ACT_PASSKEY_EXIT,
            &payload,
            &auth_data,
            &client_data_json,
            &p256_sig,
        );
        authorize_guardian(&env, 0, ACT_INSTANT_EXIT, &payload, &sig_mldsa);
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

    pub fn request_fast_exit(env: Env, to: Address) -> u32 {
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
        require_not_frozen(&env);
        only_active(&env);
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
        require_init(&env);
        require_shield(&env);
        require_solo(&env);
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
        require_solo(&env);
        only_owner_window(&env);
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
            for i in 0..extra_assets.len() {
                extra_snaps.push_back(token_balance(&env, 3 + i));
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
        for i in 0..extra_snaps.len() {
            let s = bps_of(extra_snaps.get(i).unwrap(), share_bps);
            extra_sum = extra_sum.saturating_add(s);
            extra_drips.push_back(ExtraDrip { share: s, paid: 0 });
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
        let ps = env.storage().persistent();
        ps.set(&key, &state);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        if !extra_drips.is_empty() {
            let ek = DataKey::HeirExtra(heir);
            ps.set(&ek, &extra_drips);
            ps.extend_ttl(&ek, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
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
        for i in 0..extra_drips.len() {
            let mut item = extra_drips.get(i).unwrap();
            let p = drip_pay(item.share, elapsed, window, item.paid);
            if p > 0 {
                any_extra = true;
                item.paid = item.paid.checked_add(p).unwrap_or_else(|| panic!("overflow"));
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
            .unwrap_or_else(|| panic!("overflow"));
        state.paid_xlm = state
            .paid_xlm
            .checked_add(pay_x)
            .unwrap_or_else(|| panic!("overflow"));
        let ps = env.storage().persistent();
        ps.set(&key, &state);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        if !extra_drips.is_empty() {
            ps.set(&ek, &extra_drips);
            ps.extend_ttl(&ek, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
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

/// CAP-46 Soroban Custom Smart Account (`__check_auth`).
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
                Ok(())
            }
            WalletAuthSig::PasskeyRaw(sig) => {
                // v4.0.1: a passkey must never bypass 2-of-3 multisig.
                if read_u32(&env, &DataKey::Threshold) != 1 {
                    return Err(WalletAuthError::MultisigRequired);
                }
                let pk: BytesN<65> = env
                    .storage()
                    .instance()
                    .get(&DataKey::PasskeyPk)
                    .ok_or(WalletAuthError::PasskeyNotSet)?;
                env.crypto()
                    .secp256r1_verify(&pk, &signature_payload, &sig);
                enforce_passkey_limits(&env, &auth_contexts)?;
                Ok(())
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
                enforce_passkey_limits(&env, &auth_contexts)?;
                Ok(())
            }
        }
    }
}

// ---------- Internal Helpers ----------

fn do_disable_shield(env: &Env) {
    let store = env.storage().instance();
    store.set(&DataKey::Mode, &MODE_STANDARD);
    store.remove(&DataKey::PendingExit);
    bump(env);
    ShieldMode {
        mode: MODE_STANDARD,
    }
    .publish(env);
}

fn do_unfreeze(env: &Env) {
    let store = env.storage().instance();
    store.set(&DataKey::Frozen, &false);
    store.set(&DataKey::Duress, &false);
    bump(env);
    FrozenEvent { state: 0 }.publish(env);
}

fn do_abort_inheritance(env: &Env) {
    let next = read_u32(env, &DataKey::Generation).saturating_add(1);
    let now = env.ledger().sequence();
    let store = env.storage().instance();
    store.set(&DataKey::Generation, &next);
    store.set(&DataKey::ClaimedBps, &0u32);
    store.set(&DataKey::SnapshotPrimary, &0i128);
    store.set(&DataKey::SnapshotXlm, &0i128);
    store.set(&DataKey::ExtraSnapshots, &Vec::<i128>::new(env));
    store.set(&DataKey::FirstClaim, &0u32);
    store.set(&DataKey::ClaimGen, &0u32);
    store.set(&DataKey::LastCheckin, &now);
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
    // Checks-effects-interactions: update deployed tracking before cross-contract call.
    env.storage().instance().set(&DataKey::YieldDeployed, &next);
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
    // v4.0.1: verify the adapter actually returned the tokens (malicious/fee-on-transfer adapter).
    let balance_after = token_balance(env, asset);
    let delta = balance_after.saturating_sub(prev_balance);
    if delta < amount {
        panic!("recall_delta");
    }
    YieldMoved {
        adapter,
        asset,
        amount,
        direction: 2,
    }
    .publish(env);
}

/// v4.0.1: reverse map token contract address -> wallet asset index.
fn asset_index_of(env: &Env, token_addr: &Address) -> Option<u32> {
    if let Some(p) = env
        .storage()
        .instance()
        .get::<_, Address>(&DataKey::PrimaryToken)
    {
        if &p == token_addr {
            return Some(ASSET_PRIMARY);
        }
    }
    if let Some(x) = env
        .storage()
        .instance()
        .get::<_, Address>(&DataKey::XlmToken)
    {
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

/// v4.0.1: fallible daily-allowance charge (used from `__check_auth`, which must not panic).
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
    let store = env.storage().instance();
    store.set(&DataKey::AssetSpent(asset), &next);
    store.set(&DataKey::AssetWindowStart(asset), &win_start);
    if asset == ASSET_XLM {
        let ep = budget_epoch(
            now,
            read_u32(env, &DataKey::BudgetStart),
            read_u32(env, &DataKey::BudgetLedgers),
        );
        store.set(&DataKey::Spent, &next);
        store.set(&DataKey::SpentEpoch, &ep);
    }
    Ok(())
}

/// v4.0.1: a Passkey-authorized CAP-46 invocation must still respect the daily limit and the
/// untrusted-recipient cap whenever it moves one of the wallet's own tokens.
fn enforce_passkey_limits(env: &Env, contexts: &Vec<Context>) -> Result<(), WalletAuthError> {
    if read_mode(env) != MODE_SHIELD {
        return Ok(());
    }
    for ctx in contexts.iter() {
        if let Context::Contract(c) = ctx {
            let asset = match asset_index_of(env, &c.contract) {
                Some(a) => a,
                None => continue,
            };
            let name = c.fn_name.clone();
            let is_transfer =
                name == Symbol::new(env, "transfer") || name == Symbol::new(env, "transfer_from");
            if !is_transfer {
                continue;
            }
            let amount_val = match c.args.get(2) {
                Some(v) => v,
                None => return Err(WalletAuthError::UnauthorizedTransfer),
            };
            let amount = match i128::try_from_val(env, &amount_val) {
                Ok(a) => a,
                Err(_) => return Err(WalletAuthError::UnauthorizedTransfer),
            };
            if amount <= 0 {
                return Err(WalletAuthError::UnauthorizedTransfer);
            }
            let to_val = match c.args.get(1) {
                Some(v) => v,
                None => return Err(WalletAuthError::UnauthorizedTransfer),
            };
            let to = match Address::try_from_val(env, &to_val) {
                Ok(a) => a,
                Err(_) => return Err(WalletAuthError::UnauthorizedTransfer),
            };
            checked_untrusted_cap(env, asset, &to, amount)?;
            try_take_allowance(env, asset, amount)?;
        }
    }
    Ok(())
}

fn sweep_all_assets(env: &Env, to: &Address) -> (i128, i128) {
    // Automatically unwind any deployed yield principal before sweeping 100% of balances!
    let deployed = read_i128_or(env, &DataKey::YieldDeployed, 0);
    if deployed > 0 && env.storage().instance().has(&DataKey::YieldAdapter) {
        let yield_asset = read_u32_or(env, &DataKey::YieldAsset, ASSET_XLM);
        do_yield_recall(env, yield_asset, deployed);
    }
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

fn enforce_untrusted_cap(env: &Env, asset: u32, to: &Address, amount: i128) {
    checked_untrusted_cap(env, asset, to, amount).unwrap_or_else(|_| panic!("untrusted_cap"));
}

/// v4.0.1: cumulative per-window untrusted spend (splitting into many small TXs no longer evades it).
/// `cap == 0` keeps the documented legacy meaning "no untrusted cap configured".
fn checked_untrusted_cap(
    env: &Env,
    asset: u32,
    to: &Address,
    amount: i128,
) -> Result<(), WalletAuthError> {
    let cap = asset_untrusted_limit(env, asset);
    if cap <= 0 {
        return Ok(());
    }
    let trusted: bool = env
        .storage()
        .persistent()
        .get(&DataKey::Trusted(to.clone()))
        .unwrap_or(false);
    if trusted {
        return Ok(());
    }
    let now = env.ledger().sequence();
    let win_start = current_window_start(env, now);
    let store = env.storage().instance();
    let prev: i128 = match store.get::<_, u32>(&DataKey::UntrustedWindowStart(asset)) {
        Some(saved) if saved == win_start => store.get(&DataKey::UntrustedSpent(asset)).unwrap_or(0),
        _ => 0,
    };
    let next = prev
        .checked_add(amount)
        .ok_or(WalletAuthError::UnauthorizedTransfer)?;
    if next > cap {
        return Err(WalletAuthError::UnauthorizedTransfer);
    }
    store.set(&DataKey::UntrustedSpent(asset), &next);
    store.set(&DataKey::UntrustedWindowStart(asset), &win_start);
    Ok(())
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
    env.storage().instance().set(&DataKey::TrustedCount, &cnt);
}

fn apply_add_asset(env: &Env, token_addr: Address) {
    let p = asset_id(env, ASSET_PRIMARY);
    let x = asset_id(env, ASSET_XLM);
    if token_addr == p || token_addr == x {
        panic!("dup");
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
    if pk == zero {
        env.storage().instance().remove(&DataKey::PasskeyPk);
        // Never leave `REQUIRED_2FA` armed with no passkey registered (would brick `send()`).
        env.storage()
            .instance()
            .set(&DataKey::PasskeyPolicy, &PASSKEY_POLICY_OPTIONAL);
    } else {
        env.storage().instance().set(&DataKey::PasskeyPk, &pk);
    }
}

fn apply_daily_limit(env: &Env, daily_limit: i128, budget_ledgers: u32) {
    let store = env.storage().instance();
    let now = env.ledger().sequence();
    // v4.0.1: changing the budget window MUST restart the epoch, otherwise the old
    // window keeps the previous spend counter alive and the cap can be bypassed.
    store.set(&DataKey::BudgetStart, &now);
    store.set(&DataKey::Spent, &0i128);
    store.set(&DataKey::SpentEpoch, &0u32);
    store.set(&DataKey::AssetSpent(ASSET_XLM), &0i128);
    store.set(&DataKey::AssetWindowStart(ASSET_XLM), &now);
    store.set(&DataKey::DailyLimit, &daily_limit);
    store.set(&DataKey::AssetDailyLimit(ASSET_XLM), &daily_limit);
    store.set(&DataKey::BudgetLedgers, &budget_ledgers);
    let ucap = asset_untrusted_limit(env, ASSET_XLM);
    if ucap > daily_limit {
        store.set(&DataKey::UntrustedLimit, &daily_limit);
        store.set(&DataKey::AssetUntrustedLimit(ASSET_XLM), &daily_limit);
    }
}

fn apply_schedule(env: &Env, period: u32, veto: u32, drip: u32, exit_cooldown: u32) {
    let store = env.storage().instance();
    store.set(&DataKey::Period, &period);
    store.set(&DataKey::VetoLedgers, &veto);
    store.set(&DataKey::DripLedgers, &drip);
    store.set(&DataKey::ExitCooldown, &exit_cooldown);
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
    // v4.0.1: a guardian key rotation invalidates any pending recovery proposal.
    let epoch = read_u32_or(env, &DataKey::GuardianEpoch, 0).saturating_add(1);
    env.storage().instance().set(&DataKey::GuardianEpoch, &epoch);
}

fn apply_guardians(env: &Env, new_keys: &Vec<BytesN<1312>>, threshold: u32, timelock: u32) {
    let count = new_keys.len();
    if count == 0 || count > MAX_GUARDIANS || threshold == 0 || threshold > count {
        panic!("gov");
    }
    // Security check: prevent duplicate guardian keys inflating threshold!
    for i in 0..count {
        for j in (i + 1)..count {
            if new_keys.get(i).unwrap() == new_keys.get(j).unwrap() {
                panic!("dup_guardian");
            }
        }
    }
    let store = env.storage().instance();
    if timelock < MIN_ROTATION_TIMELOCK {
        panic!("timelock");
    }
    store.set(&DataKey::Guardians, new_keys);
    store.set(&DataKey::Threshold, &threshold);
    store.set(&DataKey::RotationTimelock, &timelock);
    store.set(&DataKey::MldsaPk, &new_keys.get(0).unwrap());
    // v4.0.1: bump generation so any in-flight recovery proposal from the old guardian set dies.
    let epoch = read_u32_or(env, &DataKey::GuardianEpoch, 0).saturating_add(1);
    store.set(&DataKey::GuardianEpoch, &epoch);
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
    )
}

fn is_timelocked_action(action: u32) -> bool {
    matches!(
        action,
        ACT_ROTATE_OWNER | ACT_ROTATE_MLDSA | ACT_SET_GUARDIANS | ACT_DISABLE_SHIELD
    )
}

fn write_proposal(env: &Env, prop: &RecoveryProposal) {
    let key = DataKey::Proposal(prop.id);
    let ps = env.storage().persistent();
    ps.set(&key, prop);
    ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn guardians_payload(
    env: &Env,
    keys: &Vec<BytesN<1312>>,
    threshold: u32,
    timelock: u32,
) -> Bytes {
    let mut out = Bytes::new(env);
    out.append(&Bytes::from_slice(env, &threshold.to_be_bytes()));
    out.append(&Bytes::from_slice(env, &timelock.to_be_bytes()));
    out.append(&Bytes::from_slice(env, &keys.len().to_be_bytes()));
    for i in 0..keys.len() {
        out.append(&Bytes::from_slice(env, &keys.get(i).unwrap().to_array()));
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

fn subcard_payload(
    env: &Env,
    holder: &Address,
    limit: i128,
    window: u32,
    enabled: bool,
    recipients: &Vec<Address>,
) -> Bytes {
    let mut out = Bytes::new(env);
    let hb = strkey_bytes(holder);
    out.append(&Bytes::from_slice(env, &(hb.len() as u16).to_be_bytes()));
    out.append(&hb);
    out.append(&Bytes::from_slice(env, &limit.to_be_bytes()));
    out.append(&Bytes::from_slice(env, &window.to_be_bytes()));
    out.append(&Bytes::from_slice(env, &[if enabled { 1 } else { 0 }]));
    out.append(&Bytes::from_slice(
        env,
        &(recipients.len() as u16).to_be_bytes(),
    ));
    for i in 0..recipients.len() {
        let rb = strkey_bytes(&recipients.get(i).unwrap());
        out.append(&Bytes::from_slice(env, &(rb.len() as u16).to_be_bytes()));
        out.append(&rb);
    }
    out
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

fn parse_address(env: &Env, raw: &Bytes) -> Address {
    let mut buf = [0u8; 64];
    let len = raw.len() as usize;
    if len == 0 || len > buf.len() {
        panic!("addr");
    }
    raw.copy_into_slice(&mut buf[..len]);
    Address::from_string(&String::from_bytes(env, &buf[..len]))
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

fn authorize_guardian(
    env: &Env,
    key_index: u32,
    action: u32,
    payload: &Bytes,
    sig: &BytesN<2420>,
) {
    let guardians = read_guardians_opt(env);
    if key_index >= guardians.len() {
        panic!("key");
    }
    let pk = guardians.get(key_index).unwrap();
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

/// Hardened W3C WebAuthn verifier: checks UP + UV flags (0x05), JSON object framing, rejects
/// cross-origin assertions, checks type & base64url(challenge), and verifies secp256r1.
fn verify_webauthn_challenge(
    env: &Env,
    pk: &BytesN<65>,
    challenge_raw: &[u8; 32],
    auth_data: &Bytes,
    client_data_json: &Bytes,
    sig: &BytesN<64>,
) -> bool {
    if auth_data.len() < 37 || client_data_json.len() < 2 || client_data_json.len() > 1024 {
        return false;
    }
    if (auth_data.get(32).unwrap() & 0x05) != 0x05 {
        return false;
    }
    // v4.0.1: bind the assertion to our Relying Party ID (authData.rpIdHash[MAX] == SHA-256(RP ID)).
    let mut rp = [0u8; 32];
    auth_data.slice(0..32).copy_into_slice(&mut rp);
    let expect_rp = env
        .crypto()
        .sha256(&Bytes::from_slice(env, WEBAUTHN_RP_ID))
        .to_array();
    let mut rp_diff = 0u8;
    for i in 0..32 {
        rp_diff |= rp[i] ^ expect_rp[i];
    }
    if rp_diff != 0 {
        return false;
    }
    let challenge_b64 = base64url_32(challenge_raw);
    let mut cdj_buf = [0u8; 1024];
    let cdj_len = client_data_json.len() as usize;
    client_data_json.copy_into_slice(&mut cdj_buf[..cdj_len]);
    let cdj = &cdj_buf[..cdj_len];
    if cdj[0] != b'{' || cdj[cdj_len - 1] != b'}' {
        return false;
    }
    // v4.0.1: reject ANY crossOrigin marker unless it is an explicit `false`
    // (whitespace/order variants of `"crossOrigin":true` previously slipped through).
    if contains_bytes(cdj, b"crossOrigin") && !contains_bytes(cdj, b"\"crossOrigin\":false") {
        return false;
    }
    if !contains_bytes(cdj, WEBAUTHN_ORIGIN_SNIPPET) {
        return false;
    }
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

pub(crate) fn budget_epoch(now: u32, start: u32, window: u32) -> u32 {
    if window == 0 {
        return 0;
    }
    now.saturating_sub(start) / window
}

pub(crate) fn next_budget_ledger(now: u32, start: u32, window: u32) -> u32 {
    let next = budget_epoch(now, start, window).saturating_add(1);
    start.saturating_add(next.saturating_mul(window))
}

fn asset_daily_limit(env: &Env, asset: u32) -> i128 {
    if let Some(lim) = env
        .storage()
        .instance()
        .get::<_, i128>(&DataKey::AssetDailyLimit(asset))
    {
        lim
    } else if asset == ASSET_XLM {
        read_i128_or(env, &DataKey::DailyLimit, 0)
    } else {
        0
    }
}

fn asset_untrusted_limit(env: &Env, asset: u32) -> i128 {
    if let Some(cap) = env
        .storage()
        .instance()
        .get::<_, i128>(&DataKey::AssetUntrustedLimit(asset))
    {
        cap
    } else if asset == ASSET_XLM {
        read_i128_or(env, &DataKey::UntrustedLimit, 0)
    } else {
        0
    }
}

fn current_window_start(env: &Env, now: u32) -> u32 {
    let start = read_u32(env, &DataKey::BudgetStart);
    let window = read_u32(env, &DataKey::BudgetLedgers);
    let ep = budget_epoch(now, start, window);
    start.saturating_add(ep.saturating_mul(window))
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

fn asset_allowance_spent(env: &Env, asset: u32, now: u32) -> i128 {
    let win_start = current_window_start(env, now);
    let store = env.storage().instance();
    match store.get::<_, u32>(&DataKey::AssetWindowStart(asset)) {
        Some(saved_start) if saved_start == win_start => {
            store.get::<_, i128>(&DataKey::AssetSpent(asset)).unwrap_or(0)
        }
        Some(_) => 0,
        None => {
            if asset == ASSET_XLM {
                allowance_spent(env, now)
            } else {
                0
            }
        }
    }
}

fn take_allowance(env: &Env, asset: u32, amount: i128) {
    if amount <= 0 {
        panic!("amount");
    }
    let now = env.ledger().sequence();
    let limit = asset_daily_limit(env, asset);
    let next = asset_allowance_spent(env, asset, now)
        .checked_add(amount)
        .unwrap_or_else(|| panic!("overflow"));
    if next > limit {
        panic!("limit");
    }
    let win_start = current_window_start(env, now);
    let store = env.storage().instance();
    store.set(&DataKey::AssetSpent(asset), &next);
    store.set(&DataKey::AssetWindowStart(asset), &win_start);
    if asset == ASSET_XLM {
        let ep = budget_epoch(
            now,
            read_u32(env, &DataKey::BudgetStart),
            read_u32(env, &DataKey::BudgetLedgers),
        );
        store.set(&DataKey::Spent, &next);
        store.set(&DataKey::SpentEpoch, &ep);
    }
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
    for i in 0..count {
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

fn vec_contains(list: &Vec<Address>, target: &Address) -> bool {
    for i in 0..list.len() {
        if list.get(i).unwrap() == *target {
            return true;
        }
    }
    false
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
    addr.to_string().to_bytes()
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

fn require_solo(env: &Env) {
    if read_u32(env, &DataKey::Threshold) != 1 {
        panic!("multisig");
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

fn read_guardians_opt(env: &Env) -> Vec<BytesN<1312>> {
    env.storage()
        .instance()
        .get(&DataKey::Guardians)
        .unwrap_or_else(|| Vec::new(env))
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

fn read_u32_or(env: &Env, k: &DataKey, def: u32) -> u32 {
    env.storage().instance().get(k).unwrap_or(def)
}

fn read_u64(env: &Env, k: &DataKey) -> u64 {
    env.storage().instance().get(k).unwrap()
}

fn read_i128(env: &Env, k: &DataKey) -> i128 {
    env.storage().instance().get(k).unwrap()
}

fn read_i128_or(env: &Env, k: &DataKey, def: i128) -> i128 {
    env.storage().instance().get(k).unwrap_or(def)
}

#[cfg(test)]
mod test;
