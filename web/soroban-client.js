// Bell Wallet v4.1 — Shared Soroban & Horizon Core Client (Zero CDN, 100% Browser + Node ESM Safe)
// Direct Stellar Mainnet & Testnet RPC/Horizon queries, deterministic C... vault prediction,
// legacy vault discovery, 1-TX Horizon DEX quotes, unified activity feed & local WebCrypto P-256 WebAuthn PoP verifier.

const enc = new TextEncoder();
const dec = new TextDecoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DUMMY_SOURCE_ACCOUNT = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const RELAYER_ORACLE_FALLBACK = "https://bell.astroteam.site/api/oracle/prices";

// ---------- Network Registry ----------

export const NETWORKS = Object.freeze({
  testnet: Object.freeze({
    id: "testnet",
    network: "TESTNET",
    label: "Testnet",
    rpc: "https://soroban-testnet.stellar.org",
    horizon: "https://horizon-testnet.stellar.org",
    passphrase: "Test SDF Network ; September 2015",
    usdcIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    nativeSac: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    usdcSac: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
    explorer: "https://stellar.expert/explorer/testnet",
    supportsQuantumVault: true,
  }),
  mainnet: Object.freeze({
    id: "mainnet",
    network: "PUBLIC",
    label: "Mainnet",
    rpc: "https://mainnet.sorobanrpc.com",
    horizon: "https://horizon.stellar.org",
    passphrase: "Public Global Stellar Network ; September 2015",
    usdcIssuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    nativeSac: "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA",
    usdcSac: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
    explorer: "https://stellar.expert/explorer/public",
    supportsQuantumVault: false,
  }),
});

export function getNet(networkId = "testnet") {
  if (networkId && typeof networkId === "object" && networkId.rpc && networkId.horizon && networkId.passphrase) {
    return networkId;
  }
  const norm = String(networkId || "testnet").trim().toLowerCase();
  return (norm === "mainnet" || norm === "public") ? NETWORKS.mainnet : NETWORKS.testnet;
}

// ---------- Bell Wallet Protocol Constants ----------

export const CONTEXT_STR = "bell-wallet-v2";
export const CONTEXT_BYTES = enc.encode(CONTEXT_STR);
export const ASSET_PRIMARY = 1;
export const ASSET_XLM = 2;
export const MIN_EXIT_COOLDOWN = 17_280;
export const MIN_ROTATION_TIMELOCK = 17_280;
export const MAX_UNDO_DELAY = 720;

export const ACT_SEND_PQ = 1;
export const ACT_SET_ROOT = 2;
export const ACT_SET_LIMIT = 3;
export const ACT_SET_SCHEDULE = 4;
export const ACT_SET_PASSKEY = 5;
export const ACT_UNFREEZE = 6;
export const ACT_INSTANT_EXIT = 7;
export const ACT_DISABLE_SHIELD = 8;
export const ACT_ROTATE_MLDSA = 9;
export const ACT_ADD_ASSET = 10;
export const ACT_ABORT_INHERIT = 11;
export const ACT_SET_SUBCARD = 12;
export const ACT_SET_YIELD = 13;
export const ACT_YIELD_DEPOSIT = 14;
export const ACT_ROTATE_OWNER = 15;
export const ACT_SET_GUARDIANS = 16;
export const ACT_APPROVE_REC = 17;
export const ACT_SET_TRUSTED = 18;
export const ACT_SET_UNTRUSTED_CAP = 19;
export const ACT_PASSKEY_CHECKIN = 20;
export const ACT_PASSKEY_SEND = 21;
export const ACT_PASSKEY_EXIT = 22;
export const ACT_SET_ASSET_LIMIT = 23;
export const ACT_SET_PASSKEY_POLICY = 24;
export const ACT_SET_SWAP_ROUTER = 25;
export const ACT_PASSKEY_SWAP = 26;
export const ACT_SET_UNDO_DELAY = 27;
export const ACT_CANCEL_PENDING = 28;
export const ACT_SET_DURESS_KEY = 29;
export const ACT_PASSKEY_YIELD_RECALL = 36;
export const ACT_PASSKEY_FREEZE = 37;
export const ACT_PASSKEY_CANCEL_EXIT = 38;
export const ACT_PASSKEY_UNFREEZE = 39;
export const ACT_EXEC_PENDING_PQ = 40;
export const CHANNEL_SEND_PQ = 3;

export const PASSKEY_POLICY_OPTIONAL = 0;
export const PASSKEY_POLICY_REQUIRED_2FA = 1;

// ---------- SDK Resolver ----------

function resolveSdk(S) {
  const sdk = S || (typeof globalThis !== "undefined" ? globalThis.StellarSdk : null);
  if (!sdk || !sdk.xdr || !sdk.Address) {
    throw new Error("StellarSdk is not loaded");
  }
  return sdk;
}

// ---------- Byte, Encoding & ScVal Helpers ----------

export function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex) {
  const clean = String(hex || "").trim().replace(/^0x/i, "");
  if (clean.length % 2 !== 0 || (clean.length > 0 && !/^[0-9a-f]+$/i.test(clean))) {
    throw new Error("Invalid hex string");
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function base64UrlEncode(bytes) {
  const u8 = new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < u8.length; i += 1) bin += String.fromCharCode(u8[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlDecode(str) {
  const b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function concatBytes(...arrs) {
  const parts = arrs.map((a) => (a instanceof Uint8Array ? a : new Uint8Array(a)));
  const total = parts.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of parts) {
    out.set(a, off);
    off += a.length;
  }
  return out;
}

export function u32be(v) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, Number(v) >>> 0, false);
  return b;
}

export function u64be(v) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(v), false);
  return b;
}

export function i128be(v) {
  let n = BigInt.asUintN(128, BigInt(v));
  const out = new Uint8Array(16);
  for (let i = 15; i >= 0; i -= 1) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

export async function sha256(input) {
  const bytes = typeof input === "string" ? enc.encode(input) : new Uint8Array(input);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

export function scAddr(addr, S) {
  const sdk = resolveSdk(S);
  return sdk.Address.fromString(String(addr).trim()).toScVal();
}

export function scBytes(u8, S) {
  const sdk = resolveSdk(S);
  return sdk.xdr.ScVal.scvBytes(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8));
}

export function scU32(v, S) {
  const sdk = resolveSdk(S);
  return sdk.xdr.ScVal.scvU32(Number(v) >>> 0);
}

export function scBool(v, S) {
  const sdk = resolveSdk(S);
  return sdk.xdr.ScVal.scvBool(Boolean(v));
}

export function scI128(v, S) {
  const sdk = resolveSdk(S);
  const n = BigInt(v);
  const hi = n >> 64n;
  const lo = n & ((1n << 64n) - 1n);
  return sdk.xdr.ScVal.scvI128(
    new sdk.xdr.Int128Parts({
      hi: sdk.xdr.Int64.fromString(hi.toString()),
      lo: sdk.xdr.Uint64.fromString(lo.toString()),
    }),
  );
}

export async function walletMsg(walletId, action, nonce, payload = new Uint8Array(0), passphrase = NETWORKS.testnet.passphrase) {
  const netPass = typeof passphrase === "object" && passphrase?.passphrase
    ? passphrase.passphrase
    : String(passphrase || NETWORKS.testnet.passphrase);
  const netHash = await sha256(enc.encode(netPass));
  const payloadBytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload || []);
  return concatBytes(netHash, enc.encode(String(walletId).trim()), u32be(action), u64be(nonce), payloadBytes);
}

// ---------- v4.5.0 Payload & Merkle Tree Helpers ----------

export function buildSwapPayload(assetIn, assetOut, amountIn, minOut, deadlineLedger) {
  return concatBytes(
    u32be(assetIn),
    u32be(assetOut),
    i128be(amountIn),
    i128be(minOut),
    u32be(deadlineLedger),
  );
}

export function buildCancelPendingPayload(queuedAt, asset, amount, to) {
  return concatBytes(
    u32be(queuedAt),
    u32be(asset),
    i128be(amount),
    enc.encode(String(to || "").trim()),
  );
}

export function buildGuardiansPayload(keys, threshold, timelock = MIN_ROTATION_TIMELOCK) {
  if (!Array.isArray(keys) || keys.length === 0 || keys.length > 5) {
    throw new Error("Guardians count must be between 1 and 5");
  }
  const normalized = keys.map((k) => {
    const b = k instanceof Uint8Array ? k : fromHex(k);
    if (b.length !== 1312) throw new Error("Each ML-DSA-44 public key must be 1312 bytes");
    return b;
  });
  return concatBytes(
    u32be(threshold),
    u32be(timelock),
    u32be(normalized.length),
    ...normalized,
  );
}

export async function buildApproveRecoveryPayload(proposalId, action, payloadBytes = new Uint8Array(0)) {
  const digest = await sha256(payloadBytes);
  return concatBytes(u64be(BigInt(proposalId)), u32be(action), digest);
}

export async function computeMerkleTree(heirs = []) {
  const cleaned = (Array.isArray(heirs) ? heirs : [])
    .map((h) => ({
      label: String(h?.label || "").trim().slice(0, 40),
      heir: String(h?.heir || "").trim(),
      share_bps: Number(h?.share_bps ?? h?.shareBps ?? 0),
    }))
    .filter((h) => h.heir && Number.isInteger(h.share_bps) && h.share_bps > 0);
  if (!cleaned.length) {
    throw new Error("At least one valid heir with positive share_bps is required");
  }
  const seen = new Set();
  for (const h of cleaned) {
    if (seen.has(h.heir)) throw new Error(`Duplicate heir address: ${h.heir}`);
    seen.add(h.heir);
  }
  const totalBps = cleaned.reduce((s, h) => s + h.share_bps, 0);
  if (totalBps > 10_000) {
    throw new Error(`Total share_bps (${totalBps}) exceeds 10000`);
  }
  const sorted = [...cleaned].sort((a, b) => (a.heir < b.heir ? -1 : a.heir > b.heir ? 1 : 0));
  const leafDom = enc.encode("bell-heir-v1");
  const nodeDom = enc.encode("bell-node-v1");
  let nodes = [];
  for (const it of sorted) {
    const lh = await sha256(concatBytes(leafDom, enc.encode(it.heir), u32be(it.share_bps)));
    nodes.push({
      hash: lh,
      members: [{
        label: it.label,
        heir: it.heir,
        share_bps: it.share_bps,
        sides: 0,
        siblings: [],
      }],
    });
  }
  while (nodes.length > 1) {
    const next = [];
    for (let i = 0; i < nodes.length; i += 2) {
      if (i + 1 === nodes.length) {
        next.push(nodes[i]);
        continue;
      }
      const L = nodes[i];
      const R = nodes[i + 1];
      for (const m of L.members) m.siblings.push(toHex(R.hash));
      for (const m of R.members) {
        const bit = m.siblings.length;
        m.siblings.push(toHex(L.hash));
        m.sides |= (1 << bit);
      }
      const ph = await sha256(concatBytes(nodeDom, L.hash, R.hash));
      next.push({ hash: ph, members: [...L.members, ...R.members] });
    }
    nodes = next;
  }
  const rootBytes = nodes[0].hash;
  return {
    root: toHex(rootBytes),
    rootBytes,
    totalBps,
    heirs: nodes[0].members,
  };
}

export async function getVaultSwapQuote(S, routerId, tokenIn, tokenOut, amountInStroops, net = NETWORKS.testnet) {
  const sdk = resolveSdk(S);
  const resolvedNet = getNet(net);
  const cleanRouter = String(routerId || "").trim();
  const cleanIn = String(tokenIn || "").trim();
  const cleanOut = String(tokenOut || "").trim();
  const amt = BigInt(amountInStroops || 0);
  if (!/^C[A-Z2-7]{55}$/.test(cleanRouter)) {
    return { ok: false, routerId: cleanRouter, tokenIn: cleanIn, tokenOut: cleanOut, amountIn: amt, estimatedOut: 0n, error: "Invalid swap router ID" };
  }
  if (!/^C[A-Z2-7]{55}$/.test(cleanIn) || !/^C[A-Z2-7]{55}$/.test(cleanOut) || cleanIn === cleanOut) {
    return { ok: false, routerId: cleanRouter, tokenIn: cleanIn, tokenOut: cleanOut, amountIn: amt, estimatedOut: 0n, error: "Invalid swap token pair" };
  }
  if (amt <= 0n) {
    return { ok: false, routerId: cleanRouter, tokenIn: cleanIn, tokenOut: cleanOut, amountIn: amt, estimatedOut: 0n, error: "Amount must be greater than zero" };
  }
  try {
    const out = await simRead(sdk, cleanRouter, "quote_exact_in", [
      scAddr(cleanIn, sdk),
      scAddr(cleanOut, sdk),
      scI128(amt, sdk),
    ], resolvedNet);
    const estimatedOut = BigInt(out || 0);
    return {
      ok: estimatedOut > 0n,
      routerId: cleanRouter,
      tokenIn: cleanIn,
      tokenOut: cleanOut,
      amountIn: amt,
      estimatedOut,
      network: resolvedNet.id,
    };
  } catch (err) {
    return {
      ok: false,
      routerId: cleanRouter,
      tokenIn: cleanIn,
      tokenOut: cleanOut,
      amountIn: amt,
      estimatedOut: 0n,
      error: err?.message || "Vault swap quote failed",
    };
  }
}

// ---------- Deterministic Contract Salt, Offline Prediction & Discovery ----------

export async function deriveDeterministicVaultSalt(ownerPub, vaultIndex = 0) {
  const pub = String(ownerPub || "").trim();
  if (!/^G[A-Z2-7]{55}$/.test(pub)) throw new Error("Invalid Stellar G... owner public key");
  const idx = Number(vaultIndex || 0);
  if (!Number.isInteger(idx) || idx < 0) throw new Error("vaultIndex must be a non-negative integer");
  return sha256(enc.encode(`bell-wallet-v4:${pub}:${idx}`));
}

export function predictContractId(S, ownerPub, salt32, passphrase = NETWORKS.testnet.passphrase) {
  let sdkArg = S;
  let pubArg = ownerPub;
  let saltArg = salt32;
  let passArg = passphrase;
  if (typeof S === "string") {
    passArg = salt32 || NETWORKS.testnet.passphrase;
    saltArg = ownerPub;
    pubArg = S;
    sdkArg = null;
  }
  const sdk = resolveSdk(sdkArg);
  const netPass = typeof passArg === "object" && passArg?.passphrase
    ? passArg.passphrase
    : String(passArg || NETWORKS.testnet.passphrase);
  const saltBytes = typeof saltArg === "string" ? fromHex(saltArg) : new Uint8Array(saltArg);
  if (saltBytes.length !== 32) throw new Error("salt32 must be exactly 32 bytes");

  const networkId = sdk.hash(enc.encode(netPass));
  const preimage = sdk.xdr.HashIdPreimage.envelopeTypeContractId(
    new sdk.xdr.HashIdPreimageContractId({
      networkId,
      contractIdPreimage: sdk.xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new sdk.xdr.ContractIdPreimageFromAddress({
          address: sdk.Address.fromString(String(pubArg).trim()).toScAddress(),
          salt: saltBytes,
        }),
      ),
    }),
  );
  return sdk.StrKey.encodeContract(sdk.hash(preimage.toXDR()));
}

function parseHorizonSaltTo32Bytes(rawSalt) {
  if (!rawSalt) return null;
  const s = String(rawSalt).trim();
  if (/^\d+$/.test(s)) {
    let n = BigInt(s);
    const out = new Uint8Array(32);
    for (let i = 31; i >= 0; i -= 1) {
      out[i] = Number(n & 0xffn);
      n >>= 8n;
    }
    return out;
  }
  if (/^(?:0x)?[0-9a-f]{64}$/i.test(s)) {
    return fromHex(s);
  }
  try {
    const bin = atob(s);
    if (bin.length === 32) {
      const out = new Uint8Array(32);
      for (let i = 0; i < 32; i += 1) out[i] = bin.charCodeAt(i);
      return out;
    }
  } catch {
    /* ignore invalid base64 */
  }
  return null;
}

export async function discoverVaultsForOwner(S, ownerPub, rpcUrl, horizonUrl, passphrase) {
  let sdkArg = S;
  let pubArg = ownerPub;
  let net;
  if (typeof S === "string") {
    pubArg = S;
    sdkArg = null;
    if (ownerPub && typeof ownerPub === "object" && ownerPub.rpc) {
      net = ownerPub;
    } else {
      net = {
        rpc: ownerPub || NETWORKS.testnet.rpc,
        horizon: rpcUrl || NETWORKS.testnet.horizon,
        passphrase: horizonUrl || NETWORKS.testnet.passphrase,
      };
    }
  } else if (rpcUrl && typeof rpcUrl === "object" && rpcUrl.rpc) {
    net = rpcUrl;
  } else {
    net = {
      rpc: rpcUrl || NETWORKS.testnet.rpc,
      horizon: horizonUrl || NETWORKS.testnet.horizon,
      passphrase: passphrase || NETWORKS.testnet.passphrase,
    };
  }
  const sdk = resolveSdk(sdkArg);
  const pub = String(pubArg || "").trim();
  if (!/^G[A-Z2-7]{55}$/.test(pub)) return [];

  const found = [];
  const seen = new Set();

  // 1. Probe deterministic v4.1 vault slots (vaultIndex 0..2) in parallel FIRST
  const deterministicProbes = await Promise.allSettled(
    [0, 1, 2].map(async (vaultIndex) => {
      const salt = await deriveDeterministicVaultSalt(pub, vaultIndex);
      const walletId = predictContractId(sdk, pub, salt, net.passphrase);
      const status = await simRead(sdk, walletId, "status", [], net);
      // v4.1.0: bound to OUR owner — a look-alike vault owned by someone else must never be adopted.
      if (status && typeof status === "object" && "owner" in status && String(status.owner) === pub) {
        return { walletId, status, deterministic: true, vaultIndex };
      }
      return null;
    }),
  );
  for (const res of deterministicProbes) {
    if (res.status === "fulfilled" && res.value && !seen.has(res.value.walletId)) {
      seen.add(res.value.walletId);
      found.push(res.value);
    }
  }

  // 2. Scan recent Horizon operations on ownerPub for legacy v3.0-v3.4 random-salt CreateContract ops
  try {
    const opsUrl = `${net.horizon}/accounts/${encodeURIComponent(pub)}/operations?order=desc&limit=50`;
    const r = await fetch(opsUrl, { signal: AbortSignal.timeout(7000) });
    if (r.ok) {
      const data = await r.json();
      const records = Array.isArray(data?._embedded?.records) ? data._embedded.records : [];
      const legacyCandidates = [];
      for (const op of records) {
        if (op.source_account !== pub || op.transaction_successful === false) continue;
        if (op.type !== "invoke_host_function" || !/CreateContract/i.test(String(op.function || ""))) continue;
        const salt32 = parseHorizonSaltTo32Bytes(op.salt);
        if (!salt32) continue;
        try {
          const cid = predictContractId(sdk, op.address || pub, salt32, net.passphrase);
          if (!seen.has(cid)) {
            seen.add(cid);
            legacyCandidates.push(cid);
          }
        } catch {
          /* skip malformed op */
        }
      }
      const legacyProbes = await Promise.allSettled(
        legacyCandidates.slice(0, 8).map(async (walletId) => {
          const status = await simRead(sdk, walletId, "status", [], net);
          if (status && typeof status === "object" && "owner" in status && String(status.owner) === pub) {
            return { walletId, status, deterministic: false, vaultIndex: null };
          }
          return null;
        }),
      );
      for (const res of legacyProbes) {
        if (res.status === "fulfilled" && res.value) {
          found.push(res.value);
        }
      }
    }
  } catch {
    /* Unfunded account or transient Horizon error: return deterministic matches cleanly */
  }

  return found;
}

// ---------- Direct Soroban RPC & Horizon Transaction Helpers ----------

export function isV45VaultStatus(st) {
  return Boolean(st && typeof st.swap_router_set === "boolean");
}

export async function simRead(S, walletId, method, args = [], net = NETWORKS.testnet) {
  let sdkArg = S;
  let widArg = walletId;
  let methodArg = method;
  let argsArg = args;
  let netArg = net;
  if (typeof S === "string") {
    netArg = args || NETWORKS.testnet;
    argsArg = Array.isArray(method) ? method : [];
    methodArg = walletId;
    widArg = S;
    sdkArg = null;
  }
  const sdk = resolveSdk(sdkArg);
  const resolvedNet = getNet(netArg);
  const ServerCtor = sdk.rpc.Server;
  const AccountCtor = sdk.Account;
  const TxBuilderCtor = sdk.TransactionBuilder;
  const ContractCtor = sdk.Contract;

  const server = new ServerCtor(resolvedNet.rpc);
  const dummy = new AccountCtor(DUMMY_SOURCE_ACCOUNT, "0");
  const tx = new TxBuilderCtor(dummy, { fee: "100000", networkPassphrase: resolvedNet.passphrase })
    .addOperation(new ContractCtor(String(widArg).trim()).call(methodArg, ...(Array.isArray(argsArg) ? argsArg : [])))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (sdk.rpc.Api.isSimulationError(sim) || !sim.result) {
    throw new Error(sim?.error || `${methodArg}() simulation failed`);
  }
  return sdk.scValToNative(sim.result.retval);
}

export async function submitSorobanTx(S, kp, ops, label = "Soroban TX", net = NETWORKS.testnet) {
  const sdk = resolveSdk(S);
  const resolvedNet = getNet(net);
  const ServerCtor = sdk.rpc.Server;
  const TxBuilderCtor = sdk.TransactionBuilder;

  const server = new ServerCtor(resolvedNet.rpc);
  const acc = await server.getAccount(kp.publicKey());
  const tb = new TxBuilderCtor(acc, { fee: "1000000", networkPassphrase: resolvedNet.passphrase });
  for (const op of ops) tb.addOperation(op);
  const built = tb.setTimeout(180).build();

  const sim = await server.simulateTransaction(built);
  if (sdk.rpc.Api.isSimulationError(sim)) {
    throw new Error(`${label}: ${sim.error || "Simulation reverted"}`);
  }
  const prep = sdk.rpc.assembleTransaction(built, sim).build();
  prep.sign(kp);

  let sent = await server.sendTransaction(prep);
  for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) {
    await sleep(1200);
    sent = await server.sendTransaction(prep);
  }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") {
    throw new Error(`${label}: RPC ${sent.status}`);
  }
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") return { hash: sent.hash, got };
    if (got.status === "FAILED") throw new Error(`${label} failed on-chain (${sent.hash})`);
  }
  throw new Error(`${label} timed out (${sent.hash})`);
}

// ---------- Exact Base-10 Stroops & Classic Horizon Memo Helpers ----------

export const MAX_STELLAR_STROOPS = 9_223_372_036_854_775_807n;

export function parseDecimalToStroops(raw, opts = {}) {
  const allowZero = Boolean(opts?.allowZero);
  const label = String(opts?.label || "Amount");
  if (typeof raw === "number" && !Number.isFinite(raw)) {
    throw new Error(`${label} must be a valid decimal number.`);
  }
  const clean = String(raw ?? "").trim();
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(clean)) {
    throw new Error(`${label} must be a valid non-negative decimal amount.`);
  }
  const [wholePart = "0", fracPart = ""] = clean.split(".");
  if (fracPart.length > 7) {
    throw new Error(`${label} supports at most 7 decimal places.`);
  }
  const whole = BigInt(wholePart || "0");
  const frac = BigInt((fracPart + "0000000").slice(0, 7));
  const stroops = whole * 10_000_000n + frac;
  if (!allowZero && stroops <= 0n) {
    throw new Error(`${label} must be greater than 0.`);
  }
  if (stroops > MAX_STELLAR_STROOPS) {
    throw new Error(`${label} exceeds maximum Stellar amount.`);
  }
  return stroops;
}

export function formatStroopsToDecimal(stroops, opts = {}) {
  const minDecimals = Math.max(0, Math.min(7, Number(opts?.minDecimals ?? 0) || 0));
  const s = BigInt(stroops ?? 0);
  const neg = s < 0n;
  const abs = neg ? -s : s;
  const whole = abs / 10_000_000n;
  const fracFull = (abs % 10_000_000n).toString().padStart(7, "0");
  let frac = fracFull.replace(/0+$/, "");
  if (minDecimals > 0 && frac.length < minDecimals) {
    frac = frac.padEnd(minDecimals, "0");
  }
  return `${neg ? "-" : ""}${whole.toString()}${frac ? `.${frac}` : ""}`;
}

export function validateStellarMemo(rawMemo) {
  if (rawMemo === undefined || rawMemo === null || rawMemo === "") return null;
  if (typeof rawMemo === "string") {
    const byteLen = enc.encode(rawMemo).length;
    if (byteLen === 0) return null;
    if (byteLen > 28) {
      throw new Error(`Text memo exceeds 28 UTF-8 bytes (${byteLen} bytes)`);
    }
    return { type: "text", value: rawMemo };
  }
  if (typeof rawMemo === "object") {
    const type = String(rawMemo.type ?? "text").trim().toLowerCase();
    if (type === "none") {
      if (String(rawMemo.value ?? "") !== "") {
        throw new Error("Memo type 'none' cannot include a value");
      }
      return null;
    }
    if (type === "" || type === "text") {
      const val = String(rawMemo.value ?? "");
      if (!val) {
        if (!rawMemo.type) return null;
        throw new Error("Text memo value cannot be empty");
      }
      const byteLen = enc.encode(val).length;
      if (byteLen > 28) {
        throw new Error(`Text memo exceeds 28 UTF-8 bytes (${byteLen} bytes)`);
      }
      return { type: "text", value: val };
    }
    if (type === "id") {
      const val = String(rawMemo.value ?? "").trim();
      if (!/^\d+$/.test(val)) {
        throw new Error("ID memo must be an unsigned 64-bit integer string");
      }
      const idNum = BigInt(val);
      if (idNum < 0n || idNum > 18_446_744_073_709_551_615n) {
        throw new Error("ID memo exceeds 64-bit unsigned integer range");
      }
      return { type: "id", value: idNum.toString() };
    }
    if (type === "hash") {
      const val = String(rawMemo.value ?? "").trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(val)) {
        throw new Error("Hash memo must be a 64-character hex string");
      }
      return { type: "hash", value: val };
    }
    throw new Error(`Unsupported Stellar memo type: ${type}`);
  }
  throw new Error("Invalid Stellar memo format");
}

export function buildStellarMemo(S, rawMemo) {
  const norm = validateStellarMemo(rawMemo);
  if (!norm) return null;
  const sdk = resolveSdk(S);
  if (norm.type === "text") return sdk.Memo.text(norm.value);
  if (norm.type === "id") return sdk.Memo.id(norm.value);
  if (norm.type === "hash") return sdk.Memo.hash(norm.value);
  throw new Error(`Unsupported Stellar memo type: ${norm.type}`);
}

export async function submitClassicHorizonTx(S, kp, ops, label = "Stellar TX", net = NETWORKS.testnet, opts = {}) {
  const sdk = resolveSdk(S);
  const resolvedNet = getNet(net);
  const memoObj = opts?.memo !== undefined ? buildStellarMemo(sdk, opts.memo) : null;
  const HorizonServerCtor = sdk.Horizon.Server;
  const TxBuilderCtor = sdk.TransactionBuilder;

  const horizon = new HorizonServerCtor(resolvedNet.horizon);
  const acc = await horizon.loadAccount(kp.publicKey());
  const tb = new TxBuilderCtor(acc, { fee: "100000", networkPassphrase: resolvedNet.passphrase });
  for (const op of ops) tb.addOperation(op);
  if (memoObj) tb.addMemo(memoObj);
  const tx = tb.setTimeout(90).build();
  tx.sign(kp);
  try {
    const res = await horizon.submitTransaction(tx);
    return { hash: res?.hash || "", res };
  } catch (err) {
    const codes = err?.response?.data?.extras?.result_codes;
    const detail = codes ? `${codes.transaction || ""} ${(codes.operations || []).join(",")}`.trim() : (err?.message || String(err));
    throw new Error(`${label}: ${detail}`);
  }
}

export async function fundTestnetAccount(ownerPub, net = NETWORKS.testnet) {
  const resolvedNet = getNet(net);
  if (resolvedNet.id !== "testnet") throw new Error("Friendbot is only available on Stellar Testnet");
  const pub = String(ownerPub || "").trim();
  const r = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(pub)}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok && r.status !== 400) throw new Error(`Friendbot HTTP ${r.status}`);
  for (let i = 0; i < 12; i += 1) {
    const b = await getHorizonBalances(pub, resolvedNet);
    if (b.exists) return b;
    await sleep(1000);
  }
  return getHorizonBalances(pub, resolvedNet);
}

// ---------- Direct Horizon Balances, DEX Quotes & Live XLM/USD Price ----------

export async function getHorizonBalances(ownerPub, net = NETWORKS.testnet) {
  const resolvedNet = getNet(net);
  const pub = String(ownerPub || "").trim();
  if (!/^G[A-Z2-7]{55}$/.test(pub)) {
    return { exists: false, xlm: 0, usdc: 0, hasUsdcTrust: false, memoRequired: false, assets: [] };
  }
  try {
    const r = await fetch(`${resolvedNet.horizon}/accounts/${encodeURIComponent(pub)}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return { exists: false, xlm: 0, usdc: 0, hasUsdcTrust: false, memoRequired: false, assets: [] };
    const d = await r.json();
    const memoRequired = Boolean(d.data?.["config.memo_required"] === "MQ==");
    let xlm = 0;
    let usdc = 0;
    let hasUsdcTrust = false;
    const assets = [];
    for (const b of (Array.isArray(d.balances) ? d.balances : [])) {
      const bal = Number(b.balance || 0);
      if (b.asset_type === "native") {
        xlm = bal;
        assets.push({ code: "XLM", issuer: "", balance: bal, assetType: "native" });
      } else if (b.asset_code) {
        if (b.asset_code === "USDC" && b.asset_issuer === resolvedNet.usdcIssuer) {
          usdc = bal;
          hasUsdcTrust = true;
        }
        assets.push({
          code: b.asset_code,
          issuer: b.asset_issuer || "",
          balance: bal,
          assetType: b.asset_type || "credit_alphanum4",
        });
      }
    }
    return { exists: true, xlm, usdc, hasUsdcTrust, memoRequired, assets };
  } catch {
    return { exists: false, xlm: 0, usdc: 0, hasUsdcTrust: false, memoRequired: false, assets: [] };
  }
}

let priceCache = { ts: 0, data: null };
const tokenPriceCache = new Map();

async function fetchTradeChange24h(baseParams, counterParams) {
  try {
    const endTime = Date.now();
    const startTime = endTime - 86_400_000;
    const qs = new URLSearchParams({
      ...baseParams,
      ...counterParams,
      start_time: String(startTime),
      end_time: String(endTime),
      resolution: "3600000",
      limit: "25",
      order: "desc",
    });
    const r = await fetch(`${NETWORKS.mainnet.horizon}/trade_aggregations?${qs.toString()}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return null;
    const d = await r.json();
    const recs = (Array.isArray(d?._embedded?.records) ? d._embedded.records : [])
      .filter((c) => Number(c?.base_volume || 0) > 0);
    if (recs.length < 2) return null;
    const latest = Number(recs[0]?.close || recs[0]?.avg || 0);
    const oldest = Number(recs[recs.length - 1]?.open || recs[recs.length - 1]?.avg || 0);
    if (!(Number.isFinite(latest) && Number.isFinite(oldest) && latest > 0 && oldest > 0)) return null;
    const pct = Number((((latest - oldest) / oldest) * 100).toFixed(2));
    if (!Number.isFinite(pct) || Math.abs(pct) > 500) return null;
    return pct;
  } catch {
    return null;
  }
}

export async function fetchLiveXlmUsd() {
  if (priceCache.data && Date.now() - priceCache.ts < 30_000) return priceCache.data;

  // 1. Direct Stellar Mainnet Horizon XLM/USDC orderbook + 24h hourly candles (zero external keys, declared in host_permissions & CSP)
  try {
    const obUrl = `${NETWORKS.mainnet.horizon}/order_book?selling_asset_type=native&buying_asset_type=credit_alphanum4&buying_asset_code=USDC&buying_asset_issuer=${NETWORKS.mainnet.usdcIssuer}&limit=3`;
    const [obRes, chgRes] = await Promise.allSettled([
      fetch(obUrl, { signal: AbortSignal.timeout(4500) }),
      fetchTradeChange24h(
        { base_asset_type: "native" },
        { counter_asset_type: "credit_alphanum4", counter_asset_code: "USDC", counter_asset_issuer: NETWORKS.mainnet.usdcIssuer },
      ),
    ]);
    if (obRes.status === "fulfilled" && obRes.value.ok) {
      const ob = await obRes.value.json();
      const bid = Number(ob?.bids?.[0]?.price || 0);
      const ask = Number(ob?.asks?.[0]?.price || 0);
      if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0 && ask >= bid && ask / bid <= 1.05) {
        const xlmUsd = Number(((bid + ask) / 2).toFixed(5));
        const xlmChange24h = chgRes.status === "fulfilled" && Number.isFinite(chgRes.value) ? chgRes.value : null;
        const data = { ok: true, xlmUsd, usdcUsd: 1.0, xlmChange24h, usdcChange24h: 0, live: true, source: "Stellar Mainnet Horizon" };
        priceCache = { ts: Date.now(), data };
        return data;
      }
    }
  } catch { /* fallback below */ }

  // 2. Declared Relayer Oracle Fallback (https://bell.astroteam.site)
  try {
    const r = await fetch(RELAYER_ORACLE_FALLBACK, { signal: AbortSignal.timeout(4000) });
    if (r.ok) {
      const d = await r.json();
      const xlmUsd = Number(d?.xlmUsd || 0);
      if (Number.isFinite(xlmUsd) && xlmUsd > 0) {
        const chg = Number(d?.xlmChange24h);
        const data = {
          ok: true,
          xlmUsd,
          usdcUsd: Number(d?.usdcUsd || 1.0),
          xlmChange24h: Number.isFinite(chg) && Math.abs(chg) <= 500 ? Number(chg.toFixed(2)) : null,
          usdcChange24h: 0,
          live: true,
          source: "Bell Oracle Fallback",
        };
        priceCache = { ts: Date.now(), data };
        return data;
      }
    }
  } catch { /* offline fallback below */ }

  return { ok: true, xlmUsd: 0.28, usdcUsd: 1.0, xlmChange24h: null, usdcChange24h: 0, live: false, source: "Offline Reference" };
}

/**
 * Fetches live USD spot prices and 24h changes for classic Stellar tokens using
 * real Mainnet Horizon Liquidity Pools. Requires quote-side reserve depth >= minPoolTvlUsd
 * ($10,000 real XLM/USDC quote liquidity) so low-liquidity or spam pools cannot skew balances.
 */
export async function fetchLiquidTokenPrices(assets, xlmUsd, xlmChange24h = null, minQuoteUsd = 10_000, netId = "mainnet") {
  const out = {};
  if (netId !== "mainnet" || !Array.isArray(assets) || !(Number(xlmUsd) > 0)) return out;
  const mainUsdc = NETWORKS.mainnet.usdcIssuer;
  const now = Date.now();
  const candidates = [];
  const seen = new Set();

  for (const a of assets) {
    const code = String(a?.code || "").trim();
    const issuer = String(a?.issuer || "").trim();
    const bal = Number(a?.balance || 0);
    if (!code || (code.toUpperCase() === "XLM" && !issuer) || !(bal > 0)) continue;
    if (code === "USDC" && issuer === mainUsdc) continue;
    if (!/^G[A-Z2-7]{55}$/.test(issuer)) continue;
    const key = `${code}:${issuer}`;
    const cacheKey = `${netId}:${key}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const cached = tokenPriceCache.get(cacheKey);
    if (cached && now - cached.ts < 60_000) {
      out[key] = cached.val;
      continue;
    }
    candidates.push({ code, issuer, key, cacheKey });
    if (candidates.length >= 8) break;
  }

  if (!candidates.length) return out;

  const parsePool = (pool, code, issuer, quoteSpec) => {
    const reserves = Array.isArray(pool?.reserves) ? pool.reserves : [];
    const targetKey = `${code}:${issuer}`;
    const aRes = reserves.find((r) => r.asset === targetKey);
    const qRes = reserves.find((r) => r.asset === quoteSpec.asset);
    const assetAmt = Number(aRes?.amount || 0);
    const quoteAmt = Number(qRes?.amount || 0);
    if (!(Number.isFinite(assetAmt) && Number.isFinite(quoteAmt) && assetAmt > 0 && quoteAmt > 0)) return null;
    const quoteUsd = quoteAmt * quoteSpec.usd;
    const tvlUsd = quoteUsd * 2;
    const usd = (quoteAmt / assetAmt) * quoteSpec.usd;
    if (!Number.isFinite(usd) || !(usd > 0)) return null;
    return { quoteUsd, tvlUsd, usd, pair: quoteSpec.pair, quoteSpec };
  };

  await Promise.allSettled(candidates.map(async ({ code, issuer, key, cacheKey }) => {
    const baseType = code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12";
    const assetStr = `${code}:${issuer}`;
    const quotes = [
      { pair: "XLM", asset: "native", usd: Number(xlmUsd), counterParams: { counter_asset_type: "native" } },
      { pair: "USDC", asset: `USDC:${mainUsdc}`, usd: 1.0, counterParams: { counter_asset_type: "credit_alphanum4", counter_asset_code: "USDC", counter_asset_issuer: mainUsdc } },
    ];
    let best = null;
    const poolCalls = await Promise.allSettled(quotes.map((q) => {
      const url = `${NETWORKS.mainnet.horizon}/liquidity_pools?reserves=${encodeURIComponent(`${assetStr},${q.asset}`)}&limit=3`;
      return fetch(url, { signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.json() : null)).then((d) => ({ q, d }));
    }));
    for (const res of poolCalls) {
      if (res.status !== "fulfilled" || !res.value?.d) continue;
      const recs = Array.isArray(res.value.d?._embedded?.records) ? res.value.d._embedded.records : [];
      for (const pool of recs) {
        const parsed = parsePool(pool, code, issuer, res.value.q);
        if (parsed && (!best || parsed.quoteUsd > best.quoteUsd)) best = parsed;
      }
    }
    if (!best || best.quoteUsd < minQuoteUsd || !(best.usd > 0)) {
      const val = { priced: false, tvlUsd: best?.tvlUsd || 0, quoteUsd: best?.quoteUsd || 0 };
      tokenPriceCache.set(cacheKey, { ts: Date.now(), val });
      out[key] = val;
      return;
    }
    const pairChg = await fetchTradeChange24h(
      { base_asset_type: baseType, base_asset_code: code, base_asset_issuer: issuer },
      best.quoteSpec.counterParams,
    );
    let change24h = null;
    if (best.pair === "USDC") {
      change24h = Number.isFinite(pairChg) ? pairChg : null;
    } else if (Number.isFinite(pairChg) && Number.isFinite(xlmChange24h)) {
      change24h = Number((((1 + pairChg / 100) * (1 + Number(xlmChange24h) / 100) - 1) * 100).toFixed(2));
    } else if (Number.isFinite(xlmChange24h)) {
      change24h = Number(xlmChange24h);
    }
    const val = { priced: true, usd: best.usd, change24h, tvlUsd: best.tvlUsd, quoteUsd: best.quoteUsd, pair: best.pair };
    tokenPriceCache.set(cacheKey, { ts: Date.now(), val });
    out[key] = val;
  }));

  return out;
}

export async function getHorizonDexQuote(from, to, amount, slippageBps = 100, net = NETWORKS.testnet) {
  const resolvedNet = getNet(net);
  const f = String(from || "XLM").trim().toUpperCase();
  const t = String(to || "USDC").trim().toUpperCase();
  const amt = Number(amount || 0);
  const slip = Number.isFinite(Number(slippageBps)) ? Math.min(500, Math.max(10, Math.round(Number(slippageBps)))) : 100;

  if (!((f === "XLM" && t === "USDC") || (f === "USDC" && t === "XLM"))) {
    return {
      ok: false,
      from: f,
      to: t,
      amount: amt,
      estimatedOut: 0,
      minOut: 0,
      rate: 0,
      rawPath: [],
      testnetPoolAvailable: false,
      poolAvailable: false,
      networkFeeXlm: "0.0001",
      error: "Only XLM <-> USDC swaps are supported",
    };
  }
  if (!Number.isFinite(amt) || amt <= 0) {
    return {
      ok: false,
      from: f,
      to: t,
      amount: amt,
      estimatedOut: 0,
      minOut: 0,
      rate: 0,
      rawPath: [],
      testnetPoolAvailable: false,
      poolAvailable: false,
      networkFeeXlm: "0.0001",
      error: "Amount must be greater than zero",
    };
  }

  let qs = "";
  if (f === "XLM" && t === "USDC") {
    qs = `source_asset_type=native&source_amount=${encodeURIComponent(amt.toFixed(7))}&destination_assets=${encodeURIComponent(`USDC:${resolvedNet.usdcIssuer}`)}`;
  } else {
    qs = `source_asset_type=credit_alphanum4&source_asset_code=USDC&source_asset_issuer=${encodeURIComponent(resolvedNet.usdcIssuer)}&source_amount=${encodeURIComponent(amt.toFixed(7))}&destination_assets=native`;
  }

  try {
    const r = await fetch(`${resolvedNet.horizon}/paths/strict-send?${qs}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (r.ok) {
      const hj = await r.json();
      const records = (hj?._embedded?.records || [])
        .filter((rec) => Number(rec.destination_amount) > 0)
        .sort((a, b) => Number(b.destination_amount) - Number(a.destination_amount));
      const best = records[0];
      if (best) {
        const outNum = Number(best.destination_amount);
        const rate = Number((outNum / amt).toFixed(6));
        const estimatedOut = Number(outNum.toFixed(6));
        const minOut = Number((outNum * (1 - slip / 10_000)).toFixed(6));
        const rawPath = (Array.isArray(best.path) ? best.path : []).map((p) => ({
          asset_type: p.asset_type,
          asset_code: p.asset_code || null,
          asset_issuer: p.asset_issuer || null,
        }));
        return {
          ok: true,
          from: f,
          to: t,
          amount: amt,
          estimatedOut,
          minOut,
          rate,
          slippageBps: slip,
          rawPath,
          testnetPoolAvailable: true,
          poolAvailable: true,
          networkFeeXlm: "0.0001",
          network: resolvedNet.id,
        };
      }
    }
  } catch { /* fall through to reference quote */ }

  const px = await fetchLiveXlmUsd();
  const refRate = f === "XLM" ? (px.xlmUsd / (px.usdcUsd || 1.0)) * 0.997 : ((px.usdcUsd || 1.0) / px.xlmUsd) * 0.997;
  const est = Number((amt * refRate).toFixed(6));
  const minOut = Number((est * (1 - slip / 10_000)).toFixed(6));
  return {
    ok: true,
    from: f,
    to: t,
    amount: amt,
    estimatedOut: est,
    minOut,
    rate: Number(refRate.toFixed(6)),
    slippageBps: slip,
    rawPath: [],
    testnetPoolAvailable: false,
    poolAvailable: false,
    networkFeeXlm: "0.0001",
    network: resolvedNet.id,
  };
}

// ---------- Direct Combined Activity Feed (Horizon Operations + Soroban RPC getEvents) ----------

function decodeScValSymbolBase64(xdrB64) {
  if (!xdrB64 || typeof xdrB64 !== "string") return "";
  try {
    if (typeof globalThis !== "undefined" && globalThis.StellarSdk?.xdr?.ScVal) {
      const val = globalThis.StellarSdk.scValToNative(globalThis.StellarSdk.xdr.ScVal.fromXDR(xdrB64, "base64"));
      if (typeof val === "string") return val;
    }
  } catch { /* fallback to pure XDR symbol decode below */ }
  try {
    const bin = atob(xdrB64);
    if (bin.length < 8) return "";
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const dv = new DataView(bytes.buffer);
    const tag = dv.getInt32(0, false);
    // SCV_SYMBOL = 15, SCV_STRING = 14
    if (tag === 15 || tag === 14) {
      const len = dv.getUint32(4, false);
      if (len > 0 && 8 + len <= bytes.length) {
        return dec.decode(bytes.subarray(8, 8 + len));
      }
    }
  } catch { /* ignore */ }
  return "";
}

function formatVaultEventTitle(topic) {
  const t = String(topic || "").toLowerCase();
  const map = {
    sent: "Vault Send",
    received: "Vault Received",
    checked_in: "Vault Check-In",
    yield_moved: "Vault Yield Transfer",
    exit_req: "Fast Exit Requested",
    exit_done: "Vault Exit Completed",
    subcard_paid: "Agent Sub-Card Payment",
    swapped: "Vault Swap",
    pending_send: "Pending Send",
    duress: "Duress Lock Alert",
    shield: "Quantum Shield Updated",
    frozen: "Vault Frozen",
    rec_prop: "Recovery Proposed",
    rec_exec: "Recovery Executed",
    send: "Vault Send",
    send_pq: "Vault PQ Spend (ML-DSA-44)",
    deposit: "Deposit to Quantum Vault",
    passkey: "Passkey Action",
    checkin: "0-Gas Passkey Check-In",
    freeze: "Vault Frozen",
    unfreeze: "Vault Unfrozen",
    exit: "Vault Emergency Exit",
    limit: "Spending Cap Updated",
    trusted: "Trusted Contact Updated",
    rotate: "Key Rotated",
  };
  if (map[t]) return map[t];
  if (!t) return "Quantum Vault Event";
  return `Vault · ${t.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}`;
}

function horizonAssetLabel(entry) {
  if (!entry) return "ASSET";
  return entry.asset_type === "native" ? "XLM" : (entry.asset_code || "ASSET");
}

function compactAmt(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1) return n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 4 });
  return n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 6 });
}

function mapHorizonOp(op, ownerPub, walletId = "") {
  const hash = op.transaction_hash || "";
  const createdAt = op.created_at || "";
  const ts = Date.parse(createdAt) || 0;
  const ok = op.transaction_successful !== false;
  const type = String(op.type || "operation");

  if (type === "payment") {
    const asset = op.asset_type === "native" ? "XLM" : (op.asset_code || "ASSET");
    const assetIssuer = op.asset_type === "native" ? "" : String(op.asset_issuer || "");
    const isSend = op.from === ownerPub;
    return {
      source: "checking",
      type,
      title: isSend ? "Send" : "Receive",
      hash,
      amount: op.amount || "",
      asset,
      assetIssuer,
      direction: isSend ? "out" : "in",
      counterparty: isSend ? (op.to || "") : (op.from || ""),
      ok,
      createdAt,
      ts,
    };
  }
  if (type === "path_payment_strict_send" || type === "path_payment_strict_receive") {
    const srcAsset = op.source_asset_type === "native" ? "XLM" : (op.source_asset_code || "ASSET");
    const dstAsset = op.asset_type === "native" ? "XLM" : (op.asset_code || "ASSET");
    const assetIssuer = op.asset_type === "native" ? "" : String(op.asset_issuer || "");
    const amtInTxt = compactAmt(op.source_amount);
    return {
      source: "checking",
      type: "swap",
      title: "DEX Swap",
      swapFrom: amtInTxt ? `${amtInTxt} ${srcAsset}` : srcAsset,
      hash,
      amount: op.amount || "",
      asset: dstAsset,
      assetIssuer,
      direction: "swap",
      counterparty: op.to || "",
      ok,
      createdAt,
      ts,
    };
  }
  if (type === "create_account") {
    const isOut = op.funder === ownerPub;
    return {
      source: "checking",
      type,
      title: isOut ? "Fund Account" : "Account Funded",
      hash,
      amount: op.starting_balance || "",
      asset: "XLM",
      assetIssuer: "",
      direction: isOut ? "out" : "in",
      counterparty: isOut ? (op.account || "") : (op.funder || ""),
      ok,
      createdAt,
      ts,
    };
  }
  if (type === "change_trust") {
    return {
      source: "checking",
      type,
      title: `Enable ${op.asset_code || "Asset"} Trustline`,
      hash,
      amount: "",
      asset: op.asset_code || "",
      assetIssuer: String(op.asset_issuer || ""),
      direction: "self",
      counterparty: "",
      ok,
      createdAt,
      ts,
    };
  }
  if (type === "invoke_host_function") {
    const fn = String(op.function || "");
    let evType = "invoke_host_function";
    let title = /CreateContract/i.test(fn)
      ? "Deploy Quantum Vault"
      : /UploadContractWasm/i.test(fn)
        ? "Upload Contract Wasm"
        : "Quantum Vault Call";
    let amount = "";
    let asset = "";
    let assetIssuer = "";
    let swapFrom = "";
    let direction = "contract";
    let counterparty = "";

    const rawChanges = Array.isArray(op.asset_balance_changes) ? op.asset_balance_changes : [];
    const transfers = rawChanges.filter((c) => {
      const ct = String(c?.type || "").toLowerCase();
      return (ct === "transfer" || ct === "mint" || ct === "burn") && c?.amount != null && Number(c.amount) > 0;
    });

    const wid = String(walletId || "").trim();
    const outLeg = wid ? transfers.find((c) => c.from === wid) : null;
    const inLeg = wid ? transfers.find((c) => c.to === wid) : null;

    if (outLeg && inLeg && horizonAssetLabel(outLeg) !== horizonAssetLabel(inLeg)) {
      const outAsset = horizonAssetLabel(outLeg);
      const inAsset = horizonAssetLabel(inLeg);
      const outAmtTxt = compactAmt(outLeg.amount);
      evType = "swapped";
      direction = "swap";
      amount = String(inLeg.amount);
      asset = inAsset;
      assetIssuer = inLeg.asset_type === "native" ? "" : String(inLeg.asset_issuer || "");
      swapFrom = outAmtTxt ? `${outAmtTxt} ${outAsset}` : outAsset;
      title = "Vault Swap";
    } else {
      const depositLeg = transfers.find((c) => c.from === ownerPub && ((wid && c.to === wid) || /^C[A-Z2-7]{55}$/.test(String(c.to || ""))));
      if (depositLeg) {
        const a = horizonAssetLabel(depositLeg);
        evType = "deposit";
        direction = "self";
        amount = String(depositLeg.amount);
        asset = a;
        assetIssuer = depositLeg.asset_type === "native" ? "" : String(depositLeg.asset_issuer || "");
        counterparty = String(depositLeg.to || "");
        title = "Deposit to Vault";
      } else if (outLeg) {
        const a = horizonAssetLabel(outLeg);
        evType = "sent";
        direction = "out";
        amount = String(outLeg.amount);
        asset = a;
        assetIssuer = outLeg.asset_type === "native" ? "" : String(outLeg.asset_issuer || "");
        counterparty = String(outLeg.to || "");
        title = "Vault Send";
      } else if (inLeg) {
        const a = horizonAssetLabel(inLeg);
        evType = "received";
        direction = "in";
        amount = String(inLeg.amount);
        asset = a;
        assetIssuer = inLeg.asset_type === "native" ? "" : String(inLeg.asset_issuer || "");
        counterparty = String(inLeg.from || "");
        title = "Vault Receive";
      } else {
        const ownerLeg = transfers.find((c) => c.from === ownerPub || c.to === ownerPub);
        if (ownerLeg) {
          const isOut = ownerLeg.from === ownerPub;
          const a = horizonAssetLabel(ownerLeg);
          direction = isOut ? "out" : "in";
          amount = String(ownerLeg.amount);
          asset = a;
          assetIssuer = ownerLeg.asset_type === "native" ? "" : String(ownerLeg.asset_issuer || "");
          counterparty = String(isOut ? (ownerLeg.to || "") : (ownerLeg.from || ""));
          title = isOut ? "Vault Send" : "Vault Receive";
        }
      }
    }

    return {
      source: "vault",
      type: evType,
      fn,
      title,
      swapFrom,
      hash,
      amount,
      asset,
      assetIssuer,
      direction,
      counterparty,
      ok,
      createdAt,
      ts,
    };
  }
  return {
    source: "checking",
    type,
    title: type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    hash,
    amount: "",
    asset: "",
    assetIssuer: "",
    direction: "",
    counterparty: "",
    ok,
    createdAt,
    ts,
  };
}

const RICHER_VAULT_TOPICS = new Set([
  "sent",
  "swapped",
  "pending_send",
  "subcard_paid",
  "yield_moved",
  "duress",
  "exit_req",
  "exit_done",
]);

const UPGRADEABLE_VAULT_TOPICS = new Set([
  "yield_moved",
  "pending_send",
  "subcard_paid",
  "duress",
  "exit_req",
  "exit_done",
  "rec_prop",
  "rec_exec",
  "swapped",
  "shield",
  "frozen",
]);

export async function getDirectActivity(ownerPub, walletId = "", net = NETWORKS.testnet, limit = 15) {
  const resolvedNet = getNet(net);
  const pub = String(ownerPub || "").trim();
  const wid = String(walletId || "").trim();
  const maxItems = Math.max(1, Math.min(50, Number(limit || 15)));

  const horizonPromise = (async () => {
    if (!/^G[A-Z2-7]{55}$/.test(pub)) return [];
    try {
      const r = await fetch(`${resolvedNet.horizon}/accounts/${encodeURIComponent(pub)}/operations?order=desc&limit=${Math.max(maxItems, 20)}`, {
        signal: AbortSignal.timeout(6500),
      });
      if (!r.ok) return [];
      const d = await r.json();
      const recs = Array.isArray(d?._embedded?.records) ? d._embedded.records : [];
      return recs.map((op) => mapHorizonOp(op, pub, wid));
    } catch {
      return [];
    }
  })();

  const sorobanEventsPromise = (async () => {
    if (!/^C[A-Z2-7]{55}$/.test(wid)) return [];
    try {
      const latestResp = await fetch(resolvedNet.rpc, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestLedger" }),
        signal: AbortSignal.timeout(5000),
      });
      if (!latestResp.ok) return [];
      const latestJson = await latestResp.json();
      const latestSeq = Number(latestJson?.result?.sequence || 0);
      if (!latestSeq) return [];

      // Soroban RPC scans only a bounded ledger chunk forward from startLedger and may return
      // { events: [], cursor } for wide ranges like 17,280. Query recent-first windows.
      const windowDeltas = [2_000, 6_000, 14_000];
      const dedup = new Map();
      let reqId = 2;

      const fetchEventsPage = async (params) => {
        const resp = await fetch(resolvedNet.rpc, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: reqId++, method: "getEvents", params }),
          signal: AbortSignal.timeout(6500),
        });
        if (!resp.ok) return { events: [], cursor: "" };
        const json = await resp.json();
        return {
          events: Array.isArray(json?.result?.events) ? json.result.events : [],
          cursor: typeof json?.result?.cursor === "string" ? json.result.cursor : "",
        };
      };

      const recordEvents = (events) => {
        for (const ev of events) {
          const topicName = Array.isArray(ev.topic) && ev.topic[0] ? decodeScValSymbolBase64(ev.topic[0]) : "";
          const ledger = Number(ev.ledger || 0);
          const hash = ev.txHash || "";
          if (!hash) continue;
          const key = `${hash}:${topicName}:${ledger}`;
          if (dedup.has(key)) continue;
          const createdAt = ev.ledgerClosedAt || "";
          dedup.set(key, {
            source: "vault",
            type: topicName || "vault_event",
            title: formatVaultEventTitle(topicName),
            hash,
            ledger,
            amount: "",
            asset: "",
            direction: "contract",
            counterparty: "",
            ok: true,
            createdAt,
            ts: Date.parse(createdAt) || 0,
          });
        }
      };

      for (const delta of windowDeltas) {
        const startLedger = Math.max(1, latestSeq - delta);
        let page = await fetchEventsPage({
          startLedger,
          filters: [{ type: "contract", contractIds: [wid] }],
          pagination: { limit: 50 },
        });
        recordEvents(page.events);
        // Follow up to 2 cursor hops when this window actually has events
        let hops = 0;
        while (page.events.length > 0 && page.cursor && hops < 2) {
          hops += 1;
          page = await fetchEventsPage({
            filters: [{ type: "contract", contractIds: [wid] }],
            pagination: { limit: 50, cursor: page.cursor },
          });
          recordEvents(page.events);
        }
        const uniqueHashes = new Set([...dedup.values()].map((e) => e.hash));
        if (uniqueHashes.size >= maxItems) break;
      }

      const rawEvents = [...dedup.values()];
      // Skip generic checked_in when the same txHash has a richer event
      const richHashes = new Set();
      for (const ev of rawEvents) {
        if (RICHER_VAULT_TOPICS.has(String(ev.type || "").toLowerCase())) richHashes.add(ev.hash);
      }
      return rawEvents
        .filter((ev) => !(String(ev.type || "").toLowerCase() === "checked_in" && richHashes.has(ev.hash)))
        .sort((a, b) => (b.ledger - a.ledger) || (b.ts - a.ts));
    } catch {
      return [];
    }
  })();

  const [horizonItems, vaultEvents] = await Promise.all([horizonPromise, sorobanEventsPromise]);
  const byHash = new Map();
  // Horizon ops first (richest payment/swap/asset_balance_changes details)
  for (const item of horizonItems) {
    if (!item.hash) continue;
    if (!byHash.has(item.hash)) byHash.set(item.hash, item);
  }
  // Merge Soroban contract events: upgrade generic labels & add sponsored 0-gas TXs while NEVER
  // clobbering amount/asset/direction/counterparty already extracted from Horizon asset_balance_changes.
  for (const ev of vaultEvents) {
    if (!ev.hash) continue;
    const existing = byHash.get(ev.hash);
    if (!existing) {
      byHash.set(ev.hash, ev);
      continue;
    }
    const evTopic = String(ev.type || "").toLowerCase();
    const shouldUpgrade = (existing.type === "invoke_host_function" && evTopic !== "vault_event")
      || (UPGRADEABLE_VAULT_TOPICS.has(evTopic) && existing.type !== "swapped" && existing.type !== "deposit");
    if (shouldUpgrade) {
      const hasAmt = Boolean(existing.amount && existing.asset);
      const nextTitle = hasAmt && !/\d/.test(ev.title)
        ? `${ev.title} (${Number(existing.amount).toFixed(2)} ${existing.asset})`
        : ev.title;
      byHash.set(ev.hash, {
        ...existing,
        title: nextTitle,
        type: ev.type,
        amount: existing.amount || ev.amount,
        asset: existing.asset || ev.asset,
        direction: existing.direction && existing.direction !== "contract" ? existing.direction : ev.direction,
        counterparty: existing.counterparty || ev.counterparty,
      });
    }
  }

  return [...byHash.values()]
    .sort((a, b) => (b.ts || 0) - (a.ts || 0) || (Number(b.ledger || 0) - Number(a.ledger || 0)))
    .slice(0, maxItems);
}

// ---------- Local WebCrypto P-256 WebAuthn PoP & Assertion Verifier ----------

export async function verifyWebAuthnAssertionLocal({
  pk65Hex,
  expectedChallengeHex,
  authDataHex,
  clientDataJsonHex,
  sigHex,
  expectedOrigin = "",
  expectedRpId = "",
}) {
  // v4.1.0: RP binding is mandatory — an empty expectedRpId/expectedOrigin silently disabled the
  // strongest anti-phishing check of the whole passkey flow.
  if (!expectedRpId || !expectedOrigin) {
    throw new Error("WebAuthn verification requires expectedRpId and expectedOrigin");
  }
  const pk65 = fromHex(pk65Hex);
  if (pk65.length !== 65 || pk65[0] !== 0x04) {
    throw new Error("Invalid P-256 public key (must be 65-byte uncompressed 0x04||X||Y)");
  }
  const expectedChallenge = fromHex(expectedChallengeHex);
  if (expectedChallenge.length < 16) {
    throw new Error("Invalid expected WebAuthn challenge");
  }
  const authData = fromHex(authDataHex);
  if (authData.length < 37) {
    throw new Error("Invalid WebAuthn authenticatorData (must be >= 37 bytes)");
  }
  // Require both UP (0x01) and UV (0x04) biometric verification flags
  if ((authData[32] & 0x05) !== 0x05) {
    throw new Error("WebAuthn assertion missing required UP+UV (user verification) flags");
  }
  if (expectedRpId) {
    const expectedRpHash = await sha256(enc.encode(String(expectedRpId)));
    const actualRpHash = authData.subarray(0, 32);
    if (toHex(expectedRpHash) !== toHex(actualRpHash)) {
      throw new Error("WebAuthn authenticatorData rpIdHash mismatch");
    }
  }
  const clientDataBytes = fromHex(clientDataJsonHex);
  if (!clientDataBytes.length) {
    throw new Error("Missing WebAuthn clientDataJSON");
  }
  let clientData;
  try {
    clientData = JSON.parse(dec.decode(clientDataBytes));
  } catch {
    throw new Error("Invalid WebAuthn clientDataJSON (not valid JSON)");
  }
  if (clientData.type !== "webauthn.get") {
    throw new Error(`Invalid WebAuthn ceremony type: ${String(clientData.type || "")}`);
  }
  const expectedChallengeB64u = base64UrlEncode(expectedChallenge);
  if (clientData.challenge !== expectedChallengeB64u) {
    throw new Error("WebAuthn challenge mismatch — possible replay or MITM");
  }
  if (expectedOrigin && clientData.origin !== expectedOrigin) {
    throw new Error(`WebAuthn origin mismatch (expected ${expectedOrigin})`);
  }
  // v4.1.0: a cross-origin assertion must never be accepted, even with a matching origin field.
  if (clientData.crossOrigin === true) {
    throw new Error("WebAuthn assertion flagged crossOrigin=true — rejected");
  }

  const sig64 = fromHex(sigHex);
  if (sig64.length !== 64) {
    throw new Error("Invalid WebAuthn signature (must be 64-byte compact r||s)");
  }

  const clientDataHash = await sha256(clientDataBytes);
  const signedData = concatBytes(authData, clientDataHash);
  const pubKey = await crypto.subtle.importKey(
    "raw",
    pk65,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    pubKey,
    sig64,
    signedData,
  );
  if (!valid) {
    throw new Error("WebAuthn P-256 ECDSA signature verification failed");
  }

  return {
    ok: true,
    origin: String(clientData.origin || ""),
    flags: authData[32],
  };
}
