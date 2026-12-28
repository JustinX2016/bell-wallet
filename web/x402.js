// Bell Wallet v4.7.0 — Public x402 & MCP Streamable HTTP (2025-03-26) Interactive Sandbox
// Zero CDN, zero inline scripts, zero .innerHTML, 100% EN/VI parity.

const I18N = {
  vi: {
    nav_home: "Trang chủ",
    nav_claim: "Cổng thừa kế",
    nav_x402: "Sandbox x402",
    nav_docs: "Tài liệu",
    nav_cta: "Thêm vào Chrome",
    x4_eyebrow: "BELL AGENT WALLET · v4.7.0",
    x4_title: "Sandbox Tương Tác x402 & MCP",
    x4_sub: "Kiểm tra hóa đơn HTTP 402, mô phỏng giới hạn Sub-Card trên Soroban và tạo cấu hình MCP không lộ khóa bí mật (Stdio hoặc Streamable HTTP 2025-03-26).",
    x4_probe_h: "Kiểm Tra Hóa Đơn x402",
    x4_probe_p: "Gọi thử một endpoint HTTP 402 thực tế hoặc nạp hóa đơn mẫu Bell x402 để xem cách phân tích header.",
    x4_probe_url: "URL Endpoint",
    x4_btn_probe: "Gửi Probe",
    x4_btn_sample: "Nạp Hóa Đơn 402 Mẫu",
    x4_probe_idle: "Sẵn sàng kiểm tra.",
    x4_sim_h: "Hạn Mức Sub-Card & Preflight",
    x4_sim_p: "Kết nối Bell Wallet Extension (v4.7.0+) và mô phỏng kiểm tra trước khi AI agent gọi subcard_pay.",
    x4_btn_connect: "Kết Nối Bell Wallet",
    x4_not_conn: "Chưa kết nối",
    x4_lbl_asset: "Tài sản",
    x4_lbl_amt: "Số lượng",
    x4_lbl_cap: "Hạn mức Sub-Card",
    x4_lbl_spent: "Đã chi tiêu",
    x4_lbl_ceil: "Trần an toàn cục bộ",
    x4_btn_sim: "Chạy Mô Phỏng Preflight",
    x4_sim_idle: "Chỉnh thông số rồi chạy mô phỏng.",
    x4_cfg_h: "Trình Tạo Cấu Hình MCP",
    x4_cfg_p: "Sao chép JSON sẵn dùng cho AI client của bạn. Khóa bí mật luôn là placeholder an toàn.",
    x4_lbl_client: "AI Client",
    x4_lbl_transport: "Giao thức",
    x4_lbl_net: "Mạng",
    x4_lbl_http_url: "HTTP MCP URL",
    x4_lbl_wallet: "Contract ID Vault (C…)",
    x4_btn_copy: "Sao Chép JSON",
    x4_copy_hint: "Chỉ chứa placeholder an toàn",
    x4_foot: "Sandbox x402 & MCP Streamable HTTP",
    x4_privacy: "Quyền riêng tư",
  },
  en: {
    nav_home: "Homepage",
    nav_claim: "Claim Portal",
    nav_x402: "x402 Sandbox",
    nav_docs: "Docs",
    nav_cta: "Add to Chrome",
    x4_eyebrow: "BELL AGENT WALLET · v4.7.0",
    x4_title: "x402 & MCP Interactive Sandbox",
    x4_sub: "Probe HTTP 402 paywalls, simulate scoped Soroban Sub-Card preflight guards, and generate zero-secret MCP configs (Stdio or Streamable HTTP 2025-03-26).",
    x4_probe_h: "Live x402 Invoice Probe",
    x4_probe_p: "Inspect a real HTTP 402 endpoint or load the built-in Bell x402 demo invoice to test header parsing.",
    x4_probe_url: "Endpoint URL",
    x4_btn_probe: "Probe URL",
    x4_btn_sample: "Load Demo 402 Invoice",
    x4_probe_idle: "Ready to probe.",
    x4_sim_h: "Sub-Card Budget & Preflight",
    x4_sim_p: "Connect Bell Wallet Extension (v4.7.0+) and simulate per-asset preflight checks before an AI agent calls subcard_pay.",
    x4_btn_connect: "Connect Bell Wallet",
    x4_not_conn: "Not connected",
    x4_lbl_asset: "Asset",
    x4_lbl_amt: "Amount",
    x4_lbl_cap: "Sub-Card Limit",
    x4_lbl_spent: "Already Spent",
    x4_lbl_ceil: "Local Agent Ceiling",
    x4_btn_sim: "Run Preflight Simulation",
    x4_sim_idle: "Adjust parameters and run simulation.",
    x4_cfg_h: "MCP Config Generator",
    x4_cfg_p: "Copy a ready-to-paste config for your AI client. Secret keys always remain placeholders.",
    x4_lbl_client: "AI Client",
    x4_lbl_transport: "Transport",
    x4_lbl_net: "Network",
    x4_lbl_http_url: "HTTP MCP URL",
    x4_lbl_wallet: "Vault Contract ID (C…)",
    x4_btn_copy: "Copy Config JSON",
    x4_copy_hint: "Placeholder keys only",
    x4_foot: "x402 & MCP Streamable HTTP Sandbox",
    x4_privacy: "Privacy",
  },
};

const el = (id) => document.getElementById(id);
let lang = "en";

function applyLang(next) {
  lang = next === "vi" ? "vi" : "en";
  document.documentElement.lang = lang;
  const dict = I18N[lang];
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const k = node.getAttribute("data-i18n");
    if (k && dict[k]) node.textContent = dict[k];
  });
  document.querySelectorAll(".lang-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.lang === lang);
  });
  try { localStorage.setItem("bell_lang", lang); } catch { /* ignore */ }
}

function setStatus(id, msg, cls) {
  const node = el(id);
  if (!node) return;
  node.textContent = msg;
  node.className = `x4-status${cls ? ` ${cls}` : ""}`;
}

function loadDemoInvoice() {
  const sample = {
    httpStatus: 402,
    header: 'WWW-Authenticate: x402 scheme="stellar-subcard-x402", asset="XLM", amount="10000000", network="stellar-testnet"',
    invoice: {
      scheme: "stellar-subcard-x402",
      network: "stellar-testnet",
      asset: "XLM",
      assetIndex: 2,
      amountStroops: "10000000",
      amountDisplay: "1.00 XLM",
      payTo: "GDGJZJMI36MZQ4VW6XSRJNMJVECBFEZIVOPXKYO6OUHJZH537GDBHA2J",
      description: "Demo Paid API powered by Bell Wallet AI Agent Sub-Cards",
      nextStep: "Agent signs subcard_pay on Soroban, then retries with X-Payment-Tx header.",
    },
  };
  el("x4-probe-out").textContent = JSON.stringify(sample, null, 2);
  setStatus("x4-probe-status", lang === "vi" ? "Đã nạp hóa đơn HTTP 402 mẫu (1.00 XLM)." : "Loaded demo HTTP 402 invoice (1.00 XLM).", "is-ok");
}

async function probeUrl() {
  const url = String(el("x4-url").value || "").trim();
  if (!url) {
    setStatus("x4-probe-status", lang === "vi" ? "Vui lòng nhập URL hợp lệ." : "Enter a valid URL.", "is-err");
    return;
  }
  setStatus("x4-probe-status", lang === "vi" ? "Đang gửi request…" : "Probing endpoint…", "is-warn");
  try {
    const res = await fetch(url, { method: "GET", headers: { accept: "application/json" } });
    const wwwAuth = res.headers.get("www-authenticate") || "";
    const text = await res.text();
    let parsedBody = text;
    try { parsedBody = JSON.parse(text); } catch { /* plain text */ }
    el("x4-probe-out").textContent = JSON.stringify({
      url,
      httpStatus: res.status,
      wwwAuthenticate: wwwAuth || null,
      body: parsedBody,
    }, null, 2);
    if (res.status === 402) {
      setStatus("x4-probe-status", "HTTP 402 Payment Required — x402 challenge detected.", "is-ok");
    } else {
      setStatus("x4-probe-status", `HTTP ${res.status} received (not a 402 paywall).`, "is-warn");
    }
  } catch (err) {
    el("x4-probe-out").textContent = JSON.stringify({
      url,
      error: err?.message || "Network or CORS error",
      tip: "Start local demo via `node packages/bell-agent-mcp/src/cli.mjs serve-demo` or click Load Demo 402 Invoice.",
    }, null, 2);
    setStatus("x4-probe-status", lang === "vi" ? "Không thể kết nối (CORS hoặc chưa chạy server)." : "Could not reach URL (CORS or server offline).", "is-err");
  }
}

async function connectWallet() {
  const chip = el("x4-conn-state");
  const provider = window.bellWallet;
  if (!provider || !provider.isBellWallet) {
    chip.textContent = lang === "vi" ? "Chưa cài Extension" : "Extension not found";
    chip.className = "x4-chip is-err";
    return;
  }
  try {
    const access = await provider.requestAccess();
    const short = `${String(access.address || "").slice(0, 6)}…${String(access.address || "").slice(-4)}`;
    chip.textContent = `${short} · v${provider.version || "?"}`;
    chip.className = "x4-chip is-ok";
    if (access.walletId && /^C[A-Z2-7]{55}$/.test(access.walletId)) {
      el("x4-wallet-id").value = access.walletId;
      renderMcpConfig();
    }
  } catch (err) {
    chip.textContent = err?.message || "Rejected";
    chip.className = "x4-chip is-err";
  }
}

function runPreflightSim() {
  const asset = el("x4-sim-asset").value;
  const amount = Number(el("x4-sim-amt").value || 0);
  const cap = Number(el("x4-sim-cap").value || 0);
  const spent = Number(el("x4-sim-spent").value || 0);
  const ceiling = Number(el("x4-sim-ceiling").value || 0);
  const remaining = Math.max(0, cap - spent);
  const errors = [];
  if (!(amount > 0)) errors.push("INVALID_AMOUNT: Amount must be > 0.");
  if (amount > ceiling) errors.push(`SAFETY_CEILING_EXCEEDED: ${amount} ${asset} > local ceiling ${ceiling} ${asset}.`);
  if (amount > remaining) errors.push(`SUBCARD_BUDGET_EXCEEDED: ${amount} ${asset} > remaining ${remaining.toFixed(4)} ${asset}.`);
  const ok = errors.length === 0;
  el("x4-sim-out").textContent = JSON.stringify({
    ok,
    asset,
    assetIndex: asset === "USDC" ? 1 : 2,
    requested: amount,
    remainingBefore: Number(remaining.toFixed(7)),
    remainingAfter: ok ? Number((remaining - amount).toFixed(7)) : Number(remaining.toFixed(7)),
    localCeiling: ceiling,
    checks: {
      positiveAmount: amount > 0,
      withinLocalCeiling: amount <= ceiling,
      withinPerAssetSubcardBudget: amount <= remaining,
    },
    errors,
  }, null, 2);
  setStatus(
    "x4-sim-status",
    ok
      ? (lang === "vi" ? "PASS — Giao dịch subcard_pay hợp lệ." : "PASS — subcard_pay preflight approved.")
      : (lang === "vi" ? `CHẶN — ${errors[0]}` : `BLOCKED — ${errors[0]}`),
    ok ? "is-ok" : "is-err",
  );
}

function renderMcpConfig() {
  const client = el("x4-client").value;
  const transport = el("x4-transport").value;
  const network = el("x4-network").value;
  const httpUrl = String(el("x4-http-url").value || "http://127.0.0.1:8788/mcp").trim();
  const walletIdRaw = String(el("x4-wallet-id").value || "").trim();
  const walletId = /^C[A-Z2-7]{55}$/.test(walletIdRaw) ? walletIdRaw : "<C..._BELL_WALLET_ID>";
  const rpcUrl = network === "mainnet" ? "https://mainnet.sorobanrpc.com" : "https://soroban-testnet.stellar.org";

  const cfg = transport === "streamable-http"
    ? {
        client,
        transport: "streamable-http",
        protocolVersion: "2025-03-26",
        mcpServers: {
          "bell-agent-wallet": {
            url: httpUrl,
            transport: "streamable-http",
          },
        },
      }
    : {
        client,
        transport: "stdio",
        mcpServers: {
          "bell-agent-wallet": {
            command: "npx",
            args: ["-y", "bell-agent-mcp"],
            env: {
              BELL_WALLET_ID: walletId,
              BELL_AGENT_SECRET: "<S..._SCOPED_SUBCARD_HOLDER_KEY_ONLY>",
              BELL_NETWORK: network,
              BELL_RPC_URL: rpcUrl,
              BELL_AGENT_MAX_PAY_XLM: "2.0",
            },
          },
        },
      };
  el("x4-cfg-out").textContent = JSON.stringify(cfg, null, 2);
}

async function copyConfig() {
  const chip = el("x4-copy-state");
  try {
    await navigator.clipboard.writeText(el("x4-cfg-out").textContent || "");
    chip.textContent = lang === "vi" ? "Đã sao chép!" : "Copied!";
    chip.className = "x4-chip is-ok";
    setTimeout(() => {
      chip.textContent = I18N[lang].x4_copy_hint;
      chip.className = "x4-chip";
    }, 1800);
  } catch {
    chip.textContent = lang === "vi" ? "Hãy copy thủ công" : "Select & copy manually";
    chip.className = "x4-chip is-err";
  }
}

document.querySelectorAll(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => applyLang(btn.dataset.lang));
});
el("btn-x4-probe").addEventListener("click", probeUrl);
el("btn-x4-sample").addEventListener("click", loadDemoInvoice);
el("btn-x4-connect").addEventListener("click", connectWallet);
el("btn-x4-sim").addEventListener("click", runPreflightSim);
el("btn-x4-copy").addEventListener("click", copyConfig);
["x4-client", "x4-transport", "x4-network", "x4-http-url", "x4-wallet-id"].forEach((id) => {
  el(id).addEventListener("input", renderMcpConfig);
  el(id).addEventListener("change", renderMcpConfig);
});

const savedLang = (() => { try { return localStorage.getItem("bell_lang"); } catch { return null; } })();
applyLang(savedLang === "vi" ? "vi" : "en");
renderMcpConfig();
