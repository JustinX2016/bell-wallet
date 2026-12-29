# Bell Vault OS Plugin Starter Template

Build a custom Soroban plugin for Bell Vault OS in minutes. This standalone crate implements the minimal ABI v1 contract surface (`manifest`, `on_install`, `on_uninstall`) plus a sample `pre_check` spending cap hook and `extend` TTL helper.

## Quick start

```bash
# Run unit tests
cargo test --manifest-path templates/vault-os-plugin-starter/Cargo.toml

# Build optimized Soroban WASM
stellar contract build --manifest-path templates/vault-os-plugin-starter/Cargo.toml --optimize
```

## Required ABI Checklist

- `manifest(env) -> ModuleManifest`: returns `VAULT_OS_ABI_VERSION` (`1`), unique `id`, `version`, `kind_mask`, and least-privilege `requested_caps`.
- `on_install(env, vault, config)`: must call `vault.require_auth()` and isolate state by `vault`.
- `on_uninstall(env, vault)`: must call `vault.require_auth()` and clean up or generation-bump per-vault state.
- Register the deployed WASM hash in Bell Module Registry (`CCP6DIEIX6FMFJAMUTHHWNMZAAZ7HXLWUVI3NYXS7YA6MRWQ7VMBGVPD` on Testnet) before installing into vaults that enable `require_registry`.
