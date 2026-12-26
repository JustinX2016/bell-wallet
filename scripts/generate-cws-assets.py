# Generates Chrome Web Store compliant graphic assets (24-bit RGB PNG, no alpha on screenshots/promos)
# using actual Bell Wallet v4.0.0 UI captures.
import os
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "store-assets")
os.makedirs(OUT_DIR, exist_ok=True)

SHOT_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "store-assets")
ICON_512 = os.path.join(ROOT, "web", "assets", "icon-512.png")

BG = (6, 9, 15)
SURFACE = (11, 17, 30)
BORDER = (255, 255, 255, 28)
ACCENT = (20, 102, 255)
ACCENT_INK = (147, 197, 253)
TEXT = (245, 247, 251)
TEXT_2 = (165, 178, 199)
OK = (111, 211, 160)


def pick_shot(*candidates):
    for name in candidates:
        p = os.path.join(SHOT_DIR, name)
        if os.path.exists(p):
            return p
    for name in candidates:
        p = os.path.join(OUT_DIR, name)
        if os.path.exists(p):
            return p
    raise FileNotFoundError(f"None of {candidates} found in {SHOT_DIR} or {OUT_DIR}")


def load_font(size, bold=False, mono=False):
    candidates = []
    if mono:
        candidates = ["C:/Windows/Fonts/consolab.ttf" if bold else "C:/Windows/Fonts/consola.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"]
    elif bold:
        candidates = ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
    else:
        candidates = ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    for p in candidates:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def make_backdrop(w, h, glow_x=0.68, glow_y=0.22, glow_r=0.55):
    base = Image.new("RGBA", (w, h), BG + (255,))
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx, cy = int(w * glow_x), int(h * glow_y)
    rx, ry = int(w * glow_r), int(h * glow_r)
    gd.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(0, 89, 255, 90))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(40, min(w, h) // 5)))
    base = Image.alpha_composite(base, glow)
    return base


def rounded_frame(img, radius=20, border_rgba=(255, 255, 255, 36)):
    img = img.convert("RGBA")
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    ImageDraw.Draw(out).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, outline=border_rgba, width=2)
    return out


def paste_with_shadow(canvas, card, x, y, blur=28, alpha=130):
    w, h = card.size
    pad = blur * 2
    sh = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((pad, pad + 10, pad + w, pad + h + 10), radius=22, fill=(0, 0, 0, alpha))
    sh = sh.filter(ImageFilter.GaussianBlur(radius=blur))
    canvas.alpha_composite(sh, (x - pad, y - pad))
    canvas.alpha_composite(card, (x, y))


def wrap_text(draw, text, font, max_w):
    words = text.split()
    lines, cur = [], []
    for word in words:
        test = " ".join(cur + [word])
        if draw.textbbox((0, 0), test, font=font)[2] <= max_w or not cur:
            cur.append(word)
        else:
            lines.append(" ".join(cur))
            cur = [word]
    if cur:
        lines.append(" ".join(cur))
    return lines


def draw_brand_header(canvas, draw, x, y, icon_sz=38):
    ico = Image.open(ICON_512).convert("RGBA").resize((icon_sz, icon_sz), Image.Resampling.LANCZOS)
    ico = rounded_frame(ico, radius=10, border_rgba=(255, 255, 255, 24))
    canvas.alpha_composite(ico, (x, y))
    f_brand = load_font(22, bold=True)
    f_ver = load_font(13, mono=True)
    draw.text((x + icon_sz + 12, y + 6), "Bell Wallet", font=f_brand, fill=TEXT)
    draw.text((x + icon_sz + 136, y + 12), "v4.0.0  MV3", font=f_ver, fill=ACCENT_INK)


def build_1280x800(out_name, kicker, title_lines, subtitle, bullets, shot_path, crop_box=None, target_w=390):
    W, H = 1280, 800
    canvas = make_backdrop(W, H, glow_x=0.72, glow_y=0.35, glow_r=0.48)
    draw = ImageDraw.Draw(canvas)

    draw_brand_header(canvas, draw, 76, 68)

    f_kick = load_font(14, bold=True, mono=True)
    f_h1 = load_font(48, bold=True)
    f_sub = load_font(20, bold=False)
    f_bul = load_font(17, bold=False)

    draw.text((76, 152), kicker.upper(), font=f_kick, fill=ACCENT_INK)

    ty = 188
    for line in title_lines:
        draw.text((76, ty), line, font=f_h1, fill=TEXT)
        ty += 58

    sy = ty + 18
    for line in wrap_text(draw, subtitle, f_sub, 560):
        draw.text((76, sy), line, font=f_sub, fill=TEXT_2)
        sy += 30

    # Hairline divider + semantic bullets
    by = sy + 28
    draw.line((76, by, 610, by), fill=(255, 255, 255, 26), width=1)
    by += 26
    for b in bullets:
        draw.rounded_rectangle((76, by + 6, 86, by + 16), radius=3, fill=OK)
        draw.text((102, by), b, font=f_bul, fill=TEXT)
        by += 36

    # Right UI capture
    shot = Image.open(shot_path).convert("RGBA")
    if crop_box:
        shot = shot.crop(crop_box)
    aspect = shot.height / shot.width
    nh = int(target_w * aspect)
    if nh > 660:
        nh = 660
        target_w = int(nh / aspect)
    shot = shot.resize((target_w, nh), Image.Resampling.LANCZOS)
    card = rounded_frame(shot, radius=22, border_rgba=(147, 197, 253, 64))
    sx = 710 + max(0, (510 - target_w) // 2)
    sy_img = (H - nh) // 2
    paste_with_shadow(canvas, card, sx, sy_img)

    out_path = os.path.join(OUT_DIR, out_name)
    canvas.convert("RGB").save(out_path, "PNG", optimize=True)
    print(f"WROTE {out_path} ({W}x{H} RGB)")


def build_promo_small():
    W, H = 440, 280
    canvas = make_backdrop(W, H, glow_x=0.5, glow_y=0.05, glow_r=0.72)
    draw = ImageDraw.Draw(canvas)
    ico = Image.open(ICON_512).convert("RGBA").resize((58, 58), Image.Resampling.LANCZOS)
    ico = rounded_frame(ico, radius=14, border_rgba=(255, 255, 255, 36))
    paste_with_shadow(canvas, ico, (W - 58) // 2, 34, blur=16, alpha=110)

    f_h1 = load_font(30, bold=True)
    f_sub = load_font(15, bold=False)
    f_tag = load_font(12, mono=True)

    for text, font, y, col in [
        ("Bell Wallet", f_h1, 108, TEXT),
        ("The Guarded Stellar Wallet", f_sub, 152, TEXT_2),
        ("CHECKING G...  ·  ML-DSA-44  ·  1-TX SWAP", f_tag, 212, ACCENT_INK),
    ]:
        tw = draw.textbbox((0, 0), text, font=font)[2]
        draw.text(((W - tw) // 2, y), text, font=font, fill=col)

    draw.line((90, 196, W - 90, 196), fill=(255, 255, 255, 26), width=1)
    out_path = os.path.join(OUT_DIR, "cws-promo-small-440x280.png")
    canvas.convert("RGB").save(out_path, "PNG", optimize=True)
    print(f"WROTE {out_path} ({W}x{H} RGB)")


def build_promo_marquee():
    W, H = 1400, 560
    canvas = make_backdrop(W, H, glow_x=0.72, glow_y=0.32, glow_r=0.52)
    draw = ImageDraw.Draw(canvas)

    draw_brand_header(canvas, draw, 88, 66, icon_sz=44)
    f_h1 = load_font(52, bold=True)
    f_sub = load_font(21, bold=False)
    f_tag = load_font(14, mono=True)

    draw.text((88, 154), "The Guarded Stellar Wallet,", font=f_h1, fill=TEXT)
    draw.text((88, 216), "built for the quantum era.", font=f_h1, fill=TEXT)
    draw.text((88, 298), "Mainnet & Testnet Checking (G...), 1-TX Horizon DEX Swap,", font=f_sub, fill=TEXT_2)
    draw.text((88, 330), "and opt-in Quantum Vault (C...) with ML-DSA-44 & per-asset caps.", font=f_sub, fill=TEXT_2)

    draw.line((88, 392, 680, 392), fill=(255, 255, 255, 26), width=1)
    draw.text((88, 418), "OPEN SOURCE   ·   12-WORD BIP-39   ·   STELLAR PROTOCOL 30", font=f_tag, fill=OK)

    # Composite two sleek overlapping v4.0 popup views on the right (384x600 captures)
    p1 = Image.open(pick_shot("v40_home.png", "v4_home.png", "home.png", "v33_home.png")).convert("RGBA")
    p2 = Image.open(pick_shot("v40_swap.png", "v4_swap.png", "swap.png", "v33_swap.png")).convert("RGBA")
    p2_s = rounded_frame(p2.resize((276, 431), Image.Resampling.LANCZOS), radius=20, border_rgba=(255, 255, 255, 36))
    p1_s = rounded_frame(p1.resize((300, 469), Image.Resampling.LANCZOS), radius=22, border_rgba=(147, 197, 253, 72))
    paste_with_shadow(canvas, p2_s, 1044, 72)
    paste_with_shadow(canvas, p1_s, 780, 46)

    out_path = os.path.join(OUT_DIR, "cws-promo-marquee-1400x560.png")
    canvas.convert("RGB").save(out_path, "PNG", optimize=True)
    print(f"WROTE {out_path} ({W}x{H} RGB)")


def build_cws_icon():
    # Google CWS recommends 96x96 icon centered inside 128x128 transparent canvas (16px safe padding)
    canvas = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    ico = Image.open(ICON_512).convert("RGBA").resize((96, 96), Image.Resampling.LANCZOS)
    ico = rounded_frame(ico, radius=22, border_rgba=(255, 255, 255, 26))
    canvas.alpha_composite(ico, (16, 16))
    out_path = os.path.join(OUT_DIR, "cws-icon-128x128.png")
    canvas.save(out_path, "PNG", optimize=True)
    print(f"WROTE {out_path} (128x128 RGBA padded)")


def main():
    build_cws_icon()
    build_promo_small()
    build_promo_marquee()
    home_shot = pick_shot("v40_home.png", "v4_home.png", "home.png", "v33_home.png")
    shield_shot = pick_shot("v40_shield.png", "v40_settings.png", "v4_shield.png", "v4_settings.png", "shield.png", "settings.png", "v33_passkey_hub.png")
    ob_shot = pick_shot("v40_onboarding.png", "v4_onboarding.png", "onboarding.png", "v33_onboarding.png")
    swap_shot = pick_shot("v40_swap.png", "v4_swap.png", "swap.png", "v33_swap.png")

    build_1280x800(
        "cws-1-popup-home-1280x800.png",
        "CHECKING (G...) + QUANTUM VAULT (C...)",
        ["Everyday Checking,", "guarded Vault control."],
        "Unified XLM & USDC net worth across Mainnet/Testnet Checking (G...) and opt-in Quantum Vault (C...).",
        [
            "Checking (G...) ready for CEX deposits & Freighter dApps",
            "Opt-in Protocol 30 Quantum Vault with ML-DSA-44 shield",
            "1-tap Send (XLM/USDC), Receive QR, 1-TX Swap & Vault",
        ],
        home_shot,
        crop_box=None,
        target_w=416,
    )
    build_1280x800(
        "cws-2-settings-security-1280x800.png",
        "PER-ASSET CAPS & COLD-PQ MODE",
        ["Anti-phishing limits,", "enforced on-chain."],
        "Set independent XLM & USDC daily caps, unknown-recipient ceilings, Cold-PQ isolation, or optional 0-gas Passkeys.",
        [
            "Independent XLM & USDC daily and unknown-recipient caps",
            "Optional Cold-PQ Mode removes ML-DSA-44 key from Chrome",
            "Optional 0-Gas Mobile Passkey with local WebCrypto PoP",
        ],
        shield_shot,
        crop_box=None,
        target_w=416,
    )
    ob = Image.open(ob_shot)
    ow, oh = ob.size
    ob_crop = (int(ow * 0.22), int(oh * 0.16), int(ow * 0.78), int(oh * 0.90)) if ow > 900 else None
    build_1280x800(
        "cws-3-onboarding-1280x800.png",
        "INSTANT 12-WORD BIP-39 SETUP",
        ["0-TX onboarding.", "Deterministic restore."],
        "Create a standards-compliant SEP-0005 wallet in ~1 second with a mandatory 2-word backup check.",
        [
            "One 12-word phrase recovers both Checking (G...) & Vault (C...)",
            "Memory-Hard 4MB + 600k PBKDF2-SHA256 + AES-256-GCM",
            "Session-isolated keys & unified .bellkey.json v3 backup",
        ],
        ob_shot,
        crop_box=ob_crop,
        target_w=470,
    )
    build_1280x800(
        "cws-4-dapp-preflight-1280x800.png",
        "1-TX DIRECT HORIZON DEX SWAP",
        ["Atomic XLM <-> USDC,", "zero relayer SPOF."],
        "Swap directly against Stellar Horizon strict-send liquidity from Checking (G...) in a single transaction.",
        [
            "Direct Horizon strict-send path payments (XLM <-> USDC)",
            "Auto-creates USDC trustline in the same atomic TX",
            "Configurable 0.5% / 1% / 2% slippage & Freighter dApp Guard",
        ],
        swap_shot,
        crop_box=None,
        target_w=416,
    )


if __name__ == "__main__":
    main()
