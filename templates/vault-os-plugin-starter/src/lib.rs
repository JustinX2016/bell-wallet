//! Bell Vault OS Plugin Starter Template
//! Implements the 3 required Vault OS lifecycle functions (`manifest`, `on_install`,
//! `on_uninstall`), a least-privilege `pre_check` policy hook, and `extend` for TTL upkeep.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    ActionSummary, ModuleManifest, PolicyVerdict, CAP_PRE_EXEC_HOOK, MODULE_KIND_POLICY_HOOK,
    TTL_EXTEND_TO, TTL_THRESHOLD, VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{contract, contractimpl, Address, Bytes, Env, Symbol};

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    #[inline(always)]
    pub fn MaxAmount(vault: Address) -> (u32, Address) {
        (1, vault)
    }
}

#[contract]
pub struct StarterPolicyModule;

#[contractimpl]
impl StarterPolicyModule {
    /// 1. Required: Declares plugin ABI version, unique ID, kind mask, and requested caps.
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "starter"),
            version: 1,
            kind_mask: MODULE_KIND_POLICY_HOOK,
            requested_caps: CAP_PRE_EXEC_HOOK,
        }
    }

    /// 2. Required: Runs when a Vault OS kernel installs this plugin.
    /// Optional 16-byte big-endian i128 config sets the per-transfer ceiling.
    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        let max_amount = if config.is_empty() {
            1_000_000_000i128 // default: 100 XLM (7 decimals)
        } else {
            if config.len() != 16 {
                panic!("config_len");
            }
            let mut b = [0u8; 16];
            config.copy_into_slice(&mut b);
            i128::from_be_bytes(b)
        };
        if max_amount < 0 {
            panic!("negative_max");
        }
        let key = DataKey::MaxAmount(vault);
        let ps = env.storage().persistent();
        ps.set(&key, &max_amount);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// 3. Required: Cleans up per-vault state when uninstalled.
    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        env.storage()
            .persistent()
            .remove(&DataKey::MaxAmount(vault));
    }

    /// Optional helper: keeps persistent plugin storage alive.
    pub fn extend(env: Env, vault: Address) {
        let key = DataKey::MaxAmount(vault);
        let ps = env.storage().persistent();
        if ps.has(&key) {
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    /// Policy hook called by Vault OS before executing a transfer.
    pub fn pre_check(
        env: Env,
        vault: Address,
        _caller: Address,
        action: ActionSummary,
    ) -> PolicyVerdict {
        // Enforce policy on ALL value-moving actions (ACTION_TRANSFER, ACTION_AUTH_TRANSFER,
        // and SEP-41 ACTION_CALL). Fail closed if config is missing or archived.
        if action.amount <= 0 && action.token.is_none() {
            return PolicyVerdict::Allow;
        }
        let max_amount = match env.storage().persistent().get::<_, i128>(&DataKey::MaxAmount(vault)) {
            Some(v) => v,
            None => return PolicyVerdict::Deny(1),
        };
        if action.amount > max_amount {
            return PolicyVerdict::Deny(1);
        }
        PolicyVerdict::Allow
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use bell_vault_sdk::{ACTION_AUTH_TRANSFER, ACTION_CALL, ACTION_TRANSFER};
    use soroban_sdk::testutils::Address as _;

    #[test]
    fn enforces_max_transfer_amount() {
        let env = Env::default();
        env.mock_all_auths();
        let mod_id = env.register(StarterPolicyModule, ());
        let client = StarterPolicyModuleClient::new(&env, &mod_id);
        let vault = Address::generate(&env);
        let caller = Address::generate(&env);
        let token = Address::generate(&env);

        let cfg = Bytes::from_slice(&env, &500i128.to_be_bytes());
        client.on_install(&vault, &cfg);
        assert_eq!(client.manifest().abi_version, VAULT_OS_ABI_VERSION);

        let ok_action = ActionSummary {
            kind: ACTION_TRANSFER,
            target: token.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            token: Some(token),
            recipient: None,
            amount: 400,
            auth_tier: 2,
        };
        assert_eq!(client.pre_check(&vault, &caller, &ok_action), PolicyVerdict::Allow);
        let over = ActionSummary { amount: 501, ..ok_action.clone() };
        assert_eq!(client.pre_check(&vault, &caller, &over), PolicyVerdict::Deny(1));
        let auth_over = ActionSummary { kind: ACTION_AUTH_TRANSFER, amount: 501, ..ok_action.clone() };
        assert_eq!(client.pre_check(&vault, &caller, &auth_over), PolicyVerdict::Deny(1));
        let call_over = ActionSummary { kind: ACTION_CALL, amount: 501, ..ok_action };
        assert_eq!(client.pre_check(&vault, &caller, &call_over), PolicyVerdict::Deny(1));
        // Missing config fails closed
        let uninit = Address::generate(&env);
        assert_eq!(client.pre_check(&uninit, &caller, &auth_over), PolicyVerdict::Deny(1));
    }
}
