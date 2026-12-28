#!/usr/bin/env node
// Release tooling: align every `?v=` cache-busting param (and the PWA service-worker shell key)
// to one value, including the pre-existing stale keys (sw.js precache list, wallet.js imports).
//
// Usage: node scripts/align-cache-params.mjs [<param-version>] [--dry]
//   default param-version: 4.1.3  (must be >= the version the live site served, else stale-cache hits)
"use strict";

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DRY = process.argv.includes("--dry");
const TARGET = (process.argv.slice(2).find((a) => !a.startsWith("--")) || "4.1.3").trim();

if (!/^\d+\.\d+\.\d+$/.test(TARGET)) throw new Error(`bad param version: ${TARGET}`);

// NOTE: this is a cache key, not the release version. Bump it whenever shipped JS/CSS changes.
const FILES = [
  "web/index.html",
  "web/app/index.html",
  "web/p.html",
  "web/privacy.html",
  "web/landing.js",
  "mobile/www/index.html",
  "web/app/sw.js",       // precache list: a stale entry serves the OLD wallet code offline
  "web/claim.html",
  "web/claim.js",
  "web/docs/index.html",
  "web/docs/docs.js",
  "web/wallet.js",       // ?v=2.0.0 config/crypto imports (legacy, never bumped since v2)
  "mobile/www/wallet.js",// same, mobile copy
];

const ANY_PARAM = /\?v=\d+\.\d+\.\d+/g;
const SHELL_KEY = /bell-wallet-shell-v\d+\.\d+\.\d+/g;

let changed = 0;
for (const rel of FILES) {
  const abs = path.join(ROOT, rel);
  if (!existsSync(abs)) { console.log(`SKIP   ${rel} (missing)`); continue; }
  const before = readFileSync(abs, "utf8");
  let after = before;

  const params = before.match(ANY_PARAM) || [];
  const staleCount = params.filter((p) => p !== `?v=${TARGET}`).length;
  after = after.replace(ANY_PARAM, `?v=${TARGET}`);

  const keys = before.match(SHELL_KEY) || [];
  after = after.replace(SHELL_KEY, `bell-wallet-shell-v${TARGET}`);

  if (after === before) { console.log(`unchanged  ${rel} (already ?v=${TARGET})`); continue; }
  changed++;
  if (!DRY) writeFileSync(abs, after);
  console.log(`${DRY ? "WOULD" : "OK"}  ${rel}  [${params.length} param(s), ${staleCount} retargeted${keys.length ? `; shell key -> v${TARGET}` : ""}]`);
}

console.log(`\n${DRY ? "DRY-RUN" : "DONE"}: ${changed} file(s), params -> ?v=${TARGET}`);
