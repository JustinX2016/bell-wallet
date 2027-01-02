//! Shared constants, storage keys, types, events, and low-level helpers for Bell Wallet.

use soroban_sdk::{
    contracterror, contractevent, contracttype, token, vec, Address, Bytes, BytesN, Env, IntoVal,
    String, Symbol, Vec,
};

pub const CONTEXT: &[u8] = b"bell-wallet-v2";
pub const LEAF_DOM: &[u8] = b"bell-heir-v1";
pub const NODE_DOM: &[u8] = b"bell-node-v1";
pub const DAY_LEDGERS: u32 = 17_280;
pub const MIN_EXIT_COOLDOWN: u32 = 17_280;
/// v4.0.1: hard floor for guardian rotation timelock (~24h at 5s ledgers).
pub const MIN_ROTATION_TIMELOCK: u32 = 17_280;
/// v4.7a: hard floor for self-sovereign WASM upgrade timelock (~48h at 5s ledgers).
pub const MIN_UPGRADE_TIMELOCK: u32 = 34_560;
pub const CONTRACT_SCHEMA_VERSION: u32 = 1;
/// Default Relying Party ID for on-chain WebAuthn assertions (overridable via `set_webauthn_rp_id`).
pub const WEBAUTHN_RP_ID: &[u8] = b"bell.astroteam.site";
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
pub const MAX_EXTRA_ASSETS: u32 = 4;
pub const MAX_PROOF: u32 = 8;
pub const MAX_GUARDIANS: u32 = 5;
pub const MAX_SUBCARD_MERCHANTS: u32 = 8;
pub const MAX_UNDO_DELAY: u32 = 720;
pub const MAX_PENDING_SENDS: u32 = 4;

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
pub const ACT_SET_SWAP_ROUTER: u32 = 25;
pub const ACT_PASSKEY_SWAP: u32 = 26;
pub const ACT_SET_UNDO_DELAY: u32 = 27;
pub const ACT_CANCEL_PENDING: u32 = 28;
pub const ACT_SET_DURESS_KEY: u32 = 29;
// --- v4.7a / v4.7b actions ---
pub const ACT_SET_SUBCARD_LIMIT: u32 = 30;
pub const ACT_SET_WEBAUTHN_RP: u32 = 31;
pub const ACT_SET_SWAP_LIMIT: u32 = 32;
pub const ACT_PROPOSE_UPGRADE: u32 = 33;
pub const ACT_CANCEL_UPGRADE: u32 = 34;
pub const ACT_LOCK_UPGRADES: u32 = 35;
// --- Passkey-gated Shield & PQ queue actions ---
pub const ACT_PASSKEY_YIELD_RECALL: u32 = 36;
pub const ACT_PASSKEY_FREEZE: u32 = 37;
pub const ACT_PASSKEY_CANCEL_EXIT: u32 = 38;
pub const ACT_PASSKEY_UNFREEZE: u32 = 39;
pub const ACT_EXEC_PENDING_PQ: u32 = 40;

pub const CHANNEL_SEND_PQ: u32 = 3;

#[allow(non_upper_case_globals, non_snake_case)]
pub mod DataKey {
    use soroban_sdk::Address;

    // Scalar instance keys (1..=52, strictly disjoint from per-asset keys >= 256).
    pub const Owner: u32 = 1;
    pub const Mode: u32 = 2;
    pub const Frozen: u32 = 3;
    pub const Duress: u32 = 4;
    pub const MldsaPk: u32 = 5;
    pub const Guardians: u32 = 6;
    pub const Threshold: u32 = 7;
    pub const RotationTimelock: u32 = 8;
    pub const NextProposalId: u32 = 9;
    pub const PasskeyPk: u32 = 10;
    pub const Nonce: u32 = 11;
    pub const PasskeyNonce: u32 = 12;
    pub const PrimaryToken: u32 = 13;
    pub const XlmToken: u32 = 14;
    pub const ExtraAssets: u32 = 15;
    pub const DailyLimit: u32 = 16;
    pub const UntrustedLimit: u32 = 17;
    pub const BudgetStart: u32 = 18;
    pub const BudgetLedgers: u32 = 19;
    pub const Spent: u32 = 20;
    pub const SpentEpoch: u32 = 21;
    pub const LastCheckin: u32 = 22;
    pub const Period: u32 = 23;
    pub const VetoLedgers: u32 = 24;
    pub const DripLedgers: u32 = 25;
    pub const ExitCooldown: u32 = 26;
    pub const PendingExit: u32 = 27;
    pub const HeirRoot: u32 = 28;
    pub const ClaimedBps: u32 = 29;
    pub const SnapshotPrimary: u32 = 30;
    pub const SnapshotXlm: u32 = 31;
    pub const ExtraSnapshots: u32 = 32;
    pub const FirstClaim: u32 = 33;
    pub const ClaimGen: u32 = 34;
    pub const Generation: u32 = 35;
    pub const TrustedCount: u32 = 36;
    pub const YieldAdapter: u32 = 37;
    pub const YieldDeployed: u32 = 38;
    pub const YieldAsset: u32 = 39;
    pub const GuardianEpoch: u32 = 40;
    pub const PasskeyPolicy: u32 = 41;
    // --- v4.5.0 ---
    pub const SwapRouter: u32 = 42;
    pub const UndoDelay: u32 = 43;
    pub const PendingSend: u32 = 44;
    pub const DuressKey: u32 = 45;
    // --- v4.7a / v4.7b ---
    pub const WebAuthnRpId: u32 = 46;
    pub const PasskeySignCount: u32 = 47;
    pub const PendingUpgrade: u32 = 48;
    pub const UpgradesLocked: u32 = 49;
    pub const SchemaVersion: u32 = 50;
    pub const NextPendingId: u32 = 51;
    pub const PendingSends: u32 = 52;

    // Per-asset instance keys: (tag << 8) | (asset & 0xFF), strictly >= 256.
    #[inline(always)]
    pub const fn AssetDailyLimit(a: u32) -> u32 {
        (1 << 8) | (a & 0xFF)
    }
    #[inline(always)]
    pub const fn AssetUntrustedLimit(a: u32) -> u32 {
        (2 << 8) | (a & 0xFF)
    }
    #[inline(always)]
    pub const fn AssetSpent(a: u32) -> u32 {
        (3 << 8) | (a & 0xFF)
    }
    #[inline(always)]
    pub const fn AssetWindowStart(a: u32) -> u32 {
        (4 << 8) | (a & 0xFF)
    }
    #[inline(always)]
    pub const fn UntrustedSpent(a: u32) -> u32 {
        (5 << 8) | (a & 0xFF)
    }
    #[inline(always)]
    pub const fn UntrustedWindowStart(a: u32) -> u32 {
        (6 << 8) | (a & 0xFF)
    }
    #[inline(always)]
    pub const fn SwapDailyLimit(a: u32) -> u32 {
        (7 << 8) | (a & 0xFF)
    }
    #[inline(always)]
    pub const fn SwapSpent(a: u32) -> u32 {
        (8 << 8) | (a & 0xFF)
    }
    #[inline(always)]
    pub const fn SwapWindowStart(a: u32) -> u32 {
        (9 << 8) | (a & 0xFF)
    }

    // Persistent storage tuple keys (disjoint tags 1..=9).
    #[inline(always)]
    pub const fn Proposal(id: u64) -> (u32, u64) {
        (1, id)
    }
    #[inline(always)]
    pub fn Heir(a: Address) -> (u32, Address) {
        (2, a)
    }
    #[inline(always)]
    pub fn HeirExtra(a: Address) -> (u32, Address) {
        (3, a)
    }
    #[inline(always)]
    pub fn Trusted(a: Address) -> (u32, Address) {
        (4, a)
    }
    #[inline(always)]
    pub fn SubCard(a: Address) -> (u32, Address) {
        (5, a)
    }
    #[inline(always)]
    pub fn SubCardAssetSpent(a: Address, asset: u32) -> (u32, Address, u32) {
        (6, a, asset)
    }
    #[inline(always)]
    pub fn SubCardAssetStart(a: Address, asset: u32) -> (u32, Address, u32) {
        (7, a, asset)
    }
    #[inline(always)]
    pub fn SubCardAssetLimit(a: Address, asset: u32) -> (u32, Address, u32) {
        (8, a, asset)
    }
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
pub struct WebAuthnProof {
    pub auth_data: Bytes,
    pub client_data_json: Bytes,
    pub sig: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingSend {
    pub id: u64,
    pub to: Address,
    pub asset: u32,
    pub amount: i128,
    pub queued_at: u32,
    pub execute_after: u32,
    pub channel: u32,
    pub budget_win_start: u32,
    pub counted_untrusted: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingUpgrade {
    pub new_wasm_hash: BytesN<32>,
    pub target_schema: u32,
    pub proposed_at: u32,
    pub execute_after: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum CancelAuth {
    Owner,
    Mldsa(BytesN<2420>),
    PasskeyWebAuthn(Bytes, Bytes, BytesN<64>),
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
    pub swap_router_set: bool,
    pub undo_delay: u32,
    pub pending_send: bool,
    pub pending_send_after: u32,
    pub duress_key_set: bool,
}

#[contractevent(topics = ["shield"], data_format = "single-value")]
#[derive(Clone)]
pub struct ShieldMode {
    pub mode: u32,
}

#[contractevent(topics = ["frozen"], data_format = "single-value")]
#[derive(Clone)]
pub struct FrozenEvent {
    pub state: u32,
}

#[contractevent(topics = ["duress"], data_format = "single-value")]
#[derive(Clone)]
pub struct DuressAlert {
    pub ledger: u32,
}

#[contractevent(topics = ["sent"], data_format = "vec")]
#[derive(Clone)]
pub struct SentEvent {
    pub to: Address,
    pub asset: u32,
    pub amount: i128,
    pub channel: u32,
}

#[contractevent(topics = ["checked_in"], data_format = "vec")]
#[derive(Clone)]
pub struct CheckedInEvent {
    pub ledger: u32,
    pub channel: u32,
}

#[contractevent(topics = ["exit_req"], data_format = "vec")]
#[derive(Clone)]
pub struct ExitRequested {
    pub to: Address,
    pub execute_after: u32,
}

#[contractevent(topics = ["exit_done"], data_format = "vec")]
#[derive(Clone)]
pub struct ExitExecuted {
    pub to: Address,
    pub path: u32,
    pub swept_primary: i128,
    pub swept_xlm: i128,
}

#[contractevent(topics = ["subcard_paid"], data_format = "vec")]
#[derive(Clone)]
pub struct SubCardPaid {
    pub holder: Address,
    pub to: Address,
    pub asset: u32,
    pub amount: i128,
}

#[contractevent(topics = ["yield_moved"], data_format = "vec")]
#[derive(Clone)]
pub struct YieldMoved {
    pub adapter: Address,
    pub asset: u32,
    pub amount: i128,
    pub direction: u32,
}

#[contractevent(topics = ["rec_prop"], data_format = "vec")]
#[derive(Clone)]
pub struct RecoveryProposed {
    pub id: u64,
    pub action: u32,
    pub key_index: u32,
    pub execute_after: u32,
}

#[contractevent(topics = ["rec_exec"], data_format = "vec")]
#[derive(Clone)]
pub struct RecoveryExecuted {
    pub id: u64,
    pub action: u32,
}

#[contractevent(topics = ["swapped"], data_format = "vec")]
#[derive(Clone)]
pub struct SwapExecuted {
    pub router: Address,
    pub asset_in: u32,
    pub asset_out: u32,
    pub amount_in: i128,
    pub amount_out: i128,
}

#[contractevent(topics = ["pending_send"], data_format = "vec")]
#[derive(Clone)]
pub struct PendingSendEvent {
    pub state: u32,
    pub to: Address,
    pub asset: u32,
    pub amount: i128,
    pub execute_after: u32,
}

#[inline(never)]
pub fn bump(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[inline(never)]
pub fn require_init(env: &Env) {
    if !env.storage().instance().has(&DataKey::Owner) {
        panic!("init");
    }
}

#[inline(never)]
pub fn require_shield(env: &Env) {
    if read_mode(env) != MODE_SHIELD {
        panic!("shield_off");
    }
}

#[inline(never)]
pub fn require_solo(env: &Env) {
    if read_u32(env, &DataKey::Threshold) != 1 {
        panic!("multisig");
    }
}

#[inline(never)]
pub fn require_not_frozen(env: &Env) {
    if is_frozen(env) {
        panic!("frozen");
    }
}

#[inline(never)]
pub fn only_active(env: &Env) {
    if current_phase(env, env.ledger().sequence()) != PHASE_ACTIVE {
        panic!("phase");
    }
}

#[inline(never)]
pub fn only_owner_window(env: &Env) {
    let ph = current_phase(env, env.ledger().sequence());
    if ph != PHASE_ACTIVE && ph != PHASE_VETO {
        panic!("phase");
    }
}

#[inline(never)]
pub fn read_owner(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Owner).unwrap()
}

#[inline(never)]
pub fn read_mode(env: &Env) -> u32 {
    env.storage().instance().get(&DataKey::Mode).unwrap()
}

#[inline(never)]
pub fn is_frozen(env: &Env) -> bool {
    env.storage().instance().get(&DataKey::Frozen).unwrap_or(false)
}

#[inline(never)]
pub fn read_root(env: &Env) -> BytesN<32> {
    env.storage().instance().get(&DataKey::HeirRoot).unwrap()
}

#[inline(never)]
pub fn read_guardians_opt(env: &Env) -> Vec<BytesN<1312>> {
    env.storage()
        .instance()
        .get(&DataKey::Guardians)
        .unwrap_or_else(|| Vec::new(env))
}

#[inline(never)]
pub fn read_extra_assets(env: &Env) -> Vec<Address> {
    env.storage()
        .instance()
        .get(&DataKey::ExtraAssets)
        .unwrap_or_else(|| Vec::new(env))
}

#[inline(never)]
pub fn read_extra_snapshots(env: &Env) -> Vec<i128> {
    env.storage()
        .instance()
        .get(&DataKey::ExtraSnapshots)
        .unwrap_or_else(|| Vec::new(env))
}

#[inline(never)]
pub fn read_u32(env: &Env, k: &u32) -> u32 {
    env.storage().instance().get(k).unwrap()
}

#[inline(never)]
pub fn read_u32_or(env: &Env, k: &u32, def: u32) -> u32 {
    env.storage().instance().get(k).unwrap_or(def)
}

#[inline(never)]
pub fn read_u64(env: &Env, k: &u32) -> u64 {
    env.storage().instance().get(k).unwrap()
}

#[inline(never)]
pub fn read_i128(env: &Env, k: &u32) -> i128 {
    env.storage().instance().get(k).unwrap()
}

#[inline(never)]
pub fn read_i128_or(env: &Env, k: &u32, def: i128) -> i128 {
    env.storage().instance().get(k).unwrap_or(def)
}

#[inline(never)]
pub fn set_u32(env: &Env, k: u32, v: u32) {
    env.storage().instance().set(&k, &v);
}

#[inline(never)]
pub fn set_u64(env: &Env, k: u32, v: u64) {
    env.storage().instance().set(&k, &v);
}

#[inline(never)]
pub fn set_i128(env: &Env, k: u32, v: i128) {
    env.storage().instance().set(&k, &v);
}

#[inline(never)]
pub fn set_bool(env: &Env, k: u32, v: bool) {
    env.storage().instance().set(&k, &v);
}

#[inline(never)]
pub fn set_addr(env: &Env, k: u32, v: &Address) {
    env.storage().instance().set(&k, v);
}

#[inline(never)]
pub fn get_addr(env: &Env, k: u32) -> Option<Address> {
    env.storage().instance().get(&k)
}

#[inline(never)]
pub fn inst_has(env: &Env, k: u32) -> bool {
    env.storage().instance().has(&k)
}

#[inline(never)]
pub fn inst_del(env: &Env, k: u32) {
    env.storage().instance().remove(&k);
}

#[inline(never)]
pub fn push_u32(b: &mut Bytes, v: u32) {
    b.extend_from_slice(&v.to_be_bytes());
}

#[inline(never)]
pub fn require_shield_solo_owner(env: &Env) {
    require_init(env);
    require_shield(env);
    require_solo(env);
    require_not_frozen(env);
    only_owner_window(env);
}

#[inline(never)]
pub fn require_shield_solo_active(env: &Env) {
    require_init(env);
    require_shield(env);
    require_solo(env);
    require_not_frozen(env);
    only_active(env);
}

#[inline(never)]
pub fn push_i128(b: &mut Bytes, v: i128) {
    b.extend_from_slice(&v.to_be_bytes());
}

#[inline(never)]
pub fn asset_id(env: &Env, asset: u32) -> Address {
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

#[inline(never)]
pub fn token_balance(env: &Env, asset: u32) -> i128 {
    token::TokenClient::new(env, &asset_id(env, asset)).balance(&env.current_contract_address())
}

#[inline(never)]
pub fn push(env: &Env, asset: u32, to: &Address, amount: i128) {
    if amount <= 0 {
        panic!("amount");
    }
    token::TokenClient::new(env, &asset_id(env, asset)).transfer(
        &env.current_contract_address(),
        to,
        &amount,
    );
}

#[inline(never)]
pub fn strkey_bytes(addr: &Address) -> Bytes {
    addr.to_string().to_bytes()
}

pub fn vec_contains(list: &Vec<Address>, target: &Address) -> bool {
    for i in 0..list.len() {
        if list.get(i).unwrap() == *target {
            return true;
        }
    }
    false
}

pub fn parse_address(env: &Env, raw: &Bytes) -> Address {
    let mut buf = [0u8; 64];
    let len = raw.len() as usize;
    if len == 0 || len > buf.len() {
        panic!("addr");
    }
    raw.copy_into_slice(&mut buf[..len]);
    Address::from_string(&String::from_bytes(env, &buf[..len]))
}

#[inline(never)]
pub fn read_u32_be(b: &Bytes, off: u32) -> u32 {
    if b.len() < off.saturating_add(4) {
        panic!("payload");
    }
    let mut buf = [0u8; 4];
    b.slice(off..off + 4).copy_into_slice(&mut buf);
    u32::from_be_bytes(buf)
}

#[inline(never)]
pub fn read_i128_be(b: &Bytes, off: u32) -> i128 {
    if b.len() < off.saturating_add(16) {
        panic!("payload");
    }
    let mut buf = [0u8; 16];
    b.slice(off..off + 16).copy_into_slice(&mut buf);
    i128::from_be_bytes(buf)
}

#[inline(never)]
pub fn read_bytes32(env: &Env, b: &Bytes, off: u32) -> BytesN<32> {
    if b.len() < off.saturating_add(32) {
        panic!("payload");
    }
    let mut buf = [0u8; 32];
    b.slice(off..off + 32).copy_into_slice(&mut buf);
    BytesN::from_array(env, &buf)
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

#[inline(never)]
pub fn current_window_start(env: &Env, now: u32) -> u32 {
    let start = read_u32(env, &DataKey::BudgetStart);
    let window = read_u32(env, &DataKey::BudgetLedgers);
    let ep = budget_epoch(now, start, window);
    start.saturating_add(ep.saturating_mul(window))
}

#[inline(never)]
pub fn current_phase(env: &Env, now: u32) -> u32 {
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

#[inline(never)]
pub fn asset_daily_limit(env: &Env, asset: u32) -> i128 {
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

#[inline(never)]
pub fn asset_untrusted_limit(env: &Env, asset: u32) -> i128 {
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

#[inline(never)]
pub fn allowance_spent(env: &Env, now: u32) -> i128 {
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

#[inline(never)]
pub fn asset_allowance_spent(env: &Env, asset: u32, now: u32) -> i128 {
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

#[inline(never)]
pub fn take_allowance(env: &Env, asset: u32, amount: i128) {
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
}

#[inline(never)]
pub fn take_swap_allowance(env: &Env, asset: u32, amount: i128) {
    let now = env.ledger().sequence();
    let store = env.storage().instance();
    let limit: i128 = store
        .get(&DataKey::SwapDailyLimit(asset))
        .unwrap_or_else(|| asset_daily_limit(env, asset));
    let win_start = current_window_start(env, now);
    let prev: i128 = match store.get::<_, u32>(&DataKey::SwapWindowStart(asset)) {
        Some(saved) if saved == win_start => store.get(&DataKey::SwapSpent(asset)).unwrap_or(0),
        _ => 0,
    };
    let next = prev.checked_add(amount).unwrap_or_else(|| panic!("overflow"));
    if next > limit {
        panic!("swap_limit");
    }
    set_i128(env, DataKey::SwapSpent(asset), next);
    set_u32(env, DataKey::SwapWindowStart(asset), win_start);
}

#[inline(never)]
pub fn enforce_untrusted_cap(env: &Env, asset: u32, to: &Address, amount: i128) -> bool {
    checked_untrusted_cap(env, asset, to, amount).unwrap_or_else(|_| panic!("untrusted_cap"))
}

#[inline(never)]
pub fn checked_untrusted_cap(
    env: &Env,
    asset: u32,
    to: &Address,
    amount: i128,
) -> Result<bool, WalletAuthError> {
    let cap = asset_untrusted_limit(env, asset);
    if cap <= 0 {
        return Ok(false);
    }
    let trusted: bool = env
        .storage()
        .persistent()
        .get(&DataKey::Trusted(to.clone()))
        .unwrap_or(false);
    if trusted {
        return Ok(false);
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
    Ok(true)
}

#[inline(never)]
pub fn wallet_message(env: &Env, action: u32, nonce: u64, payload: &Bytes) -> Bytes {
    let mut msg = Bytes::new(env);
    msg.extend_from_slice(&env.ledger().network_id().to_array());
    msg.append(&strkey_bytes(&env.current_contract_address()));
    msg.extend_from_slice(&action.to_be_bytes());
    msg.extend_from_slice(&nonce.to_be_bytes());
    msg.append(payload);
    msg
}

#[inline(never)]
pub fn authorize_guardian(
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

#[inline(never)]
pub fn require_admin_passkey(
    env: &Env,
    action: u32,
    payload: &Bytes,
    webauthn: Option<WebAuthnProof>,
) {
    if read_mode(env) == MODE_SHIELD && inst_has(env, DataKey::PasskeyPk) {
        let p = webauthn.unwrap_or_else(|| panic!("webauthn"));
        verify_passkey_webauthn(
            env,
            action,
            payload,
            &p.auth_data,
            &p.client_data_json,
            &p.sig,
        );
    }
}

#[inline(never)]
pub fn auth_shield_admin(
    env: &Env,
    action: u32,
    payload: &Bytes,
    sig_mldsa: &BytesN<2420>,
    webauthn: Option<WebAuthnProof>,
) {
    require_shield_solo_owner(env);
    authorize_guardian(env, 0, action, payload, sig_mldsa);
    require_admin_passkey(env, action, payload, webauthn);
}

#[inline(never)]
pub fn auth_owner_or_pq(
    env: &Env,
    action: u32,
    payload: &Bytes,
    sig_mldsa: Option<BytesN<2420>>,
    webauthn: Option<WebAuthnProof>,
) {
    require_not_frozen(env);
    if read_mode(env) == MODE_SHIELD {
        require_solo(env);
        only_owner_window(env);
        let sig = sig_mldsa.unwrap_or_else(|| panic!("sig"));
        authorize_guardian(env, 0, action, payload, &sig);
        require_admin_passkey(env, action, payload, webauthn);
    } else {
        read_owner(env).require_auth();
    }
}

#[inline(never)]
pub fn verify_passkey_webauthn(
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
    if !crate::webauthn::verify_webauthn_challenge(
        env,
        &pk,
        &challenge,
        auth_data,
        client_data_json,
        sig,
    ) {
        panic!("webauthn");
    }
    let next = nonce.checked_add(1).unwrap_or_else(|| panic!("nonce"));
    env.storage().instance().set(&DataKey::PasskeyNonce, &next);
}

pub fn passive_checkin(env: &Env) {
    let now = env.ledger().sequence();
    env.storage().instance().set(&DataKey::LastCheckin, &now);
    CheckedInEvent {
        ledger: now,
        channel: 3,
    }
    .publish(env);
}

#[inline(never)]
pub fn authorize_token_transfer(env: &Env, token: &Address, target: &Address, amount: i128) {
    let me = env.current_contract_address();
    env.authorize_as_current_contract(vec![
        env,
        soroban_sdk::auth::InvokerContractAuthEntry::Contract(
            soroban_sdk::auth::SubContractInvocation {
                context: soroban_sdk::auth::ContractContext {
                    contract: token.clone(),
                    fn_name: Symbol::new(env, "transfer"),
                    args: vec![
                        env,
                        me.into_val(env),
                        target.into_val(env),
                        amount.into_val(env),
                    ],
                },
                sub_invocations: vec![env],
            },
        ),
    ]);
}
