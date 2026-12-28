// The character files and the code that moves them, without drawing anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Actor } from '../web/team/actor.js';
import { momentsOf, rewind } from '../web/team/rewind.js';
import { describeScene } from '../web/team/scene.js';
import { buildCase, SAMPLE_INPUTS, SAMPLE_REQUEST } from '../engine/case.js';
import { Desk } from '../server/desk.js';

const TEAM = ['disha', 'daksh', 'sakshi', 'tej', 'dhwani', 'maya', 'samarth', 'dhruv', 'gappu'];

async function load(name) {
  const { buffer, byteOffset, byteLength } = await readFile(new URL(`../web/team/models/${name}.glb`, import.meta.url));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer.slice(byteOffset, byteOffset + byteLength), '');
}
const { animations } = await load('moves');
const actor = async (id, options) => new Actor(id, (await load(id)).scene, animations, options);

test('every character has the face, hands and hair that the code moves', async () => {
  for (const id of TEAM) {
    const { mouth, part } = await actor(id); // fails here if a joint is missing
    assert.deepEqual(['smile', 'open', 'talk', 'oh', 'flat', 'frown', 'smirk'].filter((shape) => !(shape in mouth.morphTargetDictionary)), [], id);
    for (const name of ['gripL', 'gripR', 'tail1', 'tail2']) assert.ok(part(name), `${id} has ${name}`);
  }
});

test('every mood and every expression that a run can reach has a movement and a face', async () => {
  const moods = new Set();
  const faces = new Set();
  const inputs = (change) => ({ request: SAMPLE_REQUEST, inputs: { ...SAMPLE_INPUTS, ...change } });
  for (const start of [(d) => d.startJob(inputs({})), (d) => d.startJob(inputs({ inspectionMissing: true })), ...['impersonation', 'reviews', 'bad-work'].map((id) => (d) => d.startExercise({ id }))]) {
    const desk = new Desk({ tempo: 0 });
    start(desk);
    while (desk.busy) await sleep(1);
    const state = desk.state();
    for (const seq of momentsOf(state)) {
      const then = rewind(state, seq);
      describeScene(then, buildCase()).turns.forEach((_, turn) => {
        const scene = describeScene(then, buildCase(), turn);
        for (const mood of Object.values(scene.moods)) moods.add(mood);
        for (const face of Object.values(scene.faces)) faces.add(face);
      });
    }
  }
  assert.deepEqual(['think', 'count', 'doubt', 'halt', 'caught', 'nod', 'cheer', 'boast', 'sad', 'ask'].filter((mood) => !moods.has(mood) && mood !== 'think'), []);
  assert.ok(faces.has('startle'));
  const daksh = await actor('daksh', { still: true });
  for (const mood of moods) {
    daksh.setMood(mood);
    daksh.update(0);
    assert.equal(daksh.playing, daksh.actions[mood === 'nod' ? 'idle' : mood], mood);
  }
  for (const face of [...faces, null]) {
    daksh.setFace(face);
    daksh.update(0); // fails here if there is no such face
  }
});

test('a surprise and a nod show on the head, and pass', async () => {
  const tej = await actor('tej');
  const pose = () => tej.head.quaternion.x;
  const settle = (seconds) => { for (let k = 0; k < seconds * 30; k += 1) tej.update(1 / 30); };
  settle(2);
  const calm = tej.model.position.y;
  tej.setFace('startle');
  settle(0.1);
  assert.ok(tej.model.position.y > calm, 'a small jump');
  settle(1);
  assert.equal(tej.model.position.y, calm);
  tej.setFace();
  const before = pose();
  tej.setMood('nod');
  settle(0.4);
  assert.ok(pose() > before + 0.05, 'the head goes down');
});

test('impatient people move faster than patient ones', async () => {
  const [tej, samarth] = [await actor('tej'), await actor('samarth')];
  assert.ok(tej.timeTo(2) < samarth.timeTo(2));
});

test('agents walk from place to place, and only jump when movement is switched off', async () => {
  const walker = await actor('disha');
  walker.placeAt(0, 0, 0);
  const arrival = walker.walkTo(2, 0, 0);
  await sleep(250);
  const { x } = walker.root.position;
  assert.ok(x > 0 && x < 2, `on the way at ${x.toFixed(2)}`);
  await arrival;
  assert.equal(walker.root.position.x, 2);

  walker.walkTo(0, 0, 0);
  walker.walkTo(2, 0, 0); // called back before taking a step
  await sleep(250);
  assert.deepEqual([walker.root.position.x, walker.walking], [2, false]);

  const still = await actor('disha', { still: true });
  still.walkTo(2, 0, 0);
  assert.equal(still.root.position.x, 2);
});
