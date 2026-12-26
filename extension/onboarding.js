import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { WALLET_CONFIG } from "./config.js";
import {
  decryptPayload,
  encryptPayload,
  estimatePasscodeStrength,
  fromHex,
  hasPinVault,
  mergeVaultAccounts,
  normalizeVaultSnapshot,
  savePinVault,
  toHex,
  unlockPinVault,
} from "./crypto-ux.js";
import { getExtLang, setExtLang } from "./ext-i18n.js";
import {
  derivePqSeedFromMnemonic,
  deriveStellarSecretFromMnemonic,
  generateMnemonic12,
  normalizeMnemonic,
  validateMnemonic,
} from "./bip39-stellar.js";

const el = (id) => document.getElementById(id);
const sdk = () => window.StellarSdk;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = new TextEncoder();
const CONTEXT = enc.encode("bell-wallet-v2");
const ASSET_XLM = 2;
const ACT_SET_UNTRUSTED_CAP = 19;

let chosenMode = "shield";
let createdAccount = null;
let chosenPasscode = "";

function setStep(n) {
  for (let i = 1; i <= 4; i += 1) {
    el(`step-${i}`).classList.toggle("active", i === n);
    const bar = el(`sb-${i}`);
    bar.classList.toggle("done", i < n);
    bar.classList.toggle("active", i === n);
  }
}

function setProgressState(idx, status) {
  const row = el(`ps-${idx}`);
  if (!row) return;
  row.classList.remove("active", "done", "err");
  if (status) row.classList.add(status);
}

function concatBytes(...arrs) {
  const out = new Uint8Array(arrs.reduce((s, a) => s + a.length, 0));
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
}
function u32be(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, Number(v), false); return b; }
function u64be(v) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), false); return b; }
function i128be(v) {
  let n = BigInt(v);
  const out = new Uint8Array(16);
  for (let i = 15; i >= 0; i -= 1) { out[i] = Number(n & 0xffn); n >>= 8n; }
  return out;
}
async function sha256(bytes) { return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)); }
function scAddr(a) { return sdk().Address.fromString(a).toScVal(); }
function scBytes(u8) { return sdk().xdr.ScVal.scvBytes(u8); }
function scU32(v) { return sdk().xdr.ScVal.scvU32(Number(v)); }
function scI128(v) {
  const S = sdk();
  const n = BigInt(v);
  return S.xdr.ScVal.scvI128(new S.xdr.Int128Parts({
    hi: S.xdr.Int64.fromString((n >> 64n).toString()),
    lo: S.xdr.Uint64.fromString((n & ((1n << 64n) - 1n)).toString()),
  }));
}

async function fundTestnet(pub) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(pub)}`);
  if (!r.ok) throw new Error(`Friendbot HTTP ${r.status}`);
  const server = new (sdk().rpc.Server)(WALLET_CONFIG.rpc);
  for (let i = 0; i < 15; i += 1) {
    try { await server.getAccount(pub); return; } catch { await sleep(1000); }
  }
  throw new Error("Friendbot timeout");
}

async function submitTx(kp, ops, label, logFn) {
  const S = sdk();
  const server = new S.rpc.Server(WALLET_CONFIG.rpc);
  const acc = await server.getAccount(kp.publicKey());
  const tb = new S.TransactionBuilder(acc, { fee: "30000000", networkPassphrase: WALLET_CONFIG.networkPassphrase });
  for (const op of ops) tb.addOperation(op);
  const built = tb.setTimeout(180).build();
  const sim = await server.simulateTransaction(built);
  if (S.rpc.Api.isSimulationError(sim)) throw new Error(`${label}: ${sim.error}`);
  const prep = S.rpc.assembleTransaction(built, sim).build();
  prep.sign(kp);
  let sent = await server.sendTransaction(prep);
  for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) { await sleep(1200); sent = await server.sendTransaction(prep); }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") throw new Error(`${label}: RPC ${sent.status}`);
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") { logFn(`OK ${label} (${sent.hash.slice(0, 10)}…)`); return got; }
    if (got.status === "FAILED") throw new Error(`${label} failed on-chain`);
  }
  throw new Error(`${label} timeout`);
}

async function persistAccountAndSession(account, passcode, duress, extraAccounts = []) {
  // 1. Preserve every previously added wallet from both active unlocked session & existing encrypted vault
  let existingAccounts = [];
  try {
    const sess = await chrome.storage.session.get(["sessionAccounts", "activeWallet"]);
    if (Array.isArray(sess.sessionAccounts)) existingAccounts = mergeVaultAccounts(existingAccounts, sess.sessionAccounts);
    if (sess.activeWallet) existingAccounts = mergeVaultAccounts(existingAccounts, [sess.activeWallet]);
  } catch {}
  if (passcode && await hasPinVault()) {
    try {
      const unlocked = await unlockPinVault(passcode);
      if (unlocked.mode === "normal" && Array.isArray(unlocked.snapshot?.accounts)) {
        existingAccounts = mergeVaultAccounts(existingAccounts, unlocked.snapshot.accounts);
      }
    } catch {
      /* Different passcode entered while vault locked: CoW backup in savePinVault still preserves the prior encrypted vault */
    }
  }
  const mergedAccounts = mergeVaultAccounts(existingAccounts, [account, ...extraAccounts]);

  const existingMeta = (await chrome.storage.local.get(["bellAccountsMeta"])).bellAccountsMeta || [];
  const metaById = new Map((Array.isArray(existingMeta) ? existingMeta : []).filter((a) => a?.walletId).map((a) => [a.walletId, a]));
  for (const a of mergedAccounts) {
    metaById.set(a.walletId, { name: a.name, walletId: a.walletId, ownerPub: a.ownerPub, mode: a.mode });
  }
  await chrome.storage.local.set({ bellAccountsMeta: [...metaById.values()], activeWalletId: account.walletId });

  if (passcode) {
    await savePinVault(
      { accounts: mergedAccounts, activeWalletId: account.walletId, ...account },
      passcode,
      duress,
      { preserveDuress: !duress },
    );
  }
  await chrome.runtime.sendMessage({ type: "EXT_SET_SESSION", wallet: account, accounts: mergedAccounts, decoyMode: false });
}

// Language toggle
document.querySelectorAll(".lang-btn").forEach((b) => {
  b.addEventListener("click", () => {
    const code = setExtLang(b.dataset.lang);
    document.querySelectorAll(".lang-btn").forEach((x) => x.classList.toggle("active", x.dataset.lang === code));
  });
});

function renderObSeedCard(mnemonic) {
  const card = el("ob-seed-card");
  const grid = el("ob-seed-grid");
  if (!card || !grid) return;
  const words = String(mnemonic || "").trim().split(/\s+/).filter(Boolean);
  if (words.length < 12) {
    card.classList.add("hidden");
    return;
  }
  grid.replaceChildren();
  words.forEach((w, idx) => {
    const cell = document.createElement("div");
    cell.className = "seed-word";
    const num = document.createElement("i");
    num.textContent = String(idx + 1);
    const txt = document.createElement("span");
    txt.textContent = w;
    cell.append(num, txt);
    grid.appendChild(cell);
  });
  grid.classList.add("is-blurred");
  el("btn-ob-seed-toggle").textContent = "Reveal 12 Words";
  card.classList.remove("hidden");
}

// Step 1 (Inline Masked Restore Panel & 12-Word Seed Phrase Restore — Zero window.prompt)
let pendingRestoreBundle = null;
el("btn-go-create").addEventListener("click", () => setStep(2));
el("btn-go-seed").addEventListener("click", () => {
  el("ob-restore-panel").classList.add("hidden");
  el("ob-s1-err").classList.add("hidden");
  el("ob-seed-panel").classList.toggle("hidden");
  if (!el("ob-seed-panel").classList.contains("hidden")) el("ob-seed-in").focus();
});
el("btn-ob-seed-cancel").addEventListener("click", () => {
  el("ob-seed-in").value = "";
  el("ob-seed-cid").value = "";
  el("ob-seed-pass").value = "";
  el("ob-seed-panel").classList.add("hidden");
});
el("btn-ob-seed-go").addEventListener("click", async () => {
  const errBox = el("ob-s1-err");
  const btn = el("btn-ob-seed-go");
  errBox.classList.add("hidden");
  const phrase = normalizeMnemonic(el("ob-seed-in").value);
  const existingCid = el("ob-seed-cid").value.trim().toUpperCase();
  const pass = el("ob-seed-pass").value.trim();
  if (!await validateMnemonic(phrase)) {
    errBox.classList.remove("hidden");
    errBox.textContent = "Invalid 12/24-word BIP-39 Seed Phrase. Check word spelling and order.";
    return;
  }
  if (existingCid && !/^C[A-Z2-7]{55}$/.test(existingCid)) {
    errBox.classList.remove("hidden");
    errBox.textContent = "Invalid Smart Wallet Contract ID (must start with C, 56 chars) or leave blank.";
    return;
  }
  if (pass.length < 6) {
    errBox.classList.remove("hidden");
    errBox.textContent = "Passcode must be at least 6 characters.";
    return;
  }
  btn.disabled = true;
  btn.textContent = "Restoring…";
  try {
    const S = sdk();
    const secret = await deriveStellarSecretFromMnemonic(phrase, 0);
    const kp = S.Keypair.fromSecret(secret);
    const pqSeed = await derivePqSeedFromMnemonic(phrase, 0);
    const pq = ml_dsa44.keygen(pqSeed);

    let walletId = existingCid;
    let mode = 0;
    if (!walletId) {
      // Check if owner account exists on Testnet; fund via Friendbot if new, then deploy Smart Wallet
      const server = new S.rpc.Server(WALLET_CONFIG.rpc);
      try { await server.getAccount(kp.publicKey()); } catch { await fundTestnet(kp.publicKey()); }
      const salt = crypto.getRandomValues(new Uint8Array(32));
      const noop = () => {};
      const got = await submitTx(kp, [
        S.Operation.createCustomContract({ address: new S.Address(kp.publicKey()), wasmHash: fromHex(WALLET_CONFIG.wasmHash), salt }),
      ], "Deploy Smart Wallet", noop);
      const created = got.returnValue ?? (got.resultMetaXdr?.v4 ? got.resultMetaXdr.v4().sorobanMeta().returnValue() : got.resultMetaXdr.v3().sorobanMeta().returnValue());
      walletId = S.Address.fromScVal(created).toString();
      const c = new S.Contract(walletId);
      await submitTx(kp, [c.call("init", scAddr(kp.publicKey()), scAddr(WALLET_CONFIG.circleUsdcSac), scAddr(WALLET_CONFIG.nativeSac))], "Init Smart Wallet", noop);
      await submitTx(kp, [c.call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(300_000_000n))], "Deposit 30 XLM", noop);
    } else {
      // Probe on-chain contract mode
      try {
        const server = new S.rpc.Server(WALLET_CONFIG.rpc);
        const dummy = new S.Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
        const simTx = new S.TransactionBuilder(dummy, { fee: "100000", networkPassphrase: WALLET_CONFIG.networkPassphrase })
          .addOperation(new S.Contract(walletId).call("status")).setTimeout(30).build();
        const sim = await server.simulateTransaction(simTx);
        if (!S.rpc.Api.isSimulationError(sim) && sim.result) {
          const st = S.scValToNative(sim.result.retval);
          mode = Number(st?.mode || 0);
        }
      } catch {}
    }

    const account = {
      name: "Restored Wallet",
      walletId,
      ownerSecret: kp.secret(),
      ownerPub: kp.publicKey(),
      pqPkHex: toHex(pq.publicKey),
      pqSkHex: toHex(pq.secretKey),
      pqSeedHex: toHex(pqSeed),
      mnemonic: phrase,
      mode,
      frozen: false,
      duress: false,
    };
    createdAccount = account;
    chosenPasscode = pass;
    el("ob-seed-in").value = "";
    el("ob-seed-cid").value = "";
    el("ob-seed-pass").value = "";
    el("ob-seed-panel").classList.add("hidden");
    await persistAccountAndSession(account, pass, "");
    renderObSeedCard(phrase);
    el("ob-summary").textContent = `Account:    ${account.name}\nContract:   ${account.walletId}\nOwner:      ${account.ownerPub}\nDerivation: BIP-39 / SEP-0005 (m/44'/148'/0')`;
    setStep(4);
  } catch (e) {
    errBox.classList.remove("hidden");
    errBox.textContent = `Seed restore failed: ${e.message || e}`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Restore Wallet";
  }
});
el("btn-go-restore").addEventListener("click", () => { el("ob-seed-panel").classList.add("hidden"); el("ob-file").click(); });
el("ob-file").addEventListener("change", async () => {
  const f = el("ob-file").files?.[0];
  el("ob-file").value = "";
  if (!f) return;
  const errBox = el("ob-s1-err");
  errBox.classList.add("hidden");
  try {
    pendingRestoreBundle = JSON.parse(await f.text());
    el("ob-restore-fname").textContent = `Selected backup: ${f.name}`;
    el("ob-restore-pass").value = "";
    el("ob-restore-panel").classList.remove("hidden");
    el("ob-restore-pass").focus();
  } catch (e) {
    errBox.classList.remove("hidden");
    errBox.textContent = `Invalid backup file: ${e.message || e}`;
  }
});
el("btn-ob-restore-cancel").addEventListener("click", () => {
  pendingRestoreBundle = null;
  el("ob-restore-pass").value = "";
  el("ob-restore-panel").classList.add("hidden");
});
el("btn-ob-restore-go").addEventListener("click", async () => {
  if (!pendingRestoreBundle) return;
  const pass = el("ob-restore-pass").value;
  const errBox = el("ob-s1-err");
  errBox.classList.add("hidden");
  if (!pass) { errBox.classList.remove("hidden"); errBox.textContent = "Please enter your backup password."; return; }
  try {
    const rawSnap = await decryptPayload(pendingRestoreBundle, pass);
    const norm = normalizeVaultSnapshot(rawSnap);
    const acc = norm.accounts.find((a) => a.walletId === norm.activeWalletId) || norm.accounts[0];
    if (!acc || !acc.walletId || !acc.ownerSecret) throw new Error("Backup file missing walletId or ownerSecret");
    createdAccount = acc;
    chosenPasscode = pass;
    pendingRestoreBundle = null;
    el("ob-restore-pass").value = "";
    el("ob-restore-panel").classList.add("hidden");
    await persistAccountAndSession(acc, pass, "", norm.accounts);
    renderObSeedCard(acc.mnemonic || "");
    el("ob-summary").textContent = `Account: ${acc.name} (${norm.accounts.length} wallet${norm.accounts.length > 1 ? "s" : ""} restored)\nWallet Contract: ${acc.walletId}\nOwner: ${acc.ownerPub}\nProtection: ${acc.pqSkHex ? "Quantum Shield (ML-DSA-44)" : "Standard Mode"}`;
    setStep(4);
  } catch (e) {
    errBox.classList.remove("hidden");
    errBox.textContent = `Restore failed: ${e.message || e}`;
  }
});

// Step 2
document.querySelectorAll(".choice-card").forEach((c) => {
  c.addEventListener("click", () => {
    chosenMode = c.dataset.mode;
    document.querySelectorAll(".choice-card").forEach((x) => x.classList.toggle("selected", x === c));
    el("ob-pq-opts").classList.toggle("hidden", chosenMode !== "shield");
  });
});
el("btn-s2-back").addEventListener("click", () => setStep(1));
el("btn-s2-next").addEventListener("click", () => setStep(3));

// Step 3
el("ob-pass").addEventListener("input", () => {
  const st = estimatePasscodeStrength(el("ob-pass").value);
  const node = el("ob-strength");
  node.textContent = `Strength: ${st.label}`;
  node.className = "strength " + (st.score >= 3 ? "is-ok" : st.score === 2 ? "is-warn" : "is-danger");
});
el("btn-s3-back").addEventListener("click", () => setStep(2));

el("btn-s3-deploy").addEventListener("click", async () => {
  const p1 = el("ob-pass").value.trim();
  const p2 = el("ob-pass2").value.trim();
  const duress = el("ob-duress").value.trim();
  const logBox = el("ob-deploy-log");
  const details = el("ob-tech-details");
  const progress = el("ob-progress");
  const append = (line) => { logBox.textContent = (logBox.textContent ? logBox.textContent + "\n" : "") + line; };

  if (p1.length < 6) { details.classList.remove("hidden"); details.open = true; logBox.textContent = "Passcode must be at least 6 characters."; return; }
  if (p1 !== p2) { details.classList.remove("hidden"); details.open = true; logBox.textContent = "Passcodes do not match."; return; }
  if (duress && (duress.length < 6 || duress === p1)) { details.classList.remove("hidden"); details.open = true; logBox.textContent = "Duress PIN must be at least 6 characters and different from main passcode."; return; }

  const btn = el("btn-s3-deploy");
  btn.disabled = true;
  progress.classList.remove("hidden");
  details.classList.remove("hidden");
  details.open = false;
  logBox.textContent = "Starting Stellar Protocol 30 wallet setup…";
  for (let i = 1; i <= 4; i += 1) setProgressState(i, "");

  let activeStep = 1;
  try {
    const S = sdk();
    setProgressState(1, "active");
    const mnemonic = await generateMnemonic12();
    const ownerSecret = await deriveStellarSecretFromMnemonic(mnemonic, 0);
    const kp = S.Keypair.fromSecret(ownerSecret);
    await fundTestnet(kp.publicKey());
    append(`OK Generated 12-word BIP-39 / SEP-0005 owner ${kp.publicKey().slice(0, 8)}…`);
    setProgressState(1, "done");

    activeStep = 2;
    setProgressState(2, "active");
    const salt = crypto.getRandomValues(new Uint8Array(32));
    const got = await submitTx(kp, [
      S.Operation.createCustomContract({ address: new S.Address(kp.publicKey()), wasmHash: fromHex(WALLET_CONFIG.wasmHash), salt }),
    ], "Deploy Bell Wallet Contract", append);
    const created = got.returnValue ?? (got.resultMetaXdr?.v4 ? got.resultMetaXdr.v4().sorobanMeta().returnValue() : got.resultMetaXdr.v3().sorobanMeta().returnValue());
    const walletId = S.Address.fromScVal(created).toString();
    const c = new S.Contract(walletId);
    await submitTx(kp, [c.call("init", scAddr(kp.publicKey()), scAddr(WALLET_CONFIG.circleUsdcSac), scAddr(WALLET_CONFIG.nativeSac))], "Initialize Smart Wallet", append);
    setProgressState(2, "done");

    activeStep = 3;
    setProgressState(3, "active");
    await submitTx(kp, [c.call("deposit", scAddr(kp.publicKey()), scU32(ASSET_XLM), scI128(300_000_000n))], "Deposit 30 XLM into Wallet", append);
    setProgressState(3, "done");

    activeStep = 4;
    setProgressState(4, "active");
    let pqPkHex = "", pqSkHex = "", pqSeedHex = "", mode = 0;
    if (chosenMode === "shield") {
      const seed = await derivePqSeedFromMnemonic(mnemonic, 0);
      const pq = ml_dsa44.keygen(seed);
      const limit = BigInt(Math.round(Number(el("ob-limit").value || 5) * 1e7));
      const untrusted = BigInt(Math.round(Number(el("ob-untrusted").value || 2) * 1e7));
      await submitTx(kp, [
        c.call("enable_pq_shield", scBytes(pq.publicKey), scI128(limit), scU32(17280), scU32(90 * 17280), scU32(14 * 17280), scU32(90 * 17280), scU32(4)),
      ], "Activate Quantum Shield (ML-DSA-44)", append);
      pqSeedHex = toHex(seed);
      pqPkHex = toHex(pq.publicKey);
      pqSkHex = toHex(pq.secretKey);
      mode = 1;
      if (untrusted > 0n && untrusted <= limit) {
        const net = await sha256(enc.encode(WALLET_CONFIG.networkPassphrase));
        const msg = concatBytes(net, enc.encode(walletId), u32be(ACT_SET_UNTRUSTED_CAP), u64be(0n), i128be(untrusted));
        const sig = ml_dsa44.sign(msg, pq.secretKey, { context: CONTEXT });
        await submitTx(kp, [c.call("set_untrusted_limit", scI128(untrusted), scBytes(sig))], "Set Unknown-Address Cap", append);
      }
    }

    append("Encrypting local vault (Memory-Hard 4MB + 600k PBKDF2-SHA256)…");
    const account = {
      name: el("ob-name").value.trim() || "Main Wallet",
      walletId,
      ownerSecret: kp.secret(),
      ownerPub: kp.publicKey(),
      pqPkHex,
      pqSkHex,
      pqSeedHex,
      mnemonic,
      mode,
      frozen: false,
      duress: false,
    };
    createdAccount = account;
    chosenPasscode = p1;
    await persistAccountAndSession(account, p1, duress);
    setProgressState(4, "done");

    renderObSeedCard(mnemonic);
    el("ob-summary").textContent = [
      `Account:    ${account.name}`,
      `Contract:   ${account.walletId}`,
      `Owner:      ${account.ownerPub}`,
      `Derivation: BIP-39 12-Word · SEP-0005 (m/44'/148'/0')`,
      `Protection: ${mode === 1 ? "Quantum Shield (ML-DSA-44)" : "Standard Mode"}`,
      `Duress PIN: ${duress ? "Enabled" : "Not set (configure anytime in Settings)"}`,
    ].join("\n");
    setStep(4);
  } catch (e) {
    setProgressState(activeStep, "err");
    details.open = true;
    append(`Error: ${e.message || e}`);
    btn.disabled = false;
  }
});

// Step 4: Reveal / Copy 12-Word Seed Phrase & Download encrypted .bellkey.json
el("btn-ob-seed-toggle")?.addEventListener("click", () => {
  const grid = el("ob-seed-grid");
  const blurred = grid.classList.toggle("is-blurred");
  el("btn-ob-seed-toggle").textContent = blurred ? "Reveal 12 Words" : "Hide 12 Words";
});
el("btn-ob-seed-copy")?.addEventListener("click", async () => {
  if (!createdAccount?.mnemonic) return;
  await navigator.clipboard.writeText(createdAccount.mnemonic);
  const b = el("btn-ob-seed-copy");
  b.textContent = "Copied!";
  setTimeout(() => { b.textContent = "Copy 12 Words"; }, 1800);
});
el("btn-ob-backup").addEventListener("click", async () => {
  if (!createdAccount) return;
  const bundle = await encryptPayload({ version: 3, ...createdAccount }, chosenPasscode);
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `bell-wallet-${createdAccount.walletId.slice(0, 6)}.bellkey.json`;
  a.click();
});

// Boot i18n (English Default)
const curLang = setExtLang(getExtLang());
document.querySelectorAll(".lang-btn").forEach((x) => x.classList.toggle("active", x.dataset.lang === curLang));
