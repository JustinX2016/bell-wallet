// Syncs Bell Wallet Web App (web/app/ + shared vendor/crypto/assets) into self-contained mobile/www/ for Capacitor Android & iOS
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDir = path.join(root, "web");
const appDir = path.join(webDir, "app");
const wwwDir = path.join(root, "mobile", "www");

mkdirSync(path.join(wwwDir, "assets", "fonts"), { recursive: true });
mkdirSync(path.join(wwwDir, "vendor"), { recursive: true });

// 1. Copy shared JS/CSS/tokens/config/vendor/assets/fonts into mobile/www/
for (const file of ["tokens.css", "styles.css", "wallet.js", "soroban-client.js", "crypto-ux.js", "config.js"]) {
  copyFileSync(path.join(webDir, file), path.join(wwwDir, file));
}
for (const file of ["native-bridge.js", "i18n.js"]) {
  copyFileSync(path.join(appDir, file), path.join(wwwDir, file));
}
for (const v of ["stellar-sdk.min.js", "pq-bundle.js"]) {
  copyFileSync(path.join(webDir, "vendor", v), path.join(wwwDir, "vendor", v));
}
for (const a of ["logo.svg", "icon-16.png", "icon-32.png", "icon-48.png", "icon-128.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png"]) {
  copyFileSync(path.join(webDir, "assets", a), path.join(wwwDir, "assets", a));
}
const fontsSrc = path.join(webDir, "assets", "fonts");
if (existsSync(fontsSrc)) {
  for (const fontFile of readdirSync(fontsSrc)) {
    if (fontFile.endsWith(".woff2")) {
      copyFileSync(path.join(fontsSrc, fontFile), path.join(wwwDir, "assets", "fonts", fontFile));
    }
  }
}

// 2. Rewrite relative ../ paths in index.html & manifest.webmanifest to self-contained ./ paths for Capacitor bundle
let html = readFileSync(path.join(appDir, "index.html"), "utf8");
html = html
  .replaceAll('href="../assets/', 'href="./assets/')
  .replaceAll('src="../assets/', 'src="./assets/')
  .replaceAll('href="../tokens.css', 'href="./tokens.css')
  .replaceAll('href="../styles.css', 'href="./styles.css')
  .replaceAll('src="../vendor/', 'src="./vendor/')
  .replaceAll('src="../wallet.js', 'src="./wallet.js')
  .replaceAll('href="../"', 'href="https://bell.astroteam.site/wallet/"')
  .replaceAll('href="../docs/"', 'href="https://bell.astroteam.site/wallet/docs/"')
  .replaceAll('href="/"', 'href="https://bell.astroteam.site/"');
writeFileSync(path.join(wwwDir, "index.html"), html, "utf8");

let manifest = readFileSync(path.join(appDir, "manifest.webmanifest"), "utf8");
manifest = manifest.replaceAll("../assets/", "./assets/").replaceAll('"/wallet/app/"', '"./index.html"');
writeFileSync(path.join(wwwDir, "manifest.webmanifest"), manifest, "utf8");

if (!existsSync(path.join(wwwDir, "index.html"))) throw new Error("mobile/www/index.html missing");
console.log(`MOBILE_WWW_SYNC_OK dir=${wwwDir}`);
