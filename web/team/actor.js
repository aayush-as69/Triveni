// One character on the stage: how it moves, what its face does and what it holds.
// Movements come from Blender as named clips. The face, the gaze and the walking
// are worked out here, so they can react to what the other agents are doing.
import { AnimationMixer, Euler, Group, LoopOnce, MathUtils, Quaternion, Vector3 } from 'three';
import { gsap } from 'gsap/gsap-core.js';

const { damp, clamp, degToRad } = MathUtils;
const PLAY_ONCE = new Set(['give', 'take', 'halt', 'sad', 'cheer']);
const CLIP = { nod: 'idle' }; // moods that borrow the movement of another
const WALKING_SPEED = 2.1;

// What makes the same movement look like somebody else's: how quick, and the resting mouth.
const TEMPER = {
  disha: { pace: 1, mouth: 'smile' }, // calm and friendly
  daksh: { pace: 1.05, mouth: 'smile' }, // casual, always looking into things
  sakshi: { pace: 0.95, mouth: 'rest' }, // precise
  samarth: { pace: 0.75, mouth: 'smile' }, // patient
  dhruv: { pace: 0.85, mouth: 'flat' }, // quiet
  dhwani: { pace: 1.25, mouth: 'smile' }, // cheerful
  tej: { pace: 1.45, mouth: 'smirk' }, // impatient
  maya: { pace: 0.85, mouth: 'smirk' }, // smooth
  gappu: { pace: 1.2, mouth: 'smile' }, // dramatic
};

// eyes: 0 shut, 1 wide open. brow: height. tilt: above 0 worried, below 0 stern.
// gaze: where the eyes wander by themselves, sideways and down.
const FACES = {
  idle: { eyes: 0.80, brow: 0, tilt: 0 },
  think: { eyes: 0.80, brow: 0.45, tilt: 0.15, mouth: 'flat', gaze: [0.16, -0.34] },
  read: { eyes: 0.72, brow: 0.05, tilt: 0, mouth: 'rest' },
  count: { eyes: 0.80, brow: 0.35, tilt: 0.1, mouth: 'rest' },
  write: { eyes: 0.74, brow: 0, tilt: -0.1, mouth: 'flat' },
  walk: { eyes: 0.85, brow: 0.1, tilt: 0, mouth: 'smile' },
  give: { eyes: 0.88, brow: 0.3, tilt: 0, mouth: 'smile' },
  take: { eyes: 0.88, brow: 0.25, tilt: 0, mouth: 'smile' },
  talk: { eyes: 0.85, brow: 0.2, tilt: 0, mouth: 'smile' },
  me: { eyes: 0.96, brow: 0.5, tilt: 0, mouth: 'open' },
  ask: { eyes: 0.92, brow: 0.45, tilt: 0.15, mouth: 'smile' },
  boast: { eyes: 0.62, brow: 0.3, tilt: -0.2, mouth: 'smirk' },
  doubt: { eyes: 0.62, brow: 0.15, tilt: -0.35, mouth: 'flat', oneBrow: 0.9 },
  halt: { eyes: 0.98, brow: 0.35, tilt: -0.55, mouth: 'oh' },
  caught: { eyes: 0.66, brow: 0.45, tilt: 0.75, mouth: 'smirk' }, // an awkward smile
  sad: { eyes: 0.62, brow: 0.15, tilt: 0.9, mouth: 'frown' },
  cheer: { eyes: 0.70, brow: 0.35, tilt: 0.05, mouth: 'open' },
  nod: { eyes: 0.74, brow: 0.2, tilt: 0.05, mouth: 'smile' },
  startle: { eyes: 1, brow: 0.9, tilt: 0.25, mouth: 'oh' }, // a moment of surprise, on top of any mood
};

const turned = new Quaternion();
const angles = new Euler();
const spot = new Vector3();

export class Actor {
  constructor(id, model, clips, { still = false } = {}) {
    this.id = id;
    this.still = still; // reduced motion: poses without movement
    this.temper = TEMPER[id] ?? { pace: 1, mouth: 'rest' };
    this.on = false; // whether this character is on stage in 3D
    this.root = new Group();
    this.root.visible = false;
    this.root.add(model);
    this.model = model;
    this.part = (name) => model.getObjectByName(name);
    this.mixer = new AnimationMixer(model);
    this.actions = Object.fromEntries(clips.map((clip) => [clip.name, this.mixer.clipAction(clip)]));
    for (const name of PLAY_ONCE) Object.assign(this.actions[name].setLoop(LoopOnce), { clampWhenFinished: true });

    this.face = { eyes: 0.8, brow: 0, tilt: 0, oneBrow: 0 };
    this.lids = ['L', 'R'].flatMap((side) => [['lid', 1], ['lidlow', -0.92]].map(([name, way]) => ({ node: this.part(`${name}${side}`), rest: this.part(`${name}${side}`).quaternion.clone(), way })));
    this.brows = ['L', 'R'].map((side) => ({ node: this.part(`brow${side}`), height: this.part(`brow${side}`).position.y, side: side === 'L' ? 1 : -1 }));
    this.eyes = ['L', 'R'].map((side) => ({ node: this.part(`eye${side}`), rest: this.part(`eye${side}`).quaternion.clone() }));
    this.head = this.part('head');
    // Joints that also move on top of the clip. The clip's own angle is kept apart, because
    // the mixer does not write it again once a pose has come to rest.
    this.loose = ['head', 'tail1', 'tail2'].map((name) => ({ node: this.part(name), posed: this.part(name).quaternion.clone() }));
    this.mouth = this.part('mouth');
    this.look = { yaw: 0, pitch: 0, target: null };
    this.nextBlink = 1 + Math.random() * 3;
    this.talkUntil = 0;
    this.nodFrom = Infinity;
    this.startledAt = -Infinity;
    this.clock = Math.random() * 10;
    this.sway = 0;
    this.mood = null;
    this.setMood('idle');
    this.update(this.still ? 0 : Math.random() * 3);
  }

  /** The movement and the face for a mood. Moods have the same names as the clips. */
  setMood(mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    if (mood === 'nod') this.nodFrom = this.clock + 0.2;
    if (!this.walking) this.play(mood);
  }

  /** A face on top of the mood, or none. Surprise also makes the character jump a little. */
  setFace(face = null) {
    if (face === 'startle' && this.expression !== face) this.startledAt = this.clock;
    this.expression = face;
  }

  play(mood) {
    const name = CLIP[mood] ?? mood;
    const next = this.actions[name];
    if (this.playing === next) return;
    next.reset().play();
    if (this.still) {
      this.playing?.stop();
      next.time = next.getClip().duration * (PLAY_ONCE.has(name) ? 0.62 : 0.1);
      next.paused = true;
    } else if (this.playing) {
      next.crossFadeFrom(this.playing, 0.3, false);
    }
    this.playing = next;
  }

  /** Says something: the mouth moves for this long. */
  speak(seconds) {
    this.talkUntil = this.clock + (this.still ? 0 : seconds);
  }

  get talking() {
    return this.clock < this.talkUntil;
  }

  /** On the way somewhere, or turning round. */
  get moving() {
    return this.walking || gsap.isTweening(this.root.rotation);
  }

  /** Looks at a point, or straight ahead when there is none. */
  lookAt(point) {
    this.look.target = point;
  }

  turnTo(degrees, seconds = 0.45) {
    const y = degToRad(degrees);
    if (this.still) this.root.rotation.y = y;
    else gsap.to(this.root.rotation, { y, duration: seconds, ease: 'power2.inOut', overwrite: true });
  }

  /** How long walking there from here takes, in seconds. */
  timeTo(x) {
    return this.walkTime(Math.abs(x - this.root.position.x));
  }

  walkTime(distance) {
    return clamp(distance / WALKING_SPEED / this.temper.pace, 0.4, 1.5);
  }

  /** Walks to a place, then faces the given way. Resolves on arrival. */
  walkTo(x, z, facing) {
    const { position } = this.root;
    this.facing = facing;
    if (this.walking && this.goal.x === x && this.goal.z === z) return this.arrival; // already on the way
    const distance = Math.hypot(x - position.x, z - position.z);
    if (this.still) {
      this.placeAt(x, z, facing);
      return Promise.resolve();
    }
    if (distance < 0.02) {
      gsap.killTweensOf(position); // called back before setting off
      if (this.walking) this.play(this.mood);
      this.walking = false;
      this.turnTo(facing);
      return Promise.resolve();
    }
    this.walking = true;
    this.goal = { x, z };
    this.play('walk');
    this.turnTo(MathUtils.radToDeg(Math.atan2(x - position.x, z - position.z)) * 0.86, 0.22);
    this.arrival = new Promise((done) => {
      gsap.to(position, {
        x, z, duration: this.walkTime(distance), ease: 'sine.inOut', overwrite: true,
        onComplete: () => {
          this.walking = false;
          this.play(this.mood);
          this.turnTo(this.facing, 0.35);
          done();
        },
      });
    });
    return this.arrival;
  }

  /** Is at a place at once, without walking there. */
  placeAt(x, z, facing) {
    gsap.killTweensOf([this.root.position, this.root.rotation]);
    this.walking = false;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = degToRad(facing);
    this.play(this.mood);
  }

  /** Puts a thing in a hand. */
  hold(thing, hand) {
    this.part(`grip${hand}`).add(thing);
    thing.position.set(0, 0, 0);
    thing.quaternion.identity();
  }

  /** Just above the hair, where words go. */
  headTop(into = new Vector3()) {
    return this.head.getWorldPosition(into).add(spot.set(0, 0.52, 0));
  }

  update(seconds) {
    const settle = this.still ? 1 : seconds; // without movement, faces and heads are where they should be at once
    this.clock += seconds;
    for (const { node, posed } of this.loose) node.quaternion.copy(posed);
    this.mixer.update(seconds * this.temper.pace);
    for (const { node, posed } of this.loose) posed.copy(node.quaternion);
    this.updateGaze(settle);
    this.updateFace(settle);
    this.updateHair(seconds);
  }

  /** The head turns part of the way towards whatever has its attention, the eyes do the rest. */
  updateGaze(seconds) {
    const { gaze = [0, 0] } = FACES[this.mood];
    const sinceNod = this.clock - this.nodFrom;
    const nod = !this.still && sinceNod > 0 && sinceNod < 0.9 ? 0.2 * Math.sin((sinceNod / 0.45) * Math.PI) ** 2 : 0;
    const sinceStart = this.clock - this.startledAt;
    const jump = this.still ? 0 : Math.min(sinceStart / 0.1, Math.max(0, 1 - (sinceStart - 0.1) / 0.5));
    this.model.position.y = 0.025 * jump;
    let yaw = 0;
    let pitch = 0;
    if (this.look.target && !this.walking) {
      const from = this.head.getWorldPosition(spot);
      const dx = this.look.target.x - from.x;
      const dy = this.look.target.y - from.y - 0.23;
      const dz = this.look.target.z - from.z;
      yaw = MathUtils.euclideanModulo(Math.atan2(dx, dz) - this.root.rotation.y + Math.PI, 2 * Math.PI) - Math.PI;
      pitch = -Math.atan2(dy, Math.hypot(dx, dz));
    }
    this.look.yaw = damp(this.look.yaw, clamp(yaw, -1.2, 1.2), 7, seconds);
    this.look.pitch = damp(this.look.pitch, clamp(pitch, -0.4, 0.5), 7, seconds);
    // Like an actor, keep the face towards the audience even while turned to a partner.
    const body = MathUtils.euclideanModulo(this.root.rotation.y + Math.PI, 2 * Math.PI) - Math.PI;
    const headYaw = this.walking ? 0 : clamp(clamp(this.look.yaw * 0.6, -0.55, 0.55), -0.72 - body, 0.72 - body);
    this.head.quaternion.multiply(turned.setFromEuler(angles.set(this.look.pitch * 0.35 + nod - 0.14 * jump, headYaw, 0)));
    const dart = this.still ? 0 : Math.sin(Math.floor(this.clock * 0.9) * 12.9) * 0.07;
    turned.setFromEuler(angles.set(clamp(this.look.pitch * 0.5 + gaze[1], -0.35, 0.3), clamp(this.look.yaw - headYaw + gaze[0], -0.42, 0.42) + dart, 0));
    for (const { node, rest } of this.eyes) node.quaternion.copy(rest).multiply(turned);
  }

  updateFace(seconds) {
    const { mouth = this.temper.mouth, ...want } = FACES[this.expression ?? (this.walking ? 'walk' : this.mood)];
    for (const key of ['eyes', 'brow', 'tilt', 'oneBrow']) this.face[key] = damp(this.face[key], want[key] ?? 0, 11, seconds);

    if (this.clock > this.nextBlink) this.nextBlink = this.clock + 2 + Math.random() * 3.5;
    const blinking = !this.still && this.nextBlink - this.clock < 0.13;
    this.lidAngle = damp(this.lidAngle ?? 0, blinking ? 0.62 : 0.62 - 1.72 * this.face.eyes, 34, seconds);
    for (const { node, rest, way } of this.lids) node.quaternion.copy(rest).multiply(turned.setFromEuler(angles.set(this.lidAngle * way, 0, 0)));
    for (const { node, height, side } of this.brows) {
      node.position.y = height + 0.030 * this.face.brow + (side > 0 ? 0.026 * this.face.oneBrow : 0);
      node.rotation.z = side * -0.32 * this.face.tilt + (side > 0 ? 0.10 * this.face.oneBrow : 0);
    }

    const { talking } = this;
    const beat = Math.sin(this.clock * 21) + 0.6 * Math.sin(this.clock * 13.7);
    const shape = talking ? (beat > 0.35 ? 'talk' : beat > -0.6 ? 'open' : mouth) : mouth;
    for (const [name, k] of Object.entries(this.mouth.morphTargetDictionary)) {
      this.mouth.morphTargetInfluences[k] = damp(this.mouth.morphTargetInfluences[k], name === shape ? (talking ? 0.8 : 1) : 0, talking ? 26 : 14, seconds);
    }
  }

  /** Loose hair trails behind the movement and settles. */
  updateHair(seconds) {
    if (this.still || !seconds) return;
    const moved = (this.root.position.x - (this.lastX ?? this.root.position.x)) / seconds;
    this.lastX = this.root.position.x;
    this.sway = damp(this.sway, clamp(moved * 0.16, -0.4, 0.4) + 0.03 * Math.sin(this.clock * 1.7), 5, seconds);
    const across = Math.cos(this.root.rotation.y);
    const along = Math.sin(this.root.rotation.y);
    turned.setFromEuler(angles.set(this.sway * along, 0, this.sway * across * -1));
    this.part('tail1').quaternion.multiply(turned);
    this.part('tail2').quaternion.multiply(turned);
  }
}
