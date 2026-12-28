// Pure formatting helpers extracted from extension/popup.js (v4.7.0 modularization).

export function shortAddr(addr) {
  const s = String(addr || "").trim();
  return s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-6)}` : (s || "—");
}

export function statusBytesToHex(raw, toHexFn) {
  if (!raw) return "";
  if (typeof raw === "string") return raw.replace(/^0x/i, "").toLowerCase();
  return toHexFn(new Uint8Array(raw)).toLowerCase();
}
