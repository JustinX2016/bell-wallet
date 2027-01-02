// Bell Wallet v4.7.0 - 0-Gas Passkey Signer Bridge (FIDO2 P-256, Zero CDN)
// Runs on verified HTTPS RP ID (bell.astroteam.site) so iPhone Face ID, Android Fingerprint,
// or Chrome Bluetooth Hybrid QR can register (with Proof-of-Possession) and sign capped
// Stellar Protocol 30 secp256r1 challenges for Bell Wallet Extension.

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_HALF_N = P256_N >> 1n;

const el = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const sid = (params.get("s") || params.get("sid") || "").trim().toLowerCase();
const isHybridMode = params.get("hybrid") === "1";
const initialCancelToken = (params.get("t") || params.get("token") || "").trim();
const hashParams = new URLSearchParams(String(location.hash || "").replace(/^#/, ""));
const submitSecret = (hashParams.get("k") || "").trim();
if ((submitSecret || initialCancelToken) && window.history && typeof window.history.replaceState === "function") {
  const cleanSearch = new URLSearchParams();
  if (sid) cleanSearch.set("s", sid);
  if (isHybridMode) cleanSearch.set("hybrid", "1");
  const qs = cleanSearch.toString();
  window.history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}`);
}

let session = null;
// Retained in memory if Step 1 (create) succeeds and browser requires a fresh tap for Step 2 (PoP get)
let pendingRegister = null;

function toHex(b) {
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}

function fromHex(h) {
  const c = String(h || "").trim();
  if (c.length % 2 !== 0 || (c.length > 0 && !/^[0-9a-f]+$/i.test(c))) {
    throw new Error("Invalid hex payload");
  }
  const out = new Uint8Array(c.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(c.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function toBigInt(b) {
  let v = 0n;
  for (const x of b) v = (v << 8n) | BigInt(x);
  return v;
}

function bigTo32(v) {
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i -= 1) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
}

function derToCompactLowS(derBuf) {
  const b = new Uint8Array(derBuf);
  // v4.1.0: strict DER bounds/tag validation before slicing (malformed/truncated DER previously
  // produced out-of-range r||s values that could be relayed as garbage signatures).
  if (b.length < 8 || b.length > 80) throw new Error("Invalid DER signature length");
  if (b[0] !== 0x30) throw new Error("Invalid DER SEQUENCE tag");
  const seqLen = b[1];
  if (seqLen < 6 || b.length < 2 + seqLen) throw new Error("Invalid DER SEQUENCE length");
  let off = 2;
  if (b[off] !== 0x02) throw new Error("Invalid DER INTEGER (r) tag");
  const rLen = b[off + 1];
  if (rLen < 1 || rLen > 33 || off + 2 + rLen > 2 + seqLen) throw new Error("Invalid DER r length");
  const rRaw = b.slice(off + 2, off + 2 + rLen);
  off = off + 2 + rLen;
  if (b[off] !== 0x02) throw new Error("Invalid DER INTEGER (s) tag");
  const sLen = b[off + 1];
  if (sLen < 1 || sLen > 33 || off + 2 + sLen > 2 + seqLen) throw new Error("Invalid DER s length");
  const sRaw = b.slice(off + 2, off + 2 + sLen);
  const r = toBigInt(rRaw);
  let s = toBigInt(sRaw);
  if (r <= 0n || r >= P256_N || s <= 0n || s >= P256_N) throw new Error("DER r/s out of P-256 range");
  if (s > P256_HALF_N) s = P256_N - s;
  const out = new Uint8Array(64);
  out.set(bigTo32(r), 0);
  out.set(bigTo32(s), 32);
  return out;
}

// Extracts 65-byte uncompressed P-256 public key (0x04 || X || Y) from WebAuthn attestation response
function extractPk65(response) {
  if (typeof response.getPublicKey === "function") {
    const spkiBuf = response.getPublicKey();
    if (spkiBuf) {
      const spki = new Uint8Array(spkiBuf);
      // v4.1.0: only accept a genuine uncompressed P-256 SPKI (id-ecPublicKey OID DER prefix)
      // instead of trusting "the last 65 bytes".
      const P256_SPKI_PREFIX = [0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07];
      const hasPrefix = spki.length === 91
        && P256_SPKI_PREFIX.every((v, i) => spki[i] === v)
        && spki[26] === 0x03 && spki[27] === 0x42 && spki[28] === 0x00 && spki[29] === 0x04;
      if (hasPrefix) return spki.slice(26 + 3);
    }
  }
  // Fallback for older mobile Safari: parse COSE P-256 (-2: x, -3: y) directly from authenticatorData
  if (typeof response.getAuthenticatorData === "function") {
    const ad = new Uint8Array(response.getAuthenticatorData());
    if (ad.length > 55 && (ad[32] & 0x40) !== 0) {
      const credIdLen = (ad[53] << 8) | ad[54];
      if (55 + credIdLen < ad.length) {
        const cose = ad.slice(55 + credIdLen);
        let x = null;
        let y = null;
        for (let i = 0; i <= cose.length - 35; i += 1) {
          if (!x && cose[i] === 0x21 && cose[i + 1] === 0x58 && cose[i + 2] === 0x20) {
            x = cose.slice(i + 3, i + 35);
          }
          if (!y && cose[i] === 0x22 && cose[i + 1] === 0x58 && cose[i + 2] === 0x20) {
            y = cose.slice(i + 3, i + 35);
          }
        }
        if (x && y) {
          const out = new Uint8Array(65);
          out[0] = 0x04;
          out.set(x, 1);
          out.set(y, 33);
          return out;
        }
      }
    }
  }
  throw new Error("Could not extract P-256 public key from authenticator");
}

function detectDeviceLabel() {
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "iPhone (Face ID / Touch ID)";
  if (/iPad/i.test(ua)) return "iPad (Passkey)";
  if (/Android/i.test(ua)) return "Android (Biometrics)";
  if (/Mac/i.test(ua)) return "Mac (Touch ID)";
  if (/Windows/i.test(ua)) return isHybridMode ? "Phone Hybrid Passkey" : "Windows Hello";
  return "Mobile Passkey";
}

function setStatus(msg, cls = "") {
  const node = el("pk-status");
  node.textContent = msg;
  node.className = `pk-status ${cls}`.trim();
}

function showSuccess(msg) {
  const emb = el("pk-emblem");
  emb.classList.add("is-done");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "30");
  svg.setAttribute("height", "30");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", "M5 13l4 4L19 7");
  svg.appendChild(p);
  emb.replaceChildren(svg);
  el("pk-title").textContent = "Proof Sent to Extension";
  el("pk-sub").textContent = msg;
  el("pk-actions").classList.add("hidden");
  setStatus("You can return to Bell Wallet Extension now.", "is-ok");
}

async function runWebAuthn(preferCrossPlatform) {
  if (!session) return;
  if (!window.PublicKeyCredential) {
    setStatus("WebAuthn Passkeys are not supported in this browser.", "is-danger");
    return;
  }
  const btn = el("btn-pk-auth");
  const btnPlat = el("btn-pk-platform");
  btn.disabled = true;
  if (btnPlat) btnPlat.disabled = true;

  try {
    const challenge = fromHex(session.challengeHex);
    const rpId = location.hostname;
    let payload;

    if (session.action === "register") {
      // Step 1/2: Create hardware-backed P-256 credential (skip if already created and awaiting Step 2 tap)
      if (!pendingRegister) {
        setStatus("Step 1/2: Creating hardware P-256 passkey…", "is-info");
        const authSel = { userVerification: "required" };
        if (preferCrossPlatform) authSel.authenticatorAttachment = "cross-platform";
        const pubKeyOpts = {
          rp: { name: "Bell Wallet", id: rpId },
          user: {
            id: new TextEncoder().encode(session.walletId.slice(0, 24)),
            name: `${session.label || "Bell Wallet"} (${session.walletId.slice(0, 6)})`,
            displayName: session.label || "Bell Wallet",
          },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
          authenticatorSelection: authSel,
          challenge,
          timeout: 90_000,
        };
        if (preferCrossPlatform) pubKeyOpts.hints = ["hybrid"];
        const cred = await navigator.credentials.create({ publicKey: pubKeyOpts });
        const pk65 = extractPk65(cred.response);
        pendingRegister = {
          rawId: cred.rawId,
          pk65Hex: toHex(pk65),
          credIdHex: toHex(cred.rawId),
          preferCrossPlatform,
          deviceLabel: preferCrossPlatform ? "Phone Hybrid Passkey (QR)" : detectDeviceLabel(),
        };
      }

      // Step 2/2: Immediate cryptographic Proof-of-Possession assertion over the session challenge
      // Extension verifies this P-256 signature + UV flag locally via WebCrypto before submitting set_passkey on-chain.
      setStatus("Step 2/2: Confirm biometric proof of possession…", "is-info");
      const useHybrid = pendingRegister.preferCrossPlatform;
      const popOpts = {
        challenge,
        rpId,
        allowCredentials: [{
          id: pendingRegister.rawId,
          type: "public-key",
          transports: useHybrid ? ["hybrid", "internal"] : ["internal", "hybrid"],
        }],
        userVerification: "required",
        timeout: 90_000,
      };
      if (useHybrid) popOpts.hints = ["hybrid"];
      const popAssertion = await navigator.credentials.get({ publicKey: popOpts });
      payload = {
        pk65Hex: pendingRegister.pk65Hex,
        credIdHex: pendingRegister.credIdHex,
        authDataHex: toHex(popAssertion.response.authenticatorData),
        clientDataJsonHex: toHex(popAssertion.response.clientDataJSON),
        sigHex: toHex(derToCompactLowS(popAssertion.response.signature)),
        deviceLabel: pendingRegister.deviceLabel,
      };
      pendingRegister = null;
    } else {
      setStatus("Waiting for biometric confirmation…", "is-info");
      const getOpts = {
        challenge,
        rpId,
        userVerification: "required",
        timeout: 90_000,
      };
      if (session.credIdHex) {
        getOpts.allowCredentials = [{
          id: fromHex(session.credIdHex),
          type: "public-key",
          transports: preferCrossPlatform ? ["hybrid", "internal"] : ["internal", "hybrid"],
        }];
      }
      if (preferCrossPlatform) getOpts.hints = ["hybrid"];
      const assertion = await navigator.credentials.get({ publicKey: getOpts });
      payload = {
        authDataHex: toHex(assertion.response.authenticatorData),
        clientDataJsonHex: toHex(assertion.response.clientDataJSON),
        sigHex: toHex(derToCompactLowS(assertion.response.signature)),
        deviceLabel: preferCrossPlatform ? "Phone Hybrid Passkey (QR)" : detectDeviceLabel(),
      };
    }

    const r = await fetch(`/api/passkey-bridge/${encodeURIComponent(sid)}/complete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...payload, ...(submitSecret ? { submitSecret } : {}) }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || `Bridge error (${r.status})`);

    showSuccess(
      session.action === "register"
        ? "Your mobile Passkey public key and Proof-of-Possession signature were sent to Bell Wallet Extension for local verification and on-chain registration."
        : "Your hardware P-256 signature was sent back to Bell Wallet Extension.",
    );
  } catch (err) {
    btn.disabled = false;
    if (btnPlat) btnPlat.disabled = false;
    if (pendingRegister && session.action === "register") {
      btn.textContent = "Step 2/2: Confirm Proof of Possession";
      setStatus("Passkey created. Tap the button above to complete Step 2/2 biometric proof of possession.", "is-info");
      return;
    }
    setStatus(err?.name === "NotAllowedError" ? "Passkey prompt dismissed or timed out. Tap to try again." : (err?.message || String(err)), "is-danger");
  }
}

async function init() {
  // v4.3.1: the relayer mints a 32-hex-character session id (`randomBytes(16).toString("hex")`).
  // The old 16-character check rejected every valid QR link with "Invalid Passkey Link".
  if (!sid) {
    el("pk-title").textContent = "Passkey Bridge Ready";
    el("pk-sub").textContent = "Start a Passkey session from Bell Wallet Chrome Extension → Settings → Passkey & Mobile Auth to generate a signed session link.";
    return;
  }
  if (!/^[0-9a-f]{16}(?:[0-9a-f]{16})?$/.test(sid)) {
    el("pk-title").textContent = "Invalid Passkey Link";
    el("pk-sub").textContent = "Scan a fresh QR code from Bell Wallet Chrome Extension → Settings → Passkey & Mobile Auth.";
    return;
  }
  try {
    const r = await fetch(`/api/passkey-bridge/${encodeURIComponent(sid)}`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || "Session expired");
    if (d.status === "completed") {
      showSuccess("This Passkey request was already completed.");
      return;
    }
    if (d.status !== "pending") {
      el("pk-title").textContent = "Session Expired";
      el("pk-sub").textContent = "Start a new Passkey request inside Bell Wallet Extension.";
      return;
    }
    if (!["register", "checkin", "send"].includes(String(d.action || ""))) {
      throw new Error("Unsupported passkey action");
    }
    if (!/^[CG][A-Z2-7]{55}$/.test(String(d.walletId || ""))) {
      throw new Error("Invalid wallet identifier in passkey session");
    }
    if (!/^[0-9a-f]{64}$/i.test(String(d.challengeHex || ""))) {
      throw new Error("Invalid 32-byte challenge in passkey session");
    }
    if (d.credIdHex && (String(d.credIdHex).length % 2 !== 0 || String(d.credIdHex).length > 2048 || !/^[0-9a-f]+$/i.test(String(d.credIdHex)))) {
      throw new Error("Invalid credential ID format in passkey session");
    }
    session = d;
    const titles = {
      register: "Link 0-Gas Mobile Passkey",
      checkin: "Biometric 0-Gas Check-In",
      send: "Approve 0-Gas Passkey Send",
    };
    const actLabels = {
      register: "Register secp256r1 Passkey + PoP",
      checkin: "check_in_webauthn (0 XLM)",
      send: "send_passkey_webauthn (0 XLM)",
    };
    el("pk-title").textContent = titles[d.action] || "Bell Wallet 0-Gas Passkey";
    el("pk-act").textContent = actLabels[d.action] || d.action;
    el("pk-wid").textContent = `${d.walletId.slice(0, 8)}…${d.walletId.slice(-6)}`;
    el("pk-sum").textContent = `${d.summary || d.label || "Stellar Protocol 30"} (unverified display note)`;
    const chalEl = el("pk-chal");
    if (chalEl) chalEl.textContent = `${d.challengeHex.slice(0, 12)}…${d.challengeHex.slice(-8)}`;
    el("pk-info").classList.remove("hidden");
    el("pk-actions").classList.remove("hidden");

    const btn = el("btn-pk-auth");
    const btnPlat = el("btn-pk-platform");
    if (isHybridMode) {
      btn.textContent = d.action === "register" ? "Link Phone Passkey (Bluetooth QR)" : "Phone Passkey (Bluetooth QR)";
      btnPlat.classList.remove("hidden");
      btnPlat.textContent = "Use This Device (Windows Hello / Touch ID)";
      btn.addEventListener("click", () => runWebAuthn(true));
      btnPlat.addEventListener("click", () => runWebAuthn(false));
    } else {
      btn.textContent = d.action === "register" ? "Create & Verify Passkey (2 Steps)" : "Approve with Face ID / Fingerprint";
      btn.addEventListener("click", () => runWebAuthn(false));
    }

    el("btn-pk-cancel").addEventListener("click", async () => {
      try {
        const cancelToken = (initialCancelToken || session?.creatorToken || "").trim();
        await fetch(`/api/passkey-bridge/${encodeURIComponent(sid)}/cancel`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ creatorToken: cancelToken }),
        });
      } catch {}
      pendingRegister = null;
      el("pk-actions").classList.add("hidden");
      el("pk-title").textContent = "Request Cancelled";
      el("pk-sub").textContent = "No signature was created.";
    });
  } catch (err) {
    el("pk-title").textContent = "Passkey Session Expired";
    el("pk-sub").textContent = err?.message || "Please request a new QR code in Bell Wallet Extension.";
  }
}

init();
