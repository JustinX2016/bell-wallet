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

function resolveAndClose(payload) {
  chrome.runtime.sendMessage({ type: "EXT_RESOLVE_PENDING", reqId, ...payload }, () => { window.close(); });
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
      const passphrase = pending.params?.networkPassphrase || activeNet.passphrase;
      let preview = { network: activeNet.label, xdrLength: xdrStr.length, preview: xdrStr.slice(0, 120) };
      try {
        const tx = window.StellarSdk.TransactionBuilder.fromXDR(xdrStr, passphrase);
        preview = {
          network: activeNet.label,
          source: tx.source,
          fee: tx.fee,
          operations: (tx.operations || []).map((o) => ({ type: o.type, destination: o.destination, amount: o.amount })),
        };
      } catch {}
      el("req-payload").textContent = JSON.stringify(preview, null, 2);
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
      const entered = (el("approve-pass").value || "").trim();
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

    const ownerSecret = decryptedAccount?.ownerSecret || wallet.ownerSecret || "";
    if (!ownerSecret) throw new Error("Signing secret unavailable — unlock Bell Wallet again.");

    if (pending.method === "signTransaction") {
      const kp = window.StellarSdk.Keypair.fromSecret(ownerSecret);
      const passphrase = pending.params?.networkPassphrase || activeNet.passphrase;
      const tx = window.StellarSdk.TransactionBuilder.fromXDR(String(pending.params?.xdr || ""), passphrase);
      tx.sign(kp);
      resolveAndClose({ approved: true, result: { signedXdr: tx.toXDR(), signerAddress: kp.publicKey() } });
      return;
    }

    if (pending.method === "signMessage") {
      const msgBytes = new TextEncoder().encode(String(pending.params?.message || ""));
      const pqSkHex = decryptedAccount?.pqSkHex || "";
      const pqPkHex = decryptedAccount?.pqPkHex || wallet.pqPkHex || "";
      const wantPq = Boolean(pqSkHex && !wallet.coldPqMode && pending.params?.algorithm !== "ed25519");
      if (wantPq) {
        const sig = ml_dsa44.sign(msgBytes, fromHex(pqSkHex), { context: CONTEXT_BYTES });
        resolveAndClose({
          approved: true,
          result: { algorithm: "ML-DSA-44", context: CONTEXT_STR, publicKeyHex: pqPkHex, signatureHex: toHex(sig) },
        });
      } else {
        const kp = window.StellarSdk.Keypair.fromSecret(ownerSecret);
        resolveAndClose({
          approved: true,
          result: { algorithm: "Ed25519", publicKey: kp.publicKey(), signatureHex: toHex(new Uint8Array(kp.sign(msgBytes))) },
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
