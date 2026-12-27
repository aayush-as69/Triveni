"""Who is who: colours, clothes, hair and accessories for each character."""
import numpy as np
from body import TRUNK, Top, ankles, both, bind_trunk, hands, neck, ring, ribs, shoes, string, trousers
from head import C, SKULL_AT, Head, ball, direction
from shapes import blob, capsule, blend, curve, ease, ellipsoid, profile, tube, vec

BLACK, BROWN = '#2a1d1a', '#3b2620'
CREAM = '#f0e7d8'


def base(head, legs, feet, cuff=None, **leg_options):
    """Skin, hands, trousers and shoes, which everybody has."""
    return [head.skin_part(), *neck(head.skin), *hands(head.skin), *ankles(head.skin), *trousers(legs, cuff=cuff, **leg_options), *shoes(*feet)]


def disha():
    """The coordinator: teal hoodie, ponytail, jhumka earrings."""
    head, hair, teal = Head('#efb88c'), '#40291f', '#23877a'
    top = Top(teal, bulk=0.014, puff=0.013)
    parts = base(head, '#3d3a45', (CREAM, '#2c9082'), cuff='#4a4753')
    parts += [top.trunk(), top.band(0.520, 0.040, 0.008), *top.sleeves(),
              ring(top, 0.893, 0.026, 0.024, grow=0.012, tilt=0.016, back=0.055, rise=0.004, material='knit'),
              top.patch((56, 124), (0.555, 0.655), 0.010)]
    for s in (1, -1):
        parts.append(string([top.at(90 - s * 16, 0.872, 0.036), top.at(90 - s * 15, 0.835, 0.020), top.at(90 - s * 13, 0.775, 0.014), top.at(90 - s * 14, 0.735, 0.013)]))
        parts.append(bind_trunk(ball(top.at(90 - s * 14, 0.732, 0.013), 0.0075, color=CREAM, material='cloth')))

    parts.append(head.cap(hair, line=((0, 0.182), (30, 0.165), (55, 0.095), (78, -0.005), (92, -0.035), (110, -0.080), (180, -0.150))))
    for az, el in ((-88, -8), (-78, 8), (-62, 24), (-46, 35), (-30, 42), (-14, 45), (2, 46), (18, 45), (34, 41), (50, 33), (66, 21), (80, 6), (90, -10)):
        parts.append(head.sweep((az, el), (180, 40), [(0, 0.004), (0.3, 0.026), (0.7, 0.026), (1, 0.014)], 0.046, 0.017, hair, shape=((0, 0.5), (0.3, 1), (0.8, 0.8), (1, 0.4))))
    for az in (120, 150, 180, 210, 240):  # up from the nape
        parts.append(head.sweep((az, -34), (180, 41), [(0, 0.002), (0.5, 0.018), (1, 0.016)], 0.048, 0.015, hair, shape=((0, 0.3), (0.4, 1), (1, 0.5))))
    for path, w in (([(8, 56, 0.02), (38, 48, 0.040), (64, 28, 0.042), (79, -2, 0.034), (76, -25, 0.028), (84, -36, 0.034)], 0.032),
                    ([(4, 56, 0.02), (-26, 49, 0.040), (-56, 34, 0.042), (-76, 2, 0.034), (-74, -22, 0.028), (-82, -34, 0.034)], 0.030),
                    ([(6, 57, 0.03), (28, 45, 0.046), (50, 30, 0.042), (66, 12, 0.030)], 0.022)):
        parts.append(head.lock([head.on(a, e, l) for a, e, l in path], w, 0.014, hair, shape=((0, 0.5), (0.3, 1), (0.7, 0.62), (1, 0.05))))

    b = np.radians(np.linspace(-108, 108, 34))
    over = np.stack([np.sin(b), np.cos(b) * np.cos(0.34), np.cos(b) * np.sin(0.34)], -1)
    path = SKULL_AT + over * (1 / np.linalg.norm(over / SKULL_SIZE, axis=1, keepdims=True) + 0.040)
    parts.append(tube(path, np.full((34, 2), (0.036, 0.0110)), 14, away_from=SKULL_AT, color=teal, material='knit').bind(head=1))

    root = head.on(180, 40, 0.02)
    parts.append(tube(root + np.array([[0, 0.006 * k - 0.01, -0.012 * k] for k in range(5)]), np.array([0.050, 0.060, 0.062, 0.060, 0.050]), 20, lambda a, t: 1 + 0.06 * np.cos(9 * a), front=(0, 1, 0), color=teal, material='knit').bind(head=1))
    spine = [root + [0, 0.0, -0.02], root + [0, 0.075, -0.085], root + [0, 0.045, -0.185], root + [0, -0.095, -0.225], root + [0, -0.235, -0.190], root + [0, -0.335, -0.215]]
    strands = [((0, 0), 0.072, 0.0)] + [((np.cos(k) * 0.056, np.sin(k) * 0.044), 0.050, k) for k in np.arange(7) * 2 * np.pi / 7]
    for (dx, dz), wide, phase in strands:
        points = [p + [dx * f + 0.020 * np.sin(2.2 * i + phase), dz * f * 0.5, dz * f + 0.016 * np.cos(2.2 * i + phase)] for i, (p, f) in enumerate(zip(spine, (0.2, 0.8, 1.15, 1.25, 1.0, 0.35)))]
        lock = head.lock(points, wide, wide * 0.82, hair, n=30, shape=((0, 0.4), (0.25, 1), (0.6, 1), (0.85, 0.62), (1, 0.05)), ridges=6)
        first, second = ease(lock.t, 0.05, 0.30), ease(lock.t, 0.38, 0.68)
        lock.weights = {}
        parts.append(lock.bind(head=1 - first, tail__1=first - second, tail__2=second))
    parts += head.jhumka()
    parts += wrist_band('#2c2a33')
    return head, parts, {**head.moving(1.0, (0.012, 0.0105)), **head.mouth()}


def daksh():
    """The worker: orange beanie, overalls, a trimmed beard."""
    head, hair, orange, denim = Head('#b87849', iris='#4a2412', brow='#1f1412', cheeks=1.02, jaw=1.05, nose=1.2, blush='#b04f2e'), '#2c1d18', '#e07a2c', '#33415f'
    top = Top(orange, bulk=-0.004, hem=0.575, sleeve=0.060, puff=0.010)
    parts = base(head, denim, (CREAM, '#3c4a6b'), cuff='#3f4e70', width=0.090, waist=0.664, fit=0.016)
    parts += [top.trunk(), *top.sleeves(length=0.86, cuff=False), *rolled(top, 0.80, orange), ring(top, 0.898, 0.012, 0.018, grow=0.008, tilt=0.012, material='cloth')]
    parts += overalls(top, denim)
    parts.append(head.beard(hair))
    parts += head.moustache(hair)
    parts.append(head.cap(hair, 0.012, ((0, 0.150), (40, 0.125), (62, 0.060), (82, -0.030), (96, -0.050), (115, -0.100), (180, -0.160))))
    fringe = [(a, 35 - 0.10 * abs(a) + (4 if k % 2 else -3), 0.022) for k, a in enumerate(range(-78, 79, 13))]
    sides = [(s * a, e, 0.018) for s in (1, -1) for a, e in ((90, 12), (100, -4), (114, 6), (120, -16), (138, -12), (144, 6), (166, -18), (180, -4))]
    parts.append(head.curls(fringe + sides, 0.032, hair))
    parts += beanie(orange, '#c9641c')
    parts += wrist_band('#2b2320', 'L')
    return head, parts, {**head.moving(0.25, (0.008, 0.0145)), **head.mouth()}


def sakshi():
    """The verifier: lavender cardigan, round glasses, bindi, wavy bob."""
    head, hair, lilac, trouser = Head('#e3a878', iris='#4d2a17', cheeks=0.98), '#3a2622', '#b49ad6', '#e6d6bd'
    blouse = Top('#f4ecdf', 'cloth', bulk=-0.004, hem=0.52, sleeve=0.050)
    parts = base(head, trouser, (CREAM, '#b9a2dc'), width=0.098, length=0.118)
    parts += [blouse.trunk(), ring(blouse, 0.898, 0.010, 0.012, grow=0.004, tilt=0.010, material='cloth')]
    belt = blouse.band(0.545, 0.030, 0.012, color='#6d4a34', material='leather', ribbed=False)
    parts += [belt, blouse.button(90, 0.545, 0.022, 0.014)]
    top = Top(lilac, bulk=0.020, hem=0.445, sleeve=0.062, puff=0.018, rings=CARDIGAN)
    opening = lambda y: 21 + 26 * ease(0.80 - y, 0, 0.36)
    parts += [top.trunk(gap=opening), *top.sleeves()]
    y = np.linspace(0.452, 0.890, 18)
    for s in (1, -1):
        edge = top.at(90 - s * opening(y), y, 0.004)
        parts.append(bind_trunk(tube(edge, np.full((18, 2), (0.016, 0.0105)), 12, away_from=vec(0, 0.7, 0), color='#a58ac9', material='rib')))
        parts.append(top.patch((90 - s * 50, 90 - s * 82), (0.520, 0.600), 0.012, material='knit', n=(9, 7)))
    hem_angles = [a for a in range(40, 501, 8)]
    parts.append(ring(top, 0.898, 0.014, 0.016, grow=0.008, tilt=0.006, back=0.012, color='#a58ac9'))
    for h in (0.60, 0.68, 0.76):
        parts.append(top.button(90 - opening(h) + 1, h, 0.018, 0.0095, '#c58a4a'))

    parts.append(head.cap(hair, 0.018, ((0, 0.148), (35, 0.130), (58, 0.060), (78, -0.030), (92, -0.075), (110, -0.130), (180, -0.200))))
    for az in range(70, 291, 16):
        lean = 5 * np.sin(np.radians(az * 5))
        parts.append(head.lock([head.on(az * 0.94 + 4, 70, 0.022), head.on(az, 38, 0.044), head.on(az + lean, 8, 0.062), head.on(az - lean, -18, 0.046), head.on(az + lean, -38 + lean, 0.066), head.on(az, -53 + 1.6 * lean, 0.020)], 0.052, 0.026, hair, n=24, ridges=6))
    parts.append(head.lock([head.on(-16, 66, 0.020), head.on(18, 52, 0.052), head.on(50, 32, 0.060), head.on(74, 8, 0.054), head.on(84, -18, 0.058), head.on(78, -38, 0.070), head.on(74, -50, 0.036)], 0.056, 0.024, hair, n=26, ridges=7))
    parts.append(head.lock([head.on(-14, 68, 0.024), head.on(8, 48, 0.040), head.on(34, 33, 0.050), head.on(58, 14, 0.050), head.on(70, -8, 0.058)], 0.036, 0.018, hair, n=22, ridges=5))
    parts.append(head.lock([head.on(-16, 66, 0.020), head.on(-40, 46, 0.048), head.on(-62, 24, 0.056), head.on(-77, -2, 0.052), head.on(-86, -24, 0.056), head.on(-78, -40, 0.070), head.on(-73, -51, 0.036)], 0.050, 0.023, hair, n=26, ridges=7))
    parts += head.glasses('#d8c7a0', 0.088, 0.0048, lens='#ffffff')
    parts.append(head.spot(0, 0.098, 0.0105, '#7c1f2b'))
    parts += head.hoops()
    return head, parts, {**head.moving(0.9, (0.012, 0.0105)), **head.mouth()}


# Pieces of clothing used above

SKULL_SIZE = vec(0.245, 0.250, 0.240)
CARDIGAN = [(0.445, 0.182, 0.140), (0.50, 0.184, 0.146), (0.60, 0.178, 0.142), (0.68, 0.166, 0.134), (0.76, 0.160, 0.126),
            (0.815, 0.158, 0.116), (0.850, 0.143, 0.103), (0.880, 0.110, 0.090), (0.905, 0.078, 0.076), (0.918, 0.066, 0.068)]


def wrist_band(color, side='R'):
    from body import ARM, FORE, SHOULDER, UPPER, bind_arm
    a = np.arange(20) / 20 * 2 * np.pi
    middle = SHOULDER + ARM * (UPPER + FORE + 0.002)
    across = np.cross(ARM, vec(0, 0, 1))
    loop = middle + (np.cos(a)[:, None] * across + np.sin(a)[:, None] * vec(0, 0, 1)) * 0.031
    pair = both(tube(loop, np.full((20, 2), (0.010, 0.006)), 8, away_from=middle, closed=True, color=color, material='leather').bind(hand__L=1))
    return [pair[0 if side == 'L' else 1]]


def rolled(top, at, color):
    """A sleeve rolled up over the forearm, with the bare arm below it."""
    from body import ARM, FORE, SHOULDER, UPPER, bind_arm
    reach = UPPER + FORE
    s = np.linspace(reach * at - 0.024, reach * at + 0.026, 8)
    roll = tube(SHOULDER + ARM * s[:, None], top.sleeve * np.array([0.98, 1.10, 1.14, 1.12, 1.13, 1.14, 1.08, 0.86]), 20, front=(0, 0, 1), color=color, material='knit')
    return both(bind_arm(roll))


def bare_arms(skin, start=0.5, thick=0.040):
    from body import ARM, FORE, SHOULDER, UPPER, bind_arm
    reach = UPPER + FORE
    s = np.linspace(reach * start, reach + 0.004, 14)
    return both(bind_arm(tube(SHOULDER + ARM * s[:, None], thick * profile([(0, 1.05), (0.45, 1), (1, 0.70)], 14), 16, front=(0, 0, 1), color=skin, material='skin')))


def overalls(top, denim):
    parts = [top.band(0.648, 0.050, 0.016, color=denim, material='denim', ribbed=False),
             top.patch((46, 134), (0.640, 0.800), 0.014, color=denim, material='denim', n=(17, 13)),
             top.patch((66, 114), (0.700, 0.772), 0.022, color='#3c4b6d', material='denim'),
             top.patch((226, 314), (0.640, 0.775), 0.014, color=denim, material='denim', n=(17, 13))]
    for s in (1, -1):
        a = 90 - s * 36
        points = [top.at(a, 0.782, 0.020), top.at(a, 0.838, 0.017), vec(s * 0.098, 0.888, 0.052), vec(s * 0.094, 0.905, 0.0), vec(s * 0.080, 0.882, -0.062), top.at(-90 + s * 28, 0.820, 0.018), top.at(-90 + s * 26, 0.765, 0.020)]
        parts.append(bind_trunk(tube(curve(points, 24), np.full((24, 2), (0.0195, 0.0065)), 10, away_from=vec(0, 0.74, 0), color=denim, material='denim')))
        parts.append(top.button(a, 0.786, 0.032, 0.0125, '#c9a24a'))
    return parts


def beanie(color, dark, tilt=(0.10, 1, -0.50), up=0.075, name='head'):
    axis = np.array(tilt) / np.linalg.norm(tilt)
    s = np.linspace(-0.02, 0.985, 18)
    foot = SKULL_AT + axis * up
    crown = foot + axis * (s * 0.262)[:, None] + np.outer(ease(s, 0.5, 1.0), [0.006, -0.004, -0.030])
    side = 0.274 * np.sqrt(np.maximum(1 - np.maximum(s, 0) ** 2.4, 0.0004))
    knit = lambda a, t: 1 + 0.030 * np.cos(30 * a) * (1 - 0.5 * t)
    parts = [tube(crown, np.column_stack([side, side * 0.985]), 90, knit, front=(0, 0, 1), color=color, material='knit')]
    s = np.linspace(-0.040, 0.074, 12)
    band = 0.284 * np.array([0.94, 0.99, 1.015, 1.025, 1.03, 1.03, 1.03, 1.025, 1.015, 1.0, 0.97, 0.90])
    parts.append(tube(foot + axis * s[:, None], np.column_stack([band, band * 0.985]), 90, lambda a, t: 1 + 0.024 * np.cos(30 * a) * ease(np.minimum(t, 1 - t), 0, 0.2), front=(0, 0, 1), color=dark, material='knit'))
    return [p.bind(**{name: 1}) for p in parts]


# The rest of the network

def tej():
    """Fast and overconfident: red track jacket, swept-up hair, a big watch."""
    head, hair, red, navy = Head('#d99a69', iris='#51301a', brow='#241613', jaw=0.96), '#33211b', '#d2413a', '#2b3047'
    tee = Top('#f6efe4', 'cloth', bulk=-0.006, hem=0.56)
    top = Top(red, 'cloth', bulk=0.016, hem=0.500, sleeve=0.060, puff=0.012)
    parts = base(head, navy, (CREAM, '#d2413a'), cuff=navy, width=0.082)

    def stripes(sleeve):
        for middle in (62, 118):
            sleeve.paint(CREAM, ease(9 - np.abs((np.degrees(sleeve.angle) - middle + 180) % 360 - 180), 0, 3) * (sleeve.t > 0.12))
    gap = lambda y: 7 + 30 * ease(y, 0.79, 0.90)
    parts += [tee.trunk(), ring(tee, 0.898, 0.009, 0.010, grow=0.002, tilt=0.010, material='cloth'), top.trunk(gap=gap), *top.sleeves(paint=stripes), top.band(0.514, 0.036, 0.006, color=navy)]
    y = np.linspace(0.505, 0.895, 18)
    for s in (1, -1):
        parts.append(bind_trunk(tube(top.at(90 - s * gap(y), y, 0.004), np.full((18, 2), (0.010, 0.009)), 10, away_from=vec(0, 0.7, 0), color=CREAM, material='cloth')))
    parts.append(ring(top, 0.900, 0.012, 0.026, grow=0.012, tilt=0.010, back=0.010, rise=0.012, material='cloth', color=navy))
    parts.append(head.cap(hair, 0.013, ((0, 0.165), (30, 0.150), (52, 0.085), (74, -0.010), (90, -0.045), (112, -0.090), (180, -0.160))))
    for el, lean, high, n in ((43, 26, 0.150, 7), (56, 34, 0.128, 7), (70, 40, 0.095, 5)):  # a quiff, swept up and to one side
        for k, az in enumerate(np.linspace(-58, 60, n)):
            root = head.on(az, el - 0.12 * abs(az), 0.004)
            grow = high * (0.62 + 0.38 * k / (n - 1)) * (1 + 0.10 * np.sin(k * 2.4))
            middle = head.on(az + 6, el + 14, grow * 0.62)
            tip = head.on(az + lean, el + 20, grow) + vec(0.016, 0.022 + 0.010 * np.sin(k * 1.7), -0.012)
            parts.append(head.lock([root, middle, tip], 0.050, 0.034, hair, n=16, shape=((0, 0.7), (0.35, 1), (0.75, 0.66), (1, 0.05)), ridges=5))
    parts += wrist_band('#22252f', 'L') + watch()
    return head, parts, {**head.moving(0.3, (0.004, 0.0140), 0.004), **head.mouth()}


def dhwani():
    """Cheerful and talkative: headphones, two pigtails, a sound wave on a blue sweater."""
    head, hair, blue, mint = Head('#f1bc93', iris='#5d3820', cheeks=1.03), '#4a2d20', '#3f78bd', '#f4c64e'
    top = Top(blue, bulk=0.012, puff=0.014)
    parts = base(head, '#e3b04b', (CREAM, '#3f78bd'), cuff='#d8a23e', width=0.088)
    parts += [top.trunk(), top.band(0.520, 0.040, 0.007), *top.sleeves(), ring(top, 0.898, 0.014, 0.018, grow=0.006, tilt=0.008)]
    for k, tall in enumerate((0.012, 0.030, 0.018, 0.042, 0.024, 0.034, 0.014)):
        a = 90 + (3 - k) * 9
        parts.append(bind_trunk(tube([top.at(a, 0.715 + tall * f, 0.008) for f in np.linspace(-1, 1, 7)], 0.0075 * np.array([0.3, 0.9, 1, 1, 1, 0.9, 0.3]), 10, color=CREAM, material='cloth')))
    parts.append(head.cap(hair, 0.017, ((0, 0.150), (30, 0.135), (55, 0.075), (78, -0.020), (92, -0.045), (112, -0.090), (180, -0.160))))
    for s in (1, -1):
        for az, el in ((3, 50), (18, 46), (34, 38), (50, 28), (66, 14), (80, -4)):
            parts.append(head.sweep((s * az, el), (s * 118, 6), [(0, 0.006), (0.4, 0.030), (1, 0.020)], 0.044, 0.017, hair, shape=((0, 0.5), (0.3, 1), (1, 0.5))))
        for az, el in ((172, -30), (160, 0), (165, 30), (150, 58), (100, 70)):
            parts.append(head.sweep((s * az, el), (s * 122, 4), [(0, 0.012), (0.5, 0.024), (1, 0.018)], 0.046, 0.016, hair, shape=((0, 0.5), (0.3, 1), (1, 0.5))))
        root = head.on(s * 122, 2, 0.022)
        parts.append(ball(root, (0.036, 0.036, 0.036), color=mint, material='knit').bind(head=1))
        for k in range(5):
            f = vec(np.cos(k * 1.26) * 0.024, 0, np.sin(k * 1.26) * 0.024)
            points = [root, root + vec(s * 0.070, 0.012, -0.020) + f, root + vec(s * 0.105, -0.075, -0.022) + f * 1.6, root + vec(s * 0.092, -0.175, -0.010) + f * 1.2, root + vec(s * 0.122, -0.250, 0.004)]
            parts.append(head.lock(points, 0.040, 0.034, hair, shape=((0, 0.5), (0.3, 1), (0.65, 0.9), (1, 0.05))))
    for path in ([(2, 58, 0.02), (-20, 42, 0.040), (-46, 26, 0.034)], [(2, 60, 0.02), (22, 42, 0.042), (44, 28, 0.036), (58, 14, 0.026)], [(0, 58, 0.03), (2, 40, 0.040), (12, 29, 0.028)]):
        parts.append(head.lock([head.on(*p) for p in path], 0.034, 0.014, hair, shape=((0, 0.5), (0.4, 1), (1, 0.08))))
    parts += headphones('#f7f1e6', mint)
    return head, parts, {**head.moving(1.0, (0.013, 0.0110)), **head.mouth()}


def maya():
    """Mysterious and mischievous: purple hoodie, oversized tinted glasses, long dark hair."""
    head, hair, purple = Head('#dda67a', iris='#3d2350', cheeks=0.97), '#241a2b', '#6d4fa3'
    top = Top(purple, bulk=0.016, puff=0.014)
    parts = base(head, '#2f2b3b', ('#4a4060', '#b79be0'), cuff='#3b3649')
    parts += [top.trunk(), top.band(0.520, 0.040, 0.008), *top.sleeves(), ring(top, 0.893, 0.026, 0.024, grow=0.012, tilt=0.016, back=0.060, rise=0.004, material='knit'), top.patch((56, 124), (0.555, 0.655), 0.010)]
    for s in (1, -1):
        parts.append(string([top.at(90 - s * 16, 0.872, 0.036), top.at(90 - s * 15, 0.835, 0.020), top.at(90 - s * 13, 0.750, 0.014)], color='#cdb8ee'))
    parts.append(head.cap(hair, 0.016, ((0, 0.140), (35, 0.120), (58, 0.040), (78, -0.040), (92, -0.080), (110, -0.130), (180, -0.200))))
    for az in range(74, 287, 15):
        low = 0.900 + 0.02 * np.cos(np.radians(az * 3))
        near = head.on(az, -34, 0.040)
        parts.append(head.lock([head.on(az * 0.96, 72, 0.018), head.on(az, 36, 0.034), head.on(az, 2, 0.040), near, vec(near[0] * 1.02, 1.0, near[2] * 1.04), vec(near[0] * 0.92, low, near[2] * 1.0)], 0.050, 0.018, hair, n=22, ridges=5, shape=((0, 0.5), (0.3, 1), (0.8, 0.95), (1, 0.30))))
    for az in range(-54, 55, 12):  # a straight fringe
        parts.append(head.lock([head.on(az * 0.5, 74, 0.016), head.on(az * 0.9, 50, 0.034), head.on(az, 26 - 0.10 * abs(az), 0.022)], 0.036, 0.013, hair, n=14, shape=((0, 0.6), (0.4, 1), (0.9, 0.95), (1, 0.55)), ridges=4))
    parts += head.glasses('#2a2333', 0.104, 0.0085, lens='#8a62c9', squash=0.95, low=0.010)
    face = {**head.moving(0.9, (0.010, 0.0100), 0.010), **head.mouth()}
    disguise = beanie('#e07a2c', '#c9641c', up=0.095)
    for p in disguise:  # her copy of Daksh's beanie, which comes off when she is caught
        p.points = (p.points - SKULL_AT) * 1.10
        p.weights = {}
    face['disguise'] = (SKULL_AT, vec(1, 1, 1), 0, disguise)
    return head, parts, face


def samarth():
    """Strong and capable: hard hat, hi-vis vest, a proud moustache."""
    head, hair, vest = Head('#a76d46', iris='#472613', brow='#1e1310', jaw=1.12, cheeks=1.03, nose=1.2, blush='#a2482a'), '#271915', '#f08a2c'
    wide = [(y, x * 1.08, z * 1.08) for y, x, z in TRUNK]
    tee = Top('#5b6675', 'cloth', bulk=0.004, sleeve=0.066, rings=wide)
    parts = base(head, '#3b4660', ('#6b4a33', '#c9a24a'), cuff='#46526f', width=0.092)
    parts += [tee.trunk(), *tee.sleeves(length=0.50, cuff=False), *bare_arms(head.skin, 0.36, 0.052), ring(tee, 0.898, 0.010, 0.012, grow=0.004, tilt=0.010, material='cloth')]
    top = Top(vest, 'cloth', bulk=0.018, hem=0.515, rings=wide)
    gap = lambda y: 9 + 26 * ease(y, 0.76, 0.90)
    parts.append(top.trunk(gap=gap))
    for h in (0.575, 0.690):
        for a, b in ((90 - 11, -30), (90 + 11, 210)):
            parts.append(top.patch((a, b), (h - 0.016, h + 0.016), 0.006, color='#f3ecd9', material='metal', n=(18, 5)))
    parts += [p for s in (1, -1) for p in [top.patch((90 - s * 26, 90 - s * 40), (0.72, 0.862), 0.006, color='#f3ecd9', material='metal', n=(5, 12))]]
    parts.append(head.cap(hair, 0.012, ((0, 0.150), (40, 0.125), (62, 0.060), (82, -0.030), (96, -0.050), (115, -0.100), (180, -0.160))))
    parts += head.moustache(hair, 0.092, 0.024, 0.010)
    parts += hard_hat('#f2b632')
    return head, parts, {**head.moving(0.2, (0.006, 0.0160)), **head.mouth()}


def dhruv():
    """Calm and reliable: silver hair, a neat moustache, a sweater vest."""
    head, silver, green = Head('#c98f65', iris='#4b3322', brow='#b9b4ae', nose=1.12, jaw=1.02, blush='#c2623f'), '#c9c4bd', '#4d6b52'
    shirt = Top('#dbe6ee', 'cloth', bulk=0.002, sleeve=0.056)
    vest = Top(green, bulk=0.014, hem=0.505)
    parts = base(head, '#7b6047', ('#5e4634', '#8a6a4d'), cuff='#866a50')
    gap = lambda y: 34 * ease(y, 0.775, 0.895)
    parts += [shirt.trunk(), *shirt.sleeves(), vest.trunk(gap=gap), vest.band(0.520, 0.036, 0.007)]
    y = np.linspace(0.775, 0.893, 12)
    for s in (1, -1):
        parts.append(bind_trunk(tube(vest.at(90 - s * gap(y), y, 0.003), np.full((12, 2), (0.010, 0.008)), 10, away_from=vec(0, 0.7, 0), color='#5c7d62', material='rib')))
        parts.append(shirt.patch((90 - s * 3, 90 - s * 46), (0.866, 0.908), 0.020, material='cloth', n=(9, 6)))
    for h in (0.60, 0.665, 0.73):
        parts.append(vest.button(90, h, 0.004, 0.0085, '#d9c9a3'))
    parts.append(head.cap(silver, 0.016, ((0, 0.170), (30, 0.150), (52, 0.080), (74, -0.015), (90, -0.045), (112, -0.090), (180, -0.160))))
    for az, el in ((-66, 26), (-48, 38), (-30, 46), (-12, 50), (6, 52), (24, 50)):
        parts.append(head.sweep((az, el), (az + 116, 24), [(0, 0.010), (0.4, 0.046), (1, 0.018)], 0.044, 0.020, silver, ridges=6))
    for az in (76, 100, 128, 156, 184, 212, 240, 266, 290):
        parts.append(head.sweep((az, 58), (az, -8), [(0, 0.024), (1, 0.014)], 0.048, 0.017, silver, n=12))
    parts += head.moustache('#cfcac3', 0.078, 0.020, 0.018)
    return head, parts, {**head.moving(0.1, (0.010, 0.0135)), **head.mouth()}


def gappu():
    """Playful and boastful: wild hair, a gap in his teeth, a star he gave himself."""
    head, hair, sun = Head('#e7ae80', iris='#55311b', cheeks=1.10, jaw=1.04, nose=1.1), '#3d261c', '#f3c13a'
    round_ = [(y, x * (1.04 + 0.10 * np.exp(-((y - 0.60) / 0.08) ** 2)), z * (1.04 + 0.20 * np.exp(-((y - 0.60) / 0.08) ** 2))) for y, x, z in TRUNK]
    top = Top(sun, 'cloth', bulk=0.008, sleeve=0.066, rings=round_)
    parts = base(head, '#4b7fb0', (CREAM, '#e4617a'), cuff='#5a8dbd', width=0.092, length=0.160)
    parts += [top.trunk(), *top.sleeves(length=0.52, cuff=False), *bare_arms(head.skin, 0.40, 0.044), ring(top, 0.898, 0.012, 0.014, grow=0.006, tilt=0.010, color='#e4617a')]
    parts.append(bind_trunk(star(top.at(90, 0.735, 0.012), 0.062, 0.016, '#e4617a')))
    parts.append(head.cap(hair, 0.016, ((0, 0.150), (35, 0.135), (58, 0.070), (78, -0.015), (92, -0.040), (110, -0.080), (180, -0.150))))
    rnd = np.random.default_rng(5)
    for el, n, high in ((36, 11, 0.050), (52, 12, 0.070), (68, 9, 0.085), (84, 5, 0.100), (14, 12, 0.044), (-8, 9, 0.038)):
        for az in np.arange(n) * 360 / n + rnd.uniform(0, 30):
            if el < 30 and (az < 80 or az > 280):
                continue
            root, turn = head.on(az, el, 0.004), rnd.uniform(-20, 20)
            tip = head.on(az + turn, el - 14, high + rnd.uniform(-0.01, 0.02))
            parts.append(head.lock([root, (root + tip) / 2 + direction(az, el) * 0.030, tip, tip + direction(az + 3 * turn, el - 50) * 0.022], 0.040, 0.030, hair, n=12, sides=12, shape=((0, 0.8), (0.4, 1), (0.8, 0.8), (1, 0.12)), ridges=4))
    return head, parts, {**head.moving(0.4, (0.012, 0.0130)), **head.mouth(gap=True)}


def star(at, size, thick, color, material='cloth'):
    from shapes import Part
    a = np.pi / 2 + np.arange(10) * np.pi / 5
    r = np.where(np.arange(10) % 2, 0.50, 1.0) * size
    rim = np.column_stack([np.cos(a) * r, np.sin(a) * r, 0 * a])
    points = np.vstack([rim * 0.86 + [0, 0, thick * 0.6], rim, rim * 0.9 - [0, 0, thick * 0.6], [[0, 0, thick]], [[0, 0, -thick]]]) + at
    faces = []
    for i in range(10):
        j = (i + 1) % 10
        faces += [(i, j, 30), (10 + i, 10 + j, j, i), (20 + i, 20 + j, 10 + j, 10 + i), (20 + j, 20 + i, 31)]
    return Part(points, faces, color=color, material=material)


def watch():
    from body import ARM, FORE, FRONT, SHOULDER, UPPER
    middle = SHOULDER + ARM * (UPPER + FORE + 0.002) - np.cross(ARM, FRONT) * 0.034
    face = tube(middle - np.cross(ARM, FRONT) * np.linspace(-0.004, 0.008, 5)[:, None], 0.021 * np.array([0.9, 1, 1, 0.98, 0.85]), 18, front=ARM, color='#e8e2d6', material='metal')
    return [face.bind(hand__L=1)]


def headphones(shell, pad):
    b = np.radians(np.linspace(-92, 92, 28))
    over = np.stack([np.sin(b), np.cos(b), 0 * b], -1)
    path = SKULL_AT + over * (1 / np.linalg.norm(over / SKULL_SIZE, axis=1, keepdims=True) + 0.050)
    parts = [tube(path, np.full((28, 2), (0.024, 0.013)), 12, away_from=SKULL_AT, color=shell, material='leather')]
    for s in (1, -1):
        x = np.array([0.250, 0.262, 0.285, 0.300, 0.318, 0.326]) * s
        for k, (span, color, size) in enumerate((((0, 4), pad, 0.066), ((3, 6), shell, 0.058))):
            line = np.column_stack([x[slice(*span)], np.full(span[1] - span[0], C[1] - 0.030), np.full(span[1] - span[0], -0.004)])
            r = size * (np.array([0.86, 1, 1, 0.86]) if k == 0 else np.array([1, 0.95, 0.62]))
            parts.append(tube(line, r, 24, front=(0, 1, 0), color=color, material='leather'))
    return [p.bind(head=1) for p in parts]


def hard_hat(color):
    axis = np.array([0, 1, -0.14]) / np.linalg.norm([0, 1, -0.14])
    s = np.linspace(0, 0.985, 16)
    foot = SKULL_AT + axis * 0.085
    r = 0.288 * np.sqrt(np.maximum(1 - s ** 2.6, 0.0004))
    ridge = lambda a, t: 1 + 0.045 * np.exp(-((np.abs(np.cos(a)) / 0.16) ** 2)) * ease(t, 0.02, 0.25)
    dome = tube(foot + axis * (s * 0.225)[:, None], np.column_stack([r * 0.96, r]), 60, ridge, front=(0, 0, 1), color=color, material='leather')
    a = np.array([0.0, 0.004, 0.012, 0.018, 0.022])
    peak = lambda ang, t: 1 + 0.17 * ease(np.sin(ang), 0.1, 1.0)
    brim = tube(foot + axis * (a - 0.012)[:, None], 0.300 * np.array([0.96, 1.03, 1.05, 1.03, 0.95]), 48, peak, front=(0, 0, 1), color=color, material='leather')
    badge = ball(foot + axis * 0.085 + vec(0, 0, 0.262), (0.030, 0.030, 0.012), color='#f7f1e6', material='leather')
    return [p.bind(head=1) for p in (dome, brim, badge)]


CAST = {'disha': disha, 'daksh': daksh, 'sakshi': sakshi, 'tej': tej, 'dhwani': dhwani, 'maya': maya, 'samarth': samarth, 'dhruv': dhruv, 'gappu': gappu}
