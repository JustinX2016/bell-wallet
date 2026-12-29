// Bell Wallet - Shared Accessible Mobile Navigation Drawer & Centralized Extension Link Switch
// Zero innerHTML, zero external dependencies, strict CSP compliant.
import { EXT_RELEASE } from "./config.js?v=4.7.0";

function wireDrawer() {
  const toggle = document.querySelector("[data-nav-toggle]");
  const drawer = document.querySelector("[data-nav-drawer]");
  if (!toggle || !drawer) return;

  const setOpen = (open) => {
    drawer.hidden = !open;
    drawer.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
  };

  setOpen(false);
  toggle.addEventListener("click", (ev) => {
    ev.stopPropagation();
    setOpen(drawer.hidden);
  });
  drawer.querySelectorAll("a").forEach((a) => {
    a.addEventListener("click", () => setOpen(false));
  });
  document.addEventListener("click", (ev) => {
    if (!drawer.hidden && !ev.target.closest?.("[data-nav-drawer]") && !ev.target.closest?.("[data-nav-toggle]")) {
      setOpen(false);
    }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !drawer.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
}

// Centralized Chrome Web Store toggle (defaults to direct .zip while CWS reviews v4.7.0).
function syncExtensionLinks() {
  if (!EXT_RELEASE || !EXT_RELEASE.useCws || !EXT_RELEASE.cwsUrl) return;
  document.querySelectorAll("[data-ext-dl]").forEach((a) => {
    a.setAttribute("href", EXT_RELEASE.cwsUrl);
    a.removeAttribute("download");
    a.setAttribute("target", "_blank");
    a.setAttribute("rel", "noopener noreferrer");
  });
}

wireDrawer();
syncExtensionLinks();
