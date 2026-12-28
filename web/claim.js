// Bell Legacy v4.5.1 — Standalone Heir Claim Portal (Zero CDN, Zero innerHTML, Zero native dialogs)
// Supports plaintext (bell-claimkit-v1 / bell-vault-claimkit-v1 / bell-wallet-claimkit-v2)
// and encrypted (bell-claimkit-enc-v1) .claimkit.json bundles for both Bell Wallet & Bell Vault.
import { WALLET_CONFIG } from "./config.js?v=4.5.1";
import { decryptClaimKit } from "./crypto-ux.js?v=4.5.1";
import {
  ASSET_PRIMARY,
  ASSET_XLM,
  concatBytes,
  fromHex,
  scAddr,
  scBytes,
  scU32,
  sha256,
  toHex,
  u32be,
} from "./soroban-client.js?v=4.5.1";

const LANG_KEY = "bell_wallet_lang";
const EXPERT_BASE = "https://stellar.expert/explorer/testnet";
const PHASES = ["Active", "Veto", "Claimable", "Streaming"];
const PHASE_CLAIMABLE = 2;
const PHASE_STREAMING = 3;
const enc = new TextEncoder();

const CK_I18N = {
  vi: {
    page_title: "Bell Legacy — Cổng Nhận Thừa Kế",
    ck_nav_home: "Trang chủ",
    ck_nav_app: "Web App",
    ck_badge: "CỔNG THỪA KẾ",
    ck_eyebrow: "BELL LEGACY · KHÔI PHỤC MERKLE KHÔNG CẦN NIỀM TIN",
    ck_h1: "Cổng Nhận Thừa Kế",
    ck_sub: "Tải file .claimkit.json (thường hoặc mã hóa bằng mật khẩu) để kiểm chứng bằng chứng Merkle trực tiếp trên Stellar, thu hồi yield nếu cần và nhận thừa kế.",
    ck_back_app: "Mở Wallet App",
    ck_s1_h: "1 · Tải ClaimKit (.claimkit.json)",
    ck_s1_chip: "OFFLINE",
    ck_s1_p: "Hỗ trợ Bell Wallet v2, Bell Vault v1 và gói mã hóa bell-claimkit-enc-v1. File không bao giờ rời khỏi trình duyệt.",
    ck_drop_t: "Thả file .claimkit.json vào đây",
    ck_drop_s: "hoặc bấm để chọn tệp từ thiết bị",
    ck_pass_lbl: "Mật khẩu ClaimKit (AES-256-GCM · KDF v2)",
    ck_btn_decrypt: "Giải mã ClaimKit",
    ck_heir_sel_lbl: "Chọn người thừa kế",
    ck_s2_h: "2 · Xác minh bằng chứng & Hợp đồng",
    ck_lbl_vault: "Hợp đồng Vault / Wallet",
    ck_lbl_proof: "Trạng thái bằng chứng Merkle",
    ck_lbl_balances: "Số dư trong két",
    ck_lbl_share: "Phần thừa kế của bạn",
    ck_vest_lbl: "Tiến độ giải ngân (Drip Vesting)",
    ck_s3_h: "3 · Kết nối khóa người thừa kế",
    ck_s3_p: "Kết nối qua Bell Wallet Extension, hoặc nhập trực tiếp secret key (S…) của người thừa kế trong bộ nhớ tạm. Khóa không bao giờ được lưu hay gửi đi.",
    ck_btn_ext: "Kết nối Bell Wallet Extension",
    ck_sk_lbl: "Khóa bí mật người thừa kế (S… — chỉ giữ trong RAM)",
    ck_sk_warn: "Tự động xóa khi đóng hoặc tải lại trang.",
    ck_s4_h: "4 · Thực thi khôi phục",
    ck_s4_p: "Nếu vẫn còn vốn trong Yield Pool khi sang giai đoạn Claimable, hãy thu hồi yield trước khi nhận thừa kế.",
    ck_yield_warn_t: "Đang có vốn trong Yield Pool",
    ck_yield_warn_p: "Hãy thu hồi yield về két trước (hàm permissionless).",
    ck_btn_unwind: "1. Thu hồi Yield Pool",
    ck_btn_claim: "Nhận thừa kế (claim)",
    ck_btn_drip: "Rút phần đã vest (drip)",
    ck_btn_ttl: "Gia hạn TTL (0 Gas)",
  },
  en: {
    page_title: "Bell Legacy — Heir Claim Portal",
    ck_nav_home: "Homepage",
    ck_nav_app: "Web App",
    ck_badge: "HEIR CLAIM PORTAL",
    ck_eyebrow: "BELL LEGACY · ZERO-TRUST MERKLE RECOVERY",
    ck_h1: "Heir Claim Portal",
    ck_sub: "Load a plaintext or passphrase-encrypted .claimkit.json to verify your Merkle proof against the live Stellar contract, unwind deployed yield if needed, and claim your inheritance.",
    ck_back_app: "Open Wallet App",
    ck_s1_h: "1 · Load ClaimKit (.claimkit.json)",
    ck_s1_chip: "OFFLINE",
    ck_s1_p: "Supports Bell Wallet v2, Bell Vault v1, and passphrase-encrypted bell-claimkit-enc-v1 bundles. Files never leave your browser.",
    ck_drop_t: "Drop .claimkit.json here",
    ck_drop_s: "or click to choose a file from your device",
    ck_pass_lbl: "ClaimKit Passphrase (AES-256-GCM · KDF v2)",
    ck_btn_decrypt: "Decrypt ClaimKit",
    ck_heir_sel_lbl: "Select Heir Entry",
    ck_s2_h: "2 · Live Proof & Contract Status",
    ck_lbl_vault: "Vault / Wallet Contract",
    ck_lbl_proof: "Merkle Proof Status",
    ck_lbl_balances: "Vault Balances",
    ck_lbl_share: "Your Heir Share",
    ck_vest_lbl: "Vesting / Drip Progress",
    ck_s3_h: "3 · Connect Heir Signer",
    ck_s3_p: "Connect via Bell Wallet Extension, or enter the heir's Stellar secret key (S…) directly in transient browser memory. Keys are never stored or transmitted.",
    ck_btn_ext: "Connect Bell Wallet Extension",
    ck_sk_lbl: "Emergency Direct Heir Secret (S… — memory only)",
    ck_sk_warn: "Cleared automatically when you close or reload this page.",
    ck_s4_h: "4 · Execute Recovery Actions",
    ck_s4_p: "If deployed yield is still active when the contract enters Claimable phase, unwind it first before claiming.",
    ck_yield_warn_t: "Yield Pool Funds Deployed",
    ck_yield_warn_p: "Unwind deployed yield back into the vault first (permissionless recall).",
    ck_btn_unwind: "1. Unwind Yield Pool",
    ck_btn_claim: "Claim Inheritance",
    ck_btn_drip: "Withdraw Vested Drip",
    ck_btn_ttl: "Extend Heir TTL (0 Gas)",
  },
};

const API_BASE =
  (typeof window !== "undefined" && (
    (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) ||
    location.protocol === "chrome-extension:" ||
    location.protocol === "capacitor:"
  ))
    ? "https://bell.astroteam.site"
    : "";

const state = {
  lang: (typeof localStorage !== "undefined" && localStorage.getItem(LANG_KEY) === "vi") ? "vi" : "en",
  rawEncBundle: null,
  kit: null,
  vaultId: "",
  rpcUrl: WALLET_CONFIG.rpc,
  networkPassphrase: WALLET_CONFIG.networkPassphrase,
  selectedIdx: 0,
  proofValid: false,
  computedRoot: "",
  onChainRoot: "",
  status: null,
  heirRecord: null,
  extPubKey: "",
  heirSecretMem: "",
  busy: false,
};

const el = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let toastTimer = null;

function toast(msg) {
  const t = el("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

function logLine(msg) {
  const box = el("ck-log");
  if (!box) return;
  const stamp = new Date().toLocaleTimeString();
  const prev = box.textContent ? `${box.textContent}\n` : "";
  box.textContent = `${prev}[${stamp}] ${msg}`.slice(-5000);
  box.scrollTop = box.scrollHeight;
}

function getSdk() {
  const sdk = globalThis.StellarSdk;
  if (!sdk?.rpc?.Server) throw new Error("Local Stellar SDK missing.");
  return sdk;
}

function fmtXlm(raw) {
  const n = BigInt(raw ?? 0);
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const w = abs / 10_000000n;
  const f = (abs % 10_000000n).toString().padStart(7, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${w}${f ? `.${f}` : ""}`;
}

function applyLanguage(lang) {
  state.lang = lang === "vi" ? "vi" : "en";
  try { localStorage.setItem(LANG_KEY, state.lang); } catch {}
  document.documentElement.lang = state.lang;
  const dict = CK_I18N[state.lang];
  if (dict.page_title) document.title = dict.page_title;
  document.querySelectorAll(".lang-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.lang === state.lang);
  });
  document.querySelectorAll("[data-i18n]").forEach((n) => {
    const v = dict[n.dataset.i18n];
    if (v) n.textContent = v;
  });
}

function activeEntry() {
  const heirs = Array.isArray(state.kit?.heirs) ? state.kit.heirs : [];
  return heirs[state.selectedIdx] || heirs[0] || null;
}

function currentSignerPub() {
  if (state.heirSecretMem) {
    try { return getSdk().Keypair.fromSecret(state.heirSecretMem).publicKey(); } catch { return ""; }
  }
  return state.extPubKey || "";
}

async function computeProofRoot(entry) {
  if (!entry || !entry.heir || !entry.share_bps) {
    throw new Error("ClaimKit entry missing heir address or share_bps");
  }
  const shareBps = Number(entry.share_bps ?? entry.shareBps ?? 0);
  const sides = Number(entry.sides ?? 0);
  const siblings = Array.isArray(entry.siblings) ? entry.siblings : [];
  let node = await sha256(concatBytes(enc.encode("bell-heir-v1"), enc.encode(String(entry.heir).trim()), u32be(shareBps)));
  for (let i = 0; i < siblings.length; i += 1) {
    const sib = fromHex(siblings[i]);
    const isRight = ((sides >>> i) & 1) === 1;
    node = await sha256(concatBytes(enc.encode("bell-node-v1"), isRight ? sib : node, isRight ? node : sib));
  }
  return toHex(node);
}

async function simRead(contractId, method, args = []) {
  const sdk = getSdk();
  const server = new sdk.rpc.Server(state.rpcUrl);
  const dummy = new sdk.Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
  const tx = new sdk.TransactionBuilder(dummy, { fee: "100000", networkPassphrase: state.networkPassphrase })
    .addOperation(new sdk.Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (sdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error || `${method}() simulation failed`);
  return sdk.scValToNative(sim.result.retval);
}

async function submitWithSigner(ops, label) {
  const sdk = getSdk();
  const server = new sdk.rpc.Server(state.rpcUrl);
  const pub = currentSignerPub();
  if (!pub) throw new Error("Connect Bell Wallet Extension or enter heir secret (S…) first");
  const acc = await server.getAccount(pub);
  const built = new sdk.TransactionBuilder(acc, { fee: "25000000", networkPassphrase: state.networkPassphrase });
  for (const op of ops) built.addOperation(op);
  const tx = built.setTimeout(180).build();
  const sim = await server.simulateTransaction(tx);
  if (sdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error || `${label} simulation reverted`);
  const assembled = sdk.rpc.assembleTransaction(tx, sim).build();

  let signedTx = assembled;
  if (state.heirSecretMem) {
    const kp = sdk.Keypair.fromSecret(state.heirSecretMem);
    assembled.sign(kp);
  } else if (window.bellWallet?.isBellWallet && typeof window.bellWallet.signTransaction === "function") {
    const signedRes = await window.bellWallet.signTransaction(assembled.toXDR(), {
      networkPassphrase: state.networkPassphrase,
      accountToSign: pub,
    });
    const signedXdr = typeof signedRes === "string" ? signedRes : (signedRes?.signedTxXdr || signedRes?.xdr || "");
    if (!signedXdr) throw new Error("Extension did not return signed transaction XDR");
    signedTx = sdk.TransactionBuilder.fromXDR(signedXdr, state.networkPassphrase);
  } else {
    throw new Error("No active signer available");
  }

  let sent = await server.sendTransaction(signedTx);
  for (let i = 0; i < 4 && sent.status === "TRY_AGAIN_LATER"; i += 1) {
    await sleep(1200);
    sent = await server.sendTransaction(signedTx);
  }
  if (sent.status === "ERROR" || sent.status === "DUPLICATE") throw new Error(`RPC error: ${sent.status}`);
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") {
      logLine(`✓ ${label} (${sent.hash.slice(0, 10)}…${sent.hash.slice(-6)}) · ${EXPERT_BASE}/tx/${sent.hash}`);
      return got;
    }
    if (got.status === "FAILED") throw new Error(`Transaction failed on-chain (${sent.hash})`);
  }
  throw new Error(`Timeout waiting for ${sent.hash}`);
}

function updateActionButtons() {
  const entry = activeEntry();
  const st = state.status;
  const phase = st ? Number(st.phase ?? 0) : -1;
  const yieldDeployed = st ? BigInt(st.yield_deployed ?? 0) : 0n;
  const hasVault = /^C[A-Z2-7]{55}$/.test(state.vaultId);
  const signerPub = currentSignerPub();
  const signerMatches = Boolean(entry && signerPub && signerPub === entry.heir);

  const btnUnwind = el("btn-ck-unwind-yield");
  const btnClaim = el("btn-ck-claim");
  const btnDrip = el("btn-ck-withdraw-drip");
  const btnTtl = el("btn-ck-extend-ttl");

  const needUnwind = Boolean(hasVault && phase === PHASE_CLAIMABLE && yieldDeployed > 0n);
  el("ck-yield-warn")?.classList.toggle("hidden", !needUnwind);

  if (btnUnwind) btnUnwind.disabled = state.busy || !needUnwind || !signerPub;
  if (btnClaim) btnClaim.disabled = state.busy || !hasVault || !entry || !state.proofValid || !signerMatches || !(phase === PHASE_CLAIMABLE || phase === PHASE_STREAMING);
  if (btnDrip) btnDrip.disabled = state.busy || !hasVault || !entry || !signerMatches || phase !== PHASE_STREAMING;
  if (btnTtl) btnTtl.disabled = state.busy || !hasVault || !entry;

  const note = el("ck-signer-note");
  if (note && entry && signerPub) {
    note.textContent = signerMatches
      ? `Signer matches heir ${entry.heir.slice(0, 8)}…${entry.heir.slice(-6)}`
      : `Signer ${signerPub.slice(0, 8)}… does NOT match heir ${entry.heir.slice(0, 8)}…`;
    note.className = signerMatches ? "muted sub-note is-ok" : "muted sub-note is-err";
  }
}

function normalizeHeirState(rec) {
  if (!rec || typeof rec !== "object") return { sharePrimary: 0n, paidPrimary: 0n, shareXlm: 0n, paidXlm: 0n, claimedAt: 0 };
  // Cross-repo normalization: Bell Wallet uses share_primary/paid_primary; Bell Vault uses share_amount/paid
  const sharePrimary = BigInt(rec.share_primary ?? rec.share_amount ?? 0);
  const paidPrimary = BigInt(rec.paid_primary ?? rec.paid ?? 0);
  const shareXlm = BigInt(rec.share_xlm ?? 0);
  const paidXlm = BigInt(rec.paid_xlm ?? 0);
  const claimedAt = Number(rec.claim_ledger ?? rec.claimed_at ?? rec.claimedAt ?? 0);
  return { sharePrimary, paidPrimary, shareXlm, paidXlm, claimedAt };
}

function renderVesting(st, rec) {
  const bar = el("ck-vested-bar");
  const txt = el("ck-vested-txt");
  if (!bar || !txt) return;
  const h = normalizeHeirState(rec);
  const totalShare = h.sharePrimary + h.shareXlm;
  const totalPaid = h.paidPrimary + h.paidXlm;
  if (totalShare <= 0n) {
    bar.style.width = "0%";
    txt.textContent = "Not claimed yet";
    return;
  }
  const drip = BigInt(st?.drip ?? st?.drip_ledgers ?? 0);
  const now = BigInt(st?.ledger ?? 0);
  const start = BigInt(h.claimedAt || st?.claim_start || now);
  const elapsed = now > start ? now - start : 0n;
  const vested = (drip > 0n && elapsed < drip) ? (totalShare * elapsed) / drip : totalShare;
  const pct = Math.min(100, Number((totalPaid * 100n) / totalShare));
  const vestedPct = Math.min(100, Number((vested * 100n) / totalShare));
  bar.style.width = `${Math.max(pct, vestedPct)}%`;
  txt.textContent = `${fmtXlm(totalPaid)} / ${fmtXlm(totalShare)} paid (${vestedPct}% vested)`;
}

async function verifyAndRefresh() {
  const entry = activeEntry();
  const vaultEl = el("ck-vault-id");
  const phaseEl = el("ck-phase-badge");
  const proofEl = el("ck-proof-status");
  const balEl = el("ck-balances");
  const shareEl = el("ck-heir-share");

  if (vaultEl) vaultEl.textContent = state.vaultId ? `${state.vaultId.slice(0, 8)}…${state.vaultId.slice(-6)}` : "—";
  if (entry && shareEl) {
    const bps = Number(entry.share_bps ?? entry.shareBps ?? 0);
    shareEl.textContent = `${entry.label ? `${entry.label} · ` : ""}${(bps / 100).toFixed(2)}% (${bps} bps)`;
  }

  state.proofValid = false;
  state.computedRoot = "";
  if (entry) {
    try {
      state.computedRoot = await computeProofRoot(entry);
    } catch (err) {
      if (proofEl) {
        proofEl.textContent = `INVALID (${err.message})`;
        proofEl.className = "mono is-err";
      }
      logLine(`✗ Proof compute error: ${err.message}`);
      updateActionButtons();
      return;
    }
  }

  if (!/^C[A-Z2-7]{55}$/.test(state.vaultId)) {
    if (proofEl) {
      proofEl.textContent = "Enter / load a valid C… contract ID";
      proofEl.className = "mono is-warn";
    }
    updateActionButtons();
    return;
  }

  try {
    const st = await simRead(state.vaultId, "status");
    state.status = st;
    const phaseIdx = Number(st.phase ?? 0);
    const phaseName = PHASES[phaseIdx] || `Phase ${phaseIdx}`;
    if (phaseEl) {
      phaseEl.textContent = st.duress ? "DURESS" : st.frozen ? "FROZEN" : phaseName;
      phaseEl.className = st.frozen || st.duress ? "badge frozen" : phaseIdx >= PHASE_CLAIMABLE ? "badge ok" : "badge shield";
    }
    if (balEl) {
      balEl.textContent = `XLM: ${fmtXlm(st.balance_xlm)} · USDC: ${fmtXlm(st.balance_primary ?? st.balance ?? 0)} · Yield: ${fmtXlm(st.yield_deployed ?? 0)}`;
    }

    const onChainRoot = st.heir_root ? toHex(new Uint8Array(st.heir_root)) : "";
    state.onChainRoot = onChainRoot;
    const kitRoot = String(state.kit?.root || "").toLowerCase();
    if (entry && onChainRoot) {
      const ok = state.computedRoot === onChainRoot && (!kitRoot || kitRoot === onChainRoot);
      state.proofValid = ok;
      if (proofEl) {
        proofEl.textContent = ok
          ? `VERIFIED (${onChainRoot.slice(0, 10)}…)`
          : `MISMATCH (proof ${state.computedRoot.slice(0, 8)}… ≠ chain ${onChainRoot.slice(0, 8)}…)`;
        proofEl.className = ok ? "mono is-ok" : "mono is-err";
      }
      logLine(ok ? `✓ Merkle proof verified against on-chain root ${onChainRoot.slice(0, 12)}…` : "✗ Merkle proof does NOT match on-chain heir_root!");
    } else if (proofEl) {
      proofEl.textContent = onChainRoot ? `Root on-chain: ${onChainRoot.slice(0, 10)}…` : "No heir_root committed on-chain";
      proofEl.className = "mono is-warn";
    }

    if (entry?.heir) {
      try {
        state.heirRecord = await simRead(state.vaultId, "heir", [scAddr(entry.heir)]);
      } catch {
        state.heirRecord = null;
      }
      renderVesting(st, state.heirRecord);
    }
  } catch (err) {
    logLine(`✗ RPC status() error: ${err.message}`);
    if (phaseEl) { phaseEl.textContent = "RPC ERR"; phaseEl.className = "badge frozen"; }
  }
  updateActionButtons();
}

function populateKit(kit) {
  state.kit = kit;
  state.rawEncBundle = null;
  el("ck-pass-wrap")?.classList.add("hidden");

  const params = new URLSearchParams(location.search);
  const queryVault = params.get("vault") || "";
  state.vaultId = String(kit.walletId || kit.vaultId || queryVault || WALLET_CONFIG.walletId || "").trim();
  if (kit.rpc) state.rpcUrl = kit.rpc;
  if (kit.networkPassphrase) state.networkPassphrase = kit.networkPassphrase;

  const heirs = Array.isArray(kit.heirs) ? kit.heirs : [];
  state.selectedIdx = 0;
  const selWrap = el("ck-heir-select-wrap");
  const sel = el("ck-heir-select");
  if (sel && selWrap) {
    sel.replaceChildren();
    heirs.forEach((h, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      const bps = Number(h.share_bps ?? h.shareBps ?? 0);
      opt.textContent = `${h.label || `Heir #${idx + 1}`} — ${String(h.heir || "").slice(0, 8)}… (${(bps / 100).toFixed(2)}%)`;
      sel.appendChild(opt);
    });
    selWrap.hidden = heirs.length <= 1;
  }
  logLine(`Loaded ClaimKit (${kit.format || "v1"}) with ${heirs.length} heir entry(ies).`);
  verifyAndRefresh();
}

async function handleKitText(rawText, fileName = "claimkit.json") {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(`${fileName} is not valid JSON`);
  }
  if (!parsed || typeof parsed !== "object") throw new Error("Invalid ClaimKit payload");

  if (parsed.format === "bell-claimkit-enc-v1") {
    state.rawEncBundle = parsed;
    state.kit = null;
    state.vaultId = String(parsed.walletId || "").trim();
    el("ck-vault-id").textContent = state.vaultId ? `${state.vaultId.slice(0, 8)}…${state.vaultId.slice(-6)}` : "—";
    el("ck-pass-wrap")?.classList.remove("hidden");
    el("ck-pass-in")?.focus();
    logLine(`Encrypted ClaimKit detected (${fileName}). Enter passphrase to decrypt locally.`);
    toast("Enter ClaimKit passphrase to decrypt");
    updateActionButtons();
    return;
  }

  const supported = ["bell-claimkit-v1", "bell-vault-claimkit-v1", "bell-wallet-claimkit-v2"];
  if (parsed.format && !supported.includes(parsed.format)) {
    throw new Error(`Unsupported ClaimKit format: ${parsed.format}`);
  }
  if (!Array.isArray(parsed.heirs) || !parsed.heirs.length) {
    throw new Error("ClaimKit contains no heir entries");
  }
  populateKit(parsed);
}

async function runAction(fn) {
  if (state.busy) return;
  state.busy = true;
  updateActionButtons();
  try {
    await fn();
    await verifyAndRefresh();
  } catch (err) {
    logLine(`✗ ${err.message || String(err)}`);
    toast(err.message || "Action failed");
  } finally {
    state.busy = false;
    updateActionButtons();
  }
}

// Event bindings
document.querySelectorAll(".lang-btn").forEach((b) => {
  b.addEventListener("click", () => applyLanguage(b.dataset.lang));
});

const dropzone = el("ck-dropzone");
const fileIn = el("ck-file-in");
dropzone?.addEventListener("click", () => fileIn?.click());
dropzone?.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileIn?.click(); } });
dropzone?.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("is-drag"); });
dropzone?.addEventListener("dragleave", () => dropzone.classList.remove("is-drag"));
dropzone?.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropzone.classList.remove("is-drag");
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  try { await handleKitText(await file.text(), file.name); } catch (err) { logLine(`✗ ${err.message}`); toast(err.message); }
});
fileIn?.addEventListener("change", async () => {
  const file = fileIn.files?.[0];
  fileIn.value = "";
  if (!file) return;
  try { await handleKitText(await file.text(), file.name); } catch (err) { logLine(`✗ ${err.message}`); toast(err.message); }
});

el("btn-ck-decrypt")?.addEventListener("click", async () => {
  if (!state.rawEncBundle) return;
  const pass = el("ck-pass-in")?.value || "";
  try {
    const inner = await decryptClaimKit(state.rawEncBundle, pass);
    if (el("ck-pass-in")) el("ck-pass-in").value = "";
    populateKit(inner);
    toast("ClaimKit decrypted locally!");
  } catch (err) {
    logLine(`✗ Decrypt failed: ${err.message}`);
    toast(err.message || "Wrong passphrase or tampered bundle");
  }
});

el("ck-heir-select")?.addEventListener("change", (e) => {
  state.selectedIdx = Number(e.target.value || 0);
  verifyAndRefresh();
});

el("btn-ck-connect-ext")?.addEventListener("click", () => runAction(async () => {
  if (!window.bellWallet?.isBellWallet) {
    throw new Error("Bell Wallet Extension not detected — use emergency heir secret (S…) below");
  }
  const acc = await window.bellWallet.requestAccess();
  state.extPubKey = String(acc?.publicKey || "").trim();
  state.heirSecretMem = "";
  if (el("ck-heir-sk")) el("ck-heir-sk").value = "";
  logLine(`Connected Bell Wallet Extension: ${state.extPubKey.slice(0, 8)}…${state.extPubKey.slice(-6)}`);
  toast("Extension connected!");
}));

el("ck-heir-sk")?.addEventListener("input", (e) => {
  const v = String(e.target.value || "").trim();
  if (/^S[A-Z2-7]{55}$/.test(v)) {
    state.heirSecretMem = v;
    state.extPubKey = "";
  } else {
    state.heirSecretMem = "";
  }
  updateActionButtons();
});

el("btn-ck-unwind-yield")?.addEventListener("click", () => runAction(async () => {
  const sdk = getSdk();
  const amt = BigInt(state.status?.yield_deployed ?? 0);
  if (amt <= 0n) throw new Error("No yield deployed");
  const contract = new sdk.Contract(state.vaultId);
  const amtSc = sdk.xdr.ScVal.scvI128(new sdk.xdr.Int128Parts({
    hi: sdk.xdr.Int64.fromString((amt >> 64n).toString()),
    lo: sdk.xdr.Uint64.fromString((amt & ((1n << 64n) - 1n)).toString()),
  }));
  try {
    await submitWithSigner([contract.call("yield_recall", scU32(ASSET_XLM), amtSc)], "yield_recall(XLM unwind)");
  } catch (err) {
    if (!/yield_asset/i.test(String(err?.message || ""))) throw err;
    await submitWithSigner([contract.call("yield_recall", scU32(ASSET_PRIMARY), amtSc)], "yield_recall(USDC unwind)");
  }
  toast("Yield pool unwound!");
}));

el("btn-ck-claim")?.addEventListener("click", () => runAction(async () => {
  const sdk = getSdk();
  const entry = activeEntry();
  if (!entry) throw new Error("Load a ClaimKit first");
  if (!state.proofValid) throw new Error("Merkle proof is not verified against on-chain root");
  const contract = new sdk.Contract(state.vaultId);
  const siblingsSc = sdk.xdr.ScVal.scvVec((entry.siblings || []).map((hex) => scBytes(fromHex(hex))));
  await submitWithSigner([
    contract.call(
      "claim",
      scAddr(entry.heir),
      scU32(Number(entry.share_bps ?? entry.shareBps ?? 0)),
      siblingsSc,
      scU32(Number(entry.sides ?? 0)),
    ),
  ], "claim(inheritance)");
  toast("Inheritance claimed!");
}));

el("btn-ck-withdraw-drip")?.addEventListener("click", () => runAction(async () => {
  const sdk = getSdk();
  const entry = activeEntry();
  if (!entry) throw new Error("Load a ClaimKit first");
  const contract = new sdk.Contract(state.vaultId);
  await submitWithSigner([contract.call("withdraw_drip", scAddr(entry.heir))], "withdraw_drip()");
  toast("Vested drip withdrawn!");
}));

el("btn-ck-extend-ttl")?.addEventListener("click", () => runAction(async () => {
  const entry = activeEntry();
  if (!entry || !state.vaultId) throw new Error("Load a ClaimKit first");
  const res = await fetch(`${API_BASE}/api/sponsor/extend`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ vaultId: state.vaultId, heir: entry.heir }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Gasless TTL sponsor unavailable (HTTP ${res.status})`);
  }
  logLine(`✓ Extended heir storage TTL (0 gas): ${data.hash || "ok"}`);
  toast("Heir TTL extended!");
}));

// Wipe sensitive transient heir secret on unload
function wipeTransientSecrets() {
  state.heirSecretMem = "";
  if (el("ck-heir-sk")) el("ck-heir-sk").value = "";
}
window.addEventListener("pagehide", wipeTransientSecrets);
window.addEventListener("beforeunload", wipeTransientSecrets);

// Boot
applyLanguage(state.lang);
const initParams = new URLSearchParams(location.search);
const paramVault = (initParams.get("vault") || "").trim();
if (/^C[A-Z2-7]{55}$/.test(paramVault)) {
  state.vaultId = paramVault;
  verifyAndRefresh();
}
updateActionButtons();
