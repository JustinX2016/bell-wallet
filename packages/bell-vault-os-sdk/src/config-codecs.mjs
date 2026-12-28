// Binary config encoders/decoders matching Bell Vault OS reference plugins.

function i128ToBeBytes(value) {
  const v = BigInt(value);
  if (v < 0n) {
    throw new RangeError("i128 config values must be non-negative");
  }
  const max = (1n << 127n) - 1n;
  if (v > max) {
    throw new RangeError("i128 overflow");
  }
  const out = new Uint8Array(16);
  let cur = v;
  for (let i = 15; i >= 0; i--) {
    out[i] = Number(cur & 0xffn);
    cur >>= 8n;
  }
  return out;
}

function beBytesToI128(bytes, offset = 0) {
  let out = 0n;
  for (let i = 0; i < 16; i++) {
    out = (out << 8n) | BigInt(bytes[offset + i]);
  }
  if ((bytes[offset] & 0x80) !== 0) {
    out -= 1n << 128n;
  }
  return out;
}

/**
 * Encodes `AdaptivePolicyModule` config:
 *   soft_limit (i128 BE 16B) || hard_limit (i128 BE 16B) || cooldown_ledgers (u32 BE 4B)
 */
export function encodeAdaptivePolicyConfig({ softLimit, hardLimit, cooldownLedgers }) {
  const soft = BigInt(softLimit);
  const hard = BigInt(hardLimit);
  const cooldown = Number(cooldownLedgers);
  if (soft < 0n || hard < soft) {
    throw new RangeError("Expected 0 <= softLimit <= hardLimit");
  }
  if (!Number.isInteger(cooldown) || cooldown <= 0 || cooldown > 0xffffffff) {
    throw new RangeError("Expected positive u32 cooldownLedgers");
  }
  const buf = new Uint8Array(36);
  buf.set(i128ToBeBytes(soft), 0);
  buf.set(i128ToBeBytes(hard), 16);
  const dv = new DataView(buf.buffer);
  dv.setUint32(32, cooldown, false);
  return buf;
}

export function decodeAdaptivePolicyConfig(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length !== 36) {
    throw new RangeError(`Expected 36-byte adaptive policy config, got ${u8.length}`);
  }
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  return {
    softLimit: beBytesToI128(u8, 0),
    hardLimit: beBytesToI128(u8, 16),
    cooldownLedgers: dv.getUint32(32, false),
  };
}

/**
 * Encodes `CanaryGuardModule` config as UTF-8 Stellar StrKey bytes for initial watcher.
 */
export function encodeCanaryConfig({ watcher }) {
  if (typeof watcher !== "string" || !/^[GC][A-Z2-7]{55}$/.test(watcher)) {
    throw new TypeError("watcher must be a valid Stellar G.../C... StrKey address");
  }
  return new TextEncoder().encode(watcher);
}

export function decodeCanaryConfig(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const watcher = new TextDecoder().decode(u8);
  if (!/^[GC][A-Z2-7]{55}$/.test(watcher)) {
    throw new RangeError("Invalid canary watcher StrKey payload");
  }
  return { watcher };
}

/**
 * Encodes `VelocityGuardModule` config (28 bytes BE):
 *   window_ledgers (u32) || max_tx_count (u32) || max_volume (i128) || cooldown_ledgers (u32)
 */
export function encodeVelocityConfig({ windowLedgers, maxTxCount, maxVolume, cooldownLedgers }) {
  const win = Number(windowLedgers);
  const maxTx = Number(maxTxCount);
  const vol = BigInt(maxVolume);
  const cool = Number(cooldownLedgers);
  if (!Number.isInteger(win) || win <= 0) throw new RangeError("windowLedgers must be > 0");
  if (!Number.isInteger(maxTx) || maxTx <= 0) throw new RangeError("maxTxCount must be > 0");
  if (vol <= 0n) throw new RangeError("maxVolume must be > 0");
  if (!Number.isInteger(cool) || cool <= 0) throw new RangeError("cooldownLedgers must be > 0");
  const buf = new Uint8Array(28);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, win, false);
  dv.setUint32(4, maxTx, false);
  buf.set(i128ToBeBytes(vol), 8);
  dv.setUint32(24, cool, false);
  return buf;
}

export function decodeVelocityConfig(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length !== 28) throw new RangeError(`Expected 28-byte velocity config, got ${u8.length}`);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  return {
    windowLedgers: dv.getUint32(0, false),
    maxTxCount: dv.getUint32(4, false),
    maxVolume: beBytesToI128(u8, 8),
    cooldownLedgers: dv.getUint32(24, false),
  };
}

/**
 * Encodes `AgentEscrowModule` default config (20 bytes BE):
 *   max_per_tx (i128) || dispute_window (u32)
 */
export function encodeAgentEscrowConfig({ maxPerTx, disputeWindow }) {
  const max = BigInt(maxPerTx);
  const win = Number(disputeWindow);
  if (max <= 0n) throw new RangeError("maxPerTx must be > 0");
  if (!Number.isInteger(win) || win <= 0) throw new RangeError("disputeWindow must be > 0");
  const buf = new Uint8Array(20);
  buf.set(i128ToBeBytes(max), 0);
  new DataView(buf.buffer).setUint32(16, win, false);
  return buf;
}

export function decodeAgentEscrowConfig(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length !== 20) throw new RangeError(`Expected 20-byte escrow config, got ${u8.length}`);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  return {
    maxPerTx: beBytesToI128(u8, 0),
    disputeWindow: dv.getUint32(16, false),
  };
}

/**
 * Encodes `PasskeyValidatorModule` config:
 *   uncompressed_p256_pk (65 bytes) || optional utf8 rp_id
 */
export function encodePasskeyConfig({ pkBytes, rpId = "bell.astroteam.site" }) {
  const pk = pkBytes instanceof Uint8Array ? pkBytes : new Uint8Array(pkBytes);
  if (pk.length !== 65) throw new RangeError(`Expected 65-byte uncompressed P-256 public key, got ${pk.length}`);
  const rp = new TextEncoder().encode(String(rpId || "").trim());
  if (rp.length === 0 || rp.length > 128) throw new RangeError("rpId must be 1..128 bytes");
  const out = new Uint8Array(65 + rp.length);
  out.set(pk, 0);
  out.set(rp, 65);
  return out;
}

/**
 * Encodes `GasSponsorModule` config (72 bytes):
 *   fee_token StrKey (56B UTF-8) || max_fee_per_tx (16B i128 BE)
 */
export function encodeGasSponsorConfig({ feeToken, maxFeePerTx }) {
  const addr = String(feeToken || "").trim();
  if (!/^C[A-Z2-7]{55}$/.test(addr)) {
    throw new TypeError("feeToken must be a valid Stellar SAC contract ID (C...)");
  }
  const max = BigInt(maxFeePerTx);
  if (max <= 0n) throw new RangeError("maxFeePerTx must be > 0");
  const out = new Uint8Array(72);
  out.set(new TextEncoder().encode(addr), 0);
  out.set(i128ToBeBytes(max), 56);
  return out;
}

export function decodeGasSponsorConfig(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length !== 72) throw new RangeError(`Expected 72-byte gas sponsor config, got ${u8.length}`);
  const feeToken = new TextDecoder().decode(u8.slice(0, 56));
  if (!/^C[A-Z2-7]{55}$/.test(feeToken)) throw new RangeError("Invalid feeToken StrKey");
  return { feeToken, maxFeePerTx: beBytesToI128(u8, 56) };
}
