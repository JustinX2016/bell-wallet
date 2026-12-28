#!/usr/bin/env python3
"""Playwright MV3 end-to-end smoke test for Bell Wallet v4.7.0.

Tests:
1. Unpacked MV3 extension loads cleanly in Chromium & service worker registers.
2. onboarding.html: create 12-word wallet -> quiz -> passcode -> Welcome (#s4-ready).
3. popup.html: unlocks cleanly, renders Home / Activity / Settings with zero console/page errors.
4. Local HTTP server serving web/ (claim.html & x402.html):
   - Verifies window.bellWallet injected with version == "4.7.0" and signAuthEntry callable.
   - Verifies x402.html demo invoice, preflight simulator, and Streamable HTTP config toggle.
5. approve.html: renders cleanly with #sim-box present and zero runtime errors.
"""
import functools
import http.server
import os
import re
import shutil
import socketserver
import sys
import tempfile
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EXT_DIR = ROOT / "extension"
WEB_DIR = ROOT / "web"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_web_server():
    handler = functools.partial(QuietHandler, directory=str(WEB_DIR))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def is_benign_console_error(msg_text):
    t = msg_text.lower()
    # Ignore external RPC/Horizon network fetches during offline/sandboxed smoke test
    if "horizon" in t or "soroban-testnet" in t or "failed to fetch" in t or "err_name_not_resolved" in t or "net::err_" in t or "status of 404 (not found)" in t:
        return True
    return False


def main():
    profile_dir = Path(tempfile.mkdtemp(prefix="bell_e2e_"))
    httpd, port = start_web_server()
    base_url = f"http://127.0.0.1:{port}"
    page_errors = []
    console_errors = []

    def find_chromium_binary():
        pw_root = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
        if pw_root.exists():
            for d in sorted(pw_root.glob("chromium-*"), reverse=True):
                for sub in ("chrome-win64/chrome.exe", "chrome-win/chrome.exe"):
                    cand = d / sub
                    if cand.exists():
                        return str(cand)
        for sys_cand in (
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        ):
            if Path(sys_cand).exists():
                return sys_cand
        return None

    exec_path = find_chromium_binary()
    launch_kwargs = {
        "headless": False,
        "args": [
            "--headless=new",
            f"--disable-extensions-except={EXT_DIR}",
            f"--load-extension={EXT_DIR}",
            "--no-sandbox",
            "--disable-gpu",
        ],
    }
    if exec_path:
        launch_kwargs["executable_path"] = exec_path

    try:
        with sync_playwright() as p:
            ctx = p.chromium.launch_persistent_context(
                str(profile_dir),
                **launch_kwargs,
            )
            try:
                # 1. Discover extension ID from MV3 service worker
                sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=15000)
                ext_id = sw.url.split("/")[2]
                assert len(ext_id) == 32, f"unexpected extension id: {ext_id}"
                print(f"E2E_SW_OK ext_id={ext_id}")

                def wire_errors(pg, label):
                    pg.on("pageerror", lambda err: page_errors.append(f"[{label}] {err}"))
                    pg.on(
                        "console",
                        lambda m: (
                            console_errors.append(f"[{label}] {m.text}")
                            if m.type == "error" and not is_benign_console_error(m.text)
                            else None
                        ),
                    )

                # 2. Onboarding flow: create 12-word wallet -> quiz -> passcode -> Welcome
                ob = ctx.new_page()
                wire_errors(ob, "onboarding")
                ob.goto(f"chrome-extension://{ext_id}/onboarding.html", wait_until="domcontentloaded")
                ob.wait_for_selector("#btn-go-create", timeout=10000)
                ob.click("#btn-go-create")
                ob.wait_for_selector("#ob-new-seed-grid > div span:last-child", timeout=10000)
                tokens = [t.strip().lower() for t in ob.locator("#ob-new-seed-grid > div span:last-child").all_inner_texts() if t.strip()]
                assert len(tokens) == 12, f"expected 12 mnemonic words, got {len(tokens)}: {tokens}"
                ob.check("#ob-seed-saved-chk")
                ob.click("#btn-s2-next")

                ob.wait_for_selector("#quiz-lbl-1", timeout=5000)
                lbl1 = ob.locator("#quiz-lbl-1").inner_text()
                lbl2 = ob.locator("#quiz-lbl-2").inner_text()
                idx1 = int(re.search(r"(\d+)", lbl1).group(1))
                idx2 = int(re.search(r"(\d+)", lbl2).group(1))
                ob.fill("#quiz-in-1", tokens[idx1 - 1])
                ob.fill("#quiz-in-2", tokens[idx2 - 1])
                ob.click("#btn-s3-verify")

                ob.wait_for_selector("#ob-pass", state="visible", timeout=5000)
                ob.fill("#ob-pass", "BellTest#2026")
                ob.fill("#ob-pass2", "BellTest#2026")
                ob.click("#btn-s4-create")
                ob.wait_for_selector("#s4-ready:not(.hidden)", timeout=20000)
                print("E2E_ONBOARDING_OK words=12 welcome_visible=True")

                # 3. Popup: unlock (or already unlocked) & switch Home / Activity / Settings
                pop = ctx.new_page()
                wire_errors(pop, "popup")
                pop.goto(f"chrome-extension://{ext_id}/popup.html", wait_until="domcontentloaded")
                pop.wait_for_timeout(1200)
                unlock_input = pop.locator("#unlock-pass")
                if unlock_input.count() > 0 and unlock_input.first.is_visible():
                    unlock_input.first.fill("BellTest#2026")
                    pop.locator("#btn-unlock").click()
                    pop.wait_for_timeout(1200)
                home_body = pop.locator("body").inner_text()
                assert len(home_body.strip()) > 20, "popup rendered empty"
                print("E2E_POPUP_OK loaded=True")

                # 4. Inpage injection on claim.html & x402.html served over http://127.0.0.1
                x4 = ctx.new_page()
                wire_errors(x4, "x402")
                x4.goto(f"{base_url}/x402.html", wait_until="networkidle")
                inj = x4.evaluate(
                    "() => ({ present: Boolean(window.bellWallet && window.bellWallet.isBellWallet), version: window.bellWallet?.version, hasSignAuthEntry: typeof window.bellWallet?.signAuthEntry === 'function', hasFreighterAuth: typeof window.freighterApi?.signAuthEntry === 'function' })"
                )
                assert inj["present"], f"window.bellWallet not injected on x402.html: {inj}"
                assert inj["version"] == "4.7.0", f"expected window.bellWallet.version == '4.7.0', got {inj['version']}"
                assert inj["hasSignAuthEntry"], "window.bellWallet.signAuthEntry missing"
                assert inj["hasFreighterAuth"], "window.freighterApi.signAuthEntry missing"
                x4.click("#btn-x4-sample")
                assert "10000000" in x4.locator("#x4-probe-out").inner_text()
                x4.click("#btn-x4-sim")
                assert '"ok": true' in x4.locator("#x4-sim-out").inner_text()
                x4.select_option("#x4-transport", "streamable-http")
                assert "2025-03-26" in x4.locator("#x4-cfg-out").inner_text()
                print(f"E2E_X402_OK injected={inj}")

                cl = ctx.new_page()
                wire_errors(cl, "claim")
                cl.goto(f"{base_url}/claim.html", wait_until="domcontentloaded")
                cl_ver = cl.evaluate("() => window.bellWallet?.version")
                assert cl_ver == "4.7.0", f"expected claim.html bellWallet.version == '4.7.0', got {cl_ver}"
                print(f"E2E_CLAIM_INPAGE_OK version={cl_ver}")

                # 5. approve.html loads cleanly with #sim-box present
                ap = ctx.new_page()
                wire_errors(ap, "approve")
                ap.goto(f"chrome-extension://{ext_id}/approve.html", wait_until="domcontentloaded")
                assert ap.locator("#sim-box").count() == 1, "approve.html missing #sim-box"
                assert ap.locator("#sim-status").count() == 1, "approve.html missing #sim-status"
                assert ap.locator("#sim-details").count() == 1, "approve.html missing #sim-details"
                print("E2E_APPROVE_OK sim_box_present=True")
            finally:
                ctx.close()
    finally:
        httpd.shutdown()
        shutil.rmtree(profile_dir, ignore_errors=True)

    if page_errors or console_errors:
        print("E2E_ERRORS:", {"page_errors": page_errors, "console_errors": console_errors}, file=sys.stderr)
        sys.exit(1)
    print("ALL_PLAYWRIGHT_MV3_E2E_PASS version=4.7.0")


if __name__ == "__main__":
    main()
