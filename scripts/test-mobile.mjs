// Bell Wallet Android (v4.8.0) - Automated Build, Security & Native Patch Verification Suite

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wwwDir = path.join(root, "mobile", "www");

// 1. Run clean mobile sync
execFileSync(process.execPath, [path.join(root, "scripts", "sync-mobile.mjs")], { stdio: "inherit" });

const requiredFiles = [
  "index.html",
  "onboarding.html",
  "cold-signer.html",
  "cold-signer.css",
  "cold-signer.js",
  "tokens.css",
  "popup.css",
  "onboarding.css",
  "mobile-shell.css",
  "chrome-shim.js",
  "android-bridge.js",
  "dapp-bridge.js",
  "mobile-enhancements.js",
  "popup.js",
  "onboarding.js",
  "crypto-ux.js",
  "soroban-client.js",
  "bip39-stellar.js",
  "ext-i18n.js",
  "config.js",
  "manifest.webmanifest",
  "vendor/stellar-sdk.min.js",
  "vendor/pq-bundle.js",
  "assets/tokens/xlm.svg",
  "assets/tokens/usdc.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
];
for (const rel of requiredFiles) {
  assert.ok(existsSync(path.join(wwwDir, rel)), `Missing mobile/www/${rel}`);
}
console.log(`MOBILE_BUNDLE_OK files=${requiredFiles.length}`);

// 2. Security & CSP audit of generated HTML pages
for (const htmlName of ["index.html", "onboarding.html", "cold-signer.html"]) {
  const html = readFileSync(path.join(wwwDir, htmlName), "utf8");
  assert.match(html, /Content-Security-Policy/i, `${htmlName} missing CSP`);
  assert.match(html, /viewport-fit=cover|width=device-width/i, `${htmlName} missing mobile viewport`);
  assert.equal(/\sstyle="/i.test(html), false, `${htmlName} contains forbidden inline style=""`);
  const inlineScripts = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].filter((m) => m[1].trim().length > 0);
  assert.equal(inlineScripts.length, 0, `${htmlName} contains inline <script>`);
  if (htmlName === "cold-signer.html") {
    assert.match(html, /connect-src 'none'/, "cold-signer.html MUST preserve connect-src 'none'");
  }
}
// Verify production CSP hardening (no plaintext localhost, frame-src 'none', form-action 'self')
const idxHtml = readFileSync(path.join(wwwDir, "index.html"), "utf8");
assert.ok(idxHtml.indexOf("chrome-shim.js") > 0 && idxHtml.indexOf("chrome-shim.js") < idxHtml.indexOf('src="./popup.js"'), "chrome-shim.js must load before popup.js");
assert.equal(/http:\/\/127\.0\.0\.1|http:\/\/localhost/i.test(idxHtml), false, "index.html CSP must not allow plaintext localhost");
assert.match(idxHtml, /frame-src 'none'/, "index.html CSP missing frame-src 'none'");
assert.match(idxHtml, /form-action 'self'/, "index.html CSP missing form-action 'self'");
const obHtml = readFileSync(path.join(wwwDir, "onboarding.html"), "utf8");
assert.ok(obHtml.indexOf("chrome-shim.js") > 0 && obHtml.indexOf("chrome-shim.js") < obHtml.indexOf('src="./onboarding.js"'), "chrome-shim.js must load before onboarding.js");
assert.equal(/http:\/\/127\.0\.0\.1|http:\/\/localhost/i.test(obHtml), false, "onboarding.html CSP must not allow plaintext localhost");
assert.match(obHtml, /frame-src 'none'/, "onboarding.html CSP missing frame-src 'none'");
assert.match(obHtml, /form-action 'self'/, "onboarding.html CSP missing form-action 'self'");

// Verify Capacitor config locks top-level WebView navigation
const capCfg = JSON.parse(readFileSync(path.join(root, "mobile", "capacitor.config.json"), "utf8"));
assert.deepEqual(capCfg.server.allowNavigation, [], "capacitor.config.json allowNavigation must be empty []");
console.log("MOBILE_CSP_AND_ORDER_OK");

// 3. Unit tests for chrome-shim.js (including security regressions)
const { createChromeShim } = await import("../mobile/src/chrome-shim.js");
let navTo = "";
let extTo = "";
let fakeNow = 1_700_000_000_000;
const shim = createChromeShim({
  localStore: null,
  capacitor: null,
  navigate: (u) => { navTo = u; },
  openExternal: (u) => { extTo = u; },
  sessionTtlMs: 1000,
  now: () => fakeNow,
});
assert.equal(shim._ramSession, undefined, "_ramSession must NOT be exposed");
await shim.storage.local.set({ bell_test: { ok: true } });
assert.deepEqual((await shim.storage.local.get("bell_test")).bell_test, { ok: true });
await shim.runtime.sendMessage({ type: "EXT_SET_SESSION", secret: "TEST_RAM_ONLY" });
assert.equal((await shim.runtime.sendMessage({ type: "EXT_GET_SESSION_SECRET" })).secret, "TEST_RAM_ONLY");
// Verify idle session TTL expiry wipes RAM secret
fakeNow += 1500;
const expiredRes = await shim.runtime.sendMessage({ type: "EXT_GET_SESSION_SECRET" });
assert.equal(expiredRes.ok, false);
assert.equal(expiredRes.expired, true);
assert.equal(expiredRes.secret, "");
// Verify lock, duress, network, onboarding
await shim.runtime.sendMessage({ type: "EXT_SET_SESSION", secret: "TEST_RAM_2" });
await shim.runtime.sendMessage({ type: "EXT_LOCK_SESSION" });
assert.equal((await shim.runtime.sendMessage({ type: "EXT_GET_SESSION_SECRET" })).secret, "");
await shim.runtime.sendMessage({ type: "EXT_TRIGGER_DURESS_LOCK" });
assert.equal((await shim.storage.local.get("bell_last_lock_mode")).bell_last_lock_mode, "duress");
await shim.runtime.sendMessage({ type: "EXT_SET_NETWORK", network: "mainnet" });
assert.equal((await shim.storage.local.get("bell_network")).bell_network, "mainnet");
await shim.runtime.sendMessage({ type: "EXT_OPEN_ONBOARDING" });
assert.equal(navTo, "./onboarding.html");
// Verify CSPRNG passkey session ID format
const pkRes = await shim.runtime.sendMessage({ type: "EXT_PASSKEY_START", kind: "auth" });
assert.match(pkRes.sid, /^m-\d+-[0-9a-f]{24}$/, "EXT_PASSKEY_START sid must use 24-char CSPRNG hex");
// Verify strict URL allowlist on tabs.create & windows.create
navTo = "";
extTo = "";
assert.equal((await shim.tabs.create({ url: "javascript:alert(1)" })).blocked, true);
assert.equal((await shim.tabs.create({ url: "file:///etc/passwd" })).blocked, true);
assert.equal((await shim.tabs.create({ url: "http://evil.com" })).blocked, true);
assert.equal((await shim.tabs.create({ url: "intent://scan/#Intent;end" })).blocked, true);
assert.equal((await shim.tabs.create({ url: "../secret.html" })).blocked, true);
assert.equal((await shim.windows.create({ url: "https://evil.com" })).blocked, true);
assert.equal(navTo, "");
assert.equal(extTo, "");
await shim.tabs.create({ url: "https://bell.astroteam.site/wallet/docs/" });
assert.equal(extTo, "https://bell.astroteam.site/wallet/docs/");
console.log("MOBILE_CHROME_SHIM_OK");

// 4. Unit tests for android-bridge.js (#1-#7) & dapp-bridge.js (#5)
const {
  Bcs2FrameCollector,
  isSafeHttpsUrl,
  parseBellNfcPayload,
  parseBellQr,
  probeX402Url,
  syncVaultWidgetState,
} = await import("../mobile/src/android-bridge.js");
const { buildDappCallbackUrl, parseDappRequestUri, simulateDappTransaction } = await import("../mobile/src/dapp-bridge.js");
const sampleG = "GDGJZJMI36MZQ4VW6XSRJNMJVECBFEZIVOPXKYO6OUHJZH537GDBHA2J";
assert.equal(parseBellQr(sampleG)?.kind, "address");
assert.equal(parseBellQr(`web+stellar:pay?destination=${sampleG}&amount=1.5&asset_code=USDC`)?.amount, "1.5");
assert.equal(parseBellQr("bcs2:1/73:2c44b10f:eyJwcm90")?.kind, "bcs2");
assert.equal(parseBellQr("https://bell.astroteam.site/402/p/alpha-report")?.kind, "x402_url");
assert.equal(parseBellQr("bellwallet://402?url=https%3A%2F%2Fbell.astroteam.site%2F402%2Fp%2Ftest")?.kind, "x402_url");
assert.equal(parseBellQr(`bellwallet://pay?destination=${sampleG}&amount=2.5&asset_code=XLM`)?.kind, "sep7");

// Reject SSRF, plaintext HTTP, oversized QR, malformed SEP-7
for (const badUrl of [
  "http://bell.astroteam.site/402/p/x",
  "https://127.0.0.1/402/p/x",
  "https://localhost/402/p/x",
  "https://169.254.169.254/402/p/x",
  "https://10.0.0.1/402/p/x",
  "https://192.168.1.5/402/p/x",
  "https://172.16.0.1/402/p/x",
  "https://[::1]/402/p/x",
  "https://user:pass@bell.astroteam.site/402/p/x",
]) {
  assert.equal(isSafeHttpsUrl(badUrl), false, `isSafeHttpsUrl should block ${badUrl}`);
  assert.equal(parseBellQr(badUrl), null, `parseBellQr should block ${badUrl}`);
}
assert.equal(parseBellQr("A".repeat(4097)), null, "oversized QR must be rejected");
assert.equal(parseBellQr(`web+stellar:pay?destination=${sampleG}&amount=NaN`), null, "invalid SEP-7 amount NaN");
assert.equal(parseBellQr(`web+stellar:pay?destination=${sampleG}&amount=-5`), null, "invalid SEP-7 amount -5");

// probeX402Url must block unsafe URLs without calling fetch
let fetchCalled = false;
const blockedProbe = await probeX402Url("http://127.0.0.1:8795/402/p/x", async () => { fetchCalled = true; });
assert.equal(blockedProbe.ok, false);
assert.equal(fetchCalled, false, "fetch must not be called for blocked URL");

// probeX402Url validates payTo, amountStroops, asset, and network
const mockPr = Buffer.from(JSON.stringify({ x402Version: 2, accepts: [{ payTo: sampleG, amountStroops: "500000", asset: "XLM", network: "stellar:testnet" }] })).toString("base64");
const probed = await probeX402Url("https://bell.astroteam.site/402/p/test", async (_u, opts) => {
  assert.equal(opts.redirect, "error", "probeX402Url must disable redirects");
  return new Response("{}", { status: 402, headers: { "payment-required": mockPr } });
});
assert.equal(probed.ok, true);
assert.equal(probed.payTo, sampleG);
assert.equal(probed.amountStroops, "500000");
assert.equal(probed.normalizedNetwork, "testnet");

const badAssetPr = Buffer.from(JSON.stringify({ x402Version: 2, accepts: [{ payTo: sampleG, amountStroops: "500000", asset: "EVIL", network: "stellar:testnet" }] })).toString("base64");
assert.equal((await probeX402Url("https://bell.astroteam.site/402/p/test", async () => new Response("{}", { status: 402, headers: { "payment-required": badAssetPr } }))).ok, false);
const badPayToPr = Buffer.from(JSON.stringify({ x402Version: 2, accepts: [{ payTo: "NOT_STELLAR", amountStroops: "500000", asset: "XLM", network: "stellar:testnet" }] })).toString("base64");
assert.equal((await probeX402Url("https://bell.astroteam.site/402/p/test", async () => new Response("{}", { status: 402, headers: { "payment-required": badPayToPr } }))).ok, false);
const zeroAmtPr = Buffer.from(JSON.stringify({ x402Version: 2, accepts: [{ payTo: sampleG, amountStroops: "0", asset: "XLM", network: "stellar:testnet" }] })).toString("base64");
assert.equal((await probeX402Url("https://bell.astroteam.site/402/p/test", async () => new Response("{}", { status: 402, headers: { "payment-required": zeroAmtPr } }))).ok, false);
const badNetPr = Buffer.from(JSON.stringify({ x402Version: 2, accepts: [{ payTo: sampleG, amountStroops: "100", asset: "XLM", network: "ethereum:mainnet" }] })).toString("base64");
assert.equal((await probeX402Url("https://bell.astroteam.site/402/p/test", async () => new Response("{}", { status: 402, headers: { "payment-required": badNetPr } }))).ok, false);
// 4b. Test Bcs2FrameCollector (#2 multi-frame Cold Signer)
const col = new Bcs2FrameCollector();
assert.equal(col.addFrame("bcs2:2/3:abcd1234:SECOND").accepted, true);
assert.equal(col.addFrame("bcs2:2/3:abcd1234:SECOND").duplicate, true);
assert.equal(col.addFrame("bcs2:1/3:deadbeef:WRONGHASH").accepted, false);
assert.equal(col.addFrame("bcs2:1/3:abcd1234:FIRST_").complete, false);
const lastFrame = col.addFrame("bcs2:3/3:abcd1234:THIRD");
assert.equal(lastFrame.complete, true);
assert.equal(lastFrame.percent, 100);
assert.equal(col.reassemble(), "FIRST_SECONDTHIRD");

// 4c. Test NFC payload parser (#4 Shamir + Cold Signer signed JSON)
const shamirParsed = parseBellNfcPayload("bell-shamir-v1:2/3:aabbccddeeff00112233445566778899");
assert.equal(shamirParsed?.kind, "shamir");
assert.equal(shamirParsed?.index, 2);
assert.equal(shamirParsed?.threshold, 3);
assert.equal(parseBellNfcPayload(JSON.stringify({ protocol: "bell-cold-v1", signatureHex: "aa11" }))?.kind, "cold_signed");

// 4d. Test WalletConnect v2 & SEP-43 Mobile dApp Bridge (#5)
const wcUri = `wc:${"a".repeat(64)}@2?relay-protocol=irn&symKey=${"b".repeat(64)}`;
assert.equal(parseBellQr(wcUri)?.kind, "dapp_uri");
assert.equal(parseDappRequestUri(wcUri)?.kind, "wc2_pair");
const sep43Sign = `bellwallet://dapp/sign?origin=https%3A%2F%2Fapp.example.com&callback=https%3A%2F%2Fapp.example.com%2Fcb&requestId=req_1234&method=signTransaction&xdr=AAAAAg%3D%3D&networkPassphrase=${encodeURIComponent("Test SDF Network ; September 2015")}`;
const parsedDapp = parseDappRequestUri(sep43Sign);
assert.equal(parsedDapp?.kind, "dapp_sign");
assert.equal(parsedDapp?.network, "testnet");
// Reject cross-origin callback hijack & insecure origin
assert.equal(parseDappRequestUri(sep43Sign.replace("app.example.com%2Fcb", "evil.com%2Fcb")), null);
assert.equal(parseDappRequestUri(sep43Sign.replace("https%3A%2F%2Fapp.example.com", "http%3A%2F%2F127.0.0.1")), null);
assert.equal(parseDappRequestUri(sep43Sign.replace("signTransaction", "evilMethod")), null);
const simRes = await simulateDappTransaction({
  xdr: "AAAAAg==",
  network: "testnet",
  fetchImpl: async () => new Response(JSON.stringify({ result: { minResourceFee: "12000" } }), { status: 200 }),
});
assert.equal(simRes.ok, true);
assert.equal(simRes.minResourceFee, "12000");
const cbUrl = buildDappCallbackUrl({ callback: "https://app.example.com/cb", requestId: "req_1234", status: "approved", result: "GDTEST" });
assert.match(cbUrl, /^https:\/\/app\.example\.com\/cb\?/);
assert.equal(buildDappCallbackUrl({ callback: "javascript:alert(1)", requestId: "req_1", status: "approved" }), null);

// 4e. Test privacy-safe widget state sanitizer (#7)
let capturedWidget = null;
const sanitizedWidget = await syncVaultWidgetState(
  { mode: "QUANTUM VAULT", capPercent: 145, undoActive: true, undoEtaSec: 42, network: "testnet", balance: 9999, address: sampleG },
  { updateWidgetState: async (v) => { capturedWidget = v; } },
);
assert.equal(sanitizedWidget.capPercent, 100);
assert.equal("balance" in capturedWidget, false, "widget must NEVER receive balance");
assert.equal("address" in capturedWidget, false, "widget must NEVER receive address");

// 4f. Verify Android App Links assetlinks.json (#3)
const assetLinks = JSON.parse(readFileSync(path.join(root, "web", ".well-known", "assetlinks.json"), "utf8"));
assert.equal(Array.isArray(assetLinks), true);
assert.equal(assetLinks[0]?.target?.package_name, "site.astroteam.bellwallet");
assert.ok(assetLinks[0]?.relation?.includes("delegate_permission/common.handle_all_urls"));
console.log("MOBILE_ANDROID_BRIDGE_OK");

// 5. Test prepare-android-native.py full app/ hardening idempotently (#1-#7)
const tmpApp = mkdtempSync(path.join(os.tmpdir(), "bell-android-qa-"));
const tmpAndroid = path.join(tmpApp, "src", "main");
try {
  mkdirSync(path.join(tmpAndroid, "res", "mipmap-anydpi-v26"), { recursive: true });
  writeFileSync(
    path.join(tmpApp, "build.gradle"),
    `android {\n    buildTypes {\n        release {\n            minifyEnabled false\n        }\n    }\n}\ndependencies {\n}\n`,
  );
  writeFileSync(
    path.join(tmpAndroid, "AndroidManifest.xml"),
    `<manifest package="site.astroteam.bellwallet">\n  <application android:allowBackup="true">\n    <activity android:name=".MainActivity">\n    </activity>\n  </application>\n</manifest>\n`,
  );
  execFileSync("python", [path.join(root, "scripts", "prepare-android-native.py"), "--dry-run-dir", tmpApp], { stdio: "inherit" });
  // Run twice to verify idempotency
  execFileSync("python", [path.join(root, "scripts", "prepare-android-native.py"), "--dry-run-dir", tmpApp], { stdio: "inherit" });
  const patchedXml = readFileSync(path.join(tmpAndroid, "AndroidManifest.xml"), "utf8");
  assert.match(patchedXml, /android:allowBackup="false"/);
  assert.match(patchedXml, /android:fullBackupContent="false"/);
  assert.match(patchedXml, /android:usesCleartextTraffic="false"/);
  assert.match(patchedXml, /android:networkSecurityConfig="@xml\/network_security_config"/);
  assert.match(patchedXml, /USE_BIOMETRIC/);
  assert.match(patchedXml, /POST_NOTIFICATIONS/);
  assert.match(patchedXml, /CAMERA/);
  assert.match(patchedXml, /android:scheme="bellwallet"/);
  assert.match(patchedXml, /android:scheme="wc"/);
  assert.match(patchedXml, /android:pathPrefix="\/402\/p\/"/);
  assert.match(patchedXml, /BellVaultWidgetProvider/);
  const netCfgPath = path.join(tmpAndroid, "res", "xml", "network_security_config.xml");
  assert.equal(existsSync(netCfgPath), true, "network_security_config.xml must exist");
  const netCfg = readFileSync(netCfgPath, "utf8");
  assert.match(netCfg, /cleartextTrafficPermitted="false"/);
  assert.match(netCfg, /bell\.astroteam\.site/);
  assert.equal(existsSync(path.join(tmpAndroid, "res", "xml", "bell_vault_widget_info.xml")), true);
  assert.equal(existsSync(path.join(tmpAndroid, "res", "layout", "widget_bell_vault.xml")), true);
  assert.equal(existsSync(path.join(tmpAndroid, "res", "drawable", "widget_bell_bg.xml")), true);

  const javaDir = path.join(tmpAndroid, "java", "site", "astroteam", "bellwallet");
  for (const cls of [
    "MainActivity.java",
    "BellHardwareAuthPlugin.java",
    "BellQrScannerPlugin.java",
    "BellNfcPlugin.java",
    "BellIntegrityPlugin.java",
    "BellWidgetPlugin.java",
    "BellVaultWidgetProvider.java",
  ]) {
    assert.equal(existsSync(path.join(javaDir, cls)), true, `Missing generated ${cls}`);
  }
  const patchedJava = readFileSync(path.join(javaDir, "MainActivity.java"), "utf8");
  assert.match(patchedJava, /FLAG_SECURE/);
  assert.match(patchedJava, /registerPlugin\(BellHardwareAuthPlugin\.class\)/);
  assert.match(patchedJava, /registerPlugin\(BellQrScannerPlugin\.class\)/);
  assert.match(patchedJava, /registerPlugin\(BellNfcPlugin\.class\)/);
  assert.match(patchedJava, /registerPlugin\(BellIntegrityPlugin\.class\)/);
  assert.match(patchedJava, /registerPlugin\(BellWidgetPlugin\.class\)/);
  assert.match(patchedJava, /setAllowFileAccess\(false\)/);
  assert.match(patchedJava, /setAllowUniversalAccessFromFileURLs\(false\)/);

  const patchedGradle = readFileSync(path.join(tmpApp, "build.gradle"), "utf8");
  assert.match(patchedGradle, /minifyEnabled true/);
  assert.match(patchedGradle, /shrinkResources true/);
  assert.match(patchedGradle, /androidx\.biometric:biometric/);
  assert.match(patchedGradle, /camera-camera2/);
  assert.match(patchedGradle, /barcode-scanning/);
  assert.match(patchedGradle, /play:integrity/);
  assert.equal(existsSync(path.join(tmpApp, "proguard-rules.pro")), true);
  assert.equal(existsSync(path.join(tmpAndroid, "res", "mipmap-xxxhdpi", "ic_launcher.png")), true);
  assert.equal(existsSync(path.join(tmpAndroid, "res", "mipmap-anydpi-v26")), false);
  console.log("ANDROID_NATIVE_HARDENING_OK");
} finally {
  rmSync(tmpApp, { recursive: true, force: true });
}

console.log("ALL_MOBILE_TESTS_PASS v4.8.0");
