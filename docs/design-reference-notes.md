# Bell Wallet — Design Reference Notes (Verified Live Inspection)

> Captured from live browser inspection at desktop (`1440x900`) and mobile (`390x844`) viewports on 2026-12-26.
> Used as the visual benchmark for **Bell Wallet v3.1.0** (`web/tokens.css`, Homepage `/wallet/`, Web App `/wallet/app/`, and Chrome Extension MV3).

---

## 1. Adena Wallet (`https://www.adena.app/`)

- **Palette & Atmosphere:**
  - Deep midnight canvas: `#06090f`
  - Single subtle radial cobalt bloom at top of Hero (`rgba(0, 89, 255, 0.36)` → transparent) — zero secondary neon blobs.
  - Ink scale: `#fafcff` (display/primary), `#ced8eb` / `#bcc5d6` (secondary), `#878d99` (muted nav/captions).
  - Brand accent: electric cobalt `#1466ff` (hover/gradient `#0059ff → #0045c4`).
  - Surface cards: `#0a1324` with ultra-subtle hairline border `rgba(188, 197, 214, 0.08)`, generous `28px–32px` radius and `32px` padding.
- **Navigation:**
  - Floating centered pill container (`72px` tall, `max-width: 1200px`), frosted on scroll.
  - Strictly 4 nav links (`Overview`, `Features`, `Security`, `Developers`) + 1 right cobalt pill CTA (`Download`).
  - Mobile collapses cleanly onto 1 single horizontal line without wrapping brand text or CTA arrows.
- **Hero & Restraint:**
  - Single primary cobalt pill CTA above the fold (`Download for Chrome`), pure white display typography (`Plus Jakarta Sans`, `font-weight: 600`, `letter-spacing: -0.04em`), zero status badges, zero rainbow gradients.
  - Generous section vertical spacing (`110px–160px` desktop).
- **Download Matrix:**
  - Clean 2-row horizontal tile layout (`Extension` row on left + equal dark tiles on right; `Mobile` row underneath) replacing cluttered numbered paragraphs.

---

## 2. Totient (`https://totient-phi.vercel.app/`)

- **Palette & Restraint:**
  - Pure monochrome dark surfaces (`#000` / `#0b0c0d`) with ultra-crisp `1px` hairlines (`rgba(255, 255, 255, 0.12)`).
  - Semantic color discipline: mint `#6fd3a0` used **exclusively** for verified/pass indicators; soft coral `#ff8a80` used **exclusively** for rejected/refused states.
- **Typography:**
  - Geometric sans (`Geist` / `Plus Jakarta Sans` + `Inter`) at refined weights (`500`–`600`, never heavy `800`) with tight display tracking (`-0.045em`) and `line-height: 1.0–1.08`.
  - Monospace (`Geist Mono` / `JetBrains Mono`) strictly reserved for live ledger numbers, contract IDs, code snippets, and short proof tags.
- **Structural Patterns Adopted:**
  - **Borderless Hero Telemetry Strip:** 1 horizontal `1px` hairline rule above 4 open columns — zero boxes around metrics.
  - **Flat Capability Ticker:** Clean horizontal hairline strip with tiny semantic square dots (`#6fd3a0`), zero rounded pill boxes.
  - **Monolithic Dark Cards & Attack Lab Slab:** Zero "boxes inside boxes" — single dark container with `1px` hairline row dividers, crisp 2-line attack rows with right-aligned `REFUSED` coral labels.

---

## 3. Bell Wallet v3.1.0 Synthesis (`Adena x Totient`)

1. **Single Source of Truth (`web/tokens.css`)**: Shared across Homepage, Web App, and Chrome Extension (`popup`, `onboarding`, `approve`) via `scripts/build-extension.mjs`.
2. **Self-Hosted Offline Typography**: `Plus Jakarta Sans` (500/600/700) + `Inter` (400/500/600) + `JetBrains Mono` (400/500) bundled as `.woff2` under `web/assets/fonts/` (zero external CDN requests).
3. **One Brand Accent (`#1466ff`)**: Eliminate competing cyan/mint headline gradients; reserve `#6fd3a0` (pass/active), `#fbbf24` (warning), `#ff6b73` (danger/refused) strictly for semantic states.
4. **Uniform 1.5px Stroke SVG Icons**: Remove all UI emojis (`🔒`, `⚡`, `🧩`, `↗`, `↙`, `⇄`, `✓`, `✗`) across Website, Web App, and Extension.
5. **Human-First Copy**: Lead with clear user benefits; tuck cryptographic details (KDF ROMix, CAP-87, TX hashes) inside `<details>` disclosures, Technology/Developers, or Pro Mode.
