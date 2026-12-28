"""Movements. A clip is a short list of key poses; hands and feet are placed by where
they should be, and the elbows and knees are worked out from that.

Positions are in the character's own space: x to its left, y up, z to its front.
"""
from dataclasses import dataclass, field, replace

import numpy as np
from body import ANKLE, ARM, FORE, FRONT, HIP, JOINTS, KNEE, PALM, SHOULDER, UPPER
from shapes import ease, unit, vec

FPS = 24
MIRROR = np.diag([-1.0, 1, 1])
REST_ARM = np.array([ARM, FRONT, PALM]).T


@dataclass
class Hand:
    at: tuple = (0.228, 0.525, 0.045)
    elbow: tuple = (0.55, -0.2, -0.75)  # which way the elbow points
    fingers: tuple = None  # finger and thumb directions; None follows the forearm
    thumb: tuple = None
    curl: tuple = (0.25, 0.38, 0.0)  # index, other fingers, thumb (-1 out, 1 in)
    hold: tuple = (0, 0, 0)  # how a held thing is turned: yaw, pitch, roll


@dataclass
class Pose:
    hips: tuple = (0, -0.010, 0)
    lean: tuple = (0, 0, 0)  # turns are (yaw, pitch, roll) in degrees; pitch forward is positive
    spine: tuple = (0, 0, 0)
    chest: tuple = (0, 0, 0)
    neck: tuple = (0, 0, 0)
    head: tuple = (0, 0, 0)
    left: Hand = field(default_factory=Hand)
    right: Hand = field(default_factory=Hand)
    foot_left: tuple = (0.092, 0.095, 0.0, 8, 0)  # x, y, z, yaw, pitch
    foot_right: tuple = (0.092, 0.095, 0.0, 8, 0)


def turn(yaw, pitch, roll):
    y, p, r = np.radians([yaw, pitch, roll])
    cy, sy, cp, sp, cr, sr = np.cos(y), np.sin(y), np.cos(p), np.sin(p), np.cos(r), np.sin(r)
    return (np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]]))


def about(axis, degrees):
    a, k = np.radians(degrees), unit(axis)
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def frame(a, b):
    """Axes from a main direction and a rough second one."""
    a = unit(a)
    b = unit(np.asarray(b, float) - (np.asarray(b, float) @ a) * a)
    return np.array([a, b, np.cross(a, b)]).T


def two_bones(start, target, first, second, hint):
    """Where the middle joint goes so that two bones reach the target."""
    d = target - start
    far = np.clip(np.linalg.norm(d), 0.06, (first + second) * 0.997)
    d = unit(d)
    c = (first ** 2 + far ** 2 - second ** 2) / (2 * first * far)
    side = unit(np.asarray(hint, float) - (np.asarray(hint, float) @ d) * d)
    return start + d * first * c + side * first * np.sqrt(max(1 - c * c, 0)), start + d * far


def solve(pose):
    """Rotation of every joint for a pose, relative to its parent, plus how far the hips moved."""
    world, at = {'root': np.eye(3)}, {'root': np.zeros(3)}

    def add(name, rotation, position=None):
        parent = JOINTS[name][0]
        world[name] = rotation
        at[name] = at[parent] + world[parent] @ (JOINTS[name][1] - JOINTS[parent][1]) if position is None else position

    add('hips', turn(*pose.lean), JOINTS['hips'][1] + pose.hips)
    for name, parent, t in (('spine', 'hips', pose.spine), ('chest', 'spine', pose.chest), ('neck', 'chest', pose.neck), ('head', 'neck', pose.head)):
        add(name, world[parent] @ turn(*t))
    add('tail.1', world['head'])
    add('tail.2', world['head'])

    for side, hand, foot in (('L', pose.left, pose.foot_left), ('R', pose.right, pose.foot_right)):
        flip = np.eye(3) if side == 'L' else MIRROR  # the right side is solved as a left one in a mirror
        to = lambda m: flip @ m @ flip
        shoulder = flip @ (at['chest'] + world['chest'] @ (flip @ SHOULDER - JOINTS['chest'][1]))
        elbow, wrist = two_bones(shoulder, np.asarray(hand.at, float), UPPER, FORE, hand.elbow)
        upper = frame(elbow - shoulder, wrist - elbow)
        fore = np.array([unit(wrist - elbow), np.cross(upper[:, 2], unit(wrist - elbow)), upper[:, 2]]).T
        palm = fore if hand.fingers is None else frame(hand.fingers, hand.thumb)
        add(f'arm.{side}', to(upper @ REST_ARM.T))
        add(f'elbow.{side}', to(fore @ REST_ARM.T))
        add(f'hand.{side}', to(palm @ REST_ARM.T))
        world[f'grip.{side}'], at[f'grip.{side}'] = to(turn(*hand.hold)), None
        index, others, thumb = hand.curl
        for name, parent, degrees in ((f'index.{side}', f'hand.{side}', index * 78), (f'index2.{side}', f'index.{side}', index * 88), (f'fingers.{side}', f'hand.{side}', others * 80), (f'fingers2.{side}', f'fingers.{side}', others * 90)):
            world[name], at[name] = world[parent] @ to(about(-FRONT, degrees)), None
        world[f'thumb.{side}'], at[f'thumb.{side}'] = world[f'hand.{side}'] @ to(about(PALM, -26 * max(-thumb, 0)) @ about(ARM, 48 * max(thumb, 0))), None

        hip = flip @ (at['hips'] + world['hips'] @ (flip @ HIP - JOINTS['hips'][1]))
        x, y, z, yaw, pitch = foot
        sole = turn(yaw, pitch, 0)
        knee, ankle = two_bones(hip, vec(x, y, z), np.linalg.norm(KNEE - HIP), np.linalg.norm(ANKLE - KNEE), sole @ FRONT + vec(0.12, 0, 0))
        add(f'leg.{side}', to(frame(knee - hip, ankle - knee - 0.02 * FRONT) @ frame(KNEE - HIP, -FRONT).T))
        add(f'knee.{side}', to(frame(ankle - knee, np.cross(frame(knee - hip, ankle - knee - 0.02 * FRONT)[:, 2], ankle - knee)) @ frame(ANKLE - KNEE, np.cross(frame(KNEE - HIP, -FRONT)[:, 2], ANKLE - KNEE)).T))
        add(f'foot.{side}', to(sole))
    local = {name: (world[parent].T @ world[name] if parent else np.eye(3)) for name, (parent, _) in JOINTS.items()}
    return local, np.asarray(pose.hips, float)


def mix(a, b, t):
    """A pose part of the way from a to b."""
    if a is None or b is None:
        return b if t > 0.5 else a
    if isinstance(a, (Pose, Hand)):
        return replace(a, **{k: mix(getattr(a, k), getattr(b, k), t) for k in a.__dataclass_fields__})
    return tuple(np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t)


def clip(keys, extra=None, seconds=None, loop=False):
    """Samples (time, pose) keys into frames. `extra(pose, t)` adds small continuous motion."""
    end = seconds or keys[-1][0]
    if loop:
        keys = [*keys, (end, keys[0][1])]
    frames = []
    for t in np.arange(int(round(end * FPS)) + 1) / FPS:
        k = max(i for i, (at, _) in enumerate(keys) if at <= t + 1e-6)
        a, b = keys[k], keys[min(k + 1, len(keys) - 1)]
        pose = mix(a[1], b[1], float(ease(t, a[0], b[0])) if b[0] > a[0] else 0.0)
        frames.append(extra(pose, t) if extra else pose)
    return frames


def breathe(period=3.6, sway=1.0):
    """Never quite still: the chest rises and the weight drifts."""
    def add(p, t):
        w = 2 * np.pi * t / period
        lift = 0.5 - 0.5 * np.cos(w)
        up = lambda hand: replace(hand, at=(hand.at[0] + 0.003 * lift, hand.at[1] + 0.005 * lift, hand.at[2]))
        return replace(p, hips=(p.hips[0] + 0.006 * sway * np.sin(w), p.hips[1] - 0.003 * lift, p.hips[2]),
                       chest=(p.chest[0], p.chest[1] - 1.6 * lift, p.chest[2] + 0.6 * sway * np.sin(w)),
                       head=(p.head[0], p.head[1] + 0.9 * lift, p.head[2] - 0.8 * sway * np.sin(w)), left=up(p.left), right=up(p.right))
    return add


def both_add(*steps):
    def add(p, t):
        for step in steps:
            p = step(p, t)
        return p
    return add


def nod(at, depth=10, gap=0.42, times=2):
    def add(p, t):
        n = sum(np.exp(-((t - at - i * gap) / 0.11) ** 2) for i in range(times))
        return replace(p, head=(p.head[0], p.head[1] + depth * n, p.head[2]))
    return add


def wobble(part, amount, period, phase=0.0):
    """Moves one hand around its place, for pointing, writing and talking."""
    def add(p, t):
        w = 2 * np.pi * t / period + phase
        hand = getattr(p, part)
        return replace(p, **{part: replace(hand, at=tuple(np.asarray(hand.at) + np.asarray(amount) * [np.cos(w), np.sin(2 * w), np.sin(w)]))})
    return add


def tap(part, amount, period):
    """One finger bends and stretches, for counting, thinking and scratching."""
    def add(p, t):
        hand = getattr(p, part)
        index, others, thumb = hand.curl
        return replace(p, **{part: replace(hand, curl=(index + amount * (0.5 - 0.5 * np.cos(2 * np.pi * t / period)), others, thumb))})
    return add


STAND = Pose()
PAPER = Hand(at=(0.045, 0.720, 0.245), elbow=(0.8, -0.5, -0.2), fingers=(-0.30, 0.35, 0.85), thumb=(-0.2, 0.9, -0.3), curl=(0.45, 0.60, 0.7), hold=(0, -24, 0))
ON_HIP = Hand(at=(0.205, 0.610, 0.010), elbow=(1, 0.1, -0.25), fingers=(-0.65, -0.45, 0.55), thumb=(0.2, 0.3, -0.9), curl=(0.35, 0.45, 0.2))
CLIPBOARD = Hand(at=(0.040, 0.665, 0.205), elbow=(0.9, -0.5, -0.2), fingers=(-0.85, 0.15, 0.50), thumb=(0.1, 0.95, 0.1), curl=(0.35, 0.40, 0.4), hold=(4, -34, 4))
PENCIL = Hand(at=(0.012, 0.742, 0.232), elbow=(0.9, -0.4, -0.1), fingers=(-0.45, -0.20, 0.87), thumb=(-0.3, 0.9, 0.1), curl=(0.50, 0.70, 0.7), hold=(-30, 20, -28))


def walk():
    seconds, frames = 0.75, []
    for k in range(int(seconds * FPS) + 1):
        w = 2 * np.pi * k / (seconds * FPS)

        def foot(phase):
            s = (phase / (2 * np.pi)) % 1
            if s < 0.5:  # on the ground, sliding back
                return (0.078, 0.095, 0.125 - 0.5 * s, 4, 0)
            u = (s - 0.5) * 2
            return (0.078, 0.095 + 0.085 * np.sin(np.pi * u), -0.125 + 0.25 * ease(u), 4, 34 * np.sin(np.pi * u) * (1 - u) - 14 * ease(u, 0.7, 1.0))
        swing = np.cos(w)
        arm = lambda s: Hand(at=(0.215, 0.545 + 0.02 * abs(s), 0.035 + 0.125 * s), elbow=(0.4, -0.2, -0.9), curl=(0.45, 0.55, 0.2))
        frames.append(Pose(hips=(0.010 * np.sin(w), -0.026 + 0.014 * np.cos(2 * w + 0.6), 0), lean=(6 * swing, 3, 0), spine=(-4 * swing, 2, 0), chest=(-6 * swing, 0, 0), head=(4 * swing, -3, 0),
                           foot_left=foot(w), foot_right=foot(w + np.pi), left=arm(-swing), right=arm(swing)))
    return frames


def clips():
    look = replace(STAND, head=(9, 1, 3), neck=(3, 0, 0), hips=(0.010, -0.012, 0))
    idle = clip([(0, STAND), (2.2, look), (3.6, look), (4.8, replace(STAND, head=(-8, 0, -3), hips=(-0.010, -0.012, 0)))], breathe(3.6), 7.2, True)

    chin = Hand(at=(0.062, 0.835, 0.205), elbow=(0.55, -0.8, 0.1), fingers=(-0.30, 0.90, -0.10), thumb=(-0.6, 0.1, 0.5), curl=(0.35, 0.75, 0.3))
    prop = Hand(at=(-0.075, 0.690, 0.175), elbow=(0.7, -0.6, -0.2), fingers=(-0.95, 0.10, 0.25), thumb=(0.1, 0.95, 0.1), curl=(0.3, 0.35, 0.2))
    ponder = replace(STAND, left=prop, right=chin, spine=(0, 2, 0), head=(-8, 3, 9), neck=(-3, 2, 3))
    think = clip([(0, ponder), (1.5, replace(ponder, head=(7, -6, 7)))], both_add(breathe(3.0, 0.6), tap('right', 0.42, 0.75)), 3.0, True)

    study = replace(STAND, right=PAPER, left=Hand(at=(0.030, 0.745, 0.232), elbow=(0.9, -0.6, 0), fingers=(-0.55, 0.05, 0.80), thumb=(0.1, 0.95, -0.1), curl=(0.05, 0.85, 0.5)), spine=(0, 5, 0), neck=(0, 7, 0), head=(-6, 13, -2))
    read = clip([(0, study), (1.2, replace(study, head=(4, 15, 2))), (2.0, replace(study, head=(6, 17, 2)))], both_add(breathe(3.0, 0.5), wobble('left', (0.030, 0.012, 0.004), 1.5)), 3.0, True)

    peer = replace(STAND, hips=(0, -0.045, -0.050), lean=(0, 12, 0), spine=(0, 12, 0), chest=(0, 7, 0), neck=(0, 0, 0), head=(-7, -9, -4),
                   left=Hand(at=(0.150, 0.470, 0.290), elbow=(0.9, 0.2, -0.3), fingers=(-0.2, -0.5, 0.8), thumb=(-0.95, 0.1, 0), curl=(0.35, 0.45, 0.1)),
                   right=Hand(at=(0.060, 0.560, 0.330), elbow=(0.9, 0.3, -0.2), fingers=(-0.15, -0.75, 0.62), thumb=(-0.9, 0.1, 0), curl=(0.0, 0.95, 0.5)))
    count = clip([(0, peer), (1.2, replace(peer, head=(8, -7, 9)))], both_add(breathe(2.4, 0.4), wobble('right', (0.062, 0.020, 0.026), 1.2), tap('right', 0.34, 0.6)), 2.4, True)

    note = replace(STAND, left=CLIPBOARD, right=PENCIL, spine=(0, 5, 0), neck=(0, 7, 0), head=(5, 14, 3))
    write = clip([(0, note), (1.4, replace(note, head=(-3, 16, 2))), (2.1, replace(note, head=(0, 3, 0)))], both_add(breathe(2.8, 0.4), wobble('right', (0.022, 0.007, 0.004), 0.7)), 2.8, True)

    offer = replace(STAND, hips=(0, -0.018, 0.045), lean=(6, 5, 0), spine=(4, 6, 0), head=(0, -5, -4), foot_right=(0.085, 0.095, 0.115, 6, 0), foot_left=(0.092, 0.095, -0.055, 14, 0),
                    right=Hand(at=(0.090, 0.735, 0.385), elbow=(0.6, -0.7, -0.2), fingers=(-0.05, 0.10, 1.0), thumb=(-0.25, 0.95, 0), curl=(0.40, 0.55, 0.7), hold=(0, -8, 0)),
                    left=Hand(at=(0.245, 0.600, -0.030), elbow=(0.6, 0, -0.8)))
    give = clip([(0, replace(STAND, right=PAPER)), (0.55, offer), (1.1, offer)], breathe(3.6, 0.3))

    accept = replace(STAND, hips=(0, -0.016, 0.030), lean=(-4, 4, 0), spine=(-3, 5, 0), head=(0, 4, 3), foot_left=(0.088, 0.095, 0.085, 6, 0), foot_right=(0.092, 0.095, -0.045, 12, 0),
                     left=Hand(at=(0.075, 0.705, 0.350), elbow=(0.6, -0.7, -0.2), fingers=(0.05, 0.15, 1.0), thumb=(0.30, 0.90, 0), curl=(0.20, 0.30, 0.1), hold=(0, -10, 0)))
    take = clip([(0, STAND), (0.5, accept), (0.9, replace(accept, left=replace(accept.left, curl=(0.45, 0.60, 0.7)))), (1.5, replace(STAND, left=PAPER, head=(0, 8, 0)))], breathe(3.6, 0.3))

    suspect = replace(STAND, hips=(0.012, -0.022, 0.035), lean=(-6, 8, 0), spine=(-3, 9, 0), neck=(0, 6, 0), head=(-9, -6, 10), left=ON_HIP,
                      right=Hand(at=(0.165, 0.850, 0.235), elbow=(0.9, -0.5, -0.1), fingers=(-0.10, 0.98, 0.12), thumb=(-0.7, -0.1, 0.5), curl=(0.05, 0.90, 0.6)))
    doubt = clip([(0, suspect), (1.3, replace(suspect, head=(-5, -4, 7), spine=(-3, 11, 0)))], breathe(2.6, 0.5), 2.6, True)

    stop = replace(STAND, hips=(-0.010, -0.016, 0.030), lean=(8, 4, 0), spine=(4, 3, 0), head=(-4, -4, -5), foot_right=(0.090, 0.095, 0.080, 8, 0), foot_left=(0.094, 0.095, -0.045, 14, 0), left=ON_HIP,
                   right=Hand(at=(0.245, 0.925, 0.225), elbow=(0.8, -0.6, -0.1), fingers=(0.05, 1.0, -0.10), thumb=(-1, 0, 0), curl=(0.0, 0.0, -0.6)))
    halt = clip([(0, STAND), (0.32, stop), (0.46, replace(stop, right=replace(stop.right, at=(0.245, 0.950, 0.250)))), (0.62, stop), (1.6, stop)], breathe(3.6, 0.3))

    slump = replace(STAND, hips=(0, -0.030, -0.030), lean=(0, 6, 0), spine=(0, 12, 0), chest=(0, 8, 0), neck=(0, 3, 0), head=(7, -4, 9),
                    left=Hand(at=(0.185, 0.500, 0.085), elbow=(0.8, 0, -0.6), curl=(0.35, 0.45, 0)), right=Hand(at=(0.185, 0.500, 0.085), elbow=(0.8, 0, -0.6), curl=(0.35, 0.45, 0)), foot_left=(0.080, 0.095, -0.020, 0, 0), foot_right=(0.080, 0.095, 0.020, 0, 0))
    recoil = replace(STAND, hips=(0, 0.004, -0.040), lean=(0, -5, 0), spine=(0, -6, 0), head=(0, -8, 0), left=Hand(at=(0.250, 0.660, 0.140), elbow=(0.9, -0.3, -0.3), curl=(0.05, 0.05, -0.5)), right=Hand(at=(0.250, 0.660, 0.140), elbow=(0.9, -0.3, -0.3), curl=(0.05, 0.05, -0.5)))
    sad = clip([(0, STAND), (0.30, recoil), (0.55, recoil), (1.25, slump), (2.6, replace(slump, head=(-4, -1, 7)))], breathe(3.2, 0.4))

    sheepish = replace(STAND, hips=(0.016, -0.016, -0.034), lean=(-9, -3, 0), spine=(-4, 1, 3), neck=(0, 5, 0), head=(-13, 5, 9), foot_left=(0.082, 0.095, -0.010, 2, 0), foot_right=(0.084, 0.095, 0.014, 14, 0),
                       left=Hand(at=(0.200, 0.505, 0.070), elbow=(0.8, 0, -0.6), curl=(0.35, 0.45, 0)),
                       right=Hand(at=(0.292, 1.075, -0.040), elbow=(1, 0.10, 0.35), fingers=(-0.62, 0.66, -0.42), thumb=(-0.2, -0.75, -0.6), curl=(0.20, 0.30, 0.0)))
    caught = clip([(0, sheepish), (1.2, replace(sheepish, head=(-9, 8, 12)))], both_add(breathe(2.4, 0.6), wobble('right', (0.010, 0.012, 0.004), 0.6), tap('right', 0.30, 0.6)), 2.4, True)

    good = replace(STAND, hips=(0.012, -0.012, 0.010), lean=(-4, 0, 0), head=(3, -3, 5), left=ON_HIP,
                   right=Hand(at=(0.225, 0.790, 0.225), elbow=(0.7, -0.7, -0.2), fingers=(-0.45, 0.05, 0.90), thumb=(0.05, 1.0, 0.05), curl=(1.0, 1.0, -0.8)))
    cheer = clip([(0, STAND), (0.34, good), (0.50, replace(good, right=replace(good.right, at=(0.225, 0.822, 0.242)))), (0.66, good), (2.2, good)], both_add(breathe(3.6, 0.6), nod(0.55, 11)))

    palm = Hand(at=(0.262, 0.690, 0.185), elbow=(0.5, -0.8, -0.3), fingers=(0.40, 0.20, 0.88), thumb=(1.0, 0.0, -0.3), curl=(0.08, 0.14, -0.4))
    open_hands = replace(STAND, left=palm, right=palm, head=(0, -3, 7), spine=(0, -1, 0))
    ask = clip([(0, open_hands), (1.4, replace(open_hands, head=(0, -2, -5), left=replace(palm, at=(0.270, 0.715, 0.190))))], breathe(2.8, 0.8), 2.8, True)

    proud = replace(STAND, left=ON_HIP, right=ON_HIP, hips=(0, -0.006, 0.012), spine=(0, -7, 0), chest=(0, -5, 0), head=(-6, -5, -5), foot_left=(0.118, 0.095, 0, 16, 0), foot_right=(0.118, 0.095, 0, 16, 0))
    boast = clip([(0, proud), (1.4, replace(proud, head=(8, -8, 5)))], breathe(2.8, 1.0), 2.8, True)

    chat = replace(STAND, head=(0, -2, 4), left=Hand(at=(0.215, 0.655, 0.190), elbow=(0.6, -0.7, -0.3), fingers=(0.10, 0.35, 0.92), thumb=(0.85, 0.35, 0), curl=(0.12, 0.22, -0.3)))
    talk = clip([(0, chat), (0.8, replace(chat, head=(5, 1, -3))), (1.6, replace(chat, head=(-4, -3, 3)))], both_add(breathe(2.4, 0.8), wobble('left', (0.026, 0.022, 0.030), 1.2)), 2.4, True)

    hand_up = replace(STAND, hips=(-0.008, -0.004, 0), head=(0, -5, -5), right=Hand(at=(0.330, 1.010, 0.110), elbow=(1, -0.6, 0.0), fingers=(0.10, 1.0, 0.05), thumb=(-0.9, 0, 0.2), curl=(0.0, 0.05, -0.4)))
    me = clip([(0, hand_up), (0.4, replace(hand_up, hips=(-0.004, 0.010, 0), right=replace(hand_up.right, at=(0.315, 1.055, 0.110)))), (0.8, hand_up)], breathe(1.6, 0.4), 1.6, True)

    return {'idle': idle, 'think': think, 'read': read, 'count': count, 'write': write, 'walk': walk(), 'give': give, 'take': take, 'doubt': doubt,
            'halt': halt, 'caught': caught, 'sad': sad, 'cheer': cheer, 'ask': ask, 'boast': boast, 'talk': talk, 'me': me}
