import { createHash, generateKeyPairSync, randomBytes, sign as nodeSign } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RPC_URL = "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const CONTEXT = new TextEncoder().encode("bell-wallet-v1");
const FEE = "40000000";

const ACT_UNFREEZE = 6;
const ACT_INSTANT_EXIT = 7;
const ACT_PASSKEY_SEND = 21;
const ASSET_XLM = 2;

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_HALF_N = P256_N >> 1n;

const server = new rpc.Server(RPC_URL);
const labeledTxs = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => createHash("sha256").update(b).digest();

function i128be(v) {
  let n = BigInt(v);
  const out = Buffer.alloc(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
}

function walletMsg(walletId, action, nonce, payload) {
  const head = Buffer.alloc(12);
  head.writeUInt32BE(action, 0);
  head.writeBigUInt64BE(BigInt(nonce), 4);
  return Buffer.concat([sha256(Buffer.from(PASSPHRASE, "utf8")), Buffer.from(walletId, "utf8"), head, Buffer.from(payload)]);
}

function sendPayload(asset, amount, to) {
  return Buffer.concat([Buffer.from([asset]), i128be(amount), Buffer.from(to, "utf8")]);
}

function normalizeLowS(sig64) {
  const r = sig64.subarray(0, 32);
  let s = BigInt("0x" + sig64.subarray(32, 64).toString("hex"));
  if (s > P256_HALF_N) s = P256_N - s;
  return Buffer.concat([r, Buffer.from(s.toString(16).padStart(64, "0"), "hex")]);
}

function makePasskey() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const spki = publicKey.export({ type: "spki", format: "der" });
  return { pk65: spki.subarray(spki.length - 65), privateKey };
}

const scAddr = (a) => Address.fromString(a).toScVal();
const scBytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
const scU32 = (v) => xdr.ScVal.scvU32(v);
const scI128 = (v) => {
  const n = BigInt(v);
  return xdr.ScVal.scvI128(new xdr.Int128Parts({
    hi: xdr.Int64.fromString((n >> 64n).toString()),
    lo: xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
};

async function fund(pub) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(pub)}`);
  if (!r.ok) throw new Error(`friendbot ${r.status}`);
  for (let i = 0; i < 15; i += 1) {
    try { await server.getAccount(pub); return; } catch { await sleep(1000); }
  }
  throw new Error("friendbot timeout");
}

async function submit(kp, ops, label) {
  const acc = await server.getAccount(kp.publicKey());
  const tb = new TransactionBuilder(acc, { fee: FEE, networkPassphrase: PASSPHRASE });
  for (const op of ops) tb.addOperation(op);
  const built = tb.setTimeout(180).build();
  const sim = await server.simulateTransaction(built);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${label} sim failed: ${sim.error}`);
  const prep = rpc.assembleTransaction(built, sim).build();
  prep.sign(kp);
  let sent = await server.sendTransaction(prep);
  for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) {
    await sleep(1200);
    sent = await server.sendTransaction(prep);
  }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") throw new Error(`${label}: ${sent.status}`);
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") {
      labeledTxs.push({ step: label, hash: sent.hash });
      console.log(`tx [${label}] ${sent.hash}`);
      return got;
    }
    if (got.status === "FAILED") throw new Error(`${label} failed on-chain`);
  }
  throw new Error(`${label} timeout`);
}

async function statusOf(kp, id) {
  const acc = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(id).call("status"))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error("status failed");
  return scValToNative(sim.result.retval);
}

async function main() {
  const wasmPath = path.join(root, "target", "wasm32v1-none", "release", "bell_wallet.wasm");
  const wasm = readFileSync(wasmPath);
  const wasmHashHex = sha256(wasm).toString("hex");
  console.log(`bell_wallet.wasm ${wasm.length} bytes sha256=${wasmHashHex}`);

  const owner = Keypair.random();
  const friend = Keypair.random();
  await fund(owner.publicKey());
  await fund(friend.publicKey());

  const xlmSac = Asset.native().contractId(PASSPHRASE);
  const usdcSac = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

  const up = await submit(owner, [Operation.uploadContractWasm({ wasm })], "upload_wallet_wasm");
  const uploadedHash = Buffer.from(scValToNative(up.returnValue ?? up.result?.retval));

  const cr = await submit(
    owner,
    [Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: uploadedHash, salt: randomBytes(32) })],
    "deploy_bell_wallet",
  );
  const rv = cr.returnValue ?? cr.result?.retval;
  const walletId = typeof scValToNative(rv) === "string" ? scValToNative(rv) : Address.fromScVal(rv).toString();
  console.log(`wallet contract ${walletId}`);

  const wallet = new Contract(walletId);
  await submit(owner, [wallet.call("init", scAddr(owner.publicKey()), scAddr(usdcSac), scAddr(xlmSac))], "init_standard_mode");
  await submit(owner, [wallet.call("deposit", scAddr(owner.publicKey()), scU32(ASSET_XLM), scI128(30_0000000n))], "deposit_30_xlm");

  // 1) Standard mode unrestricted send (5 XLM)
  await submit(owner, [wallet.call("send", scAddr(friend.publicKey()), scU32(ASSET_XLM), scI128(5_0000000n))], "send_standard_mode");

  // 2) Register Passkey P-256 while in Standard mode
  const passkey = makePasskey();
  await submit(owner, [wallet.call("set_passkey", scBytes(passkey.pk65), xdr.ScVal.scvVoid())], "set_passkey_p256");

  // 3) Upgrade to Post-Quantum Shield (ML-DSA-44, 5 XLM/day, 90d inheritance, 4-ledger demo exit cooldown)
  const pq = ml_dsa44.keygen();
  await submit(
    owner,
    [
      wallet.call(
        "enable_pq_shield",
        scBytes(pq.publicKey),
        scI128(5_0000000n),
        scU32(17280),
        scU32(90 * 17280),
        scU32(14 * 17280),
        scU32(90 * 17280),
        scU32(4),
      ),
    ],
    "enable_pq_shield_mldsa44",
  );

  // 4) Passkey spend (3 XLM) + automatic passive check-in
  let st = await statusOf(owner, walletId);
  const spPayload = sendPayload(ASSET_XLM, 3_0000000n, friend.publicKey());
  const spMsg = walletMsg(walletId, ACT_PASSKEY_SEND, Number(st.passkey_nonce), spPayload);
  const spSig = normalizeLowS(nodeSign("sha256", spMsg, { key: passkey.privateKey, dsaEncoding: "ieee-p1363" }));
  await submit(
    owner,
    [wallet.call("send_passkey_raw", scAddr(friend.publicKey()), scU32(ASSET_XLM), scI128(3_0000000n), scBytes(spSig))],
    "send_passkey_passive_checkin",
  );

  // 5) Path B Cooldown Fast Exit -> Panic Freeze cancels it -> Unfreeze PQ
  await submit(owner, [wallet.call("request_fast_exit", scAddr(friend.publicKey()))], "request_cooldown_exit");
  await submit(owner, [wallet.call("panic_freeze")], "panic_freeze_cancels_exit");

  st = await statusOf(owner, walletId);
  const unfMsg = walletMsg(walletId, ACT_UNFREEZE, Number(st.nonce), Buffer.alloc(0));
  const unfSig = ml_dsa44.sign(unfMsg, pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("unfreeze_pq", scBytes(unfSig))], "unfreeze_mldsa44");

  // 6) Path A Instant 2FA Full Exit (Owner + ML-DSA-44) sweeps 100% remaining balance (~22 XLM) in 1 TX!
  st = await statusOf(owner, walletId);
  const exitPayload = Buffer.from(owner.publicKey(), "utf8");
  const exitMsg = walletMsg(walletId, ACT_INSTANT_EXIT, Number(st.nonce), exitPayload);
  const exitSig = ml_dsa44.sign(exitMsg, pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("instant_exit_all", scAddr(owner.publicKey()), scBytes(exitSig))], "instant_exit_all_2fa_100pct");

  const finalSt = await statusOf(owner, walletId);
  console.log(`final wallet balance_xlm=${finalSt.balance_xlm} mode=${finalSt.mode} frozen=${finalSt.frozen}`);

  const deployment = {
    product: "Bell Wallet",
    version: "1.0.0",
    network: "testnet",
    networkPassphrase: PASSPHRASE,
    rpc: RPC_URL,
    walletId,
    wasmHash: wasmHashHex,
    nativeSac: xlmSac,
    circleUsdcSac: usdcSac,
    labeledTxs,
  };
  writeFileSync(path.join(root, "deployments.json"), `${JSON.stringify(deployment, null, 2)}\n`);
  mkdirSync(path.join(root, "web"), { recursive: true });
  writeFileSync(
    path.join(root, "web", "config.js"),
    `export const WALLET_CONFIG = ${JSON.stringify(
      {
        rpc: RPC_URL,
        networkPassphrase: PASSPHRASE,
        walletId,
        wasmHash: wasmHashHex,
        nativeSac: xlmSac,
        circleUsdcSac: usdcSac,
        labeledTxs,
      },
      null,
      2,
    )};\n`,
  );
  console.log(`BELL_WALLET_DEPLOY_OK ${walletId}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
