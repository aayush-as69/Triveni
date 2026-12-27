"""Things the team handles. Each hangs from a hand, or stands in front of the worker."""
import numpy as np
from shapes import Part, blob, box, curve, ellipsoid, tube, vec

CARD, CREAM, TEAL, INK = '#c99a62', '#f6efe2', '#1f7d71', '#22303f'


def block(centre, half, color, rounding=0.004, material='cloth', bevel=2):
    """A box with softened edges, as six slightly pillowed faces."""
    centre, half = np.asarray(centre, float), np.asarray(half, float)
    r = min(rounding, half.min() * 0.95)
    pts, faces = [], []
    for axis in range(3):
        for s in (1, -1):
            u, v = [a for a in range(3) if a != axis]
            start = len(pts)
            for i in (-1, 1):
                for j in (-1, 1):
                    p = np.zeros(3)
                    p[axis], p[u], p[v] = s * half[axis], i * (half[u] - r), j * (half[v] - r)
                    pts.append(centre + p)
            order = (start, start + 2, start + 3, start + 1)
            faces.append(order if (s > 0) == (axis != 1) else order[::-1])
    # edges and corners close the gaps between the six faces
    key = {}
    for k, p in enumerate(pts):
        key.setdefault(tuple(np.sign(np.round(p - centre, 6))), []).append(k)
    for ks in key.values():
        faces.append(tuple(ks) if np.dot(np.cross(pts[ks[1]] - pts[ks[0]], pts[ks[2]] - pts[ks[0]]), pts[ks[0]] - centre) > 0 else tuple(ks[::-1]))
    n = len(pts)
    for a in range(n):
        for b in range(a + 1, n):
            pa, pb = pts[a] - centre, pts[b] - centre
            la, lb = np.argmax(np.isclose(np.abs(pa), half)), np.argmax(np.isclose(np.abs(pb), half))
            same = np.isclose(pa, pb)
            if la == lb and a // 4 == b // 4 and same.sum() == 2:  # one edge of a face: join it to the neighbouring face
                along = int(np.argmin(same))
                other = 3 - la - along
                for c in range(n):
                    if c // 4 != a // 4 and np.isclose(abs(pts[c][other] - centre[other]), half[other]) and np.sign(pts[c] - centre)[other] == np.sign(pa[other]) and np.isclose(pts[c][along], pts[a][along]) and np.sign(pts[c] - centre)[la] == np.sign(pa[la]):
                        for d in range(n):
                            if d // 4 == c // 4 and np.isclose(pts[d][along], pts[b][along]) and np.isclose(pts[d][la], pts[c][la]) and d != c and a // 4 < c // 4:
                                quad = (a, b, d, c)
                                normal = np.cross(pts[b] - pts[a], pts[c] - pts[a])
                                faces.append(quad if normal @ (pts[a] + pts[d] - 2 * centre) > 0 else quad[::-1])
    return Part(np.array(pts), faces, color=color, material=material)


def sheet(at, wide, tall, lines, both_sides=True):
    """Paper with printed lines, readable from the front and the back."""
    parts = [block(at, (wide, tall, 0.003), CREAM, 0.002, 'paper')]
    for s in ((1, -1) if both_sides else (1,)):
        for x, y, w, color in lines:
            parts.append(block(at + vec(s * x * wide, y * tall, s * 0.0036), (w * wide, 0.0042, 0.0006), color, 0.0003, 'paper'))
    return parts


def clip(at, wide=0.026):
    return [block(at, (wide, 0.013, 0.008), '#d8d2c6', 0.004, 'metal'), block(at + vec(0, 0.013, 0), (wide * 0.45, 0.008, 0.006), '#c9c2b4', 0.004, 'metal')]


LINES = [(0, 0.30, 0.68, '#b9ac97'), (0, 0.12, 0.68, '#b9ac97'), (-0.18, -0.06, 0.50, '#b9ac97'), (-0.34, -0.34, 0.34, '#b9ac97'), (0.42, -0.34, 0.20, TEAL), (0.42, -0.50, 0.20, TEAL)]


def invoice():
    at = vec(0, 0.072, 0.004)
    return [*sheet(at, 0.082, 0.105, LINES), block(at + vec(0, 0.108, 0), (0.030, 0.014, 0.0075), TEAL, 0.004, 'leather')]


def clipboard():
    at = vec(-0.02, 0.070, 0.0)
    back = [block(at, (0.086, 0.112, 0.005), TEAL, 0.004, 'leather')]
    page = sheet(at + vec(0, -0.006, -0.008), 0.074, 0.094, [], both_sides=False)
    for x, y, w, color in LINES:
        page.append(block(at + vec(-x * 0.074, y * 0.094 - 0.006, -0.0118), (w * 0.074, 0.004, 0.0006), color, 0.0003, 'paper'))
    return [*back, *page, *clip(at + vec(0, 0.106, -0.006))]


def pencil():
    line = np.array([-0.045, -0.040, 0.045, 0.050, 0.068, 0.078])
    part = tube(np.column_stack([0 * line, 0 * line, -line])[::-1], np.array([0.0012, 0.0045, 0.0075, 0.0075, 0.0075, 0.006])[::1], 8, front=(0, 1, 0), color='#f0b429', material='leather')
    z = part.points[:, 2]
    part.paint('#e9c9a0', (z < -0.052) * 1.0)
    part.paint(INK, (z < -0.066) * 1.0)
    part.paint('#e4617a', (z > 0.041) * 1.0)
    return [part]


def crate():
    """An open carton on a low stool. The ten units are separate, so the page can show the real count."""
    parts, low, high, w, d = [], 0.265, 0.445, 0.190, 0.125
    at = vec(0, 0, 0.345)
    parts.append(block(at + vec(0, low - 0.014, 0), (0.215, 0.014, 0.150), '#d9b98a', 0.006, 'cloth'))
    for x in (-0.18, 0.18):
        for z in (-0.115, 0.115):
            parts.append(tube([at + vec(x, y, z) for y in (0.0, 0.03, 0.22, 0.25)], np.array([0.012, 0.014, 0.017, 0.017]), 10, color='#c29d6b', material='cloth'))
    mid, half = (low + high) / 2, (high - low) / 2
    for x in (-w, w):
        parts.append(block(at + vec(x, mid, 0), (0.005, half, d), CARD, 0.002, 'paper'))
    for z in (-d, d):
        parts.append(block(at + vec(0, mid, z), (w, half, 0.005), CARD, 0.002, 'paper'))
    parts.append(block(at + vec(0, low + 0.005, 0), (w, 0.005, d), '#a97c48', 0.002, 'paper'))
    flap = lambda a, b, thick: tube(np.array([a, (np.array(a) + b) / 2, b]), np.full((3, 2), thick), 4, front=(0, 1, 0), color='#d5a970', material='paper')
    for s in (1, -1):  # flaps folded outwards
        for t in (0,):
            parts.append(_flap(at + vec(s * w, high, 0), vec(s * 0.085, 0.030, 0), vec(0, 0, d)))
            parts.append(_flap(at + vec(0, high, s * d), vec(0, 0.020 if s > 0 else 0.055, s * 0.075), vec(w, 0, 0)))
    label = at + vec(0.080, mid + 0.006, d + 0.0055)
    parts += [block(label, (0.048, 0.034, 0.0008), CREAM, 0.0005, 'paper'), block(label + vec(-0.012, 0.016, 0.001), (0.030, 0.0035, 0.0006), '#b9ac97', 0.0003, 'paper')]
    parts += [block(label + vec(-0.034 + 0.0085 * k, -0.010, 0.001), (0.0018 + 0.0012 * (k % 3 == 0), 0.013, 0.0006), INK, 0.0003, 'paper') for k in range(9)]
    units = {}
    for k in range(10):
        x, z = (k % 5 - 2) * 0.073, 0.055 if k < 5 else -0.055
        middle = at + vec(x, high - 0.048, z)
        units[f'unit.{k + 1}'] = (middle, [block(vec(0, 0, 0), (0.0325, 0.062, 0.048), '#f3ead9', 0.007, 'paper'), block(vec(0, 0.0622, 0), (0.0325, 0.0008, 0.009), TEAL, 0.0004, 'paper')])
    return parts, units


def _flap(hinge, reach, side):
    n = np.cross(side, reach)
    n = n / np.linalg.norm(n) * 0.004
    pts = np.array([hinge - side, hinge + side, hinge + side * 0.96 + reach, hinge - side * 0.96 + reach])
    pts = np.vstack([pts + n, pts - n])
    faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    if np.cross(pts[1] - pts[0], pts[2] - pts[0]) @ n < 0:
        faces = [f[::-1] for f in faces]
    return Part(pts, faces, color='#d8ae76', material='paper')
