// Bell Wallet Android (v4.8.0) - Mobile Native Enhancements (#1 through #7)
// Wires StrongBox Biometrics, CameraX/MLKit multi-frame bcs2: scanner, NFC Cold Card/Shamir,
// WalletConnect v2 / SEP-43 dApp Bridge (with RPC simulation), Play Integrity posture,
// Privacy-Safe Home Widget sync, Local Notifications, Offline Cold Signer & haptics.
// Strictly zero inline scripts, zero inline style attributes, zero innerHTML.

import {
  checkAndroidIntegrity,
  clearHardwareBiometric,
  enrollHardwareBiometric,
  getHardwareBiometricStatus,
  getNfcStatus,
  notifyVaultEvent,
  parseBellQr,
  probeX402Url,
  readBellNfcCard,
  scanBellQr,
  syncVaultWidgetState,
  triggerHaptic,
  unlockWithHardwareBiometric,
  watchOfflineMode,
} from "./android-bridge.js";
import { buildDappCallbackUrl, parseDappRequestUri, simulateDappTransaction } from "./dapp-bridge.js";

const el = (id) => document.getElementById(id);

let pendingDappReq = null;
let alertsEnabled = false;
let lastUndoActive = false;
let lastCapAlertPct = 0;

function formatStroopsToDecimal(rawStroops) {
  const clean = String(rawStroops ?? "0").trim();
  if (!/^\d+$/.test(clean)) throw new Error("Invalid stroops amount.");
  const s = BigInt(clean);
  const whole = s / 10_000_000n;
  const frac = (s % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole.toString()}.${frac}` : whole.toString();
}

function isWalletUiLocked() {
  const lockView = el("view-lock");
  return Boolean(lockView && !lockView.classList.contains("hidden"));
}

function promptPasscodeModal({ title, desc, label, okLabel }) {
  return new Promise((resolve) => {
    const bd = el("ext-modal");
    const form = el("modal-form");
    const in1 = el("modal-in1");
    const f2 = el("modal-f2");
    const okBtn = el("modal-ok");
    const cancelBtn = el("modal-cancel");
    if (!bd || !form || !in1 || !okBtn || !cancelBtn) {
      resolve(null);
      return;
    }
    if (el("modal-title")) el("modal-title").textContent = title;
    if (el("modal-desc")) {
      el("modal-desc").textContent = desc;
      el("modal-desc").classList.toggle("hidden", !desc);
    }
    if (el("modal-lbl1")) el("modal-lbl1").textContent = label;
    in1.type = "password";
    in1.placeholder = "Enter passcode or PIN…";
    in1.value = "";
    f2?.classList.add("hidden");
    okBtn.textContent = okLabel || "Confirm";
    bd.classList.remove("hidden");
    setTimeout(() => in1.focus(), 20);

    const cleanup = (val) => {
      bd.classList.add("hidden");
      form.removeEventListener("submit", onSubmit);
      cancelBtn.removeEventListener("click", onCancel);
      in1.value = "";
      resolve(val);
    };
    const onSubmit = (ev) => {
      ev.preventDefault();
      cleanup(in1.value.trim());
    };
    const onCancel = () => cleanup(null);
    form.addEventListener("submit", onSubmit);
    cancelBtn.addEventListener("click", onCancel);
  });
}

function showToast(msg) {
  const t = el("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2600);
}

function goView(viewId) {
  const target = el(`v-${viewId}`);
  if (!target) return;
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  target.classList.add("active");
  const main = el("view-main");
  if (main) main.scrollTop = 0;
  const dock = el("bottom-dock");
  if (dock) dock.classList.toggle("hidden", !["home", "swap", "activity"].includes(viewId));
  const closeBar = el("settings-close-bar");
  if (closeBar) closeBar.classList.toggle("hidden", viewId !== "settings");
  document.querySelectorAll(".dock-btn").forEach((b) => b.classList.toggle("active", b.dataset.dock === viewId));
}

async function getActiveNetwork() {
  try {
    const stored = await globalThis.chrome?.storage?.local?.get(["bellNetwork", "bell_network"]);
    const net = stored?.bellNetwork || stored?.bell_network;
    return net === "mainnet" ? "mainnet" : "testnet";
  } catch {
    return "testnet";
  }
}

function selectSendAsset(assetCode) {
  const code = String(assetCode || "XLM").toUpperCase();
  const list = el("send-asset-list");
  if (!list) return;
  const target = Array.from(list.querySelectorAll("[data-send-asset]")).find(
    (btn) => String(btn.dataset.sendAsset || "").toUpperCase() === code,
  );
  if (target) target.click();
}

function fillSendForm({ destination, amount, asset, memo = "", memoType = "text" }) {
  goView("send");
  if (asset) selectSendAsset(asset);
  const toInput = el("send-to") || document.querySelector("#v-send input[type='text']");
  const amtInput = el("send-amt") || document.querySelector("#v-send input[type='number']");
  const memoTypeSel = el("send-memo-type");
  const memoInput = el("send-memo");
  if (memoTypeSel) memoTypeSel.value = ["text", "id", "hash"].includes(memoType) ? memoType : "text";
  if (memoInput) {
    memoInput.value = memo || "";
    memoInput.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (toInput && destination) {
    toInput.value = destination;
    toInput.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (amtInput && amount) {
    amtInput.value = amount;
    amtInput.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

async function openX402Sheet(invoice) {
  const modal = el("m-x402-modal");
  if (!modal) return;
  const activeNet = await getActiveNetwork();
  let hostText = invoice.host || "";
  if (!hostText) {
    try {
      hostText = new URL(invoice.url).host;
    } catch {
      hostText = invoice.url;
    }
  }
  el("mx4-title").textContent = invoice.description || "Bell 402 Payment Required";
  el("mx4-price").textContent = invoice.amountDisplay;
  el("mx4-net").textContent = invoice.network;
  el("mx4-payto").textContent = invoice.payTo;
  const hostEl = el("mx4-host");
  if (hostEl) hostEl.textContent = hostText;
  el("mx4-url").textContent = invoice.url;

  const warnEl = el("mx4-warn");
  const confirmBtn = el("mx4-confirm");
  const mismatched = Boolean(invoice.normalizedNetwork && invoice.normalizedNetwork !== activeNet);
  if (warnEl) {
    if (mismatched) {
      warnEl.textContent = `Network mismatch: invoice requires ${invoice.normalizedNetwork.toUpperCase()} but wallet is on ${activeNet.toUpperCase()}. Switch network in topbar first.`;
      warnEl.classList.remove("hidden");
    } else {
      warnEl.textContent = "";
      warnEl.classList.add("hidden");
    }
  }
  if (confirmBtn) confirmBtn.disabled = mismatched;

  modal.dataset.payTo = invoice.payTo;
  modal.dataset.amount = formatStroopsToDecimal(invoice.amountStroops);
  modal.dataset.asset = invoice.asset;
  modal.dataset.network = invoice.normalizedNetwork || activeNet;
  modal.classList.remove("hidden");
}

function closeX402Sheet() {
  el("m-x402-modal")?.classList.add("hidden");
}

// #5 WalletConnect v2 / SEP-43 Mobile dApp Modal
function closeDappModal() {
  pendingDappReq = null;
  el("m-dapp-modal")?.classList.add("hidden");
}

async function openDappRequest(rawUri) {
  const req = parseDappRequestUri(rawUri);
  if (!req) {
    showToast("Invalid or unsafe dApp / WalletConnect URI.");
    return;
  }
  const modal = el("m-dapp-modal");
  if (!modal) return;
  pendingDappReq = req;
  const activeNet = await getActiveNetwork();

  const tagEl = el("mdapp-tag");
  const titleEl = el("mdapp-title");
  const originEl = el("mdapp-origin");
  const methodEl = el("mdapp-method");
  const netEl = el("mdapp-net");
  const simEl = el("mdapp-sim");
  const warnEl = el("mdapp-warn");
  const approveBtn = el("mdapp-approve");

  if (simEl) {
    simEl.textContent = "";
    simEl.classList.add("hidden");
  }
  if (warnEl) {
    warnEl.textContent = "";
    warnEl.classList.add("hidden");
  }
  const locked = isWalletUiLocked();
  // Fail-closed by default for dApp signing or when wallet is locked
  if (approveBtn) approveBtn.disabled = locked || req.kind === "dapp_sign";
  if (locked && warnEl) {
    warnEl.textContent = "Unlock Bell Wallet first before approving dApp requests.";
    warnEl.classList.remove("hidden");
  }

  if (req.kind === "wc2_pair") {
    if (tagEl) tagEl.textContent = "WALLETCONNECT V2";
    if (titleEl) titleEl.textContent = "Pair Mobile dApp Session";
    if (originEl) originEl.textContent = `topic:${req.topic.slice(0, 12)}…`;
    if (methodEl) methodEl.textContent = `relay:${req.relayProtocol}`;
    if (netEl) netEl.textContent = activeNet;
    if (simEl) {
      simEl.textContent = "Pairing key verified locally. Relay transport activates in native builds.";
      simEl.classList.remove("hidden");
    }
    modal.classList.remove("hidden");
    return;
  }

  if (tagEl) tagEl.textContent = "SEP-43 MOBILE dAPP";
  if (titleEl) titleEl.textContent = req.kind === "dapp_connect" ? `Connect ${req.appName}` : "Sign dApp Transaction";
  if (originEl) originEl.textContent = req.host;
  if (methodEl) methodEl.textContent = req.method;
  if (netEl) netEl.textContent = req.network;

  if (req.kind === "dapp_sign") {
    if (req.network !== activeNet) {
      if (warnEl) {
        warnEl.textContent = `Network mismatch: dApp requests ${req.network.toUpperCase()} while wallet is on ${activeNet.toUpperCase()}.`;
        warnEl.classList.remove("hidden");
      }
      if (approveBtn) approveBtn.disabled = true;
    } else {
      if (simEl) {
        simEl.textContent = "Simulating transaction via Soroban RPC…";
        simEl.classList.remove("hidden");
      }
      const sim = await simulateDappTransaction({ xdr: req.xdr, network: req.network });
      if (simEl) {
        simEl.textContent = sim.ok ? `RPC OK · ${sim.costSummary}` : `Simulation blocked: ${sim.error}`;
        simEl.classList.remove("hidden");
      }
      if (!sim.ok) {
        if (warnEl) {
          warnEl.textContent = "RPC simulation failed — approval blocked to prevent blind signing.";
          warnEl.classList.remove("hidden");
        }
        if (approveBtn) approveBtn.disabled = true;
      } else if (!locked && approveBtn) {
        approveBtn.disabled = false;
      }
    }
  }
  modal.classList.remove("hidden");
}

async function routeParsedPayload(result) {
  if (!result) return;
  if (result.kind === "dapp_uri") {
    await openDappRequest(result.uri);
    return;
  }
  if (result.kind === "bcs2" || result.kind === "bcs2_batch") {
    goView("set-plugins");
    const ta = el("vos-cs-in");
    if (ta) {
      const payload = result.frame || "";
      ta.value = result.kind === "bcs2_batch" ? payload : ta.value ? `${ta.value.trim()}\n${payload}` : payload;
      ta.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    showToast(result.kind === "bcs2_batch" ? `Captured ${result.total} Cold Signer frames.` : "Cold Signer bcs2: frame captured.");
    return;
  }
  if (result.kind === "cold_signed") {
    goView("set-plugins");
    const ta = el("vos-cs-in");
    if (ta) {
      ta.value = result.json;
      ta.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    showToast("Cold Signer signed JSON loaded.");
    return;
  }
  if (result.kind === "shamir") {
    goView("set-recovery");
    showToast(`Shamir Share #${result.index} (threshold ${result.threshold}) detected via NFC.`);
    return;
  }
  if (result.kind === "x402_url") {
    showToast("Probing HTTP 402 invoice...");
    const inv = await probeX402Url(result.url);
    if (!inv.ok) {
      showToast(inv.error || "Could not read x402 invoice.");
      return;
    }
    await openX402Sheet(inv);
    return;
  }
  if (result.kind === "address" || result.kind === "sep7") {
    fillSendForm(result);
    showToast("Address filled from QR code.");
  }
}

async function handleScanFlow(opts = {}) {
  try {
    const result = await scanBellQr(opts);
    await routeParsedPayload(result);
  } catch (err) {
    if (err && !String(err.message || "").includes("cancelled")) {
      showToast(err.message || "QR scan failed.");
    }
  }
}

// #1 StrongBox Biometric Unlock UI wiring
async function refreshBiometricUi() {
  const status = await getHardwareBiometricStatus();
  const lockBtn = el("btn-unlock-bio");
  const toggleBtn = el("btn-m-bio-toggle");
  if (lockBtn) {
    lockBtn.classList.toggle("hidden", !status.enrolled);
    lockBtn.textContent = status.usedStrongBox
      ? "Unlock with Biometrics (StrongBox)"
      : "Unlock with Biometrics";
  }
  if (toggleBtn) {
    if (!status.available) {
      toggleBtn.textContent = "Native Only";
      toggleBtn.disabled = true;
    } else {
      toggleBtn.disabled = false;
      toggleBtn.textContent = status.enrolled ? "Disable" : "Enable";
    }
  }
}

el("btn-unlock-bio")?.addEventListener("click", async () => {
  const pinInput = el("unlock-pin");
  const goBtn = el("btn-unlock-go");
  try {
    const res = await unlockWithHardwareBiometric("Unlock Bell Wallet");
    const wrappedPass = String(res?.secret || "");
    if (!wrappedPass || /^S[A-Z2-7]{55}$/.test(wrappedPass)) {
      throw new Error("Invalid StrongBox unlock credential — re-enroll with your wallet passcode.");
    }
    if (pinInput && goBtn) {
      pinInput.value = wrappedPass;
      goBtn.click();
      setTimeout(() => { pinInput.value = ""; }, 50);
    }
  } catch (err) {
    if (pinInput) pinInput.value = "";
    showToast(err?.message || "Biometric unlock cancelled.");
  }
});

el("btn-m-bio-toggle")?.addEventListener("click", async () => {
  const status = await getHardwareBiometricStatus();
  if (status.enrolled) {
    await clearHardwareBiometric();
    showToast("StrongBox biometric unlock disabled.");
    await refreshBiometricUi();
    return;
  }
  if (isWalletUiLocked()) {
    showToast("Unlock wallet with passcode first to enroll biometrics.");
    return;
  }
  try {
    const enteredPass = await promptPasscodeModal({
      title: "Enroll StrongBox Biometrics",
      desc: "Confirm your Bell Wallet passcode to wrap it inside Android StrongBox / Keystore.",
      label: "Wallet Passcode or PIN",
      okLabel: "Verify & Enroll",
    });
    if (!enteredPass) return;
    if (/^S[A-Z2-7]{55}$/.test(enteredPass)) {
      showToast("Enter your wallet passcode, never a Stellar secret key.");
      return;
    }
    const { verifyPinVaultPasscode } = await import("./crypto-ux.js");
    const valid = await verifyPinVaultPasscode(enteredPass);
    if (!valid) {
      showToast("Incorrect passcode — biometric enrollment cancelled.");
      return;
    }
    const res = await enrollHardwareBiometric(enteredPass);
    showToast(res?.strongBox ? "Enrolled in Android StrongBox." : "Enrolled in Android Keystore.");
    await refreshBiometricUi();
  } catch (err) {
    showToast(err?.message || "Biometric enrollment failed.");
  }
});

// #4 NFC Cold Card / Shamir tap wiring
el("mnfc-close")?.addEventListener("click", () => el("m-nfc-modal")?.classList.add("hidden"));
el("btn-m-nfc-read")?.addEventListener("click", async () => {
  const st = await getNfcStatus();
  if (!st.supported || !st.enabled) {
    showToast(st.supported ? "Enable NFC in Android Settings first." : "NFC requires native Bell Wallet Android app.");
    return;
  }
  const modal = el("m-nfc-modal");
  const statusEl = el("mnfc-status");
  if (modal) modal.classList.remove("hidden");
  if (statusEl) statusEl.textContent = "Hold Bell Cold Card or Shamir share tag near back of phone…";
  try {
    const parsed = await readBellNfcCard(15000);
    modal?.classList.add("hidden");
    await routeParsedPayload(parsed);
  } catch (err) {
    if (statusEl) statusEl.textContent = err?.message || "NFC tap failed.";
    setTimeout(() => modal?.classList.add("hidden"), 1500);
  }
});

// #5 Mobile dApp Bridge / WalletConnect wiring
el("btn-m-dapp-open")?.addEventListener("click", async () => {
  const inp = el("m-dapp-uri-in");
  if (!inp?.value?.trim()) return;
  await openDappRequest(inp.value.trim());
  inp.value = "";
});
el("mdapp-reject")?.addEventListener("click", async () => {
  const req = pendingDappReq;
  closeDappModal();
  if (req?.callback) {
    const url = buildDappCallbackUrl({ callback: req.callback, requestId: req.requestId, status: "rejected", error: "User rejected" });
    if (url) globalThis.chrome?.tabs?.create({ url });
  }
  showToast("dApp request rejected.");
});
el("mdapp-approve")?.addEventListener("click", async () => {
  const req = pendingDappReq;
  const approveBtn = el("mdapp-approve");
  if (!req || approveBtn?.disabled || isWalletUiLocked()) return;
  closeDappModal();
  triggerHaptic("medium");
  if (req.kind === "wc2_pair") {
    showToast("WalletConnect v2 pairing validated.");
    return;
  }
  const stored = await globalThis.chrome?.storage?.local?.get(["bell_pub", "bellAccountsMeta", "activeAccountKey"]).catch(() => ({}));
  const fullRecvPub = (el("recv-pub")?.textContent || "").trim();
  const metaList = Array.isArray(stored?.bellAccountsMeta) ? stored.bellAccountsMeta : [];
  const metaPub = String(metaList[0]?.ownerPub || "").trim();
  const resolvedPub = [stored?.bell_pub, fullRecvPub, metaPub].find((p) => /^G[A-Z2-7]{55}$/.test(String(p || "").trim())) || "";
  if (req.kind === "dapp_connect" && !resolvedPub) {
    showToast("No unlocked Standard (G…) account available to connect.");
    return;
  }
  const resultVal = req.kind === "dapp_connect" ? resolvedPub : "pending_native_sign";
  const url = buildDappCallbackUrl({
    callback: req.callback,
    requestId: req.requestId,
    status: "approved",
    result: resultVal,
  });
  if (url) globalThis.chrome?.tabs?.create({ url });
  showToast(req.kind === "dapp_connect" ? "Connected to dApp." : "Review & finalize signature inside wallet.");
});

// #6 Play Integrity posture refresh
async function refreshIntegrityUi() {
  const badge = el("m-integrity-badge");
  const desc = el("m-integrity-desc");
  if (!badge || !desc) return;
  const res = await checkAndroidIntegrity();
  badge.classList.remove("m-badge-ok", "m-badge-warn");
  if (res.verdict === "clean") {
    badge.textContent = "VERIFIED";
    badge.classList.add("m-badge-ok");
    desc.textContent = res.playServicesReady
      ? "No root indicators detected. Google Play Integrity ready."
      : "No root indicators detected (offline/de-Googled mode).";
  } else if (res.verdict === "warn") {
    badge.textContent = "CHECK";
    badge.classList.add("m-badge-warn");
    desc.textContent = "Device reports test-keys or root binary. Prefer Air-Gapped Cold Signer for large vaults.";
  } else {
    badge.textContent = "WEB";
    desc.textContent = "Running in WebView preview. Native Play Integrity activates on Android APK/AAB.";
  }
}

// #7 Privacy-Safe Widget Sync & Undo Send / Cap Local Notifications
async function loadNotifPref() {
  try {
    const res = await globalThis.chrome?.storage?.local?.get("bell_m_alerts");
    alertsEnabled = Boolean(res?.bell_m_alerts);
  } catch {
    alertsEnabled = false;
  }
  const btn = el("btn-m-notif-toggle");
  if (btn) btn.textContent = alertsEnabled ? "On" : "Off";
}

el("btn-m-notif-toggle")?.addEventListener("click", async () => {
  alertsEnabled = !alertsEnabled;
  await globalThis.chrome?.storage?.local?.set({ bell_m_alerts: alertsEnabled }).catch(() => {});
  const btn = el("btn-m-notif-toggle");
  if (btn) btn.textContent = alertsEnabled ? "On" : "Off";
  showToast(alertsEnabled ? "Undo Send & Cap alerts enabled." : "Alerts disabled.");
});

let widgetSyncTimer = 0;
function scheduleWidgetSync() {
  if (widgetSyncTimer) clearTimeout(widgetSyncTimer);
  widgetSyncTimer = setTimeout(async () => {
    const mode = el("mode-pill")?.textContent?.trim() || "STANDARD";
    const barW = el("limit-bar")?.style?.width || "0%";
    const capPercent = Number.parseFloat(barW) || 0;
    const banner = el("pending-send-banner");
    const undoActive = Boolean(banner && !banner.classList.contains("hidden"));
    const etaText = el("ps-countdown")?.textContent || "";
    const etaSec = Number.parseInt(etaText.replace(/[^\d]/g, ""), 10) || 0;
    const network = await getActiveNetwork();

    await syncVaultWidgetState({ mode, capPercent, undoActive, undoEtaSec: etaSec, network });

    if (alertsEnabled && undoActive && !lastUndoActive) {
      await notifyVaultEvent({
        kind: "undo_send",
        id: 2001,
        title: "Bell Wallet: Undo Send Active",
        body: "A Vault transfer is queued inside your cancelable safety window.",
      });
    }
    if (alertsEnabled && capPercent >= 80 && lastCapAlertPct < 80) {
      await notifyVaultEvent({
        kind: "cap_warn",
        id: 2002,
        title: "Bell Wallet: Daily Cap Notice",
        body: `Daily spending limit is ${Math.round(capPercent)}% utilized.`,
      });
    }
    lastUndoActive = undoActive;
    lastCapAlertPct = capPercent;
  }, 500);
}

const observerTarget = el("home-active");
if (observerTarget && typeof MutationObserver !== "undefined") {
  const obs = new MutationObserver(scheduleWidgetSync);
  obs.observe(observerTarget, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
}

// 1. Offline / Airplane Mode detection -> prompt Air-Gapped Cold Signer
watchOfflineMode((isOffline) => {
  const banner = el("m-offline-banner");
  if (banner) banner.classList.toggle("hidden", !isOffline);
});

// 2. Wire mobile utility buttons
el("btn-mobile-scan")?.addEventListener("click", () => handleScanFlow());
el("btn-mobile-cold")?.addEventListener("click", () => {
  triggerHaptic("light");
  window.location.href = "./cold-signer.html";
});
el("btn-m-offline-cold")?.addEventListener("click", () => {
  triggerHaptic("medium");
  window.location.href = "./cold-signer.html";
});

// Enhance Cold Signer multi-frame scan button inside Vault OS Plugins screen (#2)
const vosScanBtn = el("btn-vos-cs-scan");
if (vosScanBtn && window.Capacitor?.Plugins?.BellQrScanner) {
  vosScanBtn.addEventListener(
    "click",
    (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      handleScanFlow({ multiFrame: true });
    },
    true,
  );
}

// 3. Wire x402 Confirmation Sheet
el("mx4-cancel")?.addEventListener("click", closeX402Sheet);
el("mx4-confirm")?.addEventListener("click", () => {
  const modal = el("m-x402-modal");
  const confirmBtn = el("mx4-confirm");
  if (!modal || confirmBtn?.disabled) return;
  closeX402Sheet();
  fillSendForm({
    destination: modal.dataset.payTo || "",
    amount: modal.dataset.amount || "",
    asset: modal.dataset.asset || "XLM",
  });
  triggerHaptic("medium");
  showToast("x402 invoice loaded into Send. Confirm to pay.");
});

// 4. Subtle haptics & Settings posture refresh
document.querySelectorAll(".dock-btn, #wv-standard, #wv-vault").forEach((btn) => {
  btn.addEventListener("click", () => {
    triggerHaptic("light");
    if (btn.dataset.dock === "settings") {
      refreshIntegrityUi();
      refreshBiometricUi();
    }
  });
});

// 5. Onboarding final button compatibility
const obDoneBtn = el("btn-ob-open-ext") || el("btn-ob-done");
if (obDoneBtn) {
  obDoneBtn.addEventListener("click", () => {
    triggerHaptic("medium");
    window.location.href = "./index.html";
  });
}

// 6. Session auto-lock notification
window.addEventListener("bell:session-locked", () => {
  showToast("Session locked after inactivity.");
  refreshBiometricUi();
});

// 7. Deep Link & App Link handler (never auto-signs; always routes through confirmation UI)
const capApp = window.Capacitor?.Plugins?.App;
if (capApp && typeof capApp.addListener === "function") {
  capApp.addListener("appUrlOpen", async ({ url } = {}) => {
    const parsed = parseBellQr(url);
    if (!parsed) {
      showToast("Ignored unsupported or unsafe deep link.");
      return;
    }
    try {
      await routeParsedPayload(parsed);
    } catch (err) {
      showToast(err?.message || "Could not process deep link.");
    }
  });
}

// Initial hydration
refreshBiometricUi();
refreshIntegrityUi();
loadNotifPref();
scheduleWidgetSync();
