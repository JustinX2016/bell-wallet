// Bell Wallet Pre-Sign Risk Radar (Pure ESM, Zero DOM, Zero innerHTML).
// Translates raw Soroban/Horizon approval requests into plain-language summaries
// and SAFE / CAUTION / DANGER risk verdicts.

const KNOWN_DANGEROUS_OPS = new Set(["accountMerge", "setOptions"]);
const SENSITIVE_SOROBAN_FNS = new Set(["transfer", "transfer_from", "approve", "burn", "burn_from", "set_owner", "rotate_owner", "upgrade"]);

function shortId(id) {
  const s = String(id || "");
  if (s.length <= 14) return s;
  return `${s.slice(0, 6)}…${s.slice(-6)}`;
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
    plainSummary.push("Authorizes a Soroban smart-contract sub-invocation (SEP-43 Auth Entry).");
    const contractId = String(authEntry?.rootInvocation?.contractAddress || authEntry?.contract || "");
    const fnName = String(authEntry?.rootInvocation?.functionName || authEntry?.fnName || "");
    if (contractId) {
      const trusted = knownSet.has(contractId);
      if (trusted) {
        plainSummary.push(`Targets verified Bell / Stellar contract ${shortId(contractId)}.`);
      } else {
        score += 25;
        reasons.push(`Auth entry targets unverified contract ${shortId(contractId)}.`);
        plainSummary.push(`Invokes ${fnName || "function"}() on ${shortId(contractId)}.`);
      }
    }
    if (SENSITIVE_SOROBAN_FNS.has(fnName)) {
      score += 20;
      reasons.push(`Auth entry requests sensitive function "${fnName}".`);
    }
  } else if (method === "signTransaction" && preview && typeof preview === "object") {
    const ops = Array.isArray(preview.operations) ? preview.operations : [];
    const feeStroops = Number(preview.fee || 0);
    if (Number.isFinite(feeStroops) && feeStroops > 10_000_000) {
      score += 25;
      reasons.push(`Unusually high network fee (${(feeStroops / 1e7).toFixed(2)} XLM).`);
    }
    if (preview.feeBump && String(preview.feeBump).startsWith("YES")) {
      score += 10;
      reasons.push("Transaction is wrapped in a Fee-Bump envelope.");
    }
    for (const op of ops) {
      if (KNOWN_DANGEROUS_OPS.has(op.type)) {
        score += 75;
        reasons.push(`DANGER: ${op.type} can permanently alter ownership or empty this account.`);
        plainSummary.push(`High-risk account operation: ${op.type}.`);
      } else if (op.type === "payment" || op.type === "createAccount") {
        const assetName = op.asset || "XLM";
        plainSummary.push(`Sends ${op.amount ?? "?"} ${assetName} to ${shortId(op.destination)}.`);
        score += 10;
      } else if (op.type === "changeTrust") {
        plainSummary.push(`Updates trustline for ${op.asset || "token"}.`);
        score += 10;
      } else if (op.type === "invokeHostFunction") {
        plainSummary.push("Calls a Soroban smart contract function.");
        score += 15;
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
    } else if (simResult.verifiedContract) {
      score = Math.max(0, score - 10);
      plainSummary.push(`Verified contract on ${network}.`);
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
