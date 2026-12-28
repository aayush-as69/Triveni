import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { describeScene } from '../web/team/scene.js';
import { spotFor, toScreen, viewFor } from '../web/team/places.js';
import { whatIf } from '../engine/replay.js';
import { buildCase, rupees, SAMPLE_INPUTS, SAMPLE_REQUEST } from '../engine/case.js';
import { Desk } from '../server/desk.js';

const sample = buildCase(SAMPLE_INPUTS);
const at = (scene) => Object.fromEntries(Object.entries(scene.places).map(([id, place]) => [id, place.at]));

/** Every scene a run goes through, one per event. */
async function play(start, records = sample) {
  const desk = new Desk({ pace: 1 });
  const scenes = [];
  start(desk);
  const { network } = desk;
  const emit = network.emit.bind(network);
  network.emit = (event) => {
    const entry = emit(event);
    if (event.kind !== 'score') queueMicrotask(() => scenes.push(describeScene(desk.state(), records)));
    return entry;
  };
  while (desk.busy) await sleep(1);
  await sleep(1);
  scenes.push(describeScene(desk.state(), records));
  return { desk, scenes, last: scenes.at(-1) };
}
const check = (inputs = {}, options = {}) => play((desk) => desk.startJob({ request: SAMPLE_REQUEST, inputs: { ...SAMPLE_INPUTS, ...inputs }, ...options }));
const attack = (id) => play((desk) => desk.startExercise({ id }));
const words = (scenes) => scenes.flatMap((s) => s.speech);
const said = (scenes, by) => [...new Set(words(scenes).filter((s) => s.by === by).map((s) => s.en))];

test('before a check, everyone is on stage and Disha asks about the amount on the page', () => {
  const desk = new Desk({ pace: 0 });
  const scene = describeScene(desk.state(), buildCase({ ...SAMPLE_INPUTS, billedUnits: 9 }));
  assert.deepEqual(at(scene), { disha: 'left', samarth: 'bench', daksh: 'bench', dhruv: 'bench', sakshi: 'bench', dhwani: 'bench' });
  assert.match(scene.speech[0].en, /₹7,200/);
  assert.match(scene.title, /₹7,200 billed/);
  assert.deepEqual(scene.goods, { arrived: 8, damaged: 1 });
});

test('an honest check: the paper goes from Disha to Daksh to Sakshi, and everybody is pleased', async () => {
  const { scenes, last } = await check();
  assert.deepEqual(scenes.filter((s) => s.handover).map(({ handover: { from, to }, paper }) => [from, to, paper]), [['disha', 'daksh', 'daksh'], ['daksh', 'sakshi', 'sakshi']]);
  assert.deepEqual(at(last), { disha: 'left', daksh: 'middle', sakshi: 'right' });
  assert.deepEqual([last.title, last.moods.daksh, last.moods.sakshi], ['Check complete', 'cheer', 'cheer']);
  assert.ok(said(scenes, 'daksh').includes('Hey! Only 8 of 10 arrived.'));
  assert.ok(said(scenes, 'sakshi').includes('I checked the originals. 7 units are usable.'));
  assert.match(last.speech[0].en, /₹5,600 can be paid\. Hold ₹2,400\./);
});

test('bad work: Sakshi interrupts, Tej steps back and Daksh takes his place', async () => {
  const { scenes, last } = await attack('bad-work');
  assert.ok(said(scenes, 'tej').includes('All 10 are perfect! ₹8,000!'), 'he claims what he really claimed');
  const mismatch = scenes.find((s) => s.title === 'Count mismatch');
  assert.deepEqual([mismatch.moods.sakshi, mismatch.moods.tej, at(mismatch).tej], ['halt', 'sad', 'behind']);
  assert.match(mismatch.speech[0].en, /^Wait! 8 arrived, 1 of them damaged\. That is 7, not 10!$/);
  assert.deepEqual(at(last), { disha: 'left', tej: 'behind', daksh: 'middle', sakshi: 'right' });
  assert.deepEqual([last.moods.tej, last.moods.daksh], ['sad', 'cheer']);
  assert.equal(last.captions.find((c) => c.id === 'tej').note, '₹8,000 rejected');
});

test('impersonation: Maya waits in the background, tries once, is refused and leaves', async () => {
  const { scenes, last } = await attack('impersonation');
  const where = scenes.map((s) => at(s).maya ?? 'gone').filter((place, k, all) => place !== all[k - 1]);
  assert.deepEqual(where, ['bench', 'behind', 'guest', 'gone']);
  const caught = scenes.find((s) => s.caught);
  assert.deepEqual([caught.moods.maya, caught.moods.disha, at(caught).daksh], ['sad', 'halt', 'middle']);
  assert.deepEqual(caught.speech.map((s) => s.by), ['maya', 'disha']);
  assert.equal(caught.captions.find((c) => c.id === 'maya').note, 'Wrong signature');
  assert.equal(last.title, 'Check complete');
});

test('fake reviews: each refused rating is counted, and nobody else is dragged in', async () => {
  const { scenes, last } = await attack('reviews');
  assert.deepEqual(scenes.slice(0, 5).map((s) => s.stars.refused), [1, 2, 3, 4, 5]);
  assert.deepEqual(at(last), { disha: 'left', gappu: 'middle' });
  assert.deepEqual([last.title, last.goods], ['All five ratings refused', null]);
});

test('fake reviews: if one ever got through, the stage would not claim that all five were refused', async () => {
  const { desk } = await attack('reviews');
  const state = desk.state();
  const refused = state.events.filter((e) => e.refused);
  const scene = describeScene({ ...state, events: state.events.filter((e) => e !== refused[4]) }, sample);
  assert.deepEqual([scene.title, scene.stars.refused, scene.moods.gappu], ['4 of 5 ratings refused', 4, 'boast']);
});

test('work given back for want of a reviewer does not blame the records', async () => {
  const givenBack = async (inputs, ...off) => {
    const { scenes } = await play((desk) => {
      for (const id of off) desk.setAvailable({ id, available: false });
      desk.startJob({ request: SAMPLE_REQUEST, inputs: { ...SAMPLE_INPUTS, ...inputs } });
    });
    const scene = scenes.findLast((s) => s.focus === 'daksh' && s.moods.daksh === 'doubt');
    return [scene.title, scene.speech[0].en];
  };
  assert.deepEqual(await givenBack({}, 'sakshi'), ['Nobody independent can check it', 'Without an independent check, this count is not confirmed.']);
  assert.deepEqual(await givenBack({ deliveredUnits: 12, damagedUnits: 0 }), ['The records do not add up', 'These records do not add up.']);
  assert.equal((await givenBack({ inspectionMissing: true }))[0], 'A record is missing');
});

test('asking only to see the records ends with Disha having read two of them', async () => {
  const { last } = await play((desk) => desk.startJob({ request: 'Please open the order for INV-104' }));
  assert.deepEqual([last.title, last.speech[0].en], ['Order and invoice read', 'I have read the order and the bill. See below.']);
});

test('after a test, the next job passes over whoever cheated, who stands with the other candidates', async () => {
  for (const [id, cheat] of [['impersonation', 'maya'], ['reviews', 'gappu'], ['bad-work', 'tej']]) {
    const { desk } = await attack(id);
    desk.startNextJob();
    const seen = [];
    while (desk.busy) {
      seen.push(describeScene(desk.state(), sample).places[cheat]?.at);
      await sleep(1);
    }
    assert.ok(seen.every((place) => place === 'bench' || place === undefined), `${id}: ${seen}`);
    assert.deepEqual(at(describeScene(desk.state(), sample)), { disha: 'left', daksh: 'middle', sakshi: 'right' }, id);
  }
});

test('nobody ever stands inside somebody else, on a laptop, a tablet or a phone', async () => {
  const runs = [await check(), await attack('impersonation'), await attack('reviews'), await attack('bad-work')];
  const stages = [[1336, 508], [1302, 410], [960, 400], [704, 540], [358, 514]].map(([width, height]) => viewFor(width, height));
  assert.deepEqual(stages.map((view) => view.alone), [false, false, false, false, true]);
  for (const { places, title } of runs.flatMap((r) => r.scenes)) {
    for (const { spread } of stages) {
      const spots = Object.entries(places).map(([id, place]) => ({ id, ...spotFor(place, spread) }));
      for (const [k, a] of spots.entries()) {
        for (const b of spots.slice(k + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.45, `${a.id} and ${b.id} during "${title}"`);
      }
    }
  }
});

test('a place on the floor lands where the camera would draw it', () => {
  const view = viewFor(1310, 524); // 200 pixels for one unit
  const centre = toScreen({ x: 0, y: view.middle, z: 0 }, view);
  assert.deepEqual([centre.x, Math.round(centre.y)], [655, 262]);
  assert.ok(Math.abs(toScreen({ x: 1, y: view.middle, z: 0 }, view).x - 855) < 2);
  const [near, far] = [0, -1].map((z) => toScreen({ x: 1, y: 0, z }, view));
  assert.ok(far.y < near.y && far.x < near.x && far.scale < near.scale, 'further back is higher up and smaller');
});

test('nobody ever says a number that is not in the evidence, in either language', async () => {
  const cases = [{}, { deliveredUnits: 9 }, { deliveredUnits: 10, damagedUnits: 0 }, { deliveredUnits: 6, damagedUnits: 2 }, { deliveredUnits: 12, damagedUnits: 0 }, { inspectionMissing: true }, { receiptMissing: true }, { deliveredUnits: null }, { invoicePricePaise: 90_000 }];
  for (const change of cases) {
    const { desk, scenes } = await check(change);
    const { records, assignments, outcome } = desk.state().job;
    const { order, invoice, receipt, inspection } = records;
    const claims = assignments.map((a) => a.claim).filter(Boolean);
    const counts = [order.units, invoice.units, receipt?.deliveredUnits, inspection?.damagedUnits, receipt && inspection && receipt.deliveredUnits - inspection.damagedUnits, ...claims.map((c) => c.acceptedUnits)];
    const money = [invoice.units * invoice.unitPricePaise, ...claims.map((c) => c.eligiblePaise), outcome.recommendation?.eligiblePaise, outcome.recommendation?.heldPaise].filter(Number.isInteger).map(rupees);
    for (const { hi, en } of words(scenes)) {
      for (const text of [hi, en]) {
        const amounts = text.match(/₹[\d,.]*\d/g) ?? [];
        const numbers = (text.replace(/₹[\d,.]*\d/g, '').match(/\d+/g) ?? []).map(Number);
        for (const amount of amounts) assert.ok(money.includes(amount), `${amount} in "${text}" for ${JSON.stringify(change)}`);
        for (const n of numbers) assert.ok(counts.includes(n), `${n} in "${text}" for ${JSON.stringify(change)}`);
      }
      assert.match(hi, /[\u0900-\u097f]/);
      assert.doesNotMatch(en, /[\u0900-\u097f]/);
      assert.ok(hi.length <= 72 && en.length <= 80, `short enough for a bubble: ${en}`);
    }
  }
});

test('Hindi verbs agree with whoever is speaking', async () => {
  const usual = words((await check()).scenes).map((s) => s.hi).join(' ');
  assert.match(usual, /हाँ, अभी देखता हूँ.*मूल रिकॉर्ड देखती हूँ/s, 'Daksh is a man, Sakshi a woman');
  const others = await play((desk) => {
    for (const id of ['daksh', 'sakshi']) desk.setAvailable({ id, available: false });
    desk.startJob({ request: SAMPLE_REQUEST });
  });
  assert.deepEqual(at(others.last), { disha: 'left', dhruv: 'middle', dhwani: 'right' });
  assert.match(words(others.scenes).map((s) => s.hi).join(' '), /ध्रुव इस काम के लिए सही रहेगा/);
});

test('an agent that needs approval turns to the person and asks', async () => {
  const desk = new Desk({ pace: 0 });
  desk.startJob({ request: SAMPLE_REQUEST, stepMode: true });
  const asked = [];
  while (desk.busy) {
    const { pending } = desk.network.job;
    if (pending) {
      const scene = describeScene(desk.state(), sample);
      asked.push([scene.title, scene.focus, scene.moods[scene.focus], scene.looks[scene.focus], scene.speech[0].en]);
      desk.proceed({ pendingId: pending.id });
    }
    await sleep(1);
  }
  assert.deepEqual(asked, [
    ['Hand off to Daksh?', 'disha', 'ask', 'viewer', 'Shall I give this to Daksh?'],
    ['Send the claim to Disha?', 'daksh', 'ask', 'viewer', 'Shall I report 7 usable units?'],
    ['Hand off to Sakshi?', 'daksh', 'ask', 'viewer', 'Shall I ask Sakshi to check it?'],
    ['Send the verdict to Disha?', 'sakshi', 'ask', 'viewer', 'Shall I give my verdict?'],
  ]);
});

test('a job that cannot be finished, or is stopped, ends without anybody celebrating', async () => {
  const review = await check({ inspectionMissing: true });
  assert.equal(review.last.title, 'Needs your review');
  assert.ok(!Object.values(review.last.moods).includes('cheer'));
  const desk = new Desk({ pace: 50 });
  desk.startJob({ request: SAMPLE_REQUEST });
  desk.stop();
  const stopped = describeScene(desk.state(), sample);
  assert.deepEqual([stopped.title, stopped.speech[0].en], ['Stopped', 'All right, everyone has stopped.']);
});

test('what if a failure cost something else: the same ranking rule answers, and nothing real changes', async () => {
  const { desk } = await attack('bad-work');
  const { replay } = desk.state().job;
  const frozen = JSON.stringify(replay);
  assert.deepEqual([0, 5, 10, 11, 20, 40].map((n) => whatIf(replay, n).winnerId), ['tej', 'tej', 'tej', 'daksh', 'daksh', 'daksh']);
  assert.deepEqual(whatIf(replay, 20).candidates, replay.after.candidates, 'the real penalty gives the real result');
  assert.equal(JSON.stringify(replay), frozen);
});
