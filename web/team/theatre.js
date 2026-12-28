// The 3D stage. It is told who stands where, in what mood and who has the paper,
// and it makes that true with walking, turning and handing over. It never decides
// what happens: every change comes from describeScene(), which reads engine events.
import {
  CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  NeutralToneMapping, NoColorSpace, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, ShadowMaterial, TextureLoader, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gsap } from 'gsap/gsap-core.js'; // without its part for web pages, which is not needed here
import { Actor } from './actor.js';
import { EYE, spotFor, standing, toScreen, viewFor } from './places.js';
import { firstLevel, Governor, IDLE_FPS, isPicture, QUALITY } from './quality.js';

const MODELS = import.meta.glob('./models/*.glb', { query: '?url', import: 'default', eager: true });
const FABRICS = import.meta.glob('./fabric/*.png', { query: '?url', import: 'default', eager: true });

// How each kind of surface takes the light. `map` is a fabric texture, and `soft` holds
// the fine details that only the highest quality shows.
const SURFACES = {
  skin: { roughness: 0.62, soft: { sheen: 0.35, sheenRoughness: 0.5, sheenColor: '#ff9a76' } },
  hair: { roughness: 0.62, soft: { sheen: 0.25, sheenRoughness: 0.4, sheenColor: '#c9a28c' } },
  knit: { roughness: 0.95, map: 'knit', depth: 0.85, soft: { sheen: 0.6, sheenRoughness: 0.8 } },
  rib: { roughness: 0.95, map: 'knit', depth: 0.6, soft: { sheen: 0.5, sheenRoughness: 0.8 } },
  cloth: { roughness: 0.92, map: 'weave', depth: 0.5, soft: { sheen: 0.4, sheenRoughness: 0.8 } },
  denim: { roughness: 0.92, map: 'weave', depth: 0.9 },
  leather: { roughness: 0.62 },
  metal: { roughness: 0.30, metalness: 0.75 },
  eye: { roughness: 0.10, soft: { clearcoat: 0.6, clearcoatRoughness: 0.08 } },
  mouth: { roughness: 0.55 },
  paper: { roughness: 0.85 },
  broken: { roughness: 0.8, color: '#e09a2c', painted: false },
  glass: { roughness: 0.05, see: { transparent: true, opacity: 0.13, depthWrite: false } },
};

// Which hand holds the paper in each mood. In the others the hands are busy.
const PAPER_HAND = { read: 'R', give: 'R', talk: 'R', ask: 'R', idle: 'R', nod: 'R', take: 'L', me: 'L' };
const AFTER_CHANGE = 1500; // how long a change on stage keeps the drawing at full speed

export class Theatre {
  /** `onMove` is called when somebody has moved, `onArrive` when a character has loaded, `onLevel` when Auto changes the quality. */
  constructor(canvas, { still = false, quality = 'auto', onMove, onArrive, onLevel } = {}) {
    Object.assign(this, { still, onMove, onArrive, onLevel });
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(20, 1, 1, 30);
    this.aim = { x: 0 };
    this.actors = new Map();
    this.props = {};
    this.meshes = [];
    this.surfaces = {};
    this.queue = []; // characters still to be loaded, the most urgent first
    this.absent = new Set(); // could not be loaded, so they stay still pictures
    this.team = null;
    this.running = false;
    this.livelyUntil = 0;
    this.due = 0;
    this.drawnAt = null;
    this.recent = []; // when the latest pictures were drawn
    this.quality = quality;
    this.governor = new Governor(firstLevel({ cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, still }));
    this.level = quality === 'auto' ? this.governor.level : quality;
    this.light();
  }

  light() {
    this.sky = new HemisphereLight('#fff4e6', '#d9b08a', 1.25);
    const key = new DirectionalLight('#fff0dc', 2.1);
    key.position.set(-2.6, 4.6, 4.2);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 2.6, bottom: -2.6, near: 1, far: 14 });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.018;
    const rim = new DirectionalLight('#ffd9b0', 1.5);
    rim.position.set(3.4, 3.2, -4);
    const fill = new DirectionalLight('#dfe9ff', 0.55);
    fill.position.set(4, 1.6, 4);
    this.scene.add(this.sky, key, rim, fill);
    this.sun = key;

    const floor = new Mesh(new PlaneGeometry(14, 6), new ShadowMaterial({ opacity: 0.13, color: '#5a3b22' }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.floor = floor;
  }

  /** Gets the stage ready with these characters. The others can follow while it is running. */
  async open(ids) {
    const files = ['moves', 'props', ...ids].map((name) => this.fetchModel(name));
    const [[moves, props, ...models]] = await Promise.all([Promise.all(files), QUALITY[this.level].cloth !== 'plain' && this.loadFabrics()]);
    if (this.closed) return;
    this.moves = moves.animations;
    for (const name of ['invoice', 'clipboard', 'pencil', 'crate']) this.props[name] = this.dress(props.scene.getObjectByName(name));
    this.props.crate.visible = false;
    this.scene.add(this.props.crate);
    this.units = Array.from({ length: 10 }, (_, k) => this.props.crate.getObjectByName(`unit${k + 1}`));
    ids.forEach((id, k) => this.add(id, models[k]));
    await this.setLevel(this.level);
  }

  fetchModel(name) {
    return this.loader.loadAsync(MODELS[`./models/${name}.glb`]);
  }

  add(id, model) {
    if (this.closed) return;
    const actor = new Actor(id, this.dress(model.scene), this.moves, { still: this.still });
    actor.root.add(contactShadow());
    this.actors.set(id, actor);
    this.scene.add(actor.root);
    if (this.team?.places[id]) this.show(this.team, { arrived: id }); // somebody was already expected
    this.onArrive?.(id);
  }

  /** Loads whoever is needed and not here yet, one after another, these first. */
  expect(ids) {
    this.queue = [...new Set([...ids, ...this.queue])].filter((id) => !this.actors.has(id) && !this.absent.has(id) && id !== this.coming);
    if (!this.coming) this.fetchAll();
  }

  async fetchAll() {
    while (this.queue.length && !this.closed) {
      this.coming = this.queue.shift();
      try {
        this.add(this.coming, await this.fetchModel(this.coming));
      } catch (error) {
        console.info(`${this.coming} stays a still picture:`, error.message);
        this.absent.add(this.coming);
      }
    }
    this.coming = null;
  }

  /** Marks what a model is made of, and dresses it for the current quality. */
  dress(model) {
    model.traverse((node) => {
      if (!node.isMesh) return;
      const { name } = node.material;
      node.userData.surface = name;
      node.castShadow = !['glass', 'glint'].includes(name);
      node.receiveShadow = !['glass', 'eye', 'glint'].includes(name);
      node.frustumCulled = false; // skinned poses reach outside the resting bounds
      node.material = this.surface(name);
      this.meshes.push(node);
    });
    return model;
  }

  /** The material for a kind of surface at the current quality. Everybody shares it. */
  surface(name) {
    const { cloth } = QUALITY[this.level];
    const made = this.surfaces[cloth] ??= {};
    return made[name] ??= makeSurface(name, cloth, this.fabric);
  }

  /** The person's choice. Auto goes on from what is on screen. */
  choose(quality) {
    this.quality = quality;
    if (quality === 'auto') this.governor = new Governor(this.level);
    else this.setLevel(quality);
  }

  /** Prepares everything a level needs, then changes to it at once. */
  async setLevel(level) {
    this.wanted = level;
    const { pixels, shadow, cloth } = QUALITY[level];
    if (cloth !== 'plain' && !this.fabric) await this.loadFabrics();
    if (this.closed || this.wanted !== level) return; // changed again in the meantime
    this.level = level;
    if (cloth !== 'plain') this.room ??= this.lightRoom();
    this.scene.environment = cloth === 'plain' ? null : this.room;
    this.scene.environmentIntensity = 0.42;
    this.sky.intensity = cloth === 'plain' ? 2.3 : 1.25; // makes up for the light of the room
    this.sun.castShadow = this.floor.visible = Boolean(shadow);
    if (shadow) {
      this.sun.shadow.mapSize.set(...shadow);
      this.sun.shadow.radius = shadow[0] / 290;
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    for (const mesh of this.meshes) mesh.material = this.surface(mesh.userData.surface);
    this.preparing = true; // the picture waits, and the page does not, where the browser can do both
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) await this.renderer.compileAsync(this.scene, this.camera);
    if (this.closed || this.wanted !== level) return;
    this.preparing = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixels)); // empties the picture, so the next one is due at once
    this.changed = true;
    this.drawnAt = null;
    if (this.team) this.show(this.team, { again: true }); // who is a still picture may have changed
    this.onLevel?.(level);
  }

  /** The weave of wool and denim. If it cannot be loaded, clothes are simply smooth. */
  async loadFabrics() {
    const textures = new TextureLoader();
    const load = async ([path, url]) => {
      const texture = await textures.loadAsync(url).catch(() => null);
      return [path.match(/(\w+)\.png$/)[1], texture && Object.assign(texture, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, colorSpace: NoColorSpace })];
    };
    this.fabric = Object.fromEntries(await Promise.all(Object.entries(FABRICS).map(load)));
  }

  /** Soft light from all sides, as in a room. */
  lightRoom() {
    const pmrem = new PMREMGenerator(this.renderer);
    const { texture } = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    return texture;
  }

  resize(width, height) {
    this.view = viewFor(width, height);
    this.changed = true;
    this.renderer.setSize(width, height, false);
    Object.assign(this.camera, { aspect: width / height, fov: MathUtils.radToDeg(2 * Math.atan(this.view.tall / 2 / EYE.distance)) });
    this.camera.updateProjectionMatrix();
    if (this.team) this.show(this.team, { jump: true });
  }

  /**
   * Makes the stage match the team: who is where, their mood, who speaks and who holds
   * the paper. With `jump` nobody walks. `arrived` has only just loaded.
   */
  show(team, { jump = !this.running || document.hidden, again = false, arrived } = {}) { // nobody walks while nobody can see it
    const { places, moods, faces, looks, facing, step, paper, handover, goods, focus, speech, caught } = team;
    const seen = JSON.stringify([places, moods, faces, looks, facing, step, paper, handover, goods, focus, speech?.key, caught]);
    if (seen === this.seen && !jump && !again && !arrived) return; // something else on the page changed
    this.seen = seen;
    this.changed = true;
    this.livelyUntil = performance.now() + AFTER_CHANGE;
    const before = this.team;
    this.team = team;
    const passers = (again || arrived) && this.handing?.isActive() ? [handover.from, handover.to] : []; // a handover under way goes on
    if (passers.length === 0) {
      this.handing?.progress(1);
      this.handing = null;
    }
    const { spread } = this.view;
    this.spots = Object.fromEntries(Object.entries(places).map(([id, place]) => [id, spotFor(place, spread)]));
    const inThree = (id) => this.actors.has(id) && places[id] && !isPicture(this.level, places[id].at);
    const passing = !jump && !this.still && !arrived && handover && handover.key !== before?.handover?.key && inThree(handover.from) && inThree(handover.to);

    for (const [id, actor] of this.actors) {
      if (passers.includes(id)) continue;
      const place = this.spots[id];
      if (!place || !inThree(id)) {
        this.leave(actor, jump || Boolean(place)); // a still picture takes over at once
        continue;
      }
      const turned = facing[id] ?? place.facing;
      actor.setMood(moods[id] ?? 'idle');
      actor.setFace(faces[id]);
      if (jump) actor.placeAt(place.x, place.z, turned);
      else if (!actor.on) {
        const was = before?.places[id];
        const from = id === arrived || !before ? place : was ? spotFor(was, spread) : { x: Math.sign(place.x || 1) * (spread + 2.4), z: place.z - 0.4, facing: turned }; // new people come in from the side
        actor.placeAt(from.x, from.z, from.facing);
      }
      actor.on = true;
      actor.leaving = false;
      if (!jump && !(passing && [handover.from, handover.to].includes(id))) actor.walkTo(place.x + (step[id] ?? 0), place.z, turned);
      actor.lookAt(this.pointFor(looks[id]));
    }

    this.showGoods(goods);
    if (passing) this.handOver(handover);
    else if (passers.length === 0) this.givePaperTo(paper);
    const writer = this.actors.get(Object.keys(moods).find((id) => moods[id] === 'write'));
    this.props.clipboard.visible = this.props.pencil.visible = Boolean(writer?.on);
    writer?.hold(this.props.clipboard, 'L');
    writer?.hold(this.props.pencil, 'R');
    if (speech && speech.key !== before?.speech?.key) this.actors.get(speech.by)?.speak(Math.min((speech.time / 1000) * 0.6, 2.4));
    const disguise = this.actors.get('maya')?.part('disguise');
    if (disguise) disguise.visible = !caught;
    this.frame(jump);
  }

  /** Who or what a character looks at: another character, the viewer, or the goods. */
  pointFor(target) {
    if (target === 'viewer') return new Vector3(this.aim.x * 0.4, 1.1, EYE.distance);
    if (target === 'goods') return new Vector3(0, 0.5, 0.36);
    const spot = this.spots[target];
    return spot ? new Vector3(spot.x, 1.15, spot.z) : null;
  }

  /** Walks off by the nearer side, behind everybody else. */
  leave(actor, atOnce) {
    if (!actor.on || (actor.leaving && !atOnce)) return;
    if (atOnce || this.still) {
      actor.on = false;
      return;
    }
    const side = actor.root.position.x < -0.4 ? -1 : 1;
    actor.leaving = true;
    actor.setMood('idle');
    actor.setFace();
    actor.walkTo(side * (this.view.spread + 2.6), -1.3, side * 70).then(() => {
      if (actor.leaving) actor.on = false;
    });
  }

  givePaperTo(id) {
    const { invoice } = this.props;
    const hand = PAPER_HAND[this.team.moods[id] ?? 'idle'];
    const holder = this.actors.get(id);
    invoice.visible = Boolean(holder?.on && hand);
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
        if (!node.isMesh) return;
        node.userData.surface = broken ? 'broken' : 'paper';
        node.material = this.surface(node.userData.surface);
      });
    });
  }

  /** The camera leans towards the action; on a narrow screen it follows one character. */
  frame(jump) {
    const { focus, handover, step } = this.team;
    let x = ((this.spots[focus]?.x ?? 0) + (step[focus] ?? 0)) * (this.view.alone ? 1 : 0.05);
    if (this.view.alone && handover && !this.still) { // both people in the picture
      const [from, to] = [this.spots[handover.from].x, this.spots[handover.to].x];
      x = to - Math.sign(to - from) * 0.40;
    }
    this.aimAt = x;
    if (jump || this.still) {
      gsap.killTweensOf(this.aim);
      this.aim.x = x;
    } else gsap.to(this.aim, { x, duration: 0.9, ease: 'power2.inOut', overwrite: true });
  }

  /** Where somebody's head and feet are on the canvas, in pixels. Used to place text beside them. */
  screenSpot(id) {
    const actor = this.actors.get(id);
    if (actor?.on) {
      const { x, z } = actor.root.position;
      return { head: toScreen(actor.headTop(), this.view, this.aim.x), feet: toScreen({ x, y: 0, z }, this.view, this.aim.x) };
    }
    const spot = this.spots?.[id];
    return spot ? standing(spot, this.view, this.aim.x) : null;
  }

  /** Where somebody will be on the canvas once all walking is done. */
  goalSpot(id) {
    const spot = this.spots?.[id];
    return spot ? standing({ x: spot.x + (this.team.step[id] ?? 0), z: spot.z }, this.view, this.aimAt) : null;
  }

  start() {
    this.running = true;
    this.livelyUntil = performance.now() + AFTER_CHANGE;
    this.warm = performance.now() + 1500; // the first drawings are always slow
    this.last = null;
    this.renderer.setAnimationLoop((now) => this.tick(now));
  }

  /** Called as often as the screen refreshes. Draws when the next picture is due. */
  tick(now) {
    if (this.drawnAt !== null) this.watch(now - this.drawnAt, now);
    this.drawnAt = null;
    if (this.preparing || (this.still && !this.changed)) return; // nothing is ready, or nothing moves
    if (now < this.due - 1.5 && !this.changed) return;
    this.due = Math.max(this.due + 1000 / this.pace(now), now);
    const passed = this.last === null ? 0 : (now - this.last) / 1000;
    this.last = now;
    const moving = this.moving();
    this.update(Math.min(passed, 0.1));
    this.draw();
    if (moving || this.moved || this.changed) this.onMove?.(); // names and words stay where they are otherwise
    this.moved = moving;
    this.changed = false;
    this.drawnAt = now;
    this.recent = [...this.recent.filter((then) => now - then < 1000), now];
  }

  /** Pictures a second: the full number while somebody moves or speaks, few while nobody does. */
  pace(now) {
    const { fps } = QUALITY[this.level];
    return this.lively(now) ? fps : Math.min(fps, IDLE_FPS);
  }

  lively(now) {
    return now < this.livelyUntil || this.moving() || [...this.actors.values()].some((actor) => actor.on && actor.talking);
  }

  moving() {
    return Boolean(this.handing?.isActive()) || gsap.isTweening(this.aim) || [...this.actors.values()].some((actor) => actor.on && actor.moving);
  }

  /** Auto: the quality follows what this computer can do. As a last resort, poses without movement. */
  watch(time, now) {
    if (this.quality !== 'auto' || this.still || now < this.warm) return;
    const level = this.governor.judge(time, { quiet: !this.lively(now) });
    if (level === 'poses') {
      this.still = true;
      for (const actor of this.actors.values()) actor.still = true;
      this.show(this.team, { jump: true });
    } else if (level) this.setLevel(level);
  }

  pause() {
    this.running = false;
    this.drawnAt = null;
    this.renderer.setAnimationLoop(null);
  }

  update(seconds) {
    const calm = QUALITY[this.level].others === 'calm';
    const half = this.view.tall * (this.view.width / this.view.height) / 2 + 0.7;
    this.turn = !this.turn;
    for (const [id, actor] of this.actors) {
      actor.root.visible = actor.on && Math.abs(actor.root.position.x - this.aim.x) < half; // on a phone most people are out of the picture
      actor.waited = (actor.waited ?? 0) + seconds;
      if (!actor.root.visible) continue;
      const background = ['bench', 'behind'].includes(this.team.places[id]?.at) && !actor.moving && !actor.talking;
      if (calm && background && this.turn && !this.still) continue; // every second picture will do
      actor.update(Math.min(actor.waited, 0.1));
      actor.waited = 0;
    }
  }

  draw() {
    this.camera.position.set(this.aim.x, EYE.height, EYE.distance);
    this.camera.lookAt(this.aim.x, this.view.middle, 0);
    this.renderer.render(this.scene, this.camera);
  }

  /** What is on screen now, for the settings. */
  report() {
    return { level: this.level, fps: this.recent.filter((then) => performance.now() - then < 1000).length, idle: !this.lively(performance.now()), still: this.still };
  }

  close() {
    this.closed = true;
    this.pause();
    this.handing?.kill();
    gsap.killTweensOf(this.aim);
    for (const { root } of this.actors.values()) gsap.killTweensOf([root.position, root.rotation]);
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // gives the memory back at once
  }
}

/** Simple, woven or soft: the same surface with more or less detail. */
function makeSurface(name, cloth, fabric) {
  if (name === 'glint') return new MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  const { map, depth, soft, see, color, painted = true, ...rest } = SURFACES[name];
  const common = { vertexColors: painted, ...see, ...(color && { color: new Color(color) }) };
  if (cloth === 'plain') return new MeshLambertMaterial(common);
  const material = cloth === 'soft' && soft ? new MeshPhysicalMaterial({ ...common, ...rest, ...soft }) : new MeshStandardMaterial({ ...common, ...rest });
  if (map && fabric[map]) {
    material.normalMap = fabric[map];
    material.normalScale.setScalar(depth);
  }
  return material;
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
