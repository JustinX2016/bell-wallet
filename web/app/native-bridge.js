// Bell Wallet Native Bridge v2.1.0 — Unified Capacitor (Android/iOS) + Browser Web API Adapter
// Gracefully upgrades Camera QR Scanning, Biometrics, NFC (iOS CoreNFC + Android), Secure Storage & Push Alerts.

export function getNativeCapabilities() {
  const cap = typeof window !== "undefined" ? window.Capacitor : null;
  const isNative = Boolean(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  const platform = isNative && typeof cap.getPlatform === "function" ? cap.getPlatform() : "web";
  const plugins = (cap && cap.Plugins) || {};
  return {
    isNative,
    platform,
    hasCameraScan: Boolean(plugins.BarcodeScanner || (typeof navigator !== "undefined" && navigator.mediaDevices && navigator.mediaDevices.getUserMedia)),
    hasBarcodeDetector: typeof window !== "undefined" && "BarcodeDetector" in window,
    hasNfc: Boolean(plugins.CapacitorNfc || (typeof window !== "undefined" && "NDEFReader" in window)),
    hasBiometrics: Boolean(plugins.NativeBiometric || (typeof window !== "undefined" && window.PublicKeyCredential)),
    hasPush: Boolean(plugins.PushNotifications || (typeof window !== "undefined" && "Notification" in window)),
  };
}

export function parseStellarQr(raw) {
  const txt = String(raw || "").trim();
  if (/^[GC][A-Z2-7]{55}$/.test(txt)) return { destination: txt, amount: "" };
  try {
    if (txt.toLowerCase().startsWith("web+stellar:pay")) {
      const q = txt.includes("?") ? txt.slice(txt.indexOf("?") + 1) : "";
      const params = new URLSearchParams(q);
      const dest = (params.get("destination") || "").trim();
      const amt = (params.get("amount") || "").trim();
      if (/^[GC][A-Z2-7]{55}$/.test(dest)) return { destination: dest, amount: amt };
    }
  } catch { /* fall through */ }
  const match = txt.match(/[GC][A-Z2-7]{55}/);
  if (match) return { destination: match[0], amount: "" };
  return null;
}

// Opens Native Capacitor BarcodeScanner if installed, else live browser Camera + BarcodeDetector overlay
export async function scanStellarQr() {
  const cap = typeof window !== "undefined" ? window.Capacitor : null;
  const plugins = (cap && cap.Plugins) || {};

  if (plugins.BarcodeScanner && typeof plugins.BarcodeScanner.scan === "function") {
    const res = await plugins.BarcodeScanner.scan();
    const first = res && res.barcodes && res.barcodes[0] ? res.barcodes[0].rawValue : (res && res.content ? res.content : "");
    const parsed = parseStellarQr(first);
    if (!parsed) throw new Error("Mã QR không chứa địa chỉ Stellar hợp lệ (G… / C…)");
    return parsed;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("Trình duyệt không hỗ trợ Camera. Hãy cài Bell Wallet Mobile App (Android/iOS) hoặc dán địa chỉ trực tiếp.");
  }

  return new Promise(async (resolve, reject) => {
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;z-index:200;background:rgba(4,9,20,0.94);display:grid;place-items:center;padding:18px;";

    const box = document.createElement("div");
    box.style.cssText = "width:min(400px,100%);background:#0b172e;border:1px solid rgba(96,165,250,0.45);border-radius:18px;padding:16px;text-align:center;";

    const title = document.createElement("strong");
    title.textContent = "Quét mã QR địa chỉ Stellar (SEP-7)";
    title.style.cssText = "display:block;margin-bottom:10px;color:#f1f6ff;";

    const video = document.createElement("video");
    video.setAttribute("playsinline", "true");
    video.style.cssText = "width:100%;border-radius:12px;background:#000;max-height:300px;object-fit:cover;";

    const hint = document.createElement("p");
    hint.style.cssText = "font-size:12px;color:#9ab2d4;margin:10px 0;";
    hint.textContent = "Đưa mã QR Stellar (G… / C… / web+stellar:pay) vào khung hình.";

    const manualWrap = document.createElement("div");
    manualWrap.style.cssText = "display:flex;gap:8px;margin-top:8px;";
    const manualIn = document.createElement("input");
    manualIn.type = "text";
    manualIn.placeholder = "Hoặc dán URI web+stellar:pay…";
    manualIn.style.cssText = "flex:1;padding:8px 10px;border-radius:9px;border:1px solid rgba(148,197,255,0.2);background:#050a14;color:#fff;font-size:12px;";
    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.textContent = "Áp dụng";
    okBtn.className = "btn primary sm";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "Đóng";
    closeBtn.className = "btn ghost sm";
    closeBtn.style.marginTop = "10px";

    manualWrap.append(manualIn, okBtn);
    box.append(title, video, hint, manualWrap, closeBtn);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    let stream = null;
    let rafId = 0;
    let closed = false;
    const cleanup = () => {
      closed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      overlay.remove();
    };

    closeBtn.addEventListener("click", () => { cleanup(); reject(new Error("Đã hủy quét QR")); });
    okBtn.addEventListener("click", () => {
      const p = parseStellarQr(manualIn.value);
      if (!p) { hint.textContent = "Chuỗi không chứa địa chỉ G… hoặc C… hợp lệ."; return; }
      cleanup();
      resolve(p);
    });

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
              const p = parseStellarQr(c.rawValue);
              if (p) { cleanup(); resolve(p); return; }
            }
          } catch { /* ignore transient frame errors */ }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } else {
        hint.textContent = "Camera đã bật. Trình duyệt này không có BarcodeDetector tự động — cài Bell Wallet Android/iOS App để quét tức thì hoặc dán URI vào ô dưới.";
      }
    } catch (e) {
      hint.textContent = "Không truy cập được Camera (" + (e.message || e) + "). Bạn có thể dán URI web+stellar:pay vào ô dưới.";
    }
  });
}

export async function triggerHaptic(type = "medium") {
  try {
    const cap = typeof window !== "undefined" ? window.Capacitor : null;
    if (cap && cap.Plugins && cap.Plugins.Haptics) {
      await cap.Plugins.Haptics.impact({ style: type.toUpperCase() });
    } else if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(type === "heavy" ? [35, 30, 35] : 18);
    }
  } catch { /* ignore */ }
}

export async function nativeBiometricPrompt(reason = "Xác thực sinh trắc học Bell Wallet") {
  const cap = typeof window !== "undefined" ? window.Capacitor : null;
  const bio = cap && cap.Plugins && cap.Plugins.NativeBiometric;
  if (bio && typeof bio.verifyIdentity === "function") {
    await bio.verifyIdentity({ reason, title: "Bell Wallet", subtitle: "Post-Quantum Smart Wallet" });
    return true;
  }
  return false;
}

export async function notifySecurityAlert(title, body) {
  try {
    const cap = typeof window !== "undefined" ? window.Capacitor : null;
    const ln = cap && cap.Plugins && cap.Plugins.LocalNotifications;
    if (ln && typeof ln.schedule === "function") {
      await ln.requestPermissions?.();
      await ln.schedule({ notifications: [{ id: Date.now() % 100000, title, body, schedule: { at: new Date(Date.now() + 250) } }] });
      return true;
    }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body });
      return true;
    }
  } catch { /* ignore notification errors */ }
  return false;
}

export async function saveNativePreference(key, value) {
  try {
    const cap = typeof window !== "undefined" ? window.Capacitor : null;
    const prefs = cap && cap.Plugins && cap.Plugins.Preferences;
    if (prefs && typeof prefs.set === "function") {
      await prefs.set({ key, value: String(value) });
      return;
    }
    localStorage.setItem(`bell_pref_${key}`, String(value));
  } catch { /* ignore */ }
}

if (typeof window !== "undefined") {
  window.BellNative = {
    getNativeCapabilities,
    parseStellarQr,
    scanStellarQr,
    triggerHaptic,
    nativeBiometricPrompt,
    notifySecurityAlert,
    saveNativePreference,
  };
}
