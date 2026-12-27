"""Draws the two fabric textures as normal maps: a knit and a plain weave."""
import os

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'team', 'fabric')
N = 256


def save(name, height, depth):
    """A height field that repeats at its edges, stored as surface directions."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * depth
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * depth
    n = np.stack([-dx, dy, np.ones_like(height)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    Image.fromarray(((n * 0.5 + 0.5) * 255).round().astype('uint8')).save(os.path.join(OUT, f'{name}.png'), optimize=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    y, x = np.mgrid[0:N, 0:N] / N
    across, down = 6, 7  # stitches in one tile
    u, v = (x * across) % 1 - 0.5, y * down
    lean = np.abs(u) * 1.5  # each stitch is a V made of two leaning loops
    row = (v + lean) % 1 - 0.5
    loop = np.sqrt(np.maximum(1 - (row / 0.50) ** 2, 0)) * np.sqrt(np.maximum(1 - ((np.abs(u) - 0.25) / 0.27) ** 2, 0))
    save('knit', loop, 9.0)
    a, b = np.sin(2 * np.pi * x * 20), np.sin(2 * np.pi * y * 20)
    over = (np.floor(x * 20 * 2) + np.floor(y * 20 * 2)) % 2
    save('weave', np.where(over > 0, np.abs(a), np.abs(b)) * 0.6, 2.4)


if __name__ == '__main__':
    main()
