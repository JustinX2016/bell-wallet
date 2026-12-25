# Generates 1280x800 Chrome Web Store & Google Play promotional screenshots/banners using PIL (zero external assets)
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "store-assets")
ASSETS = os.path.join(ROOT, "web", "assets")
os.makedirs(OUT, exist_ok=True)


def load_font(size: int, bold: bool = False):
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for p in candidates:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def make_gradient_bg(w: int, h: int) -> Image.Image:
    img = Image.new("RGBA", (w, h), (4, 9, 20, 255))
    px = img.load()
    for y in range(h):
        for x in range(w):
            dx1, dy1 = (x - w * 0.18) / (w * 0.55), (y - h * 0.12) / (h * 0.65)
            g1 = max(0.0, 1.0 - (dx1 * dx1 + dy1 * dy1))
            dx2, dy2 = (x - w * 0.85) / (w * 0.45), (y - h * 0.78) / (h * 0.6)
            g2 = max(0.0, 1.0 - (dx2 * dx2 + dy2 * dy2))
            r = min(255, int(4 + 34 * g1 + 14 * g2))
            g = min(255, int(9 + 78 * g1 + 65 * g2))
            b = min(255, int(20 + 185 * g1 + 130 * g2))
            px[x, y] = (r, g, b, 255)
    return img


def render_banner(filename: str, size: tuple[int, int], badge: str, title1: str, title2: str, subtitle: str, pills: list[str], cards: list[tuple[str, str]]):
    w, h = size
    img = make_gradient_bg(w, h)
    draw = ImageDraw.Draw(img)

    # Paste Bell Wallet icon
    icon_sz = int(h * 0.11)
    icon = Image.open(os.path.join(ASSETS, "icon-512.png")).convert("RGBA").resize((icon_sz, icon_sz), Image.Resampling.LANCZOS)
    pad_x = int(w * 0.06)
    pad_y = int(h * 0.09)
    img.paste(icon, (pad_x, pad_y), icon)

    f_brand = load_font(int(h * 0.048), bold=True)
    f_badge = load_font(int(h * 0.022), bold=True)
    f_h1 = load_font(int(h * 0.072), bold=True)
    f_sub = load_font(int(h * 0.029), bold=False)
    f_pill = load_font(int(h * 0.022), bold=True)
    f_ch = load_font(int(h * 0.027), bold=True)
    f_cp = load_font(int(h * 0.021), bold=False)

    draw.text((pad_x + icon_sz + 18, pad_y + int(icon_sz * 0.18)), "Bell Wallet v2.2", font=f_brand, fill=(243, 247, 255, 255))

    # Top-right badge
    bx1 = int(w * 0.62)
    draw.rounded_rectangle([bx1, pad_y + 12, w - pad_x, pad_y + 52], radius=20, fill=(14, 34, 72, 230), outline=(56, 189, 248, 160), width=2)
    draw.text((bx1 + 20, pad_y + 22), badge, font=f_badge, fill=(153, 246, 228, 255))

    # Headlines
    ty = pad_y + icon_sz + int(h * 0.06)
    draw.text((pad_x, ty), title1, font=f_h1, fill=(248, 250, 255, 255))
    draw.text((pad_x, ty + int(h * 0.088)), title2, font=f_h1, fill=(56, 189, 248, 255))
    draw.text((pad_x, ty + int(h * 0.19)), subtitle, font=f_sub, fill=(154, 178, 212, 255))

    # Feature pills
    px = pad_x
    py = ty + int(h * 0.27)
    for pill in pills:
        pw = max(160, len(pill) * int(h * 0.0135) + 34)
        draw.rounded_rectangle([px, py, px + pw, py + int(h * 0.052)], radius=18, fill=(11, 23, 46, 235), outline=(96, 165, 250, 140), width=2)
        draw.text((px + 18, py + int(h * 0.013)), pill, font=f_pill, fill=(219, 234, 254, 255))
        px += pw + 14

    # Bottom 3 glass feature cards
    cy = int(h * 0.66)
    ch = int(h * 0.25)
    gap = 20
    cw = (w - pad_x * 2 - gap * (len(cards) - 1)) // len(cards)
    for i, (ct, cd) in enumerate(cards):
        x0 = pad_x + i * (cw + gap)
        draw.rounded_rectangle([x0, cy, x0 + cw, cy + ch], radius=20, fill=(11, 23, 46, 235), outline=(96, 165, 250, 120), width=2)
        draw.text((x0 + 22, cy + 24), ct, font=f_ch, fill=(125, 211, 252, 255))
        draw.text((x0 + 22, cy + 68), cd, font=f_cp, fill=(190, 210, 235, 255))

    out_path = os.path.join(OUT, filename)
    img.convert("RGB").save(out_path, "PNG", optimize=True)
    print(f"STORE_ASSET {out_path} ({w}x{h}, {os.path.getsize(out_path)} B)")


def main():
    render_banner(
        "chrome-store-1280x800-hero.png",
        (1280, 800),
        "STELLAR PROTOCOL 30 · ML-DSA-44",
        "Post-Quantum Smart Wallet",
        "Fast Everyday UX. Vault-Grade Defense.",
        "Dual-Mode Standard/PQ Shield · Pre-Flight Guard · DEX Swap · x402 AI Agents",
        ["ML-DSA-44 CAP-87", "0-Gas Passkey", "Duress Decoy PIN", "SEP-55 Verified"],
        [
            ("Dual-Path 100% Exit", "5s 2FA Instant Sweep (auto-unwind\nYield) or Cooldown + Watchdog."),
            ("AI Agent x402 Sub-Cards", "Fixed-window spending cap, merchant\nwhitelist & 1-tap kill-switch."),
            ("2-of-3 Recovery & NFC", "Post-Quantum Guardians + offline\nGF(256) Shamir Cold Card backup."),
        ],
    )
    render_banner(
        "play-store-1024x500-feature.png",
        (1024, 500),
        "ANDROID & iOS · ZERO-CDN",
        "Bell Wallet",
        "Post-Quantum Stellar Wallet",
        "ML-DSA-44 Shield · Camera QR · NFC Shamir · Fast 100% Exit",
        ["PBKDF2 + AES-GCM", "Oracle Price Guard", "10,000+ Fuzz Pass"],
        [
            ("Everyday Smoothness", "0-gas Passkey & PIN 6-digit unlock."),
            ("Anti-Phishing Cap", "Trusted Contacts & unknown cap."),
            ("Duress Protection", "Silent Decoy UI + on-chain lock."),
        ],
    )


if __name__ == "__main__":
    main()
