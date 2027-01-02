// Bell Agent Wallet — Soroban Sub-Card Client & x402 Protocol Helpers
// SECURITY INVARIANT: This module holds ONLY the scoped Sub-Card holder keypair
// (`BELL_AGENT_SECRET`) — NEVER the Vault owner secret, ML-DSA-44 key, or mnemonic.

import dns from "node:dns/promises";
import net from "node:net";
import {
  Account,
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export const DEFAULT_WALLET_ID = "CBWKKMSENIXTSM7SO2TXOD3H6WBAD7WDRWTVCAREPHPKLVMPB3ROVLTS";
export const DEFAULT_ESCROW_ID = "CDQH37F6UGZ3ZGKVRZVW7GP5RO4YYOUKW3HUEWCIO2UGNW7PISUVILMC";
export const DEFAULT_TESTNET_RPC = "https://soroban-testnet.stellar.org";
export const DEFAULT_MAINNET_RPC = "https://mainnet.sorobanrpc.com";
export const DEFAULT_MAX_PAY_XLM = "2.0";
export const DEFAULT_MAX_PAY_USDC = "1.0";
export const ASSET_PRIMARY = 1; // USDC on default Bell Wallet deployments
export const ASSET_XLM = 2; // Native XLM SAC

export const CONTRACT_ID_RE = /^C[A-Z2-7]{55}$/;
export const ACCOUNT_ID_RE = /^G[A-Z2-7]{55}$/;
export const ADDRESS_RE = /^[GC][A-Z2-7]{55}$/;
export const SECRET_RE = /S[A-Z2-7]{55}/g;
export const BEARER_RE = /Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
export const HEX_SECRET_RE = /\b(secret|priv(?:ate)?_?key|mldsa_?sk|seed|token)\s*[:=]\s*["']?([0-9a-f]{32,})/gi;
export const TX_HASH_RE = /^[0-9a-f]{64}$/i;

export const DUMMY_READER_ACCOUNT = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const STROOPS_PER_UNIT = 10_000_000n;

function parseIpv6Hextets(ip) {
  let raw = String(ip || "").trim().toLowerCase().split("%")[0];
  if (!raw) return null;
  // Convert trailing dotted-quad IPv4 (e.g. ::ffff:127.0.0.1) to two hex hextets.
  const lastColon = raw.lastIndexOf(":");
  if (lastColon !== -1 && raw.includes(".")) {
    const v4Part = raw.slice(lastColon + 1);
    if (!net.isIPv4(v4Part)) return null;
    const octets = v4Part.split(".").map(Number);
    const h6 = ((octets[0] << 8) | octets[1]).toString(16);
    const h7 = ((octets[2] << 8) | octets[3]).toString(16);
    raw = `${raw.slice(0, lastColon + 1)}${h6}:${h7}`;
  }
  const halves = raw.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":").filter(Boolean) : [];
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && missing < 0) return null;
  const full = halves.length === 2 ? [...left, ...Array(missing).fill("0"), ...right] : left;
  if (full.length !== 8) return null;
  const out = [];
  for (const part of full) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
    out.push(parseInt(part, 16));
  }
  return out;
}

function isPrivateOrReservedIp(ip) {
  const clean = String(ip || "").trim().toLowerCase().split("%")[0];
  if (!clean) return true;
  if (net.isIPv4(clean)) {
    const parts = clean.split(".").map(Number);
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 192 && b === 88 && c === 99) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    const h = parseIpv6Hextets(clean);
    if (!h) return true;
    // ::/128 (unspecified) and ::1/128 (loopback)
    const zeroFirst7 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0 && h[6] === 0;
    if (zeroFirst7 && (h[7] === 0 || h[7] === 1)) return true;
    // ::ffff:0:0/96 (IPv4-mapped IPv6) and ::ffff:0:0:0/96 (SIIT IPv4-translated IPv6)
    if (
      h[0] === 0 &&
      h[1] === 0 &&
      h[2] === 0 &&
      h[3] === 0 &&
      ((h[4] === 0 && h[5] === 0xffff) || (h[4] === 0xffff && h[5] === 0))
    ) {
      const embeddedV4 = `${h[6] >> 8}.${h[6] & 0xff}.${h[7] >> 8}.${h[7] & 0xff}`;
      return isPrivateOrReservedIp(embeddedV4);
    }
    // ::/96 (deprecated IPv4-compatible IPv6)
    if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) return true;
    // 64:ff9b::/96 and 64:ff9b:1::/48 (NAT64)
    if (h[0] === 0x0064 && h[1] === 0xff9b) {
      const nat64V4 = `${h[6] >> 8}.${h[6] & 0xff}.${h[7] >> 8}.${h[7] & 0xff}`;
      if ((h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) || h[2] === 0x0001) {
        return isPrivateOrReservedIp(nat64V4) || true;
      }
    }
    // 100::/64 (discard prefix)
    if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;
    // 2001::/32 (Teredo) and 2001:db8::/32 (documentation)
    if (h[0] === 0x2001 && (h[1] === 0x0000 || h[1] === 0x0db8)) return true;
    // 2002::/16 (6to4 embedding IPv4)
    if (h[0] === 0x2002) {
      const embedded6to4 = `${h[1] >> 8}.${h[1] & 0xff}.${h[2] >> 8}.${h[2] & 0xff}`;
      return isPrivateOrReservedIp(embedded6to4);
    }
    // fc00::/7 (ULA), fe80::/10 (link-local), fec0::/10 (site-local), ff00::/8 (multicast)
    if ((h[0] & 0xfe00) === 0xfc00) return true;
    if ((h[0] & 0xffc0) === 0xfe80) return true;
    if ((h[0] & 0xffc0) === 0xfec0) return true;
    if ((h[0] & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(
  rawUrl,
  { allowPrivateHosts = false, requireHttps = false, skipDnsLookup = false, dnsLookup = dns.lookup } = {},
) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    const err = new Error(`SSRF_BLOCK: Unsupported URL protocol: ${parsed.protocol}`);
    err.code = "SSRF_BLOCK";
    throw err;
  }
  if (parsed.username || parsed.password) {
    const err = new Error("SSRF_BLOCK: refusing URL with embedded credentials");
    err.code = "SSRF_BLOCK";
    throw err;
  }
  if (requireHttps && parsed.protocol !== "https:") {
    const err = new Error(`SSRF_BLOCK: autoPay requires HTTPS (refusing insecure ${parsed.protocol})`);
    err.code = "SSRF_BLOCK";
    throw err;
  }
  if (allowPrivateHosts) return parsed;
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.+$/, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal") ||
    host.endsWith(".local") ||
    host.endsWith(".home.arpa")
  ) {
    const err = new Error(`SSRF_BLOCK: refusing private/local hostname "${host}"`);
    err.code = "SSRF_BLOCK";
    throw err;
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      const err = new Error(`SSRF_BLOCK: refusing private/reserved IP "${host}"`);
      err.code = "SSRF_BLOCK";
      throw err;
    }
    return parsed;
  }
  if (skipDnsLookup) return parsed;
  const addrs = await dnsLookup(host, { all: true, verbatim: true }).catch((e) => {
    const err = new Error(`SSRF_BLOCK: DNS lookup failed for "${host}": ${e?.message || e}`);
    err.code = "SSRF_BLOCK";
    throw err;
  });
  if (!Array.isArray(addrs) || !addrs.length || addrs.some((a) => isPrivateOrReservedIp(a.address))) {
    const err = new Error(`SSRF_BLOCK: "${host}" resolves to a private/reserved IP address`);
    err.code = "SSRF_BLOCK";
    throw err;
  }
  return parsed;
}

/**
 * Scrub Stellar S... secret keys, Bearer tokens, and labeled hex secrets from strings/errors.
 */
export function redactSecrets(input, extraSecret = "") {
  let text = String(input ?? "");
  if (extraSecret && typeof extraSecret === "string") {
    text = text.split(extraSecret).join("[REDACTED_SECRET]");
  }
  return text
    .replace(SECRET_RE, "[REDACTED_SECRET]")
    .replace(BEARER_RE, "Bearer [REDACTED_TOKEN]")
    .replace(HEX_SECRET_RE, "$1=[REDACTED_SECRET]");
}

/**
 * Strictly parse a positive base-10 integer string (rejects hex like "0x10", blanks, decimals, <= 0).
 */
export function parsePositiveStroops(value, label = "amountStroops") {
  const raw = typeof value === "bigint" ? value.toString() : String(value ?? "").trim();
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid ${label}: expected base-10 integer string, got "${raw}"`);
  }
  const n = BigInt(raw);
  if (n <= 0n) {
    throw new Error(`${label} must be greater than 0`);
  }
  return n;
}

export const DEFAULT_TESTNET_USDC_SAC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
export const MAINNET_USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

/**
 * Map a Stellar network name to CAIP-2 identifier (`stellar:testnet` or `stellar:pubnet`).
 */
export function toCaip2Network(network = "testnet") {
  const norm = normalizeX402Network(network);
  return norm === "mainnet" ? "stellar:pubnet" : "stellar:testnet";
}

/**
 * Resolve SAC contract ID for native XLM or Circle USDC on Testnet/Mainnet.
 */
export function resolveTokenSac(asset = "XLM", networkPassphrase = Networks.TESTNET) {
  const sym = String(asset || "XLM").trim().toUpperCase();
  if (sym === "XLM" || sym === "NATIVE") {
    return Asset.native().contractId(networkPassphrase);
  }
  if (sym === "USDC") {
    if (networkPassphrase === Networks.PUBLIC) {
      return new Asset("USDC", MAINNET_USDC_ISSUER).contractId(Networks.PUBLIC);
    }
    return DEFAULT_TESTNET_USDC_SAC;
  }
  return null;
}

/**
 * Parse a Stellar network identifier from header or body.
 * Normalize an x402 invoice network identifier to `"testnet"` or `"mainnet"` (or `null` if unknown).
 */
export function normalizeX402Network(raw) {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "testnet" || s === "stellar-testnet" || s === "stellar:testnet") return "testnet";
  if (
    s === "mainnet" ||
    s === "public" ||
    s === "pubnet" ||
    s === "stellar-mainnet" ||
    s === "stellar-public" ||
    s === "stellar:mainnet" ||
    s === "stellar:pubnet"
  ) {
    return "mainnet";
  }
  return null;
}

/**
 * Parse a decimal token amount (up to 7 fractional digits) into i128 base units (stroops).
 */
export function decimalToStroops(value) {
  const raw = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{1,7})?$/.test(raw)) {
    throw new Error(`Invalid decimal token amount: "${raw}"`);
  }
  const [wholePart, fracPart = ""] = raw.split(".");
  return BigInt(wholePart) * STROOPS_PER_UNIT + BigInt(fracPart.padEnd(7, "0"));
}

/**
 * Format i128 base units (stroops) as a fixed decimal string (trimmed trailing zeros, min 2 decimals).
 */
export function stroopsToDecimal(value, minDecimals = 2) {
  const n = BigInt(value ?? 0);
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / STROOPS_PER_UNIT;
  let frac = (abs % STROOPS_PER_UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  if (frac.length < minDecimals) frac = frac.padEnd(minDecimals, "0");
  return `${neg ? "-" : ""}${whole.toString()}${frac ? `.${frac}` : ""}`;
}

/**
 * Match Bell Wallet contract's fixed-window `budget_epoch(now, start, window)`.
 */
export function budgetEpoch(nowLedger, startLedger, windowLedgers) {
  const win = Number(windowLedgers || 0);
  if (win <= 0) return 0;
  const diff = Math.max(0, Number(nowLedger || 0) - Number(startLedger || 0));
  return Math.floor(diff / win);
}

/**
 * Resolve asset identifier (number 1..6 or symbol "USDC"/"XLM") to numeric Bell Wallet asset index.
 */
export function resolveAssetIndex(asset) {
  if (typeof asset === "number" && Number.isInteger(asset) && asset >= 1 && asset <= 6) {
    return asset;
  }
  const s = String(asset ?? "XLM").trim().toUpperCase();
  if (s === "XLM" || s === "NATIVE" || s === "2") return ASSET_XLM;
  if (s === "USDC" || s === "PRIMARY" || s === "1") return ASSET_PRIMARY;
  if (/^[1-6]$/.test(s)) return Number(s);
  throw new Error(`Unsupported asset identifier "${asset}" (expected XLM, USDC, or index 1-6)`);
}

export function assetSymbol(assetIndex) {
  if (Number(assetIndex) === ASSET_XLM) return "XLM";
  if (Number(assetIndex) === ASSET_PRIMARY) return "USDC";
  return `ASSET_${assetIndex}`;
}

export function resolveNetwork(networkName, explicitPassphrase, explicitRpcUrl) {
  const net = String(networkName || "testnet").trim().toLowerCase();
  const isMainnet = net === "mainnet" || net === "public" || net === "pubnet";
  const network = isMainnet ? "mainnet" : "testnet";
  const networkPassphrase =
    explicitPassphrase || (isMainnet ? Networks.PUBLIC : Networks.TESTNET);
  const rpcUrl =
    explicitRpcUrl || (isMainnet ? DEFAULT_MAINNET_RPC : DEFAULT_TESTNET_RPC);
  return { network, networkPassphrase, rpcUrl };
}

export function parseAllowlistEnv(raw) {
  if (!raw) return [];
  const items = Array.isArray(raw)
    ? raw
    : String(raw)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  const valid = [];
  for (const addr of items) {
    if (!ADDRESS_RE.test(addr)) {
      throw new Error(`Invalid Stellar address in allowlist: "${addr}"`);
    }
    if (!valid.includes(addr)) valid.push(addr);
  }
  return valid;
}

/**
 * Load runtime configuration from environment variables (with optional overrides).
 * Never exposes the secret in returned diagnostics/redacted helpers.
 */
export function loadAgentConfig(env = process.env, overrides = {}) {
  const walletId = String(overrides.walletId ?? env.BELL_WALLET_ID ?? DEFAULT_WALLET_ID).trim();
  if (!CONTRACT_ID_RE.test(walletId)) {
    throw new Error(`Invalid BELL_WALLET_ID (expected C... contract address, got "${walletId}")`);
  }

  const { network, networkPassphrase, rpcUrl } = resolveNetwork(
    overrides.network ?? env.BELL_NETWORK,
    overrides.networkPassphrase ?? env.BELL_NETWORK_PASSPHRASE,
    overrides.rpcUrl ?? env.BELL_RPC_URL,
  );

  const rawMaxXlm = String(overrides.maxPayXlm ?? env.BELL_AGENT_MAX_PAY_XLM ?? DEFAULT_MAX_PAY_XLM).trim();
  const maxPayXlmStroops = decimalToStroops(rawMaxXlm);
  if (maxPayXlmStroops <= 0n) {
    throw new Error("BELL_AGENT_MAX_PAY_XLM must be greater than 0");
  }

  const maxPayStroopsOverride = overrides.maxPayStroops ?? env.BELL_AGENT_MAX_PAY_STROOPS;
  const maxPayUsdcOverride = overrides.maxPayUsdc ?? env.BELL_AGENT_MAX_PAY_USDC;
  const defaultUsdcStroops = decimalToStroops(DEFAULT_MAX_PAY_USDC);
  const maxPayUsdcStroops = maxPayUsdcOverride !== undefined && String(maxPayUsdcOverride).trim() !== ""
    ? decimalToStroops(maxPayUsdcOverride)
    : (defaultUsdcStroops < maxPayXlmStroops ? defaultUsdcStroops : maxPayXlmStroops);
  if (maxPayUsdcStroops <= 0n) {
    throw new Error("BELL_AGENT_MAX_PAY_USDC must be greater than 0");
  }
  const maxPayStroops =
    maxPayStroopsOverride !== undefined && String(maxPayStroopsOverride).trim() !== ""
      ? parsePositiveStroops(maxPayStroopsOverride, "BELL_AGENT_MAX_PAY_STROOPS")
      : null;

  const localAllowedMerchants = parseAllowlistEnv(
    overrides.allowedMerchants ?? env.BELL_AGENT_ALLOWED_MERCHANTS,
  );

  const secret = String(overrides.agentSecret ?? env.BELL_AGENT_SECRET ?? "").trim();
  let agentKeypair = null;
  let agentPublicKey = String(overrides.agentPublicKey ?? env.BELL_AGENT_PUBLIC_KEY ?? "").trim() || null;

  if (secret) {
    if (!/^S[A-Z2-7]{55}$/.test(secret)) {
      throw new Error("Invalid BELL_AGENT_SECRET format (expected scoped Sub-Card S... secret key, never mnemonic/ML-DSA key)");
    }
    agentKeypair = Keypair.fromSecret(secret);
    agentPublicKey = agentKeypair.publicKey();
  } else if (agentPublicKey && !ACCOUNT_ID_RE.test(agentPublicKey)) {
    throw new Error(`Invalid BELL_AGENT_PUBLIC_KEY (expected G... address)`);
  }

  const baseFee = String(overrides.fee ?? env.BELL_AGENT_FEE ?? "2000000").trim();
  if (!/^\d+$/.test(baseFee)) {
    throw new Error("Invalid BELL_AGENT_FEE (must be integer stroops)");
  }

  return {
    walletId,
    network,
    networkPassphrase,
    rpcUrl,
    agentKeypair,
    agentPublicKey,
    hasSecret: Boolean(agentKeypair),
    maxPayXlm: rawMaxXlm,
    maxPayXlmStroops,
    maxPayUsdcStroops,
    maxPayStroops,
    localAllowedMerchants,
    baseFee,
    redact(msg) {
      return redactSecrets(msg, secret);
    },
  };
}

export function maxCeilingForAsset(config, assetIndex) {
  if (config.maxPayStroops !== null) return config.maxPayStroops;
  if (Number(assetIndex) === ASSET_PRIMARY) return config.maxPayUsdcStroops;
  return config.maxPayXlmStroops;
}

export function scAddr(addr) {
  return Address.fromString(addr).toScVal();
}

export function scU32(val) {
  return xdr.ScVal.scvU32(Number(val));
}

export function scI128(val) {
  const n = BigInt(val);
  const mask = (1n << 64n) - 1n;
  return xdr.ScVal.scvI128(
    new xdr.Int128Parts({
      hi: xdr.Int64.fromString((n >> 64n).toString()),
      lo: xdr.Uint64.fromString((n & mask).toString()),
    }),
  );
}

/**
 * Evaluate local & on-chain pre-flight safety checks before signing any `subcard_pay`.
 * Never signs or mutates state.
 */
export function evaluatePreflightChecks({
  config,
  merchant,
  assetIndex,
  amountStroops,
  subcard,
  vaultStatus,
  currentLedger,
  agentPublicKey,
}) {
  const checks = [];
  const errors = [];
  const amt = BigInt(amountStroops);

  if (!ADDRESS_RE.test(merchant || "")) {
    errors.push(`Invalid merchant address "${merchant}"`);
  }
  if (amt <= 0n) {
    errors.push(`Payment amount must be positive (got ${amt.toString()} stroops)`);
  }

  // CRITICAL: Reject if agent keypair IS the Vault owner keypair.
  if (agentPublicKey && vaultStatus?.owner && vaultStatus.owner === agentPublicKey) {
    errors.push(
      "SECURITY_BLOCK: BELL_AGENT_SECRET matches the Vault owner address! Only a scoped Sub-Card holder key may be configured.",
    );
  } else if (vaultStatus?.owner) {
    checks.push({ name: "not_vault_owner", ok: true });
  }

  // Vault safety state
  if (vaultStatus) {
    if (vaultStatus.duress) {
      errors.push("VAULT_DURESS_LOCKED: Bound Bell Wallet is in emergency duress lock.");
    } else if (vaultStatus.frozen) {
      errors.push("VAULT_FROZEN: Bound Bell Wallet is frozen.");
    } else {
      checks.push({ name: "vault_unlocked", ok: true });
    }
    if (Number(vaultStatus.mode) === 1 && Number(vaultStatus.phase) !== 0) {
      errors.push(`VAULT_NOT_ACTIVE: Shielded wallet is in phase ${vaultStatus.phase} (must be Active=0).`);
    }
    if (
      Number(vaultStatus.mode) === 1
      && Number(vaultStatus.threshold ?? 1) > 1
      && subcard?.assetSpentSource !== "get_subcard_spent"
    ) {
      errors.push(
        `MULTISIG_ACTIVE: Shielded wallet has guardian threshold ${vaultStatus.threshold} > 1 (subcard_pay requires solo mode).`,
      );
    } else if (vaultStatus.threshold !== undefined) {
      checks.push({
        name: Number(vaultStatus.threshold ?? 1) > 1 ? "multisig_subcard_v47" : "solo_mode",
        ok: true,
      });
    }
  }

  // Local safety ceiling
  const ceiling = maxCeilingForAsset(config, assetIndex);
  if (amt > ceiling) {
    errors.push(
      `SAFETY_CEILING_EXCEEDED: Requested ${stroopsToDecimal(amt)} ${assetSymbol(assetIndex)} (${amt} stroops) exceeds local ceiling ${stroopsToDecimal(ceiling)} ${assetSymbol(assetIndex)} (${ceiling} stroops).`,
    );
  } else {
    checks.push({
      name: "local_ceiling",
      ok: true,
      maxStroops: ceiling.toString(),
      requestedStroops: amt.toString(),
    });
  }

  // Local merchant allowlist
  if (config.localAllowedMerchants.length > 0) {
    if (!config.localAllowedMerchants.includes(merchant)) {
      errors.push(
        `MERCHANT_NOT_ALLOWED_LOCAL: Merchant ${merchant} is not in BELL_AGENT_ALLOWED_MERCHANTS.`,
      );
    } else {
      checks.push({ name: "local_merchant_allowlist", ok: true });
    }
  }

  // On-chain Sub-Card checks
  if (!subcard) {
    errors.push("SUBCARD_NOT_FOUND: No Sub-Card is registered for this agent key on the bound vault.");
  } else {
    if (!subcard.enabled) {
      errors.push("SUBCARD_DISABLED: Sub-Card is disabled or revoked on-chain.");
    } else {
      checks.push({ name: "subcard_enabled", ok: true });
    }

    const onChainMerchants = subcard.allowedRecipients || [];
    if (onChainMerchants.length > 0) {
      if (!onChainMerchants.includes(merchant)) {
        errors.push(
          `MERCHANT_NOT_WHITELISTED: Merchant ${merchant} is not in the on-chain Sub-Card allowed_recipients whitelist.`,
        );
      } else {
        checks.push({ name: "onchain_merchant_whitelist", ok: true });
      }
    } else {
      checks.push({ name: "onchain_merchant_whitelist", ok: true, unrestricted: true });
    }

    const refLedger = Number(currentLedger ?? vaultStatus?.ledger ?? 0);
    const rawRemaining = BigInt(subcard.remainingStroops ?? 0n);
    const remaining = rawRemaining > 0n ? rawRemaining : 0n;
    if (amt > remaining) {
      errors.push(
        `SUBCARD_BUDGET_EXCEEDED: Requested ${amt} stroops exceeds remaining Sub-Card budget (${remaining} stroops at ledger ${refLedger}).`,
      );
    } else {
      checks.push({
        name: "subcard_budget",
        ok: true,
        remainingStroops: remaining.toString(),
      });
    }
  }

  return {
    ok: errors.length === 0,
    checks,
    errors,
    ceilingStroops: ceiling.toString(),
  };
}

function normalizeSubCard(raw, currentLedger) {
  if (!raw) return null;
  const limit = BigInt(raw.limit ?? 0);
  const windowLedgers = Number(raw.window_ledgers ?? 0);
  const startLedger = Number(raw.start_ledger ?? 0);
  const rawSpent = BigInt(raw.spent ?? 0);
  const spentEpoch = Number(raw.spent_epoch ?? 0);
  const allowedRecipients = Array.isArray(raw.allowed_recipients)
    ? raw.allowed_recipients.map((a) => String(a))
    : [];
  const enabled = Boolean(raw.enabled);
  const epoch = currentLedger ? budgetEpoch(currentLedger, startLedger, windowLedgers) : spentEpoch;
  const effectiveSpent = epoch === spentEpoch ? rawSpent : 0n;
  const remaining = limit > effectiveSpent ? limit - effectiveSpent : 0n;
  const windowResetsAt = windowLedgers > 0 ? startLedger + (epoch + 1) * windowLedgers : null;

  return {
    enabled,
    limitStroops: limit.toString(),
    limitDisplay: stroopsToDecimal(limit),
    spentStroops: effectiveSpent.toString(),
    spentDisplay: stroopsToDecimal(effectiveSpent),
    remainingStroops: remaining.toString(),
    remainingDisplay: stroopsToDecimal(remaining),
    windowLedgers,
    startLedger,
    spentEpoch,
    currentEpoch: epoch,
    windowResetsAtLedger: windowResetsAt,
    allowedRecipients,
    multiAssetBudgetCaveat: true,
    budgetNote: "v4.5.x/v4.6.0 contract shares one SubCard limit across all assets without per-asset spent getter; verify remaining balance before multi-asset pays.",
  };
}

function normalizeVaultStatus(raw) {
  if (!raw) return null;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "bigint") out[k] = v.toString();
    else if (v instanceof Uint8Array) out[k] = Buffer.from(v).toString("hex");
    else out[k] = v;
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Create a scoped Bell Agent Soroban client.
 */
export function createBellAgentClient(config, deps = {}) {
  const rpcServer = deps.rpcServer || new rpc.Server(config.rpcUrl);
  const fetchImpl = deps.fetch || globalThis.fetch;

  async function simulateRead(method, args = []) {
    const reader = new Account(DUMMY_READER_ACCOUNT, "0");
    const tx = new TransactionBuilder(reader, {
      fee: "100000",
      networkPassphrase: config.networkPassphrase,
    })
      .addOperation(new Contract(config.walletId).call(method, ...args))
      .setTimeout(30)
      .build();
    const sim = await rpcServer.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      throw new Error(config.redact(`Simulation error calling ${method}: ${sim.error}`));
    }
    if (!sim.result?.retval) return null;
    return scValToNative(sim.result.retval);
  }

  async function getLatestLedger() {
    const res = await rpcServer.getLatestLedger();
    return Number(res.sequence || 0);
  }

  async function getVaultStatus() {
    const raw = await simulateRead("status");
    return normalizeVaultStatus(raw);
  }

  async function getSubCard(holderAddress = config.agentPublicKey, currentLedger = 0) {
    if (!holderAddress) {
      throw new Error("No agent public key configured (set BELL_AGENT_SECRET or BELL_AGENT_PUBLIC_KEY)");
    }
    const raw = await simulateRead("get_subcard", [scAddr(holderAddress)]);
    return normalizeSubCard(raw, currentLedger);
  }

  async function readSubCardAssetSpent(holderAddress = config.agentPublicKey, assetId = 2) {
    if (!holderAddress) return { asset: Number(assetId), spentStroops: "0", source: "none" };
    const idx = resolveAssetIndex(assetId);
    try {
      const raw = await simulateRead("get_subcard_spent", [scAddr(holderAddress), scU32(idx)]);
      if (raw !== null && raw !== undefined) {
        return { asset: idx, spentStroops: BigInt(raw).toString(), source: "get_subcard_spent" };
      }
    } catch {
      // Fallback for pre-v4.7 contracts without get_subcard_spent
    }
    try {
      const card = await getSubCard(holderAddress, 0);
      return {
        asset: idx,
        spentStroops: card ? String(card.spentStroops || "0") : "0",
        source: "legacy_subcard",
      };
    } catch {
      return { asset: idx, spentStroops: "0", source: "fallback_zero" };
    }
  }

  async function getXlmBalance(accountId = config.agentPublicKey) {
    if (!accountId) return null;
    try {
      const horizonBase =
        config.network === "mainnet"
          ? "https://horizon.stellar.org"
          : "https://horizon-testnet.stellar.org";
      const res = await fetchImpl(`${horizonBase}/accounts/${encodeURIComponent(accountId)}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (res.status === 404) return "0.00";
      if (!res.ok) return null;
      const json = await res.json();
      const native = (json.balances || []).find((b) => b.asset_type === "native");
      return native ? String(native.balance) : "0.00";
    } catch {
      return null;
    }
  }

  async function getStatus() {
    const [latestLedger, vaultStatus, xlmBalance] = await Promise.all([
      getLatestLedger().catch(() => 0),
      getVaultStatus().catch((err) => ({ error: config.redact(err.message) })),
      getXlmBalance().catch(() => null),
    ]);
    const refLedger = latestLedger || Number(vaultStatus?.ledger || 0);
    let subcard = null;
    let subcardError = null;
    let assetSpent = null;
    if (config.agentPublicKey) {
      try {
        subcard = await getSubCard(config.agentPublicKey, refLedger);
        const [xlmSpent, usdcSpent] = await Promise.all([
          readSubCardAssetSpent(config.agentPublicKey, 2),
          readSubCardAssetSpent(config.agentPublicKey, 1),
        ]);
        assetSpent = { XLM: xlmSpent, USDC: usdcSpent };
      } catch (err) {
        subcardError = config.redact(err.message);
      }
    }

    const ownerCollision = Boolean(
      config.agentPublicKey && vaultStatus?.owner && vaultStatus.owner === config.agentPublicKey,
    );

    return {
      ok: !ownerCollision,
      agentPublicKey: config.agentPublicKey,
      hasSigningKey: config.hasSecret,
      ownerKeyCollision: ownerCollision,
      walletId: config.walletId,
      network: config.network,
      rpcUrl: config.rpcUrl,
      latestLedger: refLedger,
      agentGasBalanceXlm: xlmBalance,
      safetyCeiling: {
        maxPayXlm: config.maxPayXlm,
        maxPayXlmStroops: config.maxPayXlmStroops.toString(),
        maxPayUsdcStroops: config.maxPayUsdcStroops.toString(),
        localAllowedMerchants: config.localAllowedMerchants,
      },
      vault: vaultStatus?.error
        ? { error: vaultStatus.error }
        : {
            mode: vaultStatus?.mode,
            phase: vaultStatus?.phase,
            threshold: vaultStatus?.threshold !== undefined ? Number(vaultStatus.threshold) : null,
            frozen: Boolean(vaultStatus?.frozen),
            duress: Boolean(vaultStatus?.duress),
            balancePrimaryStroops: vaultStatus?.balance_primary ?? null,
            balanceXlmStroops: vaultStatus?.balance_xlm ?? null,
            owner: vaultStatus?.owner ?? null,
          },
      subcard,
      assetSpent,
      subcardError,
    };
  }

  async function paySubCard({ merchant, asset = "XLM", amountStroops, amountDisplay, dryRun = false }) {
    const assetIndex = resolveAssetIndex(asset);
    const amt =
      amountStroops !== undefined && amountStroops !== null
        ? parsePositiveStroops(amountStroops, "amountStroops")
        : decimalToStroops(amountDisplay);

    if (!config.agentPublicKey) {
      throw new Error("BELL_AGENT_SECRET (or BELL_AGENT_PUBLIC_KEY for dry-run) is required");
    }

    const [vaultStatus, latestLedger] = await Promise.all([
      getVaultStatus(),
      getLatestLedger().catch(() => 0),
    ]);
    const refLedger = latestLedger || Number(vaultStatus?.ledger || 0);
    const subcard = await getSubCard(config.agentPublicKey, refLedger);
    const assetSpentInfo = await readSubCardAssetSpent(config.agentPublicKey, assetIndex);
    const subcardLimit = BigInt(subcard?.limitStroops || "0");
    const rawAssetSpent = BigInt(assetSpentInfo.spentStroops || "0");
    const clampedAssetSpent = rawAssetSpent > 0n ? rawAssetSpent : 0n;
    const clampedAssetRemaining = subcardLimit > clampedAssetSpent ? subcardLimit - clampedAssetSpent : 0n;
    const effectiveSubcard = subcard && assetSpentInfo.source === "get_subcard_spent"
      ? {
          ...subcard,
          spentStroops: clampedAssetSpent.toString(),
          spentDisplay: stroopsToDecimal(clampedAssetSpent),
          remainingStroops: clampedAssetRemaining.toString(),
          remainingDisplay: stroopsToDecimal(clampedAssetRemaining),
          assetSpentSource: assetSpentInfo.source,
        }
      : subcard;

    const preflight = evaluatePreflightChecks({
      config,
      merchant,
      assetIndex,
      amountStroops: amt,
      subcard: effectiveSubcard,
      vaultStatus,
      currentLedger: refLedger,
      agentPublicKey: config.agentPublicKey,
    });

    if (!preflight.ok) {
      const err = new Error(config.redact(preflight.errors.join(" | ")));
      err.code = "PREFLIGHT_REJECTED";
      err.preflight = preflight;
      throw err;
    }

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        walletId: config.walletId,
        agentPublicKey: config.agentPublicKey,
        merchant,
        asset: assetSymbol(assetIndex),
        assetIndex,
        amountStroops: amt.toString(),
        amountDisplay: `${stroopsToDecimal(amt)} ${assetSymbol(assetIndex)}`,
        preflight,
        subcardBefore: subcard,
      };
    }

    if (!config.agentKeypair) {
      throw new Error("BELL_AGENT_SECRET is required to sign and submit subcard_pay");
    }

    // Custom submit hook (useful for testing)
    if (deps.submitSubcardPay) {
      const res = await deps.submitSubcardPay({
        walletId: config.walletId,
        holder: config.agentPublicKey,
        merchant,
        assetIndex,
        amountStroops: amt,
      });
      return {
        ok: true,
        dryRun: false,
        walletId: config.walletId,
        agentPublicKey: config.agentPublicKey,
        merchant,
        asset: assetSymbol(assetIndex),
        assetIndex,
        amountStroops: amt.toString(),
        amountDisplay: `${stroopsToDecimal(amt)} ${assetSymbol(assetIndex)}`,
        preflight,
        txHash: res.txHash,
        ledger: res.ledger ?? null,
        explorerUrl:
          config.network === "testnet"
            ? `https://stellar.expert/explorer/testnet/tx/${res.txHash}`
            : `https://stellar.expert/explorer/public/tx/${res.txHash}`,
      };
    }

    const account = await rpcServer.getAccount(config.agentPublicKey);
    const built = new TransactionBuilder(account, {
      fee: config.baseFee,
      networkPassphrase: config.networkPassphrase,
    })
      .addOperation(
        new Contract(config.walletId).call(
          "subcard_pay",
          scAddr(config.agentPublicKey),
          scAddr(merchant),
          scU32(assetIndex),
          scI128(amt),
        ),
      )
      .setTimeout(180)
      .build();

    const sim = await rpcServer.simulateTransaction(built);
    if (rpc.Api.isSimulationError(sim)) {
      throw new Error(config.redact(`subcard_pay simulation reverted: ${sim.error}`));
    }

    const prepared = rpc.assembleTransaction(built, sim).build();
    prepared.sign(config.agentKeypair);

    let sent = await rpcServer.sendTransaction(prepared);
    for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) {
      await sleep(1200);
      sent = await rpcServer.sendTransaction(prepared);
    }
    if (sent.status === "ERROR" || sent.status === "DUPLICATE") {
      throw new Error(config.redact(`Soroban sendTransaction failed: ${sent.status}`));
    }

    for (let i = 0; i < 40; i += 1) {
      await sleep(1500);
      const got = await rpcServer.getTransaction(sent.hash);
      if (got.status === "SUCCESS") {
        return {
          ok: true,
          dryRun: false,
          walletId: config.walletId,
          agentPublicKey: config.agentPublicKey,
          merchant,
          asset: assetSymbol(assetIndex),
          assetIndex,
          amountStroops: amt.toString(),
          amountDisplay: `${stroopsToDecimal(amt)} ${assetSymbol(assetIndex)}`,
          preflight,
          txHash: sent.hash,
          ledger: got.ledger ?? null,
          explorerUrl:
            config.network === "testnet"
              ? `https://stellar.expert/explorer/testnet/tx/${sent.hash}`
              : `https://stellar.expert/explorer/public/tx/${sent.hash}`,
        };
      }
      if (got.status === "FAILED") {
        throw new Error(config.redact(`subcard_pay failed on-chain (${sent.hash})`));
      }
    }
    throw new Error(config.redact(`subcard_pay confirmation timeout (${sent.hash})`));
  }

  /**
   * Fetch a URL; if HTTP 402 is returned, parse the x402 invoice, run safety checks,
   * and (only when `autoPay` is true) pay via `subcard_pay` and retry with payment proof headers.
   */
  async function fetchX402({
    url,
    method = "GET",
    headers = {},
    body,
    autoPay = false,
    dryRun = false,
    allowPrivateHosts = Boolean(config.allowPrivateHosts),
    allowInsecureHttp = Boolean(config.allowInsecureHttp),
    expectedPayTo,
    expectedAsset,
    maxInvoiceStroops,
    dnsLookup,
  }) {
    const isMockFetch = fetchImpl !== globalThis.fetch && !dnsLookup;
    const parsedUrl = await assertSafePublicUrl(url, {
      allowPrivateHosts: Boolean(allowPrivateHosts),
      requireHttps: Boolean(autoPay) && !allowInsecureHttp,
      skipDnsLookup: isMockFetch,
      ...(dnsLookup ? { dnsLookup } : {}),
    });
    void parsedUrl;

    const baseHeaders = { ...headers };
    const reqMethod = String(method || "GET").toUpperCase();
    let reqBody;
    if (body !== undefined && reqMethod !== "GET" && reqMethod !== "HEAD") {
      reqBody = typeof body === "string" ? body : JSON.stringify(body);
      if (!baseHeaders["content-type"] && !baseHeaders["Content-Type"]) {
        baseHeaders["content-type"] = "application/json";
      }
    }

    const first = await fetchImpl(url, {
      method: reqMethod,
      headers: baseHeaders,
      ...(reqBody !== undefined ? { body: reqBody } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    const firstText = await first.text();
    let firstJson = null;
    try {
      firstJson = JSON.parse(firstText);
    } catch {}

    if (first.status !== 402) {
      const safeHeaders = {};
      for (const [k, v] of first.headers.entries()) {
        const lk = k.toLowerCase();
        if (lk === "set-cookie" || lk === "authorization" || lk === "proxy-authenticate") continue;
        safeHeaders[k] = v;
      }
      return {
        ok: first.ok,
        status: first.status,
        paid: false,
        data: firstJson ?? firstText,
        headers: safeHeaders,
      };
    }

    const invoice = parseX402Challenge(first.status, first.headers, firstJson);
    if (!invoice) {
      throw new Error("Received HTTP 402 but could not parse a valid Stellar x402 invoice");
    }

    if (!autoPay) {
      return {
        ok: false,
        status: 402,
        paid: false,
        paymentRequired: true,
        invoice,
        message:
          "HTTP 402 Payment Required. Re-run with auto_pay=true after reviewing invoice amount and merchant.",
      };
    }

    // CRITICAL: Block cross-network spending (e.g. Mainnet agent receiving a Testnet 402 invoice).
    const invoiceNet = normalizeX402Network(invoice.network);
    if (!invoiceNet || invoiceNet !== config.network) {
      const err = new Error(
        `NETWORK_MISMATCH: Invoice requests network "${invoice.network}", but agent is configured for "${config.network}". Refusing to pay.`,
      );
      err.code = "NETWORK_MISMATCH";
      throw err;
    }

    if (expectedPayTo && invoice.payTo !== String(expectedPayTo).trim()) {
      const err = new Error(
        `INVOICE_MERCHANT_MISMATCH: Invoice payTo "${invoice.payTo}" does not match expected tool payTo "${expectedPayTo}". Refusing to pay.`,
      );
      err.code = "INVOICE_MERCHANT_MISMATCH";
      throw err;
    }
    if (expectedAsset && invoice.asset.toUpperCase() !== String(expectedAsset).trim().toUpperCase()) {
      const err = new Error(
        `INVOICE_ASSET_MISMATCH: Invoice asset "${invoice.asset}" does not match expected tool asset "${expectedAsset}". Refusing to pay.`,
      );
      err.code = "INVOICE_ASSET_MISMATCH";
      throw err;
    }
    if (
      maxInvoiceStroops !== undefined &&
      maxInvoiceStroops !== null &&
      BigInt(invoice.amountStroops) > parsePositiveStroops(maxInvoiceStroops, "maxInvoiceStroops")
    ) {
      const err = new Error(
        `INVOICE_PRICE_EXCEEDED: Invoice demands ${invoice.amountStroops} stroops, exceeding expected tool price ${maxInvoiceStroops} stroops. Refusing to pay.`,
      );
      err.code = "INVOICE_PRICE_EXCEEDED";
      throw err;
    }

    const payment = await paySubCard({
      merchant: invoice.payTo,
      asset: invoice.asset,
      amountStroops: invoice.amountStroops,
      dryRun,
    });

    if (dryRun) {
      return {
        ok: true,
        status: 402,
        paid: false,
        dryRun: true,
        invoice,
        payment,
      };
    }

    const proofHeaders = buildX402PaymentHeaders({
      txHash: payment.txHash,
      payTo: invoice.payTo,
      amountStroops: invoice.amountStroops,
      asset: invoice.asset,
      assetContractId: invoice.assetContractId || undefined,
      network: invoice.network || `stellar-${config.network}`,
      walletId: config.walletId,
      scheme: invoice.scheme,
      invoiceId: invoice.invoiceId || undefined,
    });

    // H-01: Re-validate URL & DNS immediately before post-settlement retry (closes DNS rebinding window).
    await assertSafePublicUrl(url, {
      allowPrivateHosts: Boolean(allowPrivateHosts),
      requireHttps: Boolean(autoPay) && !allowInsecureHttp,
      skipDnsLookup: isMockFetch,
      ...(dnsLookup ? { dnsLookup } : {}),
    });

    const cleanRetryHeaders = {};
    for (const [hk, hv] of Object.entries(baseHeaders)) {
      const lk = hk.toLowerCase();
      if (lk === "x-payment-tx" || lk === "x-payment" || lk === "payment-signature" || lk === "x-payment-invoice") {
        continue;
      }
      cleanRetryHeaders[hk] = hv;
    }

    // Use a brand-new timeout signal after on-chain settlement, and block redirects so proof headers never leak.
    const second = await fetchImpl(url, {
      method: reqMethod,
      headers: {
        ...cleanRetryHeaders,
        ...proofHeaders,
      },
      ...(reqBody !== undefined ? { body: reqBody } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    const secondText = await second.text();
    let secondJson = null;
    try {
      secondJson = JSON.parse(secondText);
    } catch {}

    let paymentResponse = null;
    const payResB64 = second.headers.get("payment-response");
    if (payResB64) {
      try {
        paymentResponse = JSON.parse(Buffer.from(payResB64, "base64").toString("utf8"));
      } catch {}
    }

    return {
      ok: second.ok,
      status: second.status,
      paid: second.ok,
      txHash: payment.txHash,
      explorerUrl: payment.explorerUrl,
      paymentReceiptHeader: second.headers.get("x-payment-receipt") || null,
      paymentResponse,
      invoice,
      payment,
      data: secondJson ?? secondText,
    };
  }

  return {
    config,
    getLatestLedger,
    getVaultStatus,
    getSubCard,
    readSubCardAssetSpent,
    getXlmBalance,
    getStatus,
    paySubCard,
    fetchX402,
  };
}

/**
 * Read a header value case-insensitively from Fetch Headers or a plain header object.
 */
function getHeader(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") return String(headers.get(name) || "");
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower && v !== undefined && v !== null) return String(v);
  }
  return "";
}

/**
 * Parse an HTTP 402 response from:
 *   1. `PAYMENT-REQUIRED` header (x402 V2 base64 JSON)
 *   2. JSON body (`accepts[0]`) (x402 V1 / V2)
 *   3. `WWW-Authenticate: x402 ...` fallback
 */
export function parseX402Challenge(status, headers, jsonBody) {
  if (Number(status) !== 402) return null;

  const parseAccept = (pick, rootVersion = 1, rootResource = null) => {
    if (!pick || typeof pick !== "object") return null;
    const payTo = String(pick.payTo || pick.recipient || "").trim();
    const amountStroops = String(
      pick.amountStroops ?? pick.maxAmountRequired ?? pick.amount ?? "",
    ).trim();
    if (!ADDRESS_RE.test(payTo) || !/^\d+$/.test(amountStroops) || BigInt(amountStroops) <= 0n) {
      return null;
    }
    const extra = pick.extra && typeof pick.extra === "object" ? pick.extra : {};
    const asset = String(extra.assetSymbol || pick.asset || "XLM").toUpperCase();
    const assetContractId =
      CONTRACT_ID_RE.test(String(pick.assetContractId || ""))
        ? String(pick.assetContractId)
        : CONTRACT_ID_RE.test(String(pick.asset || ""))
          ? String(pick.asset)
          : null;
    const displayAsset = CONTRACT_ID_RE.test(asset) ? (extra.assetSymbol || "TOKEN") : asset;
    return {
      x402Version: Number(rootVersion || 1),
      scheme: String(pick.scheme || "stellar-subcard-x402"),
      network: String(pick.network || "stellar-testnet"),
      asset: String(displayAsset).toUpperCase(),
      ...(assetContractId ? { assetContractId } : {}),
      amountStroops,
      amountDisplay: String(
        pick.amountDisplay || `${stroopsToDecimal(amountStroops)} ${String(displayAsset).toUpperCase()}`,
      ),
      payTo,
      resource: pick.resource || rootResource || null,
      invoiceId: pick.invoiceId || extra.invoiceId || null,
      escrowContract: pick.escrowContract || extra.escrowContract || null,
      requireEscrow: Boolean(pick.requireEscrow || extra.requireEscrow),
      facilitatorUrl: pick.facilitatorUrl || extra.facilitatorUrl || null,
      description: pick.description || extra.description || null,
      maxTimeoutSeconds: Number(pick.maxTimeoutSeconds || 180),
      extra: Object.keys(extra).length > 0 ? extra : null,
    };
  };

  // Priority 1: x402 V2 `PAYMENT-REQUIRED` base64 JSON header
  const prHeader = getHeader(headers, "payment-required").trim();
  if (prHeader) {
    try {
      const decoded = JSON.parse(Buffer.from(prHeader, "base64").toString("utf8"));
      const accepts = decoded?.accepts;
      if (Array.isArray(accepts) && accepts.length > 0) {
        const pick = accepts.find((a) => String(a?.scheme || "").includes("stellar")) || accepts[0];
        const parsed = parseAccept(pick, decoded?.x402Version || 2, decoded?.resource?.url || decoded?.resource || null);
        if (parsed) return parsed;
      }
    } catch {}
  }

  // Priority 2: JSON body `accepts[]`
  const accepts = jsonBody?.accepts;
  if (Array.isArray(accepts) && accepts.length > 0) {
    const pick = accepts.find((a) => String(a?.scheme || "").includes("stellar")) || accepts[0];
    const parsed = parseAccept(pick, jsonBody?.x402Version || 1, jsonBody?.resource?.url || null);
    if (parsed) return parsed;
  }

  // Priority 3: `WWW-Authenticate: x402 realm="...", network="...", payTo="G...", amount="10000000"`
  const wwwAuth = getHeader(headers, "www-authenticate");
  if (wwwAuth && /x402/i.test(wwwAuth)) {
    const kv = {};
    for (const m of wwwAuth.matchAll(/(\w+)="([^"]*)"/g)) {
      kv[m[1]] = m[2];
    }
    const payTo = String(kv.payTo || "").trim();
    const amountStroops = String(kv.amount || "").trim();
    if (ADDRESS_RE.test(payTo) && /^\d+$/.test(amountStroops) && BigInt(amountStroops) > 0n) {
      const asset = String(kv.asset || "XLM").toUpperCase();
      return {
        x402Version: 1,
        scheme: "stellar-subcard-x402",
        network: String(kv.network || "stellar-testnet"),
        asset,
        amountStroops,
        amountDisplay: `${stroopsToDecimal(amountStroops)} ${asset}`,
        payTo,
        resource: kv.realm || null,
        invoiceId: kv.invoice || null,
        escrowContract: null,
        requireEscrow: false,
        facilitatorUrl: null,
        description: null,
        maxTimeoutSeconds: 180,
        extra: null,
      };
    }
  }

  return null;
}

/**
 * Build x402 V2 (`PAYMENT-SIGNATURE`), V1 (`X-PAYMENT`), and native (`X-Payment-Tx`) headers.
 */
export function buildX402PaymentHeaders({
  txHash,
  payTo,
  amountStroops,
  asset = "XLM",
  assetContractId,
  network = "stellar-testnet",
  walletId,
  scheme = "stellar-subcard-x402",
  invoiceId,
  escrowId,
}) {
  const cleanHash = String(txHash || "").trim().toLowerCase();
  if (!TX_HASH_RE.test(cleanHash)) {
    throw new Error(`Invalid txHash for x402 payment header: "${txHash}"`);
  }
  const assetUpper = String(asset).toUpperCase();
  const v1Envelope = {
    x402Version: 1,
    scheme,
    network,
    payload: {
      txHash: cleanHash,
      payTo,
      amountStroops: String(amountStroops),
      asset: assetUpper,
      ...(walletId ? { walletId } : {}),
      ...(invoiceId ? { invoiceId } : {}),
      ...(escrowId ? { escrowId: String(escrowId) } : {}),
    },
  };
  const v2Envelope = {
    x402Version: 2,
    scheme,
    network: toCaip2Network(network),
    payload: {
      txHash: cleanHash,
      payTo,
      amountStroops: String(amountStroops),
      asset: assetUpper,
      ...(assetContractId ? { assetContractId } : {}),
      ...(walletId ? { walletId } : {}),
      ...(invoiceId ? { invoiceId } : {}),
      ...(escrowId ? { escrowId: String(escrowId) } : {}),
    },
  };
  return {
    "X-Payment-Tx": cleanHash,
    "X-PAYMENT": Buffer.from(JSON.stringify(v1Envelope), "utf8").toString("base64"),
    "PAYMENT-SIGNATURE": Buffer.from(JSON.stringify(v2Envelope), "utf8").toString("base64"),
    ...(invoiceId ? { "X-Payment-Invoice": String(invoiceId) } : {}),
  };
}

/**
 * Generate ready-to-paste MCP configuration JSON for Claude Desktop / Cursor / Antigravity.
 * NEVER embeds real secret values — always uses safe placeholders.
 */
export function buildMcpConfig({
  walletId = DEFAULT_WALLET_ID,
  network = "testnet",
  rpcUrl,
  maxPayXlm = DEFAULT_MAX_PAY_XLM,
  allowedMerchants = [],
  serverPath = "packages/bell-agent-mcp/src/mcp-server.mjs",
  client = "generic",
  transport = "stdio",
  httpUrl = "http://127.0.0.1:8788/mcp",
} = {}) {
  const resolved = resolveNetwork(network, undefined, rpcUrl);
  if (transport === "http" || transport === "streamable-http") {
    return {
      client,
      transport: "streamable-http",
      protocolVersion: "2025-03-26",
      securityWarning:
        "Protect the Streamable HTTP endpoint with Origin validation and localhost binding or TLS auth proxy. Use ONLY a scoped Sub-Card holder key.",
      mcpServers: {
        "bell-agent-wallet": {
          url: String(httpUrl || "http://127.0.0.1:8788/mcp"),
          transport: "streamable-http",
        },
      },
    };
  }
  const env = {
    BELL_WALLET_ID: CONTRACT_ID_RE.test(walletId) ? walletId : "<C..._BELL_WALLET_ID>",
    BELL_AGENT_SECRET: "<S..._SCOPED_SUBCARD_HOLDER_KEY_ONLY>",
    BELL_NETWORK: resolved.network,
    BELL_RPC_URL: resolved.rpcUrl,
    BELL_AGENT_MAX_PAY_XLM: String(maxPayXlm || DEFAULT_MAX_PAY_XLM),
  };
  if (Array.isArray(allowedMerchants) && allowedMerchants.length > 0) {
    env.BELL_AGENT_ALLOWED_MERCHANTS = allowedMerchants.join(",");
  }

  return {
    client,
    transport: "stdio",
    securityWarning:
      "Use ONLY a scoped Sub-Card holder key (BELL_AGENT_SECRET). NEVER insert your Vault owner secret, ML-DSA-44 key, or 12/24-word mnemonic.",
    mcpServers: {
      "bell-agent-wallet": {
        command: "node",
        args: [serverPath],
        env,
      },
    },
  };
}

/**
 * Helper to verify a Soroban transaction paid `>= requiredStroops` of `asset` to `payTo`.
 * CAP-67 safe: tracks `classicPaid` and `eventPaid` separately so a classic native XLM payment
 * that ALSO emits a SAC `transfer` event is NEVER double-counted.
 * Sub-Card binding: binds `subcard_paid` events to real SAC `transfer` outflows from the
 * same emitting wallet contract ID (`transfer.from === subcard_paid.walletId`).
 */
export function extractPaidStroopsFromTx(
  tx,
  payTo,
  { asset = "XLM", assetContractId, networkPassphrase = Networks.TESTNET, allowedWalletIds } = {},
) {
  const assetUpper = String(asset || "XLM").toUpperCase();
  const expectedSac =
    assetContractId ||
    (assetUpper === "XLM" ? Asset.native().contractId(networkPassphrase) : null);
  const walletAllowSet =
    Array.isArray(allowedWalletIds) && allowedWalletIds.length > 0
      ? new Set(allowedWalletIds)
      : null;

  let classicPaid = 0n;
  let eventPaid = 0n;
  const sacByFrom = new Map();
  const subcardEventsByWallet = new Map();
  let subcardMeta = null;

  // 1) Classic native XLM payment operations in envelopeXdr
  if (assetUpper === "XLM" && tx?.envelopeXdr) {
    try {
      const parsed = TransactionBuilder.fromXDR(tx.envelopeXdr, networkPassphrase);
      const inner = parsed?.innerTransaction || parsed;
      const txSource = inner?.source || "";
      for (const op of inner?.operations || []) {
        const opSource = op.source || txSource;
        if (
          op.type === "payment" &&
          op.destination === payTo &&
          opSource !== payTo &&
          op.asset?.isNative?.()
        ) {
          classicPaid += decimalToStroops(op.amount);
        }
      }
    } catch {}
  }

  // 2) Authoritative Soroban contract events (SAC `transfer` + bound `subcard_paid` metadata)
  const eventGroups = tx?.events?.contractEventsXdr || [];
  for (const group of eventGroups) {
    const list = Array.isArray(group) ? group : [group];
    for (const ev of list) {
      try {
        if (ev?.type?.name !== "contract") continue;
        const cidRaw = ev.contractId?.value ?? ev.contractId;
        if (!cidRaw) continue;
        const contractId = StrKey.encodeContract(Buffer.from(cidRaw));
        const v0 = ev.body?.v0 ?? (typeof ev.body?.value === "function" ? ev.body.value() : ev.body?.value);
        const topics = v0?.topics || [];
        if (topics.length === 0) continue;
        const eventName = scValToNative(topics[0]);

        if (eventName === "subcard_paid") {
          if (walletAllowSet && !walletAllowSet.has(contractId)) continue;
          const data = scValToNative(v0.data);
          // `SubCardPaid` uses data_format="vec": [holder, to, asset, amount]
          if (Array.isArray(data) && data.length >= 4 && String(data[1]) === payTo) {
            const evAmt = BigInt(data[3] ?? 0);
            if (evAmt > 0n) {
              subcardEventsByWallet.set(
                contractId,
                (subcardEventsByWallet.get(contractId) || 0n) + evAmt,
              );
              subcardMeta = {
                walletId: contractId,
                holder: String(data[0]),
                to: String(data[1]),
                assetIndex: Number(data[2]),
                amountStroops: evAmt.toString(),
              };
            }
          }
          continue;
        }

        if (eventName === "transfer" && expectedSac && contractId === expectedSac && topics.length >= 3) {
          const fromAddr = String(scValToNative(topics[1]));
          const toAddr = String(scValToNative(topics[2]));
          if (toAddr !== payTo || fromAddr === payTo) continue;
          const rawData = scValToNative(v0.data);
          const amt =
            typeof rawData === "bigint"
              ? rawData
              : rawData && typeof rawData === "object" && typeof rawData.amount === "bigint"
                ? rawData.amount
                : 0n;
          if (amt > 0n) {
            eventPaid += amt;
            sacByFrom.set(fromAddr, (sacByFrom.get(fromAddr) || 0n) + amt);
          }
        }
      } catch {}
    }
  }

  // Bind `subcard_paid` strictly to real SAC transfers from the SAME wallet contract ID.
  let subcardPaidStroops = 0n;
  for (const [walletId, evSum] of subcardEventsByWallet.entries()) {
    const sacSum = sacByFrom.get(walletId) || 0n;
    const attributed = sacSum < evSum ? sacSum : evSum;
    subcardPaidStroops += attributed;
  }

  // Never sum classicPaid + eventPaid (CAP-67 emits SAC transfer events for classic XLM payments).
  const totalPaid = eventPaid > 0n ? eventPaid : classicPaid;
  const hasSubcardEvent = subcardPaidStroops > 0n;

  return { totalPaid, classicPaid, eventPaid, subcardPaidStroops, hasSubcardEvent, subcardMeta };
}

/**
 * Extract verified `esc_open` ATP Escrow events from a Soroban transaction matching merchant & minimum amount.
 */
export function extractEscrowOpenedFromTx(
  tx,
  { escrowContract = DEFAULT_ESCROW_ID, merchant, minAmountStroops = 0n } = {},
) {
  const matches = [];
  const minAmt = BigInt(minAmountStroops ?? 0);
  const eventGroups = tx?.events?.contractEventsXdr || [];
  for (const group of eventGroups) {
    const list = Array.isArray(group) ? group : [group];
    for (const ev of list) {
      try {
        if (ev?.type?.name !== "contract") continue;
        const cidRaw = ev.contractId?.value ?? ev.contractId;
        if (!cidRaw) continue;
        const contractId = StrKey.encodeContract(Buffer.from(cidRaw));
        if (escrowContract && contractId !== escrowContract) continue;
        const v0 = ev.body?.v0 ?? (typeof ev.body?.value === "function" ? ev.body.value() : ev.body?.value);
        const topics = v0?.topics || [];
        if (topics.length === 0) continue;
        const eventName = scValToNative(topics[0]);
        if (eventName !== "esc_open") continue;
        const data = scValToNative(v0.data);
        // EscrowOpened uses data_format="vec": [id, vault, agent, merchant, amount, settle_after, status, bonded_instant]
        if (Array.isArray(data) && data.length >= 5) {
          const evMerchant = String(data[3]);
          const evAmount = BigInt(data[4] ?? 0);
          if (merchant && evMerchant !== merchant) continue;
          if (evAmount < minAmt) continue;
          matches.push({
            id: String(data[0]),
            vault: String(data[1]),
            agent: String(data[2]),
            merchant: evMerchant,
            amountStroops: evAmount.toString(),
            settleAfter: Number(data[5] ?? 0),
            status: Number(data[6] ?? 1),
            bondedInstant: Boolean(data[7]),
            escrowContract: contractId,
          });
        }
      } catch {}
    }
  }
  return matches;
}

// ---------- Agent Trust Protocol (ATP) v2 Read Helpers ----------

export async function readEscrowRecord(escrowId, { escrowContract = DEFAULT_ESCROW_ID, rpcUrl = DEFAULT_TESTNET_RPC, network = "testnet", server: injectedServer } = {}) {
  if (!CONTRACT_ID_RE.test(String(escrowContract || ""))) throw new Error("Invalid escrowContract ID");
  const id = parsePositiveStroops(escrowId, "escrowId");
  const s = injectedServer || new rpc.Server(rpcUrl);
  const passphrase = network === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
  const tx = new TransactionBuilder(new Account(DUMMY_READER_ACCOUNT, "0"), { fee: "100", networkPassphrase: passphrase })
    .addOperation(new Contract(escrowContract).call("get_escrow", xdr.ScVal.scvU64(xdr.Uint64.fromString(id.toString()))))
    .setTimeout(30)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`get_escrow failed: ${sim.error}`);
  const raw = sim.result?.retval ? scValToNative(sim.result.retval) : null;
  if (!raw) return null;
  const statusMap = { 1: "OPEN", 2: "SETTLED", 3: "DISPUTED", 4: "PENDING_AUDITOR" };
  return {
    id: String(raw.id),
    vault: String(raw.vault),
    agent: String(raw.agent),
    token: String(raw.token),
    merchant: String(raw.merchant),
    amountStroops: String(raw.amount),
    amount: stroopsToDecimal(raw.amount),
    settleAfter: Number(raw.settle_after),
    statusCode: Number(raw.status),
    status: statusMap[Number(raw.status)] || "UNKNOWN",
    bondedInstant: Boolean(raw.bonded_instant),
  };
}

export async function readMerchantBond(merchant, tokenAddr, { escrowContract = DEFAULT_ESCROW_ID, rpcUrl = DEFAULT_TESTNET_RPC, network = "testnet", server: injectedServer } = {}) {
  if (!ADDRESS_RE.test(String(merchant || ""))) throw new Error("Invalid merchant address");
  if (!CONTRACT_ID_RE.test(String(escrowContract || ""))) throw new Error("Invalid escrowContract ID");
  const passphrase = network === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
  const tok = tokenAddr || Asset.native().contractId(passphrase);
  if (!CONTRACT_ID_RE.test(String(tok || ""))) throw new Error("Invalid token contract ID");
  const s = injectedServer || new rpc.Server(rpcUrl);
  const tx = new TransactionBuilder(new Account(DUMMY_READER_ACCOUNT, "0"), { fee: "100", networkPassphrase: passphrase })
    .addOperation(new Contract(escrowContract).call("get_merchant_bond", Address.fromString(merchant).toScVal(), Address.fromString(tok).toScVal()))
    .setTimeout(30)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`get_merchant_bond failed: ${sim.error}`);
  const raw = sim.result?.retval ? scValToNative(sim.result.retval) : null;
  if (!raw) {
    return {
      merchant,
      token: tok,
      stakedStroops: "0",
      lockedStroops: "0",
      settledCount: 0,
      disputedCount: 0,
      totalVolumeStroops: "0",
      slashedTotalStroops: "0",
      reputationBps: 10000,
    };
  }
  const settled = Number(raw.settled_count ?? 0);
  const disputed = Number(raw.disputed_count ?? 0);
  const total = settled + disputed;
  const reputationBps = total > 0 ? Math.round((settled * 10000) / total) : 10000;
  return {
    merchant,
    token: tok,
    stakedStroops: String(raw.staked ?? 0),
    lockedStroops: String(raw.locked ?? 0),
    settledCount: settled,
    disputedCount: disputed,
    totalVolumeStroops: String(raw.total_volume ?? 0),
    slashedTotalStroops: String(raw.slashed_total ?? 0),
    reputationBps,
  };
}
