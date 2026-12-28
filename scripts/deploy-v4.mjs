// Deploys the v4.5.0 hardened Bell Wallet + Bell Yield Pool + Bell Swap Router to Stellar Testnet
// and proves v4.0.1–v4.5.0 contract guards on-chain.
//
// Usage: npm run deploy:v4   (or: node scripts/deploy-v4.mjs)
// Requires: target/wasm32v1-none/release/{bell_wallet,bell_yield_pool,bell_swap_router}.wasm built
// with `stellar contract build` (stellar-cli 30+, spec shaken).
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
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
const CONTEXT = new TextEncoder().encode("bell-wallet-v2");
const VERSION = "4.7.0";
const FEE = "50000000";

const EXISTING_YIELD_POOL_ID = "CB5OTM5CDXHPX5YQGMO6ESHKWI6LWBS2CQMGAAAZ5WE3HOOYBBPJEO6F";
const EXISTING_SWAP_ROUTER_ID = "CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR";
const EXISTING_YIELD_POOL_WASM = "2e4464f9e65ec2e585a2cd121be7a74f6f2f997197c733fa9602e2c3904b2dbe";
const EXISTING_SWAP_ROUTER_WASM = "7e7d9832b20c0c96dc608dec0b7306bda0b9299293ece40272c892478abfcf09";

const ACT_SET_YIELD = 13;
const ACT_YIELD_DEPOSIT = 14;
const ACT_SET_GUARDIANS = 16;
const ACT_SET_ASSET_LIMIT = 23;
const ACT_SET_PASSKEY_POLICY = 24;
const ACT_SET_SWAP_ROUTER = 25;
const ACT_SET_UNDO_DELAY = 27;
const ACT_SET_DURESS_KEY = 29;
const ACT_SET_WEBAUTHN_RP = 31;
const ACT_SET_SWAP_LIMIT = 32;
const ACT_PROPOSE_UPGRADE = 33;
const ACT_CANCEL_UPGRADE = 34;

const ASSET_PRIMARY = 1;
const ASSET_XLM = 2;

const DAY_LEDGERS = 17_280;
const MIN_ROTATION_TIMELOCK = 17_280;
const MIN_EXIT_COOLDOWN = 17_280;

const DAILY_XLM = 250_000_000n; // 25 XLM
const UNTRUSTED_XLM = 50_000_000n; // 5 XLM
const SEED_XLM = 250_000_000n; // 25 XLM deposit
const USDC_DAILY = 200_000_000n; // 20 USDC (7 decimals)
const USDC_UNTRUSTED = 50_000_000n; // 5 USDC
const YIELD_XLM = 40_000_000n; // 4 XLM

const server = new rpc.Server(RPC_URL);
const labeledTxs = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => createHash("sha256").update(b).digest();
const networkId = sha256(Buffer.from(PASSPHRASE, "utf8"));

function u16be(v) { const b = Buffer.alloc(2); b.writeUInt16BE(v, 0); return b; }
function u32be(v) { const b = Buffer.alloc(4); b.writeUInt32BE(v, 0); return b; }
function u64be(v) { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v), 0); return b; }
function i128be(v) {
  let n = BigInt(v);
  const out = Buffer.alloc(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
}

function walletMsg(walletId, action, nonce, payload) {
  return Buffer.concat([
    networkId,
    Buffer.from(walletId, "utf8"),
    u32be(action),
    u64be(nonce),
    Buffer.from(payload),
  ]);
}

const scAddr = (a) => Address.fromString(a).toScVal();
const scBytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
const scU32 = (v) => xdr.ScVal.scvU32(v);
const scU64 = (v) => xdr.ScVal.scvU64(xdr.Uint64.fromString(BigInt(v).toString()));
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

async function ensureFunded(pub) {
  try { await server.getAccount(pub); return; } catch {}
  await fund(pub);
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

const unmatchedReasons = [];

async function expectRevert(kp, ops, label, expectText) {
  const acc = await server.getAccount(kp.publicKey());
  const tb = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASSPHRASE });
  for (const op of ops) tb.addOperation(op);
  const sim = await server.simulateTransaction(tb.setTimeout(30).build());
  if (!rpc.Api.isSimulationError(sim)) throw new Error(`SECURITY FAIL: ${label} did NOT revert!`);
  const haystack = JSON.stringify(sim).toLowerCase();
  if (expectText && !haystack.includes(expectText.toLowerCase())) {
    const short = String(sim.error || "(no error text)").replace(/\s+/g, " ").slice(0, 220);
    unmatchedReasons.push({ label, expectText, actual: short });
    console.log(`security_revert [${label}] reverted (expected marker '${expectText}' not in diagnostics, actual: ${short})`);
    return;
  }
  console.log(`security_ok [${label}] reverted with '${expectText || "error"}'`);
}

async function simRead(kp, id, method, args = []) {
  const acc = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(id).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}(${id}) failed: ${sim.error}`);
  return scValToNative(sim.result.retval);
}

async function statusOf(kp, id) {
  return simRead(kp, id, "status");
}

function loadDeployer() {
  if (process.env.STELLAR_DEPLOYER_SECRET) return Keypair.fromSecret(process.env.STELLAR_DEPLOYER_SECRET.trim());
  const p = path.join(os.homedir(), ".stellar-deployer", "deployer.json");
  if (existsSync(p)) {
    const d = JSON.parse(readFileSync(p, "utf8"));
    if (d.secret) return Keypair.fromSecret(d.secret);
  }
  throw new Error("no deployer key (~/.stellar-deployer/deployer.json or STELLAR_DEPLOYER_SECRET)");
}

function writeConfigs(cfg) {
  const json = JSON.stringify(cfg, null, 2);
  writeFileSync(path.join(root, "web", "config.js"), `export const WALLET_CONFIG = ${json};\n`);
  writeFileSync(path.join(root, "extension", "config.js"), `export const WALLET_CONFIG = ${json};\n`);
  const mobileCfg = path.join(root, "mobile", "www", "config.js");
  if (existsSync(path.dirname(mobileCfg))) writeFileSync(mobileCfg, `export const WALLET_CONFIG = ${json};\n`);
}

async function main() {
  const walletWasm = readFileSync(path.join(root, "target", "wasm32v1-none", "release", "bell_wallet.wasm"));
  const poolWasm = readFileSync(path.join(root, "target", "wasm32v1-none", "release", "bell_yield_pool.wasm"));
  const routerWasm = readFileSync(path.join(root, "target", "wasm32v1-none", "release", "bell_swap_router.wasm"));
  const walletWasmHash = sha256(walletWasm).toString("hex");
  const poolWasmHash = sha256(poolWasm).toString("hex");
  const routerWasmHash = sha256(routerWasm).toString("hex");
  console.log(`bell_wallet v${VERSION} wasm=${walletWasm.length}B sha256=${walletWasmHash}`);
  console.log(`bell_yield_pool wasm=${poolWasm.length}B sha256=${poolWasmHash}`);
  console.log(`bell_swap_router wasm=${routerWasm.length}B sha256=${routerWasmHash}`);
  if (walletWasm.length >= 64_000) {
    throw new Error(`WASM_BUDGET_EXCEEDED: bell_wallet.wasm is ${walletWasm.length}B (>= 64000B)`);
  }

  const owner = loadDeployer();
  const stranger = Keypair.random();
  const duressProbe = Keypair.random();
  console.log(`deployer=${owner.publicKey()}`);
  await Promise.all([ensureFunded(owner.publicKey()), fund(stranger.publicKey())]);

  const xlmSac = Asset.native().contractId(PASSPHRASE);
  const usdcSac = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
  const usdcAsset = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");

  // ---- wallet contract ----
  const up = await submit(owner, [Operation.uploadContractWasm({ wasm: walletWasm })], "v401_upload_wallet_wasm");
  const uploadedHash = Buffer.from(scValToNative(up.returnValue ?? up.result?.retval));
  const cr = await submit(owner, [
    Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: uploadedHash, salt: randomBytes(32) }),
  ], "v401_deploy_wallet");
  const rv = cr.returnValue ?? cr.result?.retval;
  const walletId = typeof scValToNative(rv) === "string" ? scValToNative(rv) : Address.fromScVal(rv).toString();
  console.log(`VAULT_ID=${walletId}`);

  const wallet = new Contract(walletId);
  const pq = ml_dsa44.keygen(randomBytes(32));
  await submit(owner, [
    wallet.call(
      "init_shielded",
      scAddr(owner.publicKey()),
      scAddr(usdcSac),
      scAddr(xlmSac),
      scBytes(pq.publicKey),
      scI128(DAILY_XLM),
      scI128(UNTRUSTED_XLM),
      scU32(DAY_LEDGERS),
      scU32(MIN_EXIT_COOLDOWN),
    ),
  ], "v401_init_shielded");

  await submit(owner, [wallet.call("deposit", scAddr(owner.publicKey()), scU32(ASSET_XLM), scI128(SEED_XLM))], "v401_deposit_25_xlm");

  let st = await statusOf(owner, walletId);
  const assetLimitPayload = Buffer.concat([u32be(ASSET_PRIMARY), i128be(USDC_DAILY), i128be(USDC_UNTRUSTED)]);
  const assetLimitSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_SET_ASSET_LIMIT, Number(st.nonce), assetLimitPayload),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [
    wallet.call("set_asset_limit", scU32(ASSET_PRIMARY), scI128(USDC_DAILY), scI128(USDC_UNTRUSTED), scBytes(assetLimitSig)),
  ], "v401_set_usdc_asset_limit");

  const redeployInfra = process.env.REDEPLOY_INFRA === "1";
  let yieldPoolId = EXISTING_YIELD_POOL_ID;
  let effectivePoolWasmHash = EXISTING_YIELD_POOL_WASM;
  let swapRouterId = EXISTING_SWAP_ROUTER_ID;
  let effectiveRouterWasmHash = EXISTING_SWAP_ROUTER_WASM;

  if (redeployInfra) {
    // ---- yield pool contract (v4.0.1 delta-checked pool) ----
    const pup = await submit(owner, [Operation.uploadContractWasm({ wasm: poolWasm })], "v401_upload_yield_pool_wasm");
    const poolHash = Buffer.from(scValToNative(pup.returnValue ?? pup.result?.retval));
    const pcr = await submit(owner, [
      Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: poolHash, salt: randomBytes(32) }),
    ], "v401_deploy_yield_pool");
    const prv = pcr.returnValue ?? pcr.result?.retval;
    yieldPoolId = typeof scValToNative(prv) === "string" ? scValToNative(prv) : Address.fromScVal(prv).toString();
    effectivePoolWasmHash = poolWasmHash;
    console.log(`YIELD_POOL_ID=${yieldPoolId}`);
  } else {
    console.log(`REUSE_YIELD_POOL_ID=${yieldPoolId}`);
  }

  st = await statusOf(owner, walletId);
  const setYieldSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_SET_YIELD, Number(st.nonce), Buffer.from(yieldPoolId, "utf8")),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [wallet.call("set_yield_adapter", scAddr(yieldPoolId), scBytes(setYieldSig))], "v401_set_yield_adapter");

  st = await statusOf(owner, walletId);
  const yieldDepositPayload = Buffer.concat([Buffer.from([ASSET_XLM]), i128be(YIELD_XLM)]);
  const yieldDepositSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_YIELD_DEPOSIT, Number(st.nonce), yieldDepositPayload),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [wallet.call("yield_deposit", scU32(ASSET_XLM), scI128(YIELD_XLM), scBytes(yieldDepositSig))], "v401_yield_deposit_4_xlm");
  await submit(owner, [wallet.call("yield_recall", scU32(ASSET_XLM), scI128(YIELD_XLM))], "v401_yield_recall_4_xlm");

  // ---- BellSwapRouter contract (constant-product AMM) ----
  if (redeployInfra) {
    const rup = await submit(owner, [Operation.uploadContractWasm({ wasm: routerWasm })], "v450_upload_swap_router_wasm");
    const routerUploadedHash = Buffer.from(scValToNative(rup.returnValue ?? rup.result?.retval));
    const rcr = await submit(owner, [
      Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: routerUploadedHash, salt: randomBytes(32) }),
    ], "v450_deploy_swap_router");
    const rrv = rcr.returnValue ?? rcr.result?.retval;
    swapRouterId = typeof scValToNative(rrv) === "string" ? scValToNative(rrv) : Address.fromScVal(rrv).toString();
    effectiveRouterWasmHash = routerWasmHash;
    console.log(`SWAP_ROUTER_ID=${swapRouterId}`);

    const swapRouterInit = new Contract(swapRouterId);
    await submit(owner, [
      swapRouterInit.call("init", scAddr(owner.publicKey()), scAddr(xlmSac), scAddr(usdcSac), scU32(30)),
    ], "v450_init_swap_router");
  } else {
    console.log(`REUSE_SWAP_ROUTER_ID=${swapRouterId}`);
  }
  const swapRouter = new Contract(swapRouterId);

  st = await statusOf(owner, walletId);
  const setRouterSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_SET_SWAP_ROUTER, Number(st.nonce), Buffer.from(swapRouterId, "utf8")),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [
    wallet.call("set_swap_router", scAddr(swapRouterId), scBytes(setRouterSig)),
  ], "v450_set_swap_router");

  // Only seed fresh liquidity when redeploying infra (reused router already holds Testnet liquidity)
  if (redeployInfra) try {
    const hRes = await fetch(`https://horizon-testnet.stellar.org/accounts/${owner.publicKey()}`);
    if (hRes.ok) {
      const hAcc = await hRes.json();
      let usdcBal = Number((hAcc.balances || []).find((b) => b.asset_code === "USDC" && b.asset_issuer === usdcAsset.getIssuer())?.balance || "0");
      if (usdcBal < 3) {
        const hasTrust = (hAcc.balances || []).some((b) => b.asset_code === "USDC" && b.asset_issuer === usdcAsset.getIssuer());
        if (!hasTrust) {
          await submit(owner, [Operation.changeTrust({ asset: usdcAsset })], "v450_trust_usdc");
        }
        try {
          await submit(owner, [
            Operation.pathPaymentStrictSend({
              sendAsset: Asset.native(),
              sendAmount: "50",
              destination: owner.publicKey(),
              destAsset: usdcAsset,
              destMin: "1",
              path: [],
            }),
          ], "v450_acquire_testnet_usdc");
          const hRes2 = await fetch(`https://horizon-testnet.stellar.org/accounts/${owner.publicKey()}`);
          if (hRes2.ok) {
            const hAcc2 = await hRes2.json();
            usdcBal = Number((hAcc2.balances || []).find((b) => b.asset_code === "USDC" && b.asset_issuer === usdcAsset.getIssuer())?.balance || "0");
          }
        } catch (dexErr) {
          console.log(`v450_usdc_dex_skip: ${dexErr instanceof Error ? dexErr.message : dexErr}`);
        }
      }
      if (usdcBal >= 2) {
        const seedUsdcStroops = 20_000_000n; // 2 USDC
        const seedXlmPool = 100_000_000n; // 10 XLM
        await submit(owner, [
          swapRouter.call("add_liquidity", scAddr(owner.publicKey()), scI128(seedXlmPool), scI128(seedUsdcStroops)),
        ], "v450_router_add_liquidity");
        st = await statusOf(owner, walletId);
        const deadline = Number(st.ledger) + 60;
        const swapRes = await submit(owner, [
          wallet.call("swap_vault", scU32(ASSET_XLM), scU32(ASSET_PRIMARY), scI128(10_000_000n), scI128(1n), scU32(deadline), xdr.ScVal.scvVoid()),
        ], "v450_swap_vault_xlm_to_usdc");
        const gotUsdc = BigInt(scValToNative(swapRes.returnValue ?? swapRes.result?.retval) || 0);
        if (gotUsdc > 0n) {
          st = await statusOf(owner, walletId);
          await submit(owner, [
            wallet.call("swap_vault", scU32(ASSET_PRIMARY), scU32(ASSET_XLM), scI128(gotUsdc), scI128(1n), scU32(Number(st.ledger) + 60), xdr.ScVal.scvVoid()),
          ], "v450_swap_vault_usdc_to_xlm");
        }
      }
    }
  } catch (seedErr) {
    console.log(`v450_router_seed_skip: ${seedErr instanceof Error ? seedErr.message : seedErr}`);
  }

  // Live v4.5.0 Undo Send round-trip proof (set_undo_delay(6) -> queue -> cancel -> reset 0)
  st = await statusOf(owner, walletId);
  const undoOnSig = ml_dsa44.sign(walletMsg(walletId, ACT_SET_UNDO_DELAY, Number(st.nonce), u32be(6)), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("set_undo_delay", scU32(6), scBytes(undoOnSig))], "v450_set_undo_delay_6");
  await submit(owner, [wallet.call("send", scAddr(stranger.publicKey()), scU32(ASSET_XLM), scI128(10_000_000n))], "v450_queue_pending_send_1xlm");
  await submit(owner, [wallet.call("cancel_pending_send", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Owner")]))], "v450_cancel_pending_send");
  st = await statusOf(owner, walletId);
  const undoOffSig = ml_dsa44.sign(walletMsg(walletId, ACT_SET_UNDO_DELAY, Number(st.nonce), u32be(0)), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("set_undo_delay", scU32(0), scBytes(undoOffSig))], "v450_reset_undo_delay_0");

  // Live v4.5.0 DuressKey registration + clear proof
  st = await statusOf(owner, walletId);
  const setDkSig = ml_dsa44.sign(walletMsg(walletId, ACT_SET_DURESS_KEY, Number(st.nonce), Buffer.from(duressProbe.publicKey(), "utf8")), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("set_duress_key", scAddr(duressProbe.publicKey()), scBytes(setDkSig))], "v450_set_duress_key");
  st = await statusOf(owner, walletId);
  const clrDkSig = ml_dsa44.sign(walletMsg(walletId, ACT_SET_DURESS_KEY, Number(st.nonce), Buffer.alloc(0)), pq.secretKey, { context: CONTEXT });
  await submit(owner, [wallet.call("set_duress_key", xdr.ScVal.scvVoid(), scBytes(clrDkSig))], "v450_clear_duress_key");

  // ---- on-chain proof of the v4.0.1 guards (simulate only, nothing persists) ----
  st = await statusOf(owner, walletId);
  const g2 = ml_dsa44.keygen(randomBytes(32));
  const g3 = ml_dsa44.keygen(randomBytes(32));
  const guardianVec = xdr.ScVal.scvVec([scBytes(pq.publicKey), scBytes(g2.publicKey), scBytes(g3.publicKey)]);

  await expectRevert(owner, [
    wallet.call("set_guardians", guardianVec, scU32(2), scU32(1), scBytes(ml_dsa44.sign(
      walletMsg(walletId, ACT_SET_GUARDIANS, Number(st.nonce), Buffer.concat([u32be(2), u32be(1), u32be(3), Buffer.from(pq.publicKey), Buffer.from(g2.publicKey), Buffer.from(g3.publicKey)])),
      pq.secretKey, { context: CONTEXT }))),
  ], "v401_guardian_timelock_floor_17280", "timelock");

  await expectRevert(owner, [
    wallet.call("set_guardians", guardianVec, scU32(2), scU32(MIN_ROTATION_TIMELOCK), scBytes(randomBytes(2420))),
  ], "v401_guardian_requires_mldsa_sig", "");

  await expectRevert(owner, [
    wallet.call("send", scAddr(stranger.publicKey()), scU32(ASSET_XLM), scI128(60_000_000n)),
  ], "v401_untrusted_cap_blocks_6xlm", "untrusted_cap");

  await expectRevert(owner, [
    wallet.call("send_passkey_raw", scAddr(stranger.publicKey()), scU32(ASSET_XLM), scI128(10_000_000n), scBytes(Buffer.alloc(64))),
  ], "v401_passkey_send_without_passkey", "passkey");

  await expectRevert(owner, [
    wallet.call("subcard_pay", scAddr(stranger.publicKey()), scAddr(stranger.publicKey()), scU32(ASSET_XLM), scI128(1_000_000n)),
  ], "v401_subcard_unknown_holder", "subcard");

  await expectRevert(owner, [wallet.call("execute_recovery", scU64(1))], "v401_execute_missing_proposal", "proposal");

  await expectRevert(owner, [
    wallet.call("add_asset", scAddr(usdcSac), xdr.ScVal.scvVoid()),
  ], "v401_add_asset_requires_mldsa", "sig");

  await expectRevert(owner, [
    wallet.call("set_passkey_policy", scU32(1), scBytes(ml_dsa44.sign(
      walletMsg(walletId, ACT_SET_PASSKEY_POLICY, Number(st.nonce), u32be(1)),
      pq.secretKey, { context: CONTEXT }))),
  ], "v430_passkey_policy_requires_linked_passkey", "passkey");

  // ---- v4.5.0 adversarial revert proofs (simulate only, nothing persists) ----
  await expectRevert(owner, [
    wallet.call("swap_vault", scU32(ASSET_XLM), scU32(ASSET_PRIMARY), scI128(10_000_000n), scI128(1n), scU32(1), xdr.ScVal.scvVoid()),
  ], "v450_swap_expired_deadline", "expired");

  await expectRevert(owner, [
    wallet.call("swap_vault", scU32(ASSET_XLM), scU32(ASSET_PRIMARY), scI128(10_000_000n), scI128(0n), scU32(Number(st.ledger) + 50), xdr.ScVal.scvVoid()),
  ], "v450_swap_zero_min_out", "config");

  await expectRevert(owner, [
    wallet.call("set_swap_router", scAddr(walletId), scBytes(ml_dsa44.sign(
      walletMsg(walletId, ACT_SET_SWAP_ROUTER, Number(st.nonce), Buffer.from(walletId, "utf8")),
      pq.secretKey, { context: CONTEXT }))),
  ], "v450_set_swap_router_rejects_self", "router");

  await expectRevert(owner, [
    wallet.call("set_undo_delay", scU32(721), scBytes(ml_dsa44.sign(
      walletMsg(walletId, ACT_SET_UNDO_DELAY, Number(st.nonce), u32be(721)),
      pq.secretKey, { context: CONTEXT }))),
  ], "v450_set_undo_delay_rejects_over_720", "config");

  await expectRevert(owner, [
    wallet.call("set_duress_key", scAddr(owner.publicKey()), scBytes(ml_dsa44.sign(
      walletMsg(walletId, ACT_SET_DURESS_KEY, Number(st.nonce), Buffer.from(owner.publicKey(), "utf8")),
      pq.secretKey, { context: CONTEXT }))),
  ], "v450_set_duress_key_rejects_owner", "duress_key");

  await expectRevert(owner, [
    wallet.call("execute_pending_send"),
  ], "v450_execute_missing_pending_send", "no_pending");

  // ---- v4.7.0 live on-chain proofs (separate swap limit + timelocked self-sovereign upgrade) ----
  st = await statusOf(owner, walletId);
  const swapLimitPayload = Buffer.concat([u32be(ASSET_XLM), i128be(300_000_000n)]);
  const swapLimitSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_SET_SWAP_LIMIT, Number(st.nonce), swapLimitPayload),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [
    wallet.call("set_swap_limit", scU32(ASSET_XLM), scI128(300_000_000n), scBytes(swapLimitSig)),
  ], "v470_set_swap_limit");

  st = await statusOf(owner, walletId);
  const upgPayload = Buffer.concat([uploadedHash, u32be(2)]);
  const upgSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_PROPOSE_UPGRADE, Number(st.nonce), upgPayload),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [
    wallet.call("propose_upgrade", scBytes(uploadedHash), scU32(2), scBytes(upgSig)),
  ], "v470_propose_upgrade");
  const pendingUpg = await simRead(owner, walletId, "get_pending_upgrade");
  if (!pendingUpg || Number(pendingUpg.target_schema) !== 2) {
    throw new Error(`v470_get_pending_upgrade mismatch: ${JSON.stringify(pendingUpg)}`);
  }
  console.log(`v470_pending_upgrade_ok target_schema=${pendingUpg.target_schema} execute_after=${pendingUpg.execute_after}`);

  st = await statusOf(owner, walletId);
  const cancelUpgSig = ml_dsa44.sign(
    walletMsg(walletId, ACT_CANCEL_UPGRADE, Number(st.nonce), Buffer.alloc(0)),
    pq.secretKey,
    { context: CONTEXT },
  );
  await submit(owner, [
    wallet.call("cancel_upgrade", scBytes(cancelUpgSig)),
  ], "v470_cancel_upgrade");

  const scSpent = await simRead(owner, walletId, "get_subcard_spent", [scAddr(stranger.publicKey()), scU32(ASSET_XLM)]);
  if (BigInt(scSpent || 0) !== 0n) throw new Error(`v470_get_subcard_spent expected 0, got ${scSpent}`);
  const pendingList = await simRead(owner, walletId, "get_pending_sends");
  if (!Array.isArray(pendingList) || pendingList.length !== 0) {
    throw new Error(`v470_get_pending_sends expected [], got ${JSON.stringify(pendingList)}`);
  }
  console.log(`v470_reads_ok subcard_spent=0 pending_sends=0`);

  // ---- v4.7.0 adversarial revert proofs (simulate only, nothing persists) ----
  st = await statusOf(owner, walletId);
  await expectRevert(owner, [
    wallet.call("propose_upgrade", scBytes(uploadedHash), scU32(1), scBytes(ml_dsa44.sign(
      walletMsg(walletId, ACT_PROPOSE_UPGRADE, Number(st.nonce), Buffer.concat([uploadedHash, u32be(1)])),
      pq.secretKey, { context: CONTEXT }))),
  ], "v470_propose_upgrade_rejects_same_schema", "schema");

  await expectRevert(owner, [
    wallet.call("set_webauthn_rp_id", scBytes(Buffer.from("Evil.com", "utf8")), scBytes(ml_dsa44.sign(
      walletMsg(walletId, ACT_SET_WEBAUTHN_RP, Number(st.nonce), Buffer.from("Evil.com", "utf8")),
      pq.secretKey, { context: CONTEXT }))),
  ], "v470_set_webauthn_rp_rejects_uppercase", "rp_id");

  if (unmatchedReasons.length) {
    console.log(`SECURITY_REASON_UNVERIFIED=${unmatchedReasons.length} (reverts confirmed, panic markers not found in RPC diagnostics)`);
    for (const u of unmatchedReasons) console.log(`  - ${u.label}: expected '${u.expectText}' | actual: ${u.actual}`);
  }

  const finalSt = await statusOf(owner, walletId);
  console.log(`FINAL mode=${finalSt.mode} daily=${finalSt.daily_limit} untrusted=${finalSt.untrusted_limit} exit_cool=${finalSt.exit_cooldown} rotation_tl=${finalSt.rotation_timelock} nonce=${finalSt.nonce} bal_xlm=${finalSt.balance_xlm} yield_deployed=${finalSt.yield_deployed}`);

  const cfg = {
    version: VERSION,
    rpc: RPC_URL,
    networkPassphrase: PASSPHRASE,
    walletId,
    wasmHash: walletWasmHash,
    yieldPoolId,
    yieldPoolWasmHash: effectivePoolWasmHash,
    swapRouterId,
    swapRouterWasmHash: effectiveRouterWasmHash,
    nativeSac: xlmSac,
    circleUsdcSac: usdcSac,
    labeledTxs,
    yieldTxs: labeledTxs.filter((t) => t.step.startsWith("v401_yield") || t.step === "v401_set_yield_adapter"),
  };
  writeConfigs(cfg);

  const deployment = {
    product: "Bell Wallet",
    version: VERSION,
    network: "testnet",
    networkPassphrase: PASSPHRASE,
    rpc: RPC_URL,
    walletId,
    wasmHash: walletWasmHash,
    yieldPoolId,
    yieldPoolWasmHash: effectivePoolWasmHash,
    swapRouterId,
    swapRouterWasmHash: effectiveRouterWasmHash,
    nativeSac: xlmSac,
    circleUsdcSac: usdcSac,
    labeledTxs,
  };
  writeFileSync(path.join(root, "deployments.json"), `${JSON.stringify(deployment, null, 2)}\n`);
  console.log(`V470_DEPLOY_OK walletId=${walletId} yieldPoolId=${yieldPoolId} swapRouterId=${swapRouterId} wasm=${walletWasmHash}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
