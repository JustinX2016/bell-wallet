// Bell 402 Paywall Studio - zero inline script, zero innerHTML, full EN/VI parity.

const API_BASE =
  window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost"
    ? (window.location.port === "8790" ? "/402" : "http://127.0.0.1:8790/402")
    : "/402";

const I18N = {
  en: {
    nav_plugins: "Plugins", nav_scanner: "Scanner", nav_x402: "x402", nav_claim: "Claim", nav_cold: "Cold Signer", nav_docs: "Docs", nav_cta: "Download Extension",
    sub_sandbox: "x402 Sandbox", sub_paywall: "Paywall Studio", sub_market: "AI Tool Marketplace",
    pw_eyebrow: "BELL 402 GATEWAY (x402 V2)",
    pw_h1: "Paywall-as-a-Service on Stellar",
    pw_lead: "Wrap any HTTPS API, link, or encrypted note behind HTTP 402. Humans pay with Bell Wallet Extension; AI agents pay automatically over PAYMENT-REQUIRED headers.",
    st_gw: "Gateway Status", st_links: "Active Paywalls", st_txs: "Redeemed 402 TXs",
    pw_create_h: "Create a Paid 402 Link",
    pw_create_p: "Target URLs and secret notes are encrypted at rest. SSRF guards block private IPs automatically. Testnet links can be created immediately; Mainnet requires Ed25519 signature auth.",
    lbl_title: "Title", lbl_slug: "Custom Slug (optional)", lbl_desc: "Description", lbl_kind: "Resource Type", lbl_ttl: "Access Pass Duration",
    lbl_secret: "Secret Content (unlocked after payment)", lbl_url: "Upstream HTTPS URL", lbl_price: "Price", lbl_asset: "Asset",
    lbl_net: "Network", lbl_payto: "Recipient Address (G... or C...)", lbl_split: "Optional Money-Pipes Split Contract (C...)",
    btn_create: "Create 402 Paywall Link", btn_connect: "Fill from Bell Wallet", btn_refresh: "Refresh",
    pw_dir_h: "Active Paywall Directory",
    pw_dir_p: "Open any link in the browser for the Bell Wallet Checkout screen, or call it from an AI agent with Accept: application/json.",
    pw_demo_h: "3 Live Paid Demo APIs (Testnet x402 V2)",
    pw_demo_p: "Probe real HTTP 402 V2 endpoints hosted on Bell 402 Gateway to inspect PAYMENT-REQUIRED headers and pricing.",
  },
  vi: {
    nav_plugins: "Plugin Store", nav_scanner: "Quét ví", nav_x402: "x402", nav_claim: "Thừa kế", nav_cold: "Cold Signer", nav_docs: "Tài liệu", nav_cta: "Tải Extension",
    sub_sandbox: "Sandbox x402", sub_paywall: "Paywall Studio", sub_market: "Chợ Tool AI",
    pw_eyebrow: "BELL 402 GATEWAY (x402 V2)",
    pw_h1: "Tạo Link Thu Tiền HTTP 402 Trên Stellar",
    pw_lead: "Biến mọi HTTPS API, đường link hoặc ghi chú mã hóa thành link thu phí HTTP 402. Người dùng trả bằng Bell Wallet Extension; AI agent tự trả qua header PAYMENT-REQUIRED.",
    st_gw: "Trạng thái Gateway", st_links: "Paywall đang mở", st_txs: "Giao dịch 402 đã mở khóa",
    pw_create_h: "Tạo Link 402 Mới",
    pw_create_p: "URL gốc và nội dung bí mật được mã hóa AES-256-GCM. Hệ thống tự chặn SSRF. Testnet tạo được ngay; Mainnet yêu cầu chữ ký Ed25519.",
    lbl_title: "Tiêu đề", lbl_slug: "Slug tùy chỉnh (tuỳ chọn)", lbl_desc: "Mô tả ngắn", lbl_kind: "Loại tài nguyên", lbl_ttl: "Thời hạn vé truy cập",
    lbl_secret: "Nội dung bí mật (mở sau khi trả tiền)", lbl_url: "URL HTTPS gốc", lbl_price: "Giá", lbl_asset: "Tài sản",
    lbl_net: "Mạng", lbl_payto: "Địa chỉ nhận (G... hoặc C...)", lbl_split: "Hợp đồng chia doanh thu Money-Pipes (tuỳ chọn)",
    btn_create: "Tạo Link 402", btn_connect: "Lấy địa chỉ từ Bell Wallet", btn_refresh: "Tải lại",
    pw_dir_h: "Danh sách Paywall đang hoạt động",
    pw_dir_p: "Mở link trên trình duyệt để xem trang thanh toán Bell Wallet, hoặc gọi bằng AI agent với Accept: application/json.",
    pw_demo_h: "3 Paid API Mẫu Đang Chạy Thật (Testnet x402 V2)",
    pw_demo_p: "Kiểm tra trực tiếp header PAYMENT-REQUIRED và mức giá từ Bell 402 Gateway.",
  },
};

const el = (id) => document.getElementById(id);
let lang = "en";

function mk(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function applyLang(next) {
  lang = next === "vi" ? "vi" : "en";
  document.documentElement.lang = lang;
  const dict = I18N[lang];
  document.querySelectorAll("[data-i18n]").forEach((n) => {
    const k = n.getAttribute("data-i18n");
    if (k && dict[k]) n.textContent = dict[k];
  });
  document.querySelectorAll(".lang-btn").forEach((b) => b.classList.toggle("active", b.dataset.lang === lang));
  try { localStorage.setItem("bell_wallet_lang", lang); } catch {}
}

function setStatus(msg, cls = "") {
  const n = el("pw-create-status");
  if (!n) return;
  n.textContent = msg;
  n.className = `pw-status${cls ? ` ${cls}` : ""}`;
}

async function loadHealthAndList() {
  try {
    const h = await fetch(`${API_BASE}/health`).then((r) => r.json());
    el("pw-stat-status").textContent = h.ok ? `ONLINE (${h.storage})` : "OFFLINE";
    el("pw-stat-links").textContent = String(h.stats?.paywalls ?? 0);
    el("pw-stat-txs").textContent = String(h.stats?.redeemedTxs ?? 0);
  } catch {
    el("pw-stat-status").textContent = "OFFLINE";
  }

  const listNode = el("pw-dir-list");
  listNode.textContent = "";
  try {
    const data = await fetch(`${API_BASE}/paywalls`).then((r) => r.json());
    const rows = data.paywalls || [];
    if (!rows.length) {
      listNode.appendChild(mk("p", "pw-muted", lang === "vi" ? "Chưa có paywall nào. Hãy tạo link đầu tiên ở cột bên trái." : "No paywalls yet. Create your first 402 link on the left."));
      return;
    }
    for (const pw of rows) {
      const card = mk("div", "pw-item");
      const top = mk("div", "pw-item-top");
      top.appendChild(mk("h3", "", pw.title));
      top.appendChild(mk("span", "pw-badge", pw.priceDisplay));
      card.appendChild(top);
      card.appendChild(mk("p", "", pw.description || `${pw.kind} protected by HTTP 402 V2`));
      const meta = mk("div", "pw-meta");
      meta.appendChild(mk("span", "pw-badge is-ok", pw.caip2Network || pw.network));
      meta.appendChild(mk("span", "", `${pw.hits || 0} unlocks`));
      card.appendChild(meta);
      const actions = mk("div", "pw-actions");
      const openLink = mk("a", "btn secondary", lang === "vi" ? "Mở Checkout" : "Open Checkout");
      openLink.href = `${API_BASE}/p/${encodeURIComponent(pw.slug)}`;
      openLink.target = "_blank";
      openLink.rel = "noopener noreferrer";
      actions.appendChild(openLink);
      const probeBtn = mk("button", "btn ghost", "Probe 402");
      probeBtn.type = "button";
      probeBtn.addEventListener("click", () => probeEndpoint(`${API_BASE}/p/${encodeURIComponent(pw.slug)}`, "GET", el("pw-demo-out")));
      actions.appendChild(probeBtn);
      card.appendChild(actions);
      listNode.appendChild(card);
    }
  } catch {
    listNode.appendChild(mk("p", "pw-muted", lang === "vi" ? "Không kết nối được Bell 402 Gateway." : "Could not reach Bell 402 Gateway."));
  }
}

async function loadDemos() {
  const grid = el("pw-demo-grid");
  grid.textContent = "";
  try {
    const data = await fetch(`${API_BASE}/demo/catalog`).then((r) => r.json());
    for (const d of data.demos || []) {
      const card = mk("div", "pw-item");
      const top = mk("div", "pw-item-top");
      top.appendChild(mk("h3", "", d.name));
      top.appendChild(mk("span", "pw-badge", d.priceDisplay));
      card.appendChild(top);
      card.appendChild(mk("p", "", d.description));
      const meta = mk("div", "pw-meta");
      meta.appendChild(mk("span", "pw-badge is-ok", d.method));
      meta.appendChild(mk("span", "", d.category));
      card.appendChild(meta);
      const btn = mk("button", "btn secondary", "Probe HTTP 402");
      btn.type = "button";
      btn.addEventListener("click", () => probeEndpoint(`${API_BASE}${d.path}`, d.method, el("pw-demo-out")));
      card.appendChild(btn);
      grid.appendChild(card);
    }
  } catch {
    grid.appendChild(mk("p", "pw-muted", "Gateway demo catalog offline."));
  }
}

async function probeEndpoint(url, method, outNode) {
  outNode.classList.remove("hidden");
  outNode.textContent = `Probing ${method} ${url}...`;
  try {
    const res = await fetch(url, {
      method,
      headers: { accept: "application/json", ...(method === "POST" ? { "content-type": "application/json" } : {}) },
      ...(method === "POST" ? { body: JSON.stringify({ url: "https://bell.astroteam.site/wallet/" }) } : {}),
    });
    const pr = res.headers.get("payment-required");
    let decodedPr = null;
    if (pr) {
      try { decodedPr = JSON.parse(atob(pr)); } catch {}
    }
    const body = await res.json().catch(() => ({}));
    outNode.textContent = JSON.stringify({ url, httpStatus: res.status, paymentRequiredDecoded: decodedPr, body }, null, 2);
  } catch (err) {
    outNode.textContent = JSON.stringify({ url, error: err?.message || "Probe failed" }, null, 2);
  }
}

el("pw-kind")?.addEventListener("change", () => {
  const isUrl = el("pw-kind").value === "url_proxy";
  el("pw-url-wrap").classList.toggle("hidden", !isUrl);
  el("pw-secret-wrap").classList.toggle("hidden", isUrl);
});

el("btn-pw-connect")?.addEventListener("click", async () => {
  const provider = window.bellWallet;
  if (!provider || !provider.isBellWallet) {
    setStatus(lang === "vi" ? "Chưa phát hiện Bell Wallet Extension." : "Bell Wallet Extension not detected.", "is-warn");
    return;
  }
  try {
    const access = await provider.requestAccess();
    if (access?.address) el("pw-payto").value = access.address;
    setStatus(lang === "vi" ? "Đã điền địa chỉ ví từ Extension." : "Filled recipient address from Bell Wallet.", "is-ok");
  } catch (err) {
    setStatus(err?.message || "Connection rejected", "is-err");
  }
});

el("pw-create-form")?.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const kind = el("pw-kind").value;
  const payload = {
    title: el("pw-title").value.trim(),
    slug: el("pw-slug").value.trim() || undefined,
    description: el("pw-desc").value.trim(),
    kind,
    ttlHours: Number(el("pw-ttl").value),
    price: el("pw-price").value.trim(),
    asset: el("pw-asset").value,
    network: el("pw-network").value,
    payTo: el("pw-payto").value.trim(),
    revenueSplitContract: el("pw-split").value.trim() || undefined,
    ...(kind === "url_proxy"
      ? { targetUrl: el("pw-target-url").value.trim() }
      : { secretContent: el("pw-secret").value }),
  };
  setStatus(lang === "vi" ? "Đang tạo link 402..." : "Creating 402 paywall...", "is-warn");
  try {
    const res = await fetch(`${API_BASE}/paywalls`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    const out = el("pw-create-out");
    out.classList.remove("hidden");
    out.textContent = JSON.stringify(json, null, 2);
    if (!res.ok) {
      setStatus(json.error || `HTTP ${res.status}`, "is-err");
      return;
    }
    setStatus(lang === "vi" ? `Đã tạo thành công: ${json.paywall.publicUrl}` : `Created: ${json.paywall.publicUrl}`, "is-ok");
    await loadHealthAndList();
  } catch (err) {
    setStatus(err?.message || "Request failed", "is-err");
  }
});

el("btn-pw-refresh")?.addEventListener("click", loadHealthAndList);
document.querySelectorAll(".lang-btn").forEach((b) => b.addEventListener("click", () => applyLang(b.dataset.lang)));

try {
  const saved = localStorage.getItem("bell_wallet_lang");
  if (saved === "vi" || saved === "en") applyLang(saved);
} catch {}

loadHealthAndList();
loadDemos();
