//! Bell Vault OS — On-chain Module Registry with manifest validation and audit tiers.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    invoke_manifest, RegistryEntry, AUDIT_AUDITED, AUDIT_COMMUNITY, AUDIT_REVOKED, AUDIT_VERIFIED,
    CAP_ALL_KNOWN, TTL_EXTEND_TO, TTL_THRESHOLD, VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, Address, Bytes, BytesN, Env, Symbol, Vec,
};

const MAX_REGISTRY_ENTRIES: u32 = 256;
const ADMIN_ROTATION_TIMELOCK: u32 = 17_280;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingAdmin {
    pub candidate: Address,
    pub executable_at: u32,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    pub const Admin: u32 = 1;
    pub const Index: u32 = 2;
    pub const PendingAdmin: u32 = 3;
    #[inline(always)]
    pub fn Entry(module: Address) -> (u32, Address) {
        (1, module)
    }
}

#[contractevent(topics = ["adm_prop"], data_format = "vec")]
#[derive(Clone)]
pub struct AdminProposed {
    pub candidate: Address,
    pub executable_at: u32,
}

#[contractevent(topics = ["adm_rot"], data_format = "vec")]
#[derive(Clone)]
pub struct AdminRotated {
    pub old_admin: Address,
    pub new_admin: Address,
}

#[contractevent(topics = ["mod_reg"], data_format = "vec")]
#[derive(Clone)]
pub struct ModuleRegistered {
    pub module: Address,
    pub id: Symbol,
    pub version: u32,
    pub audit_tier: u32,
}

#[contractevent(topics = ["mod_tier"], data_format = "vec")]
#[derive(Clone)]
pub struct ModuleTierUpdated {
    pub module: Address,
    pub audit_tier: u32,
}

fn bump(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn require_init(env: &Env) {
    if !env.storage().instance().has(&DataKey::Admin) {
        panic!("init");
    }
}

fn read_admin(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Admin).unwrap()
}

fn read_index(env: &Env) -> Vec<Address> {
    env.storage()
        .instance()
        .get(&DataKey::Index)
        .unwrap_or_else(|| Vec::new(env))
}

#[contract]
pub struct BellModuleRegistry;

#[contractimpl]
impl BellModuleRegistry {
    pub fn init(env: Env, admin: Address) {
        if env.storage().instance().has(&DataKey::Admin) {
            panic!("init");
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage()
            .instance()
            .set(&DataKey::Index, &Vec::<Address>::new(&env));
        bump(&env);
    }

    pub fn extend(env: Env) {
        require_init(&env);
        bump(&env);
    }

    pub fn get_admin(env: Env) -> Address {
        require_init(&env);
        read_admin(&env)
    }

    pub fn get_pending_admin(env: Env) -> Option<PendingAdmin> {
        require_init(&env);
        env.storage().instance().get(&DataKey::PendingAdmin)
    }

    pub fn propose_admin(env: Env, new_admin: Address) -> u32 {
        require_init(&env);
        let cur = read_admin(&env);
        cur.require_auth();
        if new_admin == cur {
            panic!("same_admin");
        }
        let executable_at = env.ledger().sequence().saturating_add(ADMIN_ROTATION_TIMELOCK);
        env.storage().instance().set(
            &DataKey::PendingAdmin,
            &PendingAdmin {
                candidate: new_admin.clone(),
                executable_at,
            },
        );
        bump(&env);
        AdminProposed {
            candidate: new_admin,
            executable_at,
        }
        .publish(&env);
        executable_at
    }

    pub fn cancel_admin_rotation(env: Env) {
        require_init(&env);
        read_admin(&env).require_auth();
        env.storage().instance().remove(&DataKey::PendingAdmin);
        bump(&env);
    }

    pub fn accept_admin(env: Env) {
        require_init(&env);
        let pending: PendingAdmin = env
            .storage()
            .instance()
            .get(&DataKey::PendingAdmin)
            .unwrap_or_else(|| panic!("no_pending_admin"));
        pending.candidate.require_auth();
        if env.ledger().sequence() < pending.executable_at {
            panic!("timelock");
        }
        let old_admin = read_admin(&env);
        env.storage().instance().set(&DataKey::Admin, &pending.candidate);
        env.storage().instance().remove(&DataKey::PendingAdmin);
        bump(&env);
        AdminRotated {
            old_admin,
            new_admin: pending.candidate,
        }
        .publish(&env);
    }

    pub fn register_module(
        env: Env,
        author: Address,
        module_addr: Address,
        wasm_hash: BytesN<32>,
        audit_tier: u32,
        metadata_uri: Bytes,
    ) {
        require_init(&env);
        author.require_auth();
        if audit_tier > AUDIT_REVOKED {
            panic!("tier");
        }
        let key = DataKey::Entry(module_addr.clone());
        let ps = env.storage().persistent();
        let existing: Option<RegistryEntry> = ps.get(&key);
        let existed = existing.is_some();
        if let Some(prev) = &existing {
            // Only registry admin may modify VERIFIED/AUDITED/REVOKED entries or reassign author.
            if prev.audit_tier != AUDIT_COMMUNITY || prev.author != author {
                read_admin(&env).require_auth();
            }
        }
        if audit_tier != AUDIT_COMMUNITY {
            read_admin(&env).require_auth();
        }
        if !existed {
            let idx = read_index(&env);
            if idx.len() >= MAX_REGISTRY_ENTRIES {
                read_admin(&env).require_auth();
            }
        }
        let manifest = invoke_manifest(&env, &module_addr);
        if manifest.abi_version != VAULT_OS_ABI_VERSION {
            panic!("abi");
        }
        if (manifest.requested_caps & !CAP_ALL_KNOWN) != 0 {
            panic!("caps");
        }
        let entry = RegistryEntry {
            module: module_addr.clone(),
            id: manifest.id.clone(),
            version: manifest.version,
            kind_mask: manifest.kind_mask,
            requested_caps: manifest.requested_caps,
            wasm_hash,
            audit_tier,
            author,
            metadata_uri,
            registered_at: env.ledger().sequence(),
        };
        ps.set(&key, &entry);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        if !existed {
            let mut idx = read_index(&env);
            idx.push_back(module_addr.clone());
            env.storage().instance().set(&DataKey::Index, &idx);
        }
        bump(&env);
        ModuleRegistered {
            module: module_addr,
            id: manifest.id,
            version: manifest.version,
            audit_tier,
        }
        .publish(&env);
    }

    pub fn set_audit_tier(env: Env, module_addr: Address, audit_tier: u32) {
        require_init(&env);
        read_admin(&env).require_auth();
        if audit_tier > AUDIT_REVOKED {
            panic!("tier");
        }
        let key = DataKey::Entry(module_addr.clone());
        let ps = env.storage().persistent();
        let mut entry: RegistryEntry = ps.get(&key).unwrap_or_else(|| panic!("missing"));
        entry.audit_tier = audit_tier;
        ps.set(&key, &entry);
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        bump(&env);
        ModuleTierUpdated {
            module: module_addr,
            audit_tier,
        }
        .publish(&env);
    }

    pub fn get_entry(env: Env, module_addr: Address) -> Option<RegistryEntry> {
        require_init(&env);
        env.storage()
            .persistent()
            .get(&DataKey::Entry(module_addr))
    }

    pub fn list_entries(env: Env, offset: u32, limit: u32) -> Vec<RegistryEntry> {
        require_init(&env);
        let idx = read_index(&env);
        let mut out = Vec::new(&env);
        if offset >= idx.len() || limit == 0 {
            return out;
        }
        let end = offset.saturating_add(limit).min(idx.len());
        let ps = env.storage().persistent();
        for i in offset..end {
            let addr = idx.get(i).unwrap();
            if let Some(entry) = ps.get::<_, RegistryEntry>(&DataKey::Entry(addr)) {
                out.push_back(entry);
            }
        }
        out
    }

    pub fn is_approved(env: Env, module_addr: Address) -> bool {
        require_init(&env);
        match env
            .storage()
            .persistent()
            .get::<_, RegistryEntry>(&DataKey::Entry(module_addr))
        {
            Some(entry) => {
                entry.audit_tier == AUDIT_VERIFIED || entry.audit_tier == AUDIT_AUDITED
            }
            None => false,
        }
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use bell_vault_sdk::{
        ModuleManifest, AUDIT_AUDITED, AUDIT_VERIFIED, CAP_PRE_EXEC_HOOK, MODULE_KIND_POLICY_HOOK,
    };
    use soroban_sdk::testutils::Address as _;
    use soroban_sdk::Symbol;

    #[contract]
    struct GoodMod;

    #[contractimpl]
    impl GoodMod {
        pub fn manifest(env: Env) -> ModuleManifest {
            ModuleManifest {
                abi_version: VAULT_OS_ABI_VERSION,
                id: Symbol::new(&env, "good"),
                version: 1,
                kind_mask: MODULE_KIND_POLICY_HOOK,
                requested_caps: CAP_PRE_EXEC_HOOK,
            }
        }
    }

    #[contract]
    struct BadAbiMod;

    #[contractimpl]
    impl BadAbiMod {
        pub fn manifest(env: Env) -> ModuleManifest {
            ModuleManifest {
                abi_version: 99,
                id: Symbol::new(&env, "bad"),
                version: 1,
                kind_mask: MODULE_KIND_POLICY_HOOK,
                requested_caps: CAP_PRE_EXEC_HOOK,
            }
        }
    }

    #[contract]
    struct BadCapsMod;

    #[contractimpl]
    impl BadCapsMod {
        pub fn manifest(env: Env) -> ModuleManifest {
            ModuleManifest {
                abi_version: VAULT_OS_ABI_VERSION,
                id: Symbol::new(&env, "badcap"),
                version: 1,
                kind_mask: MODULE_KIND_POLICY_HOOK,
                requested_caps: 1 << 20,
            }
        }
    }

    #[test]
    fn test_register_tier_revoke_and_paginate() {
        let env = Env::default();
        env.mock_all_auths();
        let reg_id = env.register(BellModuleRegistry, ());
        let client = BellModuleRegistryClient::new(&env, &reg_id);
        let admin = Address::generate(&env);
        let author = Address::generate(&env);
        let m1 = env.register(GoodMod, ());
        let m2 = env.register(GoodMod, ());

        client.init(&admin);
        let hash = BytesN::from_array(&env, &[1u8; 32]);
        let uri = Bytes::from_slice(&env, b"ipfs://good");

        assert!(!client.is_approved(&m1));
        client.register_module(&author, &m1, &hash, &AUDIT_COMMUNITY, &uri);
        // COMMUNITY tier is NOT auto-approved for strict registries (requires VERIFIED or AUDITED).
        assert!(!client.is_approved(&m1));
        assert_eq!(client.get_entry(&m1).unwrap().audit_tier, AUDIT_COMMUNITY);

        client.register_module(&author, &m2, &hash, &AUDIT_VERIFIED, &uri);
        assert!(client.is_approved(&m2));
        assert_eq!(client.list_entries(&0, &1).len(), 1);
        assert_eq!(client.list_entries(&1, &5).len(), 1);
        assert_eq!(client.list_entries(&2, &5).len(), 0);

        client.set_audit_tier(&m1, &AUDIT_AUDITED);
        assert_eq!(client.get_entry(&m1).unwrap().audit_tier, AUDIT_AUDITED);
        assert!(client.is_approved(&m1));

        client.set_audit_tier(&m1, &AUDIT_REVOKED);
        assert!(!client.is_approved(&m1));
    }

    #[test]
    #[should_panic(expected = "abi")]
    fn test_rejects_bad_abi() {
        let env = Env::default();
        env.mock_all_auths();
        let reg_id = env.register(BellModuleRegistry, ());
        let client = BellModuleRegistryClient::new(&env, &reg_id);
        client.init(&Address::generate(&env));
        let bad = env.register(BadAbiMod, ());
        client.register_module(
            &Address::generate(&env),
            &bad,
            &BytesN::from_array(&env, &[0u8; 32]),
            &AUDIT_COMMUNITY,
            &Bytes::new(&env),
        );
    }

    #[test]
    #[should_panic(expected = "caps")]
    fn test_rejects_unknown_caps() {
        let env = Env::default();
        env.mock_all_auths();
        let reg_id = env.register(BellModuleRegistry, ());
        let client = BellModuleRegistryClient::new(&env, &reg_id);
        client.init(&Address::generate(&env));
        let bad = env.register(BadCapsMod, ());
        client.register_module(
            &Address::generate(&env),
            &bad,
            &BytesN::from_array(&env, &[0u8; 32]),
            &AUDIT_COMMUNITY,
            &Bytes::new(&env),
        );
    }

    #[test]
    fn test_two_step_timelocked_admin_rotation() {
        use soroban_sdk::testutils::Ledger;
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().with_mut(|li| li.sequence_number = 100);
        let reg_id = env.register(BellModuleRegistry, ());
        let client = BellModuleRegistryClient::new(&env, &reg_id);
        let admin = Address::generate(&env);
        let next = Address::generate(&env);
        client.init(&admin);
        assert_eq!(client.get_admin(), admin);

        let exec_at = client.propose_admin(&next);
        assert_eq!(exec_at, 100 + ADMIN_ROTATION_TIMELOCK);
        assert_eq!(client.get_pending_admin().unwrap().candidate, next);
        assert!(client.try_accept_admin().is_err());

        client.cancel_admin_rotation();
        assert!(client.get_pending_admin().is_none());

        let exec_at2 = client.propose_admin(&next);
        env.ledger().with_mut(|li| li.sequence_number = exec_at2);
        client.accept_admin();
        assert_eq!(client.get_admin(), next);
        assert!(client.get_pending_admin().is_none());
    }
}
