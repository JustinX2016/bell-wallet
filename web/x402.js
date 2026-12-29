// Bell Wallet v4.7.0 - Public x402, ATP Escrow v2 & MCP Streamable HTTP (2025-03-26) Interactive Sandbox
// Zero CDN, zero inline scripts, zero .innerHTML, 100% EN/VI parity.
import { WALLET_CONFIG } from "./config.js?v=4.7.0";

const DEFAULT_ESCROW_ID = WALLET_CONFIG?.vaultOs?.modules?.agentEscrowV2?.id
  || WALLET_CONFIG?.vaultOs?.modules?.agentEscrow?.id
  || "CAKZCBEW2ZBBIICU3RQU2ABNHNVBWMWQVOCS7ENVLFOGFRQRHURKD7ZC";

const I18N = {
  vi: {
    nav_home: "Trang chủ",
    nav_plugins: "Plugin Store",
    nav_scanner: "Quét ví",
    nav_x402: "x402",
    nav_claim: "Thừa kế",
    nav_cold: "Cold Signer",
    nav_docs: "Tài liệu",
    nav_cta: "Thêm vào Chrome",
    x4_atp_h: "Kiểm Tra Live Escrow v2 & Merchant Bond",
    x4_atp_p: "Truy vấn trực tiếp hợp đồng x402escrow v2 trên Testnet để xem trạng thái escrow, ký quỹ Merchant Bond, mức phạt slash 20% và kết quả khiếu nại.",
    x4_atp_lbl_esc: "Hợp đồng Escrow (C…)",
    x4_atp_lbl_id: "Escrow ID",
    x4_atp_lbl_merch: "Địa chỉ Merchant (tuỳ chọn)",
    x4_btn_atp: "Truy Vấn Escrow Live",
    x4_atp_idle: "Hợp đồng Testnet sẵn sàng",
    x4_eyebrow: "BELL AGENT WALLET (v4.7.0)",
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
    x4_hs_h: "Kiểm Tra Handshake MCP Streamable HTTP",
    x4_hs_p: "Kiểm tra trực tiếp server MCP Streamable HTTP (Authorization Bearer và Mcp-Session-Id) hoặc mô phỏng offline luồng kiểm tra auth/Origin.",
    x4_hs_url: "MCP HTTP Endpoint",
    x4_hs_tok: "Bearer Token (chỉ lưu RAM, tuỳ chọn)",
    x4_btn_hs_live: "Chạy Handshake Live",
    x4_btn_hs_sim: "Mô Phỏng Luồng Bảo Mật",
    x4_hs_idle: "Sẵn sàng",
  },
  en: {
    nav_home: "Homepage",
    nav_plugins: "Plugins",
    nav_scanner: "Scanner",
    nav_x402: "x402",
    nav_claim: "Claim",
    nav_cold: "Cold Signer",
    nav_docs: "Docs",
    nav_cta: "Download Extension",
    x4_atp_h: "Live Escrow v2 & Merchant Bond Inspector",
    x4_atp_p: "Query the live Testnet x402escrow v2 contract to inspect active escrows, Merchant Bond stakes, 20% fraud slashes, and dispute outcomes.",
    x4_atp_lbl_esc: "Escrow Contract (C…)",
    x4_atp_lbl_id: "Escrow ID",
    x4_atp_lbl_merch: "Merchant Address (optional)",
    x4_btn_atp: "Query Live Escrow",
    x4_atp_idle: "Testnet live contract ready",
    x4_eyebrow: "BELL AGENT WALLET (v4.7.0)",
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
    x4_hs_h: "MCP Streamable HTTP Handshake Tester",
    x4_hs_p: "Test a live Streamable HTTP MCP server (Authorization Bearer + Mcp-Session-Id) or preview the hardened auth/Origin rejection sequence offline.",
    x4_hs_url: "MCP HTTP Endpoint",
    x4_hs_tok: "Bearer Token (RAM only, optional)",
    x4_btn_hs_live: "Run Live Handshake",
    x4_btn_hs_sim: "Simulate Hardened Flow",
    x4_hs_idle: "Idle",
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
  try { localStorage.setItem("bell_wallet_lang", lang); } catch { /* ignore */ }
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
      setStatus("x4-probe-status", "HTTP 402 Payment Required: x402 challenge detected.", "is-ok");
    } else {
      setStatus("x4-probe-status", `HTTP ${res.status} received (not a 402 paywall).`, "is-warn");
    }
  } catch (err) {
    el("x4-probe-out").textContent = JSON.stringify({
      url,
      error: err?.message || "Network or CORS error",
      tip: "Start local demo via `npx -y -p bell-agent-mcp bell-agent serve-demo` or click Load Demo 402 Invoice.",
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
    chip.textContent = `${short} (v${provider.version || "?"})`;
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
      ? (lang === "vi" ? "PASS: Giao dịch subcard_pay hợp lệ." : "PASS: subcard_pay preflight approved.")
      : (lang === "vi" ? `CHẶN: ${errors[0]}` : `BLOCKED: ${errors[0]}`),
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
              BELL_ESCROW_ID: DEFAULT_ESCROW_ID,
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

async function queryLiveAtpEscrow() {
  const chip = el("x4-atp-state");
  const out = el("x4-atp-out");
  const sdk = globalThis.StellarSdk;
  if (!sdk?.rpc?.Server) {
    chip.textContent = "Stellar SDK missing";
    chip.className = "x4-chip is-err";
    return;
  }
  const escrowContract = String(el("x4-atp-escrow-id")?.value || DEFAULT_ESCROW_ID).trim();
  const escrowId = BigInt(Math.max(1, Number(el("x4-atp-id")?.value || 1)));
  const merchantOverride = String(el("x4-atp-merchant")?.value || "").trim();
  chip.textContent = lang === "vi" ? "Đang truy vấn Soroban Testnet…" : "Querying Soroban Testnet…";
  chip.className = "x4-chip";
  try {
    const server = new sdk.rpc.Server(WALLET_CONFIG?.rpc || "https://soroban-testnet.stellar.org");
    const dummy = new sdk.Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
    const callRead = async (method, args) => {
      const tx = new sdk.TransactionBuilder(dummy, { fee: "100", networkPassphrase: WALLET_CONFIG?.networkPassphrase || "Test SDF Network ; September 2015" })
        .addOperation(new sdk.Contract(escrowContract).call(method, ...args))
        .setTimeout(30)
        .build();
      const sim = await server.simulateTransaction(tx);
      if (sdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
      return sdk.scValToNative(sim.result.retval);
    };
    const escrow = await callRead("get_escrow", [sdk.xdr.ScVal.scvU64(sdk.xdr.Uint64.fromString(escrowId.toString()))]);
    const merch = merchantOverride || (escrow?.merchant ? String(escrow.merchant) : "");
    const tok = escrow?.token ? String(escrow.token) : (WALLET_CONFIG?.nativeSac || "");
    let bond = null;
    if (merch && tok) {
      try {
        bond = await callRead("get_merchant_bond", [sdk.Address.fromString(merch).toScVal(), sdk.Address.fromString(tok).toScVal()]);
      } catch { /* optional */ }
    }
    const statusMap = { 0: "PENDING", 1: "SETTLED", 2: "DISPUTED", 3: "CANCELLED", 4: "PENDING_AUDITOR" };
    const clean = (v) => (typeof v === "bigint" ? v.toString() : v);
    out.textContent = JSON.stringify({
      escrowContract,
      escrowId: escrowId.toString(),
      statusLabel: escrow ? (statusMap[Number(escrow.status)] || String(escrow.status)) : "NOT_FOUND",
      escrow,
      merchantBond: bond,
    }, (_, v) => clean(v), 2);
    chip.textContent = escrow ? `#${escrowId}: ${statusMap[Number(escrow.status)] || escrow.status}` : "Not found";
    chip.className = `x4-chip ${escrow ? "is-ok" : "is-err"}`;
  } catch (err) {
    out.textContent = JSON.stringify({ error: err?.message || String(err) }, null, 2);
    chip.textContent = "RPC Error";
    chip.className = "x4-chip is-err";
  }
}

async function runMcpHandshakeLive() {
  const chip = el("x4-hs-state");
  const out = el("x4-hs-out");
  const url = String(el("x4-hs-url")?.value || "").trim();
  const token = String(el("x4-hs-token")?.value || "").trim();
  if (!url) {
    chip.textContent = lang === "vi" ? "Nhập URL MCP" : "Enter MCP URL";
    chip.className = "x4-chip is-err";
    return;
  }
  chip.textContent = lang === "vi" ? "Đang gửi initialize…" : "Sending initialize…";
  chip.className = "x4-chip";
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  const initPayload = {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "bell-x402-sandbox", version: "1.1.1" },
    },
  };
  try {
    const initRes = await fetch(url, { method: "POST", headers, body: JSON.stringify(initPayload) });
    const sessionId = initRes.headers.get("mcp-session-id") || initRes.headers.get("Mcp-Session-Id") || "";
    const initText = await initRes.text();
    let initBody = initText;
    try { initBody = JSON.parse(initText); } catch { /* SSE or plain text */ }
    const report = {
      url,
      protocolVersion: "2025-03-26",
      initialize: { status: initRes.status, mcpSessionId: sessionId || null, body: initBody },
      toolsList: null,
    };
    if (initRes.ok) {
      const listHeaders = { ...headers };
      if (sessionId) listHeaders["Mcp-Session-Id"] = sessionId;
      const listRes = await fetch(url, {
        method: "POST",
        headers: listHeaders,
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
      });
      const listText = await listRes.text();
      let listBody = listText;
      try { listBody = JSON.parse(listText); } catch { /* plain text */ }
      report.toolsList = { status: listRes.status, body: listBody };
      chip.textContent = sessionId
        ? `HTTP ${initRes.status} · Session OK`
        : `HTTP ${initRes.status} OK`;
      chip.className = "x4-chip is-ok";
    } else {
      chip.textContent = `HTTP ${initRes.status}`;
      chip.className = "x4-chip is-err";
    }
    out.textContent = JSON.stringify(report, null, 2);
  } catch (err) {
    out.textContent = JSON.stringify({
      url,
      error: err?.message || "Network or CORS error",
      tip: "Start local server: BELL_MCP_HTTP_TOKEN=demo npx -y -p bell-agent-mcp bell-agent-mcp-http",
    }, null, 2);
    chip.textContent = lang === "vi" ? "Không kết nối được" : "Unreachable / CORS";
    chip.className = "x4-chip is-err";
  }
}

function runMcpHandshakeSim() {
  const url = String(el("x4-hs-url")?.value || "http://127.0.0.1:8788/mcp").trim();
  const demoSession = "sess_demo_20250326_9f3c";
  const steps = [
    {
      step: "1. Missing Bearer token",
      request: { method: "POST", url, headers: { "content-type": "application/json" } },
      response: { status: 401, body: { error: "unauthorized", reason: "Missing Authorization: Bearer <token>" } },
    },
    {
      step: "2. Disallowed Origin header (DNS rebinding guard)",
      request: { method: "POST", url, headers: { authorization: "Bearer <redacted>", origin: "https://evil.example" } },
      response: { status: 403, body: { error: "forbidden_origin", reason: "Origin not in localhost/allowlist" } },
    },
    {
      step: "3. Valid initialize handshake",
      request: { method: "POST", url, protocolVersion: "2025-03-26", headers: { authorization: "Bearer <redacted>" } },
      response: { status: 200, mcpSessionId: demoSession, serverInfo: { name: "bell-agent-mcp", version: "1.1.1" } },
    },
    {
      step: "4. Follow-up tools/list with Mcp-Session-Id",
      request: { method: "POST", url, headers: { authorization: "Bearer <redacted>", "Mcp-Session-Id": demoSession } },
      response: { status: 200, tools: ["wallet_status", "subcard_preflight", "subcard_pay", "escrow_create", "escrow_dispute"] },
    },
  ];
  el("x4-hs-out").textContent = JSON.stringify({ mode: "offline-simulation", steps }, null, 2);
  const chip = el("x4-hs-state");
  chip.textContent = lang === "vi" ? "Mô phỏng: 401 -> 403 -> 200" : "Simulated: 401 -> 403 -> 200";
  chip.className = "x4-chip is-ok";
}

el("btn-x4-atp-read")?.addEventListener("click", queryLiveAtpEscrow);
el("btn-x4-hs-live")?.addEventListener("click", runMcpHandshakeLive);
el("btn-x4-hs-sim")?.addEventListener("click", runMcpHandshakeSim);
if (el("x4-atp-escrow-id")) el("x4-atp-escrow-id").value = DEFAULT_ESCROW_ID;

const savedLang = (() => {
  try { return localStorage.getItem("bell_wallet_lang") || localStorage.getItem("bell_lang"); } catch { return null; }
})();
applyLang(savedLang === "vi" ? "vi" : "en");
renderMcpConfig();
