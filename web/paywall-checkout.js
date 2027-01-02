// Bell 402 Paywall Browser Checkout Script (loaded by /402/p/:slug HTTP 402 HTML response)
// Zero inline scripts, zero innerHTML.

const body = document.body;
const slug = body.dataset.slug || "";
const rawBaseUrl = (body.dataset.base || "/402").replace(/\/+$/, "");
const baseUrl = /^\/[A-Za-z0-9/_-]*$/.test(rawBaseUrl) ? rawBaseUrl : "/402";
const payTo = (body.dataset.payTo || "").trim();
const amountStroops = (body.dataset.amountStroops || "0").trim();
const asset = (body.dataset.asset || "XLM").trim().toUpperCase();
const invoiceId = body.dataset.invoice || "";

function formatStroopsExact(rawStroops) {
  if (!/^\d+$/.test(rawStroops)) throw new Error("Invalid invoice amount (stroops).");
  const s = BigInt(rawStroops);
  if (s <= 0n) throw new Error("Invoice amount must be greater than zero.");
  const whole = s / 10_000_000n;
  const frac = (s % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole.toString()}.${frac}` : whole.toString();
}

const statusNode = document.getElementById("co-status");
const unlockedWrap = document.getElementById("co-unlocked");
const contentNode = document.getElementById("co-content");
const payBtn = document.getElementById("btn-co-pay");
const txForm = document.getElementById("co-tx-form");
const txInput = document.getElementById("co-tx-input");

function setStatus(msg, cls = "") {
  if (!statusNode) return;
  statusNode.textContent = msg;
  statusNode.className = `pw-status${cls ? ` ${cls}` : ""}`;
}

async function redeemTx(txHash) {
  const clean = String(txHash || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    setStatus("Please enter a valid 64-character hex Stellar transaction hash.", "is-err");
    return;
  }
  setStatus("Verifying transaction on Stellar Soroban RPC...", "is-warn");
  try {
    const headers = {
      accept: "application/json",
      "x-payment-tx": clean,
      ...(invoiceId ? { "x-payment-invoice": invoiceId } : {}),
    };
    const res = await fetch(`${baseUrl}/p/${encodeURIComponent(slug)}`, {
      method: "GET",
      headers,
      credentials: "same-origin",
    });
    const text = await res.text();
    let display = text;
    try {
      const parsed = JSON.parse(text);
      display = parsed.content !== undefined ? String(parsed.content) : JSON.stringify(parsed, null, 2);
    } catch {}
    if (!res.ok) {
      setStatus(`Verification failed (HTTP ${res.status}): ${display.slice(0, 180)}`, "is-err");
      return;
    }
    setStatus("Payment verified. Content unlocked below.", "is-ok");
    if (contentNode) contentNode.textContent = display;
    if (unlockedWrap) unlockedWrap.classList.remove("hidden");
  } catch (err) {
    setStatus(err?.message || "Network error while verifying payment.", "is-err");
  }
}

payBtn?.addEventListener("click", async () => {
  const provider = window.bellWallet;
  if (!provider || !provider.isBellWallet) {
    setStatus("Bell Wallet Extension not detected. Install Bell Wallet or paste a confirmed tx hash below.", "is-warn");
    return;
  }
  try {
    setStatus("Requesting access from Bell Wallet Extension...", "is-warn");
    if (!/^[GC][A-Z2-7]{55}$/.test(payTo)) {
      throw new Error("Invalid merchant Stellar destination address.");
    }
    const amountDecimal = formatStroopsExact(amountStroops);
    await provider.requestAccess();
    if (typeof provider.sendPayment === "function") {
      const res = await provider.sendPayment({ destination: payTo, amount: amountDecimal, asset });
      if (res?.txHash) {
        if (txInput) txInput.value = res.txHash;
        await redeemTx(res.txHash);
        return;
      }
    }
    setStatus(`Connected. Please send ${amountDecimal} ${asset} to ${payTo} in Bell Wallet, then paste the tx hash below.`, "is-ok");
  } catch (err) {
    setStatus(err?.message || "Payment cancelled or rejected.", "is-err");
  }
});

txForm?.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  await redeemTx(txInput?.value || "");
});
