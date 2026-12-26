// Automated security, CSP, zero-CDN, syntax, QR-parser & ZIP verification for Bell Wallet Extension + Mobile + Landing
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { parseStellarQr } from "../web/app/native-bridge.js";
import { encryptPayload, decryptPayload, estimatePasscodeStrength, shamirSplit2of3, shamirCombine2of3, toHex } from "../web/crypto-ux.js";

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
  "onboarding.html",
  "onboarding.css",
  "onboarding.js",
  "ext-i18n.js",
  "approve.html",
  "approve.js",
  "tokens.css",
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
  path.join(extDir, "onboarding.html"),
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
  path.join(extDir, "onboarding.js"),
  path.join(extDir, "ext-i18n.js"),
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
  assert.ok(!/\bnew\s+(?:sdk|getSdk)\s*\(\)\./.test(src), `JS operator-precedence bug (new sdk().X) found in ${f}`);
}
// Verify Extension popup reads exact Rust WalletStatus field names & zero inline .style.color/.style.fontSize
{
  const popSrc = readFileSync(path.join(extDir, "popup.js"), "utf8");
  assert.ok(popSrc.includes("balance_xlm"), "popup.js must read WalletStatus.balance_xlm");
  assert.ok(popSrc.includes("balance_primary"), "popup.js must read WalletStatus.balance_primary");
  assert.ok(popSrc.includes("st.spent"), "popup.js must read WalletStatus.spent");
  for (const extJs of ["popup.js", "onboarding.js", "approve.js"]) {
    const s = readFileSync(path.join(extDir, extJs), "utf8");
    assert.ok(!/\.style\.(?:color|fontSize|display)\s*=/.test(s), `inline .style.color/fontSize/display found in extension/${extJs}`);
  }
  const appHtml = readFileSync(path.join(webDir, "app", "index.html"), "utf8");
  const appI18n = readFileSync(path.join(webDir, "app", "i18n.js"), "utf8");
  assert.ok(!/Bell Wallet (?:App )?v2\.2|Create Bell Wallet v2/i.test(appHtml + appI18n), "stale v2.2 copy found in web/app/");
  assert.ok(existsSync(path.join(webDir, "tokens.css")), "missing shared web/tokens.css");
  for (const cssFile of ["landing.css", "styles.css"]) {
    assert.ok(!/:root\s*\{/.test(readFileSync(path.join(webDir, cssFile), "utf8")), `duplicate :root found in web/${cssFile}`);
  }
  for (const cssFile of ["popup.css", "onboarding.css"]) {
    assert.ok(!/:root\s*\{/.test(readFileSync(path.join(extDir, cssFile), "utf8")), `duplicate :root found in extension/${cssFile}`);
  }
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
for (const expected of ["manifest.json", "tokens.css", "background.js", "content.js", "inpage.js", "popup.html", "popup.js", "onboarding.html", "onboarding.js", "ext-i18n.js", "approve.html", "approve.js", "assets/icon-128.png", "assets/fonts/inter-400.woff2", "vendor/pq-bundle.js"]) {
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
// Extension i18n parity check (EN default -> VI)
{
  const html = readFileSync(path.join(extDir, "popup.html"), "utf8") + "\n" + readFileSync(path.join(extDir, "onboarding.html"), "utf8");
  const js = readFileSync(path.join(extDir, "ext-i18n.js"), "utf8");
  const keys = [...new Set([...html.matchAll(/data-i18n(?:-ph)?="([^"]+)"/g)].map((m) => m[1]))];
  const viIdx = js.indexOf("  vi: {");
  assert.ok(viIdx > 0, "EXTENSION missing vi dictionary");
  const enPart = js.slice(0, viIdx);
  const viPart = js.slice(viIdx);
  const missEn = keys.filter((k) => !enPart.includes(`${k}:`));
  const missVi = keys.filter((k) => !viPart.includes(`${k}:`));
  assert.deepEqual(missEn, [], `EXTENSION missing EN keys: ${missEn.join(", ")}`);
  assert.deepEqual(missVi, [], `EXTENSION missing VI keys: ${missVi.join(", ")}`);
  console.log(`I18N_PARITY_OK EXTENSION keys=${keys.length}`);
}

// 7. Verify Hardened KDF v3 (4MB Memory-Hard ROMix + 600k PBKDF2-SHA256 + AES-256-GCM) & Shamir 2-of-3
const st = estimatePasscodeStrength("BellQuantum#2026!");
assert.equal(st.score, 4, "expected strong passphrase score 4");
const encV3 = await encryptPayload({ walletId: "CTEST", secret: "pq-ok" }, "BellQuantum#2026!");
assert.equal(encV3.format, "bell-wallet-key-v3");
assert.equal(encV3.kdf, "MEMHARD-4MB-PBKDF2-SHA256-600000");
const decV3 = await decryptPayload(encV3, "BellQuantum#2026!");
assert.equal(decV3.secret, "pq-ok");
await assert.rejects(() => decryptPayload(encV3, "wrong-pass"), "wrong password must fail GCM tag");
const seed = new Uint8Array(32).map((_, i) => (i * 17 + 3) & 0xff);
const shares = shamirSplit2of3(seed);
assert.equal(toHex(shamirCombine2of3(shares[0], shares[2])), toHex(seed));
console.log(`CRYPTO_KDF_V3_OK kdf=${encV3.kdf} shamir=OK`);

console.log(`ALL_EXTENSION_MOBILE_WEB_TESTS_PASS version=${manifest.version} filesChecked=${jsTargets.length + htmlTargets.length}`);
