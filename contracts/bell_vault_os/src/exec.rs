//! Execution router, Policy Hook pipeline, Kernel-enforced module spend caps,
//! PendingAction delay queue, and Guardian emergency freeze.

use bell_vault_sdk::{
    invoke_post_check, invoke_pre_check, ActionSummary, Execution, ModuleSpendCap, PendingAction,
    PolicyVerdict, ACTION_CALL, ACTION_TRANSFER, AUTH_TIER_MODULE, AUTH_TIER_OWNER, AUTH_TIER_PQ,
    CAP_EMERGENCY_FREEZE, CAP_EXEC_CALL, CAP_EXEC_TRANSFER, CAP_POST_EXEC_HOOK, CAP_PRE_EXEC_HOOK,
    CAP_RECOVERY, MAX_PENDING_ACTIONS, TTL_EXTEND_TO, TTL_THRESHOLD,
};
use soroban_sdk::{
    token, xdr::ToXdr, Address, Bytes, BytesN, Env, Map, Symbol, TryFromVal, Val, Vec,
};

use crate::storage::{
    auth_owner_or_pq, bump, enter_exec, exit_exec, find_module, has_pq, push_i128,
    read_module_gen, read_modules, read_owner, read_pending_actions, read_u64_or,
    require_not_frozen, strkey_bytes, verify_pq, window_start_for, write_pending_actions,
    ActionCancelled, ActionExecuted, ActionQueued, DataKey, VaultFrozen, VaultTransfer,
    ACT_CANCEL_PENDING, ACT_EXEC_PQ, ACT_TRANSFER_PQ,
};

pub fn is_sep41_mutating_fn(env: &Env, fn_name: &Symbol) -> bool {
    *fn_name == Symbol::new(env, "transfer")
        || *fn_name == Symbol::new(env, "transfer_from")
        || *fn_name == Symbol::new(env, "approve")
        || *fn_name == Symbol::new(env, "burn")
        || *fn_name == Symbol::new(env, "burn_from")
}

pub fn parse_sep41_action(
    env: &Env,
    target: &Address,
    fn_name: &Symbol,
    args: &Vec<Val>,
) -> Option<(Option<Address>, i128)> {
    let s_t = Symbol::new(env, "transfer");
    let s_tf = Symbol::new(env, "transfer_from");
    let s_ap = Symbol::new(env, "approve");
    let s_b = Symbol::new(env, "burn");
    let s_bf = Symbol::new(env, "burn_from");
    let (to_idx_opt, amt_idx) = if *fn_name == s_t {
        (Some(1u32), 2u32)
    } else if *fn_name == s_tf {
        (Some(2u32), 3u32)
    } else if *fn_name == s_ap {
        (Some(1u32), 2u32)
    } else if *fn_name == s_b {
        (None, 1u32)
    } else if *fn_name == s_bf {
        (None, 2u32)
    } else {
        return None;
    };
    let _ = target;
    let to = to_idx_opt.and_then(|idx| {
        args.get(idx).and_then(|v| {
            Address::try_from_val(env, &v)
                .ok()
                .or_else(|| soroban_sdk::MuxedAddress::try_from_val(env, &v).ok().map(|m| m.address()))
        })
    });
    let amt = args
        .get(amt_idx)
        .and_then(|v| i128::try_from_val(env, &v).ok())
        .unwrap_or_else(|| panic!("bad_sep41_amt"));
    if amt < 0 {
        panic!("bad_sep41_amt");
    }
    Some((to, amt))
}

pub fn reserved_for_token(env: &Env, token: &Address) -> i128 {
    let list = read_pending_actions(env);
    let mut sum: i128 = 0;
    for i in 0..list.len() {
        let p = list.get(i).unwrap();
        if p.token == *token {
            sum = sum.saturating_add(p.amount);
        }
    }
    sum
}

pub fn eval_pre_hooks(
    env: &Env,
    skip_module: Option<&Address>,
    caller: &Address,
    action: &ActionSummary,
) -> u32 {
    let mods = read_modules(env);
    let me = env.current_contract_address();
    let mut max_delay: u32 = 0;
    for i in 0..mods.len() {
        let m = mods.get(i).unwrap();
        if !m.enabled || (m.granted_caps & CAP_PRE_EXEC_HOOK) == 0 {
            continue;
        }
        if skip_module == Some(&m.addr) {
            continue;
        }
        enter_exec(env);
        let verdict = invoke_pre_check(env, &m.addr, &me, caller, action);
        exit_exec(env);
        match verdict {
            PolicyVerdict::Allow => {}
            PolicyVerdict::Deny(_) => panic!("policy_deny"),
            PolicyVerdict::RequireStepUp(req_tier) => {
                if action.auth_tier < req_tier {
                    panic!("step_up_required");
                }
            }
            PolicyVerdict::RequireDelay(d) => {
                if d > max_delay {
                    max_delay = d;
                }
            }
        }
    }
    max_delay
}

pub fn run_post_hooks(
    env: &Env,
    skip_module: Option<&Address>,
    caller: &Address,
    action: &ActionSummary,
) {
    let mods = read_modules(env);
    let me = env.current_contract_address();
    for i in 0..mods.len() {
        let m = mods.get(i).unwrap();
        if !m.enabled || (m.granted_caps & CAP_POST_EXEC_HOOK) == 0 {
            continue;
        }
        if skip_module == Some(&m.addr) {
            continue;
        }
        enter_exec(env);
        invoke_post_check(env, &m.addr, &me, caller, action);
        exit_exec(env);
    }
}

fn check_and_take_module_cap(env: &Env, module: &Address, token: &Address, amount: i128) {
    let gen = read_module_gen(env, module);
    let key = DataKey::ModuleCap(module.clone(), gen, token.clone());
    let ps = env.storage().persistent();
    let mut cap: ModuleSpendCap = ps.get(&key).unwrap_or_else(|| panic!("no_cap"));
    let now = env.ledger().sequence();
    let cur_win = window_start_for(now, cap.window_start, cap.window_ledgers);
    let prev = if cur_win == cap.window_start {
        cap.spent
    } else {
        cap.window_start = cur_win;
        0
    };
    let next = prev.checked_add(amount).unwrap_or_else(|| panic!("overflow"));
    if next > cap.limit {
        panic!("cap_exceeded");
    }
    cap.spent = next;
    ps.set(&key, &cap);
    ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn queue_or_send(
    env: &Env,
    caller: &Address,
    token: &Address,
    to: &Address,
    amount: i128,
    auth_tier: u32,
    delay: u32,
    action: &ActionSummary,
    skip_module: Option<&Address>,
) -> u64 {
    let me = env.current_contract_address();
    let client = token::TokenClient::new(env, token);
    let res = reserved_for_token(env, token);
    let avail = client.balance(&me).saturating_sub(res);
    if avail < amount {
        panic!("reserved");
    }
    if delay > 0 && auth_tier < AUTH_TIER_PQ {
        let mut list = read_pending_actions(env);
        if list.len() >= MAX_PENDING_ACTIONS {
            panic!("pending_full");
        }
        let id = read_u64_or(env, DataKey::NextActionId, 1);
        env.storage()
            .instance()
            .set(&DataKey::NextActionId, &id.saturating_add(1));
        let now = env.ledger().sequence();
        let execute_after = now.saturating_add(delay);
        list.push_back(PendingAction {
            id,
            token: token.clone(),
            recipient: to.clone(),
            amount,
            queued_at: now,
            execute_after,
            initiated_by: caller.clone(),
        });
        write_pending_actions(env, &list);
        bump(env);
        ActionQueued {
            id,
            token: token.clone(),
            recipient: to.clone(),
            amount,
            execute_after,
        }
        .publish(env);
        return id;
    }

    enter_exec(env);
    client.transfer(&me, to, &amount);
    exit_exec(env);
    run_post_hooks(env, skip_module, caller, action);
    bump(env);
    VaultTransfer {
        caller: caller.clone(),
        token: token.clone(),
        recipient: to.clone(),
        amount,
        auth_tier,
    }
    .publish(env);
    0
}

fn transfer_payload(token: &Address, to: &Address, amount: i128) -> Bytes {
    let mut p = strkey_bytes(token);
    p.append(&strkey_bytes(to));
    push_i128(&mut p, amount);
    p
}

pub fn transfer(
    env: &Env,
    token: Address,
    to: Address,
    amount: i128,
    sig_mldsa: Option<BytesN<2420>>,
) -> u64 {
    require_not_frozen(env);
    if amount <= 0 {
        panic!("amount");
    }
    let (caller, auth_tier) = match sig_mldsa {
        Some(sig) => {
            let p = transfer_payload(&token, &to, amount);
            verify_pq(env, ACT_TRANSFER_PQ, &p, &sig);
            (env.current_contract_address(), AUTH_TIER_PQ)
        }
        None => {
            let owner = read_owner(env);
            owner.require_auth();
            (owner, AUTH_TIER_OWNER)
        }
    };
    let action = ActionSummary {
        kind: ACTION_TRANSFER,
        target: token.clone(),
        fn_name: Symbol::new(env, "transfer"),
        token: Some(token.clone()),
        recipient: Some(to.clone()),
        amount,
        auth_tier,
    };
    let delay = eval_pre_hooks(env, None, &caller, &action);
    queue_or_send(env, &caller, &token, &to, amount, auth_tier, delay, &action, None)
}

fn exec_payload(env: &Env, exec: &Execution) -> Bytes {
    // Canonical XDR digest binds target, fn_name string, and ALL serialized arguments.
    let hash = env.crypto().sha256(&exec.clone().to_xdr(env));
    Bytes::from_slice(env, &hash.to_array())
}

fn check_sep41_reserve(env: &Env, token: &Address, amount: i128) {
    if amount <= 0 {
        return;
    }
    let res = reserved_for_token(env, token);
    if res > 0 {
        let me = env.current_contract_address();
        let avail = token::TokenClient::new(env, token).balance(&me).saturating_sub(res);
        if avail < amount {
            panic!("reserved");
        }
    }
}

pub fn execute(env: &Env, exec: Execution, sig_mldsa: Option<BytesN<2420>>) -> Val {
    require_not_frozen(env);
    let me = env.current_contract_address();
    if exec.target == me {
        panic!("self_call");
    }
    let (caller, auth_tier) = match sig_mldsa {
        Some(sig) => {
            let p = exec_payload(env, &exec);
            verify_pq(env, ACT_EXEC_PQ, &p, &sig);
            (me, AUTH_TIER_PQ)
        }
        None => {
            if has_pq(env) {
                panic!("pq_sig");
            }
            let owner = read_owner(env);
            owner.require_auth();
            (owner, AUTH_TIER_OWNER)
        }
    };
    let (tok_opt, to_opt, amt) = match parse_sep41_action(env, &exec.target, &exec.fn_name, &exec.args) {
        Some((to, a)) => {
            check_sep41_reserve(env, &exec.target, a);
            (Some(exec.target.clone()), to, a.max(0))
        }
        None => (None, None, 0),
    };
    let action = ActionSummary {
        kind: ACTION_CALL,
        target: exec.target.clone(),
        fn_name: exec.fn_name.clone(),
        token: tok_opt,
        recipient: to_opt,
        amount: amt,
        auth_tier,
    };
    let delay = eval_pre_hooks(env, None, &caller, &action);
    if delay > 0 && auth_tier < AUTH_TIER_PQ {
        panic!("delay_not_supported_for_call");
    }
    enter_exec(env);
    let res: Val = env.invoke_contract(&exec.target, &exec.fn_name, exec.args);
    exit_exec(env);
    run_post_hooks(env, None, &caller, &action);
    bump(env);
    res
}

pub fn execute_batch(env: &Env, execs: Vec<Execution>, sig_mldsa: Option<BytesN<2420>>) -> Vec<Val> {
    require_not_frozen(env);
    let me = env.current_contract_address();
    let (caller, auth_tier) = match sig_mldsa {
        Some(sig) => {
            let mut p = Bytes::new(env);
            p.extend_from_slice(&execs.len().to_be_bytes());
            for i in 0..execs.len() {
                p.append(&exec_payload(env, &execs.get(i).unwrap()));
            }
            verify_pq(env, ACT_EXEC_PQ, &p, &sig);
            (me.clone(), AUTH_TIER_PQ)
        }
        None => {
            if has_pq(env) {
                panic!("pq_sig");
            }
            let owner = read_owner(env);
            owner.require_auth();
            (owner, AUTH_TIER_OWNER)
        }
    };
    let mut out = Vec::new(env);
    let mut approved_cumulative: Map<Address, i128> = Map::new(env);
    let s_approve = Symbol::new(env, "approve");
    for i in 0..execs.len() {
        let exec = execs.get(i).unwrap();
        if exec.target == me {
            panic!("self_call");
        }
        let (tok_opt, to_opt, amt) = match parse_sep41_action(env, &exec.target, &exec.fn_name, &exec.args) {
            Some((to, a)) => {
                let prev_app = approved_cumulative.get(exec.target.clone()).unwrap_or(0);
                let needed = prev_app.checked_add(a).unwrap_or_else(|| panic!("overflow"));
                check_sep41_reserve(env, &exec.target, needed);
                if exec.fn_name == s_approve && a > 0 {
                    approved_cumulative.set(exec.target.clone(), needed);
                }
                (Some(exec.target.clone()), to, a.max(0))
            }
            None => (None, None, 0),
        };
        let action = ActionSummary {
            kind: ACTION_CALL,
            target: exec.target.clone(),
            fn_name: exec.fn_name.clone(),
            token: tok_opt,
            recipient: to_opt,
            amount: amt,
            auth_tier,
        };
        let delay = eval_pre_hooks(env, None, &caller, &action);
        if delay > 0 && auth_tier < AUTH_TIER_PQ {
            panic!("delay_not_supported_for_call");
        }
        enter_exec(env);
        let res: Val = env.invoke_contract(&exec.target, &exec.fn_name, exec.args);
        exit_exec(env);
        run_post_hooks(env, None, &caller, &action);
        out.push_back(res);
    }
    bump(env);
    out
}

pub fn module_transfer(
    env: &Env,
    module: Address,
    token: Address,
    to: Address,
    amount: i128,
) -> u64 {
    require_not_frozen(env);
    if amount <= 0 {
        panic!("amount");
    }
    module.require_auth();
    let (_, m) = find_module(env, &module).unwrap_or_else(|| panic!("no_mod"));
    if !m.enabled || (m.granted_caps & CAP_EXEC_TRANSFER) == 0 {
        panic!("no_cap");
    }
    check_and_take_module_cap(env, &module, &token, amount);
    let action = ActionSummary {
        kind: ACTION_TRANSFER,
        target: token.clone(),
        fn_name: Symbol::new(env, "transfer"),
        token: Some(token.clone()),
        recipient: Some(to.clone()),
        amount,
        auth_tier: AUTH_TIER_MODULE,
    };
    let delay = eval_pre_hooks(env, Some(&module), &module, &action);
    queue_or_send(
        env,
        &module,
        &token,
        &to,
        amount,
        AUTH_TIER_MODULE,
        delay,
        &action,
        Some(&module),
    )
}

pub fn module_execute(env: &Env, module: Address, exec: Execution) -> Val {
    require_not_frozen(env);
    module.require_auth();
    let me = env.current_contract_address();
    if exec.target == me || find_module(env, &exec.target).is_some() {
        panic!("forbidden_target");
    }
    // Block SEP-41 mutating token calls here: executors MUST use module_transfer()
    // so ModuleSpendCap, reservations, and policy hooks are always enforced.
    if is_sep41_mutating_fn(env, &exec.fn_name) {
        panic!("use_module_transfer");
    }
    let (_, m) = find_module(env, &module).unwrap_or_else(|| panic!("no_mod"));
    if !m.enabled || (m.granted_caps & CAP_EXEC_CALL) == 0 {
        panic!("no_cap");
    }
    let action = ActionSummary {
        kind: ACTION_CALL,
        target: exec.target.clone(),
        fn_name: exec.fn_name.clone(),
        token: None,
        recipient: None,
        amount: 0,
        auth_tier: AUTH_TIER_MODULE,
    };
    let delay = eval_pre_hooks(env, Some(&module), &module, &action);
    if delay > 0 {
        panic!("delay_not_supported_for_call");
    }
    enter_exec(env);
    let res: Val = env.invoke_contract(&exec.target, &exec.fn_name, exec.args);
    exit_exec(env);
    run_post_hooks(env, Some(&module), &module, &action);
    bump(env);
    res
}

pub fn module_rotate_owner(env: &Env, module: Address, new_owner: Address) {
    module.require_auth();
    if new_owner == env.current_contract_address() {
        panic!("self_owner");
    }
    let (_, m) = find_module(env, &module).unwrap_or_else(|| panic!("no_mod"));
    if !m.enabled || (m.granted_caps & CAP_RECOVERY) == 0 {
        panic!("no_cap");
    }
    let store = env.storage().instance();
    store.set(&DataKey::Owner, &new_owner);
    store.remove(&DataKey::PendingActions);
    store.remove(&DataKey::PendingInstall);
    store.remove(&DataKey::PendingUpgrade);
    bump(env);
}

pub fn module_unfreeze(env: &Env, module: Address) {
    module.require_auth();
    let (_, m) = find_module(env, &module).unwrap_or_else(|| panic!("no_mod"));
    if !m.enabled || (m.granted_caps & CAP_RECOVERY) == 0 {
        panic!("no_cap");
    }
    env.storage().instance().set(&DataKey::Frozen, &false);
    bump(env);
    VaultFrozen {
        frozen: false,
        reason_code: 0,
    }
    .publish(env);
}

pub fn module_reset_pq(env: &Env, module: Address) {
    module.require_auth();
    let (_, m) = find_module(env, &module).unwrap_or_else(|| panic!("no_mod"));
    if !m.enabled || (m.granted_caps & CAP_RECOVERY) == 0 {
        panic!("no_cap");
    }
    env.storage().instance().remove(&DataKey::MldsaPk);
    bump(env);
}

pub fn module_freeze(env: &Env, module: Address, reason_code: u32) {
    module.require_auth();
    let (_, m) = find_module(env, &module).unwrap_or_else(|| panic!("no_mod"));
    if !m.enabled || (m.granted_caps & CAP_EMERGENCY_FREEZE) == 0 {
        panic!("no_cap");
    }
    let store = env.storage().instance();
    store.set(&DataKey::Frozen, &true);
    store.remove(&DataKey::PendingActions);
    store.remove(&DataKey::PendingInstall);
    store.remove(&DataKey::PendingUpgrade);
    bump(env);
    VaultFrozen {
        frozen: true,
        reason_code,
    }
    .publish(env);
}

pub fn execute_pending(env: &Env, action_id: u64) {
    require_not_frozen(env);
    let mut list = read_pending_actions(env);
    let mut found: Option<(u32, PendingAction)> = None;
    for i in 0..list.len() {
        let p = list.get(i).unwrap();
        if p.id == action_id {
            found = Some((i, p));
            break;
        }
    }
    let (idx, p) = found.unwrap_or_else(|| panic!("no_pending"));
    if env.ledger().sequence() < p.execute_after {
        panic!("delay_wait");
    }
    let me = env.current_contract_address();
    let owner = read_owner(env);
    let (auth_tier, skip_mod) = if p.initiated_by == owner {
        (AUTH_TIER_OWNER, None)
    } else {
        // VOS-01: Module-queued PendingActions execute at AUTH_TIER_MODULE and MUST abort if
        // the initiating module was paused (set_module_enabled(false)), lost CAP_EXEC_TRANSFER,
        // or was uninstalled (or if a rotated-out old owner initiated the action).
        match find_module(env, &p.initiated_by) {
            Some((_, m)) if m.enabled && (m.granted_caps & CAP_EXEC_TRANSFER) != 0 => {
                (AUTH_TIER_MODULE, Some(&p.initiated_by))
            }
            _ => panic!("mod_disabled"),
        }
    };
    let post_action = ActionSummary {
        kind: ACTION_TRANSFER,
        target: p.token.clone(),
        fn_name: Symbol::new(env, "transfer"),
        token: Some(p.token.clone()),
        recipient: Some(p.recipient.clone()),
        amount: p.amount,
        auth_tier,
    };
    // M-03: Re-evaluate pre_check hooks on execution (ignoring RequireDelay since the cooldown
    // already elapsed) so queued PendingActions cannot bypass rolling VelocityGuard caps.
    let mods = read_modules(env);
    for i in 0..mods.len() {
        let m = mods.get(i).unwrap();
        if !m.enabled || (m.granted_caps & CAP_PRE_EXEC_HOOK) == 0 {
            continue;
        }
        if skip_mod == Some(&m.addr) {
            continue;
        }
        enter_exec(env);
        let verdict = invoke_pre_check(env, &m.addr, &me, &p.initiated_by, &post_action);
        exit_exec(env);
        match verdict {
            PolicyVerdict::Allow | PolicyVerdict::RequireDelay(_) => {}
            PolicyVerdict::Deny(_) => panic!("policy_deny"),
            PolicyVerdict::RequireStepUp(req_tier) => {
                if post_action.auth_tier < req_tier {
                    panic!("step_up_required");
                }
            }
        }
    }
    list.remove(idx);
    write_pending_actions(env, &list);
    enter_exec(env);
    token::TokenClient::new(env, &p.token).transfer(&me, &p.recipient, &p.amount);
    exit_exec(env);
    run_post_hooks(env, skip_mod, &p.initiated_by, &post_action);
    bump(env);
    ActionExecuted {
        id: p.id,
        token: p.token,
        recipient: p.recipient,
        amount: p.amount,
    }
    .publish(env);
}

pub fn cancel_pending(env: &Env, action_id: u64, sig_mldsa: Option<BytesN<2420>>) {
    let mut list = read_pending_actions(env);
    let mut idx_opt: Option<u32> = None;
    for i in 0..list.len() {
        if list.get(i).unwrap().id == action_id {
            idx_opt = Some(i);
            break;
        }
    }
    let idx = idx_opt.unwrap_or_else(|| panic!("no_pending"));
    if sig_mldsa.is_some() {
        let mut p = Bytes::new(env);
        p.extend_from_slice(&action_id.to_be_bytes());
        auth_owner_or_pq(env, ACT_CANCEL_PENDING, &p, sig_mldsa);
    } else {
        // Owner may always cancel a queued pending action before execution.
        read_owner(env).require_auth();
    }
    list.remove(idx);
    write_pending_actions(env, &list);
    bump(env);
    ActionCancelled { id: action_id }.publish(env);
}
