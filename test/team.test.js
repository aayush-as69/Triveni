// The character files and the code that moves them, without drawing anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Actor } from '../web/team/actor.js';
import { steadilySlow } from '../web/team/pace.js';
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

test('every mood that a run can reach has a movement and a face', async () => {
  const moods = new Set();
  const see = (desk) => Object.values(describeScene(desk.state(), buildCase(SAMPLE_INPUTS)).moods).forEach((mood) => moods.add(mood));
  for (const start of [(d) => d.startJob({ request: SAMPLE_REQUEST }), (d) => d.startJob({ request: SAMPLE_REQUEST, inputs: { ...SAMPLE_INPUTS, inspectionMissing: true } }), ...['impersonation', 'reviews', 'bad-work'].map((id) => (d) => d.startExercise({ id }))]) {
    const desk = new Desk({ pace: 2 });
    start(desk);
    for (; desk.busy; await sleep(1)) see(desk);
    see(desk);
  }
  assert.ok(moods.size >= 10, [...moods].join(' '));
  const daksh = await actor('daksh', { still: true });
  for (const mood of moods) {
    daksh.setMood(mood);
    daksh.update(0);
    assert.equal(daksh.playing, daksh.actions[mood], mood);
  }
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

test('the picture is simplified for a slow computer, but not after a hidden tab', () => {
  const pictures = (n, seconds) => Array(n).fill(seconds);
  assert.equal(steadilySlow([]), 0);
  assert.equal(steadilySlow(pictures(10, 0.06)), 0, 'not for long enough yet');
  assert.equal(steadilySlow(pictures(20, 0.06)), 0.06);
  assert.equal(steadilySlow(pictures(4, 0.5)), 0.5, 'two pictures a second is noticed at once');
  assert.equal(steadilySlow([90, 0.06, 0.06, 0.06]), 0, 'a tab hidden for 90 seconds');
  assert.equal(steadilySlow([...pictures(20, 0.06), 90]), 0.06, 'on a slow computer as well, it counts as one picture');
});
