use super::*;
use bell_mod_adaptive_policy::{AdaptivePolicyModule, AdaptivePolicyModuleClient};
use bell_mod_agent_escrow::{
    AgentEscrowModule, AgentEscrowModuleClient, STATUS_DISPUTED, STATUS_PENDING_AUDITOR,
    STATUS_SETTLED,
};
use bell_mod_canary_guard::{CanaryGuardModule, CanaryGuardModuleClient};
use bell_mod_gas_sponsor::{GasSponsorModule, GasSponsorModuleClient};
use bell_mod_money_pipes::{MoneyPipesModule, MoneyPipesModuleClient};
use bell_mod_passkey_validator::{PasskeyValidatorModule, DEFAULT_RP_ID, RAW_DOMAIN};
use bell_mod_social_recovery::{SocialRecoveryModule, SocialRecoveryModuleClient, VALIDATOR_MARKER};
use bell_mod_velocity_guard::{VelocityGuardModule, VelocityGuardModuleClient};
use bell_module_registry::{BellModuleRegistry, BellModuleRegistryClient};
use bell_vault_sdk::{
    ActionSummary, ModuleManifest, PolicyVerdict, AUDIT_COMMUNITY, AUDIT_REVOKED,
    CAP_EMERGENCY_FREEZE, CAP_EXEC_TRANSFER, CAP_POST_EXEC_HOOK, CAP_PRE_EXEC_HOOK,
    CAP_VALIDATE_AUTH, MIN_MODULE_TIMELOCK, MODULE_KIND_EXECUTOR, MODULE_KIND_POLICY_HOOK,
    MODULE_KIND_VALIDATOR, VAULT_OS_ABI_VERSION,
};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};
use fips204::ml_dsa_44::{self, PrivateKey};
use fips204::traits::{SerDes, Signer};
use soroban_sdk::auth::{Context, ContractContext};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::{contract, contractimpl, token, vec, Address, Bytes, BytesN, Env, IntoVal, Symbol, Vec};

use crate::storage::{
    strkey_bytes, vault_message, ACT_INSTALL_MOD, ACT_TRANSFER_PQ, ACT_UNFREEZE, CONTEXT,
};

fn set_seq(env: &Env, seq: u32) {
    env.ledger().with_mut(|info| {
        info.sequence_number = seq;
        info.protocol_version = 30;
    });
}

fn gen_mldsa(_seed: u8) -> ([u8; 1312], PrivateKey) {
    let (pk, sk) = ml_dsa_44::try_keygen().unwrap();
    (pk.into_bytes(), sk)
}

fn sign_bytes(sk: &PrivateKey, msg: &[u8]) -> [u8; 2420] {
    sk.try_sign(msg, CONTEXT).unwrap()
}

fn bytes_to_vec(b: &Bytes) -> std::vec::Vec<u8> {
    let mut out = std::vec::Vec::with_capacity(b.len() as usize);
    for i in 0..b.len() {
        out.push(b.get(i).unwrap());
    }
    out
}

fn sign_action(
    env: &Env,
    vault_id: &Address,
    sk: &PrivateKey,
    action: u32,
    nonce: u64,
    payload: &Bytes,
) -> BytesN<2420> {
    let msg = env.as_contract(vault_id, || vault_message(env, action, nonce, payload));
    let sig = sign_bytes(sk, &bytes_to_vec(&msg));
    BytesN::from_array(env, &sig)
}

fn encode_policy_cfg(env: &Env, soft: i128, hard: i128, cooldown: u32) -> Bytes {
    let mut b = Bytes::new(env);
    b.extend_from_slice(&soft.to_be_bytes());
    b.extend_from_slice(&hard.to_be_bytes());
    b.extend_from_slice(&cooldown.to_be_bytes());
    b
}

// ---------- Test Helper / Mock Plugin Contracts ----------

#[contract]
struct MockExecutor;

#[contractimpl]
impl MockExecutor {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "mockexec"),
            version: 1,
            kind_mask: MODULE_KIND_EXECUTOR,
            requested_caps: CAP_EXEC_TRANSFER,
        }
    }

    pub fn on_install(_env: Env, vault: Address, _config: Bytes) {
        vault.require_auth();
    }

    pub fn on_uninstall(_env: Env, vault: Address) {
        vault.require_auth();
    }

    pub fn pull_and_send(env: Env, vault: Address, token_addr: Address, to: Address, amount: i128) -> u64 {
        env.invoke_contract(
            &vault,
            &Symbol::new(&env, "module_transfer"),
            vec![
                &env,
                env.current_contract_address().into_val(&env),
                token_addr.into_val(&env),
                to.into_val(&env),
                amount.into_val(&env),
            ],
        )
    }
}

#[contract]
struct NoCapModule;

#[contractimpl]
impl NoCapModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "nocap"),
            version: 1,
            kind_mask: MODULE_KIND_POLICY_HOOK,
            requested_caps: CAP_PRE_EXEC_HOOK,
        }
    }

    pub fn on_install(_env: Env, vault: Address, _config: Bytes) {
        vault.require_auth();
    }

    pub fn on_uninstall(_env: Env, vault: Address) {
        vault.require_auth();
    }

    pub fn pre_check(_env: Env, _vault: Address, _caller: Address, _action: ActionSummary) -> PolicyVerdict {
        PolicyVerdict::Allow
    }

    pub fn try_transfer(env: Env, vault: Address, token_addr: Address, to: Address, amount: i128) -> u64 {
        env.invoke_contract(
            &vault,
            &Symbol::new(&env, "module_transfer"),
            vec![
                &env,
                env.current_contract_address().into_val(&env),
                token_addr.into_val(&env),
                to.into_val(&env),
                amount.into_val(&env),
            ],
        )
    }

    pub fn try_freeze(env: Env, vault: Address) {
        env.invoke_contract::<()>(
            &vault,
            &Symbol::new(&env, "module_freeze"),
            vec![
                &env,
                env.current_contract_address().into_val(&env),
                99u32.into_val(&env),
            ],
        );
    }
}

#[contract]
struct ReentrantHook;

#[contractimpl]
impl ReentrantHook {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "reenter"),
            version: 1,
            kind_mask: MODULE_KIND_POLICY_HOOK | MODULE_KIND_EXECUTOR,
            requested_caps: CAP_PRE_EXEC_HOOK | CAP_EXEC_TRANSFER,
        }
    }

    pub fn on_install(_env: Env, vault: Address, _config: Bytes) {
        vault.require_auth();
    }

    pub fn on_uninstall(_env: Env, vault: Address) {
        vault.require_auth();
    }

    pub fn pre_check(env: Env, vault: Address, _caller: Address, action: ActionSummary) -> PolicyVerdict {
        if let (Some(tok), Some(rec)) = (action.token, action.recipient) {
            let _: u64 = env.invoke_contract(
                &vault,
                &Symbol::new(&env, "module_transfer"),
                vec![
                    &env,
                    env.current_contract_address().into_val(&env),
                    tok.into_val(&env),
                    rec.into_val(&env),
                    1i128.into_val(&env),
                ],
            );
        }
        PolicyVerdict::Allow
    }
}

#[contract]
struct PanicUninstallModule;

#[contractimpl]
impl PanicUninstallModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "sticky"),
            version: 1,
            kind_mask: MODULE_KIND_POLICY_HOOK,
            requested_caps: CAP_PRE_EXEC_HOOK,
        }
    }

    pub fn on_install(_env: Env, vault: Address, _config: Bytes) {
        vault.require_auth();
    }

    pub fn on_uninstall(_env: Env, _vault: Address) {
        panic!("refuse_uninstall");
    }
}

#[contract]
struct MockValidator;

#[contractimpl]
impl MockValidator {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "mockval"),
            version: 1,
            kind_mask: MODULE_KIND_VALIDATOR,
            requested_caps: CAP_VALIDATE_AUTH,
        }
    }

    pub fn on_install(_env: Env, vault: Address, _config: Bytes) {
        vault.require_auth();
    }

    pub fn on_uninstall(_env: Env, vault: Address) {
        vault.require_auth();
    }

    pub fn validate_auth(_env: Env, _vault: Address, _digest: BytesN<32>, sig_data: Bytes) -> bool {
        sig_data.len() == 4 && sig_data.get(0) == Some(0xBE) && sig_data.get(1) == Some(0x11)
    }
}

// ---------- Integration World ----------

fn setup_token(env: &Env, admin: &Address) -> Address {
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    sac.address()
}

fn mint(env: &Env, token_addr: &Address, to: &Address, amount: i128) {
    token::StellarAssetClient::new(env, token_addr).mint(to, &amount);
}

#[test]
fn test_init_and_registry_gated_install() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 100);

    let admin = Address::generate(&env);
    let author = Address::generate(&env);
    let owner = Address::generate(&env);

    let reg_id = env.register(BellModuleRegistry, ());
    let reg = BellModuleRegistryClient::new(&env, &reg_id);
    reg.init(&admin);

    let adaptive_id = env.register(AdaptivePolicyModule, ());
    let canary_id = env.register(CanaryGuardModule, ());
    let unreg_id = env.register(MockExecutor, ());

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &Some(reg_id.clone()), &true);

    let hash = BytesN::from_array(&env, &[7u8; 32]);
    let uri = Bytes::from_slice(&env, b"https://bell.astroteam.site/mod");
    reg.register_module(&author, &adaptive_id, &hash, &AUDIT_COMMUNITY, &uri);
    reg.register_module(&author, &canary_id, &hash, &bell_vault_sdk::AUDIT_VERIFIED, &uri);

    // Unregistered module must fail when require_registry = true
    let res = vault.try_install_module(&unreg_id, &CAP_EXEC_TRANSFER, &Bytes::new(&env), &None);
    assert!(res.is_err());

    // COMMUNITY module is NOT approved under strict registry (SC-05)
    assert!(vault.try_install_module(
        &adaptive_id,
        &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK),
        &encode_policy_cfg(&env, 100, 1000, 50),
        &None,
    ).is_err());

    // Promote to VERIFIED -> installs cleanly
    reg.set_audit_tier(&adaptive_id, &bell_vault_sdk::AUDIT_VERIFIED);
    vault.install_module(
        &adaptive_id,
        &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK),
        &encode_policy_cfg(&env, 100, 1000, 50),
        &None,
    );
    assert_eq!(vault.status().module_count, 1);

    // Revoking in registry prevents future installs on registry-gated vaults
    reg.set_audit_tier(&canary_id, &AUDIT_REVOKED);
    let rev_res = vault.try_install_module(&canary_id, &CAP_EMERGENCY_FREEZE, &Bytes::new(&env), &None);
    assert!(rev_res.is_err());
}

#[test]
#[should_panic(expected = "overgrant")]
fn test_capability_overgrant_rejected() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 100);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&Address::generate(&env), &None, &None, &false);

    let adaptive_id = env.register(AdaptivePolicyModule, ());
    // AdaptivePolicy only requests CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK
    vault.install_module(
        &adaptive_id,
        &(CAP_PRE_EXEC_HOOK | CAP_EXEC_TRANSFER),
        &Bytes::new(&env),
        &None,
    );
}

#[test]
fn test_adaptive_policy_allow_delay_and_stepup_pq() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 1_000);

    let (pk, sk) = gen_mldsa(11);
    let owner = Address::generate(&env);
    let trusted = Address::generate(&env);
    let stranger = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let tok = setup_token(&env, &token_admin);
    let tok_client = token::TokenClient::new(&env, &tok);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &Some(BytesN::from_array(&env, &pk)), &None, &false);
    mint(&env, &tok, &vault_id, 5_000);

    let adaptive_id = env.register(AdaptivePolicyModule, ());
    let adaptive = AdaptivePolicyModuleClient::new(&env, &adaptive_id);
    let cfg = encode_policy_cfg(&env, 100, 1_000, 50);

    let mut inst_payload = strkey_bytes(&adaptive_id);
    inst_payload.extend_from_slice(&(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK).to_be_bytes());
    inst_payload.append(&cfg);
    let inst_sig = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 0, &inst_payload);
    vault.install_module(
        &adaptive_id,
        &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK),
        &cfg,
        &Some(inst_sig),
    );
    adaptive.set_trusted(&vault_id, &trusted, &true);

    // 1. Small transfer to trusted recipient -> immediate (returns 0)
    assert_eq!(vault.transfer(&tok, &trusted, &80, &None), 0);
    assert_eq!(tok_client.balance(&trusted), 80);

    // 2. Medium transfer (> soft_limit 100) -> forced into PendingAction queue
    let action_id = vault.transfer(&tok, &trusted, &250, &None);
    assert!(action_id > 0);
    assert_eq!(vault.get_pending_actions().len(), 1);
    assert_eq!(tok_client.balance(&trusted), 80);

    // Cannot execute early
    assert!(vault.try_execute_pending(&action_id).is_err());

    // Execute after cooldown
    set_seq(&env, 1_050);
    vault.execute_pending(&action_id);
    assert_eq!(tok_client.balance(&trusted), 330);
    assert_eq!(vault.get_pending_actions().len(), 0);

    // Untrusted recipient > soft_limit / 2 (50) also gets delayed & can be cancelled
    let action_id_2 = vault.transfer(&tok, &stranger, &60, &None);
    assert!(action_id_2 > 0);
    vault.cancel_pending(&action_id_2, &None);
    assert_eq!(vault.get_pending_actions().len(), 0);
    assert_eq!(tok_client.balance(&stranger), 0);

    // 3. Large transfer (> hard_limit 1000) -> rejected with owner-only auth
    let hard_res = vault.try_transfer(&tok, &trusted, &1_500, &None);
    assert!(hard_res.is_err());

    // Succeeds immediately with ML-DSA-44 Post-Quantum step-up signature
    let mut tx_payload = strkey_bytes(&tok);
    tx_payload.append(&strkey_bytes(&trusted));
    tx_payload.extend_from_slice(&1_500i128.to_be_bytes());
    let nonce = vault.status().nonce;
    let tx_sig = sign_action(&env, &vault_id, &sk, ACT_TRANSFER_PQ, nonce, &tx_payload);
    assert_eq!(vault.transfer(&tok, &trusted, &1_500, &Some(tx_sig)), 0);
    assert_eq!(tok_client.balance(&trusted), 1_830);
}

#[test]
fn test_canary_guard_triggers_freeze_and_pq_unfreeze() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 200);

    let (pk, sk) = gen_mldsa(22);
    let owner = Address::generate(&env);
    let watcher = Address::generate(&env);
    let recipient = Address::generate(&env);
    let tok = setup_token(&env, &owner);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &Some(BytesN::from_array(&env, &pk)), &None, &false);
    mint(&env, &tok, &vault_id, 1_000);

    let canary_id = env.register(CanaryGuardModule, ());
    let canary = CanaryGuardModuleClient::new(&env, &canary_id);
    let cfg = strkey_bytes(&watcher);
    let mut p = strkey_bytes(&canary_id);
    p.extend_from_slice(&CAP_EMERGENCY_FREEZE.to_be_bytes());
    p.append(&cfg);
    let sig = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 0, &p);
    vault.install_module(&canary_id, &CAP_EMERGENCY_FREEZE, &cfg, &Some(sig));

    // Also install a module without CAP_EMERGENCY_FREEZE to verify it cannot freeze
    let nocap_id = env.register(NoCapModule, ());
    let nocap = NoCapModuleClient::new(&env, &nocap_id);
    let mut np = strkey_bytes(&nocap_id);
    np.extend_from_slice(&CAP_PRE_EXEC_HOOK.to_be_bytes());
    let nsig = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 1, &np);
    vault.install_module(&nocap_id, &CAP_PRE_EXEC_HOOK, &Bytes::new(&env), &Some(nsig));
    assert!(nocap.try_try_freeze(&vault_id).is_err());

    // Watcher triggers canary -> vault freezes immediately
    canary.trigger_canary(&vault_id, &77);
    assert!(vault.status().frozen);
    assert_eq!(canary.get_canary(&vault_id).unwrap().triggered_count, 1);
    assert!(vault.try_transfer(&tok, &recipient, &10, &None).is_err());

    // Unfreeze without PQ sig must fail when PQ is enabled
    assert!(vault.try_unfreeze(&None).is_err());

    // Unfreeze with valid PQ sig restores vault
    let unfreeze_sig = sign_action(&env, &vault_id, &sk, ACT_UNFREEZE, vault.status().nonce, &Bytes::new(&env));
    vault.unfreeze(&Some(unfreeze_sig));
    assert!(!vault.status().frozen);
    assert_eq!(vault.transfer(&tok, &recipient, &10, &None), 0);
}

#[test]
fn test_executor_module_spend_cap_and_policy_hook_composition() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 500);

    let owner = Address::generate(&env);
    let to = Address::generate(&env);
    let tok = setup_token(&env, &owner);
    let tok_client = token::TokenClient::new(&env, &tok);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);
    mint(&env, &tok, &vault_id, 5_000);

    let exec_id = env.register(MockExecutor, ());
    let exec_client = MockExecutorClient::new(&env, &exec_id);
    vault.install_module(&exec_id, &CAP_EXEC_TRANSFER, &Bytes::new(&env), &None);
    vault.set_module_spend_cap(&exec_id, &tok, &1_000, &100, &None);

    // Install adaptive policy: soft=300, hard=800, cooldown=20
    let adaptive_id = env.register(AdaptivePolicyModule, ());
    vault.install_module(
        &adaptive_id,
        &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK),
        &encode_policy_cfg(&env, 300, 800, 20),
        &None,
    );
    AdaptivePolicyModuleClient::new(&env, &adaptive_id).set_trusted(&vault_id, &to, &true);

    // Within both cap (1000) and soft limit (300) -> immediate
    assert_eq!(exec_client.pull_and_send(&vault_id, &tok, &to, &200), 0);
    assert_eq!(tok_client.balance(&to), 200);

    // Exceeds soft limit (500 > 300) -> queued by policy hook
    let qid = exec_client.pull_and_send(&vault_id, &tok, &to, &500);
    assert!(qid > 0);
    assert_eq!(tok_client.balance(&to), 200);

    // Remaining cap is 300 (1000 - 200 - 500): requesting 400 fails "cap_exceeded"
    assert!(exec_client.try_pull_and_send(&vault_id, &tok, &to, &400).is_err());

    // Advance past window reset (ledger 600) -> cap resets, but 900 > hard_limit (800) so step_up fails
    set_seq(&env, 600);
    assert!(exec_client.try_pull_and_send(&vault_id, &tok, &to, &900).is_err());

    // Module without CAP_EXEC_TRANSFER cannot call module_transfer
    let nocap_id = env.register(NoCapModule, ());
    vault.install_module(&nocap_id, &CAP_PRE_EXEC_HOOK, &Bytes::new(&env), &None);
    assert!(NoCapModuleClient::new(&env, &nocap_id)
        .try_try_transfer(&vault_id, &tok, &to, &1)
        .is_err());
}

#[test]
fn test_reentrancy_and_self_call_blocked() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 100);

    let owner = Address::generate(&env);
    let to = Address::generate(&env);
    let tok = setup_token(&env, &owner);
    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);
    mint(&env, &tok, &vault_id, 1_000);

    // Self-call via execute is forbidden
    let self_exec = Execution {
        target: vault_id.clone(),
        fn_name: Symbol::new(&env, "freeze"),
        args: vec![&env],
    };
    assert!(vault.try_execute(&self_exec, &None).is_err());

    // Reentrant policy hook calling module_transfer during pre_check is blocked
    let re_id = env.register(ReentrantHook, ());
    vault.install_module(
        &re_id,
        &(CAP_PRE_EXEC_HOOK | CAP_EXEC_TRANSFER),
        &Bytes::new(&env),
        &None,
    );
    vault.set_module_spend_cap(&re_id, &tok, &1_000, &100, &None);
    assert!(vault.try_transfer(&tok, &to, &10, &None).is_err());
}

#[test]
fn test_emergency_uninstall_bypasses_panicking_module() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 100);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&Address::generate(&env), &None, &None, &false);

    let sticky_id = env.register(PanicUninstallModule, ());
    vault.install_module(&sticky_id, &CAP_PRE_EXEC_HOOK, &Bytes::new(&env), &None);
    assert_eq!(vault.status().module_count, 1);

    // Normal uninstall fails because plugin panics in on_uninstall
    assert!(vault.try_uninstall_module(&sticky_id, &None).is_err());
    assert_eq!(vault.status().module_count, 1);

    // Emergency uninstall skips on_uninstall and cleanly removes the plugin
    vault.emergency_uninstall_module(&sticky_id, &None);
    assert_eq!(vault.status().module_count, 0);
}

#[test]
fn test_timelocked_module_install_and_wasm_upgrade() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 1_000);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&Address::generate(&env), &None, &None, &false);

    vault.set_module_timelock(&MIN_MODULE_TIMELOCK, &None);
    let exec_id = env.register(MockExecutor, ());

    // Direct install blocked while timelock > 0 and PQ off
    assert!(vault.try_install_module(&exec_id, &CAP_EXEC_TRANSFER, &Bytes::new(&env), &None).is_err());

    let execute_after = vault.propose_module_install(&exec_id, &CAP_EXEC_TRANSFER, &Bytes::new(&env), &None);
    assert_eq!(execute_after, 1_000 + MIN_MODULE_TIMELOCK);
    assert!(vault.try_execute_module_install().is_err());

    set_seq(&env, execute_after);
    vault.execute_module_install();
    assert_eq!(vault.status().module_count, 1);

    // Upgrade propose -> cancel -> lock permanently
    let hash = BytesN::from_array(&env, &[9u8; 32]);
    let up_at = vault.propose_upgrade(&hash, &2, &None);
    assert!(up_at > execute_after);
    assert!(vault.get_pending_upgrade().is_some());
    vault.cancel_upgrade(&None);
    assert!(vault.get_pending_upgrade().is_none());

    vault.lock_upgrades_permanently(&None);
    assert!(vault.status().upgrades_locked);
    assert!(vault.try_propose_upgrade(&hash, &2, &None).is_err());
}

#[test]
fn test_custom_account_check_auth_validator_and_mldsa() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 100);

    let (pk, sk) = gen_mldsa(33);
    let owner = Address::generate(&env);
    let to = Address::generate(&env);
    let tok = setup_token(&env, &owner);
    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &Some(BytesN::from_array(&env, &pk)), &None, &false);
    mint(&env, &tok, &vault_id, 5_000);

    let val_id = env.register(MockValidator, ());
    let mut vp = strkey_bytes(&val_id);
    vp.extend_from_slice(&CAP_VALIDATE_AUTH.to_be_bytes());
    let vsig = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 0, &vp);
    vault.install_module(&val_id, &CAP_VALIDATE_AUTH, &Bytes::new(&env), &Some(vsig));

    let adaptive_id = env.register(AdaptivePolicyModule, ());
    let cfg = encode_policy_cfg(&env, 500, 1_000, 20);
    let mut ap = strkey_bytes(&adaptive_id);
    ap.extend_from_slice(&(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK).to_be_bytes());
    ap.append(&cfg);
    let asig = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 1, &ap);
    vault.install_module(&adaptive_id, &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK), &cfg, &Some(asig));
    AdaptivePolicyModuleClient::new(&env, &adaptive_id).set_trusted(&vault_id, &to, &true);

    let payload_arr = [0xAAu8; 32];
    let payload_hash = BytesN::from_array(&env, &payload_arr);
    let small_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: tok.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            args: vec![
                &env,
                vault_id.clone().into_val(&env),
                to.clone().into_val(&env),
                100i128.into_val(&env),
            ],
        }),
    ];

    // Valid validator signature + small transfer -> Ok
    let ok_sig = VaultAuthSig::Validator(val_id.clone(), Bytes::from_slice(&env, &[0xBE, 0x11, 0x00, 0x01]));
    env.try_invoke_contract_check_auth::<VaultAuthError>(
        &vault_id,
        &payload_hash,
        ok_sig.clone().into_val(&env),
        &small_ctx,
    )
    .unwrap();

    // Invalid validator signature -> ValidatorRejected
    let bad_sig = VaultAuthSig::Validator(val_id.clone(), Bytes::from_slice(&env, &[0x00, 0x00, 0x00, 0x00]));
    let empty_ctx: Vec<Context> = vec![&env];
    assert_eq!(
        env.try_invoke_contract_check_auth::<VaultAuthError>(
            &vault_id,
            &payload_hash,
            bad_sig.into_val(&env),
            &empty_ctx,
        ),
        Err(Ok(VaultAuthError::ValidatorRejected))
    );

    // Large transfer via validator (> hard_limit 1000) -> StepUpRequired
    let big_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: tok.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            args: vec![
                &env,
                vault_id.clone().into_val(&env),
                to.clone().into_val(&env),
                1_500i128.into_val(&env),
            ],
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<VaultAuthError>(
            &vault_id,
            &payload_hash,
            ok_sig.into_val(&env),
            &big_ctx,
        ),
        Err(Ok(VaultAuthError::StepUpRequired))
    );

    // Large transfer via ML-DSA-44 PQ signature -> Ok
    let pq_sig = VaultAuthSig::Mldsa(BytesN::from_array(&env, &sign_bytes(&sk, &payload_arr)));
    env.try_invoke_contract_check_auth::<VaultAuthError>(
        &vault_id,
        &payload_hash,
        pq_sig.into_val(&env),
        &big_ctx,
    )
    .unwrap();
}

fn b64url_32(input: &[u8; 32]) -> std::string::String {
    const TBL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = std::vec::Vec::with_capacity(43);
    let mut i = 0;
    while i < 30 {
        let (b0, b1, b2) = (input[i] as usize, input[i + 1] as usize, input[i + 2] as usize);
        out.push(TBL[b0 >> 2]);
        out.push(TBL[((b0 & 0x03) << 4) | (b1 >> 4)]);
        out.push(TBL[((b1 & 0x0f) << 2) | (b2 >> 6)]);
        out.push(TBL[b2 & 0x3f]);
        i += 3;
    }
    let (b0, b1) = (input[30] as usize, input[31] as usize);
    out.push(TBL[b0 >> 2]);
    out.push(TBL[((b0 & 0x03) << 4) | (b1 >> 4)]);
    out.push(TBL[(b1 & 0x0f) << 2]);
    std::string::String::from_utf8(out).unwrap()
}

fn p256_sign_low_s(sk: &SigningKey, hash32: &[u8; 32]) -> [u8; 64] {
    let sig: Signature = sk.sign_prehash(hash32).unwrap();
    let norm = sig.normalize_s().unwrap_or(sig);
    let b = norm.to_bytes();
    let mut out = [0u8; 64];
    out.copy_from_slice(&b);
    out
}

#[test]
fn test_agent_escrow_propose_dispute_settle_and_killswitch() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 100);

    let owner = Address::generate(&env);
    let agent = Address::generate(&env);
    let auditor = Address::generate(&env);
    let merchant = Address::generate(&env);
    let rogue = Address::generate(&env);
    let tok = setup_token(&env, &owner);
    let tc = token::TokenClient::new(&env, &tok);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);
    mint(&env, &tok, &vault_id, 2_000);

    let esc_id = env.register(AgentEscrowModule, ());
    let esc = AgentEscrowModuleClient::new(&env, &esc_id);
    let mut cfg = Bytes::new(&env);
    cfg.extend_from_slice(&400i128.to_be_bytes());
    cfg.extend_from_slice(&30u32.to_be_bytes());
    vault.install_module(&esc_id, &(CAP_EXEC_TRANSFER | CAP_PRE_EXEC_HOOK), &cfg, &None);
    vault.set_module_spend_cap(&esc_id, &tok, &1_000, &100, &None);

    let allowlist = vec![&env, merchant.clone()];
    esc.set_agent(&vault_id, &agent, &400, &30, &Some(auditor.clone()), &allowlist, &true);

    // Disallowed merchant fails
    let memo = BytesN::from_array(&env, &[1u8; 32]);
    assert!(esc.try_propose_payment(&vault_id, &agent, &tok, &rogue, &100, &memo).is_err());

    // Open escrow #1 (300) -> auditor disputes -> full refund to vault
    let id1 = esc.propose_payment(&vault_id, &agent, &tok, &merchant, &300, &memo);
    assert_eq!(tc.balance(&esc_id), 300);
    assert_eq!(tc.balance(&vault_id), 1_700);
    assert!(esc.try_settle(&id1).is_err());
    esc.dispute(&id1, &auditor);
    assert_eq!(esc.get_escrow(&id1).unwrap().status, STATUS_DISPUTED);
    assert_eq!(tc.balance(&vault_id), 2_000);
    assert_eq!(tc.balance(&merchant), 0);

    // Open escrow #2 (250) -> advance 30 ledgers -> settle pays merchant
    let id2 = esc.propose_payment(&vault_id, &agent, &tok, &merchant, &250, &memo);
    set_seq(&env, 130);
    esc.settle(&id2);
    assert_eq!(esc.get_escrow(&id2).unwrap().status, STATUS_SETTLED);
    assert_eq!(tc.balance(&merchant), 250);

    // 1-tap kill-switch stops further agent payments immediately
    esc.kill_agent(&vault_id, &agent);
    assert!(esc.try_propose_payment(&vault_id, &agent, &tok, &merchant, &10, &memo).is_err());
}

#[test]
fn test_passkey_validator_webauthn_and_raw_in_check_auth() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 100);

    let sk_bytes = [7u8; 32];
    let p256_sk = SigningKey::from_bytes(&sk_bytes.into()).unwrap();
    let pk_encoded = p256_sk.verifying_key().to_encoded_point(false);
    let mut pk_arr = [0u8; 65];
    pk_arr.copy_from_slice(pk_encoded.as_bytes());
    let pk_val = BytesN::from_array(&env, &pk_arr);

    let owner = Address::generate(&env);
    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);

    let pk_mod_id = env.register(PasskeyValidatorModule, ());
    vault.install_module(&pk_mod_id, &CAP_VALIDATE_AUTH, &Bytes::new(&env), &None);

    // Configure via vault.execute so PasskeyValidator sees vault.require_auth()
    let rp = Bytes::from_slice(&env, DEFAULT_RP_ID);
    let set_call = Execution {
        target: pk_mod_id.clone(),
        fn_name: Symbol::new(&env, "set_passkey"),
        args: vec![
            &env,
            vault_id.clone().into_val(&env),
            pk_val.into_val(&env),
            rp.into_val(&env),
            true.into_val(&env),
        ],
    };
    vault.execute(&set_call, &None);

    let digest_arr = [0x42u8; 32];
    let digest = BytesN::from_array(&env, &digest_arr);
    let empty_ctx: Vec<Context> = vec![&env];

    // Tag 0x01: Domain-separated Raw P-256 (binds network_id + vault + digest)
    let mut raw_msg = std::vec::Vec::new();
    raw_msg.extend_from_slice(RAW_DOMAIN);
    raw_msg.extend_from_slice(&env.ledger().network_id().to_array());
    raw_msg.extend_from_slice(&bytes_to_vec(&strkey_bytes(&vault_id)));
    raw_msg.extend_from_slice(&digest_arr);
    let raw_hash: [u8; 32] = Sha256::digest(&raw_msg).into();
    let raw_sig = p256_sign_low_s(&p256_sk, &raw_hash);
    let mut wire_raw = Bytes::new(&env);
    wire_raw.extend_from_slice(&[0x01]);
    wire_raw.extend_from_slice(&raw_sig);
    env.try_invoke_contract_check_auth::<VaultAuthError>(
        &vault_id,
        &digest,
        VaultAuthSig::Validator(pk_mod_id.clone(), wire_raw).into_val(&env),
        &empty_ctx,
    )
    .unwrap();

    // Tag 0x02: Full WebAuthn assertion (signCount = 1)
    let rp_hash: [u8; 32] = Sha256::digest(DEFAULT_RP_ID).into();
    let mut auth_data = std::vec::Vec::new();
    auth_data.extend_from_slice(&rp_hash);
    auth_data.push(0x05); // UP | UV
    auth_data.extend_from_slice(&1u32.to_be_bytes());
    let cdj_str = std::format!(
        r#"{{"type":"webauthn.get","challenge":"{}","origin":"https://bell.astroteam.site","crossOrigin":false}}"#,
        b64url_32(&digest_arr)
    );
    let cdj_hash: [u8; 32] = Sha256::digest(cdj_str.as_bytes()).into();
    let mut signed = auth_data.clone();
    signed.extend_from_slice(&cdj_hash);
    let wa_hash: [u8; 32] = Sha256::digest(&signed).into();
    let wa_sig = p256_sign_low_s(&p256_sk, &wa_hash);

    let mut wire_wa = Bytes::new(&env);
    wire_wa.extend_from_slice(&[0x02]);
    wire_wa.extend_from_slice(&(auth_data.len() as u16).to_be_bytes());
    wire_wa.extend_from_slice(&auth_data);
    wire_wa.extend_from_slice(&wa_sig);
    wire_wa.extend_from_slice(cdj_str.as_bytes());
    env.try_invoke_contract_check_auth::<VaultAuthError>(
        &vault_id,
        &digest,
        VaultAuthSig::Validator(pk_mod_id.clone(), wire_wa.clone()).into_val(&env),
        &empty_ctx,
    )
    .unwrap();

    // SC-10: validate_auth is strictly read-only (does not mutate sign_count on unauthenticated calls)
    let adv_call = Execution {
        target: pk_mod_id.clone(),
        fn_name: Symbol::new(&env, "advance_sign_count"),
        args: vec![&env, vault_id.clone().into_val(&env), 1u32.into_val(&env)],
    };
    vault.execute(&adv_call, &None);

    // Replaying same signCount = 1 after vault-authenticated advance_sign_count MUST fail!
    assert_eq!(
        env.try_invoke_contract_check_auth::<VaultAuthError>(
            &vault_id,
            &digest,
            VaultAuthSig::Validator(pk_mod_id, wire_wa).into_val(&env),
            &empty_ctx,
        ),
        Err(Ok(VaultAuthError::ValidatorRejected))
    );
}

#[test]
fn test_velocity_guard_blocks_micro_drain_splits() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 1_000);

    let (pk, sk) = gen_mldsa(55);
    let owner = Address::generate(&env);
    let to = Address::generate(&env);
    let tok = setup_token(&env, &owner);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &Some(BytesN::from_array(&env, &pk)), &None, &false);
    mint(&env, &tok, &vault_id, 2_000);

    let vel_id = env.register(VelocityGuardModule, ());
    let vel = VelocityGuardModuleClient::new(&env, &vel_id);
    let mut cfg = Bytes::new(&env);
    cfg.extend_from_slice(&100u32.to_be_bytes()); // window
    cfg.extend_from_slice(&3u32.to_be_bytes()); // max_tx_count
    cfg.extend_from_slice(&250i128.to_be_bytes()); // max_volume
    cfg.extend_from_slice(&20u32.to_be_bytes()); // cooldown
    let mut ip = strkey_bytes(&vel_id);
    ip.extend_from_slice(&(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK).to_be_bytes());
    ip.append(&cfg);
    let isig = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 0, &ip);
    vault.install_module(&vel_id, &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK), &cfg, &Some(isig));

    // tx 1 (80) & tx 2 (80) succeed immediately -> vol 160
    assert_eq!(vault.transfer(&tok, &to, &80, &None), 0);
    assert_eq!(vault.transfer(&tok, &to, &80, &None), 0);
    assert_eq!(vel.get_state(&vault_id).unwrap().volume, 160);

    // tx 3 (100) exceeds max_volume 250 -> queued with cooldown
    let qid = vault.transfer(&tok, &to, &100, &None);
    assert!(qid > 0);
    vault.cancel_pending(&qid, &None);

    // tx 3 (50) fits volume (210 <= 250) -> immediate
    assert_eq!(vault.transfer(&tok, &to, &50, &None), 0);
    assert_eq!(vel.get_state(&vault_id).unwrap().tx_count, 3);

    // tx 4 (10) exceeds max_tx_count 3 -> owner-only MUST fail (step_up_required)
    assert!(vault.try_transfer(&tok, &to, &10, &None).is_err());

    // Advance past window (ledger 1100) -> resets and succeeds again
    set_seq(&env, 1_100);
    assert_eq!(vault.transfer(&tok, &to, &40, &None), 0);
    assert_eq!(vel.get_state(&vault_id).unwrap().tx_count, 1);
}

#[test]
fn test_agent_escrow_v2_merchant_bond_slashing_and_dual_consensus() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 200);

    let owner = Address::generate(&env);
    let agent = Address::generate(&env);
    let auditor = Address::generate(&env);
    let merchant = Address::generate(&env);
    let tok = setup_token(&env, &owner);
    let tc = token::TokenClient::new(&env, &tok);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);
    mint(&env, &tok, &vault_id, 2_000);
    mint(&env, &tok, &merchant, 500);

    let esc_id = env.register(AgentEscrowModule, ());
    let esc = AgentEscrowModuleClient::new(&env, &esc_id);
    vault.install_module(&esc_id, &(CAP_EXEC_TRANSFER | CAP_PRE_EXEC_HOOK), &Bytes::new(&env), &None);
    vault.set_module_spend_cap(&esc_id, &tok, &1_500, &200, &None);
    esc.set_agent(&vault_id, &agent, &400, &30, &Some(auditor.clone()), &vec![&env, merchant.clone()], &true);

    // Merchant stakes 500 bond
    esc.stake_bond(&merchant, &tok, &500);
    assert_eq!(esc.get_merchant_bond(&merchant, &tok).unwrap().staked, 500);

    // Instant bonded payment of 200 -> merchant gets 200 right away, 1.2x (240) bond locked
    let memo = BytesN::from_array(&env, &[9u8; 32]);
    let id1 = esc.propose_bonded_payment(&vault_id, &agent, &tok, &merchant, &200, &memo, &true);
    assert_eq!(tc.balance(&merchant), 200);
    assert_eq!(esc.get_merchant_bond(&merchant, &tok).unwrap().locked, 240);

    // Auditor disputes -> vault receives 200 principal + 40 (20% slash penalty) = 240
    esc.dispute(&id1, &auditor);
    assert_eq!(tc.balance(&vault_id), 2_040);
    let b = esc.get_merchant_bond(&merchant, &tok).unwrap();
    assert_eq!(b.staked, 260);
    assert_eq!(b.locked, 0);
    assert_eq!(b.disputed_count, 1);
    assert_eq!(b.slashed_total, 240);

    // Excessive dispute_window (> 17,280) rejected (SC-04)
    assert!(esc.try_set_agent(&vault_id, &agent, &400, &20_000, &Some(auditor.clone()), &vec![&env, merchant.clone()], &true).is_err());

    // Unbonded escrow dispute MUST NOT slash merchant bond (SC-04)
    let id_unb = esc.propose_payment(&vault_id, &agent, &tok, &merchant, &100, &memo);
    esc.dispute(&id_unb, &vault_id);
    let b2 = esc.get_merchant_bond(&merchant, &tok).unwrap();
    assert_eq!(b2.staked, 260);
    assert_eq!(b2.slashed_total, 240);

    // Dual-agent consensus: threshold = 150 -> payment of 200 lands in STATUS_PENDING_AUDITOR
    esc.set_consensus_threshold(&vault_id, &agent, &150);
    let id2 = esc.propose_payment(&vault_id, &agent, &tok, &merchant, &200, &memo);
    assert_eq!(esc.get_escrow(&id2).unwrap().status, STATUS_PENDING_AUDITOR);
    assert!(esc.try_settle(&id2).is_err());

    esc.auditor_approve(&id2, &auditor);
    set_seq(&env, 230);
    esc.settle(&id2);
    assert_eq!(esc.get_escrow(&id2).unwrap().status, STATUS_SETTLED);
    // Unbonded escrow MUST NOT mutate global merchant reputation (anti-griefing).
    assert_eq!(esc.get_merchant_bond(&merchant, &tok).unwrap().settled_count, 0);

    // C-01: Mutating agent auditor to None after bonded_instant creation CANNOT let vault slash!
    esc.stake_bond(&merchant, &tok, &300);
    esc.set_consensus_threshold(&vault_id, &agent, &0);
    let id3 = esc.propose_bonded_payment(&vault_id, &agent, &tok, &merchant, &100, &memo, &true);
    esc.set_agent(&vault_id, &agent, &400, &30, &None, &vec![&env, merchant.clone()], &true);
    assert!(esc.try_dispute(&id3, &vault_id).is_err());
    set_seq(&env, 270);
    esc.settle(&id3);
    assert_eq!(esc.get_merchant_bond(&merchant, &tok).unwrap().settled_count, 1);
}

#[test]
fn test_gas_sponsor_reimburses_relayer_in_usdc_within_cap() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 100);

    let owner = Address::generate(&env);
    let relayer = Address::generate(&env);
    let usdc = setup_token(&env, &owner);
    let uc = token::TokenClient::new(&env, &usdc);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);
    mint(&env, &usdc, &vault_id, 1_000);

    let gs_id = env.register(GasSponsorModule, ());
    let gs = GasSponsorModuleClient::new(&env, &gs_id);
    let mut cfg = strkey_bytes(&usdc);
    cfg.extend_from_slice(&200i128.to_be_bytes());
    vault.install_module(&gs_id, &CAP_EXEC_TRANSFER, &cfg, &None);
    vault.set_module_spend_cap(&gs_id, &usdc, &500, &100, &None);

    // Reimburse 150 USDC at nonce 0 (top-level call authorized by vault — zero re-entry!)
    gs.reimburse_relayer(&vault_id, &relayer, &150, &0);
    assert_eq!(uc.balance(&relayer), 150);
    assert_eq!(gs.get_sponsor_stats(&vault_id).nonce, 1);

    // Replay nonce 0 fails
    assert!(gs.try_reimburse_relayer(&vault_id, &relayer, &150, &0).is_err());

    // Fee above max_fee_per_tx (250 > 200) fails
    assert!(gs.try_reimburse_relayer(&vault_id, &relayer, &250, &1).is_err());

    // Two more 200 USDC reimbursements -> 1st succeeds (total 350), 2nd exceeds Kernel cap 500
    gs.reimburse_relayer(&vault_id, &relayer, &200, &1);
    assert!(gs.try_reimburse_relayer(&vault_id, &relayer, &200, &2).is_err());
    assert_eq!(uc.balance(&relayer), 350);
}

#[test]
fn test_money_pipes_permissionless_trigger_interval_and_keeper_tip() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 500);

    let owner = Address::generate(&env);
    let recipient = Address::generate(&env);
    let keeper = Address::generate(&env);
    let tok = setup_token(&env, &owner);
    let tc = token::TokenClient::new(&env, &tok);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);
    mint(&env, &tok, &vault_id, 5_000);

    let mp_id = env.register(MoneyPipesModule, ());
    let mp = MoneyPipesModuleClient::new(&env, &mp_id);
    let mut cfg = Bytes::new(&env);
    cfg.extend_from_slice(&5u32.to_be_bytes()); // min_interval_ledgers = 5
    vault.install_module(&mp_id, &CAP_EXEC_TRANSFER, &cfg, &None);
    vault.set_module_spend_cap(&mp_id, &tok, &2_500, &200, &None);

    // Tip > 5% rejected
    let label = Symbol::new(&env, "allowance");
    assert!(mp.try_create_pipe(&vault_id, &tok, &recipient, &100, &10, &10, &2, &label).is_err());
    // Interval below min_interval rejected
    assert!(mp.try_create_pipe(&vault_id, &tok, &recipient, &100, &5, &3, &2, &label).is_err());

    // Valid pipe: 1,000 + 50 keeper tip (5%), interval=10, max_runs=2
    let pid = mp.create_pipe(&vault_id, &tok, &recipient, &1_000, &50, &10, &2, &label);
    assert_eq!(mp.get_pipe_count(&vault_id), 1);

    // Immediate run before first interval is blocked (SC-15)
    assert!(mp.try_trigger_pipe(&vault_id, &pid, &keeper).is_err());

    // Advance 10 ledgers -> Run #1 by permissionless keeper succeeds
    set_seq(&env, 510);
    assert_eq!(mp.trigger_pipe(&vault_id, &pid, &keeper), 1);
    assert_eq!(tc.balance(&recipient), 1_000);
    assert_eq!(tc.balance(&keeper), 50);
    assert_eq!(mp.get_pipe(&vault_id, &pid).unwrap().runs_completed, 1);

    // Immediate re-trigger fails (too_soon)
    assert!(mp.try_trigger_pipe(&vault_id, &pid, &keeper).is_err());

    // Advance 10 ledgers -> Run #2 succeeds
    set_seq(&env, 520);
    assert_eq!(mp.trigger_pipe(&vault_id, &pid, &keeper), 2);
    assert_eq!(tc.balance(&recipient), 2_000);
    assert_eq!(tc.balance(&keeper), 100);
    assert_eq!(mp.list_pipes(&vault_id, &0, &10).len(), 1);

    // Advance another 10 ledgers -> Run #3 fails (max_runs)
    set_seq(&env, 530);
    assert!(mp.try_trigger_pipe(&vault_id, &pid, &keeper).is_err());

    // Uninstall + reinstall bumps generation so old pipe cannot fire
    let pid_stale = mp.create_pipe(&vault_id, &tok, &recipient, &100, &0, &10, &1, &label);
    vault.uninstall_module(&mp_id, &None);
    vault.install_module(&mp_id, &CAP_EXEC_TRANSFER, &cfg, &None);
    set_seq(&env, 550);
    assert!(mp.get_pipe(&vault_id, &pid_stale).is_none());
    assert!(mp.try_trigger_pipe(&vault_id, &pid_stale, &keeper).is_err());
}

#[test]
fn test_social_recovery_quorum_timelock_freeze_and_cancel() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 1_000);

    let owner = Address::generate(&env);
    let g1 = Address::generate(&env);
    let g2 = Address::generate(&env);
    let g3 = Address::generate(&env);
    let new_owner = Address::generate(&env);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);

    let sr_id = env.register(SocialRecoveryModule, ());
    let sr = SocialRecoveryModuleClient::new(&env, &sr_id);
    let mut cfg = Bytes::new(&env);
    cfg.extend_from_slice(&2u32.to_be_bytes()); // threshold = 2
    cfg.extend_from_slice(&20u32.to_be_bytes()); // timelock = 20
    cfg.extend_from_slice(&[3u8]); // 3 guardians
    cfg.append(&strkey_bytes(&g1));
    cfg.append(&strkey_bytes(&g2));
    cfg.append(&strkey_bytes(&g3));
    vault.install_module(
        &sr_id,
        &(CAP_EMERGENCY_FREEZE | CAP_VALIDATE_AUTH | bell_vault_sdk::CAP_RECOVERY),
        &cfg,
        &None,
    );

    // Guardian emergency freeze works immediately
    sr.guardian_freeze(&vault_id, &g1, &77);
    assert!(vault.status().frozen);
    vault.unfreeze(&None);
    assert!(!vault.status().frozen);

    // Proposal #1 with digest -> 2-of-3 quorum + timelock -> read-only validate_auth
    let digest_arr = [0x55u8; 32];
    let digest = BytesN::from_array(&env, &digest_arr);
    let p1 = sr.propose_recovery(&vault_id, &g1, &new_owner, &Some(digest.clone()));
    assert_eq!(p1, 1);
    assert!(!sr.is_recovery_ready(&vault_id, &p1));

    // Duplicate approval rejected
    assert!(sr.try_approve_recovery(&vault_id, &p1, &g1, &new_owner, &Some(digest.clone())).is_err());

    // Wrong new_owner binding rejected
    assert!(sr.try_approve_recovery(&vault_id, &p1, &g2, &g3, &Some(digest.clone())).is_err());

    // H-04: Wrong expected_digest binding rejected
    assert!(sr.try_approve_recovery(&vault_id, &p1, &g2, &new_owner, &None).is_err());

    // Second guardian reaches quorum 2/3, still blocked by timelock
    assert_eq!(sr.approve_recovery(&vault_id, &p1, &g2, &new_owner, &Some(digest.clone())), 2);
    assert!(!sr.is_recovery_ready(&vault_id, &p1));

    // Advance past timelock -> ready!
    set_seq(&env, 1_020);
    assert!(sr.is_recovery_ready(&vault_id, &p1));

    // H-04: Rogue guardian creates a newer proposal #1b; proposal_id-addressed sig_data stays immune to DoS.
    let _spam = sr.propose_recovery(&vault_id, &g3, &g3, &None);
    let mut marker_with_id = Bytes::from_slice(&env, VALIDATOR_MARKER);
    marker_with_id.extend_from_slice(&p1.to_be_bytes());

    let empty_ctx: Vec<Context> = vec![&env];
    let marker = Bytes::from_slice(&env, VALIDATOR_MARKER);
    // Legacy marker without proposal_id now sees spam proposal and fails.
    assert_eq!(
        env.try_invoke_contract_check_auth::<VaultAuthError>(
            &vault_id,
            &digest,
            VaultAuthSig::Validator(sr_id.clone(), marker.clone()).into_val(&env),
            &empty_ctx,
        ),
        Err(Ok(VaultAuthError::ValidatorRejected))
    );
    // Proposal-ID-addressed marker still passes!
    env.try_invoke_contract_check_auth::<VaultAuthError>(
        &vault_id,
        &digest,
        VaultAuthSig::Validator(sr_id.clone(), marker_with_id).into_val(&env),
        &empty_ctx,
    )
    .unwrap();

    // Owner cancels proposal #1 -> validate_auth now rejects
    sr.cancel_recovery(&vault_id, &p1);
    let mut cancelled_marker = Bytes::from_slice(&env, VALIDATOR_MARKER);
    cancelled_marker.extend_from_slice(&p1.to_be_bytes());
    assert_eq!(
        env.try_invoke_contract_check_auth::<VaultAuthError>(
            &vault_id,
            &digest,
            VaultAuthSig::Validator(sr_id.clone(), cancelled_marker).into_val(&env),
            &empty_ctx,
        ),
        Err(Ok(VaultAuthError::ValidatorRejected))
    );

    // Proposal #2 cancelled by owner blocks finalize_recovery
    let p2 = sr.propose_recovery(&vault_id, &g2, &new_owner, &None);
    sr.approve_recovery(&vault_id, &p2, &g3, &new_owner, &None);
    sr.cancel_recovery(&vault_id, &p2);
    set_seq(&env, 1_045);
    assert!(!sr.is_recovery_ready(&vault_id, &p2));
    assert!(sr.try_finalize_recovery(&vault_id, &p2).is_err());

    // Proposal #3 actually unfreezes a frozen vault AND rotates owner via CAP_RECOVERY syscalls!
    sr.guardian_freeze(&vault_id, &g1, &99);
    assert!(vault.status().frozen);
    let p3 = sr.propose_recovery(&vault_id, &g1, &new_owner, &None);
    sr.approve_recovery(&vault_id, &p3, &g2, &new_owner, &None);
    set_seq(&env, 1_070);
    assert_eq!(sr.finalize_recovery(&vault_id, &p3), new_owner);
    assert!(!vault.status().frozen);
    assert_eq!(vault.status().owner, new_owner);
}

#[test]
fn test_wave1_security_regressions() {
    use soroban_sdk::xdr::ToXdr;
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 100);

    let owner = Address::generate(&env);
    let to = Address::generate(&env);
    let tok = setup_token(&env, &owner);
    let (pk_bytes, sk) = gen_mldsa(1);
    let pk = BytesN::from_array(&env, &pk_bytes);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &Some(pk), &None, &false);
    mint(&env, &tok, &vault_id, 1_000);

    // SC-02: PQ vault blocks classical owner from calling execute(None) or set_module_enabled(false, None)
    let exec_call = Execution {
        target: tok.clone(),
        fn_name: Symbol::new(&env, "transfer"),
        args: vec![&env, vault_id.clone().into_val(&env), to.clone().into_val(&env), 10i128.into_val(&env)],
    };
    assert!(vault.try_execute(&exec_call, &None).is_err());

    // SC-01: Mutating Execution.args invalidates the XDR-bound PQ signature
    let exec_hash = env.crypto().sha256(&exec_call.clone().to_xdr(&env));
    let exec_payload = Bytes::from_slice(&env, &exec_hash.to_array());
    let valid_sig = sign_action(&env, &vault_id, &sk, crate::storage::ACT_EXEC_PQ, 0, &exec_payload);
    let tampered_call = Execution {
        target: tok.clone(),
        fn_name: Symbol::new(&env, "transfer"),
        args: vec![&env, vault_id.clone().into_val(&env), to.clone().into_val(&env), 999i128.into_val(&env)],
    };
    assert!(vault.try_execute(&tampered_call, &Some(valid_sig.clone())).is_err());
    vault.execute(&exec_call, &Some(valid_sig));
    assert_eq!(token::TokenClient::new(&env, &tok).balance(&to), 10);

    // SC-03: module_execute blocks SEP-41 mutating token calls
    let exec_mod = env.register(MockExecutor, ());
    let mut ip = strkey_bytes(&exec_mod);
    ip.extend_from_slice(&CAP_EXEC_TRANSFER.to_be_bytes());
    let isig = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 1, &ip);
    vault.install_module(&exec_mod, &CAP_EXEC_TRANSFER, &Bytes::new(&env), &Some(isig));
    assert!(vault.try_set_module_enabled(&exec_mod, &false, &None).is_err());

    let mut bad_call = exec_call.clone();
    bad_call.fn_name = Symbol::new(&env, "transfer");
    assert!(vault.try_module_execute(&exec_mod, &bad_call).is_err());

    // M-06: Uninstall + reinstall clears stale ModuleSpendCap via generation bump
    let mut cp = strkey_bytes(&exec_mod);
    cp.append(&strkey_bytes(&tok));
    cp.extend_from_slice(&500i128.to_be_bytes());
    cp.extend_from_slice(&100u32.to_be_bytes());
    let csig = sign_action(&env, &vault_id, &sk, crate::storage::ACT_SET_MOD_CAP, 2, &cp);
    vault.set_module_spend_cap(&exec_mod, &tok, &500, &100, &Some(csig));
    assert!(vault.get_module_spend_cap(&exec_mod, &tok).is_some());

    let mut up = strkey_bytes(&exec_mod);
    up.extend_from_slice(&[0u8]);
    let usig = sign_action(&env, &vault_id, &sk, crate::storage::ACT_UNINSTALL_MOD, 3, &up);
    vault.uninstall_module(&exec_mod, &Some(usig));
    let isig2 = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 4, &ip);
    vault.install_module(&exec_mod, &CAP_EXEC_TRANSFER, &Bytes::new(&env), &Some(isig2));
    assert!(vault.get_module_spend_cap(&exec_mod, &tok).is_none());

    // SC-08: __check_auth rejects cumulative transfers exceeding available balance
    let ctx1 = Context::Contract(ContractContext {
        contract: tok.clone(),
        fn_name: Symbol::new(&env, "transfer"),
        args: vec![&env, vault_id.clone().into_val(&env), to.clone().into_val(&env), 600i128.into_val(&env)],
    });
    let ctx2 = Context::Contract(ContractContext {
        contract: tok.clone(),
        fn_name: Symbol::new(&env, "transfer"),
        args: vec![&env, vault_id.clone().into_val(&env), to.clone().into_val(&env), 600i128.into_val(&env)],
    });
    // Install adaptive policy to create a pending reservation of 100 (leaving 890 available)
    let adapt_id = env.register(AdaptivePolicyModule, ());
    let acfg = encode_policy_cfg(&env, 50, 500, 20);
    let mut aip = strkey_bytes(&adapt_id);
    aip.extend_from_slice(&(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK).to_be_bytes());
    aip.append(&acfg);
    let aisig = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 5, &aip);
    vault.install_module(&adapt_id, &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK), &acfg, &Some(aisig));
    // Owner-only transfer of 100 (> soft 50, <= hard 500) queues reservation
    let qid = vault.transfer(&tok, &to, &100, &None);
    assert!(qid > 0);
    let d = BytesN::from_array(&env, &[0x77u8; 32]);
    let pq_sig = BytesN::from_array(&env, &sign_bytes(&sk, &d.to_array()));
    let two_ctx = vec![&env, ctx1, ctx2];
    let chk = env.try_invoke_contract_check_auth::<VaultAuthError>(
        &vault_id,
        &d,
        VaultAuthSig::Mldsa(pq_sig).into_val(&env),
        &two_ctx,
    );
    assert_eq!(chk, Err(Ok(VaultAuthError::ReservedBalance)));
}

#[test]
fn test_p0a_blind01_validator_cannot_call_module_or_non_sep41() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 1_000);

    let owner = Address::generate(&env);
    let g1 = Address::generate(&env);
    let g2 = Address::generate(&env);
    let ext_contract = Address::generate(&env);
    let (pk_bytes, sk) = gen_mldsa(42);
    let pk = BytesN::from_array(&env, &pk_bytes);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &Some(pk), &None, &false);

    let sr_id = env.register(SocialRecoveryModule, ());
    let sr = SocialRecoveryModuleClient::new(&env, &sr_id);
    let mut cfg = Bytes::new(&env);
    cfg.extend_from_slice(&1u32.to_be_bytes());
    cfg.extend_from_slice(&10u32.to_be_bytes());
    cfg.extend_from_slice(&[2u8]);
    cfg.append(&strkey_bytes(&g1));
    cfg.append(&strkey_bytes(&g2));
    let sr_caps = CAP_VALIDATE_AUTH | bell_vault_sdk::CAP_RECOVERY;
    let mut ip = strkey_bytes(&sr_id);
    ip.extend_from_slice(&sr_caps.to_be_bytes());
    ip.append(&cfg);
    let isig = sign_action(&env, &vault_id, &sk, ACT_INSTALL_MOD, 0, &ip);
    vault.install_module(&sr_id, &sr_caps, &cfg, &Some(isig));

    let digest = BytesN::from_array(&env, &[0xABu8; 32]);
    let p1 = sr.propose_recovery(&vault_id, &g1, &g2, &Some(digest.clone()));
    set_seq(&env, 1_015);
    let mut sig = Bytes::from_slice(&env, VALIDATOR_MARKER);
    sig.extend_from_slice(&p1.to_be_bytes());

    // Calling an installed module admin entrypoint via classical Validator MUST be PolicyDenied.
    let mod_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: sr_id.clone(),
            fn_name: Symbol::new(&env, "on_uninstall"),
            args: vec![&env, vault_id.clone().into_val(&env)],
        }),
    ];
    let r_mod = env.try_invoke_contract_check_auth::<VaultAuthError>(
        &vault_id,
        &digest,
        VaultAuthSig::Validator(sr_id.clone(), sig.clone()).into_val(&env),
        &mod_ctx,
    );
    assert_eq!(r_mod, Err(Ok(VaultAuthError::PolicyDenied)));

    // Calling an arbitrary non-SEP-41 contract on a PQ-armed vault via Validator MUST require StepUp.
    let ext_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: ext_contract,
            fn_name: Symbol::new(&env, "withdraw"),
            args: vec![&env, 999i128.into_val(&env)],
        }),
    ];
    let r_ext = env.try_invoke_contract_check_auth::<VaultAuthError>(
        &vault_id,
        &digest,
        VaultAuthSig::Validator(sr_id.clone(), sig).into_val(&env),
        &ext_ctx,
    );
    assert_eq!(r_ext, Err(Ok(VaultAuthError::StepUpRequired)));

    // Finalizing owner recovery on a PQ vault clears stale MldsaPk (H-04).
    let p_rot = sr.propose_recovery(&vault_id, &g1, &g2, &None);
    set_seq(&env, 1_030);
    sr.finalize_recovery(&vault_id, &p_rot);
    assert_eq!(vault.status().owner, g2);
    assert!(!vault.status().pq_enabled);
}

#[contract]
struct OwnerStepUpHook;

#[contractimpl]
impl OwnerStepUpHook {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "ownstep"),
            version: 1,
            kind_mask: MODULE_KIND_POLICY_HOOK,
            requested_caps: CAP_PRE_EXEC_HOOK,
        }
    }

    pub fn on_install(_env: Env, vault: Address, _config: Bytes) {
        vault.require_auth();
    }

    pub fn on_uninstall(_env: Env, vault: Address) {
        vault.require_auth();
    }

    pub fn pre_check(_env: Env, _vault: Address, _caller: Address, _action: ActionSummary) -> PolicyVerdict {
        PolicyVerdict::RequireStepUp(bell_vault_sdk::AUTH_TIER_OWNER)
    }
}

#[test]
fn test_vos_01_pending_action_module_tier_pause_uninstall_purge_and_rotation_cleanup() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 1_000);

    let owner = Address::generate(&env);
    let new_owner = Address::generate(&env);
    let to = Address::generate(&env);
    let tok = setup_token(&env, &owner);
    let tc = token::TokenClient::new(&env, &tok);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);
    mint(&env, &tok, &vault_id, 5_000);

    let exec_id = env.register(MockExecutor, ());
    let exec_client = MockExecutorClient::new(&env, &exec_id);
    vault.install_module(&exec_id, &CAP_EXEC_TRANSFER, &Bytes::new(&env), &None);
    vault.set_module_spend_cap(&exec_id, &tok, &2_000, &500, &None);

    let adapt_id = env.register(AdaptivePolicyModule, ());
    vault.install_module(
        &adapt_id,
        &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK),
        &encode_policy_cfg(&env, 100, 1_000, 20),
        &None,
    );

    let step_id = env.register(OwnerStepUpHook, ());
    vault.install_module(&step_id, &CAP_PRE_EXEC_HOOK, &Bytes::new(&env), &None);
    vault.set_module_enabled(&step_id, &false, &None);

    // 1. Module queues 200 (> soft 100) and Owner queues 200
    let qid_mod = exec_client.pull_and_send(&vault_id, &tok, &to, &200);
    let qid_own = vault.transfer(&tok, &to, &200, &None);
    assert!(qid_mod > 0 && qid_own > 0);

    // Enable OwnerStepUpHook (requires AUTH_TIER_OWNER): module-queued action MUST fail ("step_up_required")
    // while owner-queued action succeeds!
    vault.set_module_enabled(&step_id, &true, &None);
    set_seq(&env, 1_025);
    assert!(vault.try_execute_pending(&qid_mod).is_err());
    vault.execute_pending(&qid_own);
    assert_eq!(tc.balance(&to), 200);

    // 2. Disable OwnerStepUpHook, pause MockExecutor via set_module_enabled(false) -> execute_pending MUST fail ("mod_disabled")!
    vault.set_module_enabled(&step_id, &false, &None);
    vault.set_module_enabled(&exec_id, &false, &None);
    assert!(vault.try_execute_pending(&qid_mod).is_err());
    // Re-enabling MockExecutor allows execution
    vault.set_module_enabled(&exec_id, &true, &None);
    vault.execute_pending(&qid_mod);
    assert_eq!(tc.balance(&to), 400);

    // 3. uninstall_module purges only the removed module's queued PendingActions (leaves owner's intact)
    let qid_mod2 = exec_client.pull_and_send(&vault_id, &tok, &to, &150);
    let qid_own2 = vault.transfer(&tok, &to, &150, &None);
    assert_eq!(vault.get_pending_actions().len(), 2);
    vault.uninstall_module(&exec_id, &None);
    let rem = vault.get_pending_actions();
    assert_eq!(rem.len(), 1);
    assert_eq!(rem.get(0).unwrap().id, qid_own2);
    set_seq(&env, 1_060);
    assert!(vault.try_execute_pending(&qid_mod2).is_err());

    // 4. Self-owner rotation is rejected, and valid rotate_owner purges PendingActions, PendingInstall, & PendingUpgrade
    assert!(vault.try_rotate_owner(&vault_id, &None).is_err());
    vault.propose_module_install(&exec_id, &CAP_EXEC_TRANSFER, &Bytes::new(&env), &None);
    vault.propose_upgrade(&BytesN::from_array(&env, &[5u8; 32]), &2, &None);
    assert!(vault.get_pending_install().is_some());
    assert!(vault.get_pending_upgrade().is_some());
    vault.rotate_owner(&new_owner, &None);
    assert!(vault.get_pending_actions().is_empty());
    assert!(vault.get_pending_install().is_none());
    assert!(vault.get_pending_upgrade().is_none());
}

#[test]
fn test_vos_02_malformed_and_negative_sep41_amt_rejected_and_batch_approve_reservation() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 500);

    let owner = Address::generate(&env);
    let spender = Address::generate(&env);
    let to = Address::generate(&env);
    let tok = setup_token(&env, &owner);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);
    mint(&env, &tok, &vault_id, 1_000);

    let adapt_id = env.register(AdaptivePolicyModule, ());
    vault.install_module(
        &adapt_id,
        &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK),
        &encode_policy_cfg(&env, 100, 900, 20),
        &None,
    );

    // 1. Malformed non-i128 amount, missing amount, and negative i128 amount in SEP-41 call MUST panic ("bad_sep41_amt")!
    let bad_sym_call = Execution {
        target: tok.clone(),
        fn_name: Symbol::new(&env, "transfer"),
        args: vec![
            &env,
            vault_id.clone().into_val(&env),
            to.clone().into_val(&env),
            Symbol::new(&env, "nan").into_val(&env),
        ],
    };
    let missing_amt_call = Execution {
        target: tok.clone(),
        fn_name: Symbol::new(&env, "transfer"),
        args: vec![&env, vault_id.clone().into_val(&env), to.clone().into_val(&env)],
    };
    let neg_amt_call = Execution {
        target: tok.clone(),
        fn_name: Symbol::new(&env, "transfer"),
        args: vec![
            &env,
            vault_id.clone().into_val(&env),
            to.clone().into_val(&env),
            (-25i128).into_val(&env),
        ],
    };
    assert!(vault.try_execute(&bad_sym_call, &None).is_err());
    assert!(vault.try_execute(&missing_amt_call, &None).is_err());
    assert!(vault.try_execute(&neg_amt_call, &None).is_err());

    // 2. Queue 400 in PendingAction -> 600 unreserved out of 1,000.
    // Batching approve(90) + approve(90) + ... or approve(80) + transfer(80) when avail < sum MUST fail ("reserved")!
    let _q1 = vault.transfer(&tok, &to, &450, &None);
    let _q2 = vault.transfer(&tok, &to, &450, &None);
    // Available balance is now 1000 - 900 = 100 (and <= soft_limit 100/2 = 50 for untrusted so pre_check allows 50).
    AdaptivePolicyModuleClient::new(&env, &adapt_id).set_trusted(&vault_id, &spender, &true);
    AdaptivePolicyModuleClient::new(&env, &adapt_id).set_trusted(&vault_id, &to, &true);

    let batch_over_reserve = vec![
        &env,
        Execution {
            target: tok.clone(),
            fn_name: Symbol::new(&env, "approve"),
            args: vec![
                &env,
                vault_id.clone().into_val(&env),
                spender.into_val(&env),
                80i128.into_val(&env),
                9_000u32.into_val(&env),
            ],
        },
        Execution {
            target: tok.clone(),
            fn_name: Symbol::new(&env, "transfer"),
            args: vec![
                &env,
                vault_id.clone().into_val(&env),
                to.into_val(&env),
                80i128.into_val(&env),
            ],
        },
    ];
    assert!(vault.try_execute_batch(&batch_over_reserve, &None).is_err());
}

#[test]
fn test_vos_03_04_05_velocity_queue_cap_social_recovery_epoch_and_escrow_hardening() {
    let env = Env::default();
    env.mock_all_auths();
    set_seq(&env, 1_000);

    let owner = Address::generate(&env);
    let g1 = Address::generate(&env);
    let g2 = Address::generate(&env);
    let g3 = Address::generate(&env);
    let alice = Address::generate(&env);
    let mallory = Address::generate(&env);
    let agent = Address::generate(&env);
    let auditor = Address::generate(&env);
    let merchant = Address::generate(&env);
    let to = Address::generate(&env);
    let tok = setup_token(&env, &owner);
    let tc = token::TokenClient::new(&env, &tok);

    let vault_id = env.register(BellVaultOs, ());
    let vault = BellVaultOsClient::new(&env, &vault_id);
    vault.init(&owner, &None, &None, &false);
    mint(&env, &tok, &vault_id, 5_000);

    // --- VOS-03: VelocityGuard rolling max_volume blocks parallel PendingAction queue drain ---
    let adapt_id = env.register(AdaptivePolicyModule, ());
    vault.install_module(
        &adapt_id,
        &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK),
        &encode_policy_cfg(&env, 50, 1_000, 20),
        &None,
    );
    let vel_id = env.register(VelocityGuardModule, ());
    let vel = VelocityGuardModuleClient::new(&env, &vel_id);
    let mut vcfg = Bytes::new(&env);
    vcfg.extend_from_slice(&200u32.to_be_bytes()); // window = 200
    vcfg.extend_from_slice(&10u32.to_be_bytes()); // max_tx_count = 10
    vcfg.extend_from_slice(&250i128.to_be_bytes()); // max_volume = 250
    vcfg.extend_from_slice(&20u32.to_be_bytes()); // cooldown = 20
    vault.install_module(&vel_id, &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK), &vcfg, &None);

    // Queue 4 parallel PendingActions of 100 each (400 total > max_volume 250)
    let q1 = vault.transfer(&tok, &to, &100, &None);
    let q2 = vault.transfer(&tok, &to, &100, &None);
    let q3 = vault.transfer(&tok, &to, &100, &None);
    let q4 = vault.transfer(&tok, &to, &100, &None);
    set_seq(&env, 1_020);
    vault.execute_pending(&q1); // vol = 100
    vault.execute_pending(&q2); // vol = 200
    vault.execute_pending(&q3); // vol = 300 >= 250 (boundary crossing)
    // 4th queued transfer MUST be hard-blocked ("step_up_required") once volume >= max_volume!
    assert!(vault.try_execute_pending(&q4).is_err());
    assert_eq!(tc.balance(&to), 300);

    // Uninstall + reinstall VelocityGuard clears TokenState via generation bump
    assert!(vel.get_token_state(&vault_id, &tok).is_some());
    vault.cancel_pending(&q4, &None);
    vault.uninstall_module(&vel_id, &None);
    vault.install_module(&vel_id, &(CAP_PRE_EXEC_HOOK | CAP_POST_EXEC_HOOK), &vcfg, &None);
    assert!(vel.get_token_state(&vault_id, &tok).is_none());

    // --- VOS-04: SocialRecovery finalize_recovery bumps Gen to invalidate concurrent proposals & digests ---
    let sr_id = env.register(SocialRecoveryModule, ());
    let sr = SocialRecoveryModuleClient::new(&env, &sr_id);
    let mut scfg = Bytes::new(&env);
    scfg.extend_from_slice(&2u32.to_be_bytes());
    scfg.extend_from_slice(&10u32.to_be_bytes());
    scfg.extend_from_slice(&[3u8]);
    scfg.append(&strkey_bytes(&g1));
    scfg.append(&strkey_bytes(&g2));
    scfg.append(&strkey_bytes(&g3));
    vault.install_module(
        &sr_id,
        &(CAP_EMERGENCY_FREEZE | CAP_VALIDATE_AUTH | bell_vault_sdk::CAP_RECOVERY),
        &scfg,
        &None,
    );

    let dig = BytesN::from_array(&env, &[0xDDu8; 32]);
    let p_dig = sr.propose_recovery(&vault_id, &g1, &alice, &Some(dig.clone()));
    sr.approve_recovery(&vault_id, &p_dig, &g2, &alice, &Some(dig.clone()));

    let p_mallory = sr.propose_recovery(&vault_id, &g2, &mallory, &None);
    sr.approve_recovery(&vault_id, &p_mallory, &g3, &mallory, &None);

    let p_alice = sr.propose_recovery(&vault_id, &g1, &alice, &None);
    sr.approve_recovery(&vault_id, &p_alice, &g2, &alice, &None);

    set_seq(&env, 1_040);
    assert_eq!(sr.finalize_recovery(&vault_id, &p_alice), alice);
    assert_eq!(vault.status().owner, alice);

    // Concurrent p_mallory AND p_dig MUST now both be dead!
    assert!(sr.try_finalize_recovery(&vault_id, &p_mallory).is_err());
    let mut marker = Bytes::from_slice(&env, VALIDATOR_MARKER);
    marker.extend_from_slice(&p_dig.to_be_bytes());
    let empty_ctx: Vec<Context> = vec![&env];
    assert_eq!(
        env.try_invoke_contract_check_auth::<VaultAuthError>(
            &vault_id,
            &dig,
            VaultAuthSig::Validator(sr_id.clone(), marker).into_val(&env),
            &empty_ctx,
        ),
        Err(Ok(VaultAuthError::ValidatorRejected))
    );

    // --- VOS-05: AgentEscrow rejects self-auditor, self/vault merchant, & huge bond overflow ---
    let esc_id = env.register(AgentEscrowModule, ());
    let esc = AgentEscrowModuleClient::new(&env, &esc_id);
    vault.install_module(&esc_id, &(CAP_EXEC_TRANSFER | CAP_PRE_EXEC_HOOK), &Bytes::new(&env), &None);
    vault.set_module_spend_cap(&esc_id, &tok, &i128::MAX, &500, &None);

    // Self-auditor (auditor == Some(agent)) MUST fail ("agent_cfg")
    assert!(esc
        .try_set_agent(&vault_id, &agent, &i128::MAX, &30, &Some(agent.clone()), &vec![&env], &true)
        .is_err());

    esc.set_agent(&vault_id, &agent, &i128::MAX, &30, &Some(auditor), &vec![&env], &true);
    let memo = BytesN::from_array(&env, &[7u8; 32]);
    // Self-escrow merchant (esc_id) and vault merchant (vault_id) MUST fail ("merchant")
    assert!(esc.try_propose_payment(&vault_id, &agent, &tok, &esc_id, &50, &memo).is_err());
    assert!(esc.try_propose_payment(&vault_id, &agent, &tok, &vault_id, &50, &memo).is_err());
    // Overflowing bonded-instant amount (> i128::MAX / SLASH_BPS) MUST fail ("overflow") even if vault had balance
    mint(&env, &tok, &merchant, 1_000);
    esc.stake_bond(&merchant, &tok, &1_000);
    assert!(esc
        .try_propose_bonded_payment(&vault_id, &agent, &tok, &merchant, &(i128::MAX / 2), &memo, &true)
        .is_err());
}
