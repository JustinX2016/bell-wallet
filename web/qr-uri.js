// Pure browser- and Node-safe Stellar QR / SEP-0007 payment URI parser.
// Extracted from retired web/app/native-bridge.js in v4.7.0.

export function parseStellarQr(raw) {
  const txt = String(raw || "").trim();
  if (/^[GC][A-Z2-7]{55}$/.test(txt)) return { destination: txt, amount: "" };
  try {
    if (txt.toLowerCase().startsWith("web+stellar:pay")) {
      const q = txt.includes("?") ? txt.slice(txt.indexOf("?") + 1) : "";
      const params = new URLSearchParams(q);
      const dest = (params.get("destination") || "").trim();
      const amt = (params.get("amount") || "").trim();
      if (/^[GC][A-Z2-7]{55}$/.test(dest)) return { destination: dest, amount: amt };
    }
  } catch { /* fall through */ }
  const match = txt.match(/[GC][A-Z2-7]{55}/);
  if (match) return { destination: match[0], amount: "" };
  return null;
}
