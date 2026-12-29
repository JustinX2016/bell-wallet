//! Bell Vault OS Reference Plugin — WebAuthn P-256 + Raw P-256 Validator.
//! Multi-tenant singleton: binds a secp256r1 public key, RP ID, and monotonic signCount
//! per vault so TouchID/FaceID/Passkey and air-gapped P-256 signers work via `__check_auth`.

#![cfg_attr(not(test), no_std)]

use bell_vault_sdk::{
    ModuleManifest, CAP_VALIDATE_AUTH, MODULE_KIND_VALIDATOR, TTL_EXTEND_TO, TTL_THRESHOLD,
    VAULT_OS_ABI_VERSION,
};
use soroban_sdk::{contract, contractimpl, contracttype, Address, Bytes, BytesN, Env, Symbol};

pub const DEFAULT_RP_ID: &[u8] = b"bell.astroteam.site";
pub const RAW_DOMAIN: &[u8] = b"bell-passkey-raw-v1";
const MAX_RP_LEN: usize = 128;
const MAX_CDJ_LEN: usize = 512;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PasskeyConfig {
    pub pk: BytesN<65>,
    pub rp_id: Bytes,
    pub sign_count: u32,
    pub allow_raw_p256: bool,
}

#[allow(non_upper_case_globals, non_snake_case)]
mod DataKey {
    use soroban_sdk::Address;
    #[inline(always)]
    pub fn Passkey(vault: Address) -> (u32, Address) {
        (1, vault)
    }
}

fn is_valid_rp_id(rp: &[u8]) -> bool {
    if rp.is_empty() || rp.len() > MAX_RP_LEN {
        return false;
    }
    let mut lbl = 0usize;
    let mut prev = b'.';
    for &b in rp {
        if b == b'.' {
            if lbl == 0 || prev == b'-' {
                return false;
            }
            lbl = 0;
        } else if b.is_ascii_lowercase() || b.is_ascii_digit() || (b == b'-' && lbl > 0) {
            lbl = lbl.wrapping_add(1);
        } else {
            return false;
        }
        prev = b;
    }
    lbl > 0 && prev != b'-'
}

fn validate_rp_bytes(rp_id: &Bytes) -> ([u8; MAX_RP_LEN], usize) {
    let len = rp_id.len() as usize;
    let mut buf = [0u8; MAX_RP_LEN];
    if len == 0 || len > MAX_RP_LEN {
        panic!("rp_id");
    }
    rp_id.copy_into_slice(&mut buf[..len]);
    if !is_valid_rp_id(&buf[..len]) {
        panic!("rp_id");
    }
    (buf, len)
}

fn ws(s: &[u8], mut i: usize) -> usize {
    while i < s.len() && matches!(s[i], b' ' | b'\t' | b'\r' | b'\n') {
        i = i.wrapping_add(1);
    }
    i
}

fn str_end(s: &[u8], i: usize, allow_esc: bool) -> Option<usize> {
    if i >= s.len() || s[i] != b'"' {
        return None;
    }
    let mut k = i.wrapping_add(1);
    while k < s.len() {
        let b = s[k];
        if b == b'"' {
            return Some(k);
        }
        if b < 0x20 {
            return None;
        }
        if b == b'\\' {
            if !allow_esc {
                return None;
            }
            k = k.wrapping_add(2);
            continue;
        }
        k = k.wrapping_add(1);
    }
    None
}

fn skip_unknown(s: &[u8], i: usize) -> Option<usize> {
    fn skip_val(s: &[u8], mut i: usize, depth: u8) -> Option<usize> {
        if depth > 8 {
            return None;
        }
        i = ws(s, i);
        if i >= s.len() {
            return None;
        }
        match s[i] {
            b'"' => Some(str_end(s, i, true)?.wrapping_add(1)),
            b'{' => {
                i = ws(s, i.wrapping_add(1));
                if i < s.len() && s[i] == b'}' {
                    return Some(i.wrapping_add(1));
                }
                loop {
                    let ke = str_end(s, i, true)?;
                    i = ws(s, ke.wrapping_add(1));
                    if i >= s.len() || s[i] != b':' {
                        return None;
                    }
                    i = skip_val(s, i.wrapping_add(1), depth.wrapping_add(1))?;
                    i = ws(s, i);
                    if i >= s.len() {
                        return None;
                    }
                    if s[i] == b'}' {
                        return Some(i.wrapping_add(1));
                    }
                    if s[i] != b',' {
                        return None;
                    }
                    i = ws(s, i.wrapping_add(1));
                }
            }
            b'[' => {
                i = ws(s, i.wrapping_add(1));
                if i < s.len() && s[i] == b']' {
                    return Some(i.wrapping_add(1));
                }
                loop {
                    i = skip_val(s, i, depth.wrapping_add(1))?;
                    i = ws(s, i);
                    if i >= s.len() {
                        return None;
                    }
                    if s[i] == b']' {
                        return Some(i.wrapping_add(1));
                    }
                    if s[i] != b',' {
                        return None;
                    }
                    i = ws(s, i.wrapping_add(1));
                }
            }
            b't' if s[i..].starts_with(b"true") => Some(i + 4),
            b'f' if s[i..].starts_with(b"false") => Some(i + 5),
            b'n' if s[i..].starts_with(b"null") => Some(i + 4),
            b'-' | b'0'..=b'9' => {
                if s[i] == b'-' {
                    i += 1;
                }
                let start = i;
                while i < s.len() && s[i].is_ascii_digit() {
                    i += 1;
                }
                if i == start {
                    return None;
                }
                if i < s.len() && s[i] == b'.' {
                    i += 1;
                    let frac = i;
                    while i < s.len() && s[i].is_ascii_digit() {
                        i += 1;
                    }
                    if i == frac {
                        return None;
                    }
                }
                if i < s.len() && (s[i] == b'e' || s[i] == b'E') {
                    i += 1;
                    if i < s.len() && (s[i] == b'+' || s[i] == b'-') {
                        i += 1;
                    }
                    let exp = i;
                    while i < s.len() && s[i].is_ascii_digit() {
                        i += 1;
                    }
                    if i == exp {
                        return None;
                    }
                }
                Some(i)
            }
            _ => None,
        }
    }
    let end = skip_val(s, i, 0)?;
    if end < s.len() && !matches!(s[end], b',' | b'}' | b' ' | b'\t' | b'\r' | b'\n') {
        return None;
    }
    Some(end)
}

fn parse_client_data_json(
    cdj: &[u8],
    expect_origin: &[u8],
    expect_challenge_b64: &[u8; 43],
) -> bool {
    let n = cdj.len();
    let mut i = ws(cdj, 0);
    if i >= n || cdj[i] != b'{' {
        return false;
    }
    i = ws(cdj, i.wrapping_add(1));
    let mut seen: u8 = 0;
    loop {
        let ke = match str_end(cdj, i, false) {
            Some(e) => e,
            None => return false,
        };
        let key = &cdj[i.wrapping_add(1)..ke];
        i = ws(cdj, ke.wrapping_add(1));
        if i >= n || cdj[i] != b':' {
            return false;
        }
        i = ws(cdj, i.wrapping_add(1));
        if key == b"crossOrigin" {
            if (seen & 8) != 0 || n < i.wrapping_add(5) || &cdj[i..i.wrapping_add(5)] != b"false" {
                return false;
            }
            seen |= 8;
            i = i.wrapping_add(5);
        } else if key == b"type" || key == b"challenge" || key == b"origin" {
            let (bit, exp): (u8, &[u8]) = if key[0] == b't' {
                (1, b"webauthn.get")
            } else if key[0] == b'c' {
                (2, expect_challenge_b64)
            } else {
                (4, expect_origin)
            };
            if (seen & bit) != 0 {
                return false;
            }
            seen |= bit;
            let ve = match str_end(cdj, i, false) {
                Some(e) => e,
                None => return false,
            };
            if &cdj[i.wrapping_add(1)..ve] != exp {
                return false;
            }
            i = ve.wrapping_add(1);
        } else {
            i = match skip_unknown(cdj, i) {
                Some(nv) => nv,
                None => return false,
            };
        }
        i = ws(cdj, i);
        if i >= n {
            return false;
        }
        if cdj[i] == b'}' {
            return ws(cdj, i.wrapping_add(1)) == n && (seen & 0x07) == 0x07;
        }
        if cdj[i] != b',' {
            return false;
        }
        i = ws(cdj, i.wrapping_add(1));
    }
}

fn base64url_32(input: &[u8; 32]) -> [u8; 43] {
    const TBL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = [0u8; 43];
    let mut i = 0;
    let mut o = 0;
    while i < 30 {
        let b0 = input[i] as usize;
        let b1 = input[i + 1] as usize;
        let b2 = input[i + 2] as usize;
        out[o] = TBL[b0 >> 2];
        out[o + 1] = TBL[((b0 & 0x03) << 4) | (b1 >> 4)];
        out[o + 2] = TBL[((b1 & 0x0f) << 2) | (b2 >> 6)];
        out[o + 3] = TBL[b2 & 0x3f];
        i = i.wrapping_add(3);
        o = o.wrapping_add(4);
    }
    let b0 = input[30] as usize;
    let b1 = input[31] as usize;
    out[40] = TBL[b0 >> 2];
    out[41] = TBL[((b0 & 0x03) << 4) | (b1 >> 4)];
    out[42] = TBL[(b1 & 0x0f) << 2];
    out
}

#[contract]
pub struct PasskeyValidatorModule;

#[contractimpl]
impl PasskeyValidatorModule {
    pub fn manifest(env: Env) -> ModuleManifest {
        ModuleManifest {
            abi_version: VAULT_OS_ABI_VERSION,
            id: Symbol::new(&env, "passkey"),
            version: 2,
            kind_mask: MODULE_KIND_VALIDATOR,
            requested_caps: CAP_VALIDATE_AUTH,
        }
    }

    pub fn on_install(env: Env, vault: Address, config: Bytes) {
        vault.require_auth();
        if config.is_empty() {
            return;
        }
        if config.len() < 65 {
            panic!("config_len");
        }
        let mut pk_arr = [0u8; 65];
        config.slice(0..65).copy_into_slice(&mut pk_arr);
        if pk_arr[0] != 0x04 {
            panic!("pk_prefix");
        }
        let rp_id = if config.len() > 65 {
            let rp = config.slice(65..config.len());
            let _ = validate_rp_bytes(&rp);
            rp
        } else {
            Bytes::from_slice(&env, DEFAULT_RP_ID)
        };
        let key = DataKey::Passkey(vault);
        let ps = env.storage().persistent();
        ps.set(
            &key,
            &PasskeyConfig {
                pk: BytesN::from_array(&env, &pk_arr),
                rp_id,
                sign_count: 0,
                allow_raw_p256: false,
            },
        );
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn on_uninstall(env: Env, vault: Address) {
        vault.require_auth();
        env.storage().persistent().remove(&DataKey::Passkey(vault));
    }

    pub fn extend(env: Env, vault: Address) {
        let key = DataKey::Passkey(vault);
        let ps = env.storage().persistent();
        if ps.has(&key) {
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn set_passkey(
        env: Env,
        vault: Address,
        pk: BytesN<65>,
        rp_id: Bytes,
        allow_raw_p256: bool,
    ) {
        vault.require_auth();
        if pk.to_array()[0] != 0x04 {
            panic!("pk_prefix");
        }
        let _ = validate_rp_bytes(&rp_id);
        let key = DataKey::Passkey(vault);
        let ps = env.storage().persistent();
        // Preserve sign_count if keeping the same public key (prevents downgrade reset).
        let sign_count = match ps.get::<_, PasskeyConfig>(&key) {
            Some(prev) if prev.pk == pk => prev.sign_count,
            _ => 0,
        };
        ps.set(
            &key,
            &PasskeyConfig {
                pk,
                rp_id,
                sign_count,
                allow_raw_p256,
            },
        );
        ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// Monotonically advances the stored WebAuthn sign_count (vault-authenticated only).
    /// Separated from `validate_auth` so unauthenticated callers cannot DoS hardware passkeys.
    pub fn advance_sign_count(env: Env, vault: Address, new_count: u32) {
        vault.require_auth();
        let key = DataKey::Passkey(vault);
        let ps = env.storage().persistent();
        let mut cfg: PasskeyConfig = ps.get(&key).unwrap_or_else(|| panic!("no_passkey"));
        if new_count > cfg.sign_count {
            cfg.sign_count = new_count;
            ps.set(&key, &cfg);
            ps.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
    }

    pub fn get_passkey(env: Env, vault: Address) -> Option<PasskeyConfig> {
        env.storage().persistent().get(&DataKey::Passkey(vault))
    }

    /// Pure read-only validator (never mutates persistent state).
    pub fn validate_auth(env: Env, vault: Address, digest: BytesN<32>, sig_data: Bytes) -> bool {
        let key = DataKey::Passkey(vault.clone());
        let ps = env.storage().persistent();
        let cfg: PasskeyConfig = match ps.get(&key) {
            Some(c) => c,
            None => return false,
        };
        if sig_data.is_empty() {
            return false;
        }
        let tag = sig_data.get(0).unwrap();
        if tag == 0x01 {
            if !cfg.allow_raw_p256 || sig_data.len() != 65 {
                return false;
            }
            let mut sig_arr = [0u8; 64];
            sig_data.slice(1..65).copy_into_slice(&mut sig_arr);
            let mut msg = Bytes::from_slice(&env, RAW_DOMAIN);
            msg.extend_from_slice(&env.ledger().network_id().to_array());
            msg.append(&vault.to_string().to_bytes());
            msg.extend_from_slice(&digest.to_array());
            let hash = env.crypto().sha256(&msg);
            env.crypto()
                .secp256r1_verify(&cfg.pk, &hash, &BytesN::from_array(&env, &sig_arr));
            return true;
        }
        if tag == 0x02 {
            // Wire: 0x02 || auth_data_len(u16 BE) || auth_data || sig64 || client_data_json
            if sig_data.len() < 3 + 37 + 64 + 2 {
                return false;
            }
            let mut len_b = [0u8; 2];
            sig_data.slice(1..3).copy_into_slice(&mut len_b);
            let ad_len = u16::from_be_bytes(len_b) as u32;
            let sig_start = 3u32.saturating_add(ad_len);
            let cdj_start = sig_start.saturating_add(64);
            if ad_len < 37 || cdj_start >= sig_data.len() {
                return false;
            }
            let cdj_len = (sig_data.len() - cdj_start) as usize;
            if cdj_len > MAX_CDJ_LEN {
                return false;
            }
            let auth_data = sig_data.slice(3..sig_start);
            if (auth_data.get(32).unwrap() & 0x05) != 0x05 {
                return false;
            }
            let (rp_buf, rp_len) = validate_rp_bytes(&cfg.rp_id);
            let mut rp_hash = [0u8; 32];
            auth_data.slice(0..32).copy_into_slice(&mut rp_hash);
            if env
                .crypto()
                .sha256(&Bytes::from_slice(&env, &rp_buf[..rp_len]))
                .to_array()
                != rp_hash
            {
                return false;
            }
            let mut cnt_b = [0u8; 4];
            auth_data.slice(33..37).copy_into_slice(&mut cnt_b);
            let new_count = u32::from_be_bytes(cnt_b);
            if (cfg.sign_count > 0 || new_count > 0) && new_count <= cfg.sign_count {
                return false;
            }
            let mut origin_buf = [0u8; 8 + MAX_RP_LEN];
            origin_buf[..8].copy_from_slice(b"https://");
            origin_buf[8..8 + rp_len].copy_from_slice(&rp_buf[..rp_len]);
            let challenge_b64 = base64url_32(&digest.to_array());
            let cdj = sig_data.slice(cdj_start..sig_data.len());
            let mut cdj_buf = [0u8; MAX_CDJ_LEN];
            cdj.copy_into_slice(&mut cdj_buf[..cdj_len]);
            if !parse_client_data_json(
                &cdj_buf[..cdj_len],
                &origin_buf[..8 + rp_len],
                &challenge_b64,
            ) {
                return false;
            }
            let mut sig_arr = [0u8; 64];
            sig_data
                .slice(sig_start..cdj_start)
                .copy_into_slice(&mut sig_arr);
            let client_hash = env.crypto().sha256(&cdj).to_array();
            let mut signed = auth_data;
            signed.extend_from_slice(&client_hash);
            let signed_hash = env.crypto().sha256(&signed);
            env.crypto()
                .secp256r1_verify(&cfg.pk, &signed_hash, &BytesN::from_array(&env, &sig_arr));
            return true;
        }
        false
    }
}

#[cfg(test)]
mod fuzz_tests {
    use super::*;
    extern crate std;
    use std::vec::Vec as StdVec;

    #[test]
    fn test_fuzz_passkey_cdj_malformed() {
        let origin = b"https://bell.astroteam.site";
        let chal = [b'A'; 43];
        let mut valid = StdVec::new();
        valid.extend_from_slice(br#"{"type":"webauthn.get","challenge":""#);
        valid.extend_from_slice(&chal);
        valid.extend_from_slice(br#"","origin":"https://bell.astroteam.site","crossOrigin":false}"#);
        assert!(parse_client_data_json(&valid, origin, &chal));

        // 65 deterministic malformed, truncated, escaped, duplicate-key & injection payloads
        let mut cases: StdVec<&[u8]> = std::vec![
            b"",
            b"{",
            b"}",
            b"[]",
            b"null",
            b"{}",
            b"{\"type\":\"webauthn.get\"}",
            b"{\"type\":\"webauthn.create\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"crossOrigin\":true}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://evil.example\",\"crossOrigin\":false}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site.evil.com\",\"crossOrigin\":false}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB\",\"origin\":\"https://bell.astroteam.site\",\"crossOrigin\":false}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"crossOrigin\":false}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"crossOrigin\":false}",
            b"{\"type\":\"webauthn.get\",\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"origin\":\"https://evil.example\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"crossOrigin\":false,\"crossOrigin\":false}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"} trailing",
            b"{\"type\":\"webauthn.get\\u0020\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https:\\/\\/bell.astroteam.site\"}",
            b"{\"t\\u0079pe\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\n\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\t\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\r\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\x00\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"http://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site:443\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://BELL.ASTROTEAM.SITE\"}",
            b"{type:\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\"\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"extra\":[[[[[[[[[1]]]]]]]]]}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"extra\":\"unterminated",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"extra\":\x01}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"extra\":{\"a\":}}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",:1}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"\":1",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":123}",
            b"{\"type\":\"webauthn.get\",\"challenge\":true,\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":[\"webauthn.get\"],\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"crossOrigin\":\"false\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"crossOrigin\":0}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"crossOrigin\":fals}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"extra\":{",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"extra\":[",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"extra\":\"a\\\"",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"} {}",
            b"   {\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"",
            b"\x00{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\"}",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"a\":1,\"b\":\"x\"}X",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"a\":1} ,",
            b"{\"type\":\"webauthn.get\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://bell.astroteam.site\",\"a\":1,,}",
        ];
        // Truncate valid JSON at 15 distinct cut points
        let mut owned: StdVec<StdVec<u8>> = StdVec::new();
        for step in (1..valid.len()).step_by(std::cmp::max(1, valid.len() / 15)) {
            owned.push(valid[..step].to_vec());
        }
        let mut checked = 0usize;
        for c in cases.drain(..) {
            assert!(!parse_client_data_json(c, origin, &chal), "accepted malformed payload index {}", checked);
            checked += 1;
        }
        for c in &owned {
            assert!(!parse_client_data_json(c, origin, &chal), "accepted truncated payload len {}", c.len());
            checked += 1;
        }
        assert!(checked >= 65);
    }
}
