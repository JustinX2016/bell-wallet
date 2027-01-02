//! Multi-slot Undo Send queue (`MAX_PENDING_SENDS = 4`) stored in a single instance `Vec<PendingSend>`.

use soroban_sdk::{auth::Context, Address, Bytes, BytesN, Env, Symbol, TryFromVal, Vec};

use crate::storage::{
    asset_id, authorize_guardian, budget_epoch, bump, current_window_start, inst_del, only_active,
    passive_checkin, push, push_i128, push_u32, read_mode, read_owner, read_u32, read_u32_or,
    require_init, require_not_frozen, require_shield, require_solo, set_i128, set_u64,
    strkey_bytes, token_balance, verify_passkey_webauthn, CancelAuth, DataKey, PendingSend,
    PendingSendEvent, SentEvent, WalletAuthError, ACT_CANCEL_PENDING, ACT_EXEC_PENDING_PQ,
    ASSET_XLM, CHANNEL_SEND_PQ, MAX_PENDING_SENDS, MODE_SHIELD,
};

#[inline(never)]
pub fn read_all(env: &Env) -> Vec<PendingSend> {
    env.storage()
        .instance()
        .get(&DataKey::PendingSends)
        .unwrap_or_else(|| Vec::new(env))
}

#[inline(never)]
fn write_all(env: &Env, list: &Vec<PendingSend>) {
    if list.is_empty() {
        inst_del(env, DataKey::PendingSends);
    } else {
        env.storage().instance().set(&DataKey::PendingSends, list);
    }
}

pub fn has_pending_sends(env: &Env) -> bool {
    !read_all(env).is_empty()
}

pub fn get_oldest(env: &Env) -> Option<PendingSend> {
    let list = read_all(env);
    if list.is_empty() {
        None
    } else {
        Some(list.get(0).unwrap())
    }
}

pub fn clear_all(env: &Env) {
    inst_del(env, DataKey::PendingSends);
}

#[inline(never)]
pub fn reserved_for(env: &Env, asset: u32) -> i128 {
    let list = read_all(env);
    let mut sum: i128 = 0;
    for i in 0..list.len() {
        let p = list.get(i).unwrap();
        if p.asset == asset {
            sum = sum.saturating_add(p.amount);
        }
    }
    sum
}

pub fn require_unreserved(env: &Env, asset: u32, amount: i128) {
    let res = reserved_for(env, asset);
    if res > 0 && token_balance(env, asset).saturating_sub(res) < amount {
        panic!("reserved");
    }
}

/// Returns `(is_transfer, to_arg_idx, amount_arg_idx)` for SEP-41 mutating token methods.
pub fn sep41_indices(env: &Env, fn_name: &Symbol) -> Option<(bool, Option<u32>, u32)> {
    let s_t = soroban_sdk::symbol_short!("transfer");
    let s_tf = Symbol::new(env, "transfer_from");
    let s_ap = soroban_sdk::symbol_short!("approve");
    let s_b = soroban_sdk::symbol_short!("burn");
    let s_bf = soroban_sdk::symbol_short!("burn_from");
    if *fn_name == s_t {
        Some((true, Some(1), 2))
    } else if *fn_name == s_tf {
        Some((true, Some(2), 3))
    } else if *fn_name == s_ap {
        Some((false, Some(1), 2))
    } else if *fn_name == s_bf {
        Some((false, None, 2))
    } else if *fn_name == s_b {
        Some((false, None, 1))
    } else {
        None
    }
}

pub fn enforce_pending_reservation(
    env: &Env,
    contexts: &Vec<Context>,
) -> Result<(), WalletAuthError> {
    let list = read_all(env);
    if list.is_empty() {
        return Ok(());
    }
    let mut seen_asset = [false; 7];
    for i in 0..list.len() {
        let p = list.get(i).unwrap();
        let a = p.asset as usize;
        if a >= 7 || seen_asset[a] {
            continue;
        }
        seen_asset[a] = true;
        let target_token = asset_id(env, p.asset);
        let res = reserved_for(env, p.asset);
        let mut total: i128 = 0;
        for ctx in contexts.iter() {
            if let Context::Contract(c) = ctx {
                if c.contract != target_token {
                    continue;
                }
                let (_, _, idx) = match sep41_indices(env, &c.fn_name) {
                    Some(x) => x,
                    None => continue,
                };
                let v = c.args.get(idx).ok_or(WalletAuthError::UnauthorizedTransfer)?;
                let amt = i128::try_from_val(env, &v)
                    .map_err(|_| WalletAuthError::UnauthorizedTransfer)?;
                if amt < 0 {
                    return Err(WalletAuthError::UnauthorizedTransfer);
                }
                total = total
                    .checked_add(amt)
                    .ok_or(WalletAuthError::UnauthorizedTransfer)?;
            }
        }
        if total > 0 && token_balance(env, p.asset).saturating_sub(res) < total {
            return Err(WalletAuthError::UnauthorizedTransfer);
        }
    }
    Ok(())
}

#[inline(never)]
fn find_slot(list: &Vec<PendingSend>, send_id: u64) -> (u32, PendingSend) {
    for i in 0..list.len() {
        let p = list.get(i).unwrap();
        if p.id == send_id {
            return (i, p);
        }
    }
    panic!("no_pending");
}

#[inline(never)]
fn cancel_payload(env: &Env, p: &PendingSend, bind_id: bool) -> Bytes {
    let mut out = Bytes::new(env);
    if bind_id {
        out.extend_from_slice(&p.id.to_be_bytes());
    }
    push_u32(&mut out, p.queued_at);
    push_u32(&mut out, p.asset);
    push_i128(&mut out, p.amount);
    out.append(&strkey_bytes(&p.to));
    out
}

#[inline(never)]
pub fn finalize_or_queue_send(
    env: &Env,
    to: Address,
    asset: u32,
    amount: i128,
    channel: u32,
    mode_shield: bool,
    counted_untrusted: bool,
) {
    let delay = read_u32_or(env, &DataKey::UndoDelay, 0);
    if delay == 0 {
        require_unreserved(env, asset, amount);
        push(env, asset, &to, amount);
        passive_checkin(env);
        bump(env);
        SentEvent {
            to,
            asset,
            amount,
            channel,
        }
        .publish(env);
        return;
    }
    queue_send_with_delay(
        env,
        to,
        asset,
        amount,
        channel,
        mode_shield,
        counted_untrusted,
        delay,
    );
}

#[inline(never)]
#[allow(clippy::too_many_arguments)]
pub fn queue_send_with_delay(
    env: &Env,
    to: Address,
    asset: u32,
    amount: i128,
    channel: u32,
    mode_shield: bool,
    counted_untrusted: bool,
    delay: u32,
) {
    let mut list = read_all(env);
    if list.len() >= MAX_PENDING_SENDS {
        panic!("pending_full");
    }
    if amount <= 0 {
        panic!("amount");
    }
    if token_balance(env, asset).saturating_sub(reserved_for(env, asset)) < amount {
        panic!("balance");
    }
    let now = env.ledger().sequence();
    let win_start = if mode_shield {
        current_window_start(env, now)
    } else {
        0
    };
    let execute_after = now.saturating_add(delay);
    let send_id: u64 = env
        .storage()
        .instance()
        .get(&DataKey::NextPendingId)
        .unwrap_or(1);
    set_u64(env, DataKey::NextPendingId, send_id.saturating_add(1));
    let p = PendingSend {
        id: send_id,
        to: to.clone(),
        asset,
        amount,
        queued_at: now,
        execute_after,
        channel,
        budget_win_start: win_start,
        counted_untrusted,
    };
    list.push_back(p);
    write_all(env, &list);
    passive_checkin(env);
    bump(env);
    PendingSendEvent {
        state: 1,
        to,
        asset,
        amount,
        execute_after,
    }
    .publish(env);
}

#[inline(never)]
pub fn cancel_slot(env: &Env, send_id: u64, auth: CancelAuth, bind_id: bool) {
    require_init(env);
    let mut list = read_all(env);
    let (idx, p) = find_slot(&list, send_id);
    match auth {
        CancelAuth::Owner => read_owner(env).require_auth(),
        CancelAuth::Mldsa(sig) => {
            require_shield(env);
            require_solo(env);
            let payload = cancel_payload(env, &p, bind_id);
            authorize_guardian(env, 0, ACT_CANCEL_PENDING, &payload, &sig);
        }
        CancelAuth::PasskeyWebAuthn(auth_data, client_data_json, sig) => {
            if read_mode(env) == MODE_SHIELD {
                require_solo(env);
            }
            let payload = cancel_payload(env, &p, bind_id);
            verify_passkey_webauthn(
                env,
                ACT_CANCEL_PENDING,
                &payload,
                &auth_data,
                &client_data_json,
                &sig,
            );
        }
    }
    list.remove(idx);
    write_all(env, &list);
    if read_mode(env) == MODE_SHIELD {
        let store = env.storage().instance();
        let now = env.ledger().sequence();
        let cur_win = current_window_start(env, now);
        if cur_win == p.budget_win_start {
            if store.get::<_, u32>(&DataKey::AssetWindowStart(p.asset)) == Some(cur_win) {
                let cur = store
                    .get::<_, i128>(&DataKey::AssetSpent(p.asset))
                    .unwrap_or(0);
                let next = cur.saturating_sub(p.amount);
                set_i128(env, DataKey::AssetSpent(p.asset), next);
                if p.asset == ASSET_XLM {
                    let ep = budget_epoch(
                        now,
                        read_u32(env, &DataKey::BudgetStart),
                        read_u32(env, &DataKey::BudgetLedgers),
                    );
                    if read_u32(env, &DataKey::SpentEpoch) == ep {
                        set_i128(env, DataKey::Spent, next);
                    }
                }
            }
            if p.counted_untrusted
                && store.get::<_, u32>(&DataKey::UntrustedWindowStart(p.asset)) == Some(cur_win)
            {
                let cur_u = store
                    .get::<_, i128>(&DataKey::UntrustedSpent(p.asset))
                    .unwrap_or(0);
                set_i128(
                    env,
                    DataKey::UntrustedSpent(p.asset),
                    cur_u.saturating_sub(p.amount),
                );
            }
        }
    }
    bump(env);
    PendingSendEvent {
        state: 3,
        to: p.to,
        asset: p.asset,
        amount: p.amount,
        execute_after: p.execute_after,
    }
    .publish(env);
}

#[inline(never)]
pub fn execute_slot(env: &Env, send_id: u64) {
    require_init(env);
    require_not_frozen(env);
    let mut list = read_all(env);
    let (idx, p) = find_slot(&list, send_id);
    if p.channel == CHANNEL_SEND_PQ {
        panic!("sig");
    }
    if read_mode(env) == MODE_SHIELD {
        only_active(env);
        if p.channel != 0 {
            require_solo(env);
        }
    }
    if env.ledger().sequence() < p.execute_after {
        panic!("undo_wait");
    }
    list.remove(idx);
    write_all(env, &list);
    push(env, p.asset, &p.to, p.amount);
    bump(env);
    SentEvent {
        to: p.to.clone(),
        asset: p.asset,
        amount: p.amount,
        channel: p.channel,
    }
    .publish(env);
    PendingSendEvent {
        state: 2,
        to: p.to,
        asset: p.asset,
        amount: p.amount,
        execute_after: p.execute_after,
    }
    .publish(env);
}

#[inline(never)]
pub fn execute_slot_pq(env: &Env, send_id: u64, sig_mldsa: &BytesN<2420>) {
    require_init(env);
    require_not_frozen(env);
    require_shield(env);
    require_solo(env);
    only_active(env);
    let mut list = read_all(env);
    let (idx, p) = find_slot(&list, send_id);
    if p.channel != CHANNEL_SEND_PQ {
        panic!("channel");
    }
    if env.ledger().sequence() < p.execute_after {
        panic!("undo_wait");
    }
    let mut payload = Bytes::new(env);
    payload.extend_from_slice(&p.id.to_be_bytes());
    payload.extend_from_slice(&[p.asset as u8]);
    push_i128(&mut payload, p.amount);
    payload.append(&strkey_bytes(&p.to));
    authorize_guardian(env, 0, ACT_EXEC_PENDING_PQ, &payload, sig_mldsa);
    list.remove(idx);
    write_all(env, &list);
    push(env, p.asset, &p.to, p.amount);
    bump(env);
    SentEvent {
        to: p.to.clone(),
        asset: p.asset,
        amount: p.amount,
        channel: p.channel,
    }
    .publish(env);
    PendingSendEvent {
        state: 2,
        to: p.to,
        asset: p.asset,
        amount: p.amount,
        execute_after: p.execute_after,
    }
    .publish(env);
}
