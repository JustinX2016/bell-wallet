// Pure Activity Feed filter helpers extracted from extension/popup.js (v4.7.0 modularization).

// Keep every real transaction (Standard, Quantum Vault, session echoes, v4.5 actions) visible.
// Only drop pure zero-amount trustline clutter.
export function activityIsNoise(ev) {
  if (!ev) return true;
  if (ev.session) return false;
  if (
    ev.kind === "vault_action"
    || ev.kind === "deposit"
    || ev.kind === "swap"
    || ev.kind === "send"
    || ev.kind === "receive"
    || ev.kind === "create_account"
  ) {
    return false;
  }
  return ev.kind === "trustline" && !ev.amountText;
}

// One feed, explicit Standard (G…) vs Quantum Vault (C…) scope.
export function activityMatchesScope(ev, scope) {
  if (scope === "vault") return ev.source === "vault";
  if (scope === "standard") return ev.source !== "vault";
  return true;
}
