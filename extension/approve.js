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
  chrome.runtime.sendMessage({ type: "EXT_RESOLVE_PENDING", reqId, ...payload }, () => {
    window.close();
  });
}

async function init() {
  if (!reqId) {
    el("req-origin").textContent = "Thiếu mã yêu cầu (reqId)";
    el("btn-approve").disabled = true;
    return;
  }

  chrome.runtime.sendMessage({ type: "EXT_GET_PENDING", reqId }, (resp) => {
    if (!resp || !resp.ok) {
      el("req-origin").textContent = resp?.error || "Yêu cầu đã hết hạn";
      el("btn-approve").disabled = true;
      return;
    }

    pending = resp.request;
    wallet = resp.wallet;
    decoyMode = Boolean(resp.decoyMode);

    el("req-origin").textContent = pending.origin;
    el("req-title").textContent = pending.title || "";

    const isHttps = pending.origin.startsWith("https://") || pending.origin.startsWith("http://localhost") || pending.origin.startsWith("http://127.0.0.1");
    if (!wallet) {
      el("guard-status").textContent = "Ví đang khóa!";
      el("guard-status").style.color = "#fbbf24";
      el("guard-msg").textContent = "Hãy mở icon Bell Wallet trên thanh công cụ trình duyệt để tạo ví hoặc nhập PIN 6 số mở khóa trước.";
      el("wallet-info").textContent = "Chưa mở khóa ví";
      el("btn-approve").disabled = true;
    } else if (wallet.frozen || wallet.duress) {
      el("guard-status").textContent = "CHẶN KÝ · Ví đang ở trạng thái Khóa Khẩn / Duress!";
      el("guard-status").style.color = "#f87171";
      el("guard-msg").textContent = "Pre-Flight Guard chặn toàn bộ yêu cầu ký từ dApp khi ví đang bị khóa bảo vệ.";
      el("wallet-info").textContent = `${wallet.walletId} (FROZEN)`;
      el("btn-approve").disabled = pending.method !== "requestAccess";
    } else if (!isHttps) {
      el("guard-status").textContent = "CẢNH BÁO · Origin không dùng HTTPS!";
      el("guard-status").style.color = "#fbbf24";
      el("guard-msg").textContent = "Chỉ phê duyệt nếu đây là môi trường phát triển tin cậy của bạn.";
      el("wallet-info").textContent = `Contract: ${wallet.walletId}\nOwner: ${wallet.ownerPub}`;
    } else {
      el("guard-status").textContent = wallet.mode === 1 ? "Pre-Flight Guard: An toàn · PQ Shield (ML-DSA-44)" : "Pre-Flight Guard: An toàn · Standard Mode";
      el("guard-status").style.color = "#99f6e4";
      el("guard-msg").textContent = "Khóa bí mật không bao giờ rời khỏi Bell Wallet Extension.";
      el("wallet-info").textContent = `Contract: ${wallet.walletId}\nOwner: ${wallet.ownerPub}`;
    }

    if (pending.method === "requestAccess") {
      el("req-action-title").textContent = "Yêu cầu kết nối Bell Wallet";
      el("req-badge").textContent = "CONNECT";
      el("req-payload").textContent = JSON.stringify({
        permissions: ["Xem địa chỉ ví Stellar & Contract ID", "Xem trạng thái chế độ Standard / PQ Shield", "Gửi yêu cầu ký giao dịch (có xác nhận từng lần)"],
        network: "Stellar Protocol 30 Testnet",
      }, null, 2);
      el("btn-approve").textContent = "Cho phép Kết nối";
    } else if (pending.method === "signTransaction") {
      el("req-action-title").textContent = "Yêu cầu ký giao dịch Stellar (XDR)";
      el("req-badge").textContent = "SIGN TX";
      const xdrStr = String(pending.params?.xdr || "");
      let preview = { xdrLength: xdrStr.length, xdrPreview: xdrStr.slice(0, 120) + (xdrStr.length > 120 ? "…" : "") };
      try {
        const sdk = window.StellarSdk;
        const tx = sdk.TransactionBuilder.fromXDR(xdrStr, pending.params?.networkPassphrase || "Test SDF Network ; September 2015");
        preview = {
          source: tx.source,
          fee: tx.fee,
          operationsCount: tx.operations?.length || 0,
          operations: (tx.operations || []).map((op) => ({ type: op.type, destination: op.destination || undefined, amount: op.amount || undefined })),
        };
      } catch { /* fallback preview */ }
      el("req-payload").textContent = JSON.stringify(preview, null, 2);
      el("btn-approve").textContent = "Ký Giao dịch";
    } else if (pending.method === "signMessage") {
      el("req-action-title").textContent = "Yêu cầu ký thông điệp (Post-Quantum ML-DSA-44 / Ed25519)";
      el("req-badge").textContent = "SIGN MSG";
      el("req-payload").textContent = String(pending.params?.message || "");
      el("btn-approve").textContent = "Ký Thông điệp";
    }
  });
}

el("btn-reject").addEventListener("click", () => {
  resolveAndClose({ approved: false, error: "User rejected request in Bell Wallet" });
});

el("btn-approve").addEventListener("click", () => {
  if (!pending || !wallet) return;
  try {
    if (pending.method === "requestAccess") {
      resolveAndClose({
        approved: true,
        result: {
          address: wallet.ownerPub,
          walletId: wallet.walletId,
          mode: decoyMode ? "STANDARD" : (wallet.mode === 1 ? "PQ_SHIELD" : "STANDARD"),
          postQuantum: !decoyMode && wallet.mode === 1,
          network: "TESTNET",
        },
      });
      return;
    }

    if (pending.method === "signTransaction") {
      if (decoyMode) {
        resolveAndClose({ approved: false, error: "Account balance insufficient" });
        return;
      }
      const sdk = window.StellarSdk;
      const kp = sdk.Keypair.fromSecret(wallet.ownerSecret);
      const tx = sdk.TransactionBuilder.fromXDR(
        String(pending.params?.xdr || ""),
        pending.params?.networkPassphrase || "Test SDF Network ; September 2015"
      );
      tx.sign(kp);
      resolveAndClose({
        approved: true,
        result: { signedXdr: tx.toXDR(), signerAddress: kp.publicKey() },
      });
      return;
    }

    if (pending.method === "signMessage") {
      const msgBytes = new TextEncoder().encode(String(pending.params?.message || ""));
      if (wallet.pqSkHex && !decoyMode && pending.params?.algorithm !== "ed25519") {
        const sig = ml_dsa44.sign(msgBytes, fromHex(wallet.pqSkHex), { context: CONTEXT });
        resolveAndClose({
          approved: true,
          result: {
            algorithm: "ML-DSA-44",
            context: "bell-wallet-v2",
            publicKeyHex: wallet.pqPkHex,
            signatureHex: toHex(sig),
          },
        });
      } else {
        const kp = window.StellarSdk.Keypair.fromSecret(wallet.ownerSecret);
        const sig = kp.sign(msgBytes);
        resolveAndClose({
          approved: true,
          result: {
            algorithm: "Ed25519",
            publicKey: kp.publicKey(),
            signatureHex: toHex(new Uint8Array(sig)),
          },
        });
      }
    }
  } catch (err) {
    resolveAndClose({ approved: false, error: err?.message || "Signing failed" });
  }
});

init();
