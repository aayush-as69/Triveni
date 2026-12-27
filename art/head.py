"""Faces and hair. Eyes, lids, brows and the mouth stay separate, so the page can move them."""
import numpy as np
from body import bind_trunk
from shapes import (Part, blend, blob, capsule, carve, clip_to, curve, drop_onto, ease, ellipsoid, normal_of, profile, rgb, tube, unit, vec)

C = vec(0, 1.188, 0)  # middle of the head
SKULL_AT, SKULL = C + vec(0, 0.020, -0.010), vec(0.245, 0.250, 0.240)

# Mouth shapes: half width, height, curve of the corners, opening up, opening down, lopsidedness.
MOUTHS = {
    'rest': (0.040, 0.000, 0.011, 0.0032, 0.0032, 0.0),
    'smile': (0.058, 0.004, 0.024, 0.0036, 0.0036, 0.0),
    'open': (0.056, 0.008, 0.016, 0.0040, 0.0500, 0.0),
    'talk': (0.038, 0.002, 0.006, 0.0080, 0.0260, 0.0),
    'oh': (0.021, 0.000, 0.000, 0.0200, 0.0230, 0.0),
    'flat': (0.036, 0.000, 0.000, 0.0034, 0.0034, 0.0),
    'frown': (0.041, -0.006, -0.018, 0.0034, 0.0034, 0.0),
    'smirk': (0.046, 0.003, 0.012, 0.0036, 0.0036, 0.013),
}


def direction(azimuth, elevation):
    """Azimuth 0 is the face, 90 the left ear, 180 the back. Elevation 90 is the top."""
    a, e = np.radians(azimuth), np.radians(elevation)
    return np.stack([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)], -1)


class Head:
    def __init__(self, skin, iris='#5b3218', brow='#2b1b17', cheeks=1.0, jaw=1.0, nose=1.0, blush='#e57f6a', lips=None, ears=True):
        self.skin, self.iris, self.brow, self.blush = skin, iris, brow, blush
        self.cheeks, self.jaw, self.nose, self.ears = cheeks, jaw, nose, ears
        self.lips = lips or '#%02x%02x%02x' % tuple(int(255 * v) for v in rgb(skin) * 0.62 + rgb('#a8443c') * 0.38)
        self.over = []  # beards and moustaches, which the mouth sits on
        self.eye_at = [drop_onto(self.field, [(C[0] + x, C[1] - 0.004)])[0] - [0, 0, 0.026] for x in (0.099, -0.099)]

    def field(self, p):
        """The bare head as a distance field."""
        q = p - C
        d = ellipsoid(p, SKULL_AT, SKULL)
        d = blend(d, ellipsoid(q, (0, -0.105, 0.022), (0.213 * self.cheeks, 0.150 * self.jaw, 0.192)), 0.08)
        d = blend(d, ellipsoid(q, (0, -0.195, 0.105), (0.070 * self.jaw, 0.055, 0.060)), 0.06)
        side = np.stack([np.abs(q[..., 0]), q[..., 1], q[..., 2]], -1)
        d = carve(d, ellipsoid(side, (0.100, 0.002, 0.262), (0.070, 0.078, 0.050)), 0.045)
        d = blend(d, ellipsoid(q, (0, -0.062, 0.232), (0.031 * self.nose, 0.026 * self.nose, 0.034 * self.nose)), 0.018)
        if self.ears:
            ear = ellipsoid(side, (0.246, -0.036, -0.012), (0.026, 0.060, 0.044))
            ear = carve(ear, ellipsoid(side, (0.274, -0.034, 0.004), (0.022, 0.036, 0.026)), 0.012)
            d = blend(d, ear, 0.016)
        return d

    def surface(self, p):
        d = self.field(p)
        for extra in self.over:
            d = np.minimum(d, extra(p))
        return d

    def on(self, azimuth, elevation, lift=0.0):
        out = direction(azimuth, elevation)
        return SKULL_AT + out * (1 / np.linalg.norm(out / SKULL, axis=-1, keepdims=True) + np.asarray(lift, float)[..., None])

    def skin_part(self):
        part = blob(self.field, C - [0.31, 0.29, 0.29], C + [0.31, 0.30, 0.31], 0.0125, color=self.skin, material='skin')
        q = part.points - C
        near = lambda x, y, z, r: np.exp(-(((np.abs(q[:, 0]) - x) ** 2 + (q[:, 1] - y) ** 2 + (q[:, 2] - z) ** 2) / r ** 2))
        part.paint(self.blush, 0.42 * near(0.140, -0.082, 0.165, 0.055) + 0.30 * near(0, -0.062, 0.262, 0.026) + 0.30 * near(0.262, -0.036, 0, 0.045))
        return part.bind(head=1)

    # Moving face parts: name -> (pivot, scale, turn, part). They hang from the head bone.

    def moving(self, lashes=1.0, brow_shape=(0.010, 0.012), brow_lift=0.0):
        nodes = {}
        for side, at, s in (('L', self.eye_at[0], 1), ('R', self.eye_at[1], -1)):
            socket = (at, vec(0.060, 0.073, 0.044), s * 11)
            nodes[f'eye.{side}'] = (*socket, eyeball(self.iris, s))
            nodes[f'glint.{side}'] = (*socket, glint(s))
            nodes[f'lid.{side}'] = (*socket, eyelid(self.skin, s, lashes))
            nodes[f'lidlow.{side}'] = (*socket, eyelid(self.skin, s, 0.0, lower=True))
            nodes[f'brow.{side}'] = self.eyebrow(s, *brow_shape, brow_lift)
        return nodes

    def eyebrow(self, side, arch, thick, lift):
        t = np.linspace(-1, 1, 12)
        xy = np.column_stack([C[0] + side * (0.100 + 0.050 * t), C[1] + 0.112 + lift + arch * (1 - t ** 2) - 0.006 * t])
        pts = drop_onto(self.field, xy, offset=0.004)
        middle = pts[6]
        r = np.column_stack([thick * profile([(0, 0.75), (0.25, 1.05), (0.7, 0.8), (1, 0.25)], 12), np.full(12, 0.0075)])
        part = tube(pts - middle, r, 10, front=(0, 0.2, 1), color=self.brow, material='hair')
        return middle, vec(1, 1, 1), 0, part

    def mouth(self, teeth='#fbf6ee', gap=False):
        """One mesh with a morph target per mouth shape. Rows: lip, teeth, dark, tongue, lip."""
        a = np.linspace(-1, 1, 23)
        colors = [self.lips] * 2 + [teeth] * 2 + ['#4a1518'] * 2 + ['#d9675f'] * 2 + [self.lips] * 2

        def points(shape):
            width, height, bend, up, down, skew = MOUTHS[shape]
            middle = height + bend * a ** 2 + skew * a
            taper = np.sqrt(np.maximum(1 - a ** 4, 0))
            top, low = middle + up * taper, middle - down * taper
            tall = top - low
            is_open = float(up + down > 0.02)
            bite = top - tall * 0.30 * is_open * (down > 0.03)
            tongue = low + tall * is_open * 0.36 * (1 - 0.8 * a ** 2)
            lip = 0.0062 * np.sqrt(np.maximum(1 - a ** 6, 0.02))
            rows = [top + lip, top, top, bite, bite, tongue, tongue, low, low, low - lip * 1.25]
            x = np.array([width + 0.006, width] + [width] * 6 + [width, width + 0.006])[:, None] * a
            xy = np.stack([C[0] + x, C[1] - 0.128 + np.array(rows)], -1).reshape(-1, 2)
            return drop_onto(self.surface, xy, offset=0.0035)

        n = len(a)
        faces = [(r * n + i, (r + 1) * n + i, (r + 1) * n + i + 1, r * n + i + 1) for r in range(0, 9, 2) for i in range(n - 1)]
        pivot = drop_onto(self.surface, [(0, C[1] - 0.128)])[0]
        part = Part(points('rest') - pivot, faces, material='mouth')
        part.colors = np.repeat([rgb(c) for c in colors], n, axis=0)
        if gap:
            part.colors[2 * n + 11] = part.colors[3 * n + 11] = rgb('#4a1518')
        part.shapes = {name: points(name) - pivot for name in MOUTHS if name != 'rest'}
        return {'mouth': (pivot, vec(1, 1, 1), 0, part)}

    # Hair

    def region(self, line):
        """Outside distance for hair: `line` gives the lowest height for each angle around the head."""
        at, low = zip(*line)

        def keep(p):
            q = p - C
            return (np.interp(np.degrees(np.arctan2(np.abs(q[..., 0]), q[..., 2])), at, low) - q[..., 1]) * 0.85
        return keep

    def cap(self, color, lift=0.017, line=((0, 0.150), (35, 0.138), (58, 0.075), (78, -0.005), (92, -0.030), (110, -0.075), (180, -0.165))):
        keep = self.region(line)
        part = blob(lambda p: clip_to(ellipsoid(p, SKULL_AT, SKULL + lift), keep(p), 0.02), C - [0.31, 0.29, 0.31], C + [0.31, 0.32, 0.31], 0.017, color=color, material='hair')
        return part.bind(head=1)

    def lock(self, points, width, thick, color, ridges=5, n=20, sides=16, shape=((0, 0.45), (0.25, 1), (0.6, 0.9), (1, 0.06)), light=0.30, **bind):
        """A clump of hair along 3D points, with grooves like combed strands."""
        size = profile(shape, n)
        part = tube(curve(points, n), np.column_stack([width * size, thick * size]), sides, lambda a, t: 1 + 0.075 * np.cos(ridges * a + 2.5 * t), away_from=SKULL_AT, color=color, material='hair')
        part.colors = part.colors * (1 + light * (np.cos(ridges * part.angle + 2.5 * part.t) * 0.5 + 0.2 * np.sin(part.t * 3)))[:, None]
        return part.bind(**(bind or {'head': 1}))

    def sweep(self, start, end, lift, width, thick, color, n=20, **kw):
        """A clump combed over the head by the shortest way between two (azimuth, elevation) points."""
        a, b = direction(*start), direction(*end)
        w = np.arccos(np.clip(a @ b, -1, 1))
        t = np.linspace(0, 1, 9)[:, None]
        d = (np.sin((1 - t) * w) * a + np.sin(t * w) * b) / np.sin(w)
        points = SKULL_AT + d * (1 / np.linalg.norm(d / SKULL, axis=1, keepdims=True) + profile(lift, 9)[:, None])
        return self.lock(points, width, thick, color, n=n, **kw)

    def curls(self, spots, size, color, seed=3):
        """A soft heap of round curls at (azimuth, elevation, lift) spots."""
        rnd = np.random.default_rng(seed)
        balls = [(self.on(a, e, h), size * rnd.uniform(0.82, 1.18)) for a, e, h in spots]
        at = np.array([b for b, _ in balls])

        def field(p):
            d = np.full(p.shape[:-1], 9.0)
            for middle, r in balls:
                q = p - middle
                twist = np.arctan2(q[..., 1], q[..., 0]) * 2 + np.linalg.norm(q, axis=-1) * 90
                d = blend(d, np.linalg.norm(q, axis=-1) - r * (1 + 0.09 * np.sin(twist)), 0.007)
            return d
        part = blob(field, at.min(0) - size * 1.7, at.max(0) + size * 1.7, 0.011, smooth=1, color=color, material='hair')
        return part.bind(head=1)

    def beard(self, color, length=0.011, top=((0, -0.086), (0.045, -0.090), (0.080, -0.128), (0.130, -0.158), (0.180, -0.140), (0.215, -0.070), (0.245, 0.020), (0.30, 0.03))):
        at, line = zip(*top)

        def field(p):
            q = p - C
            shell = self.field(p) - length * ease(q[..., 1], 0.03, -0.09) - 0.004
            above = (q[..., 1] - np.interp(np.abs(q[..., 0]), at, line)) * 0.8
            return clip_to(clip_to(shell, above, 0.016), -0.045 - q[..., 2], 0.03)
        self.over.append(field)
        part = blob(field, C - [0.30, 0.30, 0.10], C + [0.30, 0.06, 0.32], 0.0115, color=color, material='hair')
        q = part.points - C
        part.colors *= (1 + 0.22 * np.sin(q[:, 0] * 210 + np.sin(q[:, 1] * 90) * 1.5) * np.cos(q[:, 1] * 60))[:, None]
        return part.bind(head=1)

    def moustache(self, color, width=0.075, thick=0.017, droop=0.016):
        parts = []
        for s in (1, -1):
            x = np.linspace(-0.004, width, 12)
            y = C[1] - 0.098 - droop * (x / width) ** 2 + 0.010 * np.sin(np.maximum(x, 0) / width * np.pi)
            pts = drop_onto(self.field, np.column_stack([s * x, y]), offset=0.007)
            part = tube(pts, np.column_stack([thick * profile([(0, 0.7), (0.35, 1), (1, 0.12)], 12), np.full(12, 0.010)]), 14, lambda a, t: 1 + 0.07 * np.cos(5 * a), front=FRONT, color=color, material='hair')
            parts.append(part.bind(head=1))
        return parts

    # Accessories

    def glasses(self, color, radius=0.083, thick=0.0050, lens=None, squash=1.0, low=0.004):
        parts, ring = [], np.arange(36) / 36 * 2 * np.pi
        rims = []
        for s, eye in ((1, self.eye_at[0]), (-1, self.eye_at[1])):
            middle = eye + [s * 0.004, -low, 0.066]
            path = middle + np.column_stack([np.cos(ring) * radius, np.sin(ring) * radius * squash, -s * np.cos(ring) * 0.016])
            parts.append(tube(path, np.full(36, thick), 8, closed=True, color=color, material='metal'))
            rims.append(middle)
            if lens:
                r = np.array([1e-4, radius * 0.5, radius])
                disc = tube(middle + np.array([[0, 0, 0.0], [0, 0, 1e-4], [0, 0, 2e-4]]), np.column_stack([r, r * squash]), 28, front=(0, 1, 0), color=lens, material='glass')
                disc.points[:, 2] -= s * (disc.points[:, 0] - middle[0]) * 0.19
                parts.append(disc)
        inner = [m + [-s * radius, 0.012, s * 0 + 0.015] for s, m in zip((1, -1), rims)]
        parts.append(tube(curve([inner[0], (inner[0] + inner[1]) / 2 + [0, 0.012, 0.012], inner[1]], 10), np.full(10, thick), 8, color=color, material='metal'))
        for s, m in zip((1, -1), rims):
            hinge = m + [s * radius, 0.016, -0.015]
            parts.append(tube(curve([hinge, [s * 0.232, hinge[1] + 0.004, 0.12], [s * 0.262, hinge[1], 0.0]], 10), np.full(10, thick * 0.9), 8, color=color, material='metal'))
        return [p.bind(head=1) for p in parts]

    def spot(self, x, y, size, color, material='skin', offset=0.001):
        """A small dome on the face: a bindi or a beauty mark."""
        at = drop_onto(self.field, [(C[0] + x, C[1] + y)], offset=offset)[0]
        return Part(*_ball(at, vec(size, size, size * 0.45)), color=color, material=material).bind(head=1)

    def jhumka(self, gold='#cf9b3a'):
        parts = []
        for s in (1, -1):
            top = C + [s * 0.262, -0.098, 0.004]
            y = np.array([0, -0.010, -0.014, -0.024, -0.038, -0.046, -0.050])
            r = np.array([0.004, 0.005, 0.011, 0.018, 0.022, 0.024, 0.020])
            bell = tube(top + np.column_stack([0 * y, y - 0.008, 0 * y]), r, 18, lambda a, t: 1 + 0.05 * np.cos(9 * a), front=FRONT, color=gold, material='metal')
            parts += [Part(*_ball(top, vec(0.008, 0.008, 0.008)), color=gold, material='metal'), bell]
            parts += [Part(*_ball(top + [np.cos(b) * 0.019, -0.063, np.sin(b) * 0.019], vec(0.0045, 0.0045, 0.0045)), color='#efe6d6', material='metal') for b in np.arange(6) * np.pi / 3]
        return [p.bind(head=1) for p in parts]

    def hoops(self, gold='#cf9b3a', radius=0.030):
        ring = np.arange(24) / 24 * 2 * np.pi
        return [tube(C + [s * 0.258, -0.110 - radius * 0.5, 0.006] + np.column_stack([0.3 * s * np.cos(ring) * radius, np.sin(ring) * radius, np.cos(ring) * radius]), np.full(24, 0.0048), 8, closed=True, color=gold, material='metal').bind(head=1) for s in (1, -1)]


FRONT = vec(0, 0, 1)


def _ball(at, radii, rows=8, cols=14):
    pts, faces = [], []
    for i in range(rows + 1):
        e = np.pi * i / rows
        for j in range(cols):
            a = 2 * np.pi * j / cols
            pts.append(at + radii * [np.sin(e) * np.cos(a), np.cos(e), np.sin(e) * np.sin(a)])
    for i in range(rows):
        for j in range(cols):
            k = (j + 1) % cols
            faces.append((i * cols + j, i * cols + k, (i + 1) * cols + k, (i + 1) * cols + j))
    return np.array(pts), faces


def ball(at, radii, **kw):
    return Part(*_ball(vec(*at), np.broadcast_to(np.asarray(radii, float), (3,))), **kw)


# Eyes are unit spheres, squashed by their socket. Turning one slides the iris over the surface.

def eyeball(iris, side):
    base = rgb(iris)
    rings = [(0, 0), (9, 0), (17.5, 0), (17.5, 1), (25, 1), (33, 1), (39, 1), (39, 2), (42, 2), (42, 3), (55, 3), (75, 3), (100, 3), (125, 3)]
    n, pts, colors = 36, [], []
    for degrees, zone in rings:
        e = np.radians(degrees)
        for j in range(n):
            a = 2 * np.pi * j / n
            pts.append((np.sin(e) * np.cos(a), np.sin(e) * np.sin(a), np.cos(e)))
            glow = 0.5 - 0.5 * np.sin(a)  # iris: darker under the lid, warmer below
            colors.append([rgb('#120b0a'), np.clip(base * (0.62 + 0.95 * glow * (degrees / 39)), 0, 1), base * 0.32, rgb('#fdfaf5')][zone])
    faces = [(i * n + j, (i + 1) * n + j, (i + 1) * n + (j + 1) % n, i * n + (j + 1) % n) for i in range(len(rings) - 1) if rings[i][0] != rings[i + 1][0] for j in range(n)]
    pts = np.array(pts)
    turn = np.radians(-side * 9)  # look straight ahead although the socket faces outwards
    pts = pts @ np.array([[np.cos(turn), 0, -np.sin(turn)], [0, 1, 0], [np.sin(turn), 0, np.cos(turn)]])
    part = Part(pts, faces, material='eye')
    part.colors = np.array(colors)
    return part


def glint(side):
    """The light in the eye. It stays put while the eye turns."""
    pts, faces = [], []
    for x, y, r in ((-0.20, 0.36, 0.17), (0.20, -0.26, 0.075)):
        z = np.sqrt(1 - x * x - y * y)
        centre = len(pts)
        out = unit(vec(x - side * 0.16, y, z))
        across = unit(np.cross((0, 1, 0), out))
        up = np.cross(out, across)
        pts.append(out * 1.035)
        for j in range(16):
            a = 2 * np.pi * j / 16
            pts.append(unit(out + r * (np.cos(a) * across + np.sin(a) * up)) * 1.022)
        faces += [(centre, centre + 1 + j, centre + 1 + (j + 1) % 16) for j in range(16)]
    return Part(np.array(pts), faces, color='#ffffff', material='glint')


def eyelid(skin, side, lashes, lower=False):
    """A visor hinged at the corners of the eye. At rest its edge crosses the middle; turning opens or shuts it."""
    a = np.radians(np.linspace(-90, 90, 25))
    b = np.radians(np.linspace(0, 128, 14)) * (-1 if lower else 1)
    r = 1.075
    pts = np.array([[r * np.sin(u), r * np.cos(u) * np.sin(v), r * np.cos(u) * np.cos(v)] for v in b for u in a])
    n = len(a)
    faces = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(b) - 1) for i in range(n - 1)]
    if lower:
        faces = [f[::-1] for f in faces]
    lid = Part(pts, faces, color=skin, material='skin')
    edge = np.array([[r * 1.01 * np.sin(u), 0.0, r * 1.01 * np.cos(u)] for u in a])
    outer = ease(np.sin(a) * side, 0.0, 1.0)
    thick = (0.030 if lower else 0.052 + 0.050 * lashes * outer) * np.sqrt(np.maximum(np.cos(a), 0.05))
    line = tube(edge, np.column_stack([thick, thick * 0.8]), 8, away_from=vec(0, 0, 0), color=skin if lower else '#1d1210', material='skin' if lower else 'hair')
    parts = [lid, line]
    if lashes and not lower:
        for k, spread in enumerate((58, 70, 81)):
            u = np.radians(spread) * side
            root = vec(r * np.sin(u), 0.02, r * np.cos(u))
            tip = root + vec(side * (0.15 + 0.05 * k), 0.13 + 0.02 * k, 0.05) * lashes
            parts.append(tube(curve([root, (root + tip) / 2 + [side * 0.03, -0.02, 0.02], tip], 6), 0.045 * np.array([1, 0.95, 0.8, 0.6, 0.35, 0.08]), 6, color='#1d1210', material='hair'))
    return parts
