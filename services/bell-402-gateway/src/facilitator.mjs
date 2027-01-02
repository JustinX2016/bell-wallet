// Bell 402 Gateway - x402 V2 Facilitator (/supported, /verify, /settle)

import { Networks, StrKey, TransactionBuilder, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import {
  ADDRESS_RE,
  CONTRACT_ID_RE,
  DEFAULT_ESCROW_ID,
  DEFAULT_MAINNET_RPC,
  DEFAULT_TESTNET_RPC,
  DEFAULT_TESTNET_USDC_SAC,
  TX_HASH_RE,
  extractPaidStroopsFromTx,
  normalizeX402Network,
  parsePositiveStroops,
  resolveTokenSac,
  toCaip2Network,
} from "bell-agent-mcp/soroban-subcard";

const VAULT_OS_MODULES = {
  agentEscrow: DEFAULT_ESCROW_ID,
  gasSponsor: "CA55LJQZGXMOMSTHLJPRSW3O6SE72ER7JNYOOSHYCRTEFPMJJMFSYXLB",
  moneyPipes: "CBHFVOSYJG7S5JYYNAR2CMSKVCQB6Y5LRBQ4TIFRXTRGP5VY522ZOTVQ",
  velocityGuard: "CAGYREVM2EFUEKGYQKZME2LRLK42JDXNDAQREAKK7QUB4RI4ZL42OVDI",
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function extractSimulationContractEvents(sim) {
  const out = [];
  if (Array.isArray(sim?.events)) {
    for (const evt of sim.events) {
      if (!evt) continue;
      if (typeof evt === "string") {
        try {
          const de = xdr.DiagnosticEvent.fromXDR(evt, "base64");
          if (de.inSuccessfulContractCall !== false && de.event) out.push(de.event);
        } catch {}
      } else if (evt.event) {
        if (evt.inSuccessfulContractCall !== false) out.push(evt.event);
      } else if (evt.type) {
        out.push(evt);
      }
    }
  } else if (Array.isArray(sim?.events?.contractEventsXdr)) {
    for (const group of sim.events.contractEventsXdr) {
      if (Array.isArray(group)) out.push(...group);
      else if (group) out.push(group);
    }
  }
  return out;
}

function extractDirectSacTransferOps(parsedTx, payTo, expectedSac) {
  if (!expectedSac) return 0n;
  const inner = parsedTx?.innerTransaction || parsedTx;
  let sum = 0n;
  for (const op of inner?.operations || []) {
    try {
      if (op.type !== "invokeHostFunction") continue;
      const inv = op.func?.invokeContract ?? (typeof op.func?.value === "function" ? op.func.value() : null);
      if (!inv) continue;
      const rawAddr = inv.contractAddress;
      const cidBuf = rawAddr?.contractId ?? (typeof rawAddr?.value === "function" ? rawAddr.value() : null);
      if (!cidBuf) continue;
      const cid = StrKey.encodeContract(Buffer.from(cidBuf));
      if (cid !== expectedSac) continue;
      const fnName = Buffer.isBuffer(inv.functionName) || inv.functionName instanceof Uint8Array
        ? Buffer.from(inv.functionName).toString("utf8")
        : String(inv.functionName || "");
      if (fnName !== "transfer") continue;
      const args = inv.args || [];
      if (args.length < 3) continue;
      const fromAddr = String(scValToNative(args[0]));
      const toAddr = String(scValToNative(args[1]));
      const rawAmt = scValToNative(args[2]);
      const amt = typeof rawAmt === "bigint" ? rawAmt : 0n;
      if (toAddr === payTo && fromAddr !== payTo && amt > 0n) {
        sum += amt;
      }
    } catch {}
  }
  return sum;
}

export function createFacilitator({
  store,
  rpcServers = {},
  pollIntervalMs = 1000,
  maxPollAttempts = 30,
} = {}) {
  const getRpc = (net) => {
    const isMain = normalizeX402Network(net) === "mainnet";
    if (isMain) return rpcServers.mainnet || new rpc.Server(process.env.BELL_MAINNET_RPC_URL || DEFAULT_MAINNET_RPC);
    return rpcServers.testnet || new rpc.Server(process.env.BELL_RPC_URL || DEFAULT_TESTNET_RPC);
  };

  function getSupported() {
    return {
      ok: true,
      x402Version: 2,
      kinds: [
        { x402Version: 2, scheme: "exact", network: "stellar:testnet" },
        { x402Version: 2, scheme: "stellar-subcard-x402", network: "stellar:testnet" },
        { x402Version: 2, scheme: "stellar-atp-escrow-x402", network: "stellar:testnet" },
        { x402Version: 2, scheme: "exact", network: "stellar:pubnet" },
        { x402Version: 2, scheme: "stellar-subcard-x402", network: "stellar:pubnet" },
      ],
      assets: {
        "stellar:testnet": {
          XLM: resolveTokenSac("XLM", Networks.TESTNET),
          USDC: DEFAULT_TESTNET_USDC_SAC,
        },
        "stellar:pubnet": {
          XLM: resolveTokenSac("XLM", Networks.PUBLIC),
          USDC: resolveTokenSac("USDC", Networks.PUBLIC),
        },
      },
      vaultOs: VAULT_OS_MODULES,
    };
  }

  function validateCommonParams(body, passphrase) {
    const payTo = String(body.payTo || "").trim();
    if (!ADDRESS_RE.test(payTo)) {
      return { ok: false, reason: "Valid Stellar payTo address (G... or C...) is required" };
    }
    let requiredStroops;
    try {
      requiredStroops = parsePositiveStroops(body.requiredStroops ?? body.amountStroops, "requiredStroops");
    } catch {
      return { ok: false, reason: "Positive integer requiredStroops is required" };
    }
    const asset = String(body.asset || "XLM").trim().toUpperCase();
    const explicitSac = body.assetContractId ? String(body.assetContractId).trim() : "";
    if (explicitSac && !CONTRACT_ID_RE.test(explicitSac)) {
      return { ok: false, reason: "assetContractId must be a valid Soroban C... contract ID" };
    }
    const assetContractId = explicitSac || resolveTokenSac(asset, passphrase);
    if (!assetContractId) {
      return { ok: false, reason: `assetContractId is required for asset "${asset}"` };
    }
    const maxAgeLedgers = body.maxAgeLedgers === undefined ? 120 : Number(body.maxAgeLedgers);
    if (!Number.isFinite(maxAgeLedgers) || maxAgeLedgers < 0) {
      return { ok: false, reason: "maxAgeLedgers must be a non-negative number" };
    }
    return { ok: true, payTo, requiredStroops, asset, assetContractId, maxAgeLedgers };
  }

  async function checkLedgerRecency(rpcServer, tx, maxAgeLedgers) {
    if (maxAgeLedgers <= 0 || !tx?.ledger) return { ok: true, latestLedger: null };
    let latestSeq = Number(tx.latestLedger || 0);
    if (!latestSeq && typeof rpcServer.getLatestLedger === "function") {
      const latest = await rpcServer.getLatestLedger();
      latestSeq = Number(latest?.sequence || 0);
    }
    if (latestSeq > 0 && latestSeq - Number(tx.ledger) > maxAgeLedgers) {
      return {
        ok: false,
        latestLedger: latestSeq,
        reason: `Transaction ledger ${tx.ledger} is too old (latestLedger=${latestSeq}, maxAgeLedgers=${maxAgeLedgers})`,
      };
    }
    return { ok: true, latestLedger: latestSeq || null };
  }

  async function verify(body = {}) {
    const net = normalizeX402Network(body.network || "testnet") || "testnet";
    const passphrase = net === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
    const rpcServer = getRpc(net);
    const txHash = String(body.txHash || "").trim().toLowerCase();

    const params = validateCommonParams(body, passphrase);
    if (!params.ok) {
      return { status: 400, body: { ok: false, isValid: false, invalidReason: params.reason } };
    }
    const { payTo, requiredStroops, asset, assetContractId, maxAgeLedgers } = params;

    if (body.transactionXdr) {
      let parsedTx;
      try {
        parsedTx = TransactionBuilder.fromXDR(String(body.transactionXdr), passphrase);
      } catch (err) {
        return { status: 400, body: { ok: false, isValid: false, invalidReason: err?.message || "Invalid transactionXdr" } };
      }
      const computedHash = parsedTx.hash().toString("hex").toLowerCase();
      if (store.hasRedeemedTx(computedHash)) {
        return {
          status: 409,
          body: { ok: false, isValid: false, txHash: computedHash, invalidReason: "Transaction already redeemed (anti-replay)" },
        };
      }

      try {
        const inner = parsedTx.innerTransaction || parsedTx;
        const hasSorobanOp = Array.isArray(inner.operations) && inner.operations.some((op) => op.type === "invokeHostFunction");
        let sim = null;
        if (hasSorobanOp || typeof rpcServer.simulateTransaction === "function") {
          sim = await rpcServer.simulateTransaction(parsedTx);
          if (sim && rpc.Api.isSimulationError(sim)) {
            return { status: 402, body: { ok: false, isValid: false, txHash: computedHash, invalidReason: `Simulation failed: ${sim.error}` } };
          }
        }
        const simEvents = extractSimulationContractEvents(sim);
        const extracted = extractPaidStroopsFromTx(
          {
            envelopeXdr: String(body.transactionXdr),
            events: { contractEventsXdr: [simEvents] },
          },
          payTo,
          { asset, assetContractId, networkPassphrase: passphrase },
        );
        // Only fall back to direct SAC.transfer operation inspection when a unit-test mock omitted `sim.events`.
        const totalPaid =
          extracted.totalPaid > 0n
            ? extracted.totalPaid
            : sim?.events === undefined
              ? extractDirectSacTransferOps(parsedTx, payTo, assetContractId)
              : 0n;
        const ok = totalPaid >= requiredStroops;
        return {
          status: ok ? 200 : 402,
          body: {
            ok,
            isValid: ok,
            txHash: computedHash,
            network: toCaip2Network(net),
            paidStroops: totalPaid.toString(),
            requiredStroops: requiredStroops.toString(),
            subcardVerified: extracted.hasSubcardEvent,
            subcardMeta: extracted.subcardMeta || null,
            minResourceFee: sim?.minResourceFee || "0",
            ...(ok
              ? { note: "Signed transaction XDR simulated and payment verified. Call /402/settle to broadcast." }
              : { invalidReason: `Paid ${totalPaid.toString()} < required ${requiredStroops.toString()} to ${payTo}` }),
          },
        };
      } catch (err) {
        return { status: 502, body: { ok: false, isValid: false, invalidReason: err?.message || "Simulation RPC error" } };
      }
    }

    if (!TX_HASH_RE.test(txHash)) {
      return { status: 400, body: { ok: false, isValid: false, invalidReason: "Provide valid 64-hex txHash or transactionXdr" } };
    }
    if (store.hasRedeemedTx(txHash)) {
      return { status: 409, body: { ok: false, isValid: false, invalidReason: "Transaction already redeemed (anti-replay)" } };
    }

    try {
      const tx = await rpcServer.getTransaction(txHash);
      if (!tx || tx.status !== "SUCCESS") {
        return { status: 402, body: { ok: false, isValid: false, invalidReason: `Transaction status=${tx?.status || "NOT_FOUND"}` } };
      }
      const parsed = extractPaidStroopsFromTx(tx, payTo, { asset, assetContractId, networkPassphrase: passphrase });
      if (parsed.totalPaid < requiredStroops) {
        return {
          status: 402,
          body: {
            ok: false,
            isValid: false,
            txHash,
            network: toCaip2Network(net),
            ledger: tx.ledger ?? null,
            paidStroops: parsed.totalPaid.toString(),
            requiredStroops: requiredStroops.toString(),
            subcardPaidStroops: parsed.subcardPaidStroops.toString(),
            subcardVerified: parsed.hasSubcardEvent,
            subcardMeta: parsed.subcardMeta || null,
            invalidReason: `Paid ${parsed.totalPaid.toString()} < required ${requiredStroops.toString()}`,
          },
        };
      }
      const recency = await checkLedgerRecency(rpcServer, tx, maxAgeLedgers);
      if (!recency.ok) {
        return {
          status: 402,
          body: {
            ok: false,
            isValid: false,
            txHash,
            network: toCaip2Network(net),
            ledger: tx.ledger ?? null,
            latestLedger: recency.latestLedger,
            paidStroops: parsed.totalPaid.toString(),
            requiredStroops: requiredStroops.toString(),
            invalidReason: recency.reason,
          },
        };
      }
      return {
        status: 200,
        body: {
          ok: true,
          isValid: true,
          txHash,
          network: toCaip2Network(net),
          ledger: tx.ledger ?? null,
          paidStroops: parsed.totalPaid.toString(),
          requiredStroops: requiredStroops.toString(),
          subcardPaidStroops: parsed.subcardPaidStroops.toString(),
          subcardVerified: parsed.hasSubcardEvent,
          subcardMeta: parsed.subcardMeta || null,
        },
      };
    } catch (err) {
      return { status: 502, body: { ok: false, isValid: false, invalidReason: err?.message || "RPC error" } };
    }
  }

  async function settle(body = {}) {
    const net = normalizeX402Network(body.network || "testnet") || "testnet";
    const passphrase = net === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
    const rpcServer = getRpc(net);

    const params = validateCommonParams(body, passphrase);
    if (!params.ok) {
      return {
        status: 400,
        body: { ok: false, isValid: false, success: false, error: params.reason, invalidReason: params.reason },
      };
    }
    const { payTo, requiredStroops, asset, assetContractId, maxAgeLedgers } = params;

    if (body.transactionXdr) {
      let txObj;
      try {
        txObj = TransactionBuilder.fromXDR(String(body.transactionXdr), passphrase);
      } catch (err) {
        return {
          status: 400,
          body: { ok: false, isValid: false, success: false, error: err?.message || "Invalid transactionXdr" },
        };
      }
      const preHash = txObj.hash().toString("hex").toLowerCase();
      if (store.hasRedeemedTx(preHash)) {
        return {
          status: 409,
          body: { ok: false, isValid: false, success: false, txHash: preHash, error: "Transaction already settled (anti-replay)" },
        };
      }

      let sent;
      try {
        sent = await rpcServer.sendTransaction(txObj);
        for (let r = 0; r < 3 && sent?.status === "TRY_AGAIN_LATER"; r += 1) {
          await sleep(pollIntervalMs);
          sent = await rpcServer.sendTransaction(txObj);
        }
      } catch (err) {
        return { status: 400, body: { ok: false, isValid: false, success: false, error: err?.message || "Broadcast failed" } };
      }

      if (!sent || sent.status === "ERROR" || sent.status === "DUPLICATE") {
        return {
          status: 400,
          body: { ok: false, isValid: false, success: false, error: `sendTransaction status=${sent?.status || "UNKNOWN"}` },
        };
      }

      const settledHash = String(sent.hash || preHash).trim().toLowerCase();
      if (!TX_HASH_RE.test(settledHash)) {
        return { status: 502, body: { ok: false, isValid: false, success: false, error: "RPC returned invalid transaction hash" } };
      }
      if (store.hasRedeemedTx(settledHash)) {
        return {
          status: 409,
          body: { ok: false, isValid: false, success: false, txHash: settledHash, error: "Transaction already settled (anti-replay)" },
        };
      }

      let confirmedTx = null;
      let lastStatus = "NOT_FOUND";
      try {
        for (let attempt = 0; attempt < Math.max(1, maxPollAttempts); attempt += 1) {
          if (attempt > 0 && pollIntervalMs > 0) {
            await sleep(pollIntervalMs);
          }
          const got = await rpcServer.getTransaction(settledHash);
          lastStatus = got?.status || "NOT_FOUND";
          if (lastStatus === "SUCCESS") {
            confirmedTx = got;
            break;
          }
          if (lastStatus === "FAILED") {
            return {
              status: 402,
              body: {
                ok: false,
                isValid: false,
                success: false,
                txHash: settledHash,
                status: "FAILED",
                error: "Transaction failed on-chain (status=FAILED)",
                invalidReason: "Transaction failed on-chain (status=FAILED)",
              },
            };
          }
        }
      } catch (err) {
        return {
          status: 502,
          body: { ok: false, isValid: false, success: false, txHash: settledHash, error: err?.message || "RPC confirmation error" },
        };
      }

      if (!confirmedTx) {
        return {
          status: 402,
          body: {
            ok: false,
            isValid: false,
            success: false,
            txHash: settledHash,
            status: lastStatus,
            error: `Transaction not confirmed (status=${lastStatus})`,
            invalidReason: `Transaction not confirmed (status=${lastStatus})`,
          },
        };
      }

      const txForExtract = confirmedTx.envelopeXdr
        ? confirmedTx
        : { ...confirmedTx, envelopeXdr: String(body.transactionXdr) };
      const parsed = extractPaidStroopsFromTx(txForExtract, payTo, {
        asset,
        assetContractId,
        networkPassphrase: passphrase,
      });

      if (parsed.totalPaid < requiredStroops) {
        return {
          status: 402,
          body: {
            ok: false,
            isValid: false,
            success: false,
            txHash: settledHash,
            network: toCaip2Network(net),
            ledger: confirmedTx.ledger ?? null,
            paidStroops: parsed.totalPaid.toString(),
            requiredStroops: requiredStroops.toString(),
            invalidReason: `Paid ${parsed.totalPaid.toString()} < required ${requiredStroops.toString()}`,
            error: `Paid ${parsed.totalPaid.toString()} < required ${requiredStroops.toString()}`,
          },
        };
      }

      try {
        const recency = await checkLedgerRecency(rpcServer, confirmedTx, maxAgeLedgers);
        if (!recency.ok) {
          return {
            status: 402,
            body: {
              ok: false,
              isValid: false,
              success: false,
              txHash: settledHash,
              network: toCaip2Network(net),
              ledger: confirmedTx.ledger ?? null,
              latestLedger: recency.latestLedger,
              error: recency.reason,
              invalidReason: recency.reason,
            },
          };
        }
      } catch (err) {
        return {
          status: 502,
          body: { ok: false, isValid: false, success: false, txHash: settledHash, error: err?.message || "Recency RPC error" },
        };
      }

      try {
        store.markRedeemedTx(settledHash, {
          source: "facilitator",
          payTo,
          asset,
          paidStroops: parsed.totalPaid.toString(),
          network: toCaip2Network(net),
        });
      } catch (err) {
        if (err?.code === "REPLAY") {
          return {
            status: 409,
            body: { ok: false, isValid: false, success: false, txHash: settledHash, error: "Transaction already settled (anti-replay)" },
          };
        }
        throw err;
      }

      return {
        status: 200,
        body: {
          ok: true,
          isValid: true,
          success: true,
          txHash: settledHash,
          network: toCaip2Network(net),
          status: "SUCCESS",
          ledger: confirmedTx.ledger ?? null,
          paidStroops: parsed.totalPaid.toString(),
          requiredStroops: requiredStroops.toString(),
          subcardPaidStroops: parsed.subcardPaidStroops.toString(),
          subcardVerified: parsed.hasSubcardEvent,
          subcardMeta: parsed.subcardMeta || null,
          settledAt: new Date().toISOString(),
        },
      };
    }

    const chk = await verify(body);
    if (!chk.body.isValid) {
      return { status: chk.status, body: { ...chk.body, success: false, error: chk.body.invalidReason || "Verification failed" } };
    }
    try {
      store.markRedeemedTx(chk.body.txHash, {
        source: "facilitator",
        payTo,
        asset,
        paidStroops: chk.body.paidStroops,
        network: chk.body.network,
      });
    } catch (err) {
      if (err?.code === "REPLAY") {
        return { status: 409, body: { ok: false, success: false, error: "Transaction already settled (anti-replay)" } };
      }
      throw err;
    }
    return {
      status: 200,
      body: {
        ...chk.body,
        success: true,
        settledAt: new Date().toISOString(),
      },
    };
  }

  return { getSupported, verify, settle };
}
