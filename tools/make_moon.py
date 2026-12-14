"""Cut his moon out of the painting: the disc and its ring of strokes, nothing else.

The reproduction is only 600x375, so the moon itself is about 120 px across. Crop
tight around the ring -- the moon touches the top-right corner of the source, so
sampling is clamped there -- then hide the square behind a radial alpha that is
opaque in the middle and gone at the rim.

    python3 tools/make_moon.py          # rewrites src/moon.png
"""
import pathlib
import sys

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src" / "starry_night_src.jpg"
OUT = ROOT / "src" / "moon.png"

# the moon in the painting, from a connected-component pass over its yellow ring
CX, CY = 543.0, 42.0
R = 52.0            # half-size of the crop: the disc and its close ring, no sky around it
N = 512             # what we store
OPAQUE_TO = 0.92    # alpha is 1 out to here ...
GONE_AT = 1.0       # ... and 0 at the rim, so no square edge shows
EDGE_FADE = 20.0    # the moon runs off the picture's top-right corner: fade what
                    # had to be clamped, so the cut never shows as a straight line


def main(out=None):
    dest = pathlib.Path(out) if out else OUT
    src = np.array(Image.open(SRC).convert("RGB")).astype(np.float32) / 255.0
    side = int(round(2 * R))
    h, w, _ = src.shape
    xi = np.round(CX - R + np.arange(side) + 0.5).astype(int)
    yi = np.round(CY - R + np.arange(side) + 0.5).astype(int)
    xs = np.clip(xi, 0, w - 1)
    ys = np.clip(yi, 0, h - 1)
    crop = src[ys][:, xs]

    # how much of each row/column came from inside the picture at all
    def ramp(v, n):
        return np.clip(np.minimum(v + 0.5, n - 0.5 - v) / EDGE_FADE, 0.0, 1.0)
    inside = np.outer(ramp(yi, h), ramp(xi, w))

    big = Image.fromarray((np.clip(crop, 0, 1) * 255).astype(np.uint8))
    rgb = np.array(big.resize((N, N), Image.LANCZOS)).astype(np.float32) / 255.0
    keep = np.array(
        Image.fromarray((inside * 255).astype(np.uint8)).resize((N, N), Image.BILINEAR)
    ).astype(np.float32) / 255.0

    yy, xx = np.mgrid[0:N, 0:N]
    rad = np.hypot(xx - (N - 1) / 2.0, yy - (N - 1) / 2.0) / (N / 2.0)
    t = np.clip((GONE_AT - rad) / (GONE_AT - OPAQUE_TO), 0.0, 1.0)
    alpha = t * t * (3.0 - 2.0 * t) * keep

    out = np.dstack([rgb, alpha])
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), "RGBA").save(dest)
    print("wrote", dest, dest.stat().st_size, "bytes; crop", side, "px ->", N)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
