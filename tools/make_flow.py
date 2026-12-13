"""Flow map for the painted sky: RGB = (cos 2theta, sin 2theta, coherence).
This is the same encoding the reference sky uses: colour carries the stroke
direction doubled, so a shader can recover theta, and blue says how sure it is."""
import sys
import numpy as np
from PIL import Image, ImageFilter


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else 'src/ceiling_paint.png'
    dst = sys.argv[2] if len(sys.argv) > 2 else 'src/ceiling_flow.png'
    out_w = int(sys.argv[3]) if len(sys.argv) > 3 else 1024

    img = Image.open(src).convert('L')
    w, h = img.size
    scale = out_w / w
    img = img.resize((out_w, max(8, int(h * scale))), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.2))
    a = np.asarray(img, dtype=np.float32) / 255.0

    gy, gx = np.gradient(a)
    k = 9
    def box(x):
        for axis in (0, 1):
            c = np.cumsum(np.pad(x, [(k + 1, k) if i == axis else (0, 0) for i in (0, 1)], mode='edge'), axis=axis)
            x = (c.take(range(2 * k + 1, c.shape[axis]), axis=axis)
                 - c.take(range(0, c.shape[axis] - 2 * k - 1), axis=axis)) / (2 * k + 1)
        return x
    def blur(x):
        return box(box(box(x)))
    jxx = blur(gx * gx)
    jyy = blur(gy * gy)
    jxy = blur(gx * gy)
    theta = 0.5 * np.arctan2(2.0 * jxy, jxx - jyy)
    coh = np.sqrt((jxx - jyy) ** 2 + 4.0 * jxy ** 2) / (jxx + jyy + 1e-6)
    coh = np.clip(coh, 0.0, 1.0) ** 0.7

    # the strokes run ALONG the edge, so turn the gradient a quarter turn
    theta = theta + np.pi / 2.0
    r = (np.cos(2.0 * theta) * 0.5 + 0.5)
    g = (np.sin(2.0 * theta) * 0.5 + 0.5)
    rgb = np.dstack([r, g, coh])
    Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(dst)
    print('wrote', dst, rgb.shape)


if __name__ == '__main__':
    main()
