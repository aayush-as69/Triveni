"""Soft shapes for the characters, as plain arrays: swept tubes and smooth blobs.

Space: x is the character's left, y is up, z points at the viewer. A character is
about 1.5 units tall. Everything here is geometry; nothing knows about Blender.
"""
import numpy as np
from scipy.sparse import coo_matrix
from skimage.measure import marching_cubes


def vec(*xyz):
    return np.array(xyz, float)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def ease(x, lo=0.0, hi=1.0):
    x = np.clip((np.asarray(x, float) - lo) / (hi - lo), 0, 1)
    return x * x * (3 - 2 * x)


def rgb(text):
    return np.array([int(text[i:i + 2], 16) / 255 for i in (1, 3, 5)])


class Part:
    """Points, faces, per-corner texture coordinates, per-point colours and bone weights."""

    def __init__(self, points, faces, uvs=None, color='#ffffff', material='cloth'):
        self.points = np.asarray(points, float)
        self.faces = faces
        self.uvs = uvs if uvs is not None else [[(0, 0)] * len(f) for f in faces]
        self.material = material
        self.weights = {}
        self.paint(color)

    def paint(self, color, amount=1.0):
        color = rgb(color) if isinstance(color, str) else np.asarray(color, float)
        amount = np.broadcast_to(np.asarray(amount, float), (len(self.points),))[:, None]
        base = getattr(self, 'colors', np.ones_like(self.points))
        self.colors = base * (1 - amount) + color * amount
        return self

    def bind(self, **weights):
        """bind(head=1) or bind(chest=array, arm=array). Dots in bone names are written as two underscores."""
        for bone, w in weights.items():
            self.weights[bone.replace('__', '.')] = np.broadcast_to(np.asarray(w, float), (len(self.points),)).copy()
        return self

    def move(self, offset):
        self.points = self.points + np.asarray(offset, float)
        return self

    def mirrored(self):
        """The same part on the other side of the body, with .L bones becoming .R."""
        flip = {'.L': '.R', '.R': '.L'}
        twin = Part(self.points * [-1, 1, 1], [f[::-1] for f in self.faces], [u[::-1] for u in self.uvs], material=self.material)
        twin.colors = self.colors.copy()
        twin.weights = {(b[:-2] + flip[b[-2:]] if b[-2:] in flip else b): w.copy() for b, w in self.weights.items()}
        return twin


def curve(points, n):
    """A smooth line through the points (Catmull-Rom), as n samples."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    t = np.linspace(0, len(p) - 3, n)
    i = np.minimum(t.astype(int), len(p) - 4)
    f = (t - i)[:, None]
    a, b, c, d = p[i], p[i + 1], p[i + 2], p[i + 3]
    return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)


def profile(stops, n):
    """Values along a line from (position, value) pairs, smoothly joined."""
    at, value = zip(*stops)
    t, value, out = np.linspace(0, 1, n), np.asarray(value, float), []
    for x in t:
        k = min(max(np.searchsorted(at, x) - 1, 0), len(at) - 2)
        out.append(value[k] + (value[k + 1] - value[k]) * ease(x, at[k], at[k + 1]))
    return np.array(out)


def tube(points, radii, sides=18, outline=None, away_from=None, front=(0, 0, 1), closed=False, tile=0.06, **kw):
    """An ellipse swept along a line. `radii` is one number per point, or (across, front) pairs.

    The front of the ellipse faces away from the point `away_from`, or towards `front`.
    `outline(angle, t)` scales the cross-section, for ribs, folds and strands.
    """
    p = np.asarray(points, float)
    r = np.asarray(radii, float)
    r = np.stack([r, r], 1) if r.ndim == 1 else r
    n = len(p)
    along = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else unit(np.gradient(p, axis=0))
    out = p - away_from if away_from is not None else np.broadcast_to(np.asarray(front, float), p.shape).copy()
    out = unit(out - (out * along).sum(1, keepdims=True) * along)
    across = np.cross(along, out)
    angle = np.arange(sides) / sides * 2 * np.pi
    t = np.linspace(0, 1, n)
    scale = np.ones((n, sides)) if outline is None else np.broadcast_to(outline(angle[None], t[:, None]), (n, sides))
    ring = (across[:, None] * (np.cos(angle) * r[:, :1])[..., None] + out[:, None] * (np.sin(angle) * r[:, 1:])[..., None])
    pts = (p[:, None] + ring * scale[..., None]).reshape(-1, 3)

    round_ = max(1, round(2 * np.pi * r.mean() / tile))
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]) / tile
    faces, uvs = [], []
    for i in range(n if closed else n - 1):
        k = (i + 1) % n
        v0, v1 = length[i], length[k] if k else length[i] + 1
        for j in range(sides):
            m = (j + 1) % sides
            u0, u1 = j / sides * round_, (j + 1) / sides * round_
            faces.append((i * sides + j, k * sides + j, k * sides + m, i * sides + m))
            uvs.append([(u0, v0), (u0, v1), (u1, v1), (u1, v0)])
    if not closed:
        for i, flip in ((0, False), (n - 1, True)):
            hub = len(pts)
            pts = np.vstack([pts, p[i]])
            for j in range(sides):
                a, b = i * sides + j, i * sides + (j + 1) % sides
                faces.append((hub, b, a) if flip else (hub, a, b))
                uvs.append([(0, 0)] * 3)
    part = Part(pts, faces, uvs, **kw)
    part.t = np.concatenate([np.repeat(t, sides), [] if closed else [0, 1]])
    part.angle = np.concatenate([np.tile(angle, n), [] if closed else [0, 0]])
    return part


# Distance fields: negative inside, positive outside.

def ellipsoid(p, centre, radii):
    q = p - np.asarray(centre, float)
    r = np.asarray(radii, float)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / r ** 2, axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def capsule(p, a, b, ra, rb=None):
    a, b = np.asarray(a, float), np.asarray(b, float)
    h = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - h[..., None] * (b - a), axis=-1) - (ra + ((rb if rb is not None else ra) - ra) * h)


def box(p, centre, half, rounding=0.01):
    q = np.abs(p - np.asarray(centre, float)) - (np.asarray(half, float) - rounding)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - rounding


def blend(a, b, k):
    """Smooth union."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def carve(a, b, k):
    """a with b smoothly removed."""
    return -blend(-a, b, k)


def clip_to(a, b, k):
    """Smooth intersection."""
    return -blend(-a, -b, k)


def blob(field, lo, hi, cell, smooth=3, **kw):
    """The surface where the field is zero, with evenly spread points."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / cell).astype(int) + 1
    grid = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * cell for i in range(3)], indexing='ij'), -1)
    pts, tris, *_ = marching_cubes(field(grid), 0, spacing=(cell,) * 3, gradient_direction='ascent')
    pts, tris = pts + lo, tris[:, ::-1]  # corners in the order that makes the outside face out
    i = np.concatenate([tris[:, a] for a in (0, 1, 2)])
    j = np.concatenate([tris[:, a] for a in (1, 2, 0)])
    near = coo_matrix((np.ones(len(i)), (i, j)), (len(pts),) * 2).tocsr()
    near = ((near + near.T) > 0).astype(float)
    count = np.asarray(near.sum(1))
    for _ in range(smooth):
        pts = pts + (near @ pts / count - pts) * 0.6
        pts = pts - normal_of(field, pts) * field(pts)[:, None]
    uvs = []
    for tri in tris:  # flat projection along whichever axis the face points
        axis = np.argmax(np.abs(np.cross(pts[tri[1]] - pts[tri[0]], pts[tri[2]] - pts[tri[0]])))
        uvs.append((pts[tri][:, [a for a in (0, 1, 2) if a != axis]] / 0.06).tolist())
    return Part(pts, [tuple(t) for t in tris.tolist()], uvs, **kw)


def normal_of(field, p, h=1e-3):
    return unit(np.stack([field(p + h * e) - field(p - h * e) for e in np.eye(3)], -1))


def drop_onto(field, xy, start=0.6, offset=0.0):
    """The z of the front surface at each (x, y), by walking in from the viewer."""
    p = np.column_stack([xy, np.full(len(xy), start)])
    for _ in range(60):
        p[:, 2] -= np.maximum(field(p), 0) * 0.8
    return p + [0, 0, offset]
