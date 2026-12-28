# `bell-vault-os-sdk`

Zero-dependency ESM SDK for building, validating, and integrating **Bell Vault OS v1.0** plugins on Stellar Soroban.

## Features
- Canonical ABI constants matching `contracts/bell_vault_sdk` (`MODULE_KIND`, `CAP`, `AUTH_TIER`, `AUDIT_TIER`).
- Bilingual (`en` / `vi`) capability risk descriptions (`describeCapabilities`).
- Pre-install validator catching ABI mismatches, unknown caps, capability overgrants, and revoked registry entries (`validateInstallRequest`).
- Binary config codecs for `AdaptivePolicyModule` (36 bytes BE) and `CanaryGuardModule` (StrKey UTF-8).
- SEP-43 wallet adapter bridge (`createVaultOsWalletAdapter`) compatible with `packages/bell-wallet-kit`.

## Test
```bash
node --test test/vault-os-sdk.test.mjs
```
