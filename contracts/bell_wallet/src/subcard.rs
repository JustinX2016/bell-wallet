//! Family & AI Agent Sub-Cards with per-asset limits, spend getters, and multisig compatibility.

use soroban_sdk::{Address, Bytes, BytesN, Env, Vec};

use crate::pending::require_unreserved;
use crate::storage::{
    asset_id, auth_owner_or_pq, budget_epoch, bump, enforce_untrusted_cap, only_active, push,
    push_i128, push_u32, read_mode, read_owner, require_init, require_not_frozen, strkey_bytes,
    vec_contains, DataKey, SubCard, SubCardPaid, ACT_SET_SUBCARD, ACT_SET_SUBCARD_LIMIT,
    MAX_EXTRA_ASSETS, MAX_SUBCARD_MERCHANTS, MODE_SHIELD, TTL_EXTEND_TO, TTL_THRESHOLD,
};

#[inline(never)]
fn read_sc_i128(env: &Env, key: &(u32, Address, u32), def: i128) -> i128 {
    env.storage().persistent().get(key).unwrap_or(def)
}

#[inline(never)]
fn write_sc_i128(env: &Env, key: &(u32, Address, u32), val: i128) {
    let ps = env.storage().persistent();
    ps.set(key, &val);
    ps.extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[inline(never)]
fn write_card(env: &Env, holder: &Address, card: &SubCard) {
    let key = DataKey::SubCard(holder.clone());
    let ps = env.storage().persistent();
    ps.set(&key, card);
    ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

pub fn set_subcard(
    env: &Env,
    holder: Address,
    limit: i128,
    window_ledgers: u32,
    allowed_recipients: Vec<Address>,
    enabled: bool,
    sig_mldsa: Option<BytesN<2420>>,
) {
    require_init(env);
    let p = subcard_payload(
        env,
        &holder,
        limit,
        window_ledgers,
        enabled,
        &allowed_recipients,
    );
    auth_owner_or_pq(env, ACT_SET_SUBCARD, &p, sig_mldsa);
    if enabled
        && (limit <= 0 || window_ledgers == 0 || allowed_recipients.len() > MAX_SUBCARD_MERCHANTS)
    {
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
    write_card(env, &holder, &card);
    // Clear stale per-asset spend tracking on reconfigure so prior epoch spends cannot carry over (M-04).
    let ps = env.storage().persistent();
    for asset in 1..=(2 + MAX_EXTRA_ASSETS) {
        ps.remove(&DataKey::SubCardAssetSpent(holder.clone(), asset));
        ps.remove(&DataKey::SubCardAssetStart(holder.clone(), asset));
    }
    bump(env);
}

pub fn set_subcard_asset_limit(
    env: &Env,
    holder: Address,
    asset: u32,
    limit: i128,
    sig_mldsa: Option<BytesN<2420>>,
) {
    require_init(env);
    let _ = asset_id(env, asset);
    if limit < 0 {
        panic!("config");
    }
    let mut p = strkey_bytes(&holder);
    push_u32(&mut p, asset);
    push_i128(&mut p, limit);
    auth_owner_or_pq(env, ACT_SET_SUBCARD_LIMIT, &p, sig_mldsa);
    if !env.storage().persistent().has(&DataKey::SubCard(holder.clone())) {
        panic!("subcard");
    }
    write_sc_i128(env, &DataKey::SubCardAssetLimit(holder, asset), limit);
    bump(env);
}

pub fn get_subcard_spent(env: &Env, holder: Address, asset: u32) -> i128 {
    require_init(env);
    let ps = env.storage().persistent();
    let card: SubCard = match ps.get(&DataKey::SubCard(holder.clone())) {
        Some(c) => c,
        None => return 0,
    };
    let ep = budget_epoch(env.ledger().sequence(), card.start_ledger, card.window_ledgers);
    let saved_ep: u32 = ps
        .get(&DataKey::SubCardAssetStart(holder.clone(), asset))
        .unwrap_or(u32::MAX);
    if saved_ep == ep {
        read_sc_i128(env, &DataKey::SubCardAssetSpent(holder, asset), 0)
    } else {
        0
    }
}

pub fn revoke_subcard(env: &Env, holder: Address) {
    require_init(env);
    read_owner(env).require_auth();
    let mut card: SubCard = env
        .storage()
        .persistent()
        .get(&DataKey::SubCard(holder.clone()))
        .unwrap_or_else(|| panic!("subcard"));
    card.enabled = false;
    write_card(env, &holder, &card);
    bump(env);
}

pub fn subcard_pay(env: &Env, holder: Address, to: Address, asset: u32, amount: i128) {
    require_init(env);
    require_not_frozen(env);
    holder.require_auth();
    if amount <= 0 || asset == 0 || asset > 2 + MAX_EXTRA_ASSETS {
        panic!("amount");
    }
    require_unreserved(env, asset, amount);
    let ps = env.storage().persistent();
    let mut card: SubCard = ps
        .get(&DataKey::SubCard(holder.clone()))
        .unwrap_or_else(|| panic!("subcard"));
    if !card.enabled {
        panic!("subcard");
    }
    let has_wl = !card.allowed_recipients.is_empty();
    if has_wl && !vec_contains(&card.allowed_recipients, &to) {
        panic!("merchant");
    }
    if read_mode(env) == MODE_SHIELD {
        only_active(env);
        if !has_wl {
            let _ = enforce_untrusted_cap(env, asset, &to, amount);
        }
    }
    let eff_limit = read_sc_i128(env, &DataKey::SubCardAssetLimit(holder.clone(), asset), card.limit);
    let ep = budget_epoch(env.ledger().sequence(), card.start_ledger, card.window_ledgers);
    let akey = DataKey::SubCardAssetSpent(holder.clone(), asset);
    let astart = DataKey::SubCardAssetStart(holder.clone(), asset);
    let saved_ep: u32 = ps.get(&astart).unwrap_or(u32::MAX);
    let prev_asset = if saved_ep == ep { read_sc_i128(env, &akey, 0) } else { 0 };
    let next_asset = prev_asset
        .checked_add(amount)
        .unwrap_or_else(|| panic!("overflow"));
    if next_asset > eff_limit {
        panic!("card_limit");
    }
    let prev_total = if card.spent_epoch == ep { card.spent } else { 0 };
    card.spent = prev_total
        .checked_add(amount)
        .unwrap_or_else(|| panic!("overflow"));
    card.spent_epoch = ep;
    write_card(env, &holder, &card);
    write_sc_i128(env, &akey, next_asset);
    ps.set(&astart, &ep);
    ps.extend_ttl(&astart, TTL_THRESHOLD, TTL_EXTEND_TO);
    push(env, asset, &to, amount);
    bump(env);
    SubCardPaid {
        holder,
        to,
        asset,
        amount,
    }
    .publish(env);
}

pub fn subcard_payload(
    env: &Env,
    holder: &Address,
    limit: i128,
    window: u32,
    enabled: bool,
    recipients: &Vec<Address>,
) -> Bytes {
    let mut out = Bytes::new(env);
    let hb = strkey_bytes(holder);
    out.extend_from_slice(&(hb.len() as u16).to_be_bytes());
    out.append(&hb);
    push_i128(&mut out, limit);
    push_u32(&mut out, window);
    out.extend_from_slice(&[if enabled { 1 } else { 0 }]);
    out.extend_from_slice(&(recipients.len() as u16).to_be_bytes());
    for i in 0..recipients.len() {
        let rb = strkey_bytes(&recipients.get(i).unwrap());
        out.extend_from_slice(&(rb.len() as u16).to_be_bytes());
        out.append(&rb);
    }
    out
}
