// Automated security, CSP, zero-CDN, syntax, QR-parser & ZIP verification for Bell Wallet Extension + Mobile + Landing
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { parseStellarQr } from "../web/qr-uri.js";
import { activityIsNoise } from "../extension/modules/activity-helpers.js";
import { assessApprovalRisk } from "../extension/modules/risk-radar.js";
import {
  decryptClaimKit,
  decryptPayload,
  encryptClaimKit,
  encryptPayload,
  estimatePasscodeStrength,
  hasPinVault,
  hasSecondarySlot,
  listVaultBackups,
  mergeVaultAccounts,
  normalizeVaultSnapshot,
  savePinVault,
  stripColdPqKey,
  toHex,
  unlockPinVault,
  verifyPinVaultPasscode,
} from "../web/crypto-ux.js";
import {
  computeMerkleTree,
  deriveDeterministicVaultSalt,
  getDirectActivity,
  getNet,
  isV45VaultStatus,
  predictContractId,
} from "../web/soroban-client.js";
import {
  derivePqSeedFromMnemonic,
  deriveStellarSecretFromMnemonic,
  generateMnemonic12,
  validateMnemonic,
} from "../web/bip39-stellar.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extDir = path.join(root, "extension");
const webDir = path.join(root, "web");
const mobWww = path.join(root, "mobile", "www");

// 1. Validate MV3 Manifest, Chrome Web Store compliance & referenced files
const manifest = JSON.parse(readFileSync(path.join(extDir, "manifest.json"), "utf8"));
assert.equal(manifest.manifest_version, 3, "manifest_version must be 3");
assert.equal(manifest.content_security_policy.extension_pages, "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none';");
assert.ok(manifest.name && manifest.name.length <= 45, `CWS manifest.name must be <= 45 chars (got ${manifest.name?.length})`);
assert.ok(manifest.short_name && manifest.short_name.length <= 12, `CWS manifest.short_name must be <= 12 chars (got ${manifest.short_name?.length})`);
assert.ok(manifest.description && manifest.description.length <= 132, `CWS manifest.description must be <= 132 chars (got ${manifest.description?.length})`);
assert.ok(typeof manifest.homepage_url === "string" && manifest.homepage_url.startsWith("https://"), "CWS manifest.homepage_url must be HTTPS");
assert.ok(!manifest.permissions.includes("notifications"), "CWS least-privilege: unused 'notifications' permission must be removed");
assert.deepEqual([...manifest.permissions].sort(), ["alarms", "storage"], "CWS least-privilege: permissions must be strictly ['alarms', 'storage']");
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
  "bip39-stellar.js",
  "soroban-client.js",
  "config.js",
  "vendor/pq-bundle.js",
  "vendor/stellar-sdk.min.js",
]) {
  assert.ok(existsSync(path.join(extDir, reqFile)), `missing extension file ${reqFile}`);
}

// 2. Strict MV3 CSP & DOM XSS checks across extension/, web/landing.js, web/x402.js
const htmlTargets = [
  path.join(extDir, "popup.html"),
  path.join(extDir, "onboarding.html"),
  path.join(extDir, "approve.html"),
  path.join(webDir, "index.html"),
  path.join(webDir, "docs", "index.html"),
  path.join(webDir, "privacy.html"),
  path.join(webDir, "p.html"),
  path.join(webDir, "claim.html"),
  path.join(webDir, "x402.html"),
  path.join(webDir, "cold-signer.html"),
  path.join(webDir, "plugins", "index.html"),
  path.join(webDir, "scanner.html"),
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
  path.join(extDir, "modules", "format.js"),
  path.join(extDir, "modules", "activity-helpers.js"),
  path.join(extDir, "modules", "vault-v45.js"),
  path.join(extDir, "modules", "vault-os.js"),
  path.join(extDir, "modules", "risk-radar.js"),
  path.join(webDir, "cold-signer.js"),
  path.join(webDir, "plugins", "plugins.js"),
  path.join(webDir, "scanner.js"),
  path.join(extDir, "onboarding.js"),
  path.join(extDir, "ext-i18n.js"),
  path.join(extDir, "approve.js"),
  path.join(webDir, "landing.js"),
  path.join(webDir, "docs", "docs.js"),
  path.join(webDir, "passkey-bridge.js"),
  path.join(webDir, "claim.js"),
  path.join(webDir, "x402.js"),
  path.join(webDir, "qr-uri.js"),
  path.join(webDir, "crypto-ux.js"),
  path.join(webDir, "bip39-stellar.js"),
  path.join(webDir, "soroban-client.js"),
  path.join(webDir, "config.js"),
  path.join(root, "packages", "bell-wallet-kit", "index.js"),
];
for (const f of jsTargets) {
  execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });
  const src = readFileSync(f, "utf8");
  assert.ok(!/\beval\s*\(/.test(src), `eval() found in ${f}`);
  assert.ok(!/\bnew\s+Function\s*\(/.test(src), `new Function() found in ${f}`);
  assert.ok(!/\.innerHTML\s*=/.test(src), `unexpected .innerHTML assignment in ${f}`);
  assert.ok(!/\bnew\s+(?:sdk|getSdk)\s*\(\)\./.test(src), `JS operator-precedence bug (new sdk().X) found in ${f}`);
}
// Verify Extension v4.0 architecture, security invariants, zero bloat & exact Rust field names
{
  const popSrc = readFileSync(path.join(extDir, "popup.js"), "utf8");
  const popHtml = readFileSync(path.join(extDir, "popup.html"), "utf8");
  const bgSrc = readFileSync(path.join(extDir, "background.js"), "utf8");
  const clientSrc = readFileSync(path.join(webDir, "soroban-client.js"), "utf8");
  const landHtml = readFileSync(path.join(webDir, "index.html"), "utf8");

  assert.ok(popSrc.includes("balance_xlm"), "popup.js must read WalletStatus.balance_xlm");
  assert.ok(popSrc.includes("balance_primary"), "popup.js must read WalletStatus.balance_primary");
  assert.ok(popSrc.includes("mldsa_pk_hash"), "popup.js must verify WalletStatus.mldsa_pk_hash");
  assert.ok(clientSrc.includes("Horizon.Server"), "soroban-client.js must submit classic DEX Swap directly via Horizon.Server");
  assert.ok(clientSrc.includes("deriveDeterministicVaultSalt") && clientSrc.includes("predictContractId"), "soroban-client.js must provide deterministic salt & contract ID prediction");
  assert.ok(clientSrc.includes("verifyWebAuthnAssertionLocal"), "soroban-client.js must verify WebAuthn P-256 assertions locally");
  assert.ok(bgSrc.includes("sender?.id === chrome.runtime.id") || bgSrc.includes("sender.id === chrome.runtime.id"), "background.js must verify sender.id === chrome.runtime.id");
  assert.ok(bgSrc.includes("sanitizeSessionWallet") && bgSrc.includes("EXT_PASSKEY_START"), "background.js must sanitize session secrets and run Passkey polling");
  assert.ok(popSrc.includes("EXT_PASSKEY_START"), "popup.js must use background.js Passkey polling");
  assert.ok(popSrc.includes("verifyWebAuthnAssertionLocal"), "popup.js must verify WebAuthn PoP on register");
  assert.ok(popSrc.includes("set_trusted_contact") && popSrc.includes("false"), "popup.js must revoke trusted contacts on-chain when deleted");
  assert.ok(popSrc.includes("revealRecoverySecretsUi"), "popup.js must provide authenticated Recovery Phrase & Keys screen");

  // Ensure removed v3 bloat never creeps back into Extension or Homepage
  for (const banned of ["Auto-Yield", "5.4% APY", "btn-duress", "btn-shamir", "btn-x402-probe", "btn-pk-verify", "EURC"]) {
    assert.ok(!popHtml.includes(banned), `Removed bloat '${banned}' found in extension/popup.html`);
    assert.ok(!popSrc.includes(banned), `Removed bloat '${banned}' found in extension/popup.js`);
  }
  assert.ok(!/\.apk|\.aab/i.test(landHtml), "web/index.html must not contain 404 .apk/.aab links");
  assert.ok(!/no seed phrase/i.test(landHtml), "web/index.html must not contradict 12-word BIP-39 Seed Phrase");

  for (const extJs of ["background.js", "content.js", "inpage.js", "popup.js", "onboarding.js", "ext-i18n.js", "approve.js"]) {
    const s = readFileSync(path.join(extDir, extJs), "utf8");
    assert.ok(!/\bwindow\.(?:prompt|alert|confirm)\s*\(/.test(s), `blocking browser dialog (window.prompt/alert/confirm) found in extension/${extJs}`);
    assert.ok(!/(?:^|[^\w$.])(?:prompt|alert|confirm)\s*\(/m.test(s), `blocking native dialog (prompt/alert/confirm) found in extension/${extJs}`);
  }
  for (const extJs of ["popup.js", "onboarding.js", "approve.js"]) {
    const s = readFileSync(path.join(extDir, extJs), "utf8");
    assert.ok(!/\.style\.(?:color|fontSize|display)\s*=/.test(s), `inline .style.color/fontSize/display found in extension/${extJs}`);
  }
  // v4.7.0: verify retired web/app/ stays deleted and SEP-43 signAuthEntry + simulation preview are wired
  assert.ok(!existsSync(path.join(webDir, "app")), "retired web/app/ must stay deleted");
  const inpageSrc = readFileSync(path.join(extDir, "inpage.js"), "utf8");
  assert.ok(inpageSrc.includes("signAuthEntry") && inpageSrc.includes(`version: "${manifest.version}"`), "inpage.js must expose signAuthEntry and matching manifest version");
  assert.ok(inpageSrc.includes(`detail: { version: "${manifest.version}" }`), "inpage.js initialized event must emit matching version");
  const approveSrc = readFileSync(path.join(extDir, "approve.js"), "utf8");
  assert.ok(approveSrc.includes("simulateTransaction") && approveSrc.includes("signAuthEntry"), "approve.js must implement simulateTransaction preview and signAuthEntry");
  const approveHtml = readFileSync(path.join(extDir, "approve.html"), "utf8");
  assert.ok(approveHtml.includes("https://mainnet.sorobanrpc.com") && approveHtml.includes('id="sim-box"'), "approve.html must allow mainnet Soroban RPC and render #sim-box");
  // Vault OS v1.0 Plugin Manager screen & deployed config checks
  assert.ok(popHtml.includes('id="v-set-plugins"') && popHtml.includes('data-nav="set-plugins"'), "popup.html must include Vault OS Plugins screen");
  const cfgSrc = readFileSync(path.join(extDir, "config.js"), "utf8");
  assert.ok(cfgSrc.includes('"vaultOs"') && cfgSrc.includes('"kernelId"') && cfgSrc.includes('"registryId"'), "extension/config.js must include deployed vaultOs config");
  // Gói A + B: Pre-Sign Risk Radar & Air-Gapped Cold Signer invariants
  assert.ok(approveHtml.includes('id="risk-radar-box"'), "approve.html must include #risk-radar-box");
  const csHtml = readFileSync(path.join(webDir, "cold-signer.html"), "utf8");
  assert.ok(csHtml.includes("connect-src 'none'"), "cold-signer.html MUST enforce connect-src 'none' offline CSP");
  assert.ok(!/:root\s*\{/.test(readFileSync(path.join(webDir, "cold-signer.css"), "utf8")), "duplicate :root found in web/cold-signer.css");
  assert.equal(assessApprovalRisk({ method: "requestAccess", origin: "https://bell.astroteam.site" }).level, "SAFE");
  assert.equal(assessApprovalRisk({ method: "signTransaction", origin: "http://evil.example", preview: { operations: [{ type: "accountMerge" }] } }).level, "DANGER");
  assert.equal(assessApprovalRisk({ method: "signMessage", origin: "https://xn--stllar-abc.example" }).level, "DANGER");
  // v4.5.0+: verify zero native dialogs in claim.js and x402.js
  for (const webJs of ["claim.js", "x402.js"]) {
    const ws = readFileSync(path.join(webDir, webJs), "utf8");
    assert.ok(!/\bwindow\.(?:prompt|alert|confirm)\s*\(/.test(ws), `blocking browser dialog found in web/${webJs}`);
  }
  const claimJs = readFileSync(path.join(webDir, "claim.js"), "utf8");
  assert.ok(!/\.innerHTML\s*=/.test(claimJs), "web/claim.js must have zero .innerHTML assignments");
  const x402Js = readFileSync(path.join(webDir, "x402.js"), "utf8");
  assert.ok(!/\.innerHTML\s*=/.test(x402Js), "web/x402.js must have zero .innerHTML assignments");
  assert.ok(existsSync(path.join(webDir, "tokens.css")), "missing shared web/tokens.css");
  for (const cssFile of ["landing.css", "claim.css", "x402.css", "docs/docs.css", "plugins/plugins.css", "scanner.css"]) {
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

// 4. Verify ZIP package integrity (standard + Chrome Web Store -cws.zip)
const zipFile = path.join(root, "dist", `bell-wallet-extension-v${manifest.version}.zip`);
const cwsZipFile = path.join(root, "dist", `bell-wallet-extension-v${manifest.version}-cws.zip`);
const webCwsZipFile = path.join(webDir, "downloads", `bell-wallet-extension-v${manifest.version}-cws.zip`);
for (const zf of [zipFile, cwsZipFile, webCwsZipFile]) {
  assert.ok(existsSync(zf), `missing packaged zip ${zf}`);
}
const pyCmd = process.platform === "win32" ? "python" : "python3";
const zipList = execFileSync(
  pyCmd,
  ["-c", "import sys, zipfile; z=zipfile.ZipFile(sys.argv[1]); print('\\n'.join(z.namelist())); assert z.testzip() is None", cwsZipFile],
  { encoding: "utf8" }
);
for (const expected of ["manifest.json", "tokens.css", "background.js", "content.js", "inpage.js", "popup.html", "popup.js", "onboarding.html", "onboarding.js", "ext-i18n.js", "approve.html", "approve.js", "soroban-client.js", "bip39-stellar.js", "assets/icon-128.png", "assets/fonts/inter-400.woff2", "vendor/pq-bundle.js"]) {
  assert.ok(zipList.includes(expected), `CWS ZIP missing ${expected}`);
}
assert.ok(!zipList.includes(".DS_Store") && !zipList.includes("Thumbs.db"), "CWS ZIP must not contain OS junk files");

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
assertI18nParity(path.join(webDir, "plugins", "index.html"), path.join(webDir, "plugins", "plugins.js"), "PLUGINS");
assertI18nParity(path.join(webDir, "scanner.html"), path.join(webDir, "scanner.js"), "SCANNER");
assertI18nParity(path.join(webDir, "x402.html"), path.join(webDir, "x402.js"), "X402_SANDBOX");
assertI18nParity(path.join(webDir, "claim.html"), path.join(webDir, "claim.js"), "CLAIM_PORTAL");
assertI18nParity(path.join(webDir, "docs", "index.html"), path.join(webDir, "docs", "docs.js"), "DOCS");
// Version drift guards
assert.ok(readFileSync(path.join(webDir, "landing.js"), "utf8").includes('WALLET_VERSION = "4.7.1"'), "landing.js WALLET_VERSION must be 4.7.1");
assert.ok(!readFileSync(path.join(webDir, "docs", "index.html"), "utf8").includes("DOCUMENTATION · v4.5.1"), "docs/index.html kicker must not stay at v4.5.1");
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

// 7. Verify Hardened WebCrypto KDF v5 (Memory-Hard 4MB + PBKDF2-SHA256-600000 + AES-256-GCM + AAD) & v4 Schema
const st = estimatePasscodeStrength("BellQuantum#2026!");
assert.equal(st.score, 4, "expected strong passphrase score 4");
const encV5 = await encryptPayload({ walletId: "CTEST", secret: "pq-ok" }, "BellQuantum#2026!");
assert.equal(encV5.format, "bell-wallet-key-v5");
assert.equal(encV5.kdf, "MEMHARD-4MB-PBKDF2-SHA256-600000-V5");
assert.equal(encV5.aad, "bell-aad-v1", "v5 bundles must bind AES-GCM AAD metadata");
const decV5 = await decryptPayload(encV5, "BellQuantum#2026!");
assert.equal(decV5.secret, "pq-ok");
await assert.rejects(() => decryptPayload(encV5, "wrong-pass"), "wrong password must fail GCM tag");
console.log(`CRYPTO_KDF_V5_OK kdf=${encV5.kdf}`);

// 9. Zero-Data-Loss Extension Upgrade, Multi-Account Merge & CoW Backup Regression Tests
{
  // 9a. Legacy v1 (100k PBKDF2) & v2 (200k PBKDF2) backward decryption compatibility
  const te = new TextEncoder();
  async function encryptLegacy(obj, pass, format, iter) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const base = await crypto.subtle.importKey("raw", te.encode(pass), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, te.encode(JSON.stringify(obj))));
    return { format, salt: toHex(salt), iv: toHex(iv), ciphertext: toHex(cipher) };
  }
  const w1 = { name: "Vault One", walletId: "CDXMGXEIYA5BE6HV7SFZ33IYBQCXQ4WKCELCLJQW4EWWC3D4TYEJEXV7", ownerSecret: "SSECRET_WALLET_ONE_TEST_KEY_1", ownerPub: "GDGJZJMI36MZQ4VW6XSRJNMJVECBFEZIVOPXKYO6OUHJZH537GDBHA2J", mode: 0 };
  const w2 = { name: "Vault Two", walletId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4", ownerSecret: "SSECRET_WALLET_TWO_TEST_KEY_2", ownerPub: "GA33FSL743NKN7A2HDVHMX6PJYIEVLKHDMTZIQ4GNWHIYEAU5ZQ5ILYE", pqSkHex: "deadbeef".repeat(8), pqSeedHex: "11223344".repeat(8), mnemonic: "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", mode: 1 };

  const legV1 = await encryptLegacy(w1, "LegacyPass#1", "bell-wallet-key-v1", 100_000);
  const decV1 = normalizeVaultSnapshot(await decryptPayload(legV1, "LegacyPass#1"));
  assert.equal(decV1.schemaVersion, 4);
  assert.equal(decV1.accounts.length, 1);
  assert.equal(decV1.accounts[0].walletId, w1.walletId);

  // Legacy Web Studio .bellkey.json (mldsaPk/mldsaSk) unified into pqPkHex/pqSkHex
  const legWeb = normalizeVaultSnapshot({ walletId: w2.walletId, ownerSecret: w2.ownerSecret, ownerPub: w2.ownerPub, mldsaPk: "aabbcc", mldsaSk: "ddeeff" });
  assert.equal(legWeb.accounts[0].pqPkHex, "aabbcc", "Unified schema must map legacy mldsaPk -> pqPkHex");
  assert.equal(legWeb.accounts[0].pqSkHex, "ddeeff", "Unified schema must map legacy mldsaSk -> pqSkHex");

  // Cold-PQ mode strips private PQ keys cleanly and mergeVaultAccounts never resurrects them
  const cold = stripColdPqKey(w2);
  assert.equal(cold.coldPqMode, true);
  assert.equal(cold.pqSkHex, "");
  assert.equal(cold.mnemonic, "", "v4.0.1: Cold-PQ separation must also drop the 12-word seed");
  const mergedCold = mergeVaultAccounts([cold], [w2]);
  assert.equal(mergedCold[0].coldPqMode, true);
  assert.equal(mergedCold[0].pqSkHex, "", "Cold-PQ merge must not resurrect stripped pqSkHex");
  assert.equal(mergedCold[0].mnemonic, "", "Cold-PQ merge must not resurrect the BIP-39 seed");

  const legV2 = await encryptLegacy(w1, "LegacyPass#2", "bell-wallet-key-v2", 200_000);
  const decV2 = normalizeVaultSnapshot(await decryptPayload(legV2, "LegacyPass#2"));
  assert.equal(decV2.accounts[0].ownerSecret, w1.ownerSecret);

  // 9b. Multi-account additive merge never drops Wallet #1 or wipes PQ keys (and supports Checking-only G... upgrades)
  const wCheckOnly = { name: "Checking Only", walletId: "", ownerSecret: "SCHECK", ownerPub: w1.ownerPub, mode: 0 };
  const mergedUpgrade = mergeVaultAccounts([wCheckOnly], [w1]);
  assert.equal(mergedUpgrade.length, 1, "Upgrading Checking-only G... to Vault C... must merge in-place");
  assert.equal(mergedUpgrade[0].walletId, w1.walletId);
  const merged2 = mergeVaultAccounts([w1], [w2]);
  assert.equal(merged2.length, 2, "Adding Wallet #2 must preserve Wallet #1");
  const upgradedW1 = mergeVaultAccounts(merged2, [{ ...w1, pqSkHex: "abcd".repeat(16), pqSeedHex: "ef01".repeat(8), mode: 1 }]);
  assert.equal(upgradedW1.length, 2);
  assert.equal(upgradedW1[0].pqSkHex, "abcd".repeat(16), "Enabling PQ Shield must preserve and update Wallet #1 PQ keys");
  assert.equal(upgradedW1[1].walletId, w2.walletId, "Updating Wallet #1 must keep Wallet #2 intact");

  // 9c. Simulate chrome.storage.local durable persistence across extension upgrade + Duress PIN preservation + CoW backup
  const memStore = {};
  const prevChrome = globalThis.chrome;
  globalThis.chrome = {
    storage: {
      local: {
        get: (keys, cb) => {
          const list = Array.isArray(keys) ? keys : [keys];
          const res = {};
          for (const k of list) if (k in memStore) res[k] = structuredClone(memStore[k]);
          if (cb) cb(res);
          return Promise.resolve(res);
        },
        set: (obj, cb) => {
          for (const [k, v] of Object.entries(obj)) memStore[k] = structuredClone(v);
          if (cb) cb();
          return Promise.resolve();
        },
      },
    },
  };
  try {
    await savePinVault({ accounts: [w1], activeWalletId: w1.walletId, ...w1 }, "MainPass#2026");
    assert.equal(await hasPinVault(), true);
    // Simulate adding Wallet #2
    await savePinVault({ accounts: [w1, w2], activeWalletId: w2.walletId, ...w2 }, "MainPass#2026");

    // Assert zero plaintext secret keys or duressHash in raw chrome.storage.local
    const rawDump = JSON.stringify(memStore);
    assert.ok(!rawDump.includes("SSECRET_WALLET_ONE_TEST_KEY_1"), "Wallet #1 secret leaked in plaintext storage!");
    assert.ok(!rawDump.includes("SSECRET_WALLET_TWO_TEST_KEY_2"), "Wallet #2 secret leaked in plaintext storage!");
    assert.ok(!rawDump.includes("deadbeefdeadbeef"), "ML-DSA-44 secret leaked in plaintext storage!");
    assert.ok(!rawDump.includes("abandon abandon abandon"), "BIP-39 mnemonic leaked in plaintext storage!");
    assert.ok(!rawDump.includes("duressHash"), "v4.0 vault must not store duressHash");
    assert.equal(await verifyPinVaultPasscode("MainPass#2026"), true, "verifyPinVaultPasscode must accept valid passcode");
    assert.equal(await verifyPinVaultPasscode("wrong-pin"), false, "verifyPinVaultPasscode must reject wrong passcode");

    // Assert both wallets unlock intact
    const unlocked = await unlockPinVault("MainPass#2026");
    assert.equal(unlocked.mode, "normal");
    assert.equal(unlocked.snapshot.accounts.length, 2, "Both wallets must survive upgrade save");
    assert.equal(unlocked.snapshot.accounts[0].ownerSecret, w1.ownerSecret);
    assert.equal(unlocked.snapshot.accounts[1].pqSkHex, w2.pqSkHex);
    assert.equal(unlocked.snapshot.accounts[1].mnemonic, w2.mnemonic, "12-word BIP-39 mnemonic must survive encrypted vault round-trip");

    // Assert Copy-on-Write encrypted backup saved previous snapshot
    const backups = await listVaultBackups();
    assert.ok(backups.length >= 1 && backups[0].record?.encrypted?.format === "bell-wallet-key-v5", "CoW encrypted backup missing");

    // 9c-v5. Indistinguishable fixed-size secondarySlot Duress PIN checks (1056 hex chars = 512B + 16B tag)
    const disarmedSlot = memStore.bell_vault_active?.secondarySlot;
    assert.ok(disarmedSlot && disarmedSlot.ciphertext.length === 1056, `disarmed v5 vault must ALWAYS carry fixed-size 1056-hex secondarySlot (got ${disarmedSlot?.ciphertext?.length})`);
    assert.equal(unlocked.duressArmed, false, "newly created vault without duress must report duressArmed=false");
    assert.equal(await hasSecondarySlot(unlocked.snapshot), false, "hasSecondarySlot(snapshot) must report false when disarmed");
    // Routine save without duress keeps duressArmed === false
    await savePinVault({ accounts: [w1, w2], activeWalletId: w2.walletId, ...w2 }, "MainPass#2026");
    const unlockedStillDisarmed = await unlockPinVault("MainPass#2026");
    assert.equal(unlockedStillDisarmed.duressArmed, false, "routine save on disarmed v5 vault must KEEP duressArmed=false");
    assert.equal(memStore.bell_vault_active.secondarySlot.ciphertext.length, 1056);

    // 9c-v45. secondarySlot Duress PIN & key-separation tests
    const decoyPub = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
    const duressPub = "GC5J2IJJLLJJK3GBLB44EMKDDJ4GF3OVHKSFBT6626VUHDSTZZ2QSQ5R";
    const duressSecret = "SDURESS_ZERO_PRIV_TEST_SECRET_KEY_PLACEHOLDER";

    // Reject forbidden real secrets inside decoy slot
    await assert.rejects(() => savePinVault({ accounts: [w1], activeWalletId: w1.walletId, ...w1 }, "MainPass#2026", {
      duressPin: "Duress#99",
      decoy: { decoyPub, duressPub, duressSecret, ownerSecret: "SLEAKED" },
    }), "decoy slot must reject ownerSecret");
    await assert.rejects(() => savePinVault({ accounts: [w1], activeWalletId: w1.walletId, ...w1 }, "MainPass#2026", {
      duressPin: "Duress#99",
      decoy: { decoyPub, duressPub, duressSecret, pqSkHex: "deadbeef" },
    }), "decoy slot must reject pqSkHex");
    // Reject colliding keys (decoyPub == duressPub or == ownerPub)
    await assert.rejects(() => savePinVault({ accounts: [w1], activeWalletId: w1.walletId, ...w1 }, "MainPass#2026", {
      duressPin: "Duress#99",
      decoy: { decoyPub: duressPub, duressPub, duressSecret },
    }), "decoyPub must differ from duressPub");
    await assert.rejects(() => savePinVault({ accounts: [w1], activeWalletId: w1.walletId, ...w1 }, "MainPass#2026", {
      duressPin: "Duress#99",
      decoy: { decoyPub: w1.ownerPub, duressPub, duressSecret },
    }), "decoyPub must differ from ownerPub");
    await assert.rejects(() => savePinVault({ accounts: [w1], activeWalletId: w1.walletId, ...w1 }, "MainPass#2026", {
      duressPin: "Duress#99",
      decoy: { decoyPub, duressPub: w1.ownerPub, duressSecret },
    }), "duressPub must differ from ownerPub");

    // Valid secondarySlot arm
    await savePinVault({ accounts: [w1, w2], activeWalletId: w2.walletId, ...w2 }, "MainPass#2026", {
      duressPin: "Duress#99",
      decoy: { decoyName: "Daily Wallet", decoyPub, decoyBalanceXlm: 12.5, vaultId: w1.walletId, duressPub, duressSecret, network: "testnet", watchdogAlert: true },
    });
    assert.equal(memStore.bell_vault_active.secondarySlot.ciphertext.length, 1056, "armed secondarySlot must match disarmed dummy size (1056 hex chars)");
    const rawDumpDuress = JSON.stringify(memStore);
    assert.ok(!rawDumpDuress.includes("duressHash"), "storage must never contain duressHash");
    assert.ok(!rawDumpDuress.includes("duressSalt"), "storage must never contain duressSalt");
    assert.ok(!rawDumpDuress.includes(duressSecret), "duressSecret must be encrypted in secondarySlot");

    // Unlocking with primary PIN reports duressArmed=true
    const pUnlockArmed = await unlockPinVault("MainPass#2026");
    assert.equal(pUnlockArmed.duressArmed, true, "primary unlock must report duressArmed=true after arming");
    assert.equal(await hasSecondarySlot(pUnlockArmed.snapshot), true, "hasSecondarySlot(snapshot) must report true after arming");

    // Unlocking with Duress PIN returns decoy mode with zero real secrets
    const dUnlock = await unlockPinVault("Duress#99");
    assert.equal(dUnlock.mode, "duress", "unlockPinVault(duressPin) must return mode=duress");
    assert.equal(dUnlock.decoy.decoyPub, decoyPub);
    assert.equal(dUnlock.decoy.duressPub, duressPub);
    for (const forbidden of ["ownerSecret", "pqSkHex", "pqSeedHex", "mnemonic", "mldsaSk"]) {
      assert.ok(!dUnlock.decoy[forbidden], `decoy payload must never expose ${forbidden}`);
    }
    // verifyPinVaultPasscode must return false for duress PIN
    assert.equal(await verifyPinVaultPasscode("Duress#99"), false, "verifyPinVaultPasscode must reject duress PIN");
    assert.equal(await verifyPinVaultPasscode("MainPass#2026"), true, "verifyPinVaultPasscode must accept primary PIN");

    // Routine save without duressConfig MUST preserve secondarySlot & duressArmed=true
    await savePinVault({ accounts: [w1, w2], activeWalletId: w1.walletId, ...w1 }, "MainPass#2026");
    const preserved = await unlockPinVault("MainPass#2026");
    assert.equal(preserved.duressArmed, true, "routine savePinVault must preserve duressArmed=true");
    assert.equal(await hasSecondarySlot(preserved.snapshot), true, "routine savePinVault must preserve secondarySlot");
    assert.equal((await unlockPinVault("Duress#99")).mode, "duress", "preserved secondarySlot must still unlock");

    // Explicit clearDuress replaces secondarySlot with fixed-size dummy & sets duressArmed=false
    await savePinVault({ accounts: [w1, w2], activeWalletId: w1.walletId, ...w1 }, "MainPass#2026", null, { clearDuress: true });
    assert.equal(memStore.bell_vault_active.secondarySlot.ciphertext.length, 1056, "cleared secondarySlot must stay fixed-size (1056 hex chars)");
    const cleared = await unlockPinVault("MainPass#2026");
    assert.equal(cleared.duressArmed, false, "clearDuress must set duressArmed=false");
    assert.equal(await hasSecondarySlot(cleared.snapshot), false, "clearDuress must report false via hasSecondarySlot(snapshot)");
    await assert.rejects(() => unlockPinVault("Duress#99"), "cleared duress PIN must fail unlock");
    console.log("DURESS_SECONDARY_SLOT_OK fixedSize=1056 zeroDuressHash=OK zeroRealSecrets=OK preserveOnSave=OK");
  } finally {
    globalThis.chrome = prevChrome;
  }

  // 9d. Verify background.js runs migrations and NEVER opens onboarding on extension update
  const bgSrc = readFileSync(path.join(extDir, "background.js"), "utf8");
  assert.ok(bgSrc.includes("runExtensionMigrations"), "background.js missing runExtensionMigrations");
  assert.ok(/if\s*\(\s*details\.reason\s*===\s*["']install["']\s*\)/.test(bgSrc), "background.js must only launch onboarding on fresh install");
  console.log("UPGRADE_ZERO_DATA_LOSS_OK v1/v2/v3/v4=OK unifiedSchema=OK coldPq=OK cowBackups=OK");

  // 9e. BIP-39 / Stellar SEP-0005 + Deterministic Contract Salt & Prediction tests
  const vec12 = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
  assert.equal(await validateMnemonic(vec12), true);
  assert.equal(await validateMnemonic("invalid word phrase test"), false);
  const derivedSec = await deriveStellarSecretFromMnemonic(vec12, 0);
  assert.ok(/^S[A-Z2-7]{55}$/.test(derivedSec), "Derived Stellar secret must be valid StrKey S-seed");
  const gen12 = await generateMnemonic12();
  assert.equal(gen12.split(" ").length, 12);
  assert.equal(await validateMnemonic(gen12), true);
  const pqSeed32 = await derivePqSeedFromMnemonic(gen12, 0);
  assert.equal(pqSeed32.length, 32);

  const s1 = await deriveDeterministicVaultSalt(sampleAcct, 0);
  const s2 = await deriveDeterministicVaultSalt(sampleAcct, 0);
  const s3 = await deriveDeterministicVaultSalt(sampleAcct, 1);
  assert.equal(toHex(s1), toHex(s2), "Deterministic vault salt must be repeatable");
  assert.notEqual(toHex(s1), toHex(s3), "Vault index must alter deterministic salt");
  const sdkMod = await import("@stellar/stellar-sdk");
  const pred0 = predictContractId(sdkMod, sampleAcct, s1, getNet("testnet").passphrase);
  assert.ok(/^C[A-Z2-7]{55}$/.test(pred0), "Predicted contract ID must be valid C... StrKey");
  assert.equal(pred0, predictContractId(sdkMod, sampleAcct, s2, getNet("testnet").passphrase));
  console.log(`BIP39_AND_DETERMINISTIC_SALT_OK words=12 pqSeed=32B predictedCid=${pred0.slice(0, 10)}…`);

  // 9f. v4.5.0 Merkle root vector test (matches bell_math::tests::known_sha256_vectors)
  const merkleVec = await computeMerkleTree([{ label: "alice", heir: "alice", share_bps: 6000 }]);
  assert.equal(
    merkleVec.root,
    "62bd04ea2cad069b4969719581efd42045a1baeb711d003852f7aa9978b6c5bd",
    "computeMerkleTree vector mismatch for alice/6000",
  );
  console.log(`MERKLE_VECTOR_OK alice+6000=${merkleVec.root.slice(0, 16)}…`);

  // 9g. v4.5.0 Encrypted ClaimKit (bell-claimkit-enc-v1) round-trip + AAD tampering + passphrase floor
  const sampleKit = {
    format: "bell-wallet-claimkit-v2",
    walletId: sampleContract,
    root: merkleVec.root,
    scope: "single-heir",
    heirs: [{ label: "Alice", heir: sampleAcct, share_bps: 6000, sides: 0, siblings: [] }],
  };
  await assert.rejects(() => encryptClaimKit(sampleKit, "12345"), "passphrase < 6 chars must fail encryptClaimKit");
  const encKit = await encryptClaimKit(sampleKit, "LegacyPass#2026");
  assert.equal(encKit.format, "bell-claimkit-enc-v1");
  assert.equal(encKit.walletId, sampleContract);
  assert.equal(encKit.root, merkleVec.root);
  await assert.rejects(() => decryptClaimKit(encKit, "12345"), "passphrase < 6 chars must fail decryptClaimKit");
  const decKit = await decryptClaimKit(encKit, "LegacyPass#2026");
  assert.equal(decKit.walletId, sampleContract);
  assert.equal(decKit.root, merkleVec.root);
  assert.equal(decKit.heirs[0].share_bps, 6000);
  await assert.rejects(() => decryptClaimKit(encKit, "WrongPass#2026"), "wrong passphrase must fail decryptClaimKit");
  await assert.rejects(() => decryptClaimKit({ ...encKit, walletId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4" }, "LegacyPass#2026"), "tampered walletId AAD must fail decryptClaimKit");
  await assert.rejects(() => decryptClaimKit({ ...encKit, root: "0".repeat(64) }, "LegacyPass#2026"), "tampered root AAD must fail decryptClaimKit");
  console.log("CLAIMKIT_ENC_OK roundtrip=OK wrongPass=REJECT tamperedAad=REJECT minLen=6");

  // 9h. v4.5.1 regression tests: isV45VaultStatus, getDirectActivity/topics/asset_balance_changes, activityIsNoise
  assert.equal(isV45VaultStatus({ mode: 1 }), false, "pre-v4.5 status without swap_router_set must be detected as legacy");
  assert.equal(isV45VaultStatus(null), false, "null status must not be v4.5");
  assert.equal(isV45VaultStatus({ mode: 1, swap_router_set: false }), true, "v4.5 status with swap_router_set=false must be detected as v4.5");
  assert.equal(isV45VaultStatus({ mode: 1, swap_router_set: true }), true, "v4.5 status with swap_router_set=true must be detected as v4.5");

  const scSrc = readFileSync(path.join(webDir, "soroban-client.js"), "utf8");
  for (const topic of ["sent", "swapped", "pending_send", "subcard_paid", "yield_moved", "checked_in", "duress"]) {
    assert.ok(scSrc.includes(topic), `soroban-client.js must handle bell_wallet topic '${topic}'`);
  }
  assert.ok(scSrc.includes("asset_balance_changes"), "soroban-client.js must parse Horizon asset_balance_changes");

  // Mock fetch test for getDirectActivity parsing asset_balance_changes + bell_wallet topics
  const prevFetch = globalThis.fetch;
  try {
    const testOwner = sampleAcct;
    const testVault = sampleContract;
    const swapHash = "a".repeat(64);
    const depHash = "b".repeat(64);
    const pendingHash = "c".repeat(64);
    const mockSymbolB64 = (sym) => {
      // Minimal ScVal XDR for scvSymbol (type=15, len u32, ascii bytes padded to 4)
      const s = Buffer.from(sym, "ascii");
      const pad = (4 - (s.length % 4)) % 4;
      const buf = Buffer.alloc(8 + s.length + pad);
      buf.writeUInt32BE(15, 0);
      buf.writeUInt32BE(s.length, 4);
      s.copy(buf, 8);
      return buf.toString("base64");
    };
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (u.includes("/operations?")) {
        return new Response(JSON.stringify({
          _embedded: {
            records: [
              {
                type: "invoke_host_function",
                function: "HostFunctionTypeInvokeContract",
                transaction_hash: swapHash,
                created_at: "2026-12-28T03:00:00Z",
                transaction_successful: true,
                asset_balance_changes: [
                  { asset_type: "native", type: "transfer", from: testVault, to: "CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR", amount: "10.0000000" },
                  { asset_type: "credit_alphanum4", asset_code: "USDC", type: "transfer", from: "CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR", to: testVault, amount: "1.8100000" },
                ],
              },
              {
                type: "invoke_host_function",
                function: "HostFunctionTypeInvokeContract",
                transaction_hash: depHash,
                created_at: "2026-12-28T02:55:00Z",
                transaction_successful: true,
                asset_balance_changes: [
                  { asset_type: "native", type: "transfer", from: testOwner, to: testVault, amount: "25.0000000" },
                ],
              },
            ],
          },
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      const body = init?.body ? JSON.parse(init.body) : {};
      if (body.method === "getLatestLedger") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { sequence: 50000 } }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (body.method === "getEvents") {
        return new Response(JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: {
            events: [
              { txHash: pendingHash, ledger: 49999, ledgerClosedAt: "2026-12-28T03:05:00Z", topic: [mockSymbolB64("checked_in")] },
              { txHash: pendingHash, ledger: 49999, ledgerClosedAt: "2026-12-28T03:05:00Z", topic: [mockSymbolB64("pending_send")] },
              { txHash: swapHash, ledger: 49990, ledgerClosedAt: "2026-12-28T03:00:00Z", topic: [mockSymbolB64("swapped")] },
            ],
            cursor: "",
          },
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("{}", { status: 200 });
    };
    const act = await getDirectActivity(testOwner, testVault, "testnet", 15);
    const swapRow = act.find((x) => x.hash === swapHash);
    const depRow = act.find((x) => x.hash === depHash);
    const pendRow = act.find((x) => x.hash === pendingHash);
    assert.ok(swapRow && swapRow.direction === "swap" && swapRow.amount === "1.8100000" && swapRow.asset === "USDC", `getDirectActivity must preserve swap asset_balance_changes (got ${JSON.stringify(swapRow)})`);
    assert.ok(swapRow && swapRow.title === "Vault Swap" && !/\d/.test(swapRow.title) && String(swapRow.swapFrom || "").includes("10 XLM"), `swap row title must not duplicate amounts (got ${JSON.stringify(swapRow)})`);
    assert.ok(depRow && depRow.type === "deposit" && depRow.amount === "25.0000000" && depRow.asset === "XLM", `getDirectActivity must parse deposit asset_balance_changes (got ${JSON.stringify(depRow)})`);
    assert.ok(depRow && depRow.title === "Deposit to Vault" && !/\d/.test(depRow.title), `deposit row title must not duplicate amount (got ${JSON.stringify(depRow)})`);
    assert.ok(pendRow && pendRow.type === "pending_send", `getDirectActivity must prefer pending_send over checked_in on same txHash (got ${JSON.stringify(pendRow)})`);
  } finally {
    globalThis.fetch = prevFetch;
  }

  // Import activityIsNoise directly from ES module (no regex/new Function hack)
  assert.equal(activityIsNoise({ session: true, kind: "trustline", title: "Enabled Trustline", amountText: "" }), false, "activityIsNoise must NEVER hide ev.session === true");
  assert.equal(activityIsNoise({ session: true, kind: "vault_action", title: "Connect Router", amountText: "" }), false, "activityIsNoise must NEVER hide session vault_action");
  assert.equal(activityIsNoise({ session: false, kind: "vault_action", title: "Quantum Vault Call", amountText: "" }), false, "activityIsNoise must NEVER hide vault_action rows");
  assert.equal(activityIsNoise({ session: false, kind: "trustline", title: "Enabled USDC Trustline", amountText: "" }), true, "activityIsNoise should still hide empty trustline noise");
  // Multi-token views & picker check
  const popupHtmlSrc = readFileSync(path.join(extDir, "popup.html"), "utf8");
  for (const id of ['id="v-token"', 'id="v-add-token"', 'id="send-asset-list"', 'id="chk-extra-assets"', 'id="btn-add-token"']) {
    assert.ok(popupHtmlSrc.includes(id), `popup.html missing multi-token element ${id}`);
  }
  const scFull = readFileSync(path.join(webDir, "soroban-client.js"), "utf8");
  assert.ok(scFull.includes("export async function fetchLiquidTokenPrices("), "soroban-client.js must export fetchLiquidTokenPrices");
  const popupJsSrc = readFileSync(path.join(extDir, "popup.js"), "utf8");
  assert.ok(!popupJsSrc.includes("1 XLM ≈ $"), "popup.js must not display noisy XLM/USDC breakdown line under hero USD balance");
  // P0-B security regression checks
  const approveJsSrc = readFileSync(path.join(extDir, "approve.js"), "utf8");
  assert.ok(approveJsSrc.includes('unlocked.mode !== "normal"'), "approve.js must block duress PIN from falling back to RAM signing key (HIGH-01)");
  assert.ok(approveJsSrc.includes("if (depth > 8) throw new Error"), "approve.js must reject auth entry nesting > 8 instead of truncating (HIGH-04)");
  assert.ok(approveJsSrc.includes("o.startingBalance !== undefined"), "approve.js must decode createAccount startingBalance (HIGH-04)");
  assert.ok(approveJsSrc.includes("o.sendAmount !== undefined"), "approve.js must decode pathPaymentStrictSend sendAmount (HIGH-04)");
  const vaultOsJsSrc = readFileSync(path.join(extDir, "modules", "vault-os.js"), "utf8");
  assert.ok(vaultOsJsSrc.includes('"set_module_spend_cap"') && !vaultOsJsSrc.includes('"set_module_cap"'), "vault-os.js must call set_module_spend_cap");
  assert.ok(!scFull.includes("api.coingecko.com") && !scFull.includes("api.binance.com"), "soroban-client.js must not contact undisclosed third-party price APIs (MED-03)");
  assert.ok(popupJsSrc.includes("function isVerifiedToken("), "popup.js must bind token verification to issuer allowlist (HIGH-03)");
  assert.ok(popupJsSrc.includes('|| effectivePolicy === "passcode"'), "popup.js authorizeTx must enforce passcode policy regardless of unlocked session (HIGH-02)");
  const cwsDoc = readFileSync(path.join(root, "docs", "CHROME_WEB_STORE_LISTING.md"), "utf8");
  assert.ok(cwsDoc.includes(`v${manifest.version}`) && cwsDoc.includes(`bell-wallet-extension-v${manifest.version}-cws.zip`), "CHROME_WEB_STORE_LISTING.md must match manifest.json version");
  console.log("V470_REGRESSION_OK isV45VaultStatus=OK directActivity=OK activityIsNoise=OK p0b_guards=OK");
}

// 8. Verify Chrome Web Store Store Assets (PNG IHDR dimensions + 24-bit RGB no-alpha) & Documentation
{
  for (const docFile of ["PRIVACY.md", "CHROME_WEB_STORE_LISTING.md"]) {
    assert.ok(existsSync(path.join(root, "docs", docFile)), `missing docs/${docFile}`);
  }
  const storeDir = path.join(root, "store-assets");
  const expectedAssets = [
    ["cws-icon-128x128.png", 128, 128, false],
    ["cws-promo-small-440x280.png", 440, 280, true],
    ["cws-promo-marquee-1400x560.png", 1400, 560, true],
    ["cws-1-popup-home-1280x800.png", 1280, 800, true],
    ["cws-2-settings-security-1280x800.png", 1280, 800, true],
    ["cws-3-onboarding-1280x800.png", 1280, 800, true],
    ["cws-4-dapp-preflight-1280x800.png", 1280, 800, true],
  ];
  for (const [name, expW, expH, requireRgbNoAlpha] of expectedAssets) {
    const p = path.join(storeDir, name);
    assert.ok(existsSync(p), `missing CWS store asset store-assets/${name}`);
    const buf = readFileSync(p);
    assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `invalid PNG header in ${name}`);
    assert.equal(buf.subarray(12, 16).toString("ascii"), "IHDR", `missing IHDR in ${name}`);
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    const colorType = buf[25];
    assert.equal(w, expW, `${name}: expected width ${expW}, got ${w}`);
    assert.equal(h, expH, `${name}: expected height ${expH}, got ${h}`);
    if (requireRgbNoAlpha) {
      assert.equal(colorType, 2, `${name}: CWS screenshots/promos must be 24-bit RGB without alpha (colorType=2, got ${colorType})`);
    }
  }
  console.log(`CWS_COMPLIANCE_OK assets=${expectedAssets.length} manifest_desc=${manifest.description.length}/132`);
}

console.log(`ALL_EXTENSION_MOBILE_WEB_TESTS_PASS version=${manifest.version} filesChecked=${jsTargets.length + htmlTargets.length}`);
