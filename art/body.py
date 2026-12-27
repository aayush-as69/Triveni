"""The shared skeleton, and everything below the neck: hands, legs, shoes and clothes.

All characters use the same joints, so one set of movements fits everybody. In the
rest pose every joint is unrotated and the arms hang 40 degrees away from the body.
"""
import numpy as np
from shapes import Part, blend, blob, box, capsule, carve, clip_to, curve, ease, ellipsoid, profile, tube, unit, vec

ARM = unit(vec(np.sin(np.radians(40)), -np.cos(np.radians(40)), 0))  # left arm at rest
FRONT = vec(0, 0, 1)
PALM = np.cross(ARM, FRONT)  # which way the left palm faces at rest
SHOULDER, UPPER, FORE = vec(0.138, 0.832, 0), 0.165, 0.155
ELBOW = SHOULDER + ARM * UPPER
WRIST = ELBOW + ARM * FORE
HIP, KNEE, ANKLE = vec(0.082, 0.52, 0), vec(0.085, 0.31, 0), vec(0.088, 0.095, 0)

JOINTS = {
    'root': (None, vec(0, 0, 0)),
    'hips': ('root', vec(0, 0.54, 0)),
    'spine': ('hips', vec(0, 0.64, 0)),
    'chest': ('spine', vec(0, 0.74, 0)),
    'neck': ('chest', vec(0, 0.90, -0.005)),
    'head': ('neck', vec(0, 0.955, 0)),
    'tail.1': ('head', vec(0, 1.345, -0.24)),
    'tail.2': ('tail.1', vec(0, 1.245, -0.38)),
}
for name, parent, at in [
    ('arm.L', 'chest', SHOULDER), ('elbow.L', 'arm.L', ELBOW), ('hand.L', 'elbow.L', WRIST),
    ('grip.L', 'hand.L', WRIST + ARM * 0.058 + PALM * 0.022),
    ('thumb.L', 'hand.L', WRIST + ARM * 0.014 + FRONT * 0.024),
    ('index.L', 'hand.L', WRIST + ARM * 0.050 + FRONT * 0.021), ('index2.L', 'index.L', WRIST + ARM * 0.082 + FRONT * 0.023),
    ('fingers.L', 'hand.L', WRIST + ARM * 0.048 - FRONT * 0.010), ('fingers2.L', 'fingers.L', WRIST + ARM * 0.080 - FRONT * 0.011),
    ('leg.L', 'hips', HIP), ('knee.L', 'leg.L', KNEE), ('foot.L', 'knee.L', ANKLE),
]:
    JOINTS[name] = (parent, at)
    JOINTS[name.replace('.L', '.R')] = (parent.replace('.L', '.R'), at * [-1, 1, 1])


def both(part):
    return [part, part.mirrored()]


# Bone weights along the trunk, an arm and a leg.

def bind_trunk(part):
    y = part.points[:, 1]
    hips, chest, neck = 1 - ease(y, 0.54, 0.66), ease(y, 0.66, 0.80), ease(y, 0.895, 0.935)
    return part.bind(hips=hips, spine=np.maximum(1 - hips - chest, 0), chest=chest * (1 - neck), neck=chest * neck)


def bind_arm(part):
    s = (part.points - SHOULDER) @ ARM
    chest, fore, hand = 1 - ease(s, -0.05, 0.05), ease(s, UPPER - 0.045, UPPER + 0.045), ease(s, UPPER + FORE - 0.02, UPPER + FORE + 0.012)
    return part.bind(chest=chest, arm__L=(1 - chest) * (1 - fore), elbow__L=fore * (1 - hand), hand__L=hand)


def bind_leg(part):
    y = part.points[:, 1]
    hips, shin, foot = ease(y, 0.47, 0.565), 1 - ease(y, 0.265, 0.355), 1 - ease(y, 0.075, 0.105)
    return part.bind(hips=hips, leg__L=(1 - hips) * (1 - shin), knee__L=shin * (1 - foot), foot__L=foot)


def neck(skin):
    y = np.linspace(0.84, 1.03, 8)
    part = tube(np.column_stack([0 * y, y, 0 * y - 0.005]), np.full((8, 2), 0.062), color=skin, material='skin')
    head = ease(part.points[:, 1], 0.93, 1.0)
    return [part.bind(head=head, neck=1 - head)]


def hands(skin):
    def at(along, thumb=0.0, palm=0.0):
        return WRIST + ARM * along + FRONT * thumb + PALM * palm

    def field(p):
        d = capsule(p, at(-0.02), at(0.012), 0.026, 0.029)
        d = blend(d, capsule(p, at(0.026, 0.010), at(0.026, -0.012), 0.027), 0.02)
        for a, b, c in [(at(0.045, 0.021), at(0.080, 0.024), at(0.104, 0.024, 0.005)),
                        (at(0.047, 0.001), at(0.084, 0.001), at(0.110, 0.0, 0.005)),
                        (at(0.043, -0.019), at(0.076, -0.022), at(0.098, -0.023, 0.005))]:
            d = blend(d, np.minimum(capsule(p, a, b, 0.0150, 0.0145), capsule(p, b, c, 0.0145, 0.0135)), 0.007)
        return blend(d, np.minimum(capsule(p, at(0.012, 0.018), at(0.036, 0.046), 0.0165), capsule(p, at(0.036, 0.046), at(0.058, 0.060), 0.0165, 0.0145)), 0.012)

    part = blob(field, WRIST - 0.14, WRIST + 0.14, 0.0065, color=skin, material='skin')
    q = part.points - WRIST
    part.points = WRIST + q * 1.14
    along, side = q @ ARM, q @ FRONT
    thumb = ease(along * 0.5 + side, 0.030, 0.048)
    beyond, tip = ease(along, 0.040, 0.058) * (1 - thumb), ease(along, 0.072, 0.090) * (1 - thumb)
    index = ease(side, 0.008, 0.014)
    part.bind(hand__L=(1 - thumb) * (1 - beyond), thumb__L=thumb,
              index__L=(beyond - tip) * index, index2__L=tip * index, fingers__L=(beyond - tip) * (1 - index), fingers2__L=tip * (1 - index))
    return both(part)


def shoes(upper, stripe, sole='#efe6d6'):
    turn = np.radians(10)
    spin = np.array([[np.cos(turn), 0, np.sin(turn)], [0, 1, 0], [-np.sin(turn), 0, np.cos(turn)]])

    def place(part):
        part.points = part.points @ spin.T + [ANKLE[0], 0, 0]
        return both(part.bind(foot__L=1))

    def outline_of(p, grow):
        flat = p * [1, 0, 1]
        return blend(capsule(flat, (0, 0, -0.045), (0.004, 0, 0.09), 0.045 + grow, 0.053 + grow), capsule(flat, (0, 0, 0), (0.002, 0, 0.1), 0.044 + grow, 0.052 + grow), 0.02)

    def sole_field(p):
        return clip_to(outline_of(p, 0.006), np.abs(p[..., 1] - 0.020) - 0.018, 0.012)

    def upper_field(p):
        d = blend(ellipsoid(p, (0.003, 0.040, 0.090), (0.052, 0.040, 0.062)), ellipsoid(p, (0, 0.060, -0.020), (0.046, 0.062, 0.062)), 0.05)
        d = blend(d, capsule(p, (0, 0.085, 0.004), (0.002, 0.052, 0.085), 0.034, 0.026), 0.03)
        return clip_to(d, 0.026 - p[..., 1], 0.006)

    shoe = blob(upper_field, (-0.09, 0, -0.12), (0.09, 0.15, 0.18), 0.008, color=upper, material='leather')
    x, y, z = shoe.points.T
    shoe.paint(stripe, ease(np.abs(x), 0.026, 0.030) * ease(0.018 - np.abs(z - 0.012 - (y - 0.05) * 0.5), 0, 0.004))
    shoe.paint(stripe, ease(-z, 0.058, 0.063) * ease(y, 0.05, 0.055))
    laces = [tube(curve([(-0.026, 0.074 - 0.012 * i, 0.028 + 0.022 * i), (0, 0.097 - 0.016 * i, 0.036 + 0.022 * i), (0.027, 0.074 - 0.012 * i, 0.028 + 0.022 * i)], 9), np.full(9, 0.0052), 8, color=sole, material='cloth') for i in range(3)]
    parts = [blob(sole_field, (-0.09, -0.02, -0.13), (0.09, 0.06, 0.19), 0.009, color=sole, material='leather'), shoe, *laces]
    return [side for part in parts for side in place(part)]


def ankles(skin):
    y = np.linspace(0.30, 0.055, 8)
    return both(bind_leg(tube(np.column_stack([0 * y + 0.0875, y, 0 * y - 0.004]), np.linspace(0.043, 0.034, 8), 14, color=skin, material='skin')))


def trousers(color, width=0.086, cuff=None, length=0.125, waist=0.63, fit=0.0):
    y = np.linspace(0.57, length, 16)
    drop = ease(-y, -0.57, -length)
    path = np.column_stack([0.078 + 0.012 * drop, y, 0 * y])
    leg = tube(path, width * profile([(0, 1.02), (0.4, 1.0), (0.75, 0.93), (1, 1.02)], 16), 20,
               lambda a, t: 1 + 0.02 * np.sin(t * 34 + a) * ease(t, 0.45, 0.9), color=color, material='cloth')
    pelvis = tube([(0, h, 0) for h in (0.44, 0.465, 0.50, 0.54, 0.60, waist)], [(0.05, 0.05), (0.118, 0.092), (0.150, 0.114), (0.156 + fit, 0.120 + fit), (0.150 + fit, 0.118 + fit), (0.148 + fit, 0.116 + fit)], 26, color=color, material='cloth')
    parts = [bind_trunk(pelvis), *both(bind_leg(leg))]
    if cuff:
        ring = np.arange(22) / 22 * 2 * np.pi
        middle = vec(0.090, length + 0.012, 0)
        path = middle + np.column_stack([np.cos(ring), 0 * ring, -np.sin(ring)]) * width * 1.0
        parts += both(bind_leg(tube(path, np.full((22, 2), (0.022, 0.012)), 10, away_from=middle, closed=True, color=cuff, material='cloth')))
    return parts


# Tops. A trunk is a list of rings: height, half width, half depth.
TRUNK = [(0.500, 0.156, 0.124), (0.535, 0.168, 0.136), (0.60, 0.166, 0.136), (0.68, 0.160, 0.130), (0.76, 0.160, 0.124),
         (0.815, 0.160, 0.114), (0.850, 0.148, 0.102), (0.880, 0.116, 0.090), (0.905, 0.080, 0.075), (0.918, 0.064, 0.066)]


class Top:
    """A trunk and two sleeves, plus helpers for pockets, stripes and buttons on its surface."""

    def __init__(self, color, material='knit', bulk=0.0, hem=0.50, sleeve=0.057, puff=0.010, rings=None):
        self.color, self.material, self.bulk = color, material, bulk
        rings = np.array(rings or TRUNK)
        rings[:, 0] = hem + (rings[:, 0] - rings[0, 0]) * (rings[-1, 0] - hem) / (rings[-1, 0] - rings[0, 0])
        rings[:, 1:] += bulk * (1 - ease(rings[:, 0], 0.84, 0.91))[:, None]
        self.y = np.linspace(hem, rings[-1, 0], 26)
        self.r = np.column_stack([np.interp(self.y, rings[:, 0], rings[:, k]) for k in (1, 2)])
        for _ in range(3):
            self.r[1:-1] = (self.r[:-2] + 2 * self.r[1:-1] + self.r[2:]) / 4
        self.hem, self.sleeve, self.puff = hem, sleeve, puff

    def at(self, angle, y, lift=0.0):
        """A point on the front of the trunk. Angle 90 is the middle of the chest, 0 the left side."""
        a = np.radians(np.asarray(angle, float))
        y = np.asarray(y, float)
        rx, rz = (np.interp(y, self.y, self.r[:, k]) for k in (0, 1))
        return np.stack(np.broadcast_arrays(np.cos(a) * (rx + lift), y, np.sin(a) * (rz + lift)), -1)

    def trunk(self, gap=None):
        if gap:  # an open front: a sheet that runs from one edge of the gap round the back to the other
            n, rows = 34, len(self.y)
            turn = np.linspace(0, 1, n)[None] * (360 - 2 * gap(self.y)[:, None]) + 90 + gap(self.y)[:, None]
            pts = self.at(turn, self.y[:, None]).reshape(-1, 3)
            faces = [(i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1) for i in range(rows - 1) for j in range(n - 1)]
            uvs = [[(k % n / n * 17, pts[k, 1] / 0.06) for k in f] for f in faces]
            return bind_trunk(Part(pts, faces, uvs, color=self.color, material=self.material))
        path = np.column_stack([0 * self.y, self.y, 0 * self.y])
        return bind_trunk(tube(path, self.r, 34, lambda a, t: 1 + 0.012 * np.sin(3 * a + 5 * t) * (1 - t), color=self.color, material=self.material))

    def sleeves(self, cuff=True, length=1.0, color=None, paint=None):
        reach = (UPPER + FORE) * length
        s = np.linspace(-0.062, reach - 0.006, 24)
        r = self.sleeve * profile([(0, 0.30), (0.10, 0.88), (0.22, 1.05), (0.55, 0.98), (0.85, 0.96), (1, 0.80 if cuff else 0.98)], 24) + self.puff * np.exp(-((s - reach + 0.045) / 0.035) ** 2)
        part = tube(SHOULDER + ARM * s[:, None], r, 20, lambda a, t: 1 + 0.028 * np.sin(t * 46 + 0.8 * a) * (ease(t, 0.42, 0.62) - 0.6 * ease(t, 0.70, 0.80) + 0.5 * ease(t, 0.84, 0.92)), front=FRONT, color=color or self.color, material=self.material)
        if paint:
            paint(part)
        parts = both(bind_arm(part))
        if cuff:
            s = np.linspace(reach - 0.028, reach + 0.012, 7)
            band = tube(SHOULDER + ARM * s[:, None], self.sleeve * 0.74 * np.array([0.92, 1.05, 1.08, 1.08, 1.07, 1.03, 0.8]), 20, ribs(20), front=FRONT, color=color or self.color, material='rib')
            parts += both(bind_arm(band))
        return parts

    def band(self, y, height, grow=0.006, color=None, material='rib', ribbed=True):
        """A ribbed band around the trunk."""
        h = np.linspace(-0.5, 0.5, 7) * height + y
        r = np.column_stack([np.interp(h, self.y, self.r[:, k]) for k in (0, 1)]) + grow * np.array([0.0, 0.8, 1, 1, 1, 0.8, 0.0])[:, None]
        return bind_trunk(tube(np.column_stack([0 * h, h, 0 * h]), r, 48, ribs(48) if ribbed else None, color=color or self.color, material=material))

    def patch(self, angles, heights, lift=0.007, color=None, material=None, n=(13, 9), corner=0.35):
        """A piece of cloth sewn on: a pocket, a bib or a stripe."""
        u, v = np.meshgrid(np.linspace(0, 1, n[0]), np.linspace(0, 1, n[1]))
        a = angles[0] + (angles[1] - angles[0]) * u
        y = heights[0] + (heights[1] - heights[0]) * v
        edge = np.minimum(np.minimum(u, 1 - u) * n[0], np.minimum(v, 1 - v) * n[1])
        pts = self.at(a, y, lift * ease(edge, -0.4, 1.0) - 0.004 * (edge < 0.01)).reshape(-1, 3)
        faces = [(j * n[0] + i, (j + 1) * n[0] + i, (j + 1) * n[0] + i + 1, j * n[0] + i + 1) for j in range(n[1] - 1) for i in range(n[0] - 1)]
        if angles[1] < angles[0]:
            faces = [f[::-1] for f in faces]
        uvs = [[(pts[k, 0] / 0.06, pts[k, 1] / 0.06) for k in f] for f in faces]
        return bind_trunk(Part(pts, faces, uvs, color=color or self.color, material=material or self.material))

    def button(self, angle, y, lift=0.012, size=0.009, color='#c9a24a', material='metal'):
        middle = self.at(angle, y, lift)
        out = unit(middle * [1, 0, 1])
        return bind_trunk(tube(middle + out * np.linspace(-0.5, 0.5, 4)[:, None] * size * 0.7, size * np.array([0.8, 1, 1, 0.75]), 12, front=(0, 1, 0), color=color, material=material))


def ribs(count):
    return lambda a, t: 1 + 0.030 * np.cos(a * count / 2) * ease(np.minimum(t, 1 - t), 0.0, 0.2)


def ring(top, y, thick, tall, grow=0.0, tilt=0.0, back=0.0, color=None, material='rib', sides=12, rise=0.0):
    """A soft collar around the neck. `back` thickens it behind the head, `tilt` lowers the front."""
    a = np.arange(30) / 30 * 2 * np.pi
    rx, rz = (np.interp(y, top.y, top.r[:, k]) + grow for k in (0, 1))
    behind = ease(-np.sin(a), -0.2, 0.9)
    path = np.column_stack([np.cos(a) * rx, y + rise * behind - tilt * np.sin(a), -0.004 + np.sin(a) * (rz + 0.25 * back * behind)])[::-1]
    r = np.column_stack([tall + 0.9 * back * behind, thick + 0.8 * back * behind])[::-1]
    return bind_trunk(tube(path, r, sides, away_from=vec(0, y, 0), closed=True, color=color or top.color, material=material))


def string(points, thick=0.0042, color='#efe6d6', n=12, **bind):
    part = tube(curve(points, n), np.full(n, thick), 8, color=color, material='cloth')
    return part.bind(**bind) if bind else bind_trunk(part)
