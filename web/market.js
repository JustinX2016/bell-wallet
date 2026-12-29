// Bell 402 AI Tool Marketplace - zero inline script, zero innerHTML, full EN/VI parity.

const API_BASE =
  window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost"
    ? (window.location.port === "8790" ? "/402" : "http://127.0.0.1:8790/402")
    : "/402";

const I18N = {
  en: {
    nav_plugins: "Plugins", nav_scanner: "Scanner", nav_x402: "x402", nav_claim: "Claim", nav_cold: "Cold Signer", nav_docs: "Docs", nav_cta: "Download Extension",
    sub_sandbox: "x402 Sandbox", sub_paywall: "Paywall Studio", sub_market: "AI Tool Marketplace",
    mk_eyebrow: "MCP + x402 V2 + ATP ESCROW",
    mk_h1: "Pay-per-Tool AI Agent Marketplace",
    mk_lead: "Zero API keys required. Connect one scoped Bell Sub-Card and let Claude, Cursor, or Antigravity discover, verify ATP Merchant Bonds, and pay per tool call on Stellar.",
    mk_bonded_only: "ATP Bonded Only",
    mk_try_h: "Live Tool Probe Output",
    mk_try_idle: 'Select "Probe 402" on any tool card above to inspect its live x402 V2 challenge and ATP metadata.',
    mk_pub_h: "Publish Your Paid Tool / API",
    mk_pub_p: "List any HTTPS x402 API or Streamable HTTP MCP tool. We probe your endpoint and attach live ATP Merchant Bond reputation automatically.",
    lbl_name: "Tool Name", lbl_cat: "Category", lbl_ep: "HTTPS Endpoint URL", lbl_desc: "Description",
    lbl_price: "Price per Call", lbl_asset: "Asset", lbl_method: "HTTP Method", lbl_payto: "Merchant Address (G... or C...)",
    btn_publish: "Probe & Register Tool",
    mk_mcp_h: "1-Click MCP Client Config",
    mk_mcp_p: "Paste into Claude Desktop, Cursor, or Antigravity. Adds bell_market_search and bell_market_call with safe Sub-Card ceilings.",
    btn_copy_cfg: "Copy MCP Config",
  },
  vi: {
    nav_plugins: "Plugin Store", nav_scanner: "Quét ví", nav_x402: "x402", nav_claim: "Thừa kế", nav_cold: "Cold Signer", nav_docs: "Tài liệu", nav_cta: "Tải Extension",
    sub_sandbox: "Sandbox x402", sub_paywall: "Paywall Studio", sub_market: "Chợ Tool AI",
    mk_eyebrow: "MCP + x402 V2 + ATP ESCROW",
    mk_h1: "Chợ Công Cụ Pay-per-Tool Cho AI Agent",
    mk_lead: "Không cần hàng chục API key. Gắn duy nhất 1 Bell Sub-Card để Claude, Cursor hoặc Antigravity tự tìm tool, kiểm tra ký quỹ ATP Bond và trả phí theo từng lượt gọi trên Stellar.",
    mk_bonded_only: "Chỉ hiện ATP Bonded",
    mk_try_h: "Kết quả Probe 402 trực tiếp",
    mk_try_idle: 'Nhấn "Probe 402" trên bất kỳ công cụ nào ở trên để kiểm tra header x402 V2 và uy tín ATP.',
    mk_pub_h: "Đăng Tool / API Thu Phí Của Bạn",
    mk_pub_p: "Đăng ký mọi HTTPS x402 API hoặc MCP tool. Hệ thống tự động kiểm tra endpoint và gắn điểm uy tín ATP Merchant Bond.",
    lbl_name: "Tên công cụ", lbl_cat: "Danh mục", lbl_ep: "URL Endpoint HTTPS", lbl_desc: "Mô tả",
    lbl_price: "Giá mỗi lượt gọi", lbl_asset: "Tài sản", lbl_method: "Phương thức HTTP", lbl_payto: "Địa chỉ nhận (G... hoặc C...)",
    btn_publish: "Kiểm tra & Đăng ký",
    mk_mcp_h: "Cấu hình MCP 1-Click",
    mk_mcp_p: "Dán vào Claude Desktop, Cursor hoặc Antigravity để dùng ngay bell_market_search và bell_market_call.",
    btn_copy_cfg: "Sao chép cấu hình MCP",
  },
};

const MCP_CFG = {
  mcpServers: {
    "bell-agent-wallet": {
      command: "npx",
      args: ["-y", "bell-agent-mcp"],
      env: {
        BELL_WALLET_ID: "CBWKKMSENIXTSM7SO2TXOD3H6WBAD7WDRWTVCAREPHPKLVMPB3ROVLTS",
        BELL_AGENT_SECRET: "<S..._SUBCARD_KEY>",
        BELL_NETWORK: "testnet",
        BELL_AGENT_MAX_PAY_XLM: "2.0",
        BELL_MARKETPLACE_URL: "https://bell.astroteam.site/402",
      },
    },
  },
};

const el = (id) => document.getElementById(id);
let lang = "en";
let activeCat = "All";

function mk(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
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

async function probeTool(tool) {
  const statusNode = el("mk-try-status");
  const outNode = el("mk-try-out");
  statusNode.textContent = `Probing ${tool.method} ${tool.endpoint}...`;
  statusNode.className = "pw-status is-warn";
  try {
    const res = await fetch(tool.endpoint, {
      method: tool.method,
      headers: { accept: "application/json", ...(tool.method === "POST" ? { "content-type": "application/json" } : {}) },
      ...(tool.method === "POST" ? { body: JSON.stringify(tool.sampleArgs || { url: "https://bell.astroteam.site/wallet/" }) } : {}),
    });
    const pr = res.headers.get("payment-required");
    let decodedPr = null;
    if (pr) {
      try { decodedPr = JSON.parse(atob(pr)); } catch {}
    }
    const body = await res.json().catch(() => ({}));
    outNode.textContent = JSON.stringify({ tool: tool.id, httpStatus: res.status, paymentRequired: decodedPr, body }, null, 2);
    statusNode.textContent = res.status === 402
      ? `HTTP 402 received from ${tool.name} (${tool.priceDisplay}). Ready for AI Agent auto-pay.`
      : `HTTP ${res.status} received from ${tool.name}.`;
    statusNode.className = res.status === 402 ? "pw-status is-ok" : "pw-status is-warn";
  } catch (err) {
    outNode.textContent = JSON.stringify({ tool: tool.id, error: err?.message || "Probe failed" }, null, 2);
    statusNode.textContent = "Could not probe endpoint (CORS or offline).";
    statusNode.className = "pw-status is-err";
  }
}

async function loadTools() {
  const grid = el("mk-grid");
  grid.textContent = "";
  const qs = new URLSearchParams();
  const q = el("mk-search").value.trim();
  const net = el("mk-network").value;
  if (q) qs.set("q", q);
  if (net) qs.set("network", net);
  if (activeCat !== "All") qs.set("category", activeCat);
  if (el("mk-bonded").checked) qs.set("bonded_only", "1");

  try {
    const data = await fetch(`${API_BASE}/market/tools${qs.toString() ? `?${qs.toString()}` : ""}`).then((r) => r.json());
    const tools = data.tools || [];
    if (!tools.length) {
      grid.appendChild(mk("p", "pw-muted", lang === "vi" ? "Không tìm thấy tool phù hợp bộ lọc." : "No tools match your filters."));
      return;
    }
    for (const t of tools) {
      const card = mk("article", "mk-card");
      const top = mk("div", "mk-card-top");
      top.appendChild(mk("h3", "", t.name));
      top.appendChild(mk("span", "pw-badge", t.priceDisplay));
      card.appendChild(top);
      card.appendChild(mk("p", "mk-desc", t.description));

      const rep = mk("div", "mk-rep");
      const tier = t.reputation?.trustTier || "UNBONDED";
      const tierBadge = mk("span", tier === "ATP_BONDED" ? "pw-badge is-ok" : tier === "VERIFIED" ? "pw-badge" : "pw-badge is-warn", tier);
      rep.appendChild(tierBadge);
      rep.appendChild(mk("span", "pw-badge", t.category));
      rep.appendChild(mk("span", "", `${Math.round((t.reputation?.reputationBps ?? 10000) / 100)}% rep`));
      card.appendChild(rep);

      const kv = mk("div", "mk-kv");
      kv.appendChild(mk("span", "", `${t.method} | ${t.network}`));
      kv.appendChild(mk("span", "tabular", `${t.calls || 0} calls`));
      card.appendChild(kv);

      const actions = mk("div", "pw-actions");
      const probeBtn = mk("button", "btn secondary", "Probe 402");
      probeBtn.type = "button";
      probeBtn.addEventListener("click", () => probeTool(t));
      actions.appendChild(probeBtn);

      const copyBtn = mk("button", "btn ghost", lang === "vi" ? "Chép lệnh MCP" : "Copy MCP Call");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", async () => {
        const snippet = JSON.stringify({ tool: "bell_market_call", arguments: { tool_id: t.id, arguments: t.sampleArgs || {}, auto_pay: true } }, null, 2);
        try {
          await navigator.clipboard.writeText(snippet);
          copyBtn.textContent = lang === "vi" ? "Đã chép" : "Copied";
          setTimeout(() => { copyBtn.textContent = lang === "vi" ? "Chép lệnh MCP" : "Copy MCP Call"; }, 1400);
        } catch {}
      });
      actions.appendChild(copyBtn);
      card.appendChild(actions);
      grid.appendChild(card);
    }
  } catch {
    grid.appendChild(mk("p", "pw-muted", lang === "vi" ? "Không kết nối được Bell 402 Marketplace." : "Could not reach Bell 402 Marketplace API."));
  }
}

el("mk-mcp-cfg").textContent = JSON.stringify(MCP_CFG, null, 2);
el("btn-mk-copy-cfg")?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(MCP_CFG, null, 2));
    el("mk-copy-msg").textContent = lang === "vi" ? "Đã sao chép!" : "Copied!";
    el("mk-copy-msg").className = "pw-status is-ok";
  } catch {
    el("mk-copy-msg").textContent = "Copy manually from box above.";
  }
});

document.querySelectorAll("#mk-chips .mk-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#mk-chips .mk-chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    activeCat = chip.dataset.cat || "All";
    loadTools();
  });
});

el("mk-search")?.addEventListener("input", () => loadTools());
el("mk-network")?.addEventListener("change", () => loadTools());
el("mk-bonded")?.addEventListener("change", () => loadTools());

el("mk-reg-form")?.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const st = el("mk-reg-status");
  st.textContent = lang === "vi" ? "Đang kiểm tra endpoint..." : "Probing and registering...";
  st.className = "pw-status is-warn";
  const payload = {
    name: el("mk-reg-name").value.trim(),
    category: el("mk-reg-cat").value,
    endpoint: el("mk-reg-url").value.trim(),
    description: el("mk-reg-desc").value.trim(),
    price: el("mk-reg-price").value.trim(),
    asset: el("mk-reg-asset").value,
    method: el("mk-reg-method").value,
    payTo: el("mk-reg-payto").value.trim(),
    network: "testnet",
  };
  try {
    const res = await fetch(`${API_BASE}/market/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      st.textContent = json.error || `HTTP ${res.status}`;
      st.className = "pw-status is-err";
      return;
    }
    st.textContent = lang === "vi"
      ? `Đã đăng ký "${json.tool.name}" (probe ok=${json.probe?.ok}).`
      : `Registered "${json.tool.name}" (probe ok=${json.probe?.ok}).`;
    st.className = "pw-status is-ok";
    await loadTools();
  } catch (err) {
    st.textContent = err?.message || "Registration failed";
    st.className = "pw-status is-err";
  }
});

document.querySelectorAll(".lang-btn").forEach((b) => b.addEventListener("click", () => applyLang(b.dataset.lang)));
try {
  const saved = localStorage.getItem("bell_wallet_lang");
  if (saved === "vi" || saved === "en") applyLang(saved);
} catch {}

loadTools();
