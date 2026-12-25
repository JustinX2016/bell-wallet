// Bell Wallet Content Script — Safely injects inpage.js and bridges dApp requests to Service Worker
(() => {
  const REQ_CH = "BELL_WALLET_INPAGE_REQ";
  const RES_CH = "BELL_WALLET_INPAGE_RES";

  // Inject inpage provider via web_accessible_resources (zero inline script text -> strict CSP safe)
  try {
    const s = document.createElement("script");
    s.src = chrome.runtime.getURL("inpage.js");
    s.async = false;
    s.onload = () => s.remove();
    (document.head || document.documentElement).appendChild(s);
  } catch { /* ignore non-HTML documents */ }

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || typeof event.data !== "object") return;
    if (event.data.channel !== REQ_CH) return;

    const { id, method, params } = event.data;
    if (!id || typeof method !== "string") return;

    const payload = {
      type: "DAPP_REQUEST",
      method,
      params: params && typeof params === "object" ? params : {},
      origin: window.location.origin,
      title: document.title || window.location.hostname,
    };

    try {
      chrome.runtime.sendMessage(payload, (resp) => {
        const lastErr = chrome.runtime.lastError;
        if (lastErr) {
          window.postMessage({ channel: RES_CH, id, ok: false, error: lastErr.message || "Extension unavailable" }, window.location.origin);
          return;
        }
        window.postMessage(
          { channel: RES_CH, id, ok: Boolean(resp && resp.ok), result: resp?.result, error: resp?.error },
          window.location.origin
        );
      });
    } catch (err) {
      window.postMessage({ channel: RES_CH, id, ok: false, error: err?.message || "Bridge error" }, window.location.origin);
    }
  });
})();
