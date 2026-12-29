import test from "node:test";
import assert from "node:assert/strict";
import {
  VAULT_OS_ABI_VERSION,
  CAP,
  CAP_ALL_KNOWN,
  MODULE_KIND,
  AUDIT_TIER,
  describeCapabilities,
  validateInstallRequest,
  encodeAdaptivePolicyConfig,
  decodeAdaptivePolicyConfig,
  encodeCanaryConfig,
  decodeCanaryConfig,
  encodeVelocityConfig,
  decodeVelocityConfig,
  encodeAgentEscrowConfig,
  decodeAgentEscrowConfig,
  encodePasskeyConfig,
  encodeGasSponsorConfig,
  decodeGasSponsorConfig,
  encodeMoneyPipesConfig,
  decodeMoneyPipesConfig,
  encodeSocialRecoveryConfig,
  decodeSocialRecoveryConfig,
  encodeTimeCapsuleConfig,
  decodeTimeCapsuleConfig,
  encodeTeamTreasuryConfig,
  decodeTeamTreasuryConfig,
  createVaultOsWalletAdapter,
} from "../src/index.mjs";

test("capability bitmasks match canonical ABI and describe risks", () => {
  const mask = CAP.PRE_EXEC_HOOK | CAP.EXEC_TRANSFER | CAP.EMERGENCY_FREEZE;
  const en = describeCapabilities(mask, "en");
  assert.equal(en.unknownBits, 0);
  assert.equal(en.hasHighRisk, true);
  assert.deepEqual(
    en.items.map((i) => i.key),
    ["PRE_EXEC_HOOK", "EXEC_TRANSFER", "EMERGENCY_FREEZE"]
  );
  const vi = describeCapabilities(CAP.EMERGENCY_FREEZE, "vi");
  assert.equal(vi.hasHighRisk, false);
  assert.match(vi.items[0].label, /đóng băng/i);
  assert.equal((CAP_ALL_KNOWN & ~0xff) === 0, true);
  const rec = describeCapabilities(CAP.RECOVERY, "en");
  assert.equal(rec.hasHighRisk, true);
  assert.equal(rec.items[0].key, "RECOVERY");
});

test("validateInstallRequest detects overgrants, bad ABI, and revoked modules", () => {
  const manifest = {
    abi_version: VAULT_OS_ABI_VERSION,
    id: "adaptive",
    version: 1,
    kind_mask: MODULE_KIND.POLICY_HOOK,
    requested_caps: CAP.PRE_EXEC_HOOK | CAP.POST_EXEC_HOOK,
    audit_tier: AUDIT_TIER.AUDITED,
  };
  const ok = validateInstallRequest(manifest, CAP.PRE_EXEC_HOOK);
  assert.equal(ok.valid, true);
  assert.equal(ok.errors.length, 0);

  const overgrant = validateInstallRequest(manifest, CAP.PRE_EXEC_HOOK | CAP.EXEC_TRANSFER);
  assert.equal(overgrant.valid, false);
  assert.ok(overgrant.errors.includes("capability_overgrant"));
  assert.ok(overgrant.warnings.includes("requires_kernel_spend_cap"));

  const badAbi = validateInstallRequest({ ...manifest, abi_version: 99 }, CAP.PRE_EXEC_HOOK);
  assert.equal(badAbi.valid, false);
  assert.ok(badAbi.errors.some((e) => e.startsWith("abi_mismatch")));

  const revoked = validateInstallRequest(
    { ...manifest, audit_tier: AUDIT_TIER.REVOKED },
    CAP.PRE_EXEC_HOOK
  );
  assert.equal(revoked.valid, false);
  assert.ok(revoked.errors.includes("module_revoked_in_registry"));
});

test("adaptive policy config binary codec round-trips 36 bytes", () => {
  const bytes = encodeAdaptivePolicyConfig({
    softLimit: 1_000_000_000n,
    hardLimit: 10_000_000_000n,
    cooldownLedgers: 360,
  });
  assert.equal(bytes.length, 36);
  const decoded = decodeAdaptivePolicyConfig(bytes);
  assert.equal(decoded.softLimit, 1_000_000_000n);
  assert.equal(decoded.hardLimit, 10_000_000_000n);
  assert.equal(decoded.cooldownLedgers, 360);
  assert.throws(() =>
    encodeAdaptivePolicyConfig({ softLimit: 100n, hardLimit: 50n, cooldownLedgers: 10 })
  );
});

test("canary config codec validates Stellar StrKey", () => {
  const watcher = "G" + "A".repeat(55);
  const encoded = encodeCanaryConfig({ watcher });
  assert.equal(encoded.length, 56);
  assert.deepEqual(decodeCanaryConfig(encoded), { watcher });
  assert.throws(() => encodeCanaryConfig({ watcher: "INVALID" }));
});

test("SEP-43 adapter bridge proxies wallet calls and preflight checks", async () => {
  const fakeProvider = {
    isAvailable: async () => true,
    getAddress: async () => ({ address: "G" + "B".repeat(55), mode: "VAULT" }),
    signTransaction: async (xdr) => ({ signedTxXdr: `signed:${xdr}` }),
    signAuthEntry: async (entry) => ({ signedAuthEntry: `auth:${entry}` }),
  };
  const adapter = createVaultOsWalletAdapter(fakeProvider);
  assert.equal(await adapter.isAvailable(), true);
  assert.equal((await adapter.getAccount()).mode, "VAULT");
  assert.equal((await adapter.signTransaction("XDR1")).signedTxXdr, "signed:XDR1");
  assert.equal((await adapter.signAuthEntry("E1")).signedAuthEntry, "auth:E1");
  const check = adapter.preflightInstall(
    { abi_version: 1, requested_caps: CAP.EMERGENCY_FREEZE },
    CAP.EMERGENCY_FREEZE
  );
  assert.equal(check.valid, true);
});

test("velocity, agent escrow, and passkey config codecs round-trip cleanly", () => {
  const vel = encodeVelocityConfig({
    windowLedgers: 17280,
    maxTxCount: 10,
    maxVolume: 5_000_000_000n,
    cooldownLedgers: 360,
  });
  assert.equal(vel.length, 28);
  assert.deepEqual(decodeVelocityConfig(vel), {
    windowLedgers: 17280,
    maxTxCount: 10,
    maxVolume: 5_000_000_000n,
    cooldownLedgers: 360,
  });

  const esc = encodeAgentEscrowConfig({ maxPerTx: 100_000_000n, disputeWindow: 60 });
  assert.equal(esc.length, 20);
  assert.deepEqual(decodeAgentEscrowConfig(esc), {
    maxPerTx: 100_000_000n,
    disputeWindow: 60,
  });

  const pk = new Uint8Array(65).fill(0x04);
  const pkCfg = encodePasskeyConfig({ pkBytes: pk, rpId: "bell.astroteam.site" });
  assert.equal(pkCfg.length, 65 + "bell.astroteam.site".length);
  assert.throws(() => encodePasskeyConfig({ pkBytes: new Uint8Array(32) }));

  const sac = "C" + "D".repeat(55);
  const gs = encodeGasSponsorConfig({ feeToken: sac, maxFeePerTx: 10_000_000n });
  assert.equal(gs.length, 72);
  assert.deepEqual(decodeGasSponsorConfig(gs), { feeToken: sac, maxFeePerTx: 10_000_000n });

  const mp = encodeMoneyPipesConfig({ minIntervalLedgers: 12 });
  assert.equal(mp.length, 4);
  assert.deepEqual(decodeMoneyPipesConfig(mp), { minIntervalLedgers: 12 });
  assert.deepEqual(decodeMoneyPipesConfig(new Uint8Array(0)), { minIntervalLedgers: 1 });

  const g1 = "G" + "A".repeat(55);
  const g2 = "G" + "B".repeat(55);
  const g3 = "G" + "C".repeat(55);
  const sr = encodeSocialRecoveryConfig({ guardians: [g1, g2, g3], threshold: 2, timelockLedgers: 20 });
  assert.equal(sr.length, 9 + 3 * 56);
  assert.deepEqual(decodeSocialRecoveryConfig(sr), { guardians: [g1, g2, g3], threshold: 2, timelockLedgers: 20 });
  assert.throws(() => encodeSocialRecoveryConfig({ guardians: [g1, g1], threshold: 2, timelockLedgers: 20 }));

  const tc = encodeTimeCapsuleConfig({ minInactivityLedgers: 17280 });
  assert.equal(tc.length, 4);
  assert.deepEqual(decodeTimeCapsuleConfig(tc), { minInactivityLedgers: 17280 });
  assert.deepEqual(decodeTimeCapsuleConfig(new Uint8Array(0)), { minInactivityLedgers: 1 });

  const tr = encodeTeamTreasuryConfig({ signers: [g1, g2, g3], threshold: 2, autoLimit: 500_000_000n });
  assert.equal(tr.length, 21 + 3 * 56);
  assert.deepEqual(decodeTeamTreasuryConfig(tr), { signers: [g1, g2, g3], threshold: 2, autoLimit: 500_000_000n });
  assert.throws(() => encodeTeamTreasuryConfig({ signers: [g1, g2], threshold: 3, autoLimit: 0n }));
});
