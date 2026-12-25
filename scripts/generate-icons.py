import math
import os
from PIL import Image, ImageDraw

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "assets")
os.makedirs(OUT_DIR, exist_ok=True)


def render_bell_icon(size: int) -> Image.Image:
    # 4x supersampling for crisp edges at every icon resolution (16..512px)
    scale = 4
    w = size * scale
    img = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    px = img.load()

    # Smooth diagonal blue gradient squircle base matching logo.svg (#2563eb -> #1d4ed8 -> #0b2a6e)
    pad = w * (2.0 / 64.0)
    r = w * (16.0 / 64.0)
    border_w = max(1.0, w * (1.5 / 64.0))

    # Build rounded rect mask + gradient
    mask = Image.new("L", (w, w), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.rounded_rectangle([pad, pad, w - pad, w - pad], radius=r, fill=255)
    mpx = mask.load()

    for y in range(w):
        for x in range(w):
            a = mpx[x, y]
            if a == 0:
                continue
            t = max(0.0, min(1.0, ((x / w) * 0.55 + (y / w) * 0.45)))
            if t < 0.52:
                u = t / 0.52
                cr = int(37 + (29 - 37) * u)
                cg = int(99 + (78 - 99) * u)
                cb = int(235 + (216 - 235) * u)
            else:
                u = (t - 0.52) / 0.48
                cr = int(29 + (11 - 29) * u)
                cg = int(78 + (42 - 78) * u)
                cb = int(216 + (110 - 216) * u)
            # Subtle top-left glass specular shine
            shine = max(0.0, 1.0 - (x / w + y / w) * 0.95) * 0.24
            cr = min(255, int(cr + (255 - cr) * shine))
            cg = min(255, int(cg + (255 - cg) * shine))
            cb = min(255, int(cb + (255 - cb) * shine))
            px[x, y] = (cr, cg, cb, a)

    draw = ImageDraw.Draw(img)
    # Crisp sky-blue inner stroke
    bpad = w * (2.75 / 64.0)
    draw.rounded_rectangle(
        [bpad, bpad, w - bpad, w - bpad],
        radius=w * (15.25 / 64.0),
        outline=(147, 197, 253, 128),
        width=max(2, int(round(border_w))),
    )

    s = w / 64.0

    # Bold Sans-Serif Geometric "B" (Pure White, Thick Strokes, No Serifs)
    # Left vertical stem
    draw.rounded_rectangle([17 * s, 12 * s, 27 * s, 52 * s], radius=2.2 * s, fill=(255, 255, 255, 255))
    # Upper bowl outer
    draw.rounded_rectangle([20 * s, 12 * s, 46.8 * s, 32.5 * s], radius=10.2 * s, fill=(255, 255, 255, 255))
    # Lower bowl outer (slightly wider for typographic balance)
    draw.rounded_rectangle([20 * s, 29.8 * s, 48.2 * s, 52 * s], radius=11.1 * s, fill=(255, 255, 255, 255))

    # Inner cutouts using background blue
    mid_blue = (24, 67, 188, 255)
    low_blue = (19, 55, 162, 255)
    draw.rounded_rectangle([26.6 * s, 19.6 * s, 38.0 * s, 27.6 * s], radius=4.0 * s, fill=mid_blue)
    draw.rounded_rectangle([26.6 * s, 35.0 * s, 39.2 * s, 44.2 * s], radius=4.6 * s, fill=low_blue)

    # Vault keyhole node in lower bowl
    cx, cy, kr = 33.6 * s, 39.6 * s, 2.25 * s
    draw.ellipse([cx - kr, cy - kr, cx + kr, cy + kr], fill=(56, 189, 248, 255))

    # Post-Quantum Sky-Blue Beacon Dot (top right)
    draw.rounded_rectangle([47.2 * s, 12.2 * s, 52.8 * s, 17.8 * s], radius=1.6 * s, fill=(125, 211, 252, 255))

    return img.resize((size, size), Image.Resampling.LANCZOS)


def main():
    targets = [
        ("icon-16.png", 16),
        ("icon-32.png", 32),
        ("icon-48.png", 48),
        ("icon-128.png", 128),
        ("apple-touch-icon.png", 180),
        ("icon-192.png", 192),
        ("icon-512.png", 512),
    ]
    for name, sz in targets:
        out = os.path.join(OUT_DIR, name)
        render_bell_icon(sz).save(out, "PNG", optimize=True)
        print(f"generated {out} ({os.path.getsize(out)} B)")


if __name__ == "__main__":
    main()
