// Syncs shared vendor/crypto/assets into self-contained mobile/www/ (legacy web/app/ retired in v4.7.0)
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDir = path.join(root, "web");
const wwwDir = path.join(root, "mobile", "www");

mkdirSync(path.join(wwwDir, "assets", "fonts"), { recursive: true });
mkdirSync(path.join(wwwDir, "vendor"), { recursive: true });

// 1. Copy shared JS/CSS/tokens/config/vendor/assets/fonts into mobile/www/
for (const file of ["tokens.css", "styles.css", "wallet.js", "soroban-client.js", "crypto-ux.js", "config.js", "qr-uri.js"]) {
  if (existsSync(path.join(webDir, file))) {
    copyFileSync(path.join(webDir, file), path.join(wwwDir, file));
  }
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

// 2. Preserve existing mobile/www/index.html & manifest.webmanifest (web/app/ was retired in v4.7.0)
if (!existsSync(path.join(wwwDir, "index.html"))) throw new Error("mobile/www/index.html missing");
console.log(`MOBILE_WWW_SYNC_OK dir=${wwwDir} (legacy shell preserved)`);
