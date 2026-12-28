// Seeds the live Testnet BellSwapRouter (XLM <-> Circle Testnet USDC) via Horizon Classic + Soroban RPC.
//
// Usage: node scripts/seed-swap-router.mjs
// Optional env overrides:
//   SEED_XLM_AMOUNT  (default: "100")  - XLM liquidity to deposit into BellSwapRouter
//   SEED_USDC_AMOUNT (default: "20")   - USDC liquidity to deposit into BellSwapRouter
//   STELLAR_DEPLOYER_SECRET            - optional deployer secret (never printed)
//
// Idempotent: exits cleanly if the router already has positive reserve_a and reserve_b.
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  Asset,
  Contract,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HORIZON_URL = "https://horizon-testnet.stellar.org";
const CIRCLE_USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const STROOPS = 10_000_000n;
const SOROBAN_FEE = "50000000";
const CLASSIC_BASE_FEE = "1000";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const scAddr = (a) => Address.fromString(a).toScVal();
const scI128 = (v) => {
  const n = BigInt(v);
  return xdr.ScVal.scvI128(new xdr.Int128Parts({
    hi: xdr.Int64.fromString((n >> 64n).toString()),
    lo: xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
};

function toStroops(amountStr) {
  const raw = String(amountStr).trim();
  if (!/^\d+(\.\d{1,7})?$/.test(raw)) throw new Error(`Invalid decimal amount: ${raw}`);
  const [whole, frac = ""] = raw.split(".");
  return BigInt(whole) * STROOPS + BigInt(frac.padEnd(7, "0"));
}

function formatStroops(v) {
  const n = BigInt(v);
  const sign = n < 0n ? "-" : "";
  const abs = n < 0n ? -n : n;
  const whole = abs / STROOPS;
  const frac = (abs % STROOPS).toString().padStart(7, "0");
  return `${sign}${whole}.${frac}`;
}

function loadDeployer() {
  if (process.env.STELLAR_DEPLOYER_SECRET) {
    return Keypair.fromSecret(process.env.STELLAR_DEPLOYER_SECRET.trim());
  }
  const p = path.join(os.homedir(), ".stellar-deployer", "deployer.json");
  if (existsSync(p)) {
    const d = JSON.parse(readFileSync(p, "utf8"));
    if (d.secret) return Keypair.fromSecret(String(d.secret).trim());
  }
  throw new Error("no deployer key (~/.stellar-deployer/deployer.json or STELLAR_DEPLOYER_SECRET)");
}

function getUsdcEntry(account, issuer) {
  return (account.balances || []).find(
    (b) => b.asset_code === "USDC" && b.asset_issuer === issuer,
  ) || null;
}

function getNativeBalance(account) {
  const entry = (account.balances || []).find((b) => b.asset_type === "native");
  return entry ? toStroops(entry.balance) : 0n;
}

function pathEntryToAsset(p) {
  if (p.asset_type === "native") return Asset.native();
  return new Asset(p.asset_code, p.asset_issuer);
}

async function simulateCall(server, sourceAcc, contractId, method, args, passphrase) {
  const tx = new TransactionBuilder(sourceAcc, {
    fee: "100000",
    networkPassphrase: passphrase,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(`${method} sim failed: ${sim.error}`);
  }
  return scValToNative(sim.result.retval);
}

async function submitSoroban(server, kp, ops, label, passphrase) {
  const acc = await server.getAccount(kp.publicKey());
  const built = new TransactionBuilder(acc, { fee: SOROBAN_FEE, networkPassphrase: passphrase });
  for (const op of ops) built.addOperation(op);
  const tx = built.setTimeout(180).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${label} sim failed: ${sim.error}`);
  const prep = rpc.assembleTransaction(tx, sim).build();
  prep.sign(kp);
  let sent = await server.sendTransaction(prep);
  for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) {
    await sleep(1200);
    sent = await server.sendTransaction(prep);
  }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") {
    throw new Error(`${label}: ${sent.status}`);
  }
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") {
      console.log(`tx [${label}] ${sent.hash}`);
      return sent.hash;
    }
    if (got.status === "FAILED") {
      throw new Error(`${label} failed on-chain (${sent.hash})`);
    }
  }
  throw new Error(`${label} timeout (${sent.hash})`);
}

async function submitClassic(horizon, kp, op, label, passphrase) {
  const acc = await horizon.loadAccount(kp.publicKey());
  const tx = new TransactionBuilder(acc, {
    fee: CLASSIC_BASE_FEE,
    networkPassphrase: passphrase,
  })
    .addOperation(op)
    .setTimeout(180)
    .build();
  tx.sign(kp);
  const res = await horizon.submitTransaction(tx);
  console.log(`tx [${label}] ${res.hash}`);
  return res.hash;
}

async function logQuotes(server, sourceAcc, routerId, nativeSac, usdcSac, passphrase) {
  const qXlmToUsdc = BigInt(await simulateCall(
    server,
    sourceAcc,
    routerId,
    "quote_exact_in",
    [scAddr(nativeSac), scAddr(usdcSac), scI128(10n * STROOPS)],
    passphrase,
  ));
  const qUsdcToXlm = BigInt(await simulateCall(
    server,
    sourceAcc,
    routerId,
    "quote_exact_in",
    [scAddr(usdcSac), scAddr(nativeSac), scI128(1n * STROOPS)],
    passphrase,
  ));
  console.log(`quote_10_xlm_to_usdc=${formatStroops(qXlmToUsdc)} USDC (${qXlmToUsdc.toString()} stroops)`);
  console.log(`quote_1_usdc_to_xlm=${formatStroops(qUsdcToXlm)} XLM (${qUsdcToXlm.toString()} stroops)`);
  return {
    quote10XlmToUsdcStroops: qXlmToUsdc.toString(),
    quote10XlmToUsdc: formatStroops(qXlmToUsdc),
    quote1UsdcToXlmStroops: qUsdcToXlm.toString(),
    quote1UsdcToXlm: formatStroops(qUsdcToXlm),
  };
}

async function main() {
  const deploymentsPath = path.join(root, "deployments.json");
  const deployments = JSON.parse(readFileSync(deploymentsPath, "utf8"));
  const { swapRouterId, walletId, nativeSac, circleUsdcSac } = deployments;
  const rpcUrl = deployments.rpc || "https://soroban-testnet.stellar.org";
  const passphrase = deployments.networkPassphrase || Networks.TESTNET;

  if (!swapRouterId || !nativeSac || !circleUsdcSac) {
    throw new Error("deployments.json missing swapRouterId, nativeSac, or circleUsdcSac");
  }

  const desiredXlmStr = process.env.SEED_XLM_AMOUNT || "100";
  const desiredUsdcStr = process.env.SEED_USDC_AMOUNT || "20";
  const desiredXlmStroops = toStroops(desiredXlmStr);
  const desiredUsdcStroops = toStroops(desiredUsdcStr);
  const minUsdcTarget = 15n * STROOPS;

  const deployer = loadDeployer();
  const adminPub = deployer.publicKey();
  const usdcAsset = new Asset("USDC", CIRCLE_USDC_ISSUER);

  const server = new rpc.Server(rpcUrl);
  const horizon = new Horizon.Server(HORIZON_URL);

  console.log(`router=${swapRouterId}`);
  console.log(`wallet=${walletId || "(none)"}`);
  console.log(`admin=${adminPub}`);
  console.log(`nativeSac=${nativeSac}`);
  console.log(`circleUsdcSac=${circleUsdcSac}`);

  const initSorobanAcc = await server.getAccount(adminPub);
  const currentReserves = await simulateCall(server, initSorobanAcc, swapRouterId, "reserves", [], passphrase);
  const curA = BigInt(currentReserves.reserve_a);
  const curB = BigInt(currentReserves.reserve_b);
  console.log(
    `reserves_before reserve_a=${curA.toString()} (${formatStroops(curA)} XLM) reserve_b=${curB.toString()} (${formatStroops(curB)} USDC) fee_bps=${currentReserves.fee_bps} swap_count=${currentReserves.swap_count}`,
  );

  if (curA > 0n && curB > 0n) {
    console.log("Router already seeded; skipping liquidity deposit.");
    const quotes = await logQuotes(server, initSorobanAcc, swapRouterId, nativeSac, circleUsdcSac, passphrase);
    console.log(JSON.stringify({ status: "already_seeded", swapRouterId, reserve_a: curA.toString(), reserve_b: curB.toString(), quotes }));
    return;
  }

  const txs = {};

  // Step 1: Check Circle Testnet USDC trustline & balance via Horizon Classic
  let hAcc = await horizon.loadAccount(adminPub);
  let usdcEntry = getUsdcEntry(hAcc, CIRCLE_USDC_ISSUER);
  let usdcBalStroops = usdcEntry ? toStroops(usdcEntry.balance) : 0n;
  console.log(`horizon_before xlm=${formatStroops(getNativeBalance(hAcc))} usdc_trustline=${Boolean(usdcEntry)} usdc=${formatStroops(usdcBalStroops)}`);

  if (!usdcEntry) {
    txs.changeTrust = await submitClassic(
      horizon,
      deployer,
      Operation.changeTrust({ asset: usdcAsset }),
      "change_trust_circle_usdc",
      passphrase,
    );
    hAcc = await horizon.loadAccount(adminPub);
    usdcEntry = getUsdcEntry(hAcc, CIRCLE_USDC_ISSUER);
    usdcBalStroops = usdcEntry ? toStroops(usdcEntry.balance) : 0n;
  }

  // Step 2: Acquire Circle Testnet USDC on Horizon Classic DEX if balance < 15 USDC
  if (usdcBalStroops < minUsdcTarget) {
    const neededStroops = desiredUsdcStroops > usdcBalStroops ? desiredUsdcStroops - usdcBalStroops : minUsdcTarget - usdcBalStroops;
    const candidateTargets = [];
    for (const v of [formatStroops(neededStroops), "20.0000000", "10.0000000", "5.0000000"]) {
      if (!candidateTargets.includes(v) && Number(v) >= 5) candidateTargets.push(v);
    }

    let chosenPath = null;
    for (const destAmount of candidateTargets) {
      const found = await horizon.strictReceivePaths([Asset.native()], usdcAsset, destAmount).call();
      if (found.records && found.records.length > 0) {
        chosenPath = [...found.records].sort((a, b) => Number(a.source_amount) - Number(b.source_amount))[0];
        console.log(
          `path_found dest=${chosenPath.destination_amount} USDC source=${chosenPath.source_amount} XLM hops=${(chosenPath.path || []).length}`,
        );
        break;
      }
    }

    if (!chosenPath) {
      const ob = await horizon.orderbook(Asset.native(), usdcAsset).limit(10).call();
      console.log(`orderbook_xlm_usdc_bids=${JSON.stringify(ob.bids.slice(0, 5))}`);
      console.log(`orderbook_xlm_usdc_asks=${JSON.stringify(ob.asks.slice(0, 5))}`);
      throw new Error("No Horizon Testnet strictReceive path found from XLM to Circle Testnet USDC");
    }

    const expectedSrc = Number(chosenPath.source_amount);
    const sendMax = (expectedSrc * 1.15).toFixed(7);
    const sendMaxStroops = toStroops(sendMax);
    const xlmBalStroops = getNativeBalance(hAcc);
    if (xlmBalStroops < sendMaxStroops + desiredXlmStroops + 10n * STROOPS) {
      throw new Error(
        `Insufficient XLM balance: have=${formatStroops(xlmBalStroops)} need>=${formatStroops(sendMaxStroops + desiredXlmStroops + 10n * STROOPS)}`,
      );
    }

    txs.pathPayment = await submitClassic(
      horizon,
      deployer,
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax,
        destination: adminPub,
        destAsset: usdcAsset,
        destAmount: chosenPath.destination_amount,
        path: (chosenPath.path || []).map(pathEntryToAsset),
      }),
      "path_payment_buy_usdc",
      passphrase,
    );

    hAcc = await horizon.loadAccount(adminPub);
    usdcEntry = getUsdcEntry(hAcc, CIRCLE_USDC_ISSUER);
    usdcBalStroops = usdcEntry ? toStroops(usdcEntry.balance) : 0n;
    console.log(`horizon_after_buy xlm=${formatStroops(getNativeBalance(hAcc))} usdc=${formatStroops(usdcBalStroops)}`);
  }

  if (usdcBalStroops < 5n * STROOPS) {
    throw new Error(`USDC balance too low to seed router: ${formatStroops(usdcBalStroops)} USDC`);
  }

  // Step 3: Seed BellSwapRouter via Soroban RPC add_liquidity
  const seedUsdcStroops = usdcBalStroops < desiredUsdcStroops ? usdcBalStroops : desiredUsdcStroops;
  const seedXlmStroops = desiredXlmStroops;
  console.log(`adding_liquidity xlm=${formatStroops(seedXlmStroops)} (${seedXlmStroops}) usdc=${formatStroops(seedUsdcStroops)} (${seedUsdcStroops})`);

  const swapRouter = new Contract(swapRouterId);
  txs.addLiquidity = await submitSoroban(
    server,
    deployer,
    [swapRouter.call("add_liquidity", scAddr(adminPub), scI128(seedXlmStroops), scI128(seedUsdcStroops))],
    "router_add_liquidity",
    passphrase,
  );

  // Step 4: Verify live reserves > 0 and live quotes in both directions
  const afterSorobanAcc = await server.getAccount(adminPub);
  const afterReserves = await simulateCall(server, afterSorobanAcc, swapRouterId, "reserves", [], passphrase);
  const afterA = BigInt(afterReserves.reserve_a);
  const afterB = BigInt(afterReserves.reserve_b);
  console.log(
    `reserves_after reserve_a=${afterA.toString()} (${formatStroops(afterA)} XLM) reserve_b=${afterB.toString()} (${formatStroops(afterB)} USDC) fee_bps=${afterReserves.fee_bps} swap_count=${afterReserves.swap_count}`,
  );
  if (afterA <= 0n || afterB <= 0n) {
    throw new Error(`Post-seed reserves invalid: reserve_a=${afterA} reserve_b=${afterB}`);
  }

  const quotes = await logQuotes(server, afterSorobanAcc, swapRouterId, nativeSac, circleUsdcSac, passphrase);
  console.log(`SEED_ROUTER_OK ${JSON.stringify({
    swapRouterId,
    walletId,
    reserve_a: afterA.toString(),
    reserve_a_xlm: formatStroops(afterA),
    reserve_b: afterB.toString(),
    reserve_b_usdc: formatStroops(afterB),
    fee_bps: Number(afterReserves.fee_bps),
    swap_count: Number(afterReserves.swap_count),
    txs,
    quotes,
  })}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
