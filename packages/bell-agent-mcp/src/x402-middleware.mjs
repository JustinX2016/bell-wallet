// Bell Agent Wallet — Reusable Merchant-Side HTTP 402 (x402) Middleware
// Compatible with Node `http.createServer` and Express / Connect (`(req, res, next)`).

import crypto from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Networks, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import {
  ADDRESS_RE,
  CONTRACT_ID_RE,
  DEFAULT_ESCROW_ID,
  DEFAULT_TESTNET_RPC,
  TX_HASH_RE,
  extractEscrowOpenedFromTx,
  extractPaidStroopsFromTx,
  parsePositiveStroops,
  resolveTokenSac,
  stroopsToDecimal,
  toCaip2Network,
} from "./soroban-subcard.mjs";

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.end(body);
}

function readHeader(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") return String(headers.get(name) || "");
  const lower = name.toLowerCase();
  const val = headers[lower] ?? headers[name];
  if (typeof val === "string") return val;
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower && typeof v === "string") return v;
  }
  return "";
}

/**
 * Extract full x402 payment proof from:
 *   1. `PAYMENT-SIGNATURE: <base64-json>` header (x402 V2)
 *   2. `X-Payment-Tx: <64-hex>` header (Bell Vault native)
 *   3. `X-PAYMENT: <base64-json | 64-hex>` header (x402 V1)
 *   4. `?tx=<64-hex>` query parameter (fallback)
 */
export function extractPaymentProof(req) {
  const paySig = readHeader(req?.headers, "payment-signature").trim();
  if (paySig) {
    try {
      const decoded = JSON.parse(Buffer.from(paySig, "base64").toString("utf8"));
      const p = decoded?.payload || decoded || {};
      const h = p.txHash || decoded?.txHash || "";
      return {
        version: 2,
        txHash: typeof h === "string" ? h.trim().toLowerCase() : "",
        invoiceId: p.invoiceId || decoded?.invoiceId || readHeader(req?.headers, "x-payment-invoice").trim() || "",
        escrowId: p.escrowId !== undefined ? String(p.escrowId) : "",
        authEntryXdr: typeof p.authEntryXdr === "string" ? p.authEntryXdr : "",
        transactionXdr: typeof p.transactionXdr === "string" ? p.transactionXdr : "",
        raw: paySig,
      };
    } catch {
      return { version: 2, txHash: paySig, invoiceId: "", escrowId: "", authEntryXdr: "", transactionXdr: "", raw: paySig };
    }
  }

  const direct = readHeader(req?.headers, "x-payment-tx").trim();
  if (direct) {
    return {
      version: 1,
      txHash: direct.toLowerCase(),
      invoiceId: readHeader(req?.headers, "x-payment-invoice").trim(),
      escrowId: "",
      authEntryXdr: "",
      transactionXdr: "",
      raw: direct,
    };
  }

  const xpay = readHeader(req?.headers, "x-payment").trim();
  if (xpay) {
    if (TX_HASH_RE.test(xpay)) {
      return {
        version: 1,
        txHash: xpay.toLowerCase(),
        invoiceId: readHeader(req?.headers, "x-payment-invoice").trim(),
        escrowId: "",
        authEntryXdr: "",
        transactionXdr: "",
        raw: xpay,
      };
    }
    try {
      const decoded = JSON.parse(Buffer.from(xpay, "base64").toString("utf8"));
      const p = decoded?.payload || decoded || {};
      const h = p.txHash || decoded?.txHash || "";
      return {
        version: 1,
        txHash: typeof h === "string" ? h.trim().toLowerCase() : "",
        invoiceId: p.invoiceId || readHeader(req?.headers, "x-payment-invoice").trim(),
        escrowId: p.escrowId !== undefined ? String(p.escrowId) : "",
        authEntryXdr: "",
        transactionXdr: "",
        raw: xpay,
      };
    } catch {
      return { version: 1, txHash: xpay, invoiceId: "", escrowId: "", authEntryXdr: "", transactionXdr: "", raw: xpay };
    }
  }

  if (req?.url) {
    try {
      const u = new URL(req.url, `http://${readHeader(req.headers, "host") || "localhost"}`);
      const q = u.searchParams.get("tx");
      if (q && q.trim()) {
        return {
          version: 1,
          txHash: q.trim().toLowerCase(),
          invoiceId: readHeader(req?.headers, "x-payment-invoice").trim(),
          escrowId: "",
          authEntryXdr: "",
          transactionXdr: "",
          raw: q.trim(),
        };
      }
    } catch {}
  }

  return { version: 0, txHash: "", invoiceId: "", escrowId: "", authEntryXdr: "", transactionXdr: "", raw: "" };
}

/**
 * Extract a Stellar tx hash from V2 `PAYMENT-SIGNATURE`, `X-Payment-Tx`, V1 `X-PAYMENT`, or `?tx=`.
 */
export function extractPaymentTxHash(req) {
  return extractPaymentProof(req).txHash;
}

/**
 * Create a merchant-side x402 verification middleware for Stellar Soroban & Bell Wallet Sub-Cards.
 *
 * Options:
 * - `payTo` (required): Merchant Stellar G... or C... address
 * - `amountStroops` (required): Minimum payment in base units (bigint | string | number)
 * - `asset`: `"XLM"` (default) or `"USDC"` / symbol
 * - `assetContractId`: Explicit SAC contract ID (required when `asset !== "XLM"` unless `verifyPayment` override is given)
 * - `rpcUrl`: Soroban RPC endpoint (defaults to Testnet)
 * - `networkPassphrase`: Stellar network passphrase (defaults to `Networks.TESTNET`)
 * - `network`: Label emitted in 402 invoice (e.g. `"stellar-testnet"`)
 * - `realm`: Optional WWW-Authenticate realm label
 * - `description`: Optional human-readable description in 402 invoice
 * - `maxTimeoutSeconds`: Invoice timeout (default 180)
 * - `requireSubcard`: If true, requires a matching `subcard_paid` event in addition to transfer verification
 * - `persistFile`: Optional JSON file path to persist redeemed tx hashes across restarts (never pruned!)
 * - `rpcServer`: Optional injected RPC server (for tests)
 * - `verifyPayment`: Optional injected async verifier `(txHash) => ({ ok, ledger, paidStroops, hasSubcardEvent, subcardMeta, status })`
 */
export function createBellX402Middleware(options = {}) {
  const payTo = String(options.payTo || "").trim();
  if (!ADDRESS_RE.test(payTo)) {
    throw new Error(`Invalid payTo address "${payTo}" (expected Stellar G... or C... address)`);
  }

  const requiredStroops = BigInt(options.amountStroops ?? 0);
  if (requiredStroops <= 0n) {
    throw new Error("amountStroops must be greater than 0");
  }

  const asset = String(options.asset || "XLM").toUpperCase();
  const networkPassphrase = options.networkPassphrase || Networks.TESTNET;
  const assetContractId = options.assetContractId || (asset === "XLM" ? resolveTokenSac("XLM", networkPassphrase) : null);
  if (!options.verifyPayment && asset !== "XLM" && !assetContractId) {
    throw new Error(
      `assetContractId is required when asset is "${asset}" (only native XLM derives its SAC automatically)`,
    );
  }
  const allowedWalletIds = Array.isArray(options.allowedWalletIds)
    ? options.allowedWalletIds.map((id) => {
        const clean = String(id).trim();
        if (!CONTRACT_ID_RE.test(clean)) {
          throw new Error(`Invalid contract ID in allowedWalletIds: "${clean}"`);
        }
        return clean;
      })
    : undefined;
  const network =
    options.network ||
    (networkPassphrase === Networks.PUBLIC ? "stellar-mainnet" : "stellar-testnet");
  const caip2Network = toCaip2Network(network);
  const mode = String(options.mode || "direct").toLowerCase();
  const escrowContract = options.escrowContract || DEFAULT_ESCROW_ID;
  const facilitatorUrl = options.facilitatorUrl || null;
  if (mode === "facilitator" && !options.verifyPayment && !facilitatorUrl) {
    throw new Error('facilitatorUrl is required when mode is "facilitator"');
  }
  const x402Version = Number(options.x402Version || 2);
  const replayStore = options.replayStore || null;
  const rpcUrl = options.rpcUrl || DEFAULT_TESTNET_RPC;
  const realm = String(options.realm || "bell-wallet-x402").replace(/["\\\r\n\x00-\x1f]/g, "").slice(0, 80) || "bell-wallet-x402";
  // H-02: Safe non-zero default ledger recency window (120 ledgers ~ 10 min) stops redeeming ancient public txs.
  const maxAgeLedgers = options.maxAgeLedgers === undefined ? 120 : Number(options.maxAgeLedgers);
  const invoiceSecret = options.invoiceSecret ? String(options.invoiceSecret) : crypto.randomBytes(32).toString("hex");
  const requireInvoiceBinding = Boolean(options.requireInvoiceBinding);
  const maxTrackedInvoices = Math.max(1, Math.floor(Number(options.maxTrackedInvoices || 10_000)));
  const usedInvoices = new Map();
  if (!options.verifyPayment && options.requireSubcard && !options.allowAnyWalletId && (!allowedWalletIds || allowedWalletIds.length === 0)) {
    throw new Error("allowedWalletIds is required when requireSubcard is true (prevents spoofed subcard_paid events from arbitrary contracts)");
  }
  const description = String(
    options.description || `Pay ${stroopsToDecimal(requiredStroops)} ${asset} via Bell Wallet Sub-Card`,
  );
  const maxTimeoutSeconds = Number(options.maxTimeoutSeconds || 180);
  const requireSubcard = Boolean(options.requireSubcard);
  const persistFile = options.persistFile || null;

  const rpcServer = options.verifyPayment
    ? null
    : options.rpcServer || new rpc.Server(rpcUrl);

  const usedTxs = new Set();
  const inFlight = new Set();

  if (persistFile && existsSync(persistFile)) {
    try {
      const saved = JSON.parse(readFileSync(persistFile, "utf8"));
      if (Array.isArray(saved)) {
        for (const h of saved) {
          if (typeof h === "string" && TX_HASH_RE.test(h)) usedTxs.add(h.toLowerCase());
        }
      }
    } catch {}
  }

  function persistUsed() {
    if (!persistFile) return;
    const tmpFile = `${persistFile}.tmp`;
    try {
      mkdirSync(path.dirname(persistFile), { recursive: true });
      writeFileSync(tmpFile, `${JSON.stringify(Array.from(usedTxs), null, 2)}\n`);
      renameSync(tmpFile, persistFile);
    } catch (err) {
      try {
        if (existsSync(tmpFile)) unlinkSync(tmpFile);
      } catch {}
      console.error("[bell-x402] failed to persist anti-replay log:", err?.message || err);
    }
  }

  function mintInvoice(resource) {
    const nonce = crypto.randomBytes(12).toString("hex");
    const exp = Math.floor(Date.now() / 1000) + maxTimeoutSeconds;
    const payload = `${resource}|${payTo}|${requiredStroops.toString()}|${asset}|${exp}|${nonce}`;
    const mac = crypto.createHmac("sha256", invoiceSecret).update(payload).digest("hex").slice(0, 32);
    return `${nonce}.${exp}.${mac}`;
  }

  function pruneUsedInvoices(nowSec = Math.floor(Date.now() / 1000)) {
    for (const [invId, invExp] of usedInvoices.entries()) {
      if (invExp < nowSec) {
        usedInvoices.delete(invId);
      }
    }
  }

  function markUsedInvoice(invoiceId) {
    const nowSec = Math.floor(Date.now() / 1000);
    const expStr = String(invoiceId).split(".")[1];
    const exp = Number.isFinite(Number(expStr)) ? Number(expStr) : nowSec + maxTimeoutSeconds;
    if (usedInvoices.size >= maxTrackedInvoices) {
      pruneUsedInvoices(nowSec);
    }
    while (usedInvoices.size >= maxTrackedInvoices) {
      const oldestKey = usedInvoices.keys().next().value;
      if (oldestKey === undefined) break;
      usedInvoices.delete(oldestKey);
    }
    usedInvoices.set(invoiceId, exp);
  }

  function verifyInvoice(invoiceId, resource) {
    if (!invoiceId || typeof invoiceId !== "string") return { ok: false, error: "Missing X-Payment-Invoice" };
    const parts = invoiceId.split(".");
    if (parts.length !== 3) return { ok: false, error: "Malformed X-Payment-Invoice" };
    const [nonce, expStr, mac] = parts;
    const exp = Number(expStr);
    if (!/^[0-9a-f]{24}$/.test(nonce) || !Number.isFinite(exp) || !/^[0-9a-f]{32}$/.test(mac)) {
      return { ok: false, error: "Malformed X-Payment-Invoice fields" };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec > exp) return { ok: false, error: "Invoice expired" };
    if (usedInvoices.has(invoiceId)) return { ok: false, error: "Invoice already redeemed" };
    const payload = `${resource}|${payTo}|${requiredStroops.toString()}|${asset}|${exp}|${nonce}`;
    const expected = crypto.createHmac("sha256", invoiceSecret).update(payload).digest("hex").slice(0, 32);
    const a = Buffer.from(mac, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: "Invalid X-Payment-Invoice signature" };
    }
    return { ok: true };
  }

  function buildChallenge(resource = "/", customError) {
    const invoiceId = mintInvoice(resource);
    const amountDisplay = `${stroopsToDecimal(requiredStroops)} ${asset}`;
    const scheme = mode === "atp-escrow" ? "stellar-atp-escrow-x402" : "stellar-subcard-x402";
    const extra = {
      invoiceId,
      assetSymbol: asset,
      ...(mode === "atp-escrow" ? { requireEscrow: true, escrowContract } : {}),
      ...(facilitatorUrl ? { facilitatorUrl } : {}),
    };
    const v2Accept = {
      scheme,
      network: caip2Network,
      networkLegacy: network,
      asset,
      ...(assetContractId ? { assetContractId } : {}),
      amount: requiredStroops.toString(),
      amountStroops: requiredStroops.toString(),
      amountDisplay,
      payTo,
      resource,
      invoiceId,
      description,
      maxTimeoutSeconds,
      extra,
    };
    const v2HeaderPayload = {
      x402Version: 2,
      resource: { url: resource, description },
      accepts: [v2Accept],
    };
    const paymentRequiredHeader = Buffer.from(JSON.stringify(v2HeaderPayload), "utf8").toString("base64");
    const wwwAuthenticate = `x402 realm="${realm}", network="${caip2Network}", payTo="${payTo}", amount="${requiredStroops.toString()}", asset="${asset}", invoice="${invoiceId}"`;
    const body = {
      ok: false,
      status: 402,
      x402Version,
      error:
        customError ||
        `Payment Required - pay ${amountDisplay} via Bell Wallet Sub-Card (subcard_pay) and retry with PAYMENT-SIGNATURE (V2) or X-Payment-Tx header.`,
      accepts: [v2Accept],
    };
    return { invoiceId, paymentRequiredHeader, wwwAuthenticate, body };
  }

  function emit402(req, res, customError) {
    const resource = req.url ? req.url.split("?")[0] : "/";
    const ch = buildChallenge(resource, customError);
    res.setHeader("payment-required", ch.paymentRequiredHeader);
    res.setHeader("www-authenticate", ch.wwwAuthenticate);
    return sendJson(res, 402, ch.body);
  }

  async function verifyOnChain(txHash, proof = {}) {
    if (options.verifyPayment) {
      return options.verifyPayment(txHash, {
        payTo,
        requiredStroops,
        asset,
        assetContractId,
        networkPassphrase,
        mode,
        escrowContract,
        proof,
      });
    }
    if (mode === "facilitator" && facilitatorUrl) {
      const resp = await fetch(`${facilitatorUrl.replace(/\/+$/, "")}/settle`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          txHash: txHash || undefined,
          transactionXdr: proof.transactionXdr || undefined,
          authEntryXdr: proof.authEntryXdr || undefined,
          payTo,
          requiredStroops: requiredStroops.toString(),
          asset,
          assetContractId,
          network: caip2Network,
          maxAgeLedgers,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json.ok || json.success !== true) {
        return {
          ok: false,
          status: json.error || json.invalidReason || `FACILITATOR_${resp.status}`,
          paidStroops: 0n,
          ledger: null,
        };
      }
      if (json.paidStroops === undefined || json.paidStroops === null) {
        return {
          ok: false,
          status: "FACILITATOR_MISSING_PAID_STROOPS",
          paidStroops: 0n,
          ledger: null,
        };
      }
      let facilitatorPaid;
      try {
        facilitatorPaid = parsePositiveStroops(json.paidStroops, "facilitator paidStroops");
      } catch {
        return {
          ok: false,
          status: "FACILITATOR_INVALID_PAID_STROOPS",
          paidStroops: 0n,
          ledger: null,
        };
      }
      const settledHash = String(json.txHash || txHash || "").trim().toLowerCase();
      if (!TX_HASH_RE.test(settledHash)) {
        return {
          ok: false,
          status: "FACILITATOR_INVALID_TX_HASH",
          paidStroops: 0n,
          ledger: null,
        };
      }
      if (facilitatorPaid < requiredStroops) {
        return {
          ok: true,
          status: "SUCCESS",
          ledger: json.ledger ?? null,
          paidStroops: facilitatorPaid,
          hasSubcardEvent: false,
          subcardMeta: null,
          txHash: settledHash,
        };
      }
      return {
        ok: true,
        status: "SUCCESS",
        ledger: json.ledger ?? null,
        paidStroops: facilitatorPaid,
        ...(json.subcardPaidStroops !== undefined && /^\d+$/.test(String(json.subcardPaidStroops))
          ? { subcardPaidStroops: BigInt(json.subcardPaidStroops) }
          : {}),
        hasSubcardEvent: Boolean(json.subcardVerified),
        subcardMeta: json.subcardMeta || null,
        txHash: settledHash,
      };
    }

    const tx = await rpcServer.getTransaction(txHash);
    if (!tx || tx.status !== "SUCCESS") {
      return { ok: false, status: tx?.status || "NOT_FOUND", paidStroops: 0n, ledger: tx?.ledger ?? null };
    }
    if (mode === "atp-escrow") {
      const escrows = extractEscrowOpenedFromTx(tx, {
        escrowContract,
        merchant: payTo,
        minAmountStroops: requiredStroops,
      });
      if (!escrows.length) {
        return {
          ok: false,
          status: "NO_MATCHING_ESCROW",
          paidStroops: 0n,
          ledger: tx.ledger ?? null,
        };
      }
      const best = escrows[0];
      return {
        ok: true,
        status: "SUCCESS",
        ledger: tx.ledger ?? null,
        paidStroops: BigInt(best.amountStroops),
        escrowId: best.id,
        escrowMeta: best,
        hasSubcardEvent: false,
        subcardMeta: null,
      };
    }
    const parsed = extractPaidStroopsFromTx(tx, payTo, {
      asset,
      assetContractId,
      networkPassphrase,
      allowedWalletIds,
    });
    return {
      ok: true,
      status: "SUCCESS",
      ledger: tx.ledger ?? null,
      paidStroops: parsed.totalPaid,
      subcardPaidStroops: parsed.subcardPaidStroops,
      hasSubcardEvent: parsed.hasSubcardEvent,
      subcardMeta: parsed.subcardMeta,
    };
  }

  /**
   * Pure verification routine returning `{ ok, status, headers, body, receipt }`.
   * Reused by Express/Node middleware, Web Standards `bellX402Web`, Paywall, and MCP `withBellX402Mcp`.
   */
  async function verifyRequest(req) {
    const resource = req.url ? req.url.split("?")[0] : "/";
    const proof = extractPaymentProof(req);
    const txHash = proof.txHash;

    if (!txHash && !proof.transactionXdr) {
      const ch = buildChallenge(resource);
      return {
        ok: false,
        status: 402,
        headers: {
          "payment-required": ch.paymentRequiredHeader,
          "www-authenticate": ch.wwwAuthenticate,
        },
        body: ch.body,
      };
    }

    if (txHash && !TX_HASH_RE.test(txHash)) {
      return {
        ok: false,
        status: 400,
        headers: {},
        body: { ok: false, error: "Invalid payment transaction hash (expected 64-character hex txHash)" },
      };
    }

    let derivedXdrHash = "";
    if (!txHash && proof.transactionXdr) {
      try {
        derivedXdrHash = TransactionBuilder.fromXDR(proof.transactionXdr, networkPassphrase)
          .hash()
          .toString("hex")
          .toLowerCase();
      } catch {
        derivedXdrHash = `xdr:${crypto.createHash("sha256").update(proof.transactionXdr).digest("hex")}`;
      }
    }

    const replayKey = txHash || derivedXdrHash;
    if (replayKey) {
      const checkStore = TX_HASH_RE.test(replayKey) && replayStore;
      const alreadyUsed = usedTxs.has(replayKey) || (checkStore && (await replayStore.has(replayKey)));
      if (alreadyUsed || inFlight.has(replayKey)) {
        return {
          ok: false,
          status: 409,
          headers: {},
          body: { ok: false, error: "Payment transaction already redeemed (anti-replay guard)" },
        };
      }
    }

    const invoiceHeader = proof.invoiceId || readHeader(req.headers, "x-payment-invoice").trim();
    if (requireInvoiceBinding || invoiceHeader) {
      const invChk = verifyInvoice(invoiceHeader, resource);
      if (!invChk.ok) {
        const ch = buildChallenge(resource, invChk.error);
        return {
          ok: false,
          status: 402,
          headers: {
            "payment-required": ch.paymentRequiredHeader,
            "www-authenticate": ch.wwwAuthenticate,
          },
          body: ch.body,
        };
      }
    }

    if (replayKey) {
      inFlight.add(replayKey);
    }

    try {
      let verified;
      try {
        verified = await verifyOnChain(txHash, proof);
      } catch (err) {
        return {
          ok: false,
          status: 502,
          headers: {},
          body: {
            ok: false,
            error: `On-chain payment verification error: ${err instanceof Error ? err.message : String(err)}`,
          },
        };
      }

      if (!verified || !verified.ok) {
        const ch = buildChallenge(
          resource,
          `Transaction not confirmed on Stellar (status=${verified?.status || "NOT_FOUND"})`,
        );
        return {
          ok: false,
          status: 402,
          headers: {
            "payment-required": ch.paymentRequiredHeader,
            "www-authenticate": ch.wwwAuthenticate,
          },
          body: ch.body,
        };
      }

      const effectiveHash = String(
        verified.txHash || txHash || (TX_HASH_RE.test(derivedXdrHash) ? derivedXdrHash : ""),
      ).toLowerCase();
      if (!TX_HASH_RE.test(effectiveHash)) {
        return {
          ok: false,
          status: 400,
          headers: {},
          body: { ok: false, error: "Invalid settled payment transaction hash" },
        };
      }
      const paidStroops = BigInt(verified.paidStroops ?? 0);
      if (paidStroops < requiredStroops) {
        const ch = buildChallenge(
          resource,
          `Insufficient payment: tx ${effectiveHash.slice(0, 10)}... paid ${paidStroops.toString()} stroops to ${payTo}; required >= ${requiredStroops.toString()} stroops`,
        );
        return {
          ok: false,
          status: 402,
          headers: {
            "payment-required": ch.paymentRequiredHeader,
            "www-authenticate": ch.wwwAuthenticate,
          },
          body: ch.body,
        };
      }

      if (maxAgeLedgers > 0 && verified.ledger && !options.verifyPayment && mode !== "facilitator") {
        try {
          const latest = await rpcServer.getLatestLedger();
          const latestSeq = Number(latest?.sequence || 0);
          if (latestSeq > 0 && latestSeq - Number(verified.ledger) > maxAgeLedgers) {
            const ch = buildChallenge(
              resource,
              `Payment transaction ledger ${verified.ledger} is too old (maxAgeLedgers=${maxAgeLedgers})`,
            );
            return {
              ok: false,
              status: 402,
              headers: {
                "payment-required": ch.paymentRequiredHeader,
                "www-authenticate": ch.wwwAuthenticate,
              },
              body: ch.body,
            };
          }
        } catch (err) {
          return {
            ok: false,
            status: 502,
            headers: {},
            body: {
              ok: false,
              error: `Could not verify payment recency: ${err instanceof Error ? err.message : String(err)}`,
            },
          };
        }
      }

      if (requireSubcard) {
        const subcardPaid =
          verified.subcardPaidStroops !== undefined
            ? BigInt(verified.subcardPaidStroops)
            : (verified.hasSubcardEvent ? paidStroops : 0n);
        if (subcardPaid < requiredStroops) {
          const ch = buildChallenge(
            resource,
            `Payment tx ${effectiveHash.slice(0, 10)}... has only ${subcardPaid.toString()} stroops attributed to a verified Bell Wallet subcard_pay (required >= ${requiredStroops.toString()})`,
          );
          return {
            ok: false,
            status: 402,
            headers: {
              "payment-required": ch.paymentRequiredHeader,
              "www-authenticate": ch.wwwAuthenticate,
            },
            body: ch.body,
          };
        }
      }

      // Mark redeemed atomically before handing off to route handler.
      // Note: in facilitator mode, the facilitator's /settle endpoint shares the gateway store
      // and already recorded the tx before returning; in-memory `usedTxs` still guards same-middleware replay.
      if (usedTxs.has(effectiveHash)) {
        return {
          ok: false,
          status: 409,
          headers: {},
          body: { ok: false, error: "Payment transaction already redeemed (anti-replay guard)" },
        };
      }
      if (replayStore && mode !== "facilitator") {
        try {
          await replayStore.add(effectiveHash, { resource, payTo, asset, paidStroops: paidStroops.toString() });
        } catch (err) {
          if (err?.code === "REPLAY") {
            return {
              ok: false,
              status: 409,
              headers: {},
              body: { ok: false, error: "Payment transaction already redeemed (anti-replay guard)" },
            };
          }
          throw err;
        }
      }
      usedTxs.add(effectiveHash);
      if (invoiceHeader) markUsedInvoice(invoiceHeader);
      persistUsed();

      const receipt = {
        success: true,
        x402Version: 2,
        txHash: effectiveHash,
        network: caip2Network,
        ledger: verified.ledger ?? null,
        paidTo: payTo,
        asset,
        ...(assetContractId ? { assetContractId } : {}),
        paidStroops: paidStroops.toString(),
        requiredStroops: requiredStroops.toString(),
        mode,
        ...(verified.escrowId ? { escrowId: String(verified.escrowId), escrowMeta: verified.escrowMeta || null } : {}),
        subcardVerified: Boolean(verified.hasSubcardEvent),
        subcardMeta: verified.subcardMeta || null,
        verifiedOnChain: true,
        redeemedAt: new Date().toISOString(),
      };
      const paymentResponseHeader = Buffer.from(JSON.stringify(receipt), "utf8").toString("base64");
      return {
        ok: true,
        status: 200,
        receipt,
        headers: {
          "payment-response": paymentResponseHeader,
          "x-payment-receipt": `${effectiveHash}:${receipt.ledger ?? 0}`,
        },
      };
    } finally {
      if (replayKey) inFlight.delete(replayKey);
    }
  }

  /**
   * Middleware handler `(req, res, next)`.
   * Returns `true` if paid and `next()` was invoked (or no `next` provided).
   */
  async function middleware(req, res, next) {
    const result = await verifyRequest(req);
    if (!result.ok) {
      for (const [k, v] of Object.entries(result.headers || {})) {
        res.setHeader(k, v);
      }
      sendJson(res, result.status, result.body);
      return false;
    }
    req.x402Receipt = result.receipt;
    for (const [k, v] of Object.entries(result.headers || {})) {
      res.setHeader(k, v);
    }
    if (typeof next === "function") next();
    return true;
  }

  middleware.usedTxs = usedTxs;
  middleware.usedInvoices = usedInvoices;
  middleware.verifyRequest = verifyRequest;
  middleware.buildChallenge = buildChallenge;
  middleware.config = {
    payTo,
    requiredStroops: requiredStroops.toString(),
    asset,
    assetContractId,
    network,
    caip2Network,
    mode,
    escrowContract: mode === "atp-escrow" ? escrowContract : null,
    requireSubcard,
  };
  return middleware;
}

/**
 * Web Standards Fetch API adapter for Next.js App Router, Hono, Cloudflare Workers, Bun, and Deno.
 * Usage: `export const GET = bellX402Web(options)(async (req, { receipt }) => Response.json({ ok: true, receipt }));`
 */
export function bellX402Web(options = {}) {
  const mw = createBellX402Middleware(options);
  return function wrapHandler(handler) {
    return async function x402FetchHandler(request, ctx) {
      const headersObj = {};
      if (request?.headers && typeof request.headers.forEach === "function") {
        request.headers.forEach((v, k) => {
          headersObj[k.toLowerCase()] = v;
        });
      }
      const u = new URL(request.url, "http://localhost");
      const pseudoReq = {
        url: `${u.pathname}${u.search}`,
        method: request.method || "GET",
        headers: headersObj,
      };
      const verified = await mw.verifyRequest(pseudoReq);
      if (!verified.ok) {
        return new Response(JSON.stringify(verified.body), {
          status: verified.status,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            ...verified.headers,
          },
        });
      }
      const response = await handler(request, { ...(ctx || {}), receipt: verified.receipt });
      const outHeaders = new Headers(response.headers);
      for (const [k, v] of Object.entries(verified.headers || {})) {
        outHeaders.set(k, v);
      }
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: outHeaders,
      });
    };
  };
}
