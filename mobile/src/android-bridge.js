// Bell Wallet Android (v4.8.0) - Native Bridge (Biometrics, Haptics, Offline Mode, QR & x402 Scanner)
// Zero inline styles (uses mobile-shell.css classes), zero innerHTML.

export function getAndroidCapabilities() {
  const cap = typeof window !== "undefined" ? window.Capacitor : null;
  const isNative = Boolean(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  const platform = isNative && typeof cap.getPlatform === "function" ? cap.getPlatform() : "web";
  const plugins = (cap && cap.Plugins) || {};
  return {
    isNative,
    platform,
    isOnline: typeof navigator !== "undefined" ? navigator.onLine !== false : true,
    hasCameraScan: Boolean(plugins.BellQrScanner || plugins.BarcodeScanner || (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia)),
    hasNativeCameraX: Boolean(plugins.BellQrScanner),
    hasBarcodeDetector: typeof window !== "undefined" && "BarcodeDetector" in window,
    hasNfc: Boolean(plugins.BellNfc || plugins.CapacitorNfc || (typeof window !== "undefined" && "NDEFReader" in window)),
    hasBiometrics: Boolean(plugins.BellHardwareAuth || plugins.NativeBiometric || (typeof window !== "undefined" && window.PublicKeyCredential)),
    hasStrongBoxBridge: Boolean(plugins.BellHardwareAuth),
    hasIntegrityBridge: Boolean(plugins.BellIntegrity),
    hasWidgetBridge: Boolean(plugins.BellWidget),
    hasLocalNotifications: Boolean(plugins.LocalNotifications),
  };
}

const MAX_QR_LEN = 4096;
const MAX_INVOICE_STROOPS = 10_000_000_000_000n; // 1,000,000 units sanity cap
const ALLOWED_INVOICE_ASSETS = new Set(["XLM", "USDC"]);

/**
 * Validate that a URL is strictly HTTPS with no credentials and does not target
 * localhost, private, link-local, or loopback IP literals (SSRF protection).
 */
export function isSafeHttpsUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (u.username || u.password) return false;

  const host = u.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
  if (!host) return false;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::"
  ) {
    return false;
  }
  // Block single-integer decimal / hex IPv4 tricks
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return false;

  // IPv4 private / loopback / link-local / CGNAT / multicast / reserved / unspecified ranges
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
  }

  // IPv6 unique-local, link-local (fe80::/10), unspecified/loopback/IPv4-compatible & IPv4-mapped ranges
  if (host.includes(":")) {
    if (
      host.startsWith("::") ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      /^fe[89ab][0-9a-f]:/.test(host)
    ) {
      return false;
    }
  }
  return true;
}

function formatStroopsExact(stroopsBigInt, minDecimals = 0) {
  const s = BigInt(stroopsBigInt);
  const whole = s / 10_000_000n;
  let frac = (s % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "");
  if (minDecimals > 0 && frac.length < minDecimals) {
    frac = frac.padEnd(minDecimals, "0");
  }
  return frac ? `${whole.toString()}.${frac}` : whole.toString();
}

function normalizeNetworkName(raw) {
  const n = String(raw || "stellar:testnet").trim().toLowerCase();
  if (n === "stellar:testnet" || n === "testnet") return { raw: n, normalized: "testnet" };
  if (n === "stellar:pubnet" || n === "stellar:mainnet" || n === "mainnet" || n === "public") {
    return { raw: n, normalized: "mainnet" };
  }
  return null;
}

function validateInvoicePick(pick, url, x402Version, fallbackDesc) {
  const payTo = String(pick?.payTo || "").trim();
  if (!/^[GC][A-Z2-7]{55}$/.test(payTo)) return null;

  const stroops = String(pick?.amountStroops ?? pick?.amount ?? "").trim();
  if (!/^\d+$/.test(stroops)) return null;
  const val = BigInt(stroops);
  if (val <= 0n || val > MAX_INVOICE_STROOPS) return null;

  const asset = String(pick?.asset || "XLM").trim().toUpperCase();
  if (!ALLOWED_INVOICE_ASSETS.has(asset)) return null;

  const net = normalizeNetworkName(pick?.network || "stellar:testnet");
  if (!net) return null;

  return {
    ok: true,
    url,
    host: new URL(url).host,
    x402Version,
    payTo,
    amountStroops: stroops,
    amountDisplay: pick.amountDisplay || `${formatStroopsExact(val, 2)} ${asset}`,
    asset,
    network: net.raw,
    normalizedNetwork: net.normalized,
    invoiceId: String(pick.invoiceId || pick.extra?.invoiceId || ""),
    description: String(pick.description || fallbackDesc || "Bell 402 Protected Resource"),
  };
}

/**
 * Parse any Bell Wallet QR payload:
 *   1. Plain Stellar address (`G...` or `C...`)
 *   2. SEP-7 URI (`web+stellar:pay?destination=...&amount=...&asset_code=...`)
 *   3. Air-Gapped Cold Signer frame (`bcs2:<idx>/<total>:<sha8>:<chunk>`)
 *   4. Bell 402 Paywall / x402 HTTPS URL (`https://bell.astroteam.site/402/...`)
 *   5. Custom deep link (`bellwallet://pay?...` or `bellwallet://402?url=https://...`)
 */
export function parseBellQr(raw) {
  const txt = String(raw || "").trim();
  if (!txt || txt.length > MAX_QR_LEN) return null;

  // WalletConnect v2 & Bell SEP-43 Mobile dApp URIs
  if (/^wc:[0-9a-f]{64}@2\?/i.test(txt) || /^bellwallet:\/\/dapp\/(connect|sign)\b/i.test(txt)) {
    return { kind: "dapp_uri", uri: txt };
  }

  if (/^bcs2:\d+\/\d+:[0-9a-f]{8}:/i.test(txt)) {
    return { kind: "bcs2", frame: txt };
  }

  if (/^[GC][A-Z2-7]{55}$/.test(txt)) {
    return { kind: "address", destination: txt, amount: "", asset: "XLM" };
  }

  if (/^bellwallet:\/\//i.test(txt)) {
    try {
      const u = new URL(txt);
      const action = `${u.hostname}${u.pathname}`.replace(/^\/+|\/+$/g, "").toLowerCase();
      if (action === "402" || action === "paywall") {
        const target = u.searchParams.get("url") || "";
        return isSafeHttpsUrl(target) ? parseBellQr(target) : null;
      }
      if (action === "pay") {
        return parseBellQr(`web+stellar:pay?${u.searchParams.toString()}`);
      }
      return null;
    } catch {
      return null;
    }
  }

  if (/^(web\+stellar:pay|stellar:pay)/i.test(txt)) {
    try {
      const q = txt.includes("?") ? txt.slice(txt.indexOf("?") + 1) : "";
      const params = new URLSearchParams(q);
      const dest = (params.get("destination") || "").trim();
      const amt = (params.get("amount") || "").trim();
      const asset = (params.get("asset_code") || "XLM").trim().toUpperCase();
      const memo = (params.get("memo") || "").trim();
      const rawMemoType = (params.get("memo_type") || "").trim().toLowerCase();
      if (!/^[GC][A-Z2-7]{55}$/.test(dest)) return null;
      if (amt !== "" && (!/^\d+(?:\.\d{1,7})?$/.test(amt) || BigInt(amt.replace(".", "")) <= 0n)) return null;
      if (!/^[A-Z0-9]{1,12}$/.test(asset)) return null;
      const memoType = rawMemoType === "memo_id" || rawMemoType === "id"
        ? "id"
        : (rawMemoType === "memo_hash" || rawMemoType === "hash" || rawMemoType === "memo_return" || rawMemoType === "return" ? "hash" : "text");
      return { kind: "sep7", destination: dest, amount: amt, asset, ...(memo ? { memo, memoType } : {}) };
    } catch {
      return null;
    }
  }

  if (/^https?:\/\//i.test(txt)) {
    if (!isSafeHttpsUrl(txt)) return null;
    try {
      const u = new URL(txt);
      if (u.pathname.includes("/402/") || u.pathname.includes("/paywall") || u.searchParams.has("x402")) {
        return { kind: "x402_url", url: u.toString() };
      }
    } catch {
      return null;
    }
    return null;
  }

  const addrMatch = txt.match(/[GC][A-Z2-7]{55}/);
  if (addrMatch) {
    return { kind: "address", destination: addrMatch[0], amount: "", asset: "XLM" };
  }

  return null;
}

/**
 * Probe an HTTPS URL for an x402 V2 `PAYMENT-REQUIRED` header or JSON `accepts[0]` challenge.
 */
export async function probeX402Url(url, fetchImpl = globalThis.fetch) {
  if (!isSafeHttpsUrl(url)) {
    return { ok: false, status: 0, error: "Blocked unsafe or non-HTTPS x402 endpoint." };
  }
  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(10_000)
      : undefined;
  const res = await fetchImpl(url, {
    method: "GET",
    headers: { accept: "application/json" },
    redirect: "error",
    signal,
  });
  if (res.status !== 402) {
    return { ok: false, status: res.status, error: `Endpoint returned HTTP ${res.status} (expected 402).` };
  }
  const prHeader = res.headers.get("payment-required") || "";
  if (prHeader) {
    try {
      const decoded = JSON.parse(atob(prHeader));
      const validated = validateInvoicePick(
        decoded?.accepts?.[0],
        url,
        decoded.x402Version || 2,
        decoded?.resource?.description,
      );
      if (validated) return validated;
    } catch {
      /* fall through to body */
    }
  }
  const body = await res.json().catch(() => ({}));
  const validatedBody = validateInvoicePick(body?.accepts?.[0], url, body.x402Version || 1, null);
  if (validatedBody) return validatedBody;
  return { ok: false, status: 402, error: "HTTP 402 received but invoice format is invalid." };
}

export async function triggerHaptic(type = "medium") {
  try {
    const cap = typeof window !== "undefined" ? window.Capacitor : null;
    if (cap?.Plugins?.Haptics?.impact) {
      await cap.Plugins.Haptics.impact({ style: type.toUpperCase() });
    } else if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(type === "heavy" ? [32, 24, 32] : type === "light" ? 10 : 18);
    }
  } catch {
    /* ignore */
  }
}

export async function nativeBiometricPrompt(reason = "Verify identity to unlock Bell Wallet") {
  const cap = typeof window !== "undefined" ? window.Capacitor : null;
  const bio = cap?.Plugins?.NativeBiometric;
  if (bio && typeof bio.verifyIdentity === "function") {
    await bio.verifyIdentity({
      reason,
      title: "Bell Wallet",
      subtitle: "Post-Quantum Smart Wallet",
    });
    return true;
  }
  return false;
}

export function watchOfflineMode(callback) {
  if (typeof window === "undefined") return () => {};
  const emit = () => callback(navigator.onLine === false);
  window.addEventListener("offline", emit);
  window.addEventListener("online", emit);
  emit();
  return () => {
    window.removeEventListener("offline", emit);
    window.removeEventListener("online", emit);
  };
}

/**
 * Multi-frame Air-Gapped Cold Signer `bcs2:<idx>/<total>:<sha8>:<chunk>` collector.
 * Enforces consistent total & checksum prefix across frames and rejects duplicates/out-of-range indices.
 */
export class Bcs2FrameCollector {
  constructor() {
    this.frames = new Map();
    this.total = 0;
    this.sha8 = "";
  }

  addFrame(raw) {
    const txt = String(raw || "").trim();
    const m = txt.match(/^bcs2:(\d+)\/(\d+):([0-9a-f]{8}):(.+)$/i);
    if (!m) return { accepted: false, reason: "invalid_format", count: this.frames.size, total: this.total, percent: 0, complete: false };
    const idx = Number(m[1]);
    const total = Number(m[2]);
    const sha8 = m[3].toLowerCase();
    const chunk = m[4];
    if (!Number.isInteger(idx) || !Number.isInteger(total) || total < 1 || total > 200 || idx < 1 || idx > total) {
      return { accepted: false, reason: "invalid_index", count: this.frames.size, total: this.total, percent: 0, complete: false };
    }
    if (this.total === 0) {
      this.total = total;
      this.sha8 = sha8;
    } else if (this.total !== total || this.sha8 !== sha8) {
      return { accepted: false, reason: "checksum_mismatch", count: this.frames.size, total: this.total, percent: Math.round((this.frames.size / this.total) * 100), complete: false };
    }
    const isNew = !this.frames.has(idx);
    if (isNew) this.frames.set(idx, { raw: txt, chunk });
    const count = this.frames.size;
    const complete = count === this.total;
    return {
      accepted: isNew,
      duplicate: !isNew,
      idx,
      total: this.total,
      sha8: this.sha8,
      count,
      percent: Math.round((count / this.total) * 100),
      complete,
    };
  }

  reassemble() {
    if (!this.total || this.frames.size !== this.total) return null;
    const parts = [];
    for (let i = 1; i <= this.total; i += 1) {
      const entry = this.frames.get(i);
      if (!entry) return null;
      parts.push(entry.chunk);
    }
    return parts.join("");
  }

  getOrderedFrames() {
    const out = [];
    for (let i = 1; i <= this.total; i += 1) {
      const entry = this.frames.get(i);
      if (entry) out.push(entry.raw);
    }
    return out;
  }
}

/**
 * Parse NFC card payloads: Shamir share, Cold Signer signed JSON, or any standard Bell QR URI.
 */
export function parseBellNfcPayload(raw) {
  const txt = String(raw || "").trim();
  if (!txt || txt.length > 8192) return null;

  const shamir = txt.match(/^bell-shamir-v1:(\d+)\/(\d+):([0-9a-f]+)$/i);
  if (shamir) {
    const index = Number(shamir[1]);
    const threshold = Number(shamir[2]);
    if (index < 1 || threshold < 2 || threshold > 15 || shamir[3].length < 32) return null;
    return { kind: "shamir", index, threshold, shareHex: shamir[3].toLowerCase() };
  }

  if (txt.startsWith("{")) {
    try {
      const obj = JSON.parse(txt);
      if (obj && typeof obj === "object" && (obj.protocol === "bell-cold-v1" || obj.signatureHex || obj.sigHex)) {
        return { kind: "cold_signed", json: txt, protocol: String(obj.protocol || "bell-cold-v1") };
      }
    } catch {
      /* fall through */
    }
  }

  return parseBellQr(txt);
}

// #1 StrongBox / AndroidKeyStore Hardware Biometric Wrapping
export async function getHardwareBiometricStatus() {
  const plugin = typeof window !== "undefined" ? window.Capacitor?.Plugins?.BellHardwareAuth : null;
  if (!plugin || typeof plugin.isAvailable !== "function") {
    return { available: false, strongBox: false, enrolled: false, usedStrongBox: false };
  }
  try {
    return await plugin.isAvailable();
  } catch {
    return { available: false, strongBox: false, enrolled: false, usedStrongBox: false };
  }
}

export async function enrollHardwareBiometric(secret) {
  const plugin = typeof window !== "undefined" ? window.Capacitor?.Plugins?.BellHardwareAuth : null;
  if (!plugin || typeof plugin.wrapSecret !== "function") {
    throw new Error("Hardware keystore biometrics require the native Bell Wallet Android app.");
  }
  return plugin.wrapSecret({ secret: String(secret || "") });
}

export async function unlockWithHardwareBiometric(reason = "Unlock Bell Wallet") {
  const plugin = typeof window !== "undefined" ? window.Capacitor?.Plugins?.BellHardwareAuth : null;
  if (!plugin || typeof plugin.unwrapSecret !== "function") {
    throw new Error("Hardware keystore biometrics unavailable.");
  }
  return plugin.unwrapSecret({ reason });
}

export async function clearHardwareBiometric() {
  const plugin = typeof window !== "undefined" ? window.Capacitor?.Plugins?.BellHardwareAuth : null;
  if (plugin && typeof plugin.clearWrappedSecret === "function") {
    return plugin.clearWrappedSecret();
  }
  return { ok: true };
}

// #4 NFC Cold Card / Shamir Reader & Writer
export async function getNfcStatus() {
  const plugin = typeof window !== "undefined" ? window.Capacitor?.Plugins?.BellNfc : null;
  if (!plugin || typeof plugin.isAvailable !== "function") {
    return { supported: false, enabled: false };
  }
  try {
    return await plugin.isAvailable();
  } catch {
    return { supported: false, enabled: false };
  }
}

export async function readBellNfcCard(timeoutMs = 15000) {
  const plugin = typeof window !== "undefined" ? window.Capacitor?.Plugins?.BellNfc : null;
  if (!plugin || typeof plugin.readPayload !== "function") {
    throw new Error("Native NFC reader requires the Bell Wallet Android app on an NFC-enabled phone.");
  }
  const res = await plugin.readPayload({ timeoutMs });
  const parsed = parseBellNfcPayload(res?.payload || "");
  if (!parsed) throw new Error("NFC tag does not contain a valid Bell Cold Card, Shamir share, or Stellar URI.");
  await triggerHaptic("light");
  return parsed;
}

export async function writeBellNfcCard({ mimeType = "application/vnd.bellwallet.cold", payload = "" } = {}) {
  const plugin = typeof window !== "undefined" ? window.Capacitor?.Plugins?.BellNfc : null;
  if (!plugin || typeof plugin.writePayload !== "function") {
    throw new Error("Native NFC writer requires the Bell Wallet Android app.");
  }
  const res = await plugin.writePayload({ mimeType, payload: String(payload || "") });
  await triggerHaptic("medium");
  return res;
}

// #6 Play Integrity & Device Posture Check
export async function checkAndroidIntegrity() {
  const plugin = typeof window !== "undefined" ? window.Capacitor?.Plugins?.BellIntegrity : null;
  if (!plugin || typeof plugin.checkEnvironment !== "function") {
    return { supported: false, verdict: "web", playServicesReady: false, isDebuggable: false, isTestKeys: false, hasSuBinary: false };
  }
  try {
    return await plugin.checkEnvironment();
  } catch {
    return { supported: false, verdict: "unknown", playServicesReady: false };
  }
}

// #7 Privacy-Safe Home Screen Widget Sync & Local Notifications
export async function syncVaultWidgetState(input = {}, widgetPluginOverride = null) {
  // Privacy invariant: strictly strip balances, addresses, secrets — operational state only.
  const sanitized = {
    mode: String(input?.mode || "STANDARD").toUpperCase().slice(0, 24),
    capPercent: Math.max(0, Math.min(100, Math.round(Number(input?.capPercent || 0) || 0))),
    undoActive: Boolean(input?.undoActive),
    undoEtaSec: Math.max(0, Math.round(Number(input?.undoEtaSec || 0) || 0)),
    network: input?.network === "mainnet" ? "mainnet" : "testnet",
  };
  const plugin =
    widgetPluginOverride ||
    (typeof window !== "undefined" ? window.Capacitor?.Plugins?.BellWidget : null);
  if (plugin && typeof plugin.updateWidgetState === "function") {
    await plugin.updateWidgetState(sanitized);
  }
  return sanitized;
}

const _lastNotifAt = new Map();
export async function notifyVaultEvent({ kind = "info", title = "Bell Wallet", body = "", id = 1001 } = {}) {
  const now = Date.now();
  const prev = _lastNotifAt.get(kind) || 0;
  if (now - prev < 60_000) return { skipped: true };
  _lastNotifAt.set(kind, now);

  const ln = typeof window !== "undefined" ? window.Capacitor?.Plugins?.LocalNotifications : null;
  if (ln && typeof ln.schedule === "function") {
    try {
      const perm = typeof ln.checkPermissions === "function" ? await ln.checkPermissions() : { display: "granted" };
      if (perm?.display !== "granted" && typeof ln.requestPermissions === "function") {
        const req = await ln.requestPermissions();
        if (req?.display !== "granted") return { ok: false, reason: "permission_denied" };
      }
      await ln.schedule({
        notifications: [
          {
            id: Number(id) || 1001,
            title: String(title).slice(0, 64),
            body: String(body).slice(0, 140),
            schedule: { at: new Date(Date.now() + 250) },
          },
        ],
      });
      return { ok: true, native: true };
    } catch {
      return { ok: false, reason: "schedule_error" };
    }
  }
  return { ok: false, reason: "web_fallback" };
}

/**
 * Opens native CameraX+MLKit scanner (`BellQrScanner`) if installed, else legacy `BarcodeScanner`,
 * else full-screen WebView camera + `BarcodeDetector` modal with multi-frame `bcs2:` progress bar.
 * Styled strictly via mobile-shell.css classes (zero inline style attributes).
 */
export async function scanBellQr({ multiFrame = false } = {}) {
  const cap = typeof window !== "undefined" ? window.Capacitor : null;
  const cameraX = cap?.Plugins?.BellQrScanner;
  if (cameraX) {
    if (multiFrame && typeof cameraX.scanMultiFrame === "function") {
      const res = await cameraX.scanMultiFrame({ prefix: "bcs2:" });
      const frames = Array.isArray(res?.frames) ? res.frames : [];
      if (!frames.length) throw new Error("No bcs2: frames captured.");
      await triggerHaptic("medium");
      return { kind: "bcs2_batch", frames, frame: frames.join("\n"), total: res?.total || frames.length };
    }
    if (typeof cameraX.scanSingle === "function") {
      const res = await cameraX.scanSingle();
      const parsed = parseBellQr(res?.rawValue || "");
      if (!parsed) throw new Error("QR code does not contain a Stellar address, x402 URL, dApp URI, or bcs2: frame.");
      await triggerHaptic("light");
      return parsed;
    }
  }

  const nativeScanner = cap?.Plugins?.BarcodeScanner;
  if (nativeScanner && typeof nativeScanner.scan === "function") {
    const res = await nativeScanner.scan();
    const raw = res?.barcodes?.[0]?.rawValue || res?.content || "";
    const parsed = parseBellQr(raw);
    if (!parsed) throw new Error("QR code does not contain a Stellar address, x402 URL, dApp URI, or bcs2: frame.");
    await triggerHaptic("light");
    return parsed;
  }

  return new Promise(async (resolve, reject) => {
    const overlay = document.createElement("div");
    overlay.className = "m-scan-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");

    const card = document.createElement("div");
    card.className = "m-scan-card";

    const head = document.createElement("div");
    head.className = "m-scan-head";
    const title = document.createElement("strong");
    title.textContent = multiFrame ? "Scan Cold Signer Frames" : "Scan QR Code";
    const badge = document.createElement("span");
    badge.className = "m-tag";
    badge.textContent = multiFrame ? "bcs2: MULTI" : "SEP-7 / x402 / WC";
    head.append(title, badge);

    const video = document.createElement("video");
    video.className = "m-scan-video";
    video.setAttribute("playsinline", "true");
    video.muted = true;

    const prog = document.createElement("progress");
    prog.className = "m-scan-progress hidden";
    prog.max = 100;
    prog.value = 0;

    const hint = document.createElement("p");
    hint.className = "m-scan-hint";
    hint.textContent = multiFrame
      ? "Hold steady in front of animated bcs2: QR frames until 100% captured."
      : "Point camera at a Stellar address, Bell 402 Paywall QR, WalletConnect URI, or bcs2: frame.";

    const inputRow = document.createElement("div");
    inputRow.className = "m-scan-row";
    const manualIn = document.createElement("input");
    manualIn.type = "text";
    manualIn.className = "m-scan-input";
    manualIn.placeholder = "Paste G..., x402 URL, wc:, or bcs2: frame";
    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "btn primary sm";
    applyBtn.textContent = "Apply";
    inputRow.append(manualIn, applyBtn);

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn secondary full m-scan-close";
    cancelBtn.textContent = "Cancel";

    card.append(head, video, prog, hint, inputRow, cancelBtn);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    const collector = new Bcs2FrameCollector();
    let stream = null;
    let rafId = 0;
    let closed = false;
    const cleanup = () => {
      closed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      overlay.remove();
    };

    cancelBtn.addEventListener("click", () => {
      cleanup();
      reject(new Error("QR scan cancelled"));
    });

    applyBtn.addEventListener("click", async () => {
      const p = parseBellQr(manualIn.value);
      if (!p) {
        hint.textContent = "Invalid format. Enter a Stellar G.../C... address, Bell 402 URL, wc: URI, or bcs2: frame.";
        return;
      }
      await triggerHaptic("light");
      cleanup();
      resolve(p);
    });

    if (!navigator.mediaDevices?.getUserMedia) {
      hint.textContent = "Camera unavailable in this browser. Paste a Stellar address, x402 URL, wc: URI, or bcs2: frame below.";
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      video.srcObject = stream;
      await video.play();
      if ("BarcodeDetector" in window) {
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        const tick = async () => {
          if (closed) return;
          try {
            const codes = await detector.detect(video);
            for (const c of codes) {
              const rawVal = String(c.rawValue || "");
              if (multiFrame || /^bcs2:\d+\/([2-9]|\d{2,}):/i.test(rawVal)) {
                const st = collector.addFrame(rawVal);
                if (st.total > 0) {
                  prog.classList.remove("hidden");
                  prog.value = st.percent;
                  hint.textContent = `Cold Signer frames: ${st.count} / ${st.total} (${st.percent}%)`;
                  if (st.complete) {
                    const frames = collector.getOrderedFrames();
                    await triggerHaptic("medium");
                    cleanup();
                    resolve({ kind: "bcs2_batch", frames, frame: frames.join("\n"), total: st.total });
                    return;
                  }
                  continue;
                }
              }
              const parsed = parseBellQr(rawVal);
              if (parsed) {
                await triggerHaptic("light");
                cleanup();
                resolve(parsed);
                return;
              }
            }
          } catch {
            /* ignore transient frame error */
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } else {
        hint.textContent = "Camera active. Paste a QR payload below if auto-detection is unsupported.";
      }
    } catch (err) {
      hint.textContent = `Camera permission denied (${err?.message || err}). Paste the payload manually below.`;
    }
  });
}
