import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { fromHex, toHex } from "./crypto-ux.js";

const params = new URLSearchParams(location.search);
const reqId = params.get("reqId") || "";
const el = (id) => document.getElementById(id);
const CONTEXT = new TextEncoder().encode("bell-wallet-v2");

let pending = null;
let wallet = null;
let decoyMode = false;

function resolveAndClose(payload) {
  chrome.runtime.sendMessage({ type: "EXT_RESOLVE_PENDING", reqId, ...payload }, () => { window.close(); });
}

function init() {
  if (!reqId) { el("req-origin").textContent = "Missing request ID"; el("btn-approve").disabled = true; return; }
  chrome.runtime.sendMessage({ type: "EXT_GET_PENDING", reqId }, (resp) => {
    if (!resp || !resp.ok) { el("req-origin").textContent = resp?.error || "Request expired"; el("btn-approve").disabled = true; return; }
    pending = resp.request;
    wallet = resp.wallet;
    decoyMode = Boolean(resp.decoyMode);

    el("req-origin").textContent = pending.origin;
    el("req-title").textContent = pending.title || "";
    const av = el("origin-avatar");
    if (av) {
      try { av.textContent = (new URL(pending.origin).hostname.replace(/^www\./, "")[0] || "D").toUpperCase(); } catch { av.textContent = "D"; }
    }
    const isHttps = pending.origin.startsWith("https://") || pending.origin.startsWith("http://localhost") || pending.origin.startsWith("http://127.0.0.1");

    if (!wallet) {
      el("guard-status").textContent = "Wallet Locked";
      el("guard-status").className = "is-warn";
      el("guard-msg").textContent = "Open the Bell Wallet extension icon on your toolbar to unlock or complete guided setup first.";
      el("wallet-info").textContent = "Locked";
      el("btn-approve").disabled = true;
    } else if (wallet.frozen || wallet.duress) {
      el("guard-status").textContent = "BLOCKED · Wallet is Frozen / Duress Locked";
      el("guard-status").className = "is-danger";
      el("guard-msg").textContent = "Pre-Flight Guard blocks dApp signing requests while the wallet is frozen.";
      el("wallet-info").textContent = `${wallet.walletId} (FROZEN)`;
      el("btn-approve").disabled = pending.method !== "requestAccess";
    } else if (!isHttps) {
      el("guard-status").textContent = "WARNING · Non-HTTPS Origin";
      el("guard-status").className = "is-warn";
      el("guard-msg").textContent = "Approve only if this is a trusted local development environment.";
      el("wallet-info").textContent = `Contract: ${wallet.walletId}\nOwner: ${wallet.ownerPub}`;
    } else {
      el("guard-status").textContent = wallet.mode === 1 ? "Pre-Flight Guard: Safe · PQ Shield (ML-DSA-44)" : "Pre-Flight Guard: Safe · Standard Mode";
      el("guard-status").className = "is-ok";
      el("guard-msg").textContent = "Private keys never leave Bell Wallet Extension.";
      el("wallet-info").textContent = `Contract: ${wallet.walletId}\nOwner: ${wallet.ownerPub}`;
    }

    if (pending.method === "requestAccess") {
      el("req-action-title").textContent = "Connect Bell Wallet";
      el("req-badge").textContent = "CONNECT";
      el("req-payload").textContent = JSON.stringify({
        permissions: ["View Stellar Owner & Contract ID", "View Standard / PQ Shield status", "Request signatures with explicit per-TX confirmation"],
        network: "Stellar Protocol 30 Testnet",
      }, null, 2);
      el("btn-approve").textContent = "Approve Connection";
    } else if (pending.method === "signTransaction") {
      el("req-action-title").textContent = "Sign Stellar Transaction (XDR)";
      el("req-badge").textContent = "SIGN TX";
      const xdrStr = String(pending.params?.xdr || "");
      let preview = { xdrLength: xdrStr.length, preview: xdrStr.slice(0, 120) };
      try {
        const tx = window.StellarSdk.TransactionBuilder.fromXDR(xdrStr, pending.params?.networkPassphrase || "Test SDF Network ; September 2015");
        preview = { source: tx.source, fee: tx.fee, operations: (tx.operations || []).map((o) => ({ type: o.type, destination: o.destination, amount: o.amount })) };
      } catch {}
      el("req-payload").textContent = JSON.stringify(preview, null, 2);
      el("btn-approve").textContent = "Sign Transaction";
    } else if (pending.method === "signMessage") {
      el("req-action-title").textContent = "Sign Message (ML-DSA-44 / Ed25519)";
      el("req-badge").textContent = "SIGN MSG";
      el("req-payload").textContent = String(pending.params?.message || "");
      el("btn-approve").textContent = "Sign Message";
    }
  });
}

el("btn-reject").addEventListener("click", () => resolveAndClose({ approved: false, error: "User rejected request in Bell Wallet" }));
el("btn-approve").addEventListener("click", () => {
  if (!pending || !wallet) return;
  try {
    if (pending.method === "requestAccess") {
      resolveAndClose({ approved: true, result: { address: wallet.ownerPub, walletId: wallet.walletId, mode: decoyMode ? "STANDARD" : (wallet.mode === 1 ? "PQ_SHIELD" : "STANDARD"), postQuantum: !decoyMode && wallet.mode === 1, network: "TESTNET" } });
      return;
    }
    if (pending.method === "signTransaction") {
      if (decoyMode) { resolveAndClose({ approved: false, error: "Account balance insufficient" }); return; }
      const kp = window.StellarSdk.Keypair.fromSecret(wallet.ownerSecret);
      const tx = window.StellarSdk.TransactionBuilder.fromXDR(String(pending.params?.xdr || ""), pending.params?.networkPassphrase || "Test SDF Network ; September 2015");
      tx.sign(kp);
      resolveAndClose({ approved: true, result: { signedXdr: tx.toXDR(), signerAddress: kp.publicKey() } });
      return;
    }
    if (pending.method === "signMessage") {
      const msgBytes = new TextEncoder().encode(String(pending.params?.message || ""));
      if (wallet.pqSkHex && !decoyMode && pending.params?.algorithm !== "ed25519") {
        const sig = ml_dsa44.sign(msgBytes, fromHex(wallet.pqSkHex), { context: CONTEXT });
        resolveAndClose({ approved: true, result: { algorithm: "ML-DSA-44", context: "bell-wallet-v2", publicKeyHex: wallet.pqPkHex, signatureHex: toHex(sig) } });
      } else {
        const kp = window.StellarSdk.Keypair.fromSecret(wallet.ownerSecret);
        resolveAndClose({ approved: true, result: { algorithm: "Ed25519", publicKey: kp.publicKey(), signatureHex: toHex(new Uint8Array(kp.sign(msgBytes))) } });
      }
    }
  } catch (err) {
    resolveAndClose({ approved: false, error: err?.message || "Signing failed" });
  }
});
init();
