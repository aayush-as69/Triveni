// The 3D stage. It is told who stands where, in what mood and who has the paper,
// and it makes that true with walking, turning and handing over. It never decides
// what happens: every change comes from describeTeam(), which reads engine events.
import {
  CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NeutralToneMapping, NoColorSpace,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, ShadowMaterial, TextureLoader, Timer, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import gsap from 'gsap';
import { Actor } from './actor.js';

const MODELS = import.meta.glob('./models/*.glb', { query: '?url', import: 'default', eager: true });
const FABRICS = import.meta.glob('./fabric/*.png', { query: '?url', import: 'default', eager: true });

// How much of the world fits from the bottom edge to the top, and which height is in the middle.
const WIDE = { tall: 2.62, middle: 0.77 };
const SOLO = { tall: 2.60, middle: 0.86 }; // one character, with room above for words
const CAMERA_FAR = 9;

// How each kind of surface takes the light. `map` is a fabric texture.
const SURFACES = {
  skin: { roughness: 0.62, sheen: 0.35, sheenRoughness: 0.5, sheenColor: '#ff9a76' },
  hair: { roughness: 0.62, sheen: 0.25, sheenRoughness: 0.4, sheenColor: '#c9a28c' },
  knit: { roughness: 0.95, sheen: 0.6, sheenRoughness: 0.8, map: 'knit', depth: 0.85 },
  rib: { roughness: 0.95, sheen: 0.5, sheenRoughness: 0.8, map: 'knit', depth: 0.6 },
  cloth: { roughness: 0.92, sheen: 0.4, sheenRoughness: 0.8, map: 'weave', depth: 0.5 },
  denim: { roughness: 0.92, map: 'weave', depth: 0.9 },
  leather: { roughness: 0.62 },
  metal: { roughness: 0.30, metalness: 0.75 },
  eye: { roughness: 0.10, clearcoat: 0.6, clearcoatRoughness: 0.08 },
  mouth: { roughness: 0.55 },
  paper: { roughness: 0.85 },
  glass: { roughness: 0.05, transparent: true, opacity: 0.13, depthWrite: false },
};

// Which hand holds the paper in each mood. In the others the hands are busy.
const PAPER_HAND = { read: 'R', give: 'R', talk: 'R', ask: 'R', idle: 'R', take: 'L', me: 'L' };

/** Where a place in the scene is on the floor. `spread` is the distance between neighbours. */
export function spotFor({ at, slot = 0, row = 0 }, spread) {
  if (at === 'bench') {
    const x = spread * MathUtils.lerp(-1, 1.12, slot);
    return { x, z: row ? -0.42 : -1.05, facing: -x * 9 };
  }
  return {
    left: { x: -spread, z: 0, facing: 26 },
    middle: { x: 0, z: 0, facing: 0 },
    right: { x: spread, z: 0, facing: -26 },
    behind: { x: -spread * 0.54, z: -0.95, facing: 14 },
    guest: { x: -spread * 0.48, z: -0.30, facing: -24 },
  }[at];
}

export class Theatre {
  constructor(canvas, { still = false, onFrame } = {}) {
    this.still = still;
    this.onFrame = onFrame;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(20, 1, 1, 30);
    this.view = WIDE;
    this.aim = { x: 0 };
    this.actors = new Map();
    this.props = {};
    this.team = null;
    this.spread = 1.6;
    this.timer = new Timer();
    this.light();
  }

  light() {
    const { scene } = this;
    const pmrem = new PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.42;
    pmrem.dispose();
    scene.add(new HemisphereLight('#fff4e6', '#d9b08a', 1.25));
    const key = new DirectionalLight('#fff0dc', 2.1);
    key.position.set(-2.6, 4.6, 4.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 1024);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 2.6, bottom: -2.6, near: 1, far: 14 });
    key.shadow.radius = 7;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.018;
    const rim = new DirectionalLight('#ffd9b0', 1.5);
    rim.position.set(3.4, 3.2, -4);
    const fill = new DirectionalLight('#dfe9ff', 0.55);
    fill.position.set(4, 1.6, 4);
    scene.add(key, rim, fill);

    const floor = new Mesh(new PlaneGeometry(14, 6), new ShadowMaterial({ opacity: 0.13, color: '#5a3b22' }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
  }

  /** Loads the shared movements and props, then the characters asked for. */
  async load(ids) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const fetchModel = (name) => loader.loadAsync(MODELS[`./models/${name}.glb`]);
    const textures = new TextureLoader();
    const fetchFabric = async ([path, url]) => [path.match(/(\w+)\.png$/)[1], await textures.loadAsync(url)];
    const [moves, props, fabrics, ...models] = await Promise.all([fetchModel('moves'), fetchModel('props'), Promise.all(Object.entries(FABRICS).map(fetchFabric)), ...ids.map(fetchModel)]);
    this.fabric = Object.fromEntries(fabrics);
    for (const texture of Object.values(this.fabric)) Object.assign(texture, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, colorSpace: NoColorSpace });
    this.surfaces = {};
    for (const name of ['invoice', 'clipboard', 'pencil', 'crate']) this.props[name] = this.dress(props.scene.getObjectByName(name));
    this.props.crate.visible = false;
    this.scene.add(this.props.crate);
    this.units = Array.from({ length: 10 }, (_, k) => this.props.crate.getObjectByName(`unit${k + 1}`));
    ids.forEach((id, k) => {
      const actor = new Actor(id, this.dress(models[k].scene), moves.animations, { still: this.still });
      actor.root.visible = false;
      actor.root.add(contactShadow());
      this.actors.set(id, actor);
      this.scene.add(actor.root);
    });
  }

  /** Swaps the plain exported materials for ones that look like skin, wool and paper. */
  dress(model) {
    model.traverse((node) => {
      if (!node.isMesh) return;
      const { name } = node.material;
      if (name === 'glint') {
        node.material = this.surfaces.glint ??= new MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
        return;
      }
      if (!this.surfaces[name]) {
        const { map, depth, ...rest } = SURFACES[name];
        const material = new MeshPhysicalMaterial({ ...rest, vertexColors: true });
        if (map) {
          material.normalMap = this.fabric[map];
          material.normalScale.setScalar(depth);
        }
        this.surfaces[name] = material;
      }
      node.material = this.surfaces[name];
      node.castShadow = name !== 'glass';
      node.receiveShadow = name !== 'glass' && name !== 'eye';
      node.frustumCulled = false; // skinned poses reach outside the resting bounds
    });
    return model;
  }

  resize(width, height) {
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    this.changed = true;
    this.renderer.setSize(width, height, false);
    const across = WIDE.tall * (width / height);
    this.solo = across < 3; // too narrow for three: follow whoever is active
    this.view = this.solo ? SOLO : WIDE;
    Object.assign(this.camera, { aspect: width / height, fov: MathUtils.radToDeg(2 * Math.atan(this.view.tall / 2 / CAMERA_FAR)) });
    this.camera.updateProjectionMatrix();
    this.spread = this.solo ? 1.7 : MathUtils.clamp((across - 1.2) / 2, 0.95, 1.95);
    if (this.team) this.show(this.team, { jump: true });
  }

  /** Makes the stage match the team: who is where, their mood, who speaks and who holds the paper. */
  show(team, { jump = false } = {}) {
    const seen = JSON.stringify({ ...team, captions: null, title: null });
    if (seen === this.seen && !jump) return; // something else on the page changed
    this.seen = seen;
    this.changed = true;
    const before = this.team;
    this.team = team;
    this.handing?.progress(1);
    this.handing = null;
    const spots = Object.fromEntries(Object.entries(team.places).map(([id, place]) => [id, spotFor(place, this.spread)]));
    this.spots = spots;
    const passing = !jump && !this.still && team.handover && team.handover.key !== before?.handover?.key && spots[team.handover.from] && spots[team.handover.to];

    for (const [id, actor] of this.actors) {
      const place = spots[id];
      if (!place) {
        this.leave(actor, jump);
        continue;
      }
      const facing = team.facing[id] ?? place.facing;
      actor.setMood(team.moods[id] ?? 'idle');
      if (jump || !before) actor.placeAt(place.x, place.z, facing);
      else if (!actor.root.visible) actor.placeAt(Math.sign(place.x || 1) * (this.spread + 2.4), place.z - 0.4, facing); // comes in from the side
      actor.root.visible = true;
      actor.leaving = false;
      if (!jump && !(passing && [team.handover.from, team.handover.to].includes(id))) actor.walkTo(place.x + (team.step[id] ?? 0), place.z, facing);
      actor.lookAt(this.pointFor(team.looks?.[id]));
    }

    this.showGoods(team.goods);
    if (passing) this.handOver(team.handover);
    else this.givePaperTo(team.paper);
    const writer = this.actors.get(Object.keys(team.moods).find((id) => team.moods[id] === 'write'));
    this.props.clipboard.visible = this.props.pencil.visible = Boolean(writer);
    writer?.hold(this.props.clipboard, 'L');
    writer?.hold(this.props.pencil, 'R');
    const said = new Set(before?.speech.map((s) => s.key));
    for (const { key, by } of team.speech) if (!said.has(key)) this.actors.get(by)?.speak();
    const disguise = this.actors.get('maya')?.part('disguise');
    if (disguise) disguise.visible = !team.caught;
    this.frame(jump);
  }

  /** Who or what a character looks at: another character, the viewer, or the goods. */
  pointFor(target) {
    if (target === 'viewer') return new Vector3(this.aim.x * 0.4, 1.1, CAMERA_FAR);
    if (target === 'goods') return new Vector3(0, 0.5, 0.36);
    const spot = this.spots[target];
    return spot ? new Vector3(spot.x, 1.15, spot.z) : null;
  }

  /** Walks off by the nearer side, behind everybody else. */
  leave(actor, atOnce) {
    if (!actor.root.visible || (actor.leaving && !atOnce)) return;
    if (atOnce || this.still) {
      actor.root.visible = false;
      return;
    }
    const side = actor.root.position.x < -0.4 ? -1 : 1;
    actor.leaving = true;
    actor.setMood('idle');
    actor.walkTo(side * (this.spread + 2.6), -1.3, side * 70).then(() => {
      if (actor.leaving) actor.root.visible = false;
    });
  }

  givePaperTo(id) {
    const { invoice } = this.props;
    const hand = PAPER_HAND[this.team.moods[id] ?? 'idle'];
    const holder = this.actors.get(id);
    invoice.visible = Boolean(holder && hand);
    if (invoice.visible) holder.hold(invoice, hand);
  }

  /** One agent walks over and puts the paper in another's hand. */
  handOver({ from: fromId, to: toId }) {
    const from = this.actors.get(fromId);
    const to = this.actors.get(toId);
    const home = this.spots[fromId];
    const there = this.spots[toId];
    const side = Math.sign(there.x - home.x) || 1;
    const [fromMood, toMood] = [this.team.moods[fromId] ?? 'idle', this.team.moods[toId] ?? 'idle'];
    const { invoice } = this.props;
    from.setMood('give');
    from.hold(invoice, 'R');
    invoice.visible = true;
    to.setMood('idle');
    to.walkTo(there.x, there.z, -side * 48);
    const beside = there.x - side * 0.80;
    const walk = from.timeTo(beside);
    from.walkTo(beside, there.z + 0.02, side * 50);
    this.handing = gsap.timeline()
      .call(() => to.setMood('take'), [], walk + 0.05)
      .call(() => to.hold(invoice, 'L'), [], walk + 0.62)
      .call(() => { from.setMood(fromMood); from.walkTo(home.x, home.z, home.facing); }, [], walk + 0.95)
      .call(() => { to.setMood(toMood); to.turnTo(there.facing); this.givePaperTo(toId); }, [], walk + 1.7);
  }

  /** The open box holds what the records say arrived; damaged units are marked. */
  showGoods(goods) {
    const { crate } = this.props;
    crate.visible = Boolean(goods);
    if (!goods) return;
    this.units.forEach((unit, k) => {
      unit.visible = k < goods.arrived;
      const broken = k >= goods.arrived - goods.damaged;
      unit.rotation.set(broken ? 0.16 : 0, broken ? 0.3 : 0, broken ? -0.2 : 0);
      unit.traverse((node) => {
        if (node.isMesh) node.material = broken ? (this.surfaces.broken ??= new MeshPhysicalMaterial({ color: new Color('#e09a2c'), roughness: 0.8 })) : this.surfaces.paper;
      });
    });
  }

  /** The camera leans towards the action; on a narrow screen it follows one character. */
  frame(jump) {
    const { handover, focus } = this.team;
    let x = (this.spots[this.focus ?? focus]?.x ?? 0) * (this.solo ? 1 : 0.05);
    if (this.solo && handover && !this.still) { // both people in the picture
      const [from, to] = [this.spots[handover.from].x, this.spots[handover.to].x];
      x = to - Math.sign(to - from) * 0.40;
    }
    if (jump || this.still) this.aim.x = x;
    else gsap.to(this.aim, { x, duration: 0.9, ease: 'power2.inOut', overwrite: true });
  }

  /** Follows somebody else for now, such as the second person to speak. */
  follow(id) {
    if (id === this.focus) return;
    this.focus = id;
    this.changed = true;
    if (this.team) this.frame(false);
  }

  /** Where a character's head and feet are on the canvas, in pixels. Used to place text beside them. */
  screenSpot(id, into = {}) {
    const actor = this.actors.get(id);
    if (!actor?.root.visible) return null;
    const head = actor.headTop().project(this.camera);
    const feet = new Vector3().copy(actor.root.position).setY(0).project(this.camera);
    into.x = (head.x + 1) / 2 * this.width;
    into.y = (1 - head.y) / 2 * this.height;
    into.feetX = (feet.x + 1) / 2 * this.width;
    into.feetY = (1 - feet.y) / 2 * this.height;
    return into;
  }

  start() {
    this.renderer.setAnimationLoop((now) => {
      this.timer.update(now);
      if (this.still && !this.changed) return; // nothing moves, so there is nothing to draw
      this.changed = false;
      const passed = this.timer.getDelta();
      this.keepUp(passed);
      this.update(Math.min(passed, 0.1));
      this.draw();
      this.onFrame?.();
    });
  }

  pause() {
    this.renderer.setAnimationLoop(null);
    this.slow = 0;
  }

  /** On a computer that cannot keep up: fewer pixels first, then poses without movement. */
  keepUp(passed) {
    this.slow = passed > 0.05 ? (this.slow ?? 0) + 1 : 0;
    if (this.slow < 24 || this.still) return;
    this.slow = 0;
    if (this.renderer.getPixelRatio() > 1) {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(this.width, this.height, false);
    } else {
      this.still = true;
      for (const actor of this.actors.values()) actor.still = true;
      this.show(this.team, { jump: true });
    }
  }

  update(seconds) {
    for (const actor of this.actors.values()) if (actor.root.visible) actor.update(seconds);
  }

  draw() {
    this.camera.position.set(this.aim.x, 1.25, CAMERA_FAR);
    this.camera.lookAt(this.aim.x, this.view.middle, 0);
    this.renderer.render(this.scene, this.camera);
  }

  close() {
    this.pause();
    this.handing?.kill();
    gsap.killTweensOf(this.aim);
    for (const { root } of this.actors.values()) gsap.killTweensOf([root.position, root.rotation]);
    this.renderer.dispose();
  }
}

/** A soft dark patch under the feet, so nobody floats. */
function contactShadow() {
  contactShadow.texture ??= (() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
    const ink = canvas.getContext('2d');
    const glow = ink.createRadialGradient(64, 64, 4, 64, 64, 62);
    glow.addColorStop(0, 'rgba(74,48,28,.42)');
    glow.addColorStop(0.55, 'rgba(74,48,28,.16)');
    glow.addColorStop(1, 'rgba(74,48,28,0)');
    ink.fillStyle = glow;
    ink.fillRect(0, 0, 128, 128);
    return new CanvasTexture(canvas);
  })();
  const group = new Group();
  const patch = new Mesh(new PlaneGeometry(0.78, 0.52), new MeshBasicMaterial({ map: contactShadow.texture, transparent: true, depthWrite: false, toneMapped: false }));
  patch.rotation.x = -Math.PI / 2;
  patch.position.set(0, 0.002, 0.02);
  group.add(patch);
  return group;
}
