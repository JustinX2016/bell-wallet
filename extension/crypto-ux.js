// Bell Wallet v3.0.0 — Offline Hardened Crypto UX Utilities (Zero CDN)
// * Hardened KDF v3: Memory-Hard 4 MB ROMix + PBKDF2-SHA256 (600,000 iter) + AES-256-GCM (backward-compatible v1/v2!)
// * Supports Strong Passphrases & 6-Digit PINs + Password Strength Estimator + Multi-Account IndexedDB Vault + Duress PIN
// * Encrypted Local Address Book (Friendly Labels) + GF(256) Shamir 2-of-3 + Web NFC + Offline ISO/IEC 18004 QR SVG

const enc = new TextEncoder();
const dec = new TextDecoder();
const DB_NAME = "bell_wallet_secure_v2";
const STORE_NAME = "vaults";

export function toHex(b) {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function fromHex(h) {
  const c = String(h || "").trim().replace(/^0x/i, "");
  if (c.length % 2 !== 0) throw new Error("Invalid hex length");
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

async function deriveAesKeyV3(passphrase, salt, usage) {
  const mixed = await memoryHardMix(enc.encode(passphrase), salt);
  const base = await crypto.subtle.importKey("raw", mixed, "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600_000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    usage,
  );
}

export async function encryptPayload(obj, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKeyV3(passphrase, salt, ["encrypt"]);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(obj))),
  );
  return {
    format: "bell-wallet-key-v3",
    kdf: "MEMHARD-4MB-PBKDF2-SHA256-600000",
    cipher: "AES-256-GCM",
    walletId: obj.walletId || "",
    createdAt: new Date().toISOString(),
    salt: toHex(salt),
    iv: toHex(iv),
    ciphertext: toHex(cipher),
  };
}

export async function decryptPayload(bundle, passphrase) {
  const fmt = bundle?.format;
  if (fmt !== "bell-wallet-key-v3" && fmt !== "bell-wallet-key-v2" && fmt !== "bell-wallet-key-v1") {
    throw new Error("Unsupported .bellkey.json format");
  }
  const salt = fromHex(bundle.salt);
  let key;
  if (fmt === "bell-wallet-key-v3") {
    key = await deriveAesKeyV3(passphrase, salt, ["decrypt"]);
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
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(bundle.iv) }, key, fromHex(bundle.ciphertext));
  return JSON.parse(dec.decode(plain));
}

// ---------- IndexedDB Encrypted PIN Vault + Duress PIN ----------

function openDb() {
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

export async function savePinVault(snapshot, pin, duressPin = "") {
  const cleanPin = String(pin || "").trim();
  const cleanDuress = String(duressPin || "").trim();
  if (cleanPin.length < 6) throw new Error("Passcode / PIN must be at least 6 characters");
  if (cleanDuress && (cleanDuress.length < 6 || cleanDuress === cleanPin)) {
    throw new Error("Duress PIN must be at least 6 characters and different from main passcode");
  }
  const encrypted = await encryptPayload(snapshot, cleanPin);
  let duressSalt = "";
  let duressHash = "";
  if (cleanDuress) {
    const ds = crypto.getRandomValues(new Uint8Array(16));
    duressSalt = toHex(ds);
    const mixed = await memoryHardMix(enc.encode(cleanDuress), ds);
    duressHash = toHex(mixed);
  }
  const record = {
    walletId: snapshot.walletId || "",
    encrypted,
    duressSalt,
    duressHash,
    duressKdf: "v3",
    updatedAt: new Date().toISOString(),
  };
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record, "active");
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function hasPinVault() {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get("active");
      req.onsuccess = () => resolve(Boolean(req.result));
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function unlockPinVault(enteredPin) {
  const db = await openDb();
  const rec = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get("active");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  if (!rec) throw new Error("No local PIN/Passcode vault saved on this device");

  if (rec.duressHash && rec.duressSalt) {
    const ds = fromHex(rec.duressSalt);
    let candidate;
    if (rec.duressKdf === "v3") {
      candidate = toHex(await memoryHardMix(enc.encode(enteredPin), ds));
    } else {
      const merged = new Uint8Array(ds.length + enteredPin.length);
      merged.set(ds, 0);
      merged.set(enc.encode(enteredPin), ds.length);
      candidate = toHex(await sha256(merged));
    }
    if (candidate === rec.duressHash) {
      return { mode: "duress", walletId: rec.walletId };
    }
  }
  const snapshot = await decryptPayload(rec.encrypted, enteredPin);
  return { mode: "normal", snapshot, payload: snapshot };
}

// ---------- Local Named Address Book (Friendly Labels for Trusted Contacts) ----------
const BOOK_KEY = "bell_wallet_address_book_v3";

export function loadAddressBook() {
  try {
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
  try { localStorage.setItem(BOOK_KEY, JSON.stringify(list.slice(0, 50))); } catch {}
  return list;
}

export function removeAddressBookEntry(address) {
  const list = loadAddressBook().filter((x) => x.address !== address);
  try { localStorage.setItem(BOOK_KEY, JSON.stringify(list)); } catch {}
  return list;
}

export function resolveLabelForAddress(address) {
  const found = loadAddressBook().find((x) => x.address === address);
  return found ? found.label : "";
}

// ---------- GF(256) Shamir 2-of-3 Secret Sharing (AES poly 0x11b) ----------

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
    if (parts.length !== 3 || parts[0] !== "BW2") throw new Error("Sai định dạng mảnh Shamir (BW2-x-hex)");
    const x = Number(parts[1]);
    if (![1, 2, 3].includes(x)) throw new Error("Chỉ số mảnh Shamir không hợp lệ");
    return { x, y: fromHex(parts[2]) };
  };
  const a = parse(shareA);
  const b = parse(shareB);
  if (a.x === b.x) throw new Error("Cần 2 mảnh KHÁC nhau để khôi phục");
  if (a.y.length !== b.y.length) throw new Error("Độ dài 2 mảnh không khớp");

  const denom = a.x ^ b.x;
  const invDen = gfInv(denom);
  const l0 = gfMul(b.x, invDen); // b.x / (a.x ^ b.x)
  const l1 = gfMul(a.x, invDen); // a.x / (a.x ^ b.x)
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
  if (!isNfcSupported()) throw new Error("Trình duyệt/thiết bị này không hỗ trợ Web NFC (hỗ trợ trên Chrome Android).");
  const ndef = new window.NDEFReader();
  await ndef.write({ records: [{ recordType: "text", data: text }] });
}

export async function nfcReadText() {
  if (!isNfcSupported()) throw new Error("Thiết bị không hỗ trợ Web NFC.");
  const ndef = new window.NDEFReader();
  await ndef.scan();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Hết thời gian chờ chạm thẻ NFC (20s)")), 20_000);
    ndef.onreading = (ev) => {
      clearTimeout(timer);
      for (const rec of ev.message.records) {
        if (rec.recordType === "text") {
          resolve(dec.decode(rec.data));
          return;
        }
      }
      reject(new Error("Thẻ NFC không chứa dữ liệu text Bell Wallet"));
    };
    ndef.onreadingerror = () => {
      clearTimeout(timer);
      reject(new Error("Lỗi đọc thẻ NFC — thử chạm lại sát mặt lưng máy"));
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

// GF(256) with QR polynomial 0x11d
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

  // Bit stream: 0100 (Byte mode) + 8-bit len + bytes + terminator + pad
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

  // Format bits for ECC-L (01) + Mask 0 (000) => precomputed 15-bit BCH + XOR 0x5412 = 0x77c4 (111011111000100)
  const fmt = 0b111011111000100;
  for (let i = 0; i <= 5; i += 1) setFn(8, i, (fmt >> (14 - i)) & 1);
  setFn(8, 7, (fmt >> 8) & 1);
  setFn(8, 8, (fmt >> 7) & 1);
  setFn(7, 8, (fmt >> 6) & 1);
  for (let i = 9; i < 15; i += 1) setFn(14 - i, 8, (fmt >> (14 - i)) & 1);
  for (let i = 0; i < 8; i += 1) setFn(8, n - 1 - i, (fmt >> i) & 1);
  for (let i = 8; i < 15; i += 1) setFn(n - 15 + i, 8, (fmt >> i) & 1);

  // Place data bits with Mask 0: (r + c) % 2 == 0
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
