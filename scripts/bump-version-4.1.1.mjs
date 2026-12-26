#!/usr/bin/env node
// Release tooling: bump Bell Wallet client version strings 4.1.0 / "v4.1" -> 4.1.1 / "v4.1.1".
//
// Scope rule (deliberate):
//   BUMP  -> anything a user, the browser, npm or the CWS reviewer reads as the *current*
//            client version: manifest.version(_name), deployments.json version, provider
//            `version` fields, HTML titles/meta/labels/footers, download .zip filenames,
//            `?v=` cache-busting params, user-facing i18n values, README/docs naming the release.
//   KEEP  -> provenance: source-file comment headers and inline "// v4.1.0: <what changed>"
//            annotations (they record WHICH release introduced a change, and popup.js /
//            background.js are owned by another worker this cycle), the `v4.0.0` / `v4.0.1`
//            contract-patch and historical-vault references, npm dependency strings
//            (package-lock "eventsource": "^4.1.0"), contract IDs, wasm hashes, tx hashes,
//            existing dist/ and web/downloads/ .zip filenames.
//
// Usage:  node scripts/bump-version-4.1.1.mjs [--dry] [--comments]
//         --dry       report only, write nothing
//         --comments  also rewrite comment-only lines (opt-in; not used for the 4.1.1 release)
"use strict";

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DRY = process.argv.includes("--dry");
const WITH_COMMENTS = process.argv.includes("--comments");

const FROM = "4.1.0";
const TO = "4.1.1";
const FROM_CACHE = "4.1.2"; // cache params were already ahead of the release version
const V_PREFIX_TO = "v4.1.1";

// Comment-only lines are skipped unless --comments is passed.
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*|<!--|#)/;

/**
 * files: explicit allowlist. Nothing outside this list can be rewritten.
 * jsonField: only the named JSON key is rewritten (keeps byte layout identical).
 * extras:    ordered [regex, replacement] pairs applied before the generic rewrite.
 * commentAware: skip comment-only lines (JS/HTML/CSS/scripts that carry provenance headers).
 */
const FILES = [
  // --- extension package ---------------------------------------------------------------
  { file: "extension/manifest.json", jsonField: "version" },
  { file: "extension/manifest.json", jsonField: "version_name" },
  { file: "extension/inpage.js", commentAware: true },          // provider-advertised version
  { file: "extension/ext-i18n.js", commentAware: true },        // i18n values naming the release
  { file: "extension/onboarding.html", commentAware: true },    // <title>, .ver-tag, i18n fallback text
  { file: "extension/onboarding.js", commentAware: true },      // "Deterministic v4.1 Vault #n" label
  { file: "extension/popup.html", commentAware: true },         // <title> only (JS owned by ext-ui)
  { file: "extension/approve.html", commentAware: true },       // <title>

  // --- web / PWA site -------------------------------------------------------------------
  { file: "web/index.html", commentAware: true },               // download links, labels, ?v=
  { file: "web/app/index.html", commentAware: true },           // PWA meta, ver-tag, ?v=
  { file: "web/p.html", commentAware: true },                   // ?v= only
  { file: "web/privacy.html", commentAware: true },             // title, "applies to", footer, ?v=
  { file: "web/landing.js", commentAware: true },               // WALLET_VERSION + EN/VI i18n dicts + demo snippets
  { file: "mobile/www/index.html", commentAware: true },        // mobile PWA shell

  // --- release metadata written by scripts ----------------------------------------------
  { file: "deployments.json", jsonField: "version" },           // product version only, IDs/hashes untouched
  { file: "scripts/deploy-v4.mjs", commentAware: true, extras: [[/const VERSION = "4\.1\.0";/g, `const VERSION = "${TO}";`]] },

  // --- docs -----------------------------------------------------------------------------
  { file: "README.md" },
  { file: "docs/PRIVACY.md" },
  {
    file: "docs/CHROME_WEB_STORE_LISTING.md",
    extras: [
      // The 4.1.0 package hash no longer describes the 4.1.1 package: never carry a stale hash forward.
      [/05E33DD49E49E51EA5B567C282CF414030298D8977DE78BD98D35AFB6372C6F9/g,
        "PENDING (printed by scripts/build-extension.mjs at the v4.1.1 build)"],
    ],
  },
];

const generic = (s) => s
  // 1. cache-busting params that were already ahead of the release, e.g. ?v=4.1.2 -> ?v=4.1.1
  .replace(new RegExp(`${FROM_CACHE.replace(/\./g, "\\.")}(?!\\d)`, "g"), TO)
  // 2. full version literals: 4.1.0, v4.1.0, "4.1.0", ?v=4.1.0
  .replace(new RegExp(`${FROM.replace(/\./g, "\\.")}(?!\\d)`, "g"), TO)
  // 3. bare "v4.1" (not v4.1.0/.1x) -> v4.1.1
  .replace(/v4\.1(?!\d)(?!\.\d)/g, V_PREFIX_TO);

let changed = [];
let touchedFiles = 0;

for (const spec of FILES) {
  const abs = path.join(ROOT, spec.file);
  if (!existsSync(abs)) {
    console.log(`SKIP  ${spec.file} (missing)`);
    continue;
  }
  const before = readFileSync(abs, "utf8");
  let after = before;
  const notes = [];

  for (const [re, rep] of spec.extras || []) {
    const n = (after.match(re) || []).length;
    if (!n) continue;
    after = after.replace(re, rep);
    notes.push(`${n}x ${String(re).slice(0, 60)}`);
  }

  if (spec.jsonField) {
    // Rewrite exactly one JSON key, preserving every other byte of the file.
    const re = new RegExp(`("${spec.jsonField}"\\s*:\\s*)"([^"]*)"`, "g");
    let hit = 0;
    after = after.replace(re, (m, pre, val) => {
      const next = spec.jsonField === "version_name" ? `v${TO}` : TO;
      if (val === next) return m; // already correct
      hit++;
      notes.push(`"${spec.jsonField}": "${val}" -> "${next}"`);
      return `${pre}"${next}"`;
    });
    if (!hit) console.log(`noop  ${spec.file} ("${spec.jsonField}" absent or already ${TO})`);
    else {
      // Validate we did not corrupt the JSON.
      try { JSON.parse(after); } catch (e) {
        throw new Error(`${spec.file}: JSON invalid after rewrite (${e.message})`);
      }
    }
  } else if (!spec.extras) {
    const n = (before.match(new RegExp(`${FROM.replace(/\./g, "\\.")}|v4\\.1(?!\\d)`, "g")) || []).length;
    if (n) notes.push(`${n}x 4.1.0/v4.1 literal(s)`);
  }

  // Generic rewrite, optionally skipping comment-only lines.
  if (!spec.jsonField) {
    const lines = after.split("\n");
    let hits = 0;
    const out = lines.map((line) => {
      if (spec.commentAware && !WITH_COMMENTS && COMMENT_LINE.test(line)) return line;
      const next = generic(line);
      if (next !== line) hits++;
      return next;
    });
    if (hits) notes.push(`${hits} line(s) rewritten`);
    after = out.join("\n");
  }

  if (after === before) {
    console.log(`unchanged  ${spec.file}`);
    continue;
  }
  touchedFiles++;
  changed.push({ file: spec.file, notes: notes.join("; ") || "rewritten" });
  if (!DRY) writeFileSync(abs, after);
  console.log(`${DRY ? "WOULD" : "OK"}  ${spec.file}  [${notes.join("; ")}]`);
}

console.log(`\n${DRY ? "DRY-RUN" : "DONE"}: ${touchedFiles} file(s) ${DRY ? "would change" : "changed"}`);
for (const c of changed) console.log(`  - ${c.file}: ${c.notes}`);
