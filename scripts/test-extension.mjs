// Automated security, CSP, zero-CDN, syntax, QR-parser & ZIP verification for Bell Wallet Extension + Mobile + Landing
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { parseStellarQr } from "../web/app/native-bridge.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extDir = path.join(root, "extension");
const webDir = path.join(root, "web");
const mobWww = path.join(root, "mobile", "www");

// 1. Validate MV3 Manifest & referenced files
const manifest = JSON.parse(readFileSync(path.join(extDir, "manifest.json"), "utf8"));
assert.equal(manifest.manifest_version, 3, "manifest_version must be 3");
assert.equal(manifest.content_security_policy.extension_pages, "script-src 'self'; object-src 'self';");
for (const iconPath of Object.values(manifest.icons)) {
  assert.ok(existsSync(path.join(extDir, iconPath)), `missing icon ${iconPath}`);
}
for (const reqFile of [
  manifest.action.default_popup,
  manifest.background.service_worker,
  "content.js",
  "inpage.js",
  "popup.js",
  "popup.css",
  "approve.html",
  "approve.js",
  "crypto-ux.js",
  "config.js",
  "vendor/pq-bundle.js",
  "vendor/stellar-sdk.min.js",
]) {
  assert.ok(existsSync(path.join(extDir, reqFile)), `missing extension file ${reqFile}`);
}

// 2. Strict MV3 CSP & DOM XSS checks across extension/, web/landing.js, web/app/
const htmlTargets = [
  path.join(extDir, "popup.html"),
  path.join(extDir, "approve.html"),
  path.join(webDir, "index.html"),
  path.join(webDir, "app", "index.html"),
];
for (const f of htmlTargets) {
  const html = readFileSync(f, "utf8");
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), `inline <script> found in ${f}`);
  assert.ok(!/\son[a-z]+\s*=/i.test(html), `inline event handler found in ${f}`);
  assert.ok(!/cdn\.jsdelivr|unpkg\.com|cdnjs\.cloudflare|fonts\.googleapis/i.test(html), `external CDN found in ${f}`);
}

const jsTargets = [
  path.join(extDir, "background.js"),
  path.join(extDir, "content.js"),
  path.join(extDir, "inpage.js"),
  path.join(extDir, "popup.js"),
  path.join(extDir, "approve.js"),
  path.join(webDir, "landing.js"),
  path.join(webDir, "wallet.js"),
  path.join(webDir, "crypto-ux.js"),
  path.join(webDir, "config.js"),
  path.join(webDir, "app", "native-bridge.js"),
  path.join(webDir, "app", "i18n.js"),
  path.join(webDir, "app", "sw.js"),
];
for (const f of jsTargets) {
  execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });
  const src = readFileSync(f, "utf8");
  assert.ok(!/\beval\s*\(/.test(src), `eval() found in ${f}`);
  assert.ok(!/\bnew\s+Function\s*\(/.test(src), `new Function() found in ${f}`);
  assert.ok(!/\.innerHTML\s*=/.test(src) || f.endsWith("wallet.js"), `unexpected .innerHTML assignment in ${f}`);
}

// 3. Test Mobile QR URI parser
const sampleContract = "CDXMGXEIYA5BE6HV7SFZ33IYBQCXQ4WKCELCLJQW4EWWC3D4TYEJEXV7";
const sampleAcct = "GDGJZJMI36MZQ4VW6XSRJNMJVECBFEZIVOPXKYO6OUHJZH537GDBHA2J";
assert.deepEqual(parseStellarQr(sampleContract), { destination: sampleContract, amount: "" });
assert.deepEqual(parseStellarQr(`web+stellar:pay?destination=${sampleAcct}&amount=12.5`), { destination: sampleAcct, amount: "12.5" });
assert.equal(parseStellarQr("javascript:alert(1)"), null);
assert.equal(parseStellarQr("not-a-stellar-address"), null);

// 4. Verify ZIP package integrity
const zipFile = path.join(root, "dist", `bell-wallet-extension-v${manifest.version}.zip`);
assert.ok(existsSync(zipFile), `missing packaged zip ${zipFile}`);
const pyCmd = process.platform === "win32" ? "python" : "python3";
const zipList = execFileSync(
  pyCmd,
  ["-c", "import sys, zipfile; z=zipfile.ZipFile(sys.argv[1]); print('\\n'.join(z.namelist())); assert z.testzip() is None", zipFile],
  { encoding: "utf8" }
);
for (const expected of ["manifest.json", "background.js", "content.js", "inpage.js", "popup.html", "popup.js", "approve.html", "approve.js", "assets/icon-128.png", "vendor/pq-bundle.js"]) {
  assert.ok(zipList.includes(expected), `ZIP missing ${expected}`);
}

// 5. Verify mobile/www synced bundle if present
if (existsSync(mobWww)) {
  assert.ok(existsSync(path.join(mobWww, "index.html")), "mobile/www/index.html missing");
  assert.ok(existsSync(path.join(mobWww, "native-bridge.js")), "mobile/www/native-bridge.js missing");
  const mobHtml = readFileSync(path.join(mobWww, "index.html"), "utf8");
  assert.ok(!mobHtml.includes("../vendor/"), "mobile/www/index.html still has unrewritten ../vendor/ path");
}

// 6. Verify 100% VI/EN i18n parity across Homepage and Web App
function assertI18nParity(htmlPath, jsPath, label) {
  const html = readFileSync(htmlPath, "utf8");
  const js = readFileSync(jsPath, "utf8");
  const keys = [...new Set([...html.matchAll(/data-i18n(?:-ph)?="([^"]+)"/g)].map((m) => m[1]))];
  const enIdx = js.indexOf("  en: {");
  assert.ok(enIdx > 0, `${label}: missing en dictionary`);
  const viPart = js.slice(0, enIdx);
  const enPart = js.slice(enIdx);
  const missVi = keys.filter((k) => !viPart.includes(`${k}:`));
  const missEn = keys.filter((k) => !enPart.includes(`${k}:`));
  assert.deepEqual(missVi, [], `${label} missing VI keys: ${missVi.join(", ")}`);
  assert.deepEqual(missEn, [], `${label} missing EN keys: ${missEn.join(", ")}`);
  console.log(`I18N_PARITY_OK ${label} keys=${keys.length}`);
}
assertI18nParity(path.join(webDir, "index.html"), path.join(webDir, "landing.js"), "HOMEPAGE");
assertI18nParity(path.join(webDir, "app", "index.html"), path.join(webDir, "app", "i18n.js"), "WEB_APP");

console.log(`ALL_EXTENSION_MOBILE_WEB_TESTS_PASS version=${manifest.version} filesChecked=${jsTargets.length + htmlTargets.length}`);
