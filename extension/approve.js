import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { fromHex, getAccountKey, hasPinVault, toHex, unlockPinVault } from "./crypto-ux.js";
import { CONTEXT_BYTES, CONTEXT_STR, getNet } from "./soroban-client.js";
import { WALLET_CONFIG } from "./config.js";
import { assessApprovalRisk } from "./modules/risk-radar.js";

const params = new URLSearchParams(location.search);
const reqId = params.get("reqId") || "";
const el = (id) => document.getElementById(id);

let pending = null;
let wallet = null;
let activeNet = getNet("testnet");
let needPasscode = false;

// v4.1.0: off-chain signatures are domain-separated from on-chain `__check_auth` /
// `authorize_guardian` (CONTEXT "bell-wallet-v2") to kill cross-protocol replay.
const OFFCHAIN_CONTEXT_STR = "bell-wallet-offchain-msg-v1";
const OFFCHAIN_CONTEXT = new TextEncoder().encode(OFFCHAIN_CONTEXT_STR);
// SEP-0053 standard prefix for Stellar signed messages.
const SEP53_PREFIX_STR = "Stellar Signed Message:\n";
const SEP53_PREFIX = new TextEncoder().encode(SEP53_PREFIX_STR);

function sep53Payload(message) {
  const msg = new TextEncoder().encode(String(message || ""));
  const out = new Uint8Array(SEP53_PREFIX.length + msg.length);
  out.set(SEP53_PREFIX, 0);
  out.set(msg, SEP53_PREFIX.length);
  return out;
}

function describeAsset(asset) {
  try {
    if (!asset) return undefined;
    if (asset.isNative && asset.isNative()) return "XLM (native)";
    return `${asset.getCode ? asset.getCode() : "?"}:${asset.getIssuer ? asset.getIssuer() : "?"}`;
  } catch { return "unknown"; }
}

/** v4.1.0 / v4.7.1: full, honest operation preview (asset, source, memo, fee-bump sponsor/fee, dangerous ops). */
function describeTx(tx) {
  try {
    const isFeeBump = Boolean(tx.innerTransaction);
    const inner = tx.innerTransaction || tx;
    const operations = (inner.operations || []).map((o) => {
      try {
        const out = { type: o.type, source: o.source || inner.source };
        if (o.destination) out.destination = String(o.destination);
        if (o.amount !== undefined) out.amount = String(o.amount);
        if (o.startingBalance !== undefined) out.amount = String(o.startingBalance);
        const asset = describeAsset(o.asset);
        if (asset) out.asset = asset;
        if (o.sendAsset) out.sendAsset = describeAsset(o.sendAsset);
        if (o.sendAmount !== undefined) out.sendAmount = String(o.sendAmount);
        if (o.sendMax !== undefined) out.sendMax = String(o.sendMax);
        if (o.destAsset) out.destAsset = describeAsset(o.destAsset);
        if (o.destMin !== undefined) out.destMin = String(o.destMin);
        if (o.destAmount !== undefined) out.destAmount = String(o.destAmount);
        if (o.selling) out.selling = describeAsset(o.selling);
        if (o.buying) out.buying = describeAsset(o.buying);
        if (o.buyAmount !== undefined) out.buyAmount = String(o.buyAmount);
        if (o.price !== undefined) out.price = typeof o.price === "object" && o.price !== null ? `${o.price.n}/${o.price.d}` : String(o.price);
        if (o.offerId !== undefined) out.offerId = String(o.offerId);
        if (o.line) out.asset = describeAsset(o.line);
        if (o.limit !== undefined) out.limit = String(o.limit);
        if (o.type === "setOptions") {
          out.dangerous = "CHANGES SIGNERS / THRESHOLDS / MASTER WEIGHT";
          if (o.masterWeight !== undefined) out.masterWeight = o.masterWeight;
          if (o.lowThreshold !== undefined) out.lowThreshold = o.lowThreshold;
          if (o.medThreshold !== undefined) out.medThreshold = o.medThreshold;
          if (o.highThreshold !== undefined) out.highThreshold = o.highThreshold;
          if (o.signer) out.signer = o.signer;
        }
        if (o.type === "accountMerge") out.dangerous = "MERGES ACCOUNT — 100% OF FUNDS LEAVE";
        if (o.type === "clawback" || o.type === "clawbackClaimableBalance") out.dangerous = "CLAWS BACK ASSET BALANCE";
        if (String(o.type).startsWith("revoke")) out.dangerous = "REVOKES LEDGER SPONSORSHIP";
        if (o.type === "invokeHostFunction") {
          out.note = "Soroban contract invocation (arbitrary contract logic)";
          try {
            const cf = o.func?.invokeContract?.();
            if (cf) {
              out.contractId = window.StellarSdk.Address.fromScAddress(cf.contractAddress()).toString();
              out.functionName = cf.functionName().toString("utf8");
              out.args = (cf.args() || []).map(safeScValToJs);
            }
          } catch { /* non-invokeContract host fn */ }
        }
        if (o.type === "changeTrust") out.note = o.limit === "0" ? "Removes a trustline" : "Adds/updates a trustline";
        if (o.type === "payment" || o.type === "createAccount") out.note = "Moves funds";
        return out;
      } catch { return { type: o.type }; }
    });
    const memo = inner.memo && inner.memo.value ? `${inner.memo.type}:${inner.memo.value}` : "";
    return {
      network: `${activeNet.label} (${activeNet.network})`,
      source: inner.source,
      fee: String(inner.fee ?? ""),
      feeBump: isFeeBump ? "YES — fee-bump wrapper present" : "no",
      ...(isFeeBump ? { feeBumpFee: String(tx.fee ?? ""), feeSource: String(tx.feeSource ?? "") } : {}),
      timeBounds: inner.timeBounds || null,
      memo,
      operations,
      warnings: operations.filter((o) => o.dangerous).map((o) => `${o.type}: ${o.dangerous}`),
    };
  } catch (e) {
    return { network: activeNet.label, error: `preview failed: ${e?.message || "unknown"}` };
  }
}

function resolveAndClose(payload) {
  chrome.runtime.sendMessage({ type: "EXT_RESOLVE_PENDING", reqId, ...payload }, () => { window.close(); });
}

/** v4.1.0: fetch the signing secret one-shot from the service worker's RAM (never from the payload). */
function requestSigningSecret() {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "EXT_GET_SIGNING_SECRET", reqId }, (r) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message || "Signing channel failed"));
        return;
      }
      if (!r || !r.ok || !r.ownerSecret) {
        reject(new Error((r && r.error) || "Signing secret unavailable — unlock Bell Wallet again."));
        return;
      }
      resolve(String(r.ownerSecret));
    });
  });
}

function renderRiskRadar(input) {
  const box = el("risk-radar-box");
  if (!box) return;
  const known = {
    walletId: WALLET_CONFIG.walletId,
    nativeSac: WALLET_CONFIG.nativeSac,
    circleUsdcSac: WALLET_CONFIG.circleUsdcSac,
    swapRouterId: WALLET_CONFIG.swapRouterId,
    yieldPoolId: WALLET_CONFIG.yieldPoolId,
    kernelId: WALLET_CONFIG.vaultOs?.kernelId,
    registryId: WALLET_CONFIG.vaultOs?.registryId,
    adaptive: WALLET_CONFIG.vaultOs?.modules?.adaptivePolicy?.id,
    canary: WALLET_CONFIG.vaultOs?.modules?.canaryGuard?.id,
    escrow: WALLET_CONFIG.vaultOs?.modules?.agentEscrow?.id,
    passkey: WALLET_CONFIG.vaultOs?.modules?.passkeyValidator?.id,
    velocity: WALLET_CONFIG.vaultOs?.modules?.velocityGuard?.id,
    gasSponsor: WALLET_CONFIG.vaultOs?.modules?.gasSponsor?.id,
    moneyPipes: WALLET_CONFIG.vaultOs?.modules?.moneyPipes?.id,
    socialRecovery: WALLET_CONFIG.vaultOs?.modules?.socialRecovery?.id,
  };
  const res = assessApprovalRisk({ ...input, knownContracts: known });
  box.classList.remove("hidden", "is-safe", "is-caution", "is-danger");
  box.classList.add(res.level === "DANGER" ? "is-danger" : (res.level === "CAUTION" ? "is-caution" : "is-safe"));
  const head = el("risk-radar-head");
  const pill = el("risk-radar-pill");
  if (head) head.textContent = res.headline;
  if (pill) {
    pill.textContent = `${res.level} · ${res.score}`;
    pill.className = `row-badge${res.level === "SAFE" ? " on" : (res.level === "DANGER" ? " off" : "")}`;
  }
  const sumUl = el("risk-radar-summary");
  if (sumUl) {
    sumUl.replaceChildren();
    for (const s of res.plainSummary) {
      const li = document.createElement("li");
      li.textContent = s;
      sumUl.appendChild(li);
    }
  }
  const rUl = el("risk-radar-reasons");
  if (rUl) {
    rUl.replaceChildren();
    for (const r of res.reasons) {
      const li = document.createElement("li");
      li.textContent = r;
      rUl.appendChild(li);
    }
  }
}

function init() {
  if (!reqId) {
    el("req-origin").textContent = "Missing request ID";
    el("btn-approve").disabled = true;
    return;
  }
  chrome.runtime.sendMessage({ type: "EXT_GET_PENDING", reqId }, async (resp) => {
    if (!resp || !resp.ok) {
      el("req-origin").textContent = resp?.error || "Request expired";
      el("btn-approve").disabled = true;
      return;
    }
    pending = resp.request;
    wallet = resp.wallet;
    activeNet = getNet(resp.network?.id || resp.network?.network || "testnet");

    el("req-origin").textContent = pending.origin;
    el("req-title").textContent = pending.title || "";
    const av = el("origin-avatar");
    if (av) {
      try { av.textContent = (new URL(pending.origin).hostname.replace(/^www\./, "")[0] || "D").toUpperCase(); } catch { av.textContent = "D"; }
    }

    const isHttps = pending.origin.startsWith("https://")
      || pending.origin.startsWith("http://localhost")
      || pending.origin.startsWith("http://127.0.0.1");
    const isSigning = pending.method === "signTransaction" || pending.method === "signMessage" || pending.method === "signAuthEntry";
    const walletSummaryLines = [];
    if (wallet) {
      walletSummaryLines.push(`Network:  Stellar ${activeNet.label} (${activeNet.network})`);
      walletSummaryLines.push(`Checking: ${wallet.ownerPub || "—"}`);
      if (wallet.walletId) walletSummaryLines.push(`Vault:    ${wallet.walletId}`);
    }

    if (!wallet) {
      el("guard-status").textContent = "Wallet Locked";
      el("guard-status").className = "is-warn";
      el("guard-msg").textContent = "Open the Bell Wallet extension icon on your toolbar to unlock or complete setup first.";
      el("wallet-info").textContent = "Locked";
      el("btn-approve").disabled = true;
    } else if (wallet.frozen) {
      el("guard-status").textContent = "BLOCKED · Quantum Vault is Frozen";
      el("guard-status").className = "is-danger";
      el("guard-msg").textContent = "Pre-Flight Guard blocks dApp signing requests while the wallet is frozen.";
      el("wallet-info").textContent = `${walletSummaryLines.join("\n")}\nStatus:   FROZEN`;
      el("btn-approve").disabled = pending.method !== "requestAccess";
    } else if (!isHttps) {
      el("guard-status").textContent = "WARNING · Non-HTTPS Origin";
      el("guard-status").className = "is-warn";
      el("guard-msg").textContent = "Approve only if this is a trusted local development environment.";
      el("wallet-info").textContent = walletSummaryLines.join("\n");
    } else {
      const shieldTag = wallet.walletId && wallet.mode === 1 ? "Checking + Quantum Shield (ML-DSA-44)" : "Checking (G…) Direct";
      el("guard-status").textContent = `Pre-Flight Guard: ${shieldTag}`;
      el("guard-status").className = "is-ok";
      el("guard-msg").textContent = isSigning
        ? "Confirm your Browser Passcode before signing. Private keys never leave Bell Wallet."
        : "Shares public addresses only. Private keys never leave Bell Wallet Extension.";
      el("wallet-info").textContent = walletSummaryLines.join("\n");
    }

    if (wallet && isSigning && !wallet.frozen) {
      needPasscode = await hasPinVault();
      if (needPasscode) el("approve-auth-card").classList.remove("hidden");
    }

    if (pending.method === "requestAccess") {
      el("req-action-title").textContent = "Connect Bell Wallet";
      el("req-badge").textContent = "CONNECT";
      el("req-payload").textContent = JSON.stringify({
        permissions: [
          "View Stellar Checking Address (G…) & Vault ID (C…)",
          "View active network & Quantum Shield status",
          "Request transaction/message signatures with explicit confirmation",
        ],
        network: `Stellar ${activeNet.label} (${activeNet.network})`,
      }, null, 2);
      el("btn-approve").textContent = "Connect";
    } else if (pending.method === "signTransaction") {
      el("req-action-title").textContent = "Sign Stellar Transaction (XDR)";
      el("req-badge").textContent = "SIGN TX";
      const xdrStr = String(pending.params?.xdr || "");
      // v4.1.0: the wallet's own network is authoritative — a dApp can no longer force a
      // different network passphrase (e.g. sign a Mainnet TX while the wallet shows Testnet).
      const netMismatch = Boolean(pending.params?.networkPassphrase)
        && pending.params.networkPassphrase !== activeNet.passphrase;
      if (netMismatch) {
        el("req-badge").textContent = "NETWORK BLOCK";
        el("guard-status").textContent = "BLOCKED · Network Passphrase Mismatch";
        el("guard-status").className = "is-danger";
        el("req-payload").textContent = `The dApp requested "${pending.params.networkPassphrase}" but this wallet is on "${activeNet.passphrase}". Signing is disabled.`;
        el("btn-approve").disabled = true;
        return;
      }
      let decoded = null;
      let parseError = "";
      try {
        decoded = window.StellarSdk.TransactionBuilder.fromXDR(xdrStr, activeNet.passphrase);
      } catch (e) {
        parseError = e?.message || "unparseable XDR";
      }
      if (parseError) {
        // v4.1.0: an undecodable XDR used to leave the Sign button clickable after `catch {}`.
        el("req-badge").textContent = "UNDECODABLE";
        el("guard-status").textContent = "BLOCKED · Transaction Cannot Be Decoded";
        el("guard-status").className = "is-danger";
        el("req-payload").textContent = `Refusing to sign a transaction that cannot be decoded (${parseError}).\nRaw XDR (truncated): ${xdrStr.slice(0, 200)}`;
        el("btn-approve").disabled = true;
        return;
      }
      const preview = describeTx(decoded);
      el("req-payload").textContent = JSON.stringify(preview, null, 2);
      renderRiskRadar({ method: "signTransaction", origin: pending.origin, network: activeNet.id, preview });
      if (Array.isArray(preview.warnings) && preview.warnings.length) {
        el("guard-status").textContent = "DANGER · Ownership-Altering Operation";
        el("guard-status").className = "is-danger";
        el("guard-msg").textContent = `This transaction ${preview.warnings.join(" | ")}. Approve only if you fully trust this dApp.`;
      }
      el("btn-approve").textContent = "Sign TX";
      const hasSorobanOp = (preview.operations || []).some((o) => o.type === "invokeHostFunction");
      if (hasSorobanOp && wallet && !wallet.frozen) {
        el("btn-approve").disabled = true;
        el("btn-approve").textContent = "Simulating…";
        simulateSorobanPreview(decoded, xdrStr, preview).catch(() => {});
      }
    } else if (pending.method === "signAuthEntry") {
      el("req-action-title").textContent = "Sign Soroban Auth Entry (SEP-43)";
      el("req-badge").textContent = "AUTH ENTRY";
      const netMismatch = Boolean(pending.params?.networkPassphrase)
        && pending.params.networkPassphrase !== activeNet.passphrase;
      if (netMismatch) {
        el("req-badge").textContent = "NETWORK BLOCK";
        el("guard-status").textContent = "BLOCKED · Network Passphrase Mismatch";
        el("guard-status").className = "is-danger";
        el("req-payload").textContent = `The dApp requested "${pending.params.networkPassphrase}" but this wallet is on "${activeNet.passphrase}". Signing is disabled.`;
        el("btn-approve").disabled = true;
        return;
      }
      const entryB64 = String(pending.params?.entryPreimageXdr || pending.params?.authEntryXdr || "");
      const parsedEntry = await describeAuthEntry(entryB64);
      el("req-payload").textContent = JSON.stringify(parsedEntry, null, 2);
      renderRiskRadar({ method: "signAuthEntry", origin: pending.origin, network: activeNet.id, authEntry: parsedEntry });
      if (!parsedEntry.parsed || parsedEntry.error || parsedEntry.networkMatch === false) {
        el("req-badge").textContent = parsedEntry.networkMatch === false ? "NETWORK BLOCK" : "UNDECODABLE";
        el("guard-status").textContent = parsedEntry.networkMatch === false
          ? "BLOCKED · Auth Entry Network ID Mismatch"
          : "BLOCKED · Invalid Soroban Auth Entry";
        el("guard-status").className = "is-danger";
        el("guard-msg").textContent = parsedEntry.error || "Refusing to blind-sign an unverified HashIdPreimage.";
        el("btn-approve").disabled = true;
        return;
      }
      el("btn-approve").textContent = "Sign Auth Entry";
    } else if (pending.method === "signMessage") {
      el("req-action-title").textContent = "Sign Message (Ed25519 / ML-DSA-44)";
      el("req-badge").textContent = "SIGN MSG";
      el("req-payload").textContent = String(pending.params?.message || "");
      renderRiskRadar({ method: "signMessage", origin: pending.origin, network: activeNet.id });
      el("btn-approve").textContent = "Sign Message";
    }
  });
}

el("btn-reject").addEventListener("click", () => resolveAndClose({ approved: false, error: "User rejected request in Bell Wallet" }));

el("btn-approve").addEventListener("click", async () => {
  if (!pending || !wallet) return;
  const errEl = el("approve-err");
  const okBtn = el("btn-approve");
  errEl.classList.add("hidden");
  try {
    if (pending.method === "requestAccess") {
      resolveAndClose({
        approved: true,
        result: {
          address: wallet.ownerPub,
          walletId: wallet.walletId || "",
          mode: wallet.walletId && wallet.mode === 1 ? "PQ_SHIELD" : "STANDARD",
          postQuantum: Boolean(wallet.walletId && wallet.mode === 1),
          network: activeNet.network,
          networkId: activeNet.id,
        },
      });
      return;
    }

    let decryptedAccount = null;
    if (needPasscode) {
      const entered = el("approve-pass").value || "";
      if (!entered) {
        errEl.textContent = "Enter your Browser Passcode before signing.";
        errEl.classList.remove("hidden");
        el("approve-pass").focus();
        return;
      }
      okBtn.disabled = true;
      try {
        const unlocked = await unlockPinVault(entered);
        // HIGH-01: Duress PIN MUST lock session and reject dApp signing — NEVER fall back to RAM key!
        if (!unlocked || unlocked.mode !== "normal") {
          el("approve-pass").value = "";
          if (unlocked?.mode === "duress") {
            chrome.runtime.sendMessage({ type: "EXT_LOCK_SESSION" }, () => {
              resolveAndClose({ approved: false, error: "User rejected request in Bell Wallet" });
            });
            return;
          }
          throw new Error("Unlock returned non-normal mode");
        }
        const accounts = Array.isArray(unlocked.snapshot?.accounts) ? unlocked.snapshot.accounts : [];
        const targetKey = getAccountKey(wallet);
        decryptedAccount = accounts.find((a) => getAccountKey(a) === targetKey || (wallet.ownerPub && a.ownerPub === wallet.ownerPub))
          || unlocked.snapshot;
        if (!decryptedAccount?.ownerSecret) {
          throw new Error("Passcode verification did not yield a signing key.");
        }
      } catch {
        okBtn.disabled = false;
        errEl.textContent = "Incorrect passcode — signature blocked.";
        errEl.classList.remove("hidden");
        el("approve-pass").select();
        return;
      }
    }

    let ownerSecret = decryptedAccount?.ownerSecret || "";
    if (!ownerSecret && !needPasscode) ownerSecret = await requestSigningSecret();
    if (!ownerSecret) throw new Error("Signing secret unavailable — unlock Bell Wallet again.");

    if (pending.method === "signTransaction") {
      if (pending.params?.networkPassphrase && pending.params.networkPassphrase !== activeNet.passphrase) {
        throw new Error("Network passphrase mismatch — signing blocked.");
      }
      const kp = window.StellarSdk.Keypair.fromSecret(ownerSecret);
      const tx = window.StellarSdk.TransactionBuilder.fromXDR(String(pending.params?.xdr || ""), activeNet.passphrase);
      tx.sign(kp);
      resolveAndClose({ approved: true, result: { signedXdr: tx.toXDR(), signerAddress: kp.publicKey() } });
      return;
    }

    if (pending.method === "signAuthEntry") {
      if (pending.params?.networkPassphrase && pending.params.networkPassphrase !== activeNet.passphrase) {
        throw new Error("Network passphrase mismatch — signing blocked.");
      }
      const preimageB64 = String(pending.params?.entryPreimageXdr || pending.params?.authEntryXdr || "").trim();
      if (!preimageB64) throw new Error("Missing auth entry preimage XDR");
      const check = await describeAuthEntry(preimageB64);
      if (!check.parsed || check.error || check.networkMatch !== true) {
        throw new Error(check.error || "Invalid or cross-network Soroban authorization preimage — signing blocked.");
      }
      const rawBytes = b64ToBytes(preimageB64);
      const hashBuf = new Uint8Array(await crypto.subtle.digest("SHA-256", rawBytes));
      const kp = window.StellarSdk.Keypair.fromSecret(ownerSecret);
      const sigBytes = new Uint8Array(kp.sign(hashBuf));
      resolveAndClose({
        approved: true,
        result: {
          signedAuthEntry: bytesToB64(sigBytes),
          signerAddress: kp.publicKey(),
        },
      });
      return;
    }

    if (pending.method === "signMessage") {
      // v4.1.0: SEP-0053 domain prefix + dedicated ML-DSA context (no on-chain replay).
      const signedBytes = sep53Payload(pending.params?.message || "");
      const pqSkHex = decryptedAccount?.pqSkHex || "";
      const pqPkHex = decryptedAccount?.pqPkHex || wallet.pqPkHex || "";
      const wantPq = Boolean(pqSkHex && !wallet.coldPqMode && pending.params?.algorithm !== "ed25519");
      if (wantPq) {
        const sig = ml_dsa44.sign(signedBytes, fromHex(pqSkHex), { context: OFFCHAIN_CONTEXT });
        resolveAndClose({
          approved: true,
          result: {
            algorithm: "ML-DSA-44",
            context: OFFCHAIN_CONTEXT_STR,
            prefix: SEP53_PREFIX_STR,
            publicKeyHex: pqPkHex,
            signatureHex: toHex(sig),
          },
        });
      } else {
        const kp = window.StellarSdk.Keypair.fromSecret(ownerSecret);
        resolveAndClose({
          approved: true,
          result: {
            algorithm: "Ed25519",
            prefix: SEP53_PREFIX_STR,
            publicKey: kp.publicKey(),
            signatureHex: toHex(new Uint8Array(kp.sign(signedBytes))),
          },
        });
      }
    }
  } catch (err) {
    okBtn.disabled = false;
    errEl.textContent = err?.message || "Signing failed";
    errEl.classList.remove("hidden");
  }
});

function b64ToBytes(b64) {
  const bin = atob(String(b64 || "").trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function safeScValToJs(scVal) {
  try {
    const v = window.StellarSdk.scValToNative(scVal);
    if (typeof v === "bigint") return v.toString();
    return v;
  } catch {
    return "[complex ScVal]";
  }
}

function decodeInvocationNode(inv, depth = 0) {
  if (!inv) return null;
  if (depth > 8) throw new Error("Soroban auth entry nesting exceeds safe limit (8)");
  const node = {};
  try {
    const fn = inv.function?.();
    const cf = fn?.contractFn?.();
    if (cf) {
      node.contractId = window.StellarSdk.Address.fromScAddress(cf.contractAddress()).toString();
      node.functionName = cf.functionName().toString("utf8");
      node.args = (cf.args() || []).map(safeScValToJs);
    } else if (fn?.createContractHostFn?.() || fn?.createContractV2HostFn?.()) {
      node.functionName = "create_contract";
    } else {
      node.functionName = fn?.switch?.()?.name || "unknown";
    }
  } catch {
    node.functionName = "unparseable_invocation";
  }
  try {
    const subs = inv.subInvocations?.() || [];
    if (subs.length) {
      node.subInvocations = subs.map((s) => decodeInvocationNode(s, depth + 1)).filter(Boolean);
    }
  } catch { /* ignore */ }
  return node;
}

async function describeAuthEntry(entryB64) {
  const out = { network: `${activeNet.label} (${activeNet.network})`, bytes: 0, parsed: false };
  if (!entryB64) return { ...out, error: "Empty auth entry preimage" };
  try {
    const raw = b64ToBytes(entryB64);
    out.bytes = raw.length;
    if (!window.StellarSdk?.xdr?.HashIdPreimage) {
      return { ...out, error: "Stellar SDK HashIdPreimage decoder unavailable" };
    }
    const pre = window.StellarSdk.xdr.HashIdPreimage.fromXDR(entryB64, "base64");
    const disc = pre.switch?.()?.name || "";
    if (disc !== "envelopeTypeSorobanAuthorization") {
      return { ...out, envelopeType: disc, error: `Refusing non-Soroban-Authorization preimage (${disc || "unknown"})` };
    }
    const auth = pre.sorobanAuthorization?.();
    if (!auth) {
      return { ...out, error: "Missing sorobanAuthorization payload" };
    }
    const netIdRaw = auth.networkId?.();
    const expectedNet = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(activeNet.passphrase)),
    );
    const actualNetHex = netIdRaw ? toHex(new Uint8Array(netIdRaw)) : "";
    const expectedNetHex = toHex(expectedNet);
    out.networkIdHex = actualNetHex;
    out.networkMatch = Boolean(actualNetHex && actualNetHex === expectedNetHex);
    if (!out.networkMatch) {
      return {
        ...out,
        error: `Preimage networkId (${actualNetHex.slice(0, 12)}…) does not match active ${activeNet.label} (${expectedNetHex.slice(0, 12)}…)`,
      };
    }
    out.nonce = auth.nonce()?.toString?.() || "";
    out.signatureExpirationLedger = auth.signatureExpirationLedger?.() || 0;
    const rootNode = decodeInvocationNode(auth.invocation?.(), 0);
    if (!rootNode) {
      return { ...out, error: "Auth entry missing root invocation" };
    }
    out.contractId = rootNode.contractId || "";
    out.functionName = rootNode.functionName || "";
    out.args = rootNode.args || [];
    if (rootNode.subInvocations) out.subInvocations = rootNode.subInvocations;
    out.rootInvocation = rootNode;
    out.parsed = true;
    return out;
  } catch (e) {
    return { ...out, error: `Invalid Soroban Auth Entry XDR (${e?.message || "decode failed"})` };
  }
}

async function simulateSorobanPreview(decodedTx, txXdr, preview = null) {
  const box = el("sim-box");
  const st = el("sim-status");
  const det = el("sim-details");
  if (!box || !st || !det) return;
  box.classList.remove("hidden");
  st.textContent = "Simulating on Soroban RPC…";
  st.className = "is-ok";
  det.textContent = "";

  const rpcUrl = activeNet.rpcUrl || (activeNet.id === "mainnet" ? "https://mainnet.sorobanrpc.com" : "https://soroban-testnet.stellar.org");
  const inner = decodedTx.innerTransaction || decodedTx;
  const invokeOps = (inner.operations || []).filter((o) => o.type === "invokeHostFunction");
  const calls = invokeOps.map((invokeOp) => {
    const info = {};
    try {
      const hostFn = invokeOp?.func;
      const cf = hostFn?.invokeContract?.();
      if (cf) {
        info.contractId = window.StellarSdk.Address.fromScAddress(cf.contractAddress()).toString();
        info.function = cf.functionName().toString("utf8");
        info.args = (cf.args() || []).map(safeScValToJs);
      }
    } catch { /* fallback to RPC response only */ }
    return info;
  });

  let data = null;
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "simulateTransaction",
        params: { transaction: txXdr },
      }),
    });
    data = await res.json();
  } catch (err) {
    st.textContent = "Simulation unavailable (RPC unreachable — inspect carefully)";
    st.className = "is-warn";
    det.textContent = JSON.stringify({ calls, error: err?.message || "network error" }, null, 2);
    if (preview) {
      renderRiskRadar({
        method: "signTransaction",
        origin: pending.origin,
        network: activeNet.id,
        preview,
        simResult: { error: `RPC unreachable: ${err?.message || "network error"}` },
      });
    }
    el("btn-approve").disabled = false;
    el("btn-approve").textContent = "Sign TX (Unverified)";
    return;
  }

  const sim = data?.result || {};
  if (sim.error || data?.error) {
    const msg = sim.error || data?.error?.message || "Simulation reverted";
    st.textContent = "BLOCKED · Simulation Reverted (Do Not Blind-Sign)";
    st.className = "is-danger";
    el("guard-status").textContent = "BLOCKED · Transaction Fails Simulation";
    el("guard-status").className = "is-danger";
    el("btn-approve").disabled = true;
    el("btn-approve").textContent = "Simulation Failed";
    det.textContent = JSON.stringify({ calls, error: msg }, null, 2);
    if (preview) {
      renderRiskRadar({
        method: "signTransaction",
        origin: pending.origin,
        network: activeNet.id,
        preview,
        simResult: { error: msg },
      });
    }
    return;
  }

  const balanceChanges = [];
  for (const evB64 of (sim.events || [])) {
    try {
      const diag = window.StellarSdk.xdr.DiagnosticEvent.fromXDR(evB64, "base64");
      const ev = diag.event();
      const body = ev.body().v0();
      const topics = (body.topics() || []).map(safeScValToJs);
      if (topics[0] === "transfer" && topics.length >= 3) {
        const amt = safeScValToJs(body.data());
        balanceChanges.push({
          event: "transfer",
          from: String(topics[1]),
          to: String(topics[2]),
          amountRaw: String(amt),
        });
      }
    } catch { /* ignore non-SAC events */ }
  }
  const hasUnexpectedOutflow = balanceChanges.some((b) =>
    wallet && (b.from === wallet.ownerPub || (wallet.walletId && b.from === wallet.walletId)));

  st.textContent = `Simulation OK · minResourceFee: ${sim.minResourceFee || "0"} stroops`;
  st.className = "is-ok";
  det.textContent = JSON.stringify({
    rpc: rpcUrl,
    minResourceFee: sim.minResourceFee || "0",
    calls,
    projectedTransfers: balanceChanges,
  }, null, 2);
  if (preview) {
    renderRiskRadar({
      method: "signTransaction",
      origin: pending.origin,
      network: activeNet.id,
      preview,
      simResult: { projectedTransfers: balanceChanges, hasUnexpectedOutflow },
    });
  }
  el("btn-approve").disabled = false;
  el("btn-approve").textContent = "Sign TX";
}

init();
