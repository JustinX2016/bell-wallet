// Bell Wallet Content Script — Safely injects inpage.js and bridges dApp requests to Service Worker
(() => {
  if (window !== window.top) return;

  let pageOrigin = "";
  try {
    const parsed = new URL(window.location.href);
    const isLocalHttp = parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (parsed.protocol !== "https:" && !isLocalHttp) return;
    pageOrigin = parsed.origin;
  } catch {
    return;
  }
  if (!pageOrigin || pageOrigin === "null") return;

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
    if (event.source !== window || event.origin !== pageOrigin || !event.data || typeof event.data !== "object") return;
    if (event.data.channel !== REQ_CH) return;

    const { id, method, params } = event.data;
    if (typeof id !== "string" || !id || id.length > 128) return;
    if (typeof method !== "string" || !method || method.length > 64) return;

    const safeParams = params && typeof params === "object" && !Array.isArray(params) ? params : {};
    const payload = {
      type: "DAPP_REQUEST",
      method,
      params: safeParams,
      origin: pageOrigin,
      title: document.title || window.location.hostname,
    };

    try {
      chrome.runtime.sendMessage(payload, (resp) => {
        const lastErr = chrome.runtime.lastError;
        if (lastErr) {
          window.postMessage({ channel: RES_CH, id, ok: false, error: lastErr.message || "Extension unavailable" }, pageOrigin);
          return;
        }
        window.postMessage(
          { channel: RES_CH, id, ok: Boolean(resp && resp.ok), result: resp?.result, error: resp?.error },
          pageOrigin
        );
      });
    } catch (err) {
      window.postMessage({ channel: RES_CH, id, ok: false, error: err?.message || "Bridge error" }, pageOrigin);
    }
  });
})();
