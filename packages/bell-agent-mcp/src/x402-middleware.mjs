// Bell Agent Wallet — Reusable Merchant-Side HTTP 402 (x402) Middleware
// Compatible with Node `http.createServer` and Express / Connect (`(req, res, next)`).

import crypto from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Networks, rpc } from "@stellar/stellar-sdk";
import {
  ADDRESS_RE,
  CONTRACT_ID_RE,
  DEFAULT_TESTNET_RPC,
  TX_HASH_RE,
  extractPaidStroopsFromTx,
  stroopsToDecimal,
} from "./soroban-subcard.mjs";

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.end(body);
}

/**
 * Extract a Stellar tx hash from:
 *   1. `X-Payment-Tx: <64-hex>` header (Bell Vault relayer native)
 *   2. `X-PAYMENT: <base64-json | 64-hex>` header (x402 v1 standard)
 *   3. `?tx=<64-hex>` query parameter (optional fallback)
 */
export function extractPaymentTxHash(req) {
  const direct = req.headers?.["x-payment-tx"];
  if (typeof direct === "string" && direct.trim()) {
    return direct.trim().toLowerCase();
  }

  const xpay = req.headers?.["x-payment"];
  if (typeof xpay === "string" && xpay.trim()) {
    const raw = xpay.trim();
    if (TX_HASH_RE.test(raw)) return raw.toLowerCase();
    try {
      const decoded = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
      const h = decoded?.payload?.txHash || decoded?.txHash;
      if (typeof h === "string" && h.trim()) return h.trim().toLowerCase();
    } catch {
      return raw; // let caller reject as 400 invalid format
    }
  }

  if (req.url) {
    try {
      const u = new URL(req.url, `http://${req.headers?.host || "localhost"}`);
      const q = u.searchParams.get("tx");
      if (q && q.trim()) return q.trim().toLowerCase();
    } catch {}
  }

  return "";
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
  const assetContractId = options.assetContractId || null;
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
  const networkPassphrase = options.networkPassphrase || Networks.TESTNET;
  const network =
    options.network ||
    (networkPassphrase === Networks.PUBLIC ? "stellar-mainnet" : "stellar-testnet");
  const rpcUrl = options.rpcUrl || DEFAULT_TESTNET_RPC;
  const realm = String(options.realm || "bell-wallet-x402").replace(/["\\\r\n\x00-\x1f]/g, "").slice(0, 80) || "bell-wallet-x402";
  // H-02: Safe non-zero default ledger recency window (120 ledgers ~ 10 min) stops redeeming ancient public txs.
  const maxAgeLedgers = options.maxAgeLedgers === undefined ? 120 : Number(options.maxAgeLedgers);
  const invoiceSecret = options.invoiceSecret ? String(options.invoiceSecret) : crypto.randomBytes(32).toString("hex");
  const requireInvoiceBinding = Boolean(options.requireInvoiceBinding);
  const usedInvoices = new Set();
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

  function verifyInvoice(invoiceId, resource) {
    if (!invoiceId || typeof invoiceId !== "string") return { ok: false, error: "Missing X-Payment-Invoice" };
    const parts = invoiceId.split(".");
    if (parts.length !== 3) return { ok: false, error: "Malformed X-Payment-Invoice" };
    const [nonce, expStr, mac] = parts;
    const exp = Number(expStr);
    if (!/^[0-9a-f]{24}$/.test(nonce) || !Number.isFinite(exp) || !/^[0-9a-f]{32}$/.test(mac)) {
      return { ok: false, error: "Malformed X-Payment-Invoice fields" };
    }
    if (Math.floor(Date.now() / 1000) > exp) return { ok: false, error: "Invoice expired" };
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

  function emit402(req, res, customError) {
    const resource = req.url ? req.url.split("?")[0] : "/";
    const invoiceId = mintInvoice(resource);
    const amountDisplay = `${stroopsToDecimal(requiredStroops)} ${asset}`;
    res.setHeader(
      "www-authenticate",
      `x402 realm="${realm}", network="${network}", payTo="${payTo}", amount="${requiredStroops.toString()}", asset="${asset}", invoice="${invoiceId}"`,
    );
    return sendJson(res, 402, {
      ok: false,
      status: 402,
      x402Version: 1,
      error:
        customError ||
        `Payment Required — pay ${amountDisplay} via Bell Wallet Sub-Card (subcard_pay) and retry with X-Payment-Tx or X-PAYMENT header.`,
      accepts: [
        {
          scheme: "stellar-subcard-x402",
          network,
          asset,
          ...(assetContractId ? { assetContractId } : {}),
          amountStroops: requiredStroops.toString(),
          amountDisplay,
          payTo,
          resource,
          invoiceId,
          description,
          maxTimeoutSeconds,
        },
      ],
    });
  }

  async function verifyOnChain(txHash) {
    if (options.verifyPayment) {
      return options.verifyPayment(txHash, { payTo, requiredStroops, asset, assetContractId, networkPassphrase });
    }
    const tx = await rpcServer.getTransaction(txHash);
    if (!tx || tx.status !== "SUCCESS") {
      return { ok: false, status: tx?.status || "NOT_FOUND", paidStroops: 0n, ledger: tx?.ledger ?? null };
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
   * Middleware handler `(req, res, next)`.
   * Returns `true` if paid and `next()` was invoked (or no `next` provided).
   */
  async function middleware(req, res, next) {
    const txHash = extractPaymentTxHash(req);
    if (!txHash) {
      emit402(req, res);
      return false;
    }

    if (!TX_HASH_RE.test(txHash)) {
      sendJson(res, 400, {
        ok: false,
        error: "Invalid payment transaction hash (expected 64-character hex txHash)",
      });
      return false;
    }

    const resource = req.url ? req.url.split("?")[0] : "/";
    const invoiceHeader = typeof req.headers?.["x-payment-invoice"] === "string"
      ? req.headers["x-payment-invoice"].trim()
      : "";
    if (requireInvoiceBinding || invoiceHeader) {
      const invChk = verifyInvoice(invoiceHeader, resource);
      if (!invChk.ok) {
        emit402(req, res, invChk.error);
        return false;
      }
    }

    // Anti-replay guard (atomic check-and-lock before await closes TOCTOU race)
    if (usedTxs.has(txHash) || inFlight.has(txHash)) {
      sendJson(res, 409, {
        ok: false,
        error: "Payment transaction already redeemed (anti-replay guard)",
      });
      return false;
    }
    inFlight.add(txHash);

    let verified;
    try {
      verified = await verifyOnChain(txHash);
    } catch (err) {
      inFlight.delete(txHash);
      sendJson(res, 502, {
        ok: false,
        error: `On-chain payment verification error: ${err instanceof Error ? err.message : String(err)}`,
      });
      return false;
    }

    if (!verified || !verified.ok) {
      inFlight.delete(txHash);
      emit402(
        req,
        res,
        `Transaction not confirmed on Stellar (status=${verified?.status || "NOT_FOUND"})`,
      );
      return false;
    }

    const paidStroops = BigInt(verified.paidStroops ?? 0);
    if (paidStroops < requiredStroops) {
      inFlight.delete(txHash);
      emit402(
        req,
        res,
        `Insufficient payment: tx ${txHash.slice(0, 10)}… paid ${paidStroops.toString()} stroops to ${payTo}; required >= ${requiredStroops.toString()} stroops`,
      );
      return false;
    }

    if (maxAgeLedgers > 0 && verified.ledger && !options.verifyPayment) {
      try {
        const latest = await rpcServer.getLatestLedger();
        const latestSeq = Number(latest?.sequence || 0);
        if (latestSeq > 0 && latestSeq - Number(verified.ledger) > maxAgeLedgers) {
          inFlight.delete(txHash);
          emit402(
            req,
            res,
            `Payment transaction ledger ${verified.ledger} is too old (maxAgeLedgers=${maxAgeLedgers})`,
          );
          return false;
        }
      } catch (err) {
        inFlight.delete(txHash);
        sendJson(res, 502, {
          ok: false,
          error: `Could not verify payment recency: ${err instanceof Error ? err.message : String(err)}`,
        });
        return false;
      }
    }

    if (requireSubcard) {
      const subcardPaid =
        verified.subcardPaidStroops !== undefined
          ? BigInt(verified.subcardPaidStroops)
          : (verified.hasSubcardEvent ? paidStroops : 0n);
      if (subcardPaid < requiredStroops) {
        inFlight.delete(txHash);
        emit402(
          req,
          res,
          `Payment tx ${txHash.slice(0, 10)}… has only ${subcardPaid.toString()} stroops attributed to a verified Bell Wallet subcard_pay (required >= ${requiredStroops.toString()})`,
        );
        return false;
      }
    }

    // Mark redeemed permanently before handing off to route handler
    inFlight.delete(txHash);
    usedTxs.add(txHash);
    if (invoiceHeader) usedInvoices.add(invoiceHeader);
    persistUsed();

    const receipt = {
      txHash,
      ledger: verified.ledger ?? null,
      paidTo: payTo,
      asset,
      paidStroops: paidStroops.toString(),
      requiredStroops: requiredStroops.toString(),
      subcardVerified: Boolean(verified.hasSubcardEvent),
      subcardMeta: verified.subcardMeta || null,
      verifiedOnChain: true,
      redeemedAt: new Date().toISOString(),
    };

    req.x402Receipt = receipt;
    res.setHeader("x-payment-receipt", `${txHash}:${receipt.ledger ?? 0}`);
    if (typeof next === "function") next();
    return true;
  }

  middleware.usedTxs = usedTxs;
  middleware.config = { payTo, requiredStroops: requiredStroops.toString(), asset, network, requireSubcard };
  return middleware;
}
