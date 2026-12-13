"""Draws the plugin icon (plugin/assets/icon.png, 1024 px, square).

A curling wave under a low sun on an ocean-blue rounded square. Shapes are
built from circles on alpha masks at 4x size, then downsampled. Needs Pillow.
"""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

S, K = 1024, 4
W = S * K
OUT = Path(__file__).resolve().parent.parent / "plugin" / "assets" / "icon.png"


def circle(d, cx, cy, r, fill):
    d.ellipse([(cx - r) * W, (cy - r) * W, (cx + r) * W, (cy + r) * W], fill=fill)


def solid(rgb):
    return Image.new("RGBA", (W, W), rgb + (255,))


def main():
    # rounded-square background with a vertical gradient
    grad = Image.linear_gradient("L").resize((W, W))
    bg = Image.composite(solid((7, 49, 77)), solid((20, 132, 166)), grad)
    frame = Image.new("L", (W, W), 0)
    ImageDraw.Draw(frame).rounded_rectangle([0, 0, W - 1, W - 1], radius=int(W * 0.22), fill=255)

    # sun
    sun = Image.new("L", (W, W), 0)
    circle(ImageDraw.Draw(sun), 0.73, 0.28, 0.11, 255)

    # wave: a crescent (outer disk minus an offset inner disk) opening to the
    # lower left, plus a concave face that runs down to the sea on the right
    wave = Image.new("L", (W, W), 0)
    d = ImageDraw.Draw(wave)
    circle(d, 0.45, 0.52, 0.28, 255)
    d.rectangle([0.45 * W, 0.52 * W, W, 0.82 * W], fill=255)
    circle(d, 1.03, 0.52, 0.30, 0)            # hollow out the face (tangent to the curl)
    circle(d, 0.38, 0.60, 0.19, 0)            # barrel, opens the lip

    # sea: band across the bottom with a gentle sine top edge
    import math
    sea = Image.new("L", (W, W), 0)
    top = [(x / 200 * W, (0.77 + 0.012 * math.sin(x / 200 * 2 * math.pi * 2)) * W)
           for x in range(201)]
    ImageDraw.Draw(sea).polygon(top + [(W, W), (0, W)], fill=255)

    out = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    out.paste(bg, (0, 0), frame)
    for mask, rgb in ((sun, (253, 186, 116)), (wave, (240, 249, 255)), (sea, (56, 189, 248))):
        out.paste(solid(rgb), (0, 0), ImageChops.multiply(mask, frame))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    out.resize((S, S), Image.LANCZOS).save(OUT, optimize=True)
    print(OUT.name, OUT.stat().st_size // 1024, "KiB")


if __name__ == "__main__":
    main()
