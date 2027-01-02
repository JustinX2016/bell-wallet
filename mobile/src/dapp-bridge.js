// Bell Wallet Android (v4.8.0) - WalletConnect v2 & SEP-43 Mobile dApp Bridge
// Pure ES module (safe in WebView & Node tests). Strictly validates HTTPS origins,
// enforces same-origin callback matching, and simulates Soroban RPC before approval.

const ALLOWED_METHODS = new Set(["getAddress", "signTransaction", "signAuthEntry"]);
const MAX_XDR_LEN = 16384;

const PASSPHRASE_TO_NETWORK = {
  "Test SDF Network ; September 2015": "testnet",
  "Public Global Stellar Network ; September 2015": "mainnet",
};

const RPC_BY_NETWORK = {
  testnet: "https://soroban-testnet.stellar.org",
  mainnet: "https://mainnet.sorobanrpc.com",
};

function isSafeHttpsOriginUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  const host = u.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
  if (!host) return false;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::"
  ) {
    return false;
  }
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return false;
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
  }
  if (host.includes(":")) {
    if (
      host.startsWith("::") ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      /^fe[89ab][0-9a-f]:/.test(host)
    ) {
      return false;
    }
  }
  return true;
}

function formatStroopsExact(rawStroops, minDecimals = 5) {
  const clean = String(rawStroops || "0").trim();
  if (!/^\d+$/.test(clean)) return "0.00000";
  const s = BigInt(clean);
  const whole = s / 10_000_000n;
  let frac = (s % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "");
  if (minDecimals > 0 && frac.length < minDecimals) frac = frac.padEnd(minDecimals, "0");
  return frac ? `${whole.toString()}.${frac}` : whole.toString();
}

/**
 * Parse a WalletConnect v2 pairing URI (`wc:<64hex>@2?...`) or a Bell SEP-43 deep link
 * (`bellwallet://dapp/connect?...` or `bellwallet://dapp/sign?...`).
 */
export function parseDappRequestUri(raw) {
  const txt = String(raw || "").trim();
  if (!txt || txt.length > 24000) return null;

  // 1. WalletConnect v2 pairing URI
  const wcMatch = txt.match(/^wc:([0-9a-f]{64})@2\?(.+)$/i);
  if (wcMatch) {
    try {
      const params = new URLSearchParams(wcMatch[2]);
      const relay = (params.get("relay-protocol") || "").trim().toLowerCase();
      const symKey = (params.get("symKey") || "").trim();
      if (!relay || !/^[0-9a-f]{64}$/i.test(symKey)) return null;
      return {
        kind: "wc2_pair",
        topic: wcMatch[1].toLowerCase(),
        relayProtocol: relay,
        symKey: symKey.toLowerCase(),
        uri: txt,
      };
    } catch {
      return null;
    }
  }

  // 2. Bell SEP-43 deep link (`bellwallet://dapp/connect` or `bellwallet://dapp/sign`)
  if (/^bellwallet:\/\/dapp\/(connect|sign)\b/i.test(txt)) {
    let u;
    try {
      u = new URL(txt);
    } catch {
      return null;
    }
    const action = u.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
    const originRaw = (u.searchParams.get("origin") || "").trim();
    const callbackRaw = (u.searchParams.get("callback") || "").trim();
    const requestId = (u.searchParams.get("requestId") || "").trim();
    if (!isSafeHttpsOriginUrl(originRaw) || !isSafeHttpsOriginUrl(callbackRaw)) return null;

    const originUrl = new URL(originRaw);
    const callbackUrl = new URL(callbackRaw);
    // Strict anti-hijack rule: callback MUST share the exact origin of the requesting dApp
    if (callbackUrl.origin !== originUrl.origin) return null;
    if (!requestId || !/^[a-zA-Z0-9_-]{4,80}$/.test(requestId)) return null;

    if (action === "connect") {
      return {
        kind: "dapp_connect",
        origin: originUrl.origin,
        host: originUrl.host,
        callback: callbackUrl.toString(),
        requestId,
        method: "getAddress",
        appName: String(u.searchParams.get("appName") || originUrl.host).slice(0, 64),
        network: "testnet",
      };
    }

    if (action === "sign") {
      const method = (u.searchParams.get("method") || "").trim();
      if (!ALLOWED_METHODS.has(method) || method === "getAddress") return null;
      const passphrase = (u.searchParams.get("networkPassphrase") || "").trim();
      const network = PASSPHRASE_TO_NETWORK[passphrase];
      if (!network) return null;
      const xdr = (u.searchParams.get("xdr") || "").trim();
      if (!xdr || xdr.length > MAX_XDR_LEN || !/^[A-Za-z0-9+/=]+$/.test(xdr)) return null;
      return {
        kind: "dapp_sign",
        origin: originUrl.origin,
        host: originUrl.host,
        callback: callbackUrl.toString(),
        requestId,
        method,
        xdr,
        networkPassphrase: passphrase,
        network,
      };
    }
  }

  return null;
}

/**
 * Simulate a Soroban transaction XDR via the pinned RPC endpoint prior to user confirmation.
 */
export async function simulateDappTransaction({ xdr, network = "testnet", fetchImpl = globalThis.fetch }) {
  const rpcUrl = RPC_BY_NETWORK[network === "mainnet" ? "mainnet" : "testnet"];
  if (!xdr || typeof xdr !== "string" || xdr.length > MAX_XDR_LEN) {
    return { ok: false, minResourceFee: "", costSummary: "", error: "Invalid XDR payload." };
  }
  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(8_000)
      : undefined;
  try {
    const res = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      redirect: "error",
      signal,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "simulateTransaction",
        params: { transaction: xdr },
      }),
    });
    if (!res.ok) {
      return { ok: false, minResourceFee: "", costSummary: "", error: `RPC HTTP ${res.status}` };
    }
    const data = await res.json();
    if (data?.error) {
      return { ok: false, minResourceFee: "", costSummary: "", error: String(data.error.message || "Simulation failed") };
    }
    const sim = data?.result || {};
    if (sim.error) {
      return { ok: false, minResourceFee: "", costSummary: "", error: String(sim.error) };
    }
    const fee = String(sim.minResourceFee || "0");
    const xlm = formatStroopsExact(fee, 5);
    return {
      ok: true,
      minResourceFee: fee,
      costSummary: `Est. resource fee: ${xlm} XLM (${fee} stroops)`,
      error: "",
    };
  } catch (err) {
    return { ok: false, minResourceFee: "", costSummary: "", error: String(err?.message || "Simulation unavailable") };
  }
}

/**
 * Construct a verified same-origin HTTPS callback URL for SEP-43 approval/rejection.
 */
export function buildDappCallbackUrl({ callback, requestId, status, result = "", error = "" }) {
  if (!isSafeHttpsOriginUrl(callback)) return null;
  const u = new URL(callback);
  u.searchParams.set("requestId", String(requestId || ""));
  u.searchParams.set("status", status === "approved" ? "approved" : "rejected");
  if (status === "approved" && result) u.searchParams.set("result", String(result));
  if (status !== "approved" && error) u.searchParams.set("error", String(error).slice(0, 160));
  return u.toString();
}
