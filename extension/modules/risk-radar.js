// Bell Wallet Pre-Sign Risk Radar (Pure ESM, Zero DOM, Zero innerHTML).
// Translates raw Soroban/Horizon approval requests into plain-language summaries
// and SAFE / CAUTION / DANGER risk verdicts.

const KNOWN_DANGEROUS_OPS = new Set([
  "accountMerge",
  "setOptions",
  "beginSponsoringFutureReserves",
]);
const SENSITIVE_OPS = new Set([
  "clawback",
  "clawbackClaimableBalance",
  "createClaimableBalance",
  "revokeSponsorship",
  "revokeAccountSponsorship",
  "revokeTrustLineSponsorship",
  "revokeOfferSponsorship",
  "revokeDataSponsorship",
  "revokeClaimableBalanceSponsorship",
  "revokeLiquidityPoolSponsorship",
  "revokeSignerSponsorship",
  "setTrustLineFlags",
  "allowTrust",
]);
const VALUE_SWAP_OPS = new Set([
  "pathPaymentStrictSend",
  "pathPaymentStrictReceive",
  "manageSellOffer",
  "manageBuyOffer",
  "createPassiveSellOffer",
  "liquidityPoolDeposit",
  "liquidityPoolWithdraw",
]);
const HIGH_RISK_SOROBAN_FNS = new Set([
  "approve",
  "transfer_from",
  "burn_from",
  "upgrade",
  "rotate_owner",
  "set_owner",
  "set_mldsa_pk",
  "disable_pq_shield",
  "install_module",
]);
const SENSITIVE_SOROBAN_FNS = new Set([
  "transfer",
  "transfer_from",
  "approve",
  "burn",
  "burn_from",
  "set_owner",
  "rotate_owner",
  "upgrade",
  "set_mldsa_pk",
  "disable_pq_shield",
  "install_module",
  "set_module_enabled",
  "set_module_spend_cap",
  "set_module_timelock",
  "uninstall_module",
]);

function shortId(id) {
  const s = String(id || "");
  if (s.length <= 14) return s;
  return `${s.slice(0, 6)}…${s.slice(-6)}`;
}

function formatArgItem(a) {
  if (typeof a === "bigint") return a.toString();
  if (typeof a === "string") return a.length > 18 ? shortId(a) : a;
  if (a && typeof a === "object") {
    try {
      const s = JSON.stringify(a, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
      return s.length > 32 ? `${s.slice(0, 29)}…` : s;
    } catch {
      return "[struct]";
    }
  }
  return String(a);
}

function formatArgList(args) {
  if (!Array.isArray(args) || args.length === 0) return "";
  const preview = args.slice(0, 3).map(formatArgItem).join(", ");
  return args.length > 3 ? `(${preview}, …)` : `(${preview})`;
}

function getHostname(origin) {
  try {
    return new URL(String(origin || "")).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function assessApprovalRisk({
  method = "requestAccess",
  origin = "",
  network = "testnet",
  preview = null,
  simResult = null,
  authEntry = null,
  knownContracts = {},
} = {}) {
  const reasons = [];
  const plainSummary = [];
  let score = 0;

  const knownSet = new Set(
    Object.values(knownContracts || {})
      .flatMap((v) => (typeof v === "string" ? [v] : []))
      .filter((v) => /^[GC][A-Z2-7]{55}$/.test(v)),
  );
  const rawOrigin = String(origin || "").toLowerCase();
  const host = getHostname(origin);
  const isLocal = host === "localhost" || host === "127.0.0.1";
  const isHttps = rawOrigin.startsWith("https://");

  // 1. Origin & phishing heuristics
  if (!host && rawOrigin) {
    score += 65;
    reasons.push("Malformed or suspicious origin URL.");
  }
  if (!isHttps && !isLocal) {
    score += 65;
    reasons.push("Insecure HTTP origin — credentials or signatures may be intercepted.");
  }
  if (host.includes("xn--") || rawOrigin.includes("xn--")) {
    score += 60;
    reasons.push(`Lookalike / punycode domain detected (${host || rawOrigin}). Possible phishing site.`);
  }
  if (host.includes("stellar") && !host.endsWith(".stellar.org") && host !== "stellar.org" && !isLocal) {
    score += 20;
    reasons.push(`Domain "${host}" mentions Stellar but is not an official stellar.org host.`);
  }

  // 2. Method-specific analysis
  if (method === "requestAccess") {
    plainSummary.push("Shares your public address (G… / C…) and network with this website.");
    plainSummary.push("Does NOT grant permission to move funds or access private keys.");
  } else if (method === "signMessage") {
    plainSummary.push("Signs an off-chain text message with domain separation (cannot spend funds).");
    score += 5;
  } else if (method === "signAuthEntry") {
    plainSummary.push("Authorizes a Soroban smart-contract invocation tree (SEP-43 Auth Entry).");
    if (!authEntry || authEntry.error || authEntry.parsed === false) {
      score += 80;
      reasons.push(`Auth entry blocked/unverified: ${authEntry?.error || "failed to decode HashIdPreimage"}.`);
    } else {
      const visitInv = (inv, depth = 0) => {
        if (!inv || depth > 8) return;
        const contractId = String(inv.contractId || inv.contractAddress || inv.contract || "");
        const fnName = String(inv.functionName || inv.fnName || "");
        const argList = formatArgList(inv.args);
        if (fnName === "unparseable_invocation" || fnName === "unparseable_auth_entry") {
          score += 65;
          reasons.push("DANGER: Auth entry contains an unparseable or excessively nested invocation.");
        } else if (contractId) {
          const trusted = knownSet.has(contractId);
          if (trusted) {
            plainSummary.push(`${depth > 0 ? "Sub-call" : "Calls"} ${fnName || "function"}${argList || "()"} on verified contract ${shortId(contractId)}.`);
          } else {
            score += depth > 0 ? 30 : 25;
            reasons.push(`Auth entry ${depth > 0 ? "sub-call " : ""}targets unverified contract ${shortId(contractId)}.`);
            plainSummary.push(`Invokes ${fnName || "function"}${argList || "()"} on ${shortId(contractId)}.`);
          }
        } else if (fnName) {
          score += 30;
          reasons.push(`Auth entry authorizes Soroban host function "${fnName}".`);
          plainSummary.push(`Authorizes Soroban host function ${fnName}${argList || "()"}.`);
        }
        if (SENSITIVE_SOROBAN_FNS.has(fnName)) {
          const isHigh = HIGH_RISK_SOROBAN_FNS.has(fnName);
          score += isHigh ? 55 : 25;
          reasons.push(`Auth entry requests ${isHigh ? "HIGH-RISK" : "sensitive"} function "${fnName}".`);
        }
        if (Array.isArray(inv.subInvocations)) {
          for (const sub of inv.subInvocations) visitInv(sub, depth + 1);
        }
      };
      visitInv(authEntry.rootInvocation || authEntry, 0);
      if (authEntry.subInvocations && !authEntry.rootInvocation) {
        for (const sub of authEntry.subInvocations) visitInv(sub, 1);
      }
      if (authEntry.networkMatch === false) {
        score += 85;
        reasons.push("CRITICAL: Auth entry networkId does not match the active wallet network!");
      }
      const expLedger = Number(authEntry.signatureExpirationLedger || 0);
      const latestLedger = Number(simResult?.latestLedger || authEntry.latestLedger || 0);
      if (expLedger > 0 && latestLedger > 0) {
        const delta = expLedger - latestLedger;
        if (delta <= 0) {
          score += 35;
          reasons.push(`Auth entry signatureExpirationLedger (${expLedger}) is already expired (current ledger ${latestLedger}).`);
        } else if (delta > 120_960) {
          score += 55;
          reasons.push(`DANGER: Long-lived auth entry stays valid for ~${Math.round(delta / 17_280)} days (${delta} ledgers) — high phishing/replay risk.`);
        } else if (delta > 17_280) {
          score += 30;
          reasons.push(`Auth entry stays valid for ~${Math.round(delta / 12)} minutes (${delta} ledgers).`);
        }
      } else if (expLedger > 0) {
        const maxReasonableLedger = network === "testnet" ? 50_000_000 : 100_000_000;
        if (expLedger >= maxReasonableLedger) {
          score += 55;
          reasons.push(`DANGER: Suspiciously large signatureExpirationLedger (${expLedger}) — possible long-lived auth-entry phishing.`);
        }
      }
    }
  } else if (method === "signTransaction" && preview && typeof preview === "object") {
    const ops = Array.isArray(preview.operations) ? preview.operations : [];
    const feeStroops = Number(preview.fee || 0);
    const outerFeeStroops = Number(preview.feeBumpFee || 0);
    const effectiveFee = Math.max(
      Number.isFinite(feeStroops) ? feeStroops : 0,
      Number.isFinite(outerFeeStroops) ? outerFeeStroops : 0,
    );
    if (effectiveFee > 10_000_000) {
      score += 25;
      reasons.push(`Unusually high network fee (${(effectiveFee / 1e7).toFixed(2)} XLM).`);
    }
    if (preview.feeBump && String(preview.feeBump).startsWith("YES")) {
      score += 10;
      const srcNote = preview.feeSource ? ` (sponsor ${shortId(preview.feeSource)})` : "";
      reasons.push(`Transaction is wrapped in a Fee-Bump envelope${srcNote}.`);
    }
    for (const op of ops) {
      if (KNOWN_DANGEROUS_OPS.has(op.type)) {
        score += op.type === "beginSponsoringFutureReserves" ? 65 : 75;
        reasons.push(`DANGER: ${op.type} can permanently alter ownership, lock reserves, or empty this account.`);
        plainSummary.push(`High-risk account operation: ${op.type}${op.sponsoredId ? ` (sponsored ${shortId(op.sponsoredId)})` : ""}.`);
      } else if (SENSITIVE_OPS.has(op.type)) {
        score += op.type === "createClaimableBalance" ? 55 : 45;
        reasons.push(`Sensitive operation: ${op.type} transfers claimable funds, alters sponsorship/trust flags, or claws back funds.`);
        plainSummary.push(`Sensitive operation: ${op.type}${op.amount ? ` (${op.amount} ${op.asset || "XLM"})` : ""}.`);
      } else if (op.type === "manageData" || op.type === "bumpSequence") {
        score += 25;
        reasons.push(`Account state mutation: ${op.type}${op.dataName ? ` ("${op.dataName}")` : ""}.`);
        plainSummary.push(`Modifies account state via ${op.type}.`);
      } else if (VALUE_SWAP_OPS.has(op.type)) {
        score += op.type === "liquidityPoolDeposit" || op.type === "liquidityPoolWithdraw" ? 25 : 20;
        reasons.push(`Trade/liquidity operation: ${op.type} swaps, lists, or moves pool liquidity.`);
        if (op.type === "pathPaymentStrictSend") {
          plainSummary.push(`Swaps ${op.sendAmount ?? "?"} ${op.sendAsset || "?"} → min ${op.destMin ?? "?"} ${op.destAsset || "?"}.`);
        } else if (op.type === "pathPaymentStrictReceive") {
          plainSummary.push(`Swaps up to ${op.sendMax ?? "?"} ${op.sendAsset || "?"} → ${op.destAmount ?? "?"} ${op.destAsset || "?"}.`);
        } else if (op.type === "manageBuyOffer") {
          plainSummary.push(`Buy offer: ${op.buyAmount ?? "?"} ${op.buying || "?"} @ ${op.price ?? "?"} ${op.selling || "?"}.`);
        } else if (op.type === "liquidityPoolDeposit" || op.type === "liquidityPoolWithdraw") {
          plainSummary.push(`${op.type === "liquidityPoolDeposit" ? "Deposits into" : "Withdraws from"} liquidity pool ${shortId(op.liquidityPoolId)}.`);
        } else {
          plainSummary.push(`Offer: ${op.amount ?? "?"} ${op.selling || "?"} → ${op.buying || "?"} @ ${op.price ?? "?"}.`);
        }
      } else if (op.type === "payment" || op.type === "createAccount") {
        const assetName = op.asset || "XLM";
        plainSummary.push(`Sends ${op.amount ?? "?"} ${assetName} to ${shortId(op.destination)}.`);
        score += 10;
      } else if (op.type === "changeTrust") {
        const act = op.limit === "0" ? "Removes" : "Updates";
        plainSummary.push(`${act} trustline for ${op.asset || "token"}${op.limit && op.limit !== "0" ? ` (limit ${op.limit})` : ""}.`);
        score += 10;
      } else if (op.type === "invokeHostFunction") {
        const target = op.contractId ? ` ${shortId(op.contractId)}` : "";
        const callArgs = formatArgList(op.args);
        const fn = op.functionName ? `.${op.functionName}${callArgs || "()"}` : "";
        plainSummary.push(`Calls Soroban contract${target}${fn}.`);
        score += 15;
        if (op.contractId && !knownSet.has(op.contractId)) {
          score += 15;
          reasons.push(`Calls unverified contract ${shortId(op.contractId)}.`);
        }
        if (op.functionName && SENSITIVE_SOROBAN_FNS.has(op.functionName)) {
          const isHigh = HIGH_RISK_SOROBAN_FNS.has(op.functionName);
          score += isHigh ? 55 : 25;
          reasons.push(`Calls ${isHigh ? "HIGH-RISK" : "sensitive"} Soroban function "${op.functionName}".`);
        }
        if (Array.isArray(op.authEntries) && op.authEntries.length > 0) {
          const visitTxAuth = (ae, depth = 0) => {
            if (!ae || depth > 8) return;
            const aeCid = String(ae.contractId || ae.contractAddress || ae.contract || "");
            const aeFn = String(ae.functionName || ae.fnName || "");
            const aeArgs = formatArgList(ae.args);
            if (aeFn === "unparseable_auth_entry" || aeFn === "unparseable_invocation") {
              score += 65;
              reasons.push("DANGER: Embedded Soroban auth entry could not be decoded or exceeds safe nesting depth.");
            } else {
              const isSameAsOuter = depth === 0 && aeCid === String(op.contractId || "") && aeFn === String(op.functionName || "");
              if (!isSameAsOuter && (aeFn || aeCid)) {
                plainSummary.push(`Authorizes ${aeFn || "call"}${aeArgs || "()"}${aeCid ? ` on ${shortId(aeCid)}` : ""}.`);
              }
              if (aeFn && SENSITIVE_SOROBAN_FNS.has(aeFn) && !isSameAsOuter) {
                const isHigh = HIGH_RISK_SOROBAN_FNS.has(aeFn);
                score += isHigh ? 55 : 25;
                reasons.push(`Embedded Soroban auth entry grants ${isHigh ? "HIGH-RISK" : "sensitive"} "${aeFn}"${aeCid ? ` on ${shortId(aeCid)}` : ""}.`);
              } else if (aeFn && HIGH_RISK_SOROBAN_FNS.has(aeFn) && isSameAsOuter && !op.functionName) {
                score += 55;
                reasons.push(`Embedded Soroban auth entry grants HIGH-RISK "${aeFn}"${aeCid ? ` on ${shortId(aeCid)}` : ""}.`);
              }
              if (aeCid && !knownSet.has(aeCid) && !isSameAsOuter) {
                score += depth > 0 ? 30 : 25;
                reasons.push(`Embedded Soroban auth entry ${depth > 0 ? "sub-call " : ""}targets unverified contract ${shortId(aeCid)}.`);
              }
            }
            if (Array.isArray(ae.subInvocations)) {
              for (const sub of ae.subInvocations) visitTxAuth(sub, depth + 1);
            }
          };
          for (const ae of op.authEntries) visitTxAuth(ae, 0);
        }
      } else {
        plainSummary.push(`Operation: ${op.type}.`);
      }
    }
    if (ops.length === 0) {
      plainSummary.push("No operations detected in preview.");
    }
  }

  // 3. Live Soroban RPC simulation outcome
  if (simResult) {
    if (simResult.error) {
      score += 55;
      reasons.push(`Soroban simulation failed: ${String(simResult.error).slice(0, 120)}`);
    } else {
      if (Array.isArray(simResult.projectedTransfers) && simResult.projectedTransfers.length > 0) {
        const count = simResult.projectedTransfers.length;
        const hasApproval = simResult.projectedTransfers.some((e) => e.event === "approve");
        const hasClawOrBurn = simResult.projectedTransfers.some((e) => e.event === "burn" || e.event === "burn_from" || e.event === "clawback");
        plainSummary.push(`Simulation projects ${count} token event${count > 1 ? "s" : ""}.`);
        if (hasApproval) {
          score += 55;
          reasons.push("CRITICAL: Simulation grants token spending allowance (approve) to a spender!");
        }
        if (hasClawOrBurn) {
          score += 55;
          reasons.push("CRITICAL: Simulation burns or claws back token balance!");
        }
        if (simResult.hasUnexpectedOutflow) {
          score += 25;
          reasons.push("Simulation shows token outflow(s) or allowance grant — verify recipient/spender and amount.");
        }
      }
      if (Array.isArray(simResult.unverifiedContracts) && simResult.unverifiedContracts.length > 0) {
        score += 20;
        reasons.push(`Simulation touches unverified contract(s): ${simResult.unverifiedContracts.map(shortId).join(", ")}.`);
      }
      if (simResult.verifiedContract) {
        score = Math.max(0, score - 10);
        plainSummary.push(`Verified contract on ${network}.`);
      }
    }
  }

  score = Math.max(0, Math.min(100, score));
  const level = score >= 55 ? "DANGER" : (score >= 20 ? "CAUTION" : "SAFE");
  const headline =
    level === "DANGER"
      ? "High Risk — Review Carefully Before Signing"
      : (level === "CAUTION" ? "Moderate Risk — Verify Contract & Recipient" : "Low Risk — Looks Standard");

  return { level, score, headline, reasons, plainSummary };
}
