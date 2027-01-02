//! Strict `no_std` WebAuthn JSON scanner, configurable RP ID validation, and monotonic `signCount`.

use soroban_sdk::{Bytes, BytesN, Env};

use crate::storage::{read_u32_or, set_u32, DataKey, WEBAUTHN_RP_ID};

const MAX_RP_LEN: usize = 128;
const MAX_CDJ_LEN: usize = 512;

pub fn is_valid_rp_id(rp: &[u8]) -> bool {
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

/// Strict WebAuthn `clientDataJSON` parser: tolerates arbitrary whitespace/key order,
/// rejects malformed JSON, duplicate known keys, unescaped control chars, and `crossOrigin != false`.
#[inline(never)]
pub fn parse_client_data_json(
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

#[inline(never)]
pub fn verify_webauthn_challenge(
    env: &Env,
    pk: &BytesN<65>,
    challenge_raw: &[u8; 32],
    auth_data: &Bytes,
    client_data_json: &Bytes,
    sig: &BytesN<64>,
) -> bool {
    let cdj_len = client_data_json.len() as usize;
    if auth_data.len() < 37
        || cdj_len < 2
        || cdj_len > MAX_CDJ_LEN
        || (auth_data.get(32).unwrap() & 0x05) != 0x05
    {
        return false;
    }
    let mut rp_buf = [0u8; MAX_RP_LEN];
    let rp_len = if let Some(b) = env.storage().instance().get::<_, Bytes>(&DataKey::WebAuthnRpId) {
        let len = b.len() as usize;
        if len == 0 || len > MAX_RP_LEN {
            return false;
        }
        b.copy_into_slice(&mut rp_buf[..len]);
        len
    } else {
        let len = WEBAUTHN_RP_ID.len();
        rp_buf[..len].copy_from_slice(WEBAUTHN_RP_ID);
        len
    };
    let mut rp_hash = [0u8; 32];
    auth_data.slice(0..32).copy_into_slice(&mut rp_hash);
    if env
        .crypto()
        .sha256(&Bytes::from_slice(env, &rp_buf[..rp_len]))
        .to_array()
        != rp_hash
    {
        return false;
    }
    let mut cnt_bytes = [0u8; 4];
    auth_data.slice(33..37).copy_into_slice(&mut cnt_bytes);
    let new_count = u32::from_be_bytes(cnt_bytes);
    let stored_count = read_u32_or(env, &DataKey::PasskeySignCount, 0);
    if (stored_count > 0 || new_count > 0) && new_count <= stored_count {
        return false;
    }
    let mut origin_buf = [0u8; 8 + MAX_RP_LEN];
    origin_buf[..8].copy_from_slice(b"https://");
    origin_buf[8..8 + rp_len].copy_from_slice(&rp_buf[..rp_len]);
    let challenge_b64 = base64url_32(challenge_raw);
    let mut cdj_buf = [0u8; MAX_CDJ_LEN];
    client_data_json.copy_into_slice(&mut cdj_buf[..cdj_len]);
    if !parse_client_data_json(
        &cdj_buf[..cdj_len],
        &origin_buf[..8 + rp_len],
        &challenge_b64,
    ) {
        return false;
    }
    let client_hash = env.crypto().sha256(client_data_json).to_array();
    let mut signed = auth_data.clone();
    signed.extend_from_slice(&client_hash);
    let digest = env.crypto().sha256(&signed);
    env.crypto().secp256r1_verify(pk, &digest, sig);
    if new_count > stored_count {
        set_u32(env, DataKey::PasskeySignCount, new_count);
    }
    true
}

#[cfg_attr(not(test), allow(dead_code))]
pub(crate) fn base64url_32(input: &[u8; 32]) -> [u8; 43] {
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
