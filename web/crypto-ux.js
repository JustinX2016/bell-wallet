// Bell Wallet v4.1 — Offline Hardened Crypto UX & Zero-Data-Loss Vault Storage (Zero CDN)
// * Hardened KDF v3: Memory-Hard 4 MB ROMix + PBKDF2-SHA256 (600,000 iter) + AES-256-GCM (backward-compatible v1/v2/v3/v4!)
// * Chrome Extension durable SSOT: chrome.storage.local (with automatic legacy IndexedDB migration + 3-slot Copy-on-Write encrypted backups)
// * Checking (G...) + Quantum Vault (C...) multi-account merge, unified .bellkey.json schema, separate encrypted PQ secret vault & Cold-PQ support

const enc = new TextEncoder();
const dec = new TextDecoder();
const DB_NAME = "bell_wallet_secure_v2";
const STORE_NAME = "vaults";
export const VAULT_SCHEMA_VERSION = 4;
export const VAULT_STORAGE_KEY = "bell_vault_active";
export const VAULT_BACKUPS_KEY = "bell_vault_backups";
export const BOOK_STORAGE_KEY = "bell_address_book_v3";
const MAX_VAULT_BACKUPS = 3;

function hasChromeLocal() {
  return typeof globalThis !== "undefined"
    && typeof globalThis.chrome !== "undefined"
    && Boolean(globalThis.chrome?.storage?.local?.get && globalThis.chrome?.storage?.local?.set);
}

function chromeLocalGet(keys) {
  return new Promise((resolve) => {
    try {
      const p = globalThis.chrome.storage.local.get(keys, (res) => resolve(res || {}));
      if (p && typeof p.then === "function") p.then((r) => resolve(r || {})).catch(() => resolve({}));
    } catch {
      resolve({});
    }
  });
}

function chromeLocalSet(obj) {
  return new Promise((resolve, reject) => {
    const done = () => {
      // v4.1.0: never swallow chrome.runtime.lastError — silent quota/serialization
      // failures used to look like a successful vault save.
      const err = globalThis.chrome && globalThis.chrome.runtime && globalThis.chrome.runtime.lastError;
      if (err) reject(new Error(err.message || "chrome.storage.local.set failed"));
      else resolve();
    };
    try {
      const p = globalThis.chrome.storage.local.set(obj, done);
      if (p && typeof p.then === "function") p.then(() => resolve()).catch(reject);
    } catch (e) {
      reject(e);
    }
  });
}

export function toHex(b) {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function fromHex(h) {
  const c = String(h || "").trim().replace(/^0x/i, "");
  if (c.length % 2 !== 0) throw new Error("Invalid hex length");
  // v4.1.0: reject non-hex characters — parseInt("zz", 16) is NaN and produced garbage bytes.
  if (!/^[0-9a-fA-F]*$/.test(c)) throw new Error("Invalid hex characters");
  const out = new Uint8Array(c.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(c.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

// Memory-hard ROMix mixing (4 MB buffer, 1024 blocks x 4 KB) + 600,000 PBKDF2-SHA256 iterations
// Dramatically raises offline GPU cracking cost even for short PINs while remaining 100% WebCrypto zero-CDN.
async function memoryHardMix(secretBytes, saltBytes) {
  const BLOCKS = 1024;
  const BLOCK_WORDS = 1024; // 4 KB per block -> 4 MB total working RAM
  const seed = await sha256(new Uint8Array([...saltBytes, ...secretBytes]));
  const sv = new DataView(seed.buffer, seed.byteOffset, seed.byteLength);
  let a = sv.getUint32(0, false) ^ 0x9e3779b9;
  let b = sv.getUint32(4, false) ^ 0x85ebca6b;
  let c = sv.getUint32(8, false) ^ 0xc2b2ae35;
  let d = sv.getUint32(12, false) ^ 0x27d4eb2f;
  const ram = new Uint32Array(BLOCKS * BLOCK_WORDS);
  for (let i = 0; i < ram.length; i += 1) {
    a = (a + 0x9e3779b9) | 0;
    let t = (a ^ (a >>> 16)) * 0x85ebca6b;
    t = (t ^ (t >>> 13)) * 0xc2b2ae35;
    b = (b ^ t ^ ((b << 7) | (b >>> 25))) | 0;
    c = (c + b) | 0;
    d = (d ^ c ^ (i * 0x45d9f3b)) | 0;
    ram[i] = d;
  }
  let acc = new Uint32Array(8);
  for (let i = 0; i < 8; i += 1) acc[i] = sv.getUint32(i * 4, false);
  for (let r = 0; r < 2048; r += 1) {
    const idx = (acc[r & 7] >>> 0) % BLOCKS;
    const base = idx * BLOCK_WORDS;
    for (let j = 0; j < 8; j += 1) {
      acc[j] = (acc[j] ^ ram[base + ((r * 31 + j * 127) & (BLOCK_WORDS - 1))]) | 0;
      acc[j] = Math.imul(acc[j] ^ (acc[j] >>> 15), 0x2c1b3c6d) | 0;
    }
  }
  return sha256(new Uint8Array(acc.buffer));
}

/**
 * v4.1.0 hardened ROMix: `Math.imul` (32-bit) instead of IEEE-754 float multiply, a full
 * sequential pass over the whole 4 MB table (not 1.6% of it), and explicit zeroization.
 * Emitted under a distinct KDF label so v1/v2/v3 bundles keep decrypting unchanged.
 */
async function memoryHardMixV2(secretBytes, saltBytes) {
  const BLOCKS = 1024;
  const BLOCK_WORDS = 1024;
  const seed = await sha256(new Uint8Array([...saltBytes, ...secretBytes]));
  const sv = new DataView(seed.buffer, seed.byteOffset, seed.byteLength);
  let a = sv.getUint32(0, false) ^ 0x9e3779b9;
  let b = sv.getUint32(4, false) ^ 0x85ebca6b;
  let c = sv.getUint32(8, false) ^ 0xc2b2ae35;
  let d = sv.getUint32(12, false) ^ 0x27d4eb2f;
  const ram = new Uint32Array(BLOCKS * BLOCK_WORDS);
  for (let i = 0; i < ram.length; i += 1) {
    a = (a + 0x9e3779b9) | 0;
    let t = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
    t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
    b = (b ^ t ^ ((b << 7) | (b >>> 25))) | 0;
    c = (c + b) | 0;
    d = (d ^ c ^ Math.imul(i, 0x45d9f3b)) | 0;
    ram[i] = d;
  }
  const acc = new Uint32Array(8);
  for (let i = 0; i < 8; i += 1) acc[i] = sv.getUint32(i * 4, false);
  // Random-order mixing over every block.
  for (let r = 0; r < 2048; r += 1) {
    const idx = (acc[r & 7] >>> 0) % BLOCKS;
    const base = idx * BLOCK_WORDS;
    for (let j = 0; j < 16; j += 1) {
      acc[j & 7] = (acc[j & 7] ^ ram[base + (((r * 31) + (j * 127)) & (BLOCK_WORDS - 1))]) | 0;
      acc[j & 7] = Math.imul(acc[j & 7] ^ (acc[j & 7] >>> 15), 0x2c1b3c6d) | 0;
    }
  }
  // Full-table pass so the whole 4 MB must genuinely be held in RAM (kills TMTO shortcuts).
  for (let i = 0; i < ram.length; i += 1) {
    const j = i & 7;
    acc[j] = (acc[j] ^ ram[i]) | 0;
    acc[j] = Math.imul(acc[j] ^ (acc[j] >>> 15), 0x2c1b3c6d) | 0;
  }
  const out = await sha256(new Uint8Array(acc.buffer));
  ram.fill(0);
  acc.fill(0);
  return out;
}

export function estimatePasscodeStrength(passcode) {
  const s = String(passcode || "");
  if (s.length < 6) return { level: "weak", score: 1, label: "Too short (min 6 chars)" };
  if (/^\d{6}$/.test(s)) return { level: "pin", score: 2, label: "6-Digit PIN (Memory-Hard 4MB + 600k PBKDF2)" };
  let classes = 0;
  if (/[a-z]/.test(s)) classes += 1;
  if (/[A-Z]/.test(s)) classes += 1;
  if (/\d/.test(s)) classes += 1;
  if (/[^a-zA-Z0-9]/.test(s)) classes += 1;
  if (s.length >= 12 && classes >= 3) return { level: "strong", score: 4, label: "Strong Passphrase (Hardware-Grade)" };
  if (s.length >= 8 && classes >= 2) return { level: "good", score: 3, label: "Good Passphrase (Memory-Hard + 600k)" };
  return { level: "pin", score: 2, label: "Moderate Passcode (Recommend 10+ chars)" };
}

const KDF_V1_LABEL = "MEMHARD-4MB-PBKDF2-SHA256-600000";
const KDF_V2_LABEL = "MEMHARD-4MB-PBKDF2-SHA256-600000-V2";
const KDF_V5_LEGACY_LABEL = "PBKDF2-SHA256-600000";
const KDF_V5_LABEL = "MEMHARD-4MB-PBKDF2-SHA256-600000-V5";
const AAD_LABEL = "bell-aad-v1";
const SECONDARY_SLOT_PLAIN_BYTES = 512;

function aadBytes(format, kdf, walletId, ownerPub, saltHex) {
  return enc.encode([format, kdf, walletId || "", ownerPub || "", saltHex || ""].join("|"));
}

function claimKitAadBytes(format, kdf, walletId, root, saltHex) {
  return enc.encode([format, kdf, walletId || "", root || "", saltHex || ""].join("|"));
}

async function deriveAesKeyV5(passphrase, salt, usage, legacyPbkdf2Only = false) {
  const passBytes = enc.encode(passphrase);
  let mixed = null;
  try {
    const keyMaterial = legacyPbkdf2Only
      ? passBytes
      : (mixed = await memoryHardMixV2(passBytes, salt));
    const base = await crypto.subtle.importKey("raw", keyMaterial, "PBKDF2", false, ["deriveKey"]);
    return await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 600_000, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      usage,
    );
  } finally {
    passBytes.fill(0);
    if (mixed) mixed.fill(0);
  }
}

async function deriveAesKeyV3(passphrase, salt, usage, hardened = false) {
  const passBytes = enc.encode(passphrase);
  let mixed = null;
  try {
    mixed = hardened
      ? await memoryHardMixV2(passBytes, salt)
      : await memoryHardMix(passBytes, salt);
    const base = await crypto.subtle.importKey("raw", mixed, "PBKDF2", false, ["deriveKey"]);
    return await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 600_000, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      usage,
    );
  } finally {
    passBytes.fill(0);
    if (mixed) mixed.fill(0);
  }
}

function padPlainToFixedSize(jsonStr, targetBytes) {
  const raw = enc.encode(jsonStr);
  if (raw.length > targetBytes) {
    throw new Error(`Secondary slot payload exceeds ${targetBytes} bytes`);
  }
  const out = new Uint8Array(targetBytes);
  out.fill(0x20); // ASCII space (valid trailing JSON whitespace)
  out.set(raw, 0);
  return out;
}

export async function encryptPayload(obj, passphrase, opts = {}) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKeyV5(passphrase, salt, ["encrypt"]);
  const format = "bell-wallet-key-v5";
  const kdf = KDF_V5_LABEL;
  const saltHex = toHex(salt);
  // AES-GCM AAD binds format|kdf|walletId|ownerPub|salt (metadata tampering fails auth).
  const aad = aadBytes(format, kdf, obj.walletId, obj.ownerPub, saltHex);
  const plainBytes = opts.fixedSize
    ? padPlainToFixedSize(JSON.stringify(obj), opts.fixedSize)
    : enc.encode(JSON.stringify(obj));
  let cipher;
  try {
    cipher = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, plainBytes),
    );
  } finally {
    plainBytes.fill(0);
  }
  return {
    format,
    kdf,
    cipher: "AES-256-GCM",
    aad: AAD_LABEL,
    walletId: obj.walletId || "",
    ownerPub: obj.ownerPub || "",
    createdAt: new Date().toISOString(),
    salt: saltHex,
    iv: toHex(iv),
    ciphertext: toHex(cipher),
  };
}

export async function decryptPayload(bundle, passphrase) {
  const fmt = bundle?.format;
  if (
    fmt !== "bell-wallet-key-v5"
    && fmt !== "bell-wallet-key-v4"
    && fmt !== "bell-wallet-key-v3"
    && fmt !== "bell-wallet-key-v2"
    && fmt !== "bell-wallet-key-v1"
  ) {
    throw new Error("Unsupported .bellkey.json format");
  }
  const salt = fromHex(bundle.salt);
  if (salt.length < 16) throw new Error("Invalid KDF salt length (expected >= 16 bytes)");
  const iv = fromHex(bundle.iv);
  if (iv.length !== 12) throw new Error("Invalid AES-GCM IV length (expected 12 bytes)");
  const saltHex = toHex(salt);
  let key;
  if (fmt === "bell-wallet-key-v5") {
    const legacyPbkdf2 = bundle.kdf === KDF_V5_LEGACY_LABEL;
    key = await deriveAesKeyV5(passphrase, salt, ["decrypt"], legacyPbkdf2);
  } else if (fmt === "bell-wallet-key-v4" || fmt === "bell-wallet-key-v3") {
    const hardened = bundle.kdf === KDF_V2_LABEL;
    key = await deriveAesKeyV3(passphrase, salt, ["decrypt"], hardened);
  } else {
    const iter = fmt === "bell-wallet-key-v2" ? 200_000 : 100_000;
    const base = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
    key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
  }
  const params = { name: "AES-GCM", iv };
  if (bundle.aad === AAD_LABEL) {
    params.additionalData = aadBytes(bundle.format, bundle.kdf, bundle.walletId, bundle.ownerPub, saltHex);
  }
  const plainBuf = await crypto.subtle.decrypt(params, key, fromHex(bundle.ciphertext));
  const plainBytes = new Uint8Array(plainBuf);
  try {
    return JSON.parse(dec.decode(plainBytes).trim());
  } finally {
    plainBytes.fill(0);
  }
}

// ---------- Separate Encrypted PQ Secret Vault & Cold-PQ Separation Helpers ----------

export async function encryptPqSecret(pqSkHex, vaultPassphrase) {
  const cleanHex = String(pqSkHex || "").trim().replace(/^0x/i, "").toLowerCase();
  const cleanPass = String(vaultPassphrase || "").trim();
  if (!cleanHex || cleanHex.length % 2 !== 0 || !/^[0-9a-f]+$/.test(cleanHex)) {
    throw new Error("Invalid ML-DSA-44 secret key hex");
  }
  if (cleanPass.length < 6) {
    throw new Error("Vault Passphrase must be at least 6 characters");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKeyV3(cleanPass, salt, ["encrypt"], true);
  const saltHex = toHex(salt);
  const aad = aadBytes("bell-pq-secret-v1", KDF_V2_LABEL, "", "", saltHex);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      key,
      enc.encode(JSON.stringify({ pqSkHex: cleanHex })),
    ),
  );
  return {
    format: "bell-pq-secret-v1",
    kdf: KDF_V2_LABEL,
    cipher: "AES-256-GCM",
    aad: AAD_LABEL,
    createdAt: new Date().toISOString(),
    salt: saltHex,
    iv: toHex(iv),
    ciphertext: toHex(cipher),
  };
}

export async function decryptPqSecret(bundle, vaultPassphrase) {
  if (!bundle || bundle.format !== "bell-pq-secret-v1") {
    throw new Error("Unsupported PQ secret bundle format");
  }
  const cleanPass = String(vaultPassphrase || "").trim();
  if (!cleanPass) throw new Error("Vault Passphrase is required");
  const salt = fromHex(bundle.salt);
  if (salt.length < 16) throw new Error("Invalid PQ secret KDF salt length (expected >= 16 bytes)");
  const iv = fromHex(bundle.iv);
  if (iv.length !== 12) throw new Error("Invalid AES-GCM IV length (expected 12 bytes)");
  const saltHex = toHex(salt);
  const hardened = bundle.kdf === KDF_V2_LABEL;
  const key = await deriveAesKeyV3(cleanPass, salt, ["decrypt"], hardened);
  const params = { name: "AES-GCM", iv };
  if (bundle.aad === AAD_LABEL) {
    params.additionalData = aadBytes("bell-pq-secret-v1", bundle.kdf, "", "", saltHex);
  }
  const plainBuf = await crypto.subtle.decrypt(params, key, fromHex(bundle.ciphertext));
  const plainBytes = new Uint8Array(plainBuf);
  let parsed;
  try {
    parsed = JSON.parse(dec.decode(plainBytes));
  } finally {
    plainBytes.fill(0);
  }
  if (!parsed || typeof parsed.pqSkHex !== "string" || !parsed.pqSkHex) {
    throw new Error("Decrypted PQ secret bundle is empty");
  }
  return parsed.pqSkHex;
}

// ---------- Encrypted Bell Legacy ClaimKit (bell-claimkit-enc-v1) ----------

export async function encryptClaimKit(kitObj, passphrase) {
  if (!kitObj || typeof kitObj !== "object") {
    throw new Error("ClaimKit object is required");
  }
  const cleanPass = String(passphrase || "").trim();
  if (cleanPass.length < 6) {
    throw new Error("ClaimKit passphrase must be at least 6 characters");
  }
  const walletId = String(kitObj.walletId || "").trim();
  const root = String(kitObj.root || "").trim().toLowerCase();
  if (!walletId || !/^[0-9a-f]{64}$/.test(root)) {
    throw new Error("ClaimKit requires a valid walletId and 64-hex root");
  }
  const normalized = { ...kitObj, walletId, root };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKeyV3(cleanPass, salt, ["encrypt"], true);
  const format = "bell-claimkit-enc-v1";
  const kdf = KDF_V2_LABEL;
  const saltHex = toHex(salt);
  const aad = claimKitAadBytes(format, kdf, walletId, root, saltHex);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      key,
      enc.encode(JSON.stringify(normalized)),
    ),
  );
  return {
    format,
    kdf,
    cipher: "AES-256-GCM",
    aad: AAD_LABEL,
    walletId,
    root,
    createdAt: new Date().toISOString(),
    salt: saltHex,
    iv: toHex(iv),
    ciphertext: toHex(cipher),
  };
}

export async function decryptClaimKit(bundle, passphrase) {
  if (!bundle || bundle.format !== "bell-claimkit-enc-v1") {
    throw new Error("Unsupported encrypted ClaimKit format");
  }
  const cleanPass = String(passphrase || "").trim();
  if (cleanPass.length < 6) {
    throw new Error("ClaimKit passphrase must be at least 6 characters");
  }
  const salt = fromHex(bundle.salt);
  if (salt.length < 16) throw new Error("Invalid ClaimKit KDF salt length (expected >= 16 bytes)");
  const iv = fromHex(bundle.iv);
  if (iv.length !== 12) throw new Error("Invalid AES-GCM IV length (expected 12 bytes)");
  const saltHex = toHex(salt);
  const hardened = bundle.kdf === KDF_V2_LABEL;
  const key = await deriveAesKeyV3(cleanPass, salt, ["decrypt"], hardened);
  const aad = claimKitAadBytes(bundle.format, bundle.kdf, bundle.walletId, bundle.root, saltHex);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    key,
    fromHex(bundle.ciphertext),
  );
  const inner = JSON.parse(dec.decode(plain));
  if (!inner || typeof inner !== "object" || inner.walletId !== bundle.walletId || inner.root !== bundle.root) {
    throw new Error("ClaimKit integrity mismatch: inner walletId/root does not match envelope");
  }
  return inner;
}

export function stripColdPqKey(account) {
  if (!account || typeof account !== "object") throw new Error("Account object required");
  const clean = sanitizeAccount(account);
  if (!clean) throw new Error("Invalid account object");
  return {
    ...clean,
    pqSkHex: "",
    pqSeedHex: "",
    pqEncryptedVault: null,
    // v4.1.0: cold separation is meaningless while the 12-word seed stays in the hot snapshot,
    // because derivePqSeedFromMnemonic() deterministically rebuilds the ML-DSA-44 key from it.
    mnemonic: "",
    coldPqMode: true,
  };
}

// ---------- Durable Multi-Account Snapshot Normalization & Safe Merge ----------

export function getAccountKey(acc) {
  if (!acc || typeof acc !== "object") return "";
  return String(acc.walletId || acc.ownerPub || acc.ownerSecret || "").trim();
}

function tryDeriveOwnerPub(ownerSecret) {
  if (!ownerSecret || !/^S[A-Z2-7]{55}$/.test(ownerSecret)) return "";
  try {
    const sdk = (typeof globalThis !== "undefined" && globalThis.StellarSdk)
      || (typeof window !== "undefined" && window.StellarSdk)
      || null;
    if (sdk?.Keypair?.fromSecret) {
      return sdk.Keypair.fromSecret(ownerSecret).publicKey();
    }
  } catch { /* ignore if SDK unavailable or non-StrKey mock secret */ }
  return "";
}

export function sanitizeAccount(raw) {
  if (!raw || typeof raw !== "object") return null;
  const walletId = String(raw.walletId || "").trim();
  const ownerSecret = String(raw.ownerSecret || "").trim();
  const rawOwnerPub = String(raw.ownerPub || "").trim();
  if (!walletId && !rawOwnerPub && !ownerSecret) return null;

  if (walletId && !/^C[A-Z2-7]{55}$/.test(walletId)) {
    throw new Error("Invalid walletId: expected Stellar contract StrKey (C…)");
  }
  if (rawOwnerPub && !/^G[A-Z2-7]{55}$/.test(rawOwnerPub)) {
    throw new Error("Invalid ownerPub: expected Stellar public key StrKey (G…)");
  }
  const derivedPub = tryDeriveOwnerPub(ownerSecret);
  if (derivedPub && rawOwnerPub && rawOwnerPub !== derivedPub) {
    throw new Error("Account key mismatch: ownerPub does not match ownerSecret");
  }
  const ownerPub = rawOwnerPub || derivedPub;

  // Unify legacy Web Studio `.bellkey.json` (`mldsaPk` / `mldsaSk`) + Extension (`pqPkHex` / `pqSkHex`)
  const coldPqMode = Boolean(raw.coldPqMode);
  const pqPkHex = String(raw.pqPkHex || raw.mldsaPk || "").trim();
  const pqSkHex = coldPqMode ? "" : String(raw.pqSkHex || raw.mldsaSk || "").trim();
  const pqSeedHex = coldPqMode ? "" : String(raw.pqSeedHex || "").trim();
  const pqEncryptedVault = (!coldPqMode && raw.pqEncryptedVault && typeof raw.pqEncryptedVault === "object" && raw.pqEncryptedVault.format === "bell-pq-secret-v1")
    ? raw.pqEncryptedVault
    : null;
  const rawNet = String(raw.network || "testnet").trim().toLowerCase();
  const network = (rawNet === "mainnet" || rawNet === "public") ? "mainnet" : "testnet";
  const parsedIdx = Number(raw.vaultIndex ?? 0);
  const vaultIndex = Number.isFinite(parsedIdx) && parsedIdx >= 0 ? Math.floor(parsedIdx) : 0;
  const hasExplicitMode = raw.mode !== undefined && raw.mode !== null && raw.mode !== "";
  const mode = hasExplicitMode ? Number(raw.mode) : ((walletId && (pqPkHex || pqSkHex || pqEncryptedVault)) ? 1 : 0);

  return {
    name: String(raw.name || "Main Wallet").slice(0, 40),
    walletId,
    ownerSecret,
    ownerPub,
    pqPkHex,
    pqSkHex,
    pqSeedHex,
    pqEncryptedVault,
    mnemonic: String(raw.mnemonic || "").trim(),
    passkeyCredId: String(raw.passkeyCredId || "").trim(),
    passkeyPkHex: String(raw.passkeyPkHex || "").trim().toLowerCase(),
    passkeyLabel: String(raw.passkeyLabel || "").trim(),
    coldPqMode,
    network,
    vaultIndex,
    mode: Number.isFinite(mode) ? mode : 0,
    frozen: Boolean(raw.frozen),
  };
}

/**
 * Merges incoming account(s) into an existing accounts list without EVER dropping
 * existing wallets or blanking already-saved post-quantum keys (unless Cold-PQ or
 * encrypted PQ vault separation is explicitly activated).
 * Accounts are keyed by `walletId || ownerPub`, and upgrading a Checking-only account
 * (`walletId: ""`) to a deployed Quantum Vault (`walletId: "C..."`) with the same
 * `ownerPub` merges seamlessly in place without creating duplicates.
 */
export function mergeVaultAccounts(existingList = [], incoming = []) {
  const list = [];

  const canMergeRecords = (x, acc) => {
    // HIGH-03: Never overwrite a non-empty walletId with a different walletId, or mix distinct ownerPub keys.
    if (x.walletId && acc.walletId && x.walletId !== acc.walletId) return false;
    if (x.ownerPub && acc.ownerPub && x.ownerPub !== acc.ownerPub) return false;
    return true;
  };

  const findIndexFor = (acc) => {
    if (acc.walletId) {
      const byWid = list.findIndex((x) => x.walletId && x.walletId === acc.walletId && canMergeRecords(x, acc));
      if (byWid >= 0) return byWid;
    }
    if (acc.ownerPub) {
      // Match an existing Checking-only account (or incoming Checking-only patch) for the same G... ownerPub
      const byPub = list.findIndex((x) => x.ownerPub && x.ownerPub === acc.ownerPub && (!x.walletId || !acc.walletId) && canMergeRecords(x, acc));
      if (byPub >= 0) return byPub;
    }
    const key = getAccountKey(acc);
    return list.findIndex((x) => getAccountKey(x) === key && canMergeRecords(x, acc));
  };

  const ingest = (item, preferIncoming = false) => {
    const acc = sanitizeAccount(item);
    if (!acc) return;
    const idx = findIndexFor(acc);
    if (idx < 0) {
      list.push(acc);
      return;
    }
    const prev = list[idx];
    const coldPqMode = preferIncoming
      ? (item && Object.prototype.hasOwnProperty.call(item, "coldPqMode") ? Boolean(acc.coldPqMode) : Boolean(prev.coldPqMode))
      : Boolean(prev.coldPqMode);

    let pqSkHex = "";
    let pqSeedHex = "";
    let pqEncryptedVault = null;
    if (!coldPqMode) {
      pqEncryptedVault = acc.pqEncryptedVault || prev.pqEncryptedVault || null;
      // If caller explicitly stored a Vault-Passphrase-encrypted PQ bundle and cleared plaintext pqSkHex, keep plaintext stripped
      if (preferIncoming && acc.pqEncryptedVault && !acc.pqSkHex) {
        pqSkHex = "";
        pqSeedHex = acc.pqSeedHex || "";
      } else {
        pqSkHex = acc.pqSkHex || prev.pqSkHex;
        pqSeedHex = acc.pqSeedHex || prev.pqSeedHex;
      }
    }

    const hasIncomingMode = preferIncoming && item && Object.prototype.hasOwnProperty.call(item, "mode") && item.mode !== undefined && item.mode !== null;
    const hasIncomingNet = preferIncoming && item && Object.prototype.hasOwnProperty.call(item, "network") && item.network;
    const hasIncomingIdx = preferIncoming && item && Object.prototype.hasOwnProperty.call(item, "vaultIndex") && item.vaultIndex !== undefined;

    const mergedWalletId = prev.walletId || acc.walletId;
    const mergedOwnerSecret = acc.ownerSecret || prev.ownerSecret;
    const mergedOwnerPub = prev.ownerPub || acc.ownerPub;
    const mergedDerivedPub = tryDeriveOwnerPub(mergedOwnerSecret);
    if (mergedDerivedPub && mergedOwnerPub && mergedDerivedPub !== mergedOwnerPub) {
      throw new Error("Account key mismatch: ownerPub does not match ownerSecret");
    }

    list[idx] = {
      name: (preferIncoming && acc.name) ? acc.name : (prev.name || acc.name),
      walletId: mergedWalletId,
      ownerSecret: mergedOwnerSecret,
      ownerPub: mergedOwnerPub,
      pqPkHex: acc.pqPkHex || prev.pqPkHex,
      pqSkHex,
      pqSeedHex,
      pqEncryptedVault,
      mnemonic: coldPqMode ? "" : (acc.mnemonic || prev.mnemonic),
      passkeyCredId: acc.passkeyCredId || prev.passkeyCredId,
      passkeyPkHex: acc.passkeyPkHex || prev.passkeyPkHex,
      passkeyLabel: acc.passkeyLabel || prev.passkeyLabel,
      coldPqMode,
      network: hasIncomingNet ? acc.network : (prev.network || acc.network),
      vaultIndex: hasIncomingIdx ? acc.vaultIndex : (prev.vaultIndex ?? acc.vaultIndex ?? 0),
      mode: hasIncomingMode ? acc.mode : Math.max(Number(prev.mode || 0), Number(acc.mode || 0)),
      frozen: preferIncoming ? Boolean(acc.frozen) : Boolean(prev.frozen),
    };
  };

  for (const a of (Array.isArray(existingList) ? existingList : [existingList])) ingest(a, false);
  for (const a of (Array.isArray(incoming) ? incoming : [incoming])) ingest(a, true);
  return list;
}

/** Upgrades any v1/v2/v3/v4 decrypted snapshot into a consistent multi-account v4 shape. */
export function normalizeVaultSnapshot(raw) {
  if (!raw || typeof raw !== "object") throw new Error("Empty vault snapshot");
  const baseList = Array.isArray(raw.accounts) && raw.accounts.length ? raw.accounts : [];
  const topAcc = (raw.walletId || raw.ownerPub || raw.ownerSecret) ? [raw] : [];
  const accounts = mergeVaultAccounts(baseList, topAcc);
  if (!accounts.length) throw new Error("Vault snapshot contains no valid accounts");

  const wantedKey = String(raw.activeAccountKey || raw.activeWalletId || raw.walletId || raw.ownerPub || "").trim();
  const active = accounts.find((a) => (
    (wantedKey && a.walletId && a.walletId === wantedKey)
    || (wantedKey && a.ownerPub && a.ownerPub === wantedKey)
    || (wantedKey && getAccountKey(a) === wantedKey)
  )) || accounts[0];

  return {
    schemaVersion: VAULT_SCHEMA_VERSION,
    version: VAULT_SCHEMA_VERSION,
    activeWalletId: active.walletId,
    activeAccountKey: getAccountKey(active),
    accounts,
    ...active,
  };
}

// ---------- Durable Encrypted PIN Vault (chrome.storage.local SSOT + IndexedDB Fallback + 3-Slot CoW Backups) ----------

function openDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  try {
    const db = await openDb();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbPut(key, val) {
  try {
    const db = await openDb();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* non-fatal mirror error when chrome.storage.local already persisted */
  }
}

async function readVaultRecord() {
  if (hasChromeLocal()) {
    const bag = await chromeLocalGet([VAULT_STORAGE_KEY]);
    if (bag[VAULT_STORAGE_KEY]) return bag[VAULT_STORAGE_KEY];
    // Seamless 1-way migration from legacy IndexedDB (v3.0 - v3.2.0) into chrome.storage.local
    const legacy = await idbGet("active");
    if (legacy && legacy.encrypted) {
      const migrated = { schemaVersion: VAULT_SCHEMA_VERSION, ...legacy, migratedFromIdbAt: new Date().toISOString() };
      try { await chromeLocalSet({ [VAULT_STORAGE_KEY]: migrated }); } catch {}
      return migrated;
    }
    return null;
  }
  return idbGet("active");
}

async function pushEncryptedBackup(prevRecord) {
  if (!prevRecord || !prevRecord.encrypted) return;
  const entry = {
    backedUpAt: new Date().toISOString(),
    schemaVersion: prevRecord.schemaVersion || 2,
    walletId: prevRecord.walletId || "",
    ownerPub: prevRecord.ownerPub || "",
    record: prevRecord,
  };
  if (hasChromeLocal()) {
    const bag = await chromeLocalGet([VAULT_BACKUPS_KEY]);
    const existing = Array.isArray(bag[VAULT_BACKUPS_KEY]) ? bag[VAULT_BACKUPS_KEY] : [];
    const dedup = existing.filter((b) => b?.record?.updatedAt !== prevRecord.updatedAt);
    dedup.unshift(entry);
    await chromeLocalSet({ [VAULT_BACKUPS_KEY]: dedup.slice(0, MAX_VAULT_BACKUPS) });
    return;
  }
  const existing = (await idbGet("backups")) || [];
  const dedup = Array.isArray(existing) ? existing.filter((b) => b?.record?.updatedAt !== prevRecord.updatedAt) : [];
  dedup.unshift(entry);
  await idbPut("backups", dedup.slice(0, MAX_VAULT_BACKUPS));
}

export async function listVaultBackups() {
  if (hasChromeLocal()) {
    const bag = await chromeLocalGet([VAULT_BACKUPS_KEY]);
    return Array.isArray(bag[VAULT_BACKUPS_KEY]) ? bag[VAULT_BACKUPS_KEY] : [];
  }
  const list = await idbGet("backups");
  return Array.isArray(list) ? list : [];
}

function sanitizeDecoyPayload(rawDecoy, ownerPub) {
  if (!rawDecoy || typeof rawDecoy !== "object") {
    throw new Error("Decoy payload is required");
  }
  for (const forbidden of ["ownerSecret", "pqSkHex", "pqSeedHex", "mnemonic", "mldsaSk"]) {
    if (rawDecoy[forbidden]) {
      throw new Error(`Decoy slot must never contain ${forbidden}`);
    }
  }
  const decoyPub = String(rawDecoy.decoyPub || "").trim();
  const duressPub = String(rawDecoy.duressPub || "").trim();
  const owner = String(ownerPub || "").trim();
  if (decoyPub && duressPub && decoyPub === duressPub) {
    throw new Error("decoyPub and duressPub must be distinct addresses");
  }
  if (owner && decoyPub && decoyPub === owner) {
    throw new Error("decoyPub must not match ownerPub");
  }
  if (owner && duressPub && duressPub === owner) {
    throw new Error("duressPub must not match ownerPub");
  }
  const bal = Number(rawDecoy.decoyBalanceXlm ?? 12.5);
  const rawNet = String(rawDecoy.network || "testnet").trim().toLowerCase();
  return {
    kind: "bell-decoy-v1",
    decoyName: String(rawDecoy.decoyName || "Daily Wallet").trim().slice(0, 32) || "Daily Wallet",
    decoyPub,
    decoyBalanceXlm: Number.isFinite(bal) && bal >= 0 ? bal : 12.5,
    vaultId: String(rawDecoy.vaultId || "").trim(),
    duressPub,
    duressSecret: String(rawDecoy.duressSecret || "").trim(),
    network: (rawNet === "mainnet" || rawNet === "public") ? "mainnet" : "testnet",
    watchdogAlert: rawDecoy.watchdogAlert !== false,
  };
}

async function makeDummySecondarySlot() {
  const discardedKey = toHex(crypto.getRandomValues(new Uint8Array(32)));
  return encryptPayload({ dummy: true }, discardedKey, { fixedSize: SECONDARY_SLOT_PLAIN_BYTES });
}

export async function savePinVault(snapshot, pin, duressConfig = null, opts = {}) {
  const cleanPin = String(pin || "").trim();
  if (cleanPin.length < 6) throw new Error("Passcode / PIN must be at least 6 characters");

  const prevRecord = await readVaultRecord();
  const normalized = normalizeVaultSnapshot(snapshot);

  let secondarySlot;
  let duressArmed = Boolean(snapshot?.duressArmed);
  let wipeBackupsForDeniability = false;
  if (duressConfig && typeof duressConfig === "object" && duressConfig.duressPin) {
    const cleanDuressPin = String(duressConfig.duressPin || "").trim();
    if (cleanDuressPin.length < 6) throw new Error("Duress PIN must be at least 6 characters");
    if (cleanDuressPin === cleanPin) throw new Error("Duress PIN must differ from primary passcode");
    const decoySrc = (duressConfig.decoy && typeof duressConfig.decoy === "object") ? duressConfig.decoy : duressConfig;
    const decoyObj = sanitizeDecoyPayload(decoySrc, normalized.ownerPub);
    secondarySlot = await encryptPayload(decoyObj, cleanDuressPin, { fixedSize: SECONDARY_SLOT_PLAIN_BYTES });
    duressArmed = true;
    wipeBackupsForDeniability = true;
  } else if (opts?.clearDuress) {
    secondarySlot = await makeDummySecondarySlot();
    duressArmed = false;
    wipeBackupsForDeniability = true;
  } else if (prevRecord?.secondarySlot) {
    secondarySlot = prevRecord.secondarySlot;
    if (snapshot?.duressArmed === undefined) {
      if (prevRecord.encrypted?.format === "bell-wallet-key-v5") {
        const probePin = String(opts?.prevPin || cleanPin);
        const prevPlain = await decryptPayload(prevRecord.encrypted, probePin).catch(() => null);
        duressArmed = Boolean(prevPlain?.duressArmed);
      } else {
        duressArmed = true;
      }
    }
  } else {
    secondarySlot = await makeDummySecondarySlot();
    duressArmed = false;
  }

  // Persist duressArmed strictly INSIDE the encrypted primary snapshot (zero plaintext metadata leak).
  normalized.duressArmed = duressArmed;
  const encrypted = await encryptPayload(normalized, cleanPin);

  const record = {
    schemaVersion: VAULT_SCHEMA_VERSION,
    walletId: normalized.activeWalletId || "",
    ownerPub: normalized.ownerPub || "",
    activeAccountKey: normalized.activeAccountKey || "",
    accountCount: normalized.accounts.length,
    encrypted,
    secondarySlot,
    updatedAt: new Date().toISOString(),
  };

  // Copy-on-Write: preserve previous encrypted snapshot — EXCEPT when arming/clearing Duress,
  // where prior backup slots would break plausible deniability by leaking slot-change history.
  if (wipeBackupsForDeniability) {
    if (hasChromeLocal()) {
      await chromeLocalSet({ [VAULT_BACKUPS_KEY]: [] });
    }
    await idbPut("backups", []);
  } else if (prevRecord) {
    await pushEncryptedBackup(prevRecord);
  }

  if (hasChromeLocal()) {
    await chromeLocalSet({ [VAULT_STORAGE_KEY]: record });
    await idbPut("active", record);
    return record;
  }
  const db = await openDb();
  if (!db) throw new Error("No durable local storage available");
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record, "active");
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function hasPinVault() {
  try {
    return Boolean(await readVaultRecord());
  } catch {
    return false;
  }
}

export async function hasSecondarySlot(unlockedSnapshot = null) {
  if (unlockedSnapshot && typeof unlockedSnapshot === "object") {
    return Boolean(unlockedSnapshot.duressArmed);
  }
  try {
    const rec = await readVaultRecord();
    if (!rec?.secondarySlot) return false;
    // Legacy v1-v4 records only wrote secondarySlot when armed; v5 always writes a fixed-size slot.
    return rec.encrypted?.format !== "bell-wallet-key-v5";
  } catch {
    return false;
  }
}

export async function unlockPinVault(enteredPin) {
  const rec = await readVaultRecord();
  if (!rec) throw new Error("No local PIN/Passcode vault saved on this device");
  // Decrypt primary + secondary slots in parallel to avoid timing side-channels.
  const [primRes, secRes] = await Promise.allSettled([
    decryptPayload(rec.encrypted, enteredPin),
    rec.secondarySlot ? decryptPayload(rec.secondarySlot, enteredPin) : Promise.reject(new Error("no_slot")),
  ]);
  if (primRes.status === "fulfilled") {
    const raw = primRes.value;
    const snapshot = normalizeVaultSnapshot(raw);
    const duressArmed = rec.encrypted?.format === "bell-wallet-key-v5"
      ? Boolean(raw?.duressArmed)
      : Boolean(rec.secondarySlot);
    snapshot.duressArmed = duressArmed;
    return { mode: "normal", snapshot, payload: snapshot, duressArmed };
  }
  if (secRes.status === "fulfilled" && secRes.value && typeof secRes.value === "object" && !secRes.value.dummy) {
    return { mode: "duress", decoy: secRes.value };
  }
  throw new Error("Invalid passcode or PIN");
}

/** Verifies whether `enteredPin` unlocks the stored vault (returns true/false). */
export async function verifyPinVaultPasscode(enteredPin) {
  if (!enteredPin) return false;
  try {
    const res = await unlockPinVault(enteredPin);
    return res.mode === "normal";
  } catch {
    return false;
  }
}

// ---------- Local Named Address Book (Mirrored to chrome.storage.local + localStorage) ----------
const BOOK_KEY = "bell_wallet_address_book_v3";

export async function hydrateAddressBook() {
  if (!hasChromeLocal()) return loadAddressBook();
  const bag = await chromeLocalGet([BOOK_STORAGE_KEY]);
  const stored = Array.isArray(bag[BOOK_STORAGE_KEY]) ? bag[BOOK_STORAGE_KEY] : [];
  const local = loadAddressBook();
  const byAddr = new Map();
  for (const c of [...stored, ...local]) {
    if (c && c.address && !byAddr.has(c.address)) byAddr.set(c.address, c);
  }
  const merged = [...byAddr.values()].slice(0, 50);
  try { if (typeof localStorage !== "undefined") localStorage.setItem(BOOK_KEY, JSON.stringify(merged)); } catch {}
  if (merged.length !== stored.length) {
    try { await chromeLocalSet({ [BOOK_STORAGE_KEY]: merged }); } catch {}
  }
  return merged;
}

export function loadAddressBook() {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(BOOK_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAddressBookEntry(label, address, trusted = true) {
  const cleanAddr = String(address || "").trim();
  const cleanLabel = String(label || "").trim().slice(0, 32) || `${cleanAddr.slice(0, 6)}…${cleanAddr.slice(-4)}`;
  if (!/^[GC][A-Z2-7]{55}$/.test(cleanAddr)) throw new Error("Invalid Stellar address (must start with G or C)");
  const list = loadAddressBook().filter((x) => x.address !== cleanAddr);
  list.unshift({ label: cleanLabel, address: cleanAddr, trusted: Boolean(trusted), updatedAt: new Date().toISOString() });
  const trimmed = list.slice(0, 50);
  try { if (typeof localStorage !== "undefined") localStorage.setItem(BOOK_KEY, JSON.stringify(trimmed)); } catch {}
  if (hasChromeLocal()) { chromeLocalSet({ [BOOK_STORAGE_KEY]: trimmed }).catch(() => {}); }
  return trimmed;
}

export function removeAddressBookEntry(address) {
  const list = loadAddressBook().filter((x) => x.address !== address);
  try { if (typeof localStorage !== "undefined") localStorage.setItem(BOOK_KEY, JSON.stringify(list)); } catch {}
  if (hasChromeLocal()) { chromeLocalSet({ [BOOK_STORAGE_KEY]: list }).catch(() => {}); }
  return list;
}

export function resolveLabelForAddress(address) {
  const found = loadAddressBook().find((x) => x.address === address);
  return found ? found.label : "";
}

// ---------- GF(256) Shamir 2-of-3 Secret Sharing (Retained for Legacy Web Studio Compatibility) ----------

function gfMul(a, b) {
  let p = 0;
  let x = a;
  let y = b;
  for (let i = 0; i < 8; i += 1) {
    if (y & 1) p ^= x;
    const hi = x & 0x80;
    x = (x << 1) & 0xff;
    if (hi) x ^= 0x1b;
    y >>= 1;
  }
  return p;
}

function gfPow(a, e) {
  let r = 1;
  let base = a;
  let exp = e;
  while (exp > 0) {
    if (exp & 1) r = gfMul(r, base);
    base = gfMul(base, base);
    exp >>= 1;
  }
  return r;
}

function gfInv(a) {
  if (a === 0) throw new Error("GF division by zero");
  return gfPow(a, 254);
}

/** Splits secret bytes into 3 shares (threshold 2-of-3). Format: "BW2-<x>-<hex>" */
export function shamirSplit2of3(secretBytes) {
  const s = new Uint8Array(secretBytes);
  const coeff = crypto.getRandomValues(new Uint8Array(s.length));
  const shares = [1, 2, 3].map((x) => {
    const y = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i += 1) {
      y[i] = s[i] ^ gfMul(coeff[i], x);
    }
    return `BW2-${x}-${toHex(y)}`;
  });
  return shares;
}

/** Combines any 2 valid shares "BW2-<x>-<hex>" via Lagrange interpolation at x=0. */
export function shamirCombine2of3(shareA, shareB) {
  const parse = (str) => {
    const parts = String(str || "").trim().split("-");
    if (parts.length !== 3 || parts[0] !== "BW2") throw new Error("Invalid Shamir share format (BW2-x-hex)");
    const x = Number(parts[1]);
    if (![1, 2, 3].includes(x)) throw new Error("Invalid Shamir share index");
    return { x, y: fromHex(parts[2]) };
  };
  const a = parse(shareA);
  const b = parse(shareB);
  if (a.x === b.x) throw new Error("Two distinct shares are required");
  if (a.y.length !== b.y.length) throw new Error("Share lengths do not match");

  const denom = a.x ^ b.x;
  const invDen = gfInv(denom);
  const l0 = gfMul(b.x, invDen);
  const l1 = gfMul(a.x, invDen);
  const out = new Uint8Array(a.y.length);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = gfMul(a.y[i], l0) ^ gfMul(b.y[i], l1);
  }
  return out;
}

// ---------- Web NFC (Android Chrome NDEFReader) ----------

export function isNfcSupported() {
  return typeof window !== "undefined" && "NDEFReader" in window;
}

export async function nfcWriteText(text) {
  if (!isNfcSupported()) throw new Error("Web NFC is not supported on this browser/device.");
  const ndef = new window.NDEFReader();
  await ndef.write({ records: [{ recordType: "text", data: text }] });
}

export async function nfcReadText() {
  if (!isNfcSupported()) throw new Error("Web NFC is not supported on this device.");
  const ndef = new window.NDEFReader();
  await ndef.scan();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("NFC scan timed out (20s)")), 20_000);
    ndef.onreading = (ev) => {
      clearTimeout(timer);
      for (const rec of ev.message.records) {
        if (rec.recordType === "text") {
          resolve(dec.decode(rec.data));
          return;
        }
      }
      reject(new Error("NFC tag does not contain Bell Wallet text data"));
    };
    ndef.onreadingerror = () => {
      clearTimeout(timer);
      reject(new Error("NFC read failed — hold tag closer to device"));
    };
  });
}

// ---------- Offline ISO/IEC 18004 QR Code SVG Generator (ECC Level L, Versions 1..6) ----------

const QR_SPEC = [
  null,
  { size: 21, dataBytes: 19, ecBytes: 7, align: [] },
  { size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
  { size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
  { size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
  { size: 37, dataBytes: 108, ecBytes: 26, align: [6, 30] },
  { size: 41, dataBytes: 136, ecBytes: 18, blocks: 2, align: [6, 34] },
];

const QR_EXP = new Uint8Array(512);
const QR_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    QR_EXP[i] = x;
    QR_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) QR_EXP[i] = QR_EXP[i - 255];
})();

function qrMul(a, b) {
  return a === 0 || b === 0 ? 0 : QR_EXP[QR_LOG[a] + QR_LOG[b]];
}

function qrRsEc(data, ecCount) {
  let gen = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j += 1) {
      next[j] ^= gen[j];
      next[j + 1] ^= qrMul(gen[j], QR_EXP[i]);
    }
    gen = next;
  }
  const rem = new Uint8Array(ecCount);
  for (const b of data) {
    const factor = b ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j += 1) {
      rem[j] ^= qrMul(gen[j + 1], factor);
    }
  }
  return rem;
}

export function renderQrSvg(text, px = 192) {
  const raw = enc.encode(text);
  let ver = 0;
  for (let v = 1; v <= 6; v += 1) {
    if (raw.length + 2 <= QR_SPEC[v].dataBytes) { ver = v; break; }
  }
  if (!ver) throw new Error("QR payload exceeds Version 6-L capacity (134 bytes)");
  const spec = QR_SPEC[ver];

  const bits = [];
  const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i -= 1) bits.push((val >> i) & 1); };
  pushBits(0b0100, 4);
  pushBits(raw.length, 8);
  for (const b of raw) pushBits(b, 8);
  pushBits(0, Math.min(4, spec.dataBytes * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords = new Uint8Array(spec.dataBytes);
  for (let i = 0; i < bits.length / 8; i += 1) {
    let v = 0;
    for (let b = 0; b < 8; b += 1) v = (v << 1) | bits[i * 8 + b];
    codewords[i] = v;
  }
  const pads = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < spec.dataBytes; i += 1, p ^= 1) codewords[i] = pads[p];

  let allBytes;
  if (spec.blocks === 2) {
    const half = spec.dataBytes / 2;
    const b1 = codewords.slice(0, half);
    const b2 = codewords.slice(half);
    const e1 = qrRsEc(b1, spec.ecBytes);
    const e2 = qrRsEc(b2, spec.ecBytes);
    const merged = [];
    for (let i = 0; i < half; i += 1) merged.push(b1[i], b2[i]);
    for (let i = 0; i < spec.ecBytes; i += 1) merged.push(e1[i], e2[i]);
    allBytes = new Uint8Array(merged);
  } else {
    const ec = qrRsEc(codewords, spec.ecBytes);
    allBytes = new Uint8Array(codewords.length + ec.length);
    allBytes.set(codewords, 0);
    allBytes.set(ec, codewords.length);
  }

  const n = spec.size;
  const mat = Array.from({ length: n }, () => new Int8Array(n).fill(-1));
  const isFunc = Array.from({ length: n }, () => new Uint8Array(n));
  const setFn = (r, c, v) => { if (r >= 0 && r < n && c >= 0 && c < n) { mat[r][c] = v ? 1 : 0; isFunc[r][c] = 1; } };

  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const on = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFn(r0 + r, c0 + c, on);
      }
    }
  };
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);

  for (const r of spec.align) {
    for (const c of spec.align) {
      if (isFunc[r][c]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }
  for (let i = 8; i < n - 8; i += 1) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
  setFn(n - 8, 8, 1);

  const fmt = 0b111011111000100;
  for (let i = 0; i <= 5; i += 1) setFn(8, i, (fmt >> (14 - i)) & 1);
  setFn(8, 7, (fmt >> 8) & 1);
  setFn(8, 8, (fmt >> 7) & 1);
  setFn(7, 8, (fmt >> 6) & 1);
  for (let i = 9; i < 15; i += 1) setFn(14 - i, 8, (fmt >> (14 - i)) & 1);
  for (let i = 0; i < 8; i += 1) setFn(8, n - 1 - i, (fmt >> i) & 1);
  for (let i = 8; i < 15; i += 1) setFn(n - 15 + i, 8, (fmt >> i) & 1);

  let bitIdx = 0;
  const totalBits = allBytes.length * 8;
  let up = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step += 1) {
      const r = up ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = right - dx;
        if (isFunc[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) bit = (allBytes[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
        bitIdx += 1;
        mat[r][c] = bit ^ (((r + c) & 1) === 0 ? 1 : 0);
      }
    }
    up = !up;
  }

  const quiet = 3;
  const dim = n + quiet * 2;
  let rects = "";
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (mat[r][c] === 1) rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff" rx="2"/><g fill="#081225">${rects}</g></svg>`;
}
