// Bell 402 Gateway - Persistent Dual-Backend Store (node:sqlite WAL or atomic JSON fallback)
// Plus AES-256-GCM encryption-at-rest for paywall target URLs and secret notes.

import crypto from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

async function tryLoadSqlite() {
  try {
    const mod = await import("node:sqlite");
    if (typeof mod.DatabaseSync === "function") return mod.DatabaseSync;
  } catch {}
  return null;
}

export function loadOrCreateMasterKey({ dataDir, envKey = process.env.BELL_402_MASTER_KEY } = {}) {
  const cleanEnv = String(envKey || "").trim();
  if (cleanEnv) {
    if (!/^[0-9a-f]{64}$/i.test(cleanEnv)) {
      throw new Error("BELL_402_MASTER_KEY must be a 64-character hex string (32 bytes)");
    }
    return Buffer.from(cleanEnv, "hex");
  }
  mkdirSync(dataDir, { recursive: true });
  const keyFile = path.join(dataDir, ".master.key");
  if (existsSync(keyFile)) {
    const hex = readFileSync(keyFile, "utf8").trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) return Buffer.from(hex, "hex");
  }
  const key = crypto.randomBytes(32);
  writeFileSync(keyFile, `${key.toString("hex")}\n`, { mode: 0o600 });
  try { chmodSync(keyFile, 0o600); } catch {}
  return key;
}

export function encryptSecret(plaintext, masterKey) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", masterKey, iv);
  const ct = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${ct.toString("base64url")}`;
}

export function decryptSecret(blob, masterKey) {
  const parts = String(blob || "").split(".");
  if (parts.length !== 3) throw new Error("Malformed encrypted payload");
  const iv = Buffer.from(parts[0], "base64url");
  const tag = Buffer.from(parts[1], "base64url");
  const ct = Buffer.from(parts[2], "base64url");
  const decipher = crypto.createDecipheriv("aes-256-gcm", masterKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

function makeReplayError() {
  const err = new Error("Transaction hash already redeemed");
  err.code = "REPLAY";
  return err;
}

export async function createStore({ dataDir, masterKeyHex } = {}) {
  const resolvedDir = path.resolve(dataDir || process.env.BELL_402_DATA_DIR || "./data");
  mkdirSync(resolvedDir, { recursive: true });
  const masterKey = loadOrCreateMasterKey({ dataDir: resolvedDir, envKey: masterKeyHex });
  const DatabaseSync = await tryLoadSqlite();

  if (DatabaseSync && process.env.BELL_402_FORCE_JSON !== "1") {
    const dbPath = path.join(resolvedDir, "bell402.sqlite");
    const db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec(`
      CREATE TABLE IF NOT EXISTS redeemed_txs (
        tx_hash TEXT PRIMARY KEY,
        meta_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS paywalls (
        slug TEXT PRIMARY KEY,
        owner TEXT NOT NULL,
        pay_to TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        kind TEXT NOT NULL,
        encrypted_secret TEXT NOT NULL,
        amount_stroops TEXT NOT NULL,
        price_display TEXT NOT NULL,
        asset TEXT NOT NULL,
        network TEXT NOT NULL,
        ttl_hours INTEGER NOT NULL DEFAULT 24,
        revenue_split_contract TEXT,
        hits INTEGER NOT NULL DEFAULT 0,
        demo_mode INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS market_tools (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        method TEXT NOT NULL,
        pay_to TEXT NOT NULL,
        owner TEXT NOT NULL,
        amount_stroops TEXT NOT NULL,
        price_display TEXT NOT NULL,
        asset TEXT NOT NULL,
        network TEXT NOT NULL,
        input_schema_json TEXT NOT NULL,
        sample_args_json TEXT NOT NULL,
        escrow_supported INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        calls INTEGER NOT NULL DEFAULT 0,
        last_probe_ok INTEGER,
        last_probe_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS challenges (
        nonce TEXT PRIMARY KEY,
        address TEXT NOT NULL,
        message TEXT NOT NULL,
        exp INTEGER NOT NULL
      );
    `);

    const stHasTx = db.prepare("SELECT 1 FROM redeemed_txs WHERE tx_hash = ?");
    const stAddTx = db.prepare("INSERT INTO redeemed_txs (tx_hash, meta_json, created_at) VALUES (?, ?, ?)");
    const stCountTx = db.prepare("SELECT COUNT(*) AS n FROM redeemed_txs");
    const stInsPw = db.prepare(`
      INSERT INTO paywalls (slug, owner, pay_to, title, description, kind, encrypted_secret, amount_stroops, price_display, asset, network, ttl_hours, revenue_split_contract, hits, demo_mode, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `);
    const stGetPw = db.prepare("SELECT * FROM paywalls WHERE slug = ?");
    const stListPw = db.prepare("SELECT slug, owner, pay_to, title, description, kind, amount_stroops, price_display, asset, network, ttl_hours, revenue_split_contract, hits, demo_mode, created_at FROM paywalls ORDER BY created_at DESC LIMIT 200");
    const stDelPw = db.prepare("DELETE FROM paywalls WHERE slug = ?");
    const stHitPw = db.prepare("UPDATE paywalls SET hits = hits + 1 WHERE slug = ?");
    const stUpsertTool = db.prepare(`
      INSERT INTO market_tools (id, name, description, category, endpoint, method, pay_to, owner, amount_stroops, price_display, asset, network, input_schema_json, sample_args_json, escrow_supported, is_demo, calls, last_probe_ok, last_probe_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name,
        description=excluded.description,
        category=excluded.category,
        endpoint=excluded.endpoint,
        method=excluded.method,
        pay_to=excluded.pay_to,
        amount_stroops=excluded.amount_stroops,
        price_display=excluded.price_display,
        asset=excluded.asset,
        network=excluded.network,
        input_schema_json=excluded.input_schema_json,
        sample_args_json=excluded.sample_args_json,
        escrow_supported=excluded.escrow_supported,
        last_probe_ok=excluded.last_probe_ok,
        last_probe_at=excluded.last_probe_at
      WHERE market_tools.is_demo = 0
    `);
    const stGetTool = db.prepare("SELECT * FROM market_tools WHERE id = ?");
    const stListTools = db.prepare("SELECT * FROM market_tools ORDER BY is_demo DESC, calls DESC, created_at DESC");
    const stDelTool = db.prepare("DELETE FROM market_tools WHERE id = ?");
    const stCallTool = db.prepare("UPDATE market_tools SET calls = calls + 1 WHERE id = ?");
    const stProbeTool = db.prepare("UPDATE market_tools SET last_probe_ok = ?, last_probe_at = ? WHERE id = ?");
    const stInsCh = db.prepare("INSERT INTO challenges (nonce, address, message, exp) VALUES (?, ?, ?, ?)");
    const stGetCh = db.prepare("SELECT * FROM challenges WHERE nonce = ?");
    const stDelCh = db.prepare("DELETE FROM challenges WHERE nonce = ?");
    const stPruneCh = db.prepare("DELETE FROM challenges WHERE exp < ?");

    const mapPaywall = (r) =>
      r
        ? {
            slug: r.slug,
            owner: r.owner,
            payTo: r.pay_to,
            title: r.title,
            description: r.description,
            kind: r.kind,
            ...(r.encrypted_secret !== undefined ? { encryptedSecret: r.encrypted_secret } : {}),
            amountStroops: r.amount_stroops,
            priceDisplay: r.price_display,
            asset: r.asset,
            network: r.network,
            ttlHours: Number(r.ttl_hours),
            revenueSplitContract: r.revenue_split_contract || null,
            hits: Number(r.hits || 0),
            demoMode: Boolean(r.demo_mode),
            createdAt: r.created_at,
          }
        : null;

    const mapTool = (r) =>
      r
        ? {
            id: r.id,
            name: r.name,
            description: r.description,
            category: r.category,
            endpoint: r.endpoint,
            method: r.method,
            payTo: r.pay_to,
            owner: r.owner,
            amountStroops: r.amount_stroops,
            priceDisplay: r.price_display,
            asset: r.asset,
            network: r.network,
            inputSchema: JSON.parse(r.input_schema_json || "{}"),
            sampleArgs: JSON.parse(r.sample_args_json || "{}"),
            escrowSupported: Boolean(r.escrow_supported),
            isDemo: Boolean(r.is_demo),
            calls: Number(r.calls || 0),
            lastProbeOk: r.last_probe_ok === null ? null : Boolean(r.last_probe_ok),
            lastProbeAt: r.last_probe_at || null,
            createdAt: r.created_at,
          }
        : null;

    return {
      backend: "sqlite",
      storagePath: dbPath,
      masterKey,
      encrypt: (v) => encryptSecret(v, masterKey),
      decrypt: (v) => decryptSecret(v, masterKey),
      replayStore: {
        has: (hash) => Boolean(stHasTx.get(String(hash).toLowerCase())),
        add: (hash, meta = {}) => {
          try {
            stAddTx.run(String(hash).toLowerCase(), JSON.stringify(meta), new Date().toISOString());
          } catch (err) {
            if (/UNIQUE|PRIMARY/i.test(String(err?.message || ""))) throw makeReplayError();
            throw err;
          }
        },
      },
      hasRedeemedTx: (hash) => Boolean(stHasTx.get(String(hash).toLowerCase())),
      markRedeemedTx: (hash, meta = {}) => {
        try {
          stAddTx.run(String(hash).toLowerCase(), JSON.stringify(meta), new Date().toISOString());
        } catch (err) {
          if (/UNIQUE|PRIMARY/i.test(String(err?.message || ""))) throw makeReplayError();
          throw err;
        }
      },
      createPaywall: (pw) => {
        const now = pw.createdAt || new Date().toISOString();
        stInsPw.run(
          pw.slug, pw.owner, pw.payTo, pw.title, pw.description, pw.kind,
          pw.encryptedSecret, pw.amountStroops, pw.priceDisplay, pw.asset, pw.network,
          Number(pw.ttlHours ?? 24), pw.revenueSplitContract || null, pw.demoMode ? 1 : 0, now,
        );
        return mapPaywall(stGetPw.get(pw.slug));
      },
      getPaywall: (slug) => mapPaywall(stGetPw.get(slug)),
      listPaywalls: () => stListPw.all().map(mapPaywall),
      deletePaywall: (slug) => stDelPw.run(slug).changes > 0,
      incrementPaywallHit: (slug) => stHitPw.run(slug),
      upsertMarketTool: (t) => {
        const existing = mapTool(stGetTool.get(t.id));
        if (existing?.isDemo) return existing;
        const now = existing?.createdAt || t.createdAt || new Date().toISOString();
        const immutableOwner = existing ? existing.owner : t.owner;
        const immutableDemo = existing ? (existing.isDemo ? 1 : 0) : (t.isDemo ? 1 : 0);
        stUpsertTool.run(
          t.id, t.name, t.description, t.category, t.endpoint, t.method,
          t.payTo, immutableOwner, t.amountStroops, t.priceDisplay, t.asset, t.network,
          JSON.stringify(t.inputSchema || { type: "object", properties: {} }),
          JSON.stringify(t.sampleArgs || {}),
          t.escrowSupported ? 1 : 0, immutableDemo, Number(t.calls || 0),
          t.lastProbeOk === undefined || t.lastProbeOk === null ? null : (t.lastProbeOk ? 1 : 0),
          t.lastProbeAt || null, now,
        );
        return mapTool(stGetTool.get(t.id));
      },
      getMarketTool: (id) => mapTool(stGetTool.get(id)),
      listMarketTools: () => stListTools.all().map(mapTool),
      deleteMarketTool: (id) => stDelTool.run(id).changes > 0,
      incrementToolCalls: (id) => stCallTool.run(id),
      updateToolProbe: (id, ok) => stProbeTool.run(ok ? 1 : 0, new Date().toISOString(), id),
      issueChallenge: (nonce, address, message, exp) => {
        stPruneCh.run(Math.floor(Date.now() / 1000));
        stInsCh.run(nonce, address, message, exp);
      },
      consumeChallenge: (nonce) => {
        const row = stGetCh.get(nonce);
        if (!row) return null;
        stDelCh.run(nonce);
        if (Number(row.exp) < Math.floor(Date.now() / 1000)) return null;
        return { nonce: row.nonce, address: row.address, message: row.message, exp: Number(row.exp) };
      },
      stats: () => ({
        paywalls: stListPw.all().length,
        marketTools: stListTools.all().length,
        redeemedTxs: Number(stCountTx.get()?.n || 0),
      }),
      close: () => db.close(),
    };
  }

  // Fallback atomic JSON store for Node 20 without node:sqlite
  const jsonPath = path.join(resolvedDir, "bell402.json");
  let state = { redeemedTxs: {}, paywalls: {}, marketTools: {}, challenges: {} };
  if (existsSync(jsonPath)) {
    try { state = { ...state, ...JSON.parse(readFileSync(jsonPath, "utf8")) }; } catch {}
  }
  const flush = () => {
    const tmp = `${jsonPath}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
    renameSync(tmp, jsonPath);
  };

  return {
    backend: "json",
    storagePath: jsonPath,
    masterKey,
    encrypt: (v) => encryptSecret(v, masterKey),
    decrypt: (v) => decryptSecret(v, masterKey),
    replayStore: {
      has: (hash) => Boolean(state.redeemedTxs[String(hash).toLowerCase()]),
      add: (hash, meta = {}) => {
        const k = String(hash).toLowerCase();
        if (state.redeemedTxs[k]) throw makeReplayError();
        state.redeemedTxs[k] = { meta, createdAt: new Date().toISOString() };
        flush();
      },
    },
    hasRedeemedTx: (hash) => Boolean(state.redeemedTxs[String(hash).toLowerCase()]),
    markRedeemedTx: (hash, meta = {}) => {
      const k = String(hash).toLowerCase();
      if (state.redeemedTxs[k]) throw makeReplayError();
      state.redeemedTxs[k] = { meta, createdAt: new Date().toISOString() };
      flush();
    },
    createPaywall: (pw) => {
      state.paywalls[pw.slug] = { ...pw, hits: 0, createdAt: pw.createdAt || new Date().toISOString() };
      flush();
      return { ...state.paywalls[pw.slug] };
    },
    getPaywall: (slug) => (state.paywalls[slug] ? { ...state.paywalls[slug] } : null),
    listPaywalls: () =>
      Object.values(state.paywalls)
        .map(({ encryptedSecret, ...pub }) => ({ ...pub }))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    deletePaywall: (slug) => {
      if (!state.paywalls[slug]) return false;
      delete state.paywalls[slug];
      flush();
      return true;
    },
    incrementPaywallHit: (slug) => {
      if (state.paywalls[slug]) { state.paywalls[slug].hits += 1; flush(); }
    },
    upsertMarketTool: (t) => {
      const existing = state.marketTools[t.id];
      if (existing?.isDemo) return { ...existing };
      state.marketTools[t.id] = {
        ...existing,
        ...t,
        owner: existing ? existing.owner : t.owner,
        isDemo: existing ? Boolean(existing.isDemo) : Boolean(t.isDemo),
        calls: existing ? existing.calls : Number(t.calls || 0),
        createdAt: existing ? existing.createdAt : (t.createdAt || new Date().toISOString()),
      };
      flush();
      return { ...state.marketTools[t.id] };
    },
    getMarketTool: (id) => (state.marketTools[id] ? { ...state.marketTools[id] } : null),
    listMarketTools: () =>
      Object.values(state.marketTools).sort((a, b) => (Number(b.isDemo) - Number(a.isDemo)) || (b.calls - a.calls)),
    deleteMarketTool: (id) => {
      if (!state.marketTools[id]) return false;
      delete state.marketTools[id];
      flush();
      return true;
    },
    incrementToolCalls: (id) => {
      if (state.marketTools[id]) { state.marketTools[id].calls += 1; flush(); }
    },
    updateToolProbe: (id, ok) => {
      if (state.marketTools[id]) {
        state.marketTools[id].lastProbeOk = Boolean(ok);
        state.marketTools[id].lastProbeAt = new Date().toISOString();
        flush();
      }
    },
    issueChallenge: (nonce, address, message, exp) => {
      const nowSec = Math.floor(Date.now() / 1000);
      for (const [k, v] of Object.entries(state.challenges)) {
        if (Number(v?.exp || 0) < nowSec) delete state.challenges[k];
      }
      state.challenges[nonce] = { nonce, address, message, exp };
      flush();
    },
    consumeChallenge: (nonce) => {
      const ch = state.challenges[nonce];
      if (!ch) return null;
      delete state.challenges[nonce];
      flush();
      if (Number(ch.exp) < Math.floor(Date.now() / 1000)) return null;
      return ch;
    },
    stats: () => ({
      paywalls: Object.keys(state.paywalls).length,
      marketTools: Object.keys(state.marketTools).length,
      redeemedTxs: Object.keys(state.redeemedTxs).length,
    }),
    close: () => {},
  };
}
