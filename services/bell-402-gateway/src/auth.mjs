// Bell 402 Gateway - Stellar Wallet Ownership Auth (Ed25519 challenge-response)

import crypto from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { ACCOUNT_ID_RE } from "bell-agent-mcp/soroban-subcard";

export function issueOwnerChallenge(store, address) {
  const clean = String(address || "").trim();
  if (!ACCOUNT_ID_RE.test(clean)) {
    throw new Error("Valid Stellar G... public address is required for auth challenge");
  }
  const nonce = crypto.randomBytes(16).toString("hex");
  const exp = Math.floor(Date.now() / 1000) + 300;
  const message = `Bell-402 Auth\nAddress: ${clean}\nNonce: ${nonce}\nExp: ${exp}`;
  store.issueChallenge(nonce, clean, message, exp);
  return { address: clean, nonce, exp, message };
}

export function verifyOwnerSignature(store, { address, nonce, signatureBase64, adminToken, expectedAdminToken }) {
  // Optional server-side admin bearer token for automated CI / operator maintenance
  if (expectedAdminToken && adminToken) {
    const a = Buffer.from(String(adminToken), "utf8");
    const b = Buffer.from(String(expectedAdminToken), "utf8");
    if (a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b)) {
      return { ok: true, mode: "admin", address: String(address || "admin") };
    }
  }
  const cleanAddr = String(address || "").trim();
  const cleanNonce = String(nonce || "").trim();
  const cleanSig = String(signatureBase64 || "").trim();
  if (!ACCOUNT_ID_RE.test(cleanAddr) || !cleanNonce || !cleanSig) {
    return { ok: false, error: "Missing address, nonce, or Ed25519 signatureBase64" };
  }
  const ch = store.consumeChallenge(cleanNonce);
  if (!ch || ch.address !== cleanAddr) {
    return { ok: false, error: "Invalid or expired auth challenge nonce" };
  }
  try {
    const kp = Keypair.fromPublicKey(cleanAddr);
    const sigBuf = Buffer.from(cleanSig, "base64");
    const valid = kp.verify(Buffer.from(ch.message, "utf8"), sigBuf);
    if (!valid) return { ok: false, error: "Invalid Ed25519 signature" };
    return { ok: true, mode: "ed25519", address: cleanAddr };
  } catch (err) {
    return { ok: false, error: err?.message || "Signature verification error" };
  }
}
