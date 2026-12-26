import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { fromHex, getAccountKey, hasPinVault, toHex, unlockPinVault } from "./crypto-ux.js";
import { CONTEXT_BYTES, CONTEXT_STR, getNet } from "./soroban-client.js";

const params = new URLSearchParams(location.search);
const reqId = params.get("reqId") || "";
const el = (id) => document.getElementById(id);

let pending = null;
let wallet = null;
let activeNet = getNet("testnet");
let needPasscode = false;

// v4.0.1: off-chain signatures are domain-separated from on-chain `__check_auth` /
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

/** v4.0.1: full, honest operation preview (asset, source, memo, fee-bump, dangerous ops). */
function describeTx(tx) {
  try {
    const inner = tx.innerTransaction || tx;
    const operations = (inner.operations || []).map((o) => {
      try {
        const out = { type: o.type, source: o.source || inner.source };
        if (o.destination) out.destination = String(o.destination);
        if (o.amount !== undefined) out.amount = String(o.amount);
        const asset = describeAsset(o.asset);
        if (asset) out.asset = asset;
        if (o.type === "setOptions") out.dangerous = "CHANGES SIGNERS / THRESHOLDS / MASTER WEIGHT";
        if (o.type === "accountMerge") out.dangerous = "MERGES ACCOUNT — 100% OF FUNDS LEAVE";
        if (o.type === "invokeHostFunction") out.note = "Soroban contract invocation (arbitrary contract logic)";
        if (o.type === "changeTrust") out.note = "Adds/removes a trustline";
        if (o.type === "payment" || o.type === "createAccount") out.note = "Moves funds";
        return out;
      } catch { return { type: o.type }; }
    });
    const memo = inner.memo && inner.memo.value ? `${inner.memo.type}:${inner.memo.value}` : "";
    return {
      network: `${activeNet.label} (${activeNet.network})`,
      source: inner.source,
      fee: String(inner.fee ?? ""),
      feeBump: tx.innerTransaction ? "YES — fee-bump wrapper present" : "no",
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

/** v4.0.1: fetch the signing secret one-shot from the service worker's RAM (never from the payload). */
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
    const isSigning = pending.method === "signTransaction" || pending.method === "signMessage";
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
      // v4.0.1: the wallet's own network is authoritative — a dApp can no longer force a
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
        // v4.0.1: an undecodable XDR used to leave the Sign button clickable after `catch {}`.
        el("req-badge").textContent = "UNDECODABLE";
        el("guard-status").textContent = "BLOCKED · Transaction Cannot Be Decoded";
        el("guard-status").className = "is-danger";
        el("req-payload").textContent = `Refusing to sign a transaction that cannot be decoded (${parseError}).\nRaw XDR (truncated): ${xdrStr.slice(0, 200)}`;
        el("btn-approve").disabled = true;
        return;
      }
      const preview = describeTx(decoded);
      el("req-payload").textContent = JSON.stringify(preview, null, 2);
      if (Array.isArray(preview.warnings) && preview.warnings.length) {
        el("guard-status").textContent = "DANGER · Ownership-Altering Operation";
        el("guard-status").className = "is-danger";
        el("guard-msg").textContent = `This transaction ${preview.warnings.join(" | ")}. Approve only if you fully trust this dApp.`;
      }
      el("btn-approve").textContent = "Sign TX";
    } else if (pending.method === "signMessage") {
      el("req-action-title").textContent = "Sign Message (Ed25519 / ML-DSA-44)";
      el("req-badge").textContent = "SIGN MSG";
      el("req-payload").textContent = String(pending.params?.message || "");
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
        const accounts = Array.isArray(unlocked.snapshot?.accounts) ? unlocked.snapshot.accounts : [];
        const targetKey = getAccountKey(wallet);
        decryptedAccount = accounts.find((a) => getAccountKey(a) === targetKey || (wallet.ownerPub && a.ownerPub === wallet.ownerPub))
          || unlocked.snapshot;
      } catch {
        okBtn.disabled = false;
        errEl.textContent = "Incorrect passcode — signature blocked.";
        errEl.classList.remove("hidden");
        el("approve-pass").select();
        return;
      }
    }

    let ownerSecret = decryptedAccount?.ownerSecret || "";
    if (!ownerSecret) ownerSecret = await requestSigningSecret();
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

    if (pending.method === "signMessage") {
      // v4.0.1: SEP-0053 domain prefix + dedicated ML-DSA context (no on-chain replay).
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

init();
