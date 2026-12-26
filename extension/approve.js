import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { fromHex, hasPinVault, renderQrSvg, toHex, verifyPinVaultPasscode } from "./crypto-ux.js";

const API_BASE = "https://bell.astroteam.site";
const params = new URLSearchParams(location.search);
const reqId = params.get("reqId") || "";
const el = (id) => document.getElementById(id);
const CONTEXT = new TextEncoder().encode("bell-wallet-v2");

let pending = null;
let wallet = null;
let decoyMode = false;
let needPasscode = false;
let needPasskey = false;
let pollTimer = null;

function resolveAndClose(payload) {
  if (pollTimer) clearInterval(pollTimer);
  chrome.runtime.sendMessage({ type: "EXT_RESOLVE_PENDING", reqId, ...payload }, () => { window.close(); });
}

function renderSafeQr(container, text) {
  const doc = new DOMParser().parseFromString(renderQrSvg(text), "image/svg+xml");
  container.replaceChildren(document.importNode(doc.documentElement, true));
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return toHex(new Uint8Array(buf));
}

async function verifyMobilePasskeyForDapp(summary) {
  const chHex = await sha256Hex(`bell-dapp:${wallet.walletId}:${pending.origin}:${pending.method}:${Date.now()}`);
  const r = await fetch(`${API_BASE}/api/passkey-bridge/create`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      action: "verify",
      walletId: wallet.walletId,
      challengeHex: chHex,
      credIdHex: wallet.passkeyCredId || "",
      label: wallet.name || "Bell Wallet",
      summary,
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || "Could not start Mobile Passkey verification");
  const sid = d.sid;
  const hybridUrl = `${d.url}&hybrid=1`;
  renderSafeQr(el("approve-pk-qr"), d.url);
  el("approve-pk-card").classList.remove("hidden");
  el("btn-approve-hybrid").onclick = () => chrome.tabs.create({ url: hybridUrl });
  el("approve-pk-card").scrollIntoView({ behavior: "smooth", block: "center" });

  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 180_000;
    pollTimer = setInterval(async () => {
      const rem = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      el("approve-pk-status").textContent = `Waiting for phone approval… (${rem}s)`;
      if (rem <= 0) {
        clearInterval(pollTimer);
        reject(new Error("Mobile Passkey approval expired"));
        return;
      }
      try {
        const pr = await fetch(`${API_BASE}/api/passkey-bridge/${encodeURIComponent(sid)}`);
        const pd = await pr.json().catch(() => ({}));
        if (pd.status === "completed" && pd.result) {
          clearInterval(pollTimer);
          resolve(pd.result);
        } else if (pd.status === "cancelled" || pr.status === 404) {
          clearInterval(pollTimer);
          reject(new Error("Mobile Passkey approval cancelled"));
        }
      } catch {}
    }, 1500);
  });
}

function init() {
  if (!reqId) { el("req-origin").textContent = "Missing request ID"; el("btn-approve").disabled = true; return; }
  chrome.runtime.sendMessage({ type: "EXT_GET_PENDING", reqId }, async (resp) => {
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
    const isSigning = pending.method === "signTransaction" || pending.method === "signMessage";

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
      const pkTag = wallet.passkeyCredId ? " + Mobile Passkey" : "";
      el("guard-status").textContent = wallet.mode === 1 ? `Pre-Flight Guard: PQ Shield (ML-DSA-44)${pkTag}` : `Pre-Flight Guard: Standard Mode${pkTag}`;
      el("guard-status").className = "is-ok";
      el("guard-msg").textContent = isSigning
        ? "Requires active security verification before signing. Private keys never leave Bell Wallet."
        : "Private keys never leave Bell Wallet Extension.";
      el("wallet-info").textContent = `Contract: ${wallet.walletId}\nOwner: ${wallet.ownerPub}`;
    }

    if (wallet && isSigning && !decoyMode && !(wallet.frozen || wallet.duress)) {
      needPasscode = await hasPinVault();
      needPasskey = Boolean(wallet.passkeyCredId);
      if (needPasscode) el("approve-auth-card").classList.remove("hidden");
    }

    if (pending.method === "requestAccess") {
      el("req-action-title").textContent = "Connect Bell Wallet";
      el("req-badge").textContent = "CONNECT";
      el("req-payload").textContent = JSON.stringify({
        permissions: ["View Stellar Owner & Contract ID", "View Standard / PQ Shield status", "Request signatures with explicit per-TX confirmation"],
        network: "Stellar Protocol 30 Testnet",
      }, null, 2);
      el("btn-approve").textContent = "Connect";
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
      el("btn-approve").textContent = needPasskey ? "Verify & Sign TX" : "Sign TX";
    } else if (pending.method === "signMessage") {
      el("req-action-title").textContent = "Sign Message (ML-DSA-44 / Ed25519)";
      el("req-badge").textContent = "SIGN MSG";
      el("req-payload").textContent = String(pending.params?.message || "");
      el("btn-approve").textContent = needPasskey ? "Verify & Sign" : "Sign Message";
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
      resolveAndClose({ approved: true, result: { address: wallet.ownerPub, walletId: wallet.walletId, mode: decoyMode ? "STANDARD" : (wallet.mode === 1 ? "PQ_SHIELD" : "STANDARD"), postQuantum: !decoyMode && wallet.mode === 1, network: "TESTNET" } });
      return;
    }
    if (needPasscode) {
      const entered = (el("approve-pass").value || "").trim();
      if (!entered) {
        errEl.textContent = "Enter your Wallet Passcode before signing.";
        errEl.classList.remove("hidden");
        el("approve-pass").focus();
        return;
      }
      okBtn.disabled = true;
      const valid = await verifyPinVaultPasscode(entered);
      if (!valid) {
        okBtn.disabled = false;
        errEl.textContent = "Incorrect passcode — signature blocked.";
        errEl.classList.remove("hidden");
        el("approve-pass").select();
        return;
      }
    }
    if (needPasskey) {
      okBtn.disabled = true;
      await verifyMobilePasskeyForDapp(`Approve ${pending.method} from ${pending.origin}`);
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
    okBtn.disabled = false;
    errEl.textContent = err?.message || "Signing failed";
    errEl.classList.remove("hidden");
  }
});
init();
