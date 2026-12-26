// Builds & packages Bell Wallet Chrome/Brave/Edge Extension (Manifest V3) into dist/ and web/downloads/
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extDir = path.join(root, "extension");
const webDir = path.join(root, "web");
const distDir = path.join(root, "dist");
const dlDir = path.join(webDir, "downloads");

mkdirSync(path.join(extDir, "assets", "fonts"), { recursive: true });
mkdirSync(path.join(extDir, "vendor"), { recursive: true });
mkdirSync(distDir, { recursive: true });
mkdirSync(dlDir, { recursive: true });

// 1. Sync icons, self-hosted fonts, vendor bundles, shared tokens, config & crypto-ux from single source of truth (web/)
for (const icon of ["icon-16.png", "icon-32.png", "icon-48.png", "icon-128.png", "logo.svg"]) {
  copyFileSync(path.join(webDir, "assets", icon), path.join(extDir, "assets", icon));
}
const fontsSrc = path.join(webDir, "assets", "fonts");
if (existsSync(fontsSrc)) {
  for (const fontFile of readdirSync(fontsSrc)) {
    if (fontFile.endsWith(".woff2")) {
      copyFileSync(path.join(fontsSrc, fontFile), path.join(extDir, "assets", "fonts", fontFile));
    }
  }
}
for (const v of ["stellar-sdk.min.js", "pq-bundle.js"]) {
  copyFileSync(path.join(webDir, "vendor", v), path.join(extDir, "vendor", v));
}
for (const shared of ["tokens.css", "config.js", "crypto-ux.js", "bip39-stellar.js", "soroban-client.js"]) {
  copyFileSync(path.join(webDir, shared), path.join(extDir, shared));
}

// 2. Validate manifest.json, Chrome Web Store limits & strict MV3 CSP
const manifest = JSON.parse(readFileSync(path.join(extDir, "manifest.json"), "utf8"));
if (manifest.manifest_version !== 3) throw new Error("manifest_version must be 3");
if (!manifest.name || manifest.name.length > 45) throw new Error(`CWS name exceeds 45 chars (${manifest.name?.length})`);
if (!manifest.short_name || manifest.short_name.length > 12) throw new Error(`CWS short_name exceeds 12 chars (${manifest.short_name?.length})`);
if (!manifest.description || manifest.description.length > 132) throw new Error(`CWS description exceeds 132 chars (${manifest.description?.length})`);
if (Array.isArray(manifest.permissions) && manifest.permissions.includes("notifications")) {
  throw new Error("CWS least-privilege violation: unused 'notifications' permission present");
}
const version = manifest.version;

// Ensure zero inline scripts or event handlers in extension HTML files
for (const htmlFile of ["popup.html", "approve.html", "onboarding.html"]) {
  const html = readFileSync(path.join(extDir, htmlFile), "utf8");
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) {
    throw new Error(`MV3 CSP violation: inline <script> found in ${htmlFile}`);
  }
  if (/\son[a-z]+\s*=/i.test(html)) {
    throw new Error(`MV3 CSP violation: inline event handler found in ${htmlFile}`);
  }
}

// 3. Create clean cross-platform ZIP archives (standard + Chrome Web Store -cws.zip)
const zipName = `bell-wallet-extension-v${version}.zip`;
const cwsZipName = `bell-wallet-extension-v${version}-cws.zip`;
const distZip = path.join(distDir, zipName);
const distCwsZip = path.join(distDir, cwsZipName);
const webZip = path.join(dlDir, zipName);
const webCwsZip = path.join(dlDir, cwsZipName);

const pyZip = `
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
SKIP = {".DS_Store", "Thumbs.db", ".gitkeep"}
with zipfile.ZipFile(dst, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for r, dirs, files in os.walk(src):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for f in sorted(files):
            if f in SKIP or f.startswith(".") or f.endswith(".map"):
                continue
            full = os.path.join(r, f)
            rel = os.path.relpath(full, src).replace("\\\\", "/")
            zf.write(full, rel)
print(f"PACKAGED {dst} ({os.path.getsize(dst)} bytes)")
`;

const pyCmd = process.platform === "win32" ? "python" : "python3";
execFileSync(pyCmd, ["-c", pyZip, extDir, distZip], { stdio: "inherit" });
copyFileSync(distZip, distCwsZip);
copyFileSync(distZip, webZip);
copyFileSync(distZip, webCwsZip);
if (!existsSync(webZip) || !existsSync(webCwsZip) || !existsSync(distCwsZip)) {
  throw new Error("Failed to copy extension zip packages to dist/ and web/downloads/");
}
console.log(`EXTENSION_BUILD_OK version=${version} zip=${webZip} cws=${distCwsZip}`);
