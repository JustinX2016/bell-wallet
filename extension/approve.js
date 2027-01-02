import { ml_dsa44 } from "./vendor/pq-bundle.js";
import { decryptPqSecret, fromHex, getAccountKey, hasPinVault, toHex, unlockPinVault } from "./crypto-ux.js";
import { CONTEXT_BYTES, CONTEXT_STR, getNet } from "./soroban-client.js";
import { WALLET_CONFIG } from "./config.js";
import { assessApprovalRisk } from "./modules/risk-radar.js";

const params = new URLSearchParams(location.search);
const reqId = params.get("reqId") || "";
const el = (id) => document.getElementById(id);

let pending = null;
let wallet = null;
let activeNet = getNet("testnet");
let needPasscode = false;

// v4.1.0: off-chain signatures are domain-separated from on-chain `__check_auth` /
// `authorize_guardian` (CONTEXT "bell-wallet-v2") to kill cross-protocol replay.
const OFFCHAIN_CONTEXT_STR = "bell-wallet-offchain-msg-v1";
const OFFCHAIN_CONTEXT = new TextEncoder().encode(OFFCHAIN_CONTEXT_STR);
// SEP-0053 standard prefix for Stellar signed messages.
const SEP53_PREFIX_STR = "Stellar Signed Message:\n";
const SEP53_PREFIX = new TextEncoder().encode(SEP53_PREFIX_STR);

function sep53Payload(message) {
  const msg = new TextEncoder().encode(String(message || ""));
  const out = new Uint8Array(SEP53_PREFIX.length + msg.length);
  out.set(SEP53_PREFIX, 0);
  out.set(msg, SEP53_PREFIX.length);
  return out;
}

function describeAsset(asset) {
  try {
    if (!asset) return undefined;
    if (asset.isNative && asset.isNative()) return "XLM (native)";
    return `${asset.getCode ? asset.getCode() : "?"}:${asset.getIssuer ? asset.getIssuer() : "?"}`;
  } catch { return "unknown"; }
}

/** v4.1.0 / v4.7.1: full, honest operation preview (asset, source, memo, fee-bump sponsor/fee, dangerous ops). */
function describeTx(tx) {
  try {
    const isFeeBump = Boolean(tx.innerTransaction);
    const inner = tx.innerTransaction || tx;
    const operations = (inner.operations || []).map((o) => {
      try {
        const out = { type: o.type, source: o.source || inner.source };
        if (o.destination) out.destination = String(o.destination);
        if (o.amount !== undefined) out.amount = String(o.amount);
        if (o.startingBalance !== undefined) out.amount = String(o.startingBalance);
        const asset = describeAsset(o.asset);
        if (asset) out.asset = asset;
        if (o.sendAsset) out.sendAsset = describeAsset(o.sendAsset);
        if (o.sendAmount !== undefined) out.sendAmount = String(o.sendAmount);
        if (o.sendMax !== undefined) out.sendMax = String(o.sendMax);
        if (o.destAsset) out.destAsset = describeAsset(o.destAsset);
        if (o.destMin !== undefined) out.destMin = String(o.destMin);
        if (o.destAmount !== undefined) out.destAmount = String(o.destAmount);
        if (o.selling) out.selling = describeAsset(o.selling);
        if (o.buying) out.buying = describeAsset(o.buying);
        if (o.buyAmount !== undefined) out.buyAmount = String(o.buyAmount);
        if (o.price !== undefined) out.price = typeof o.price === "object" && o.price !== null ? `${o.price.n}/${o.price.d}` : String(o.price);
        if (o.offerId !== undefined) out.offerId = String(o.offerId);
        if (o.line) out.asset = describeAsset(o.line);
        if (o.limit !== undefined) out.limit = String(o.limit);
        if (o.type === "setOptions") {
          out.dangerous = "CHANGES SIGNERS / THRESHOLDS / MASTER WEIGHT";
          if (o.masterWeight !== undefined) out.masterWeight = o.masterWeight;
          if (o.lowThreshold !== undefined) out.lowThreshold = o.lowThreshold;
          if (o.medThreshold !== undefined) out.medThreshold = o.medThreshold;
          if (o.highThreshold !== undefined) out.highThreshold = o.highThreshold;
          if (o.signer) out.signer = o.signer;
        }
        if (o.type === "accountMerge") out.dangerous = "MERGES ACCOUNT — 100% OF FUNDS LEAVE";
        if (o.type === "beginSponsoringFutureReserves") {
          out.dangerous = "SPONSORS ANOTHER ACCOUNT'S RESERVES (LOCKED XLM)";
          if (o.sponsoredId) out.sponsoredId = String(o.sponsoredId);
        }
        if (o.type === "createClaimableBalance") {
          out.dangerous = "LOCKS FUNDS IN CLAIMABLE BALANCE";
          if (Array.isArray(o.claimants)) {
            out.claimants = o.claimants.map((c) => String(c?.destination || c));
          }
        }
        if (o.type === "liquidityPoolDeposit" || o.type === "liquidityPoolWithdraw") {
          if (o.liquidityPoolId) out.liquidityPoolId = String(o.liquidityPoolId);
          if (o.maxAmountA !== undefined) out.maxAmountA = String(o.maxAmountA);
          if (o.maxAmountB !== undefined) out.maxAmountB = String(o.maxAmountB);
          if (o.minAmountA !== undefined) out.minAmountA = String(o.minAmountA);
          if (o.minAmountB !== undefined) out.minAmountB = String(o.minAmountB);
        }
        if (o.type === "manageData") {
          if (o.name !== undefined) out.dataName = String(o.name);
          if (o.value !== undefined) out.dataValue = o.value === null ? null : "[bytes]";
        }
        if (o.type === "bumpSequence" && o.bumpTo !== undefined) out.bumpTo = String(o.bumpTo);
        if (o.type === "clawback" || o.type === "clawbackClaimableBalance") out.dangerous = "CLAWS BACK ASSET BALANCE";
        if (String(o.type).startsWith("revoke")) out.dangerous = "REVOKES LEDGER SPONSORSHIP";
        if (o.type === "invokeHostFunction") {
          out.note = "Soroban contract invocation (arbitrary contract logic)";
          try {
            const cf = o.func?.invokeContract?.();
            if (cf) {
              out.contractId = window.StellarSdk.Address.fromScAddress(cf.contractAddress()).toString();
              out.functionName = cf.functionName().toString("utf8");
              out.args = (cf.args() || []).map(safeScValToJs);
            } else {
              const hostFnName = o.func?.switch?.()?.name || "";
              if (hostFnName) out.functionName = hostFnName;
            }
          } catch { /* non-invokeContract host fn */ }
          // CRIT-02: Decode embedded SorobanAuthorizationEntry trees so dApps cannot hide `approve`/`upgrade` inside `o.auth`.
          if (Array.isArray(o.auth) && o.auth.length > 0) {
            out.authEntries = o.auth.map((entry) => {
              try {
                return decodeInvocationNode(entry.rootInvocation?.(), 0);
              } catch {
                return { functionName: "unparseable_auth_entry" };
              }
            }).filter(Boolean);
          }
        }
        if (o.type === "changeTrust") out.note = o.limit === "0" ? "Removes a trustline" : "Adds/updates a trustline";
        if (o.type === "payment" || o.type === "createAccount") out.note = "Moves funds";
        return out;
      } catch { return { type: o.type }; }
    });
    const memo = inner.memo && inner.memo.value ? `${inner.memo.type}:${inner.memo.value}` : "";
    return {
      network: `${activeNet.label} (${activeNet.network})`,
      source: inner.source,
      fee: String(inner.fee ?? ""),
      feeBump: isFeeBump ? "YES — fee-bump wrapper present" : "no",
      ...(isFeeBump ? { feeBumpFee: String(tx.fee ?? ""), feeSource: String(tx.feeSource ?? "") } : {}),
      timeBounds: inner.timeBounds || null,
      memo,
      operations,
      warnings: operations.filter((o) => o.dangerous).map((o) => `${o.type}: ${o.dangerous}`),
    };
  } catch (e) {
    return { network: activeNet.label, error: `preview failed: ${e?.message || "unknown"}` };
  }
}

function resolveAndClose(payload) {
  chrome.runtime.sendMessage({ type: "EXT_RESOLVE_PENDING", reqId, ...payload }, () => { window.close(); });
}

/** v4.1.0: fetch the signing secret one-shot from the service worker's RAM (never from the payload). */
function requestSigningSecret() {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "EXT_GET_SIGNING_SECRET", reqId }, (r) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message || "Signing channel failed"));
        return;
      }
      if (!r || !r.ok || !r.ownerSecret) {
        reject(new Error((r && r.error) || "Signing secret unavailable — unlock Bell Wallet again."));
        return;
      }
      resolve(String(r.ownerSecret));
    });
  });
}

function renderRiskRadar(input) {
  const box = el("risk-radar-box");
  if (!box) return;
  const known = {
    walletId: activeNet.id === "testnet" ? WALLET_CONFIG.walletId : undefined,
    nativeSac: activeNet.nativeSac,
    circleUsdcSac: activeNet.usdcSac,
    swapRouterId: activeNet.swapRouterId || (activeNet.id === "testnet" ? WALLET_CONFIG.swapRouterId : undefined),
    yieldPoolId: activeNet.yieldPoolId || (activeNet.id === "testnet" ? WALLET_CONFIG.yieldPoolId : undefined),
    kernelId: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.kernelId : undefined,
    registryId: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.registryId : undefined,
    adaptive: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.modules?.adaptivePolicy?.id : undefined,
    canary: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.modules?.canaryGuard?.id : undefined,
    escrow: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.modules?.agentEscrow?.id : undefined,
    passkey: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.modules?.passkeyValidator?.id : undefined,
    velocity: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.modules?.velocityGuard?.id : undefined,
    gasSponsor: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.modules?.gasSponsor?.id : undefined,
    moneyPipes: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.modules?.moneyPipes?.id : undefined,
    socialRecovery: activeNet.id === "testnet" ? WALLET_CONFIG.vaultOs?.modules?.socialRecovery?.id : undefined,
  };
  const res = assessApprovalRisk({ ...input, knownContracts: known });
  box.classList.remove("hidden", "is-safe", "is-caution", "is-danger");
  box.classList.add(res.level === "DANGER" ? "is-danger" : (res.level === "CAUTION" ? "is-caution" : "is-safe"));
  const head = el("risk-radar-head");
  const pill = el("risk-radar-pill");
  if (head) head.textContent = res.headline;
  if (pill) {
    pill.textContent = `${res.level} · ${res.score}`;
    pill.className = `row-badge${res.level === "SAFE" ? " on" : (res.level === "DANGER" ? " off" : "")}`;
  }
  const sumUl = el("risk-radar-summary");
  if (sumUl) {
    sumUl.replaceChildren();
    for (const s of res.plainSummary) {
      const li = document.createElement("li");
      li.textContent = s;
      sumUl.appendChild(li);
    }
  }
  const rUl = el("risk-radar-reasons");
  if (rUl) {
    rUl.replaceChildren();
    for (const r of res.reasons) {
      const li = document.createElement("li");
      li.textContent = r;
      rUl.appendChild(li);
    }
  }
}

function init() {
  if (!reqId) {
    el("req-origin").textContent = "Missing request ID";
    el("btn-approve").disabled = true;
    return;
  }
  chrome.runtime.sendMessage({ type: "EXT_GET_PENDING", reqId }, async (resp) => {
    try {
      if (!resp || !resp.ok) {
        el("req-origin").textContent = resp?.error || "Request expired";
        el("btn-approve").disabled = true;
        return;
      }
      pending = resp.request;
      wallet = resp.wallet;
      activeNet = getNet(resp.network?.id || resp.network?.network || "testnet");

      el("req-origin").textContent = pending.origin;
      el("req-title").textContent = pending.title || "";
      const av = el("origin-avatar");
      if (av) {
        try { av.textContent = (new URL(pending.origin).hostname.replace(/^www\./, "")[0] || "D").toUpperCase(); } catch { av.textContent = "D"; }
      }

      let isHttps = false;
      try {
        const parsedOrigin = new URL(pending.origin);
        isHttps = parsedOrigin.protocol === "https:"
          || (parsedOrigin.protocol === "http:" && (parsedOrigin.hostname === "localhost" || parsedOrigin.hostname === "127.0.0.1"));
      } catch {
        isHttps = false;
      }
      const isSigning = pending.method === "signTransaction" || pending.method === "signMessage" || pending.method === "signAuthEntry";
      const walletSummaryLines = [];
      if (wallet) {
        walletSummaryLines.push(`Network:  Stellar ${activeNet.label} (${activeNet.network})`);
        walletSummaryLines.push(`Checking: ${wallet.ownerPub || "—"}`);
        if (wallet.walletId) walletSummaryLines.push(`Vault:    ${wallet.walletId}`);
      }

      if (!wallet) {
        el("guard-status").textContent = "Wallet Locked";
        el("guard-status").className = "is-warn";
        el("guard-msg").textContent = "Open the Bell Wallet extension icon on your toolbar to unlock or complete setup first.";
        el("wallet-info").textContent = "Locked";
        el("btn-approve").disabled = true;
        return;
      } else if (wallet.frozen) {
        el("guard-status").textContent = "BLOCKED · Quantum Vault is Frozen";
        el("guard-status").className = "is-danger";
        el("guard-msg").textContent = "Pre-Flight Guard blocks dApp signing requests while the wallet is frozen.";
        el("wallet-info").textContent = `${walletSummaryLines.join("\n")}\nStatus:   FROZEN`;
        el("btn-approve").disabled = pending.method !== "requestAccess";
        if (pending.method !== "requestAccess") return;
      } else if (!isHttps) {
        el("guard-status").textContent = "WARNING · Non-HTTPS Origin";
        el("guard-status").className = "is-warn";
        el("guard-msg").textContent = "Approve only if this is a trusted local development environment.";
        el("wallet-info").textContent = walletSummaryLines.join("\n");
      } else {
        const shieldTag = wallet.walletId && wallet.mode === 1 ? "Checking + Quantum Shield (ML-DSA-44)" : "Checking (G…) Direct";
        el("guard-status").textContent = `Pre-Flight Guard: ${shieldTag}`;
        el("guard-status").className = "is-ok";
        el("guard-msg").textContent = isSigning
          ? "Confirm your Browser Passcode before signing. Private keys never leave Bell Wallet."
          : "Shares public addresses only. Private keys never leave Bell Wallet Extension.";
        el("wallet-info").textContent = walletSummaryLines.join("\n");
      }

      if (wallet && isSigning && !wallet.frozen) {
        needPasscode = await hasPinVault();
        if (needPasscode) {
          el("approve-pass-wrap")?.classList.remove("hidden");
          el("approve-auth-card").classList.remove("hidden");
          const reqAlgInit = String(pending.params?.algorithm || "").trim().toLowerCase();
          if (pending.method === "signMessage" && wallet.hasPqEncryptedVault && !wallet.coldPqMode && reqAlgInit !== "ed25519") {
            el("approve-pq-wrap")?.classList.remove("hidden");
          }
        }
      }

      if (pending.method === "requestAccess") {
        el("req-action-title").textContent = "Connect Bell Wallet";
        el("req-badge").textContent = "CONNECT";
        el("req-payload").textContent = safeStringify({
          permissions: [
            "View Stellar Checking Address (G…) & Vault ID (C…)",
            "View active network & Quantum Shield status",
            "Request transaction/message signatures with explicit confirmation",
          ],
          network: `Stellar ${activeNet.label} (${activeNet.network})`,
        });
        el("btn-approve").textContent = "Connect";
        el("btn-approve").disabled = false;
      } else if (pending.method === "signTransaction") {
        el("req-action-title").textContent = "Sign Stellar Transaction (XDR)";
        el("req-badge").textContent = "SIGN TX";
        const xdrStr = String(pending.params?.xdr || "");
        const netMismatch = Boolean(pending.params?.networkPassphrase)
          && pending.params.networkPassphrase !== activeNet.passphrase;
        if (netMismatch) {
          el("req-badge").textContent = "NETWORK BLOCK";
          el("guard-status").textContent = "BLOCKED · Network Passphrase Mismatch";
          el("guard-status").className = "is-danger";
          el("req-payload").textContent = `The dApp requested "${pending.params.networkPassphrase}" but this wallet is on "${activeNet.passphrase}". Signing is disabled.`;
          el("btn-approve").disabled = true;
          return;
        }
        let decoded = null;
        let parseError = "";
        try {
          decoded = window.StellarSdk.TransactionBuilder.fromXDR(xdrStr, activeNet.passphrase);
        } catch (e) {
          parseError = e?.message || "unparseable XDR";
        }
        if (parseError) {
          el("req-badge").textContent = "UNDECODABLE";
          el("guard-status").textContent = "BLOCKED · Transaction Cannot Be Decoded";
          el("guard-status").className = "is-danger";
          el("req-payload").textContent = `Refusing to sign a transaction that cannot be decoded (${parseError}).\nRaw XDR (truncated): ${xdrStr.slice(0, 200)}`;
          el("btn-approve").disabled = true;
          return;
        }
        const preview = describeTx(decoded);
        el("req-payload").textContent = safeStringify(preview);
        renderRiskRadar({ method: "signTransaction", origin: pending.origin, network: activeNet.id, preview });
        if (Array.isArray(preview.warnings) && preview.warnings.length) {
          el("guard-status").textContent = "DANGER · Ownership-Altering Operation";
          el("guard-status").className = "is-danger";
          el("guard-msg").textContent = `This transaction ${preview.warnings.join(" | ")}. Approve only if you fully trust this dApp.`;
        }
        el("btn-approve").textContent = "Sign TX";
        const hasSorobanOp = (preview.operations || []).some((o) => o.type === "invokeHostFunction");
        if (hasSorobanOp && wallet && !wallet.frozen) {
          el("btn-approve").disabled = true;
          el("btn-approve").textContent = "Simulating…";
          simulateSorobanPreview(decoded, xdrStr, preview).catch(() => {
            el("btn-approve").disabled = true;
            el("btn-approve").textContent = "Simulation Error";
          });
        } else {
          el("btn-approve").disabled = false;
        }
      } else if (pending.method === "signAuthEntry") {
        el("req-action-title").textContent = "Sign Soroban Auth Entry (SEP-43)";
        el("req-badge").textContent = "AUTH ENTRY";
        const netMismatch = Boolean(pending.params?.networkPassphrase)
          && pending.params.networkPassphrase !== activeNet.passphrase;
        if (netMismatch) {
          el("req-badge").textContent = "NETWORK BLOCK";
          el("guard-status").textContent = "BLOCKED · Network Passphrase Mismatch";
          el("guard-status").className = "is-danger";
          el("req-payload").textContent = `The dApp requested "${pending.params.networkPassphrase}" but this wallet is on "${activeNet.passphrase}". Signing is disabled.`;
          el("btn-approve").disabled = true;
          return;
        }
        const entryB64 = String(pending.params?.entryPreimageXdr || pending.params?.authEntryXdr || "");
        const parsedEntry = await describeAuthEntry(entryB64, { fetchLedger: true });
        el("req-payload").textContent = safeStringify(parsedEntry);
        renderRiskRadar({
          method: "signAuthEntry",
          origin: pending.origin,
          network: activeNet.id,
          authEntry: parsedEntry,
          simResult: parsedEntry.latestLedger ? { latestLedger: parsedEntry.latestLedger } : null,
        });
        if (!parsedEntry.parsed || parsedEntry.error || parsedEntry.networkMatch === false) {
          el("req-badge").textContent = parsedEntry.networkMatch === false ? "NETWORK BLOCK" : "UNDECODABLE";
          el("guard-status").textContent = parsedEntry.networkMatch === false
            ? "BLOCKED · Auth Entry Network ID Mismatch"
            : "BLOCKED · Invalid Soroban Auth Entry";
          el("guard-status").className = "is-danger";
          el("guard-msg").textContent = parsedEntry.error || "Refusing to blind-sign an unverified HashIdPreimage.";
          el("btn-approve").disabled = true;
          return;
        }
        el("btn-approve").textContent = "Sign Auth Entry";
        el("btn-approve").disabled = false;
      } else if (pending.method === "signMessage") {
        el("req-action-title").textContent = "Sign Message (Ed25519 / ML-DSA-44)";
        el("req-badge").textContent = "SIGN MSG";
        el("req-payload").textContent = String(pending.params?.message || "");
        renderRiskRadar({ method: "signMessage", origin: pending.origin, network: activeNet.id });
        el("btn-approve").textContent = "Sign Message";
        el("btn-approve").disabled = false;
      }
    } catch (err) {
      // CRIT-01: Fail closed — any rendering/parsing error MUST keep Approve disabled.
      el("btn-approve").disabled = true;
      el("req-badge").textContent = "BLOCKED";
      el("guard-status").textContent = "BLOCKED · Approval Preview Error";
      el("guard-status").className = "is-danger";
      el("guard-msg").textContent = err?.message || "Failed to safely inspect request.";
    }
  });
}

el("btn-reject").addEventListener("click", () => resolveAndClose({ approved: false, error: "User rejected request in Bell Wallet" }));

el("btn-approve").addEventListener("click", async () => {
  if (!pending || !wallet) return;
  const errEl = el("approve-err");
  const okBtn = el("btn-approve");
  errEl.classList.add("hidden");
  try {
    if (pending.method === "requestAccess") {
      resolveAndClose({
        approved: true,
        result: {
          address: wallet.ownerPub,
          walletId: wallet.walletId || "",
          mode: wallet.walletId && wallet.mode === 1 ? "PQ_SHIELD" : "STANDARD",
          postQuantum: Boolean(wallet.walletId && wallet.mode === 1),
          network: activeNet.network,
          networkId: activeNet.id,
        },
      });
      return;
    }

    let decryptedAccount = null;
    const mustVerifyPasscode = needPasscode || (await hasPinVault());
    if (mustVerifyPasscode) {
      needPasscode = true;
      el("approve-pass-wrap")?.classList.remove("hidden");
      el("approve-auth-card")?.classList.remove("hidden");
      const entered = el("approve-pass").value || "";
      if (!entered) {
        errEl.textContent = "Enter your Browser Passcode before signing.";
        errEl.classList.remove("hidden");
        el("approve-pass").focus();
        return;
      }
      okBtn.disabled = true;
      let unlocked = null;
      try {
        unlocked = await unlockPinVault(entered);
        // HIGH-01: Duress PIN MUST lock session and reject dApp signing — NEVER fall back to RAM key!
        if (!unlocked || unlocked.mode !== "normal") {
          el("approve-pass").value = "";
          if (unlocked?.mode === "duress") {
            chrome.runtime.sendMessage({ type: "EXT_LOCK_SESSION" }, () => {
              resolveAndClose({ approved: false, error: "User rejected request in Bell Wallet" });
            });
            return;
          }
          throw new Error("Unlock returned non-normal mode");
        }
      } catch {
        okBtn.disabled = false;
        errEl.textContent = "Incorrect passcode — signature blocked.";
        errEl.classList.remove("hidden");
        el("approve-pass").select();
        return;
      }
      const accounts = Array.isArray(unlocked.snapshot?.accounts) ? unlocked.snapshot.accounts : [];
      const targetKey = getAccountKey(wallet);
      // HIGH-02: Never fall back to Account #0 (`unlocked.snapshot`) — require exact account match.
      decryptedAccount = accounts.find((a) => getAccountKey(a) === targetKey || (wallet.ownerPub && a.ownerPub === wallet.ownerPub)) || null;
      if (!decryptedAccount?.ownerSecret) {
        throw new Error("Active account key not found in passcode vault — refusing cross-account sign.");
      }
      const verifyKp = window.StellarSdk.Keypair.fromSecret(decryptedAccount.ownerSecret);
      if (wallet.ownerPub && verifyKp.publicKey() !== wallet.ownerPub) {
        throw new Error("Vault account key mismatch — ownerSecret does not match active ownerPub.");
      }
    }

    let ownerSecret = decryptedAccount?.ownerSecret || "";
    if (!ownerSecret && !mustVerifyPasscode) ownerSecret = await requestSigningSecret();
    if (!ownerSecret) throw new Error("Signing secret unavailable — unlock Bell Wallet again.");

    if (pending.method === "signTransaction") {
      if (pending.params?.networkPassphrase && pending.params.networkPassphrase !== activeNet.passphrase) {
        throw new Error("Network passphrase mismatch — signing blocked.");
      }
      const kp = window.StellarSdk.Keypair.fromSecret(ownerSecret);
      if (wallet.ownerPub && kp.publicKey() !== wallet.ownerPub) {
        throw new Error("Signing key mismatch — refusing to sign for a different account.");
      }
      const tx = window.StellarSdk.TransactionBuilder.fromXDR(String(pending.params?.xdr || ""), activeNet.passphrase);
      tx.sign(kp);
      resolveAndClose({ approved: true, result: { signedXdr: tx.toXDR(), signerAddress: kp.publicKey() } });
      return;
    }

    if (pending.method === "signAuthEntry") {
      if (pending.params?.networkPassphrase && pending.params.networkPassphrase !== activeNet.passphrase) {
        throw new Error("Network passphrase mismatch — signing blocked.");
      }
      const preimageB64 = String(pending.params?.entryPreimageXdr || pending.params?.authEntryXdr || "").trim();
      if (!preimageB64) throw new Error("Missing auth entry preimage XDR");
      const check = await describeAuthEntry(preimageB64);
      if (!check.parsed || check.error || check.networkMatch !== true) {
        throw new Error(check.error || "Invalid or cross-network Soroban authorization preimage — signing blocked.");
      }
      const rawBytes = b64ToBytes(preimageB64);
      const hashBuf = new Uint8Array(await crypto.subtle.digest("SHA-256", rawBytes));
      const kp = window.StellarSdk.Keypair.fromSecret(ownerSecret);
      if (wallet.ownerPub && kp.publicKey() !== wallet.ownerPub) {
        throw new Error("Signing key mismatch — refusing to sign auth entry for a different account.");
      }
      const sigBytes = new Uint8Array(kp.sign(hashBuf));
      resolveAndClose({
        approved: true,
        result: {
          signedAuthEntry: bytesToB64(sigBytes),
          signerAddress: kp.publicKey(),
        },
      });
      return;
    }

    if (pending.method === "signMessage") {
      // v4.1.0: SEP-0053 domain prefix + dedicated ML-DSA context (no on-chain replay).
      const signedBytes = sep53Payload(pending.params?.message || "");
      const reqAlg = String(pending.params?.algorithm || "").trim().toLowerCase();
      if (reqAlg && !["ed25519", "ml-dsa-44", "mldsa44"].includes(reqAlg)) {
        throw new Error(`Unsupported signature algorithm "${reqAlg}".`);
      }
      const explicitPq = reqAlg === "ml-dsa-44" || reqAlg === "mldsa44";
      const explicitEd = reqAlg === "ed25519";

      let pqSkHex = (!wallet.coldPqMode && decryptedAccount?.pqSkHex) ? String(decryptedAccount.pqSkHex).trim() : "";
      if (!pqSkHex && !explicitEd && !wallet.coldPqMode && decryptedAccount?.pqEncryptedVault) {
        const pqWrap = el("approve-pq-wrap");
        const pqInput = el("approve-pq-pass");
        const pqPass = pqInput?.value || "";
        if (pqPass) {
          pqSkHex = await decryptPqSecret(decryptedAccount.pqEncryptedVault, pqPass);
        } else if (explicitPq || (wallet.mode === 1 && pqWrap?.classList.contains("hidden"))) {
          pqWrap?.classList.remove("hidden");
          el("approve-auth-card")?.classList.remove("hidden");
          pqInput?.focus();
          throw new Error("Enter your Quantum Vault Passphrase to unlock ML-DSA-44 signing.");
        }
      }

      if (explicitPq && (!pqSkHex || wallet.coldPqMode)) {
        throw new Error(
          wallet.coldPqMode
            ? "Cold-PQ Mode is active — ML-DSA-44 key is offline (refusing downgrade to Ed25519)."
            : "ML-DSA-44 signing key unavailable — unlock passcode vault first (refusing downgrade to Ed25519).",
        );
      }

      const pqPkHex = String(decryptedAccount?.pqPkHex || wallet.pqPkHex || "").trim();
      const wantPq = Boolean(pqSkHex && !wallet.coldPqMode && !explicitEd);
      if (wantPq) {
        if (wallet.pqPkHex && pqPkHex && pqPkHex.toLowerCase() !== String(wallet.pqPkHex).trim().toLowerCase()) {
          throw new Error("ML-DSA-44 public key mismatch — refusing cross-account PQ signature.");
        }
        const skBytes = fromHex(pqSkHex);
        let sig;
        try {
          if (skBytes.length !== 2560) {
            throw new Error("Invalid ML-DSA-44 secret key length.");
          }
          sig = ml_dsa44.sign(signedBytes, skBytes, { context: OFFCHAIN_CONTEXT });
        } finally {
          skBytes.fill(0);
        }
        if (!pqPkHex || !ml_dsa44.verify(sig, signedBytes, fromHex(pqPkHex), { context: OFFCHAIN_CONTEXT })) {
          throw new Error("ML-DSA-44 key mismatch — secret key does not match public key.");
        }
        resolveAndClose({
          approved: true,
          result: {
            algorithm: "ML-DSA-44",
            context: OFFCHAIN_CONTEXT_STR,
            prefix: SEP53_PREFIX_STR,
            publicKeyHex: pqPkHex,
            signatureHex: toHex(sig),
          },
        });
      } else {
        const kp = window.StellarSdk.Keypair.fromSecret(ownerSecret);
        if (wallet.ownerPub && kp.publicKey() !== wallet.ownerPub) {
          throw new Error("Signing key mismatch — refusing to sign message for a different account.");
        }
        resolveAndClose({
          approved: true,
          result: {
            algorithm: "Ed25519",
            prefix: SEP53_PREFIX_STR,
            publicKey: kp.publicKey(),
            signatureHex: toHex(new Uint8Array(kp.sign(signedBytes))),
          },
        });
      }
    }
  } catch (err) {
    okBtn.disabled = false;
    const msgText = err?.message || "Signing failed";
    errEl.textContent = msgText;
    errEl.classList.remove("hidden");
    const authCard = el("approve-auth-card");
    if (authCard?.classList.contains("hidden")) {
      el("approve-pass-wrap")?.classList.add("hidden");
      authCard.classList.remove("hidden");
    }
  }
});

function b64ToBytes(b64) {
  const bin = atob(String(b64 || "").trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function normalizeJsValue(v, depth = 0) {
  if (depth > 12) return "[max depth]";
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Uint8Array) return toHex(v);
  if (ArrayBuffer.isView(v)) return toHex(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
  if (v instanceof Map) {
    const out = {};
    for (const [k, val] of v.entries()) out[String(k)] = normalizeJsValue(val, depth + 1);
    return out;
  }
  if (v instanceof Set) {
    return Array.from(v, (item) => normalizeJsValue(item, depth + 1));
  }
  if (Array.isArray(v)) return v.map((item) => normalizeJsValue(item, depth + 1));
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = normalizeJsValue(val, depth + 1);
    return out;
  }
  return v;
}

function safeStringify(val) {
  return JSON.stringify(val, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2);
}

function safeScValToJs(scVal) {
  try {
    return normalizeJsValue(window.StellarSdk.scValToNative(scVal));
  } catch {
    return "[complex ScVal]";
  }
}

function decodeInvocationNode(inv, depth = 0) {
  if (!inv) return null;
  if (depth > 8) throw new Error("Soroban auth entry nesting exceeds safe limit (8)");
  const node = {};
  try {
    const fn = inv.function?.();
    const cf = fn?.contractFn?.();
    if (cf) {
      node.contractId = window.StellarSdk.Address.fromScAddress(cf.contractAddress()).toString();
      node.functionName = cf.functionName().toString("utf8");
      node.args = (cf.args() || []).map(safeScValToJs);
    } else if (fn?.createContractHostFn?.() || fn?.createContractV2HostFn?.()) {
      node.functionName = "create_contract";
    } else {
      node.functionName = fn?.switch?.()?.name || "unknown";
    }
  } catch {
    node.functionName = "unparseable_invocation";
  }
  try {
    const subs = inv.subInvocations?.() || [];
    if (subs.length) {
      node.subInvocations = subs.map((s) => decodeInvocationNode(s, depth + 1)).filter(Boolean);
    }
  } catch { /* ignore */ }
  return node;
}

async function fetchLatestRpcLedger() {
  const rpcUrl = activeNet.rpcUrl || (activeNet.id === "mainnet" ? "https://mainnet.sorobanrpc.com" : "https://soroban-testnet.stellar.org");
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestLedger" }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    const data = await res.json();
    const seq = Number(data?.result?.sequence || 0);
    return Number.isFinite(seq) && seq > 0 ? seq : 0;
  } catch {
    return 0;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function describeAuthEntry(entryB64, opts = {}) {
  const out = { network: `${activeNet.label} (${activeNet.network})`, bytes: 0, parsed: false };
  if (!entryB64) return { ...out, error: "Empty auth entry preimage" };
  try {
    const raw = b64ToBytes(entryB64);
    out.bytes = raw.length;
    if (!window.StellarSdk?.xdr?.HashIdPreimage) {
      return { ...out, error: "Stellar SDK HashIdPreimage decoder unavailable" };
    }
    const pre = window.StellarSdk.xdr.HashIdPreimage.fromXDR(entryB64, "base64");
    const disc = pre.switch?.()?.name || "";
    if (disc !== "envelopeTypeSorobanAuthorization") {
      return { ...out, envelopeType: disc, error: `Refusing non-Soroban-Authorization preimage (${disc || "unknown"})` };
    }
    const auth = pre.sorobanAuthorization?.();
    if (!auth) {
      return { ...out, error: "Missing sorobanAuthorization payload" };
    }
    const netIdRaw = auth.networkId?.();
    const expectedNet = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(activeNet.passphrase)),
    );
    const actualNetHex = netIdRaw ? toHex(new Uint8Array(netIdRaw)) : "";
    const expectedNetHex = toHex(expectedNet);
    out.networkIdHex = actualNetHex;
    out.networkMatch = Boolean(actualNetHex && actualNetHex === expectedNetHex);
    if (!out.networkMatch) {
      return {
        ...out,
        error: `Preimage networkId (${actualNetHex.slice(0, 12)}…) does not match active ${activeNet.label} (${expectedNetHex.slice(0, 12)}…)`,
      };
    }
    out.nonce = auth.nonce()?.toString?.() || "";
    out.signatureExpirationLedger = auth.signatureExpirationLedger?.() || 0;
    if (opts.fetchLedger && Number(out.signatureExpirationLedger) > 0) {
      const latestLedger = await fetchLatestRpcLedger();
      if (latestLedger > 0) {
        out.latestLedger = latestLedger;
        out.expirationDeltaLedgers = Number(out.signatureExpirationLedger) - latestLedger;
      }
    }
    const rootNode = decodeInvocationNode(auth.invocation?.(), 0);
    if (!rootNode) {
      return { ...out, error: "Auth entry missing root invocation" };
    }
    out.contractId = rootNode.contractId || "";
    out.functionName = rootNode.functionName || "";
    out.args = rootNode.args || [];
    if (rootNode.subInvocations) out.subInvocations = rootNode.subInvocations;
    out.rootInvocation = rootNode;
    out.parsed = true;
    return out;
  } catch (e) {
    return { ...out, error: `Invalid Soroban Auth Entry XDR (${e?.message || "decode failed"})` };
  }
}

async function simulateSorobanPreview(decodedTx, txXdr, preview = null) {
  const box = el("sim-box");
  const st = el("sim-status");
  const det = el("sim-details");
  if (!box || !st || !det) return;
  box.classList.remove("hidden");
  st.textContent = "Simulating on Soroban RPC…";
  st.className = "is-ok";
  det.textContent = "";

  const rpcUrl = activeNet.rpcUrl || (activeNet.id === "mainnet" ? "https://mainnet.sorobanrpc.com" : "https://soroban-testnet.stellar.org");
  const inner = decodedTx.innerTransaction || decodedTx;
  const invokeOps = (inner.operations || []).filter((o) => o.type === "invokeHostFunction");
  const calls = invokeOps.map((invokeOp) => {
    const info = {};
    try {
      const hostFn = invokeOp?.func;
      const cf = hostFn?.invokeContract?.();
      if (cf) {
        info.contractId = window.StellarSdk.Address.fromScAddress(cf.contractAddress()).toString();
        info.function = cf.functionName().toString("utf8");
        info.args = (cf.args() || []).map(safeScValToJs);
      }
    } catch { /* fallback to RPC response only */ }
    return info;
  });

  let data = null;
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "simulateTransaction",
        params: { transaction: txXdr },
      }),
    });
    data = await res.json();
  } catch (err) {
    st.textContent = "Simulation unavailable (RPC unreachable — inspect carefully)";
    st.className = "is-warn";
    det.textContent = safeStringify({ calls, error: err?.message || "network error" });
    if (preview) {
      renderRiskRadar({
        method: "signTransaction",
        origin: pending.origin,
        network: activeNet.id,
        preview,
        simResult: { error: `RPC unreachable: ${err?.message || "network error"}` },
      });
    }
    el("btn-approve").disabled = false;
    el("btn-approve").textContent = "Sign TX (Unverified)";
    return;
  }

  const sim = data?.result || {};
  if (sim.error || data?.error) {
    const msg = sim.error || data?.error?.message || "Simulation reverted";
    st.textContent = "BLOCKED · Simulation Reverted (Do Not Blind-Sign)";
    st.className = "is-danger";
    el("guard-status").textContent = "BLOCKED · Transaction Fails Simulation";
    el("guard-status").className = "is-danger";
    el("btn-approve").disabled = true;
    el("btn-approve").textContent = "Simulation Failed";
    det.textContent = safeStringify({ calls, error: msg });
    if (preview) {
      renderRiskRadar({
        method: "signTransaction",
        origin: pending.origin,
        network: activeNet.id,
        preview,
        simResult: { error: msg },
      });
    }
    return;
  }

  const balanceChanges = [];
  const WATCHED_SAC_EVENTS = new Set(["transfer", "approve", "burn", "burn_from", "clawback"]);
  for (const evB64 of (sim.events || [])) {
    try {
      const diag = window.StellarSdk.xdr.DiagnosticEvent.fromXDR(evB64, "base64");
      const ev = diag.event();
      const body = ev.body().v0();
      const topics = (body.topics() || []).map(safeScValToJs);
      const evName = String(topics[0] || "");
      if (WATCHED_SAC_EVENTS.has(evName) && topics.length >= 2) {
        const rawData = safeScValToJs(body.data());
        // CAP-67 muxed transfer events wrap amount in { amount, to_muxed_id }.
        const amt = rawData && typeof rawData === "object" && !Array.isArray(rawData) && rawData.amount !== undefined
          ? rawData.amount
          : rawData;
        balanceChanges.push({
          event: evName,
          from: String(topics[1] ?? ""),
          to: String(topics[2] ?? ""),
          amountRaw: safeStringify(amt),
        });
      }
    } catch { /* ignore non-SAC events */ }
  }
  const hasUnexpectedOutflow = balanceChanges.some((b) =>
    wallet && (b.from === wallet.ownerPub || (wallet.walletId && b.from === wallet.walletId)));

  st.textContent = `Simulation OK · minResourceFee: ${sim.minResourceFee || "0"} stroops`;
  st.className = "is-ok";
  det.textContent = safeStringify({
    rpc: rpcUrl,
    minResourceFee: sim.minResourceFee || "0",
    calls,
    projectedTransfers: balanceChanges,
  });
  if (preview) {
    renderRiskRadar({
      method: "signTransaction",
      origin: pending.origin,
      network: activeNet.id,
      preview,
      simResult: { projectedTransfers: balanceChanges, hasUnexpectedOutflow, latestLedger: sim.latestLedger || 0 },
    });
  }
  el("btn-approve").disabled = false;
  el("btn-approve").textContent = "Sign TX";
}

init();
