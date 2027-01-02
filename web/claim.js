// Bell Legacy v4.7.0 - Standalone Heir Claim Portal (Zero CDN, Zero innerHTML, Zero native dialogs)
// Supports plaintext (bell-claimkit-v1 / bell-vault-claimkit-v1 / bell-wallet-claimkit-v2)
// and encrypted (bell-claimkit-enc-v1) .claimkit.json bundles for both Bell Wallet & Bell Vault.
import { WALLET_CONFIG } from "./config.js?v=4.7.0";
import { decryptClaimKit } from "./crypto-ux.js?v=4.7.0";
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
} from "./soroban-client.js?v=4.7.0";

const LANG_KEY = "bell_wallet_lang";
const ALLOWED_RPCS = new Set([
  "https://soroban-testnet.stellar.org",
  "https://mainnet.sorobanrpc.com",
  "https://rpc-futurenet.stellar.org",
]);
const RPC_BY_PASSPHRASE = {
  "Test SDF Network ; September 2015": "https://soroban-testnet.stellar.org",
  "Public Global Stellar Network ; September 2015": "https://mainnet.sorobanrpc.com",
  "Test SDF Future Network ; October 2022": "https://rpc-futurenet.stellar.org",
};
const EXPLORER_BY_PASSPHRASE = {
  "Test SDF Network ; September 2015": "https://stellar.expert/explorer/testnet",
  "Public Global Stellar Network ; September 2015": "https://stellar.expert/explorer/public",
  "Test SDF Future Network ; October 2022": "https://stellar.expert/explorer/futurenet",
};
function getExplorerBase() {
  return EXPLORER_BY_PASSPHRASE[state.networkPassphrase] || "https://stellar.expert/explorer/testnet";
}
const PHASES = ["Active", "Veto", "Claimable", "Streaming"];
const PHASE_CLAIMABLE = 2;
const PHASE_STREAMING = 3;
const enc = new TextEncoder();

const CK_I18N = {
  vi: {
    page_title: "Bell Legacy - Cổng Nhận Thừa Kế",
    ck_nav_home: "Trang chủ",
    ck_nav_docs: "Tài liệu",
    ck_nav_ext: "Extension",
    ck_ext_wait: "Chưa cài Extension",
    ck_ext_on: "Extension đã sẵn sàng",
    ck_eyebrow: "BELL LEGACY - CỔNG NHẬN THỪA KẾ",
    ck_h1: "Nhận tài sản thừa kế",
    ck_sub: "Thả file .claimkit.json, kết nối Bell Wallet Extension và xác minh bằng chứng Merkle trực tiếp trên hợp đồng Stellar. Mọi thao tác chạy ngay trong trình duyệt của bạn.",
    ck_st1: "Tải ClaimKit",
    ck_st2: "Kết nối Extension",
    ck_st3: "Xác minh & Nhận",
    ck_s1_h: "1. Tải ClaimKit (.claimkit.json)",
    ck_s1_chip: "OFFLINE",
    ck_s1_p: "Hỗ trợ gói thường và gói mã hóa mật khẩu (bell-claimkit-enc-v1). File không bao giờ rời khỏi thiết bị của bạn.",
    ck_drop_t: "Thả file .claimkit.json vào đây",
    ck_drop_s: "hoặc bấm để chọn tệp từ thiết bị",
    ck_pass_lbl: "Mật khẩu ClaimKit (AES-256-GCM)",
    ck_pass_ph: "Nhập mật khẩu (tối thiểu 6 ký tự)",
    ck_btn_decrypt: "Giải mã ClaimKit",
    ck_heir_sel_lbl: "Chọn người thừa kế",
    ck_s2_h: "2. Kết nối ví của bạn",
    ck_badge_notconn: "CHƯA KẾT NỐI",
    ck_badge_conn: "ĐÃ KẾT NỐI",
    ck_s2_p: "Kết nối Bell Wallet Extension để xác minh địa chỉ thừa kế và ký giao dịch an toàn không cần nhập khóa bí mật.",
    ck_ext_card_t: "Bell Wallet Extension",
    ck_ext_card_s: "Khuyên dùng: Kết nối & ký 1 chạm",
    ck_btn_ext: "Kết nối Extension",
    ck_btn_install: "Thêm vào Chrome",
    ck_adv_sk: "Tùy chọn khẩn cấp: Nhập khóa bí mật người thừa kế (S… chỉ giữ trong RAM)",
    ck_sk_lbl: "Khóa bí mật trực tiếp (S…, tự xóa khi đóng trang)",
    ck_sk_warn: "Không có khóa nào được lưu hay gửi tới máy chủ.",
    ck_s3_h: "3. Xác minh & nhận thừa kế",
    ck_lbl_vault: "Hợp đồng Vault",
    ck_lbl_proof: "Bằng chứng Merkle",
    ck_lbl_balances: "Số dư trong két",
    ck_lbl_share: "Phần của bạn",
    ck_vest_lbl: "Tiến độ giải ngân (Drip Vesting)",
    ck_yield_warn_t: "Đang có vốn trong Yield Pool",
    ck_yield_warn_p: "Thu hồi yield về két trước khi bấm nhận thừa kế.",
    ck_btn_unwind: "Thu hồi Yield Pool",
    ck_btn_claim: "Nhận thừa kế",
    ck_btn_drip: "Rút phần đã vest",
    ck_btn_ttl: "Gia hạn TTL (0 Gas)",
    ck_log_sum: "Nhật ký hoạt động & mã giao dịch",
  },
  en: {
    page_title: "Bell Legacy - Heir Claim Portal",
    ck_nav_home: "Homepage",
    ck_nav_docs: "Docs",
    ck_nav_ext: "Extension",
    ck_ext_wait: "No Extension",
    ck_ext_on: "Extension Ready",
    ck_eyebrow: "BELL LEGACY - HEIR CLAIM PORTAL",
    ck_h1: "Claim your inheritance",
    ck_sub: "Drop your .claimkit.json file, connect Bell Wallet Extension, and verify your Merkle proof directly against the Stellar contract. Everything runs locally in your browser.",
    ck_st1: "Load ClaimKit",
    ck_st2: "Connect Extension",
    ck_st3: "Verify & Claim",
    ck_s1_h: "1. Load ClaimKit (.claimkit.json)",
    ck_s1_chip: "OFFLINE",
    ck_s1_p: "Supports plaintext and passphrase-encrypted bundles (bell-claimkit-enc-v1). Your file never leaves this device.",
    ck_drop_t: "Drop .claimkit.json here",
    ck_drop_s: "or click to choose a file from your device",
    ck_pass_lbl: "ClaimKit Passphrase (AES-256-GCM)",
    ck_pass_ph: "Enter passphrase (min 6 chars)",
    ck_btn_decrypt: "Decrypt ClaimKit",
    ck_heir_sel_lbl: "Select Heir Entry",
    ck_s2_h: "2. Connect your wallet",
    ck_badge_notconn: "NOT CONNECTED",
    ck_badge_conn: "CONNECTED",
    ck_s2_p: "Connect Bell Wallet Extension to verify your heir address and sign transactions safely without typing private keys.",
    ck_ext_card_t: "Bell Wallet Extension",
    ck_ext_card_s: "Recommended: One-click address & signing",
    ck_btn_ext: "Connect Extension",
    ck_btn_install: "Add to Chrome",
    ck_adv_sk: "Emergency option: Use heir secret key (S…) in RAM only",
    ck_sk_lbl: "Direct Heir Secret (S…, cleared on page close)",
    ck_sk_warn: "No keys are stored or sent to any server.",
    ck_s3_h: "3. Verify & claim",
    ck_lbl_vault: "Vault Contract",
    ck_lbl_proof: "Merkle Proof",
    ck_lbl_balances: "Vault Balances",
    ck_lbl_share: "Your Share",
    ck_vest_lbl: "Vesting / Drip Progress",
    ck_yield_warn_t: "Yield Pool Funds Deployed",
    ck_yield_warn_p: "Unwind deployed yield back into the vault first before claiming.",
    ck_btn_unwind: "Unwind Yield Pool",
    ck_btn_claim: "Claim Inheritance",
    ck_btn_drip: "Withdraw Vested Drip",
    ck_btn_ttl: "Extend Heir TTL (0 Gas)",
    ck_log_sum: "Activity log & transaction hashes",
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
  document.querySelectorAll("[data-i18n-ph]").forEach((n) => {
    const v = dict[n.dataset.i18nPh];
    if (v) n.placeholder = v;
  });
  syncExtensionUi();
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
  const heirAddr = String(entry?.heir || "").trim();
  const shareBps = Number(entry?.share_bps ?? entry?.shareBps ?? 0);
  if (!/^G[A-Z2-7]{55}$/.test(heirAddr) || !Number.isInteger(shareBps) || shareBps < 1 || shareBps > 10_000) {
    throw new Error("ClaimKit entry requires a valid G… heir address and integer share_bps (1..10000)");
  }
  const sides = Number(entry.sides ?? 0);
  if (!Number.isInteger(sides) || sides < 0 || sides > 0xffffffff) {
    throw new Error("ClaimKit entry has invalid Merkle sides bitmask");
  }
  const siblings = Array.isArray(entry.siblings) ? entry.siblings : [];
  if (siblings.length > 32) {
    throw new Error("ClaimKit Merkle proof exceeds maximum tree depth (32)");
  }
  let node = await sha256(concatBytes(enc.encode("bell-heir-v1"), enc.encode(heirAddr), u32be(shareBps)));
  for (let i = 0; i < siblings.length; i += 1) {
    const sibHex = String(siblings[i] || "").trim();
    if (!/^[0-9a-f]{64}$/i.test(sibHex)) {
      throw new Error(`ClaimKit Merkle sibling #${i + 1} must be a 32-byte (64-hex) SHA-256 hash`);
    }
    const sib = fromHex(sibHex);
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
  const built = new sdk.TransactionBuilder(acc, { fee: "1000000", networkPassphrase: state.networkPassphrase });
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
    const signedXdr = typeof signedRes === "string"
      ? signedRes
      : (signedRes?.signedXdr || signedRes?.signedTxXdr || signedRes?.xdr || "");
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
      logLine(`✓ ${label} (${sent.hash.slice(0, 10)}…${sent.hash.slice(-6)}) | ${getExplorerBase()}/tx/${sent.hash}`);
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
  if (btnDrip) btnDrip.disabled = state.busy || !hasVault || !entry || !state.proofValid || !signerMatches || phase !== PHASE_STREAMING;
  if (btnTtl) btnTtl.disabled = state.busy || !hasVault || !entry;

  const note = el("ck-signer-note");
  if (note) {
    if (entry && signerPub) {
      note.textContent = signerMatches
        ? (state.lang === "vi" ? `Khóa khớp với người thừa kế ${entry.heir.slice(0, 8)}…${entry.heir.slice(-6)}` : `Signer matches heir ${entry.heir.slice(0, 8)}…${entry.heir.slice(-6)}`)
        : (state.lang === "vi" ? `Ví ${signerPub.slice(0, 8)}… không khớp người thừa kế ${entry.heir.slice(0, 8)}…` : `Signer ${signerPub.slice(0, 8)}… does NOT match heir ${entry.heir.slice(0, 8)}…`);
      note.className = signerMatches ? "ck-signer-status is-ok" : "ck-signer-status is-err";
    } else if (signerPub) {
      note.textContent = state.lang === "vi"
        ? `Đã kết nối ví ${signerPub.slice(0, 8)}…${signerPub.slice(-6)}`
        : `Connected wallet ${signerPub.slice(0, 8)}…${signerPub.slice(-6)}`;
      note.className = "ck-signer-status is-ok";
    } else {
      note.textContent = CK_I18N[state.lang].ck_sk_warn;
      note.className = "ck-signer-status";
    }
  }
  syncStepperUi();
  syncExtensionUi();
}

function syncStepperUi() {
  const s1Done = Boolean(state.kit);
  const s2Done = Boolean(currentSignerPub());
  const s3Done = Boolean(state.proofValid && s2Done);
  const setChip = (id, active, done) => {
    const node = el(id);
    if (!node) return;
    node.classList.toggle("is-active", Boolean(active && !done));
    node.classList.toggle("is-done", Boolean(done));
  };
  setChip("ck-st-1", !s1Done, s1Done);
  setChip("ck-st-2", s1Done && !s2Done, s2Done);
  setChip("ck-st-3", s1Done && s2Done, s3Done);
}

function syncExtensionUi() {
  const detected = Boolean(window.bellWallet?.isBellWallet);
  const connected = Boolean(state.extPubKey);
  const dict = CK_I18N[state.lang] || CK_I18N.en;
  const topPill = el("ck-ext-top-pill");
  const topTxt = el("ck-ext-top-txt");
  if (topPill && topTxt) {
    topPill.classList.toggle("is-online", detected || connected);
    topTxt.textContent = connected
      ? `${state.extPubKey.slice(0, 5)}…${state.extPubKey.slice(-4)}`
      : detected
        ? dict.ck_ext_on
        : dict.ck_ext_wait;
  }
  const extCard = el("ck-ext-card");
  const extTitle = el("ck-ext-title");
  const extSub = el("ck-ext-sub");
  const btnConn = el("btn-ck-connect-ext");
  const btnInst = el("btn-ck-install-ext");
  const badge = el("ck-signer-badge");
  if (extCard) extCard.classList.toggle("is-connected", connected || Boolean(state.heirSecretMem));
  if (badge) {
    const hasSigner = Boolean(currentSignerPub());
    badge.textContent = hasSigner ? dict.ck_badge_conn : dict.ck_badge_notconn;
    badge.className = hasSigner ? "ck-chip ok" : "ck-chip";
  }
  if (extTitle && extSub) {
    if (connected) {
      extTitle.textContent = state.lang === "vi" ? "Đã kết nối Bell Wallet" : "Bell Wallet Connected";
      extSub.textContent = `${state.extPubKey.slice(0, 10)}…${state.extPubKey.slice(-8)}`;
    } else if (detected) {
      extTitle.textContent = `Bell Wallet v${window.bellWallet.version || "4.6.0"}`;
      extSub.textContent = dict.ck_ext_card_s;
    } else {
      extTitle.textContent = dict.ck_ext_card_t;
      extSub.textContent = state.lang === "vi"
        ? "Chưa phát hiện Extension trên trình duyệt. Hãy tải .zip hoặc nhập khóa S… bên dưới."
        : "Extension not detected. Install the .zip or use the emergency secret key (S…) below.";
    }
  }
  if (btnConn) {
    btnConn.textContent = connected
      ? (state.lang === "vi" ? "Đổi ví" : "Switch Wallet")
      : dict.ck_btn_ext;
  }
  if (btnInst) btnInst.classList.toggle("hidden", detected || connected);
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
    shareEl.textContent = `${entry.label ? `${entry.label}: ` : ""}${(bps / 100).toFixed(2)}% (${bps} bps)`;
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
      phaseEl.className = st.frozen || st.duress ? "ck-chip frozen" : phaseIdx >= PHASE_CLAIMABLE ? "ck-chip ok" : "ck-chip shield";
    }
    if (balEl) {
      balEl.textContent = `XLM: ${fmtXlm(st.balance_xlm)}, USDC: ${fmtXlm(st.balance_primary ?? st.balance ?? 0)}, Yield: ${fmtXlm(st.yield_deployed ?? 0)}`;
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
    if (phaseEl) { phaseEl.textContent = "RPC ERR"; phaseEl.className = "ck-chip frozen"; }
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
  state.networkPassphrase = WALLET_CONFIG.networkPassphrase;
  state.rpcUrl = WALLET_CONFIG.rpc;
  if (kit.networkPassphrase) {
    const passCandidate = String(kit.networkPassphrase).trim();
    if (EXPLORER_BY_PASSPHRASE[passCandidate] && RPC_BY_PASSPHRASE[passCandidate]) {
      state.networkPassphrase = passCandidate;
      state.rpcUrl = RPC_BY_PASSPHRASE[passCandidate];
    } else {
      logLine("⚠ Ignored unknown networkPassphrase from ClaimKit.");
    }
  }
  if (kit.rpc) {
    const rpcCandidate = String(kit.rpc).trim().replace(/\/+$/, "");
    const pinnedRpc = RPC_BY_PASSPHRASE[state.networkPassphrase];
    if (ALLOWED_RPCS.has(rpcCandidate) && (!pinnedRpc || rpcCandidate === pinnedRpc)) {
      state.rpcUrl = rpcCandidate;
    } else {
      logLine(`⚠ Ignored untrusted or cross-network RPC endpoint from ClaimKit: ${rpcCandidate}`);
    }
  }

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
      opt.textContent = `${h.label || `Heir #${idx + 1}`} - ${String(h.heir || "").slice(0, 8)}… (${(bps / 100).toFixed(2)}%)`;
      sel.appendChild(opt);
    });
    selWrap.hidden = heirs.length <= 1;
  }
  if (el("ck-drop-title")) {
    el("ck-drop-title").textContent = state.lang === "vi"
      ? `✓ Đã nạp ${heirs.length} người thừa kế`
      : `✓ Loaded ${heirs.length} heir ${heirs.length === 1 ? "entry" : "entries"}`;
  }
  if (el("ck-drop-sub")) {
    el("ck-drop-sub").textContent = state.lang === "vi" ? "Bấm để đổi tệp .claimkit.json khác" : "Click to choose a different .claimkit.json file";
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
    throw new Error("Bell Wallet Extension not detected. Use the emergency heir secret (S…) below");
  }
  const acc = await window.bellWallet.requestAccess();
  const addr = String(acc?.address || acc?.publicKey || "").trim();
  if (!/^G[A-Z2-7]{55}$/.test(addr)) {
    throw new Error("Bell Wallet Extension did not return a valid Stellar account address.");
  }
  state.extPubKey = addr;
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
    await submitWithSigner([contract.call("yield_recall", scU32(ASSET_XLM), amtSc, sdk.xdr.ScVal.scvVoid())], "yield_recall(XLM unwind)");
  } catch (err) {
    if (!/yield_asset/i.test(String(err?.message || ""))) throw err;
    await submitWithSigner([contract.call("yield_recall", scU32(ASSET_PRIMARY), amtSc, sdk.xdr.ScVal.scvVoid())], "yield_recall(USDC unwind)");
  }
  toast("Yield pool unwound!");
}));

el("btn-ck-claim")?.addEventListener("click", () => runAction(async () => {
  const sdk = getSdk();
  const entry = activeEntry();
  if (!entry) throw new Error("Load a ClaimKit first");
  if (!state.proofValid) throw new Error("Merkle proof is not verified against on-chain root");
  if (currentSignerPub() !== entry.heir) throw new Error("Active wallet signer does not match selected heir address");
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
  if (!state.proofValid) throw new Error("Merkle proof is not verified against on-chain root");
  if (currentSignerPub() !== entry.heir) throw new Error("Active wallet signer does not match selected heir address");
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
window.addEventListener("bellWallet#initialized", () => { syncExtensionUi(); updateActionButtons(); });
const initParams = new URLSearchParams(location.search);
const paramVault = (initParams.get("vault") || "").trim();
if (/^C[A-Z2-7]{55}$/.test(paramVault)) {
  state.vaultId = paramVault;
  verifyAndRefresh();
}
updateActionButtons();
