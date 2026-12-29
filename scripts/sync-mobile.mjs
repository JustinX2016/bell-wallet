// Bell Wallet Android (v4.8.0) - Clean Self-Contained Mobile WWW Bundler
// Assembles mobile/www/ directly from audited extension/ v4.7.0 + web/cold-signer.* + mobile/src/.
// Zero edits to extension/, web/, or contracts/.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extDir = path.join(root, "extension");
const webDir = path.join(root, "web");
const mobSrc = path.join(root, "mobile", "src");
const wwwDir = path.join(root, "mobile", "www");

const WEBVIEW_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://soroban-testnet.stellar.org https://horizon-testnet.stellar.org https://mainnet.sorobanrpc.com https://horizon.stellar.org https://friendbot.stellar.org https://bell.astroteam.site; object-src 'none'; base-uri 'self'; frame-src 'none'; form-action 'self'";

function copyDir(src, dst) {
  if (!existsSync(src)) return;
  mkdirSync(dst, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else copyFileSync(s, d);
  }
}

// Reset mobile/www cleanly so stale v3.0 files never linger
rmSync(wwwDir, { recursive: true, force: true });
mkdirSync(wwwDir, { recursive: true });

// 1. Copy audited v4.7.0 extension core files
const extFiles = [
  "tokens.css",
  "popup.css",
  "onboarding.css",
  "popup.js",
  "onboarding.js",
  "crypto-ux.js",
  "soroban-client.js",
  "bip39-stellar.js",
  "ext-i18n.js",
  "config.js",
];
for (const f of extFiles) {
  copyFileSync(path.join(extDir, f), path.join(wwwDir, f));
}
copyDir(path.join(extDir, "modules"), path.join(wwwDir, "modules"));
copyDir(path.join(extDir, "vendor"), path.join(wwwDir, "vendor"));
copyDir(path.join(extDir, "assets"), path.join(wwwDir, "assets"));

// Extra launcher icons from web/assets (192 / 512 / apple-touch-icon)
for (const icon of ["icon-192.png", "icon-512.png", "apple-touch-icon.png"]) {
  const s = path.join(webDir, "assets", icon);
  if (existsSync(s)) copyFileSync(s, path.join(wwwDir, "assets", icon));
}

// 2. Copy Air-Gapped Cold Signer (preserves strict connect-src 'none'!)
let csHtml = readFileSync(path.join(webDir, "cold-signer.html"), "utf8");
csHtml = csHtml
  .replace(/href="\.\/tokens\.css\?v=[^"]*"/, 'href="./tokens.css"')
  .replace(/href="\.\/cold-signer\.css\?v=[^"]*"/, 'href="./cold-signer.css"')
  .replace(/src="\.\/cold-signer\.js\?v=[^"]*"/, 'src="./cold-signer.js"')
  .replace(
    /<nav class="cs-topnav"[^>]*>[\s\S]*?<\/nav>/,
    '<nav class="cs-topnav" aria-label="Quick navigation"><a href="./index.html">← Bell Wallet</a></nav>',
  )
  .replace(
    /<div class="cs-foot-links">[\s\S]*?<\/div>/,
    '<div class="cs-foot-links"><a href="./index.html">Back to Bell Wallet</a></div>',
  );
writeFileSync(path.join(wwwDir, "cold-signer.html"), csHtml);
copyFileSync(path.join(webDir, "cold-signer.css"), path.join(wwwDir, "cold-signer.css"));
copyFileSync(path.join(webDir, "cold-signer.js"), path.join(wwwDir, "cold-signer.js"));

// 3. Copy mobile/src/ shell, shim, and bridge
for (const f of ["chrome-shim.js", "android-bridge.js", "dapp-bridge.js", "mobile-shell.css", "mobile-enhancements.js", "manifest.webmanifest"]) {
  copyFileSync(path.join(mobSrc, f), path.join(wwwDir, f));
}
// Backward-compatibility alias expected by scripts/test-extension.mjs
writeFileSync(
  path.join(wwwDir, "native-bridge.js"),
  `export { getAndroidCapabilities as getNativeCapabilities, parseBellQr as parseStellarQr, scanBellQr as scanStellarQr, triggerHaptic, nativeBiometricPrompt, watchOfflineMode } from "./android-bridge.js";\n`,
);

// 4. Generate mobile/www/index.html from extension/popup.html
let indexHtml = readFileSync(path.join(extDir, "popup.html"), "utf8");
indexHtml = indexHtml.replace(
  "<title>Bell Wallet v4.7.0</title>",
  `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#06090f">
  <meta http-equiv="Content-Security-Policy" content="${WEBVIEW_CSP}">
  <link rel="icon" type="image/png" href="./assets/icon-32.png">
  <link rel="manifest" href="./manifest.webmanifest">
  <title>Bell Wallet v4.8.0</title>`,
);
indexHtml = indexHtml.replace(
  '<link rel="stylesheet" href="popup.css">',
  '<link rel="stylesheet" href="popup.css">\n  <link rel="stylesheet" href="./mobile-shell.css">',
);

// Inject StrongBox Biometric Unlock button right below Unlock button on Lock Screen (#1)
indexHtml = indexHtml.replace(
  '<button type="button" id="btn-unlock-go" class="btn primary pill-btn full" data-i18n="lock_btn">Unlock</button>',
  `<button type="button" id="btn-unlock-go" class="btn primary pill-btn full" data-i18n="lock_btn">Unlock</button>\n    <button type="button" id="btn-unlock-bio" class="btn secondary full m-bio-btn hidden">Unlock with Biometrics (StrongBox)</button>`,
);

// Inject Offline / Airplane Mode Cold Signer Banner right below topbar
const offlineBanner = `
  <div id="m-offline-banner" class="m-offline-banner hidden" role="status" aria-live="polite">
    <div>
      <strong>Offline / Airplane Mode</strong>
      <span>Safe to launch Air-Gapped Cold Signer (0 network).</span>
    </div>
    <button type="button" id="btn-m-offline-cold" class="btn secondary sm">Cold Sign</button>
  </div>`;
indexHtml = indexHtml.replace("</header>", `</header>${offlineBanner}`);

// Inject Scan QR/x402 + Built-in Cold Signer quick bar cleanly at top of #home-active (and welcome card)
const mobileUtilBar = `
      <div class="m-util-bar" role="group" aria-label="Mobile quick tools">
        <button type="button" id="btn-mobile-scan" class="m-util-btn is-scan">
          <svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2M4 12h16"/></svg>
          <span>Scan QR / 402</span>
        </button>
        <button type="button" id="btn-mobile-cold" class="m-util-btn is-cold">
          <svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>
          <span>Cold Signer</span>
        </button>
      </div>`;
indexHtml = indexHtml.replace('<section id="v-home" class="view active">', `<section id="v-home" class="view active">${mobileUtilBar}`);

// Inject Android Security & Hardware Card inside Settings (#1, #4, #5, #6, #7)
const androidSettingsCard = `
      <div id="m-android-card" class="card m-android-card stagger-2">
        <div class="row-between mb-xs">
          <h3 class="no-mb">Android Security &amp; Hardware</h3>
          <span id="m-integrity-badge" class="row-badge">WEB</span>
        </div>
        <p id="m-integrity-desc" class="muted card-desc">Checking device integrity posture…</p>

        <div class="m-hw-row">
          <div class="m-hw-copy">
            <strong>StrongBox Biometric Unlock</strong>
            <small class="muted">Hardware-wrapped AES-GCM session key</small>
          </div>
          <button type="button" id="btn-m-bio-toggle" class="btn secondary sm">Enable</button>
        </div>

        <div class="m-hw-row">
          <div class="m-hw-copy">
            <strong>NFC Cold Card / Shamir</strong>
            <small class="muted">Tap to read signed payload or share</small>
          </div>
          <button type="button" id="btn-m-nfc-read" class="btn secondary sm">Tap NFC</button>
        </div>

        <div class="m-hw-row">
          <div class="m-hw-copy">
            <strong>Undo Send &amp; Cap Alerts</strong>
            <small class="muted">Privacy-safe notifications (no balances)</small>
          </div>
          <button type="button" id="btn-m-notif-toggle" class="btn secondary sm">Off</button>
        </div>

        <div class="m-dapp-box">
          <label for="m-dapp-uri-in" class="m-dapp-lbl">Mobile dApp / WalletConnect v2 URI</label>
          <div class="m-scan-row">
            <input id="m-dapp-uri-in" type="text" class="m-scan-input" placeholder="wc:... or bellwallet://dapp/..." spellcheck="false" autocomplete="off">
            <button type="button" id="btn-m-dapp-open" class="btn primary sm">Open</button>
          </div>
        </div>
      </div>
`;
indexHtml = indexHtml.replace(
  '<button type="button" class="menu-pill menu-about-pill stagger-3" id="menu-open-full">',
  `${androidSettingsCard}\n      <button type="button" class="menu-pill menu-about-pill stagger-3" id="menu-open-full">`,
);

// Inject x402, Mobile dApp Approval & NFC Tap Modals
const x402Modal = `
  <div id="m-x402-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="mx4-title">
    <div class="modal-card">
      <span class="m-tag">HTTP 402 V2 INVOICE</span>
      <h3 id="mx4-title">Bell 402 Payment Required</h3>
      <div class="m-x402-kv"><span>Amount</span><strong id="mx4-price" class="m-x402-price">0.00 XLM</strong></div>
      <div class="m-x402-kv"><span>Network</span><code id="mx4-net" class="mono">stellar:testnet</code></div>
      <div class="m-x402-kv"><span>Recipient</span><code id="mx4-payto" class="mono">G...</code></div>
      <div class="m-x402-kv"><span>Host</span><code id="mx4-host" class="mono">bell.astroteam.site</code></div>
      <div class="m-x402-kv"><span>Resource</span><code id="mx4-url" class="mono">https://...</code></div>
      <div id="mx4-warn" class="m-x402-warn hidden" role="alert"></div>
      <div class="grid2 mt-sm">
        <button type="button" id="mx4-cancel" class="btn secondary">Cancel</button>
        <button type="button" id="mx4-confirm" class="btn primary">Continue to Pay</button>
      </div>
    </div>
  </div>
  <div id="m-dapp-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="mdapp-title">
    <div class="modal-card">
      <span id="mdapp-tag" class="m-tag">SEP-43 MOBILE dAPP</span>
      <h3 id="mdapp-title">dApp Request</h3>
      <div class="m-x402-kv"><span>Origin</span><code id="mdapp-origin" class="mono">https://...</code></div>
      <div class="m-x402-kv"><span>Method</span><code id="mdapp-method" class="mono">getAddress</code></div>
      <div class="m-x402-kv"><span>Network</span><code id="mdapp-net" class="mono">testnet</code></div>
      <div id="mdapp-sim" class="m-dapp-sim hidden"></div>
      <div id="mdapp-warn" class="m-x402-warn hidden" role="alert"></div>
      <div class="grid2 mt-sm">
        <button type="button" id="mdapp-reject" class="btn secondary">Reject</button>
        <button type="button" id="mdapp-approve" class="btn primary">Approve</button>
      </div>
    </div>
  </div>
  <div id="m-nfc-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="mnfc-title">
    <div class="modal-card">
      <span class="m-tag">NFC COLD CARD</span>
      <h3 id="mnfc-title">Hold Card Near Phone</h3>
      <div class="m-nfc-pulse" aria-hidden="true">NFC</div>
      <p id="mnfc-status" class="muted card-desc">Waiting for Bell Cold Card or Shamir share tag…</p>
      <button type="button" id="mnfc-close" class="btn secondary full">Cancel</button>
    </div>
  </div>`;

// Load chrome-shim BEFORE popup.js, and mobile-enhancements AFTER popup.js
indexHtml = indexHtml.replace(
  '<script type="module" src="popup.js"></script>',
  `${x402Modal}\n  <script type="module" src="./chrome-shim.js"></script>\n  <script type="module" src="./popup.js"></script>\n  <script type="module" src="./mobile-enhancements.js"></script>`,
);
writeFileSync(path.join(wwwDir, "index.html"), indexHtml);

// 5. Generate mobile/www/onboarding.html from extension/onboarding.html
let obHtml = readFileSync(path.join(extDir, "onboarding.html"), "utf8");
obHtml = obHtml.replace(
  "<title>Welcome to Bell Wallet v4.7.0 - Setup</title>",
  `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#06090f">
  <meta http-equiv="Content-Security-Policy" content="${WEBVIEW_CSP}">
  <link rel="icon" type="image/png" href="./assets/icon-32.png">
  <link rel="manifest" href="./manifest.webmanifest">
  <title>Bell Wallet v4.8.0 - Setup</title>`,
);
obHtml = obHtml.replace('<span class="ver-tag">v4.7.0</span>', '<span class="ver-tag">v4.8.0</span>');
obHtml = obHtml.replace(
  '<link rel="stylesheet" href="onboarding.css">',
  '<link rel="stylesheet" href="onboarding.css">\n  <link rel="stylesheet" href="./mobile-shell.css">',
);
obHtml = obHtml.replace(
  '<script type="module" src="onboarding.js"></script>',
  '<script type="module" src="./chrome-shim.js"></script>\n  <script type="module" src="./onboarding.js"></script>\n  <script type="module" src="./mobile-enhancements.js"></script>',
);
writeFileSync(path.join(wwwDir, "onboarding.html"), obHtml);

console.log(`MOBILE_WWW_SYNC_OK v4.8.0 dir=${wwwDir}`);
