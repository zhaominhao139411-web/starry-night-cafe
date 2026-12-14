"""Paint the sky for one view: a 200 x 72 degree canvas, aligned with the camera,
strokes laid along a flow field, then stars and a crescent."""
import math
import os
import random
import sys
from PIL import Image, ImageDraw, ImageChops

AZ_DEG = float(sys.argv[2]) if len(sys.argv) > 2 else 200.0
EL_DEG = float(sys.argv[3]) if len(sys.argv) > 3 else 72.0
AZ = math.radians(AZ_DEG)
ELT = math.radians(EL_DEG)
W = int(sys.argv[4]) if len(sys.argv) > 4 else 3000
H = int(W * (EL_DEG / AZ_DEG))
TAU = math.pi * 2

PALETTE = [
    (10, 24, 62),
    (18, 42, 100),
    (28, 62, 128),
    (46, 88, 158),
    (84, 120, 172),
    (128, 148, 152),
    (186, 184, 150),
    (232, 216, 164),
]

# whorls: (azimuth rel. to view centre, elevation, reach, spin) in degrees
VORTICES = [
    (-20.0, 30.0, 26.0, 1.0),
    (34.0, 20.0, 18.0, -1.0),
    (-64.0, 38.0, 24.0, 1.0),
]

STARS = [
    (-78.0, 22.0, 12.0),
    (-62.0, 34.0, 10.0),
    (-48.0, 18.0, 13.0),
    (-34.0, 44.0, 9.0),
    (-24.0, 16.0, 12.0),
    (-8.0, 36.0, 10.0),
    (10.0, 20.0, 13.0),
    (24.0, 40.0, 9.0),
    (40.0, 26.0, 11.0),
    (56.0, 16.0, 12.0),
    (66.0, 38.0, 9.0),
    (78.0, 24.0, 10.0),
]
MOON = None if os.environ.get('NO_MOON') else (-30.0, 27.0, 21.0)

# for a ceiling (a full turn of the sky) a good many more stars are wanted
if AZ_DEG >= 350:
    STARS += [
        (12.0, 58.0, 11.0),
        (48.0, 72.0, 9.0),
        (86.0, 42.0, 12.0),
        (118.0, 64.0, 9.0),
        (152.0, 32.0, 12.0),
        (188.0, 52.0, 10.0),
        (232.0, 74.0, 8.0),
        (276.0, 38.0, 12.0),
        (312.0, 60.0, 9.0),
        (344.0, 28.0, 11.0),
    ]


def to_xy(az, el):
    return (az / AZ + 0.5) * W, (1.0 - el / ELT) * H


def flow(az, el):
    vx = 0.50 * math.sin(el * 4.0 + 0.9) + 0.35 * math.sin(az * 4.0 + 1.7)
    vy = 0.16 * math.cos(az * 3.0 + 0.4)
    for caz, cel, reach, spin in VORTICES:
        caz, cel, reach = math.radians(caz), math.radians(cel), math.radians(reach)
        daz = (az - caz) * max(0.25, math.cos(el))
        de = el - cel
        r = math.hypot(daz, de)
        if r < 1e-5:
            continue
        w = math.exp(-(r / reach) ** 2) * 2.6
        tx, ty = -de, daz
        n = math.hypot(tx, ty)
        vx += w * spin * tx / n
        vy += w * spin * ty / n
    n = math.hypot(vx, vy) or 1.0
    return vx / n, vy / n


def color_at(az, el, bias, rng):
    k = 0.5 + 0.5 * math.sin(az * 3.1 + el * 5.2) * math.cos(el * 4.0 - az * 1.3)
    k = min(1.0, max(0.0, k * 0.7 + bias + rng.uniform(-0.16, 0.16)))
    n = len(PALETTE) - 1
    i = int(k * n)
    j = min(n, i + 1)
    f = k * n - i
    a, b = PALETTE[i], PALETTE[j]
    return tuple(int(a[c] * (1 - f) + b[c] * f) for c in range(3))


def lay_stroke(draw, az, el, length_px, width_px, color, alpha, rng):
    steps = max(4, int(length_px / 5))
    pts = []
    arc = length_px / W * AZ
    for i in range(steps + 1):
        if i:
            dx, dy = flow(az, el)
            step = arc / steps
            az += dx * step
            el += dy * step * 0.55
            if el > ELT:
                break
        pts.append(to_xy(az, el))
    if len(pts) < 3:
        return
    left, right = [], []
    for i, (x, y) in enumerate(pts):
        f = i / (len(pts) - 1)
        w = width_px * (0.3 + 0.8 * math.sin(math.pi * f) ** 0.5) * rng.uniform(0.85, 1.15)
        x2, y2 = pts[min(i + 1, len(pts) - 1)]
        x0, y0 = pts[max(i - 1, 0)]
        tx, ty = x2 - x0, y2 - y0
        n = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / n, tx / n
        left.append((x + nx * w, y + ny * w))
        right.append((x - nx * w, y - ny * w))
    draw.polygon(left + right[::-1], fill=color + (alpha,))


def main():
    rng = random.Random(11)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 255))
    d = ImageDraw.Draw(img, 'RGBA')

    for y in range(H):
        el = (1.0 - y / H) * ELT
        f = max(0.0, min(1.0, (0.45 - el) / 0.55))
        d.line([(0, y), (W, y)], fill=(int(7 + 24 * f), int(15 + 40 * f), int(54 + 66 * f), 255))

    layers = [
        dict(n=7000, length=(120, 210), width=(13, 21), bias=-0.03, alpha=230),
        dict(n=13000, length=(70, 130), width=(7, 13), bias=0.02, alpha=220),
        dict(n=19000, length=(34, 70), width=(4, 8), bias=0.06, alpha=210),
        dict(n=14000, length=(16, 34), width=(2, 4), bias=0.11, alpha=195),
    ]
    for layer in layers:
        for _ in range(layer['n']):
            if rng.random() < 0.6:
                caz, cel, reach, _s = VORTICES[rng.randrange(len(VORTICES))]
                az = math.radians(caz) + rng.gauss(0, math.radians(reach) * 0.5)
                el = math.radians(cel) + rng.gauss(0, math.radians(reach) * 0.4)
            else:
                az = rng.uniform(-AZ / 2, AZ / 2)
                el = rng.uniform(0.0, ELT)
            if el < 0 or el > ELT:
                continue
            length = rng.uniform(*layer['length'])
            width = rng.uniform(*layer['width'])
            col = color_at(az, el, layer['bias'], rng)
            lay_stroke(d, az, el, length, width, col, layer['alpha'], rng)

    for azd, eld, reach in STARS:
        x, y = to_xy(math.radians(azd), math.radians(eld))
        r0 = reach * 1.55
        for rr, wd, alpha in ((r0 * 0.16, 7, 255), (r0 * 0.32, 4, 200)):
            d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=(255, 240, 180, alpha))
        for ring, alpha in ((1.15, 120), (1.55, 80)):
            rj = r0 * ring
            n = max(8, int(rj * 0.5))
            for i in range(n):
                th0 = i / n * TAU
                th1 = th0 + TAU / n * rng.uniform(0.3, 0.7)
                pts = [(x + math.cos(th0 + (th1 - th0) * s / 5) * rj,
                        y + math.sin(th0 + (th1 - th0) * s / 5) * rj) for s in range(6)]
                d.line(pts, fill=(240, 230, 180, alpha), width=2, joint='curve')

    if MOON:
        azd, eld, reach = MOON
        x, y = to_xy(math.radians(azd), math.radians(eld))
        r0 = reach * 2.4

        # its light, laid as strokes: a haze of short pale dashes, not a disc
        glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow, 'RGBA')
        for _ in range(320):
            gr = r0 * rng.uniform(1.05, 2.95)
            th = rng.uniform(0, TAU)
            px, py = x + math.cos(th) * gr, y + math.sin(th) * gr
            ln = rng.uniform(10, 44)
            gd.line([(px, py), (px + math.cos(th + 1.57) * ln, py + math.sin(th + 1.57) * ln)],
                    fill=(250, 232, 168, int(rng.uniform(16, 38))), width=int(rng.uniform(2, 5)))
        img = Image.alpha_composite(img, glow)
        d = ImageDraw.Draw(img, 'RGBA')

        # the crescent: his moon is a thin paring, one disc bitten out of another
        disc = Image.new('L', (W, H), 0)
        ImageDraw.Draw(disc).ellipse([x - r0, y - r0, x + r0, y + r0], fill=255)
        cut = Image.new('L', (W, H), 0)
        ImageDraw.Draw(cut).ellipse([x - r0 * 0.30, y - r0 * 1.30, x + r0 * 1.30, y + r0 * 0.80], fill=255)
        img.paste((255, 242, 190), (0, 0), ImageChops.subtract(disc, cut))
        d = ImageDraw.Draw(img, 'RGBA')

        # rings of paint about it, each a broken circle of short strokes, as on his canvas
        for ring, alpha, width in ((1.15, 210, 7), (1.38, 180, 6), (1.64, 150, 5), (1.94, 120, 4), (2.28, 90, 3)):
            rj = r0 * ring
            n = max(14, int(rj * 0.42))
            for i in range(n):
                if rng.random() < 0.22:
                    continue
                th0 = i / n * TAU
                th1 = th0 + TAU / n * rng.uniform(0.80, 0.98)
                wob = 1.0 + rng.uniform(-0.07, 0.07)
                pts = [(x + math.cos(th0 + (th1 - th0) * s / 6) * rj * wob,
                        y + math.sin(th0 + (th1 - th0) * s / 6) * rj * wob) for s in range(7)]
                d.line(pts, fill=(246, 236, 186, alpha), width=width, joint='curve')

    out = sys.argv[1] if len(sys.argv) > 1 else 'src/sky_paint.png'
    img.convert('RGB').save(out)
    print('wrote', out, img.size)


if __name__ == '__main__':
    main()
