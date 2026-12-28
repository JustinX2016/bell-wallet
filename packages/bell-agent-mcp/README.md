# Bell Agent Wallet (`bell-agent-mcp`)

Scoped **AI Agent Sub-Card** toolkit for **Bell Wallet** on Stellar Protocol 30 (Soroban):
- **Zero-dependency MCP stdio server** (`2024-11-05` & `2025-03-26`) for Claude Desktop, Cursor, and Antigravity.
- **Autonomous HTTP 402 (`x402`) client** settling via on-chain `subcard_pay` with `X-Payment-Tx` + `X-PAYMENT` proof headers.
- **Merchant verification middleware** with on-chain Soroban settlement checks, atomic TOCTOU lock, and permanent HTTP `409` anti-replay protection.
- **Developer CLI** (`bell-agent`).

> **Security Rule (Non-Negotiable)**  
> `BELL_AGENT_SECRET` holds **ONLY** a scoped Sub-Card holder keypair (`G...`/`S...`). **NEVER** configure your Vault owner secret, ML-DSA-44 key, or 12/24-word mnemonic. The client enforces local ceilings, merchant allowlists, Vault frozen/duress checks, and blocks signing if the configured key matches `status().owner`.

---

## Quickstart (EN)

### 1. Connect to Claude Desktop / Cursor / Antigravity

Generate a safe template (never leaks real secrets):

```bash
node packages/bell-agent-mcp/src/cli.mjs mcp-config --client claude-desktop
```

Paste into your MCP client config:

```json
{
  "mcpServers": {
    "bell-agent-wallet": {
      "command": "node",
      "args": ["packages/bell-agent-mcp/src/mcp-server.mjs"],
      "env": {
        "BELL_WALLET_ID": "CBNOZRBHA7FGQ65NXHD3LZ533AKF362KU5FFERJKDFZGIP7DCB7VDJW2",
        "BELL_AGENT_SECRET": "<S..._SCOPED_SUBCARD_HOLDER_KEY_ONLY>",
        "BELL_NETWORK": "testnet",
        "BELL_RPC_URL": "https://soroban-testnet.stellar.org",
        "BELL_AGENT_MAX_PAY_XLM": "2.0"
      }
    }
  }
}
```

Optional environment variables:
- `BELL_AGENT_ALLOWED_MERCHANTS`: comma-separated local merchant allowlist (intersected with on-chain `allowed_recipients`).
- `BELL_NETWORK_PASSPHRASE`: override passphrase.
- `BELL_AGENT_MAX_PAY_USDC` (defaults conservatively to `1.0`, capped by XLM ceiling) / `BELL_AGENT_MAX_PAY_STROOPS`: per-request ceilings for non-XLM assets.

### 2. MCP Tools Exposed

| Tool | Purpose |
| --- | --- |
| `bell_agent_status` | Agent key, bound Vault (`C...`), live `get_subcard` budget/window/whitelist, frozen/duress state, XLM gas balance |
| `bell_agent_pay_subcard` | Pay a whitelisted merchant via `subcard_pay` (`dry_run` + local ceiling + allowlist guard) |
| `bell_agent_fetch_x402` | Call any URL; on HTTP `402`, inspect invoice, verify policy, optionally `auto_pay: true`, retry with `X-Payment-Tx` & `X-PAYMENT` |
| `bell_agent_mcp_config` | Emit ready-to-paste MCP config JSON with safe env var placeholders |

### 3. Merchant 3-Line x402 Setup

```js
import { createBellX402Middleware } from "./packages/bell-agent-mcp/src/x402-middleware.mjs";

const x402 = createBellX402Middleware({
  payTo: "G_MERCHANT_PUBLIC_KEY",
  amountStroops: 10_000_000n, // 1.00 XLM
  asset: "XLM",
  persistFile: "./data/x402-used.json", // permanent HTTP 409 anti-replay
});

app.get("/api/x402/intel", x402, (req, res) => res.json({ ok: true, receipt: req.x402Receipt }));
```

### 4. CLI & Tests

```bash
node packages/bell-agent-mcp/src/cli.mjs status
node packages/bell-agent-mcp/src/cli.mjs fetch https://bell.astroteam.site/api/x402/market-intel
node packages/bell-agent-mcp/src/cli.mjs serve-demo --port 8799
node --test packages/bell-agent-mcp/test/agent-mcp.test.mjs
```

---

## Tóm tắt nhanh (VI)

**Bell Agent Wallet (`bell-agent-mcp`)** cho phép AI Agent (Claude Desktop, Cursor, Antigravity) tự động thanh toán API chuẩn **HTTP 402 (`x402`)** bằng **Sub-Card có giới hạn ngân sách & whitelist thương nhân on-chain** của Bell Wallet trên Stellar Soroban:
- **An toàn tuyệt đối**: chỉ cấp khóa riêng `BELL_AGENT_SECRET` của **Sub-Card** (KHÔNG bao giờ dùng khóa chủ Vault, khóa ML-DSA-44 hay mnemonic). Trước khi ký luôn kiểm tra trần `BELL_AGENT_MAX_PAY_XLM`, whitelist merchant, trạng thái `frozen`/`duress` và chặn nếu trùng khóa chủ Vault.
- **MCP Server không phụ thuộc ngoài** (`src/mcp-server.mjs`): giao tiếp JSON-RPC 2.0 qua stdio với 4 tool (`bell_agent_status`, `bell_agent_pay_subcard`, `bell_agent_fetch_x402`, `bell_agent_mcp_config`).
- **Middleware cho Merchant 3 dòng** (`src/x402-middleware.mjs`): trả HTTP `402` chuẩn, xác minh giao dịch trên chuỗi Soroban, khóa TOCTOU và chặn replay bằng HTTP `409`.
- **Chạy kiểm thử**: `node --test packages/bell-agent-mcp/test/agent-mcp.test.mjs`.
