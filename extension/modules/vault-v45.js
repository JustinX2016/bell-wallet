// Pure v4.5+ Quantum Vault helpers extracted from extension/popup.js (v4.7.0 modularization).

export function isV45ContractStatus(st) {
  return Boolean(st && typeof st === "object" && typeof st.swap_router_set === "boolean");
}

export function formatPendingSendCountdown(executeAfter, currentLedger) {
  const rem = Math.max(0, Number(executeAfter || 0) - Number(currentLedger || 0));
  if (rem <= 0) return "Ready to execute";
  const sec = rem * 5;
  return `${rem} ledger${rem === 1 ? "" : "s"} (~${sec}s)`;
}
