import { ml_dsa44 } from "./vendor/pq-bundle.js";
import {
  decryptPayload,
  encryptPayload,
  estimatePasscodeStrength,
  getAccountKey,
  hasPinVault,
  mergeVaultAccounts,
  normalizeVaultSnapshot,
  savePinVault,
  toHex,
  unlockPinVault,
} from "./crypto-ux.js";
import {
  NETWORKS,
  discoverVaultsForOwner,
  fundTestnetAccount,
  sha256,
  simRead,
} from "./soroban-client.js";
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

let draftMnemonic = "";
let quizTargets = []; // [{ idx: 0..11, word: "..." }, ...]
let createdAccount = null;
let chosenPasscode = "";
let pendingRestoreBundle = null;

function setStep(n) {
  for (let i = 1; i <= 4; i += 1) {
    el(`step-${i}`).classList.toggle("active", i === n);
    const bar = el(`sb-${i}`);
    bar.classList.toggle("done", i < n);
    bar.classList.toggle("active", i === n);
  }
}

function showStep4Ready(account, summaryLines) {
  createdAccount = account;
  el("s4-passcode-form").classList.add("hidden");
  el("s4-ready").classList.remove("hidden");
  el("ob-summary").textContent = summaryLines.join("\n");
  el("ob-fb-status").classList.add("hidden");
  el("ob-fb-status").textContent = "";
  const fbBtn = el("btn-ob-friendbot");
  if (fbBtn) fbBtn.disabled = false;
  setStep(4);
}

function showStep4PasscodeForm() {
  el("s4-ready").classList.add("hidden");
  el("s4-passcode-form").classList.remove("hidden");
  el("ob-s4-err").classList.add("hidden");
  setStep(4);
  setTimeout(() => el("ob-pass").focus(), 30);
}

function renderSeedGrid(container, mnemonic) {
  const words = String(mnemonic || "").trim().split(/\s+/).filter(Boolean);
  container.replaceChildren();
  words.forEach((w, idx) => {
    const cell = document.createElement("div");
    cell.className = "seed-word";
    const num = document.createElement("i");
    num.textContent = String(idx + 1);
    const txt = document.createElement("span");
    txt.textContent = w;
    cell.append(num, txt);
    container.appendChild(cell);
  });
}

function shuffleArray(arr) {
  const copy = [...arr];
  const rand = crypto.getRandomValues(new Uint32Array(copy.length));
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = rand[i] % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildBackupQuiz(mnemonic) {
  const words = mnemonic.split(" ");
  const indices = shuffleArray(words.map((_, i) => i)).slice(0, 2).sort((a, b) => a - b);
  quizTargets = indices.map((idx) => ({ idx, word: words[idx] }));

  el("ob-quiz-err").classList.add("hidden");
  quizTargets.forEach((target, slotIdx) => {
    const num = slotIdx + 1;
    el(`quiz-lbl-${num}`).textContent = `Word #${target.idx + 1}`;
    const input = el(`quiz-in-${num}`);
    input.value = "";

    const distractors = shuffleArray(words.filter((w, i) => i !== target.idx && w !== target.word)).slice(0, 3);
    const choices = shuffleArray([target.word, ...distractors]);
    const chipsHost = el(`quiz-chips-${num}`);
    chipsHost.replaceChildren();
    for (const choice of choices) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quiz-chip";
      btn.textContent = choice;
      btn.addEventListener("click", () => {
        input.value = choice;
        chipsHost.querySelectorAll(".quiz-chip").forEach((c) => c.classList.toggle("selected", c === btn));
      });
      chipsHost.appendChild(btn);
    }
  });
}

async function generateNewDraftSeed() {
  draftMnemonic = await generateMnemonic12();
  renderSeedGrid(el("ob-new-seed-grid"), draftMnemonic);
  el("ob-seed-saved-chk").checked = false;
  el("btn-s2-next").disabled = true;
}

async function persistAccountAndSession(account, passcode, extraAccounts = []) {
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
      /* Different passcode while vault locked: CoW backup inside savePinVault preserves prior encrypted vault */
    }
  }

  const mergedAccounts = mergeVaultAccounts(existingAccounts, [account, ...extraAccounts]);
  const activeKey = getAccountKey(account);

  const existingMeta = (await chrome.storage.local.get(["bellAccountsMeta"])).bellAccountsMeta || [];
  const metaByKey = new Map(
    (Array.isArray(existingMeta) ? existingMeta : [])
      .filter((a) => a && (a.walletId || a.ownerPub))
      .map((a) => [getAccountKey(a), a]),
  );
  for (const a of mergedAccounts) {
    metaByKey.set(getAccountKey(a), {
      name: a.name,
      walletId: a.walletId || "",
      ownerPub: a.ownerPub,
      mode: Number(a.mode || 0),
    });
  }
  await chrome.storage.local.set({
    bellAccountsMeta: [...metaByKey.values()],
    activeWalletId: account.walletId || "",
    activeAccountKey: activeKey,
  });

  if (passcode) {
    await savePinVault(
      { accounts: mergedAccounts, activeWalletId: account.walletId || "", activeAccountKey: activeKey, ...account },
      passcode,
    );
  }
  await chrome.runtime.sendMessage({
    type: "EXT_SET_SESSION",
    wallet: account,
    accounts: mergedAccounts,
  });
}

function statusBytesToHex(raw) {
  if (!raw) return "";
  if (typeof raw === "string") return raw.replace(/^0x/i, "").toLowerCase();
  return toHex(new Uint8Array(raw)).toLowerCase();
}

// Language toggle
document.querySelectorAll(".lang-btn").forEach((b) => {
  b.addEventListener("click", () => {
    const code = setExtLang(b.dataset.lang);
    document.querySelectorAll(".lang-btn").forEach((x) => x.classList.toggle("active", x.dataset.lang === code));
  });
});

// ---------- STEP 1: Welcome / Instant Create / Seed Restore / .bellkey.json Restore ----------

el("btn-go-create").addEventListener("click", async () => {
  el("ob-s1-err").classList.add("hidden");
  await generateNewDraftSeed();
  setStep(2);
});

el("btn-go-seed").addEventListener("click", () => {
  el("ob-restore-panel").classList.add("hidden");
  el("ob-s1-err").classList.add("hidden");
  el("ob-seed-status").classList.add("hidden");
  el("ob-seed-panel").classList.toggle("hidden");
  if (!el("ob-seed-panel").classList.contains("hidden")) el("ob-seed-in").focus();
});

el("btn-ob-seed-cancel").addEventListener("click", () => {
  el("ob-seed-in").value = "";
  el("ob-seed-cid").value = "";
  el("ob-seed-pass").value = "";
  el("ob-seed-status").classList.add("hidden");
  el("ob-seed-panel").classList.add("hidden");
});

el("btn-ob-seed-go").addEventListener("click", async () => {
  const errBox = el("ob-s1-err");
  const statusBox = el("ob-seed-status");
  const btn = el("btn-ob-seed-go");
  errBox.classList.add("hidden");
  statusBox.classList.add("hidden");

  const phrase = normalizeMnemonic(el("ob-seed-in").value);
  const manualCid = el("ob-seed-cid").value.trim().toUpperCase();
  const pass = el("ob-seed-pass").value.trim();

  if (!await validateMnemonic(phrase)) {
    errBox.classList.remove("hidden");
    errBox.textContent = "Invalid 12/24-word BIP-39 Seed Phrase. Check word spelling and order.";
    return;
  }
  if (manualCid && !/^C[A-Z2-7]{55}$/.test(manualCid)) {
    errBox.classList.remove("hidden");
    errBox.textContent = "Invalid Legacy Contract ID (must start with C, 56 chars) or leave blank for auto-discovery.";
    return;
  }
  if (pass.length < 6) {
    errBox.classList.remove("hidden");
    errBox.textContent = "Browser Passcode must be at least 6 characters.";
    return;
  }

  btn.disabled = true;
  btn.textContent = "Discovering…";
  statusBox.classList.remove("hidden");
  statusBox.textContent = "Deriving Checking (G…) & scanning for Quantum Vaults (C…)…";

  try {
    const S = sdk();
    const secret = await deriveStellarSecretFromMnemonic(phrase, 0);
    const kp = S.Keypair.fromSecret(secret);
    // Legacy compatibility: only keep mnemonic-derived PQ key if an existing on-chain vault matches it.
    const legacyPqSeed = await derivePqSeedFromMnemonic(phrase, 0);
    const legacyPq = ml_dsa44.keygen(legacyPqSeed);
    const derivedPqHashHex = toHex(await sha256(legacyPq.publicKey)).toLowerCase();

    let walletId = "";
    let mode = 0;
    let frozen = false;
    let vaultIndex = 0;
    let keepLegacyPq = false;
    let discoveryNote = "Standard (G…) ready on Mainnet & Testnet · New ML-DSA-44 key will be generated independently";

    if (manualCid) {
      statusBox.textContent = `Verifying legacy contract ${manualCid.slice(0, 8)}… against your seed…`;
      const st = await simRead(S, manualCid, "status", [], NETWORKS.testnet);
      const onChainOwner = String(st?.owner || "");
      const ownerMatches = onChainOwner === kp.publicKey();
      const onChainHash = statusBytesToHex(st?.mldsa_pk_hash);
      const pqMatches = Number(st?.mode || 0) === 0
        || !onChainHash
        || /^0+$/.test(onChainHash)
        || onChainHash === derivedPqHashHex;

      if (!ownerMatches) {
        throw new Error(`Contract owner (${onChainOwner.slice(0, 8)}…) does NOT match this seed's Checking address (${kp.publicKey().slice(0, 8)}…).`);
      }
      walletId = manualCid;
      mode = Number(st?.mode || 0);
      frozen = Boolean(st?.frozen);
      keepLegacyPq = mode === 1 && pqMatches && onChainHash === derivedPqHashHex;
      discoveryNote = pqMatches
        ? (keepLegacyPq
          ? "Manual Legacy Vault verified (Owner + legacy derived ML-DSA-44 match — recommend rotating to independent key)"
          : "Manual Vault verified (Owner match)")
        : "Independent / Rotated PQ Key — import your .bellkey.json backup to unlock ML-DSA-44 signing!";
    } else {
      const discovered = await discoverVaultsForOwner(S, kp.publicKey(), NETWORKS.testnet);
      if (discovered.length > 0) {
        const primary = discovered[0];
        walletId = primary.walletId;
        mode = Number(primary.status?.mode || 0);
        frozen = Boolean(primary.status?.frozen);
        vaultIndex = Number(primary.vaultIndex ?? 0);
        const onChainHash = statusBytesToHex(primary.status?.mldsa_pk_hash);
        const pqMatches = mode === 0 || !onChainHash || /^0+$/.test(onChainHash) || onChainHash === derivedPqHashHex;
        keepLegacyPq = mode === 1 && pqMatches && onChainHash === derivedPqHashHex;
        const kind = primary.deterministic ? `Deterministic Vault #${vaultIndex}` : "Legacy Vault (Horizon scan)";
        discoveryNote = pqMatches
          ? (keepLegacyPq
            ? `Auto-discovered ${kind} (${discovered.length} found) · Legacy ML-DSA-44 matched`
            : `Auto-discovered ${kind} (${discovered.length} found)`)
          : `Auto-discovered ${kind} · Independent/rotated ML-DSA-44 key — import .bellkey.json backup!`;
      }
    }

    const account = {
      name: "Restored Wallet",
      walletId,
      ownerSecret: kp.secret(),
      ownerPub: kp.publicKey(),
      pqPkHex: keepLegacyPq ? toHex(legacyPq.publicKey) : "",
      pqSkHex: keepLegacyPq ? toHex(legacyPq.secretKey) : "",
      pqSeedHex: keepLegacyPq ? toHex(legacyPqSeed) : "",
      mnemonic: phrase,
      mode,
      frozen,
      coldPqMode: false,
      network: "testnet",
      vaultIndex,
    };

    chosenPasscode = pass;
    el("ob-seed-in").value = "";
    el("ob-seed-cid").value = "";
    el("ob-seed-pass").value = "";
    el("ob-seed-panel").classList.add("hidden");
    statusBox.classList.add("hidden");

    await persistAccountAndSession(account, pass);
    showStep4Ready(account, [
      `Account:    ${account.name}`,
      `Checking:   ${account.ownerPub}`,
      `Vault (C…): ${account.walletId || "Not activated yet (activate anytime on Testnet)"}`,
      `Discovery:  ${discoveryNote}`,
      `Derivation: BIP-39 / SEP-0005 (m/44'/148'/0')`,
    ]);
  } catch (e) {
    errBox.classList.remove("hidden");
    errBox.textContent = `Seed restore failed: ${e.message || e}`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Restore Wallet";
  }
});

// .bellkey.json Restore
el("btn-go-restore").addEventListener("click", () => {
  el("ob-seed-panel").classList.add("hidden");
  el("ob-file").click();
});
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
  if (!pass) {
    errBox.classList.remove("hidden");
    errBox.textContent = "Please enter your backup password.";
    return;
  }
  try {
    const rawSnap = await decryptPayload(pendingRestoreBundle, pass);
    const norm = normalizeVaultSnapshot(rawSnap);
    const acc = norm.accounts.find((a) => getAccountKey(a) === norm.activeAccountKey || (norm.activeWalletId && a.walletId === norm.activeWalletId))
      || norm.accounts[0];
    if (!acc || (!acc.ownerSecret && !acc.ownerPub)) {
      throw new Error("Backup file missing Stellar owner key");
    }
    chosenPasscode = pass;
    pendingRestoreBundle = null;
    el("ob-restore-pass").value = "";
    el("ob-restore-panel").classList.add("hidden");
    await persistAccountAndSession(acc, pass, norm.accounts);
    showStep4Ready(acc, [
      `Account:    ${acc.name} (${norm.accounts.length} wallet${norm.accounts.length > 1 ? "s" : ""} restored)`,
      `Checking:   ${acc.ownerPub || "—"}`,
      `Vault (C…): ${acc.walletId || "Not activated yet"}`,
      `Protection: ${acc.coldPqMode ? "Cold-PQ Mode" : acc.pqSkHex ? "Quantum Shield (ML-DSA-44)" : "Standard / Checking"}`,
    ]);
  } catch (e) {
    errBox.classList.remove("hidden");
    errBox.textContent = `Restore failed: ${e.message || e}`;
  }
});

// ---------- STEP 2: Display 12-Word Seed Phrase (0-TX Instant) ----------

el("btn-ob-s2-copy").addEventListener("click", async () => {
  if (!draftMnemonic) return;
  await navigator.clipboard.writeText(draftMnemonic);
  const b = el("btn-ob-s2-copy");
  const prev = b.textContent;
  b.textContent = "Copied!";
  setTimeout(() => { b.textContent = prev; }, 1600);
});
el("btn-ob-s2-regen").addEventListener("click", generateNewDraftSeed);
el("ob-seed-saved-chk").addEventListener("change", () => {
  el("btn-s2-next").disabled = !el("ob-seed-saved-chk").checked;
});
el("btn-s2-back").addEventListener("click", () => setStep(1));
el("btn-s2-next").addEventListener("click", () => {
  if (!draftMnemonic || !el("ob-seed-saved-chk").checked) return;
  buildBackupQuiz(draftMnemonic);
  setStep(3);
  setTimeout(() => el("quiz-in-1").focus(), 30);
});

// ---------- STEP 3: Mandatory 2-Word Backup Verification Quiz ----------

el("btn-s3-back").addEventListener("click", () => setStep(2));
el("btn-s3-verify").addEventListener("click", () => {
  const errBox = el("ob-quiz-err");
  errBox.classList.add("hidden");
  const ans1 = el("quiz-in-1").value.trim().toLowerCase();
  const ans2 = el("quiz-in-2").value.trim().toLowerCase();
  if (!quizTargets[0] || !quizTargets[1]) return;
  if (ans1 !== quizTargets[0].word || ans2 !== quizTargets[1].word) {
    errBox.classList.remove("hidden");
    errBox.textContent = `Incorrect word verification. Double-check Word #${quizTargets[0].idx + 1} and Word #${quizTargets[1].idx + 1} from Step 2.`;
    return;
  }
  showStep4PasscodeForm();
});

// ---------- STEP 4: Set Local Browser Passcode -> Instant 0-TX Creation ----------

el("ob-pass").addEventListener("input", () => {
  const st = estimatePasscodeStrength(el("ob-pass").value);
  const node = el("ob-strength");
  node.textContent = `Strength: ${st.label}`;
  node.className = "strength " + (st.score >= 3 ? "is-ok" : st.score === 2 ? "is-warn" : "is-danger");
});
el("btn-s4-back").addEventListener("click", () => setStep(3));

el("btn-s4-create").addEventListener("click", async () => {
  const p1 = el("ob-pass").value.trim();
  const p2 = el("ob-pass2").value.trim();
  const errBox = el("ob-s4-err");
  errBox.classList.add("hidden");

  if (p1.length < 6) {
    errBox.classList.remove("hidden");
    errBox.textContent = "Passcode must be at least 6 characters.";
    return;
  }
  if (p1 !== p2) {
    errBox.classList.remove("hidden");
    errBox.textContent = "Passcodes do not match.";
    return;
  }

  const btn = el("btn-s4-create");
  btn.disabled = true;
  btn.textContent = "Encrypting locally…";
  try {
    const S = sdk();
    const ownerSecret = await deriveStellarSecretFromMnemonic(draftMnemonic, 0);
    const kp = S.Keypair.fromSecret(ownerSecret);
    // Independent random ML-DSA-44 key (decoupled from the 12-word BIP-39 mnemonic).
    const pqSeed = crypto.getRandomValues(new Uint8Array(32));
    const pq = ml_dsa44.keygen(pqSeed);

    const account = {
      name: el("ob-name").value.trim() || "Main Wallet",
      walletId: "",
      ownerSecret: kp.secret(),
      ownerPub: kp.publicKey(),
      pqPkHex: toHex(pq.publicKey),
      pqSkHex: toHex(pq.secretKey),
      pqSeedHex: toHex(pqSeed),
      mnemonic: draftMnemonic,
      mode: 0,
      frozen: false,
      coldPqMode: false,
      network: "testnet",
      vaultIndex: 0,
    };

    chosenPasscode = p1;
    await persistAccountAndSession(account, p1);
    pqSeed.fill?.(0);
    if (pq?.secretKey?.fill) pq.secretKey.fill(0);
    draftMnemonic = "";
    el("ob-pass").value = "";
    el("ob-pass2").value = "";

    showStep4Ready(account, [
      `Account:    ${account.name}`,
      `Checking:   ${account.ownerPub}`,
      `Networks:   Stellar Mainnet & Testnet (0-TX Instant)`,
      `Vault (C…): Activate in 1 TX anytime from the popup on Testnet`,
      `Standard:   BIP-39 12-Word · SEP-0005 (m/44'/148'/0')`,
      `PQ Key:     Independent random ML-DSA-44 — download .bellkey.json to back up!`,
    ]);
  } catch (e) {
    errBox.classList.remove("hidden");
    errBox.textContent = `Wallet creation failed: ${e.message || e}`;
    btn.disabled = false;
    btn.textContent = "Create Bell Wallet";
  }
});

// Optional 1-Click Testnet Friendbot Funding
el("btn-ob-friendbot").addEventListener("click", async () => {
  if (!createdAccount?.ownerPub) return;
  const btn = el("btn-ob-friendbot");
  const st = el("ob-fb-status");
  btn.disabled = true;
  st.classList.remove("hidden");
  st.textContent = "Requesting 10,000 Testnet XLM from Stellar Friendbot…";
  try {
    const bal = await fundTestnetAccount(createdAccount.ownerPub, NETWORKS.testnet);
    st.textContent = `✓ Testnet Checking funded! Balance: ${Number(bal.xlm || 0).toFixed(2)} XLM. Open the Bell Wallet icon to Activate Quantum Vault (1-TX) or Swap!`;
  } catch (e) {
    st.textContent = `Friendbot failed: ${e.message || e}`;
    btn.disabled = false;
  }
});

// Download Encrypted .bellkey.json Backup
el("btn-ob-backup").addEventListener("click", async () => {
  if (!createdAccount) return;
  if (!chosenPasscode) {
    const st = el("ob-fb-status");
    if (st) {
      st.classList.remove("hidden");
      st.textContent = "Passcode cleared from memory — export backups anytime from Bell Wallet → Settings → Export Backup.";
    }
    return;
  }
  const bundle = await encryptPayload({ version: 4, schemaVersion: 4, accounts: [createdAccount], ...createdAccount }, chosenPasscode);
  chosenPasscode = "";
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  const tag = (createdAccount.walletId || createdAccount.ownerPub || "bell").slice(0, 6);
  a.href = URL.createObjectURL(blob);
  a.download = `bell-wallet-${tag}.bellkey.json`;
  a.click();
});

// Clear sensitive onboarding RAM before leaving
function clearOnboardingSecrets() {
  chosenPasscode = "";
  draftMnemonic = "";
  createdAccount = null;
}
window.addEventListener("pagehide", clearOnboardingSecrets);

// Open Extension / Close Tab actions on animated Welcome screen
el("btn-ob-open-ext")?.addEventListener("click", async () => {
  clearOnboardingSecrets();
  try {
    if (typeof chrome !== "undefined" && chrome.action && typeof chrome.action.openPopup === "function") {
      await chrome.action.openPopup();
      return;
    }
  } catch { /* Chrome requires active window / popup support; fallback below */ }
  const popupUrl = (typeof chrome !== "undefined" && chrome.runtime?.getURL)
    ? chrome.runtime.getURL("popup.html")
    : "popup.html";
  try {
    if (typeof chrome !== "undefined" && chrome.windows?.create) {
      await chrome.windows.create({ url: popupUrl, type: "popup", width: 400, height: 640, focused: true });
      window.close();
      return;
    }
  } catch { /* fallback to navigating current tab */ }
  window.location.href = popupUrl;
});

el("btn-ob-close")?.addEventListener("click", () => {
  clearOnboardingSecrets();
  try {
    window.close();
  } catch {}
  setTimeout(() => {
    const hint = el("ob-close-hint");
    if (hint) {
      hint.textContent = getExtLang() === "vi"
        ? "Bạn có thể đóng tab này và bấm biểu tượng Bell Wallet trên thanh công cụ Chrome."
        : "You can safely close this tab and click the Bell Wallet icon in your Chrome toolbar.";
      hint.classList.remove("hidden");
    }
  }, 150);
});

// Boot i18n (English Default)
const curLang = setExtLang(getExtLang());
document.querySelectorAll(".lang-btn").forEach((x) => x.classList.toggle("active", x.dataset.lang === curLang));
