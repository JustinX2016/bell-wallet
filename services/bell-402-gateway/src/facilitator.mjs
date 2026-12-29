// Bell 402 Gateway - x402 V2 Facilitator (/supported, /verify, /settle)

import { Networks, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import {
  DEFAULT_ESCROW_ID,
  DEFAULT_MAINNET_RPC,
  DEFAULT_TESTNET_RPC,
  DEFAULT_TESTNET_USDC_SAC,
  TX_HASH_RE,
  extractPaidStroopsFromTx,
  normalizeX402Network,
  resolveTokenSac,
  toCaip2Network,
} from "bell-agent-mcp/soroban-subcard";

const VAULT_OS_MODULES = {
  agentEscrow: DEFAULT_ESCROW_ID,
  gasSponsor: "CA55LJQZGXMOMSTHLJPRSW3O6SE72ER7JNYOOSHYCRTEFPMJJMFSYXLB",
  moneyPipes: "CBHFVOSYJG7S5JYYNAR2CMSKVCQB6Y5LRBQ4TIFRXTRGP5VY522ZOTVQ",
  velocityGuard: "CAGYREVM2EFUEKGYQKZME2LRLK42JDXNDAQREAKK7QUB4RI4ZL42OVDI",
};

export function createFacilitator({ store, rpcServers = {} } = {}) {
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

  async function verify(body = {}) {
    const net = normalizeX402Network(body.network || "testnet") || "testnet";
    const passphrase = net === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
    const rpcServer = getRpc(net);
    const payTo = String(body.payTo || "").trim();
    const asset = String(body.asset || "XLM").toUpperCase();
    const assetContractId = body.assetContractId || resolveTokenSac(asset, passphrase);
    const requiredStroops = BigInt(body.requiredStroops || body.amountStroops || "0");
    const txHash = String(body.txHash || "").trim().toLowerCase();

    if (body.transactionXdr) {
      try {
        const parsed = TransactionBuilder.fromXDR(String(body.transactionXdr), passphrase);
        const sim = await rpcServer.simulateTransaction(parsed);
        if (rpc.Api.isSimulationError(sim)) {
          return { status: 402, body: { ok: false, isValid: false, invalidReason: `Simulation failed: ${sim.error}` } };
        }
        return {
          status: 200,
          body: {
            ok: true,
            isValid: true,
            network: toCaip2Network(net),
            minResourceFee: sim.minResourceFee || "0",
            note: "Signed transaction XDR simulated successfully. Call /402/settle to broadcast.",
          },
        };
      } catch (err) {
        return { status: 400, body: { ok: false, isValid: false, invalidReason: err?.message || "Invalid transactionXdr" } };
      }
    }

    if (!TX_HASH_RE.test(txHash)) {
      return { status: 400, body: { ok: false, isValid: false, invalidReason: "Provide valid 64-hex txHash or transactionXdr" } };
    }
    if (store.hasRedeemedTx(txHash)) {
      return { status: 409, body: { ok: false, isValid: false, invalidReason: "Transaction already redeemed (anti-replay)" } };
    }
    if (!payTo || requiredStroops <= 0n) {
      return { status: 400, body: { ok: false, isValid: false, invalidReason: "payTo and positive requiredStroops are required" } };
    }

    try {
      const tx = await rpcServer.getTransaction(txHash);
      if (!tx || tx.status !== "SUCCESS") {
        return { status: 402, body: { ok: false, isValid: false, invalidReason: `Transaction status=${tx?.status || "NOT_FOUND"}` } };
      }
      const parsed = extractPaidStroopsFromTx(tx, payTo, { asset, assetContractId, networkPassphrase: passphrase });
      const ok = parsed.totalPaid >= requiredStroops;
      return {
        status: ok ? 200 : 402,
        body: {
          ok,
          isValid: ok,
          txHash,
          network: toCaip2Network(net),
          ledger: tx.ledger ?? null,
          paidStroops: parsed.totalPaid.toString(),
          requiredStroops: requiredStroops.toString(),
          subcardVerified: parsed.hasSubcardEvent,
          subcardMeta: parsed.subcardMeta || null,
          ...(ok ? {} : { invalidReason: `Paid ${parsed.totalPaid.toString()} < required ${requiredStroops.toString()}` }),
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

    if (body.transactionXdr) {
      try {
        const txObj = TransactionBuilder.fromXDR(String(body.transactionXdr), passphrase);
        const sent = await rpcServer.sendTransaction(txObj);
        if (sent.status === "ERROR" || sent.status === "DUPLICATE") {
          return { status: 400, body: { ok: false, success: false, error: `sendTransaction status=${sent.status}` } };
        }
        return {
          status: 200,
          body: {
            ok: true,
            success: true,
            txHash: sent.hash,
            network: toCaip2Network(net),
            status: sent.status,
            settledAt: new Date().toISOString(),
          },
        };
      } catch (err) {
        return { status: 400, body: { ok: false, success: false, error: err?.message || "Broadcast failed" } };
      }
    }

    const chk = await verify(body);
    if (!chk.body.isValid) {
      return { status: chk.status, body: { ...chk.body, success: false } };
    }
    try {
      store.markRedeemedTx(chk.body.txHash, { source: "facilitator", payTo: body.payTo, network: chk.body.network });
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
