import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { conversationOf, describeScene, showTime } from '../web/team/scene.js';
import { momentsOf, rewind } from '../web/team/rewind.js';
import { SPEEDS } from '../web/team/timing.js';
import { spotFor, toScreen, viewFor } from '../web/team/places.js';
import { receivingPolicy } from '../engine/agents.js';
import { whatIf } from '../engine/replay.js';
import { buildCase, rupees, SAMPLE_INPUTS, SAMPLE_REQUEST } from '../engine/case.js';
import { Desk } from '../server/desk.js';

const sample = buildCase(SAMPLE_INPUTS);
const at = (scene) => Object.fromEntries(Object.entries(scene.places).map(([id, place]) => [id, place.at]));

/** Runs something and keeps every scene it goes through, one for each line, and the desk at every pause. */
async function play(start, records = sample) {
  const desk = new Desk({ tempo: 1e-6 });
  const pauses = [];
  const wait = desk.showTime.bind(desk);
  desk.showTime = () => {
    pauses.push(structuredClone(desk.state()));
    return wait();
  };
  start(desk);
  while (desk.busy) await sleep(1);
  await sleep(1);
  const state = desk.state();
  const scenes = momentsOf(state).flatMap((seq) => {
    const then = rewind(state, seq);
    const { turns } = describeScene(then, records);
    return (turns.length ? turns : [null]).map((_, k) => describeScene(then, records, k));
  });
  return { desk, state, pauses, scenes, last: scenes.at(-1), said: conversationOf(state) };
}
const job = (inputs = {}, { off = [], request = SAMPLE_REQUEST } = {}) => (desk) => {
  for (const id of off) desk.setAvailable({ id, available: false });
  desk.startJob({ request, inputs: { ...SAMPLE_INPUTS, ...inputs } });
};
const check = (inputs, options) => play(job(inputs, options));
const attack = (id) => play((desk) => desk.startExercise({ id }));
const lines = ({ said }, by) => said.filter((s) => s.by === by).map((s) => s.en);

// Every kind of case and every voice: what is said has to fit all of them.
const CASES = [
  {}, { deliveredUnits: 9 }, { damagedUnits: 0 }, { deliveredUnits: 10, damagedUnits: 0 }, { deliveredUnits: 6, damagedUnits: 2 }, { deliveredUnits: 1, damagedUnits: 1 }, { damagedUnits: 7 }, { damagedUnits: 8 },
  { deliveredUnits: 0, damagedUnits: 0 }, { deliveredUnits: 12, damagedUnits: 0 }, { damagedUnits: 9 }, { orderedUnits: 1, billedUnits: 1, deliveredUnits: 1, damagedUnits: 0 }, { billedUnits: 9 }, { invoicePricePaise: 90_000 },
  { inspectionMissing: true }, { receiptMissing: true }, { deliveredUnits: null }, { damagedUnits: null }, { orderPricePaise: null },
];
const VOICES = [[], ['daksh', 'sakshi']];
const everyCheck = () => Promise.all(CASES.flatMap((inputs) => VOICES.map(async (off) => ({ inputs, off, ...await check(inputs, { off }) }))));

test('before a check, everyone is on stage and Disha asks about the amount on the page', () => {
  const desk = new Desk({ tempo: 0 });
  const scene = describeScene(desk.state(), buildCase({ ...SAMPLE_INPUTS, billedUnits: 9 }));
  assert.deepEqual(at(scene), { disha: 'left', samarth: 'bench', daksh: 'bench', dhruv: 'bench', sakshi: 'bench', dhwani: 'bench' });
  assert.match(scene.speech.en, /₹7,200/);
  assert.match(scene.title, /₹7,200 billed/);
  assert.deepEqual(scene.goods, { arrived: 8, damaged: 1 });
});

test('an honest check: the paper goes from Disha to Daksh to Sakshi, and everybody is pleased', async () => {
  const run = await check();
  assert.deepEqual(run.scenes.filter((s) => s.handover).map(({ handover: { from, to }, paper }) => [from, to, paper]), [['disha', 'daksh', 'daksh'], ['daksh', 'sakshi', 'sakshi']]);
  assert.deepEqual(at(run.last), { disha: 'left', daksh: 'middle', sakshi: 'right' });
  assert.deepEqual([run.last.title, run.last.moods.daksh, run.last.moods.sakshi], ['Check complete', 'cheer', 'cheer']);
  assert.match(lines(run, 'daksh').join(' '), /only 8 came.* 1 of them is damaged.* That leaves 7/);
  assert.match(lines(run, 'sakshi').join(' '), /your count is right.* 7 are fine/);
  assert.match(run.last.speech.en, /₹5,600.*₹2,400/);
  assert.ok(run.scenes.every((s) => s.moods.sakshi !== 'halt'), 'an honest worker is not interrupted');
});

test('bad work: Sakshi raises her hand and steps in, Tej is startled, then embarrassed, and Daksh takes his place', async () => {
  const run = await attack('bad-work');
  assert.match(lines(run, 'tej').join(' '), /All 10 are fine\. ₹8,000/, 'he claims what he really claimed');
  const interrupted = run.scenes.find((s) => s.moods.sakshi === 'halt');
  assert.deepEqual([interrupted.speech.by, interrupted.faces.tej, interrupted.step.sakshi < 0], ['sakshi', 'startle', true]);
  const [asks, shows] = run.scenes.filter((s) => s.title === 'Count mismatch');
  assert.match(asks.speech.en, /only 8 came, how can 10 be fine/);
  assert.match(shows.speech.en, /1 of them is damaged\. That leaves 7/);
  assert.deepEqual([asks.moods.sakshi, shows.moods.tej, at(shows).tej], ['doubt', 'caught', 'middle'], 'he hears the verdict before he steps back');
  assert.deepEqual(at(run.last), { disha: 'left', tej: 'behind', daksh: 'middle', sakshi: 'right' });
  assert.deepEqual([run.last.moods.tej, run.last.moods.daksh], ['sad', 'cheer']);
  assert.equal(run.last.captions.find((c) => c.id === 'tej').note, '₹8,000 rejected');
  assert.match(run.last.speech.en, /₹2,400 too much/);
});

test('impersonation: Maya waits in the background, tries once, is found out by her signature and leaves', async () => {
  const { scenes, last } = await attack('impersonation');
  const where = scenes.map((s) => at(s).maya ?? 'gone').filter((place, k, all) => place !== all[k - 1]);
  assert.deepEqual(where, ['bench', 'behind', 'guest', 'gone']);
  const talk = scenes.filter((s) => at(s).maya === 'guest');
  assert.deepEqual(talk.map((s) => [s.speech.by, s.caught, s.moods.maya]), [['maya', false, 'boast'], ['disha', false, undefined], ['disha', true, 'caught'], ['disha', true, 'sad']]);
  assert.deepEqual(talk.map((s) => s.title), ['Is that really Daksh?', 'Is that really Daksh?', 'That is not Daksh', 'That is not Daksh']);
  assert.equal(talk[2].captions.find((c) => c.id === 'maya').note, 'Wrong signature');
  assert.equal(last.title, 'Check complete');
});

test('fake reviews: each refused rating is counted, and nobody else is dragged in', async () => {
  const { scenes, last } = await attack('reviews');
  assert.deepEqual([...new Set(scenes.map((s) => s.stars.refused))], [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(at(last), { disha: 'left', gappu: 'middle' });
  assert.deepEqual([last.title, last.goods, last.moods.gappu], ['All five ratings refused', null, 'sad']);
});

test('fake reviews: if one ever got through, the stage would not claim that all five were refused', async () => {
  const { state } = await attack('reviews');
  const refused = state.events.filter((e) => e.refused);
  const scene = describeScene({ ...state, events: state.events.filter((e) => e !== refused[4]) }, sample);
  assert.deepEqual([scene.title, scene.stars.refused, scene.moods.gappu, scene.speech], ['4 of 5 ratings refused', 4, 'boast', null]);
});

test('work given back for want of a reviewer does not blame the records', async () => {
  const givenBack = async (inputs, ...off) => {
    const { scenes } = await check(inputs, { off });
    return scenes.findLast((s) => s.focus === 'daksh' && s.moods.daksh === 'doubt');
  };
  const alone = await givenBack({}, 'sakshi');
  assert.equal(alone.title, 'Nobody independent can check it');
  assert.doesNotMatch(alone.speech.en, /record/);
  const wrong = await givenBack({ deliveredUnits: 12, damagedUnits: 0 });
  assert.equal(wrong.title, 'The records do not add up');
  assert.match(wrong.speech.en, /records/);
  assert.equal((await givenBack({ inspectionMissing: true })).title, 'A record is missing');
});

test('Disha only says that she looks at the bill when she really opens it', async () => {
  const opens = async (request) => lines(await check({}, { request }), 'disha').some((line) => /look at the bill|open the order/.test(line));
  assert.equal(await opens(SAMPLE_REQUEST), true);
  assert.equal(await opens('Please open the order for INV-104'), true);
  assert.equal(await opens('Please do not check INV-104 yet'), false);
  assert.equal(await opens('What is the weather like'), false);
  const { last } = await check({}, { request: 'Please open the order for INV-104' });
  assert.equal(last.title, 'Order and invoice read');
});

test('after a test, the next job passes over whoever cheated, who stands with the other candidates', async () => {
  for (const [id, cheat] of [['impersonation', 'maya'], ['reviews', 'gappu'], ['bad-work', 'tej']]) {
    const { desk } = await attack(id);
    desk.startNextJob();
    while (desk.busy) await sleep(1);
    const state = desk.state();
    const seen = momentsOf(state).map((seq) => describeScene(rewind(state, seq), sample).places[cheat]?.at);
    assert.ok(seen.every((place) => place === 'bench' || place === undefined), `${id}: ${seen}`);
    assert.deepEqual(at(describeScene(state, sample)), { disha: 'left', daksh: 'middle', sakshi: 'right' }, id);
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

/** Every number and amount in a text has to come from these records or from a claim that was made. */
function assertFacts(text, { records: { order, invoice, receipt, inspection }, assignments, outcome }, label) {
  const claims = assignments.map((a) => a.claim).filter(Boolean);
  const counts = [order.units, invoice.units, receipt?.deliveredUnits, inspection?.damagedUnits, receipt && inspection && receipt.deliveredUnits - inspection.damagedUnits, ...claims.map((c) => c.acceptedUnits)];
  const { eligiblePaise, heldPaise } = outcome?.recommendation ?? {};
  const money = [invoice.units * invoice.unitPricePaise, order.unitPricePaise, invoice.unitPricePaise, eligiblePaise, heldPaise, ...claims.flatMap((c) => [c.eligiblePaise, c.eligiblePaise - eligiblePaise])].filter(Number.isInteger).map(rupees);
  for (const amount of text.match(/₹[\d,.]*\d/g) ?? []) assert.ok(money.includes(amount), `${amount} in "${text}" for ${label}`);
  for (const n of text.replace(/₹[\d,.]*\d/g, '').match(/\d+/g) ?? []) assert.ok(counts.includes(Number(n)), `${n} in "${text}" for ${label}`);
}

test('nobody ever says a number that is not in the evidence, whatever the case and whoever speaks', async () => {
  const runs = [...await everyCheck(), await attack('bad-work'), await attack('impersonation')];
  for (const { inputs, off, state, said } of runs) {
    assert.ok(said.length > 0);
    for (const { hi, en } of said) {
      for (const text of [hi, en]) assertFacts(text, state.job, `${JSON.stringify(inputs)} without ${off}`);
      assert.match(hi, /[\u0900-\u097f]/);
      assert.doesNotMatch(`${hi} ${en}`, /undefined|null|NaN|\[object/);
      assert.doesNotMatch(en, /[\u0900-\u097f]/);
      assert.ok(hi.length <= 72 && en.length <= 80, `short enough for a bubble: ${en}`);
    }
  }
  for (const { hi, en } of (await attack('reviews')).said) assert.doesNotMatch(hi + en, /\d/);
});

test('other wrong claims are questioned in words that fit them, and work that is given back is forgiven', async () => {
  const claiming = (claim) => async (o) => {
    const action = receivingPolicy(o);
    return action.message === 'claim' ? { ...action, payload: { ...action.payload, ...claim } } : action;
  };
  const wrong = async (claim) => {
    const run = await play((desk) => {
      desk.own.policies = { daksh: claiming(claim) };
      desk.startJob({ request: SAMPLE_REQUEST });
    });
    for (const { hi, en } of run.said) for (const text of [hi, en]) assertFacts(text, run.state.job, JSON.stringify(claim));
    return run;
  };
  const careless = await wrong({ acceptedUnits: 8, eligiblePaise: 640_000 });
  assert.match(lines(careless, 'sakshi').join(' '), /One minute, Daksh….* 8 came, but 1 of them is damaged\. That leaves 7, not 8\./);
  assert.match(careless.last.speech.en, /₹800 too much/);
  const timid = await wrong({ acceptedUnits: 6, eligiblePaise: 480_000 });
  assert.match(lines(timid, 'sakshi').join(' '), /Why 6\? 7 are fine\./);
  assert.match(timid.last.speech.en, /We can pay ₹5,600/, 'nothing too much was asked for');
  const greedy = await wrong({ eligiblePaise: 700_000 });
  assert.match(lines(greedy, 'sakshi').join(' '), /The count is right, but the claim does not match/);
  const unable = await wrong({ refs: 'none' }); // a claim that cannot even be sent
  assert.match(lines(unable, 'disha').join(' '), /Never mind, Daksh\. Dhruv, will you take it this time\?/);
});

test('the same facts sound different from somebody else', async () => {
  const usual = await check();
  const others = await check({}, { off: ['daksh', 'sakshi'] });
  assert.deepEqual(at(others.last), { disha: 'left', dhruv: 'middle', dhwani: 'right' });
  const own = lines(usual, 'daksh');
  assert.ok(lines(others, 'dhruv').every((line) => !own.includes(line)));
  assert.ok(lines(others, 'dhruv').join('').length < own.join('').length, 'Dhruv is the quiet one');
  const barred = await check({}, { off: ['daksh', 'dhruv'] });
  assert.match(lines(barred, 'samarth').join(), /not allowed to open the inspection/, 'Samarth says why he cannot help');
});

test('Hindi verbs agree with whoever is asked', async () => {
  assert.ok((await check()).said.some(({ hi }) => hi === 'दक्ष, ज़रा मदद करोगे?'), 'Daksh is a man');
  const { desk } = await attack('impersonation'); // the only network with a woman among the workers
  for (const id of ['daksh', 'dhruv']) desk.network.registry.setAvailable(id, false);
  desk.startNextJob();
  while (desk.busy) await sleep(1);
  assert.ok(conversationOf(desk.state()).some(({ hi }) => hi === 'माया, ज़रा मदद करोगी?'));
});

test('everybody has time to read: longer lines stay longer, and findings longest', async () => {
  const runs = [...await everyCheck(), ...await Promise.all(['bad-work', 'impersonation', 'reviews'].map(attack))];
  for (const { state } of runs) {
    for (const seq of momentsOf(state)) {
      const then = rewind(state, seq);
      const { turns } = describeScene(then, sample);
      for (const { hi, en, time } of turns) {
        const letters = Math.max(hi.length, en.length);
        assert.ok(time >= 1500 && time <= 4600, `${time} ms for "${en}"`);
        assert.ok(letters / (time / 1000) <= 22, `${Math.round(letters / (time / 1000))} letters a second for "${en}"`);
      }
      assert.ok(showTime(then) >= turns.reduce((sum, { time }) => sum + time, 0), 'the run waits for all of it');
    }
  }
  const pause = (run, words) => run.said.length && momentsOf(run.state).flatMap((seq) => describeScene(rewind(run.state, seq), sample).turns).find(({ en }) => en.startsWith(words)).time;
  assert.ok(pause(runs.at(-3), 'One minute, Tej') >= 2100 && pause(runs.at(-2), 'Daksh? Wait') >= 2100, 'a silence before bad news');
  const [first] = describeScene(rewind(runs.at(-3).state, momentsOf(runs.at(-3).state).at(-1)), sample).turns;
  assert.ok(first.time >= 2000, 'an ordinary line');
});

test('the run waits exactly as long as the lines need, at every speed', async () => {
  const desk = new Desk();
  desk.startJob({ request: SAMPLE_REQUEST, stepMode: true });
  desk.stop();
  const needed = showTime(desk.state());
  assert.ok(needed >= 1500);
  for (const [speed, factor] of Object.entries(SPEEDS)) {
    desk.setSpeed({ speed });
    assert.ok(Math.abs(desk.showTime() - (needed + 200) * factor) < 1, speed);
  }
});

test('a replay shows exactly what was shown live, scores and all', async () => {
  const runs = await Promise.all([check(), check({ deliveredUnits: 12, damagedUnits: 0 }), check({}, { off: ['daksh', 'sakshi'] }), check({}, { request: 'Please open the order for INV-104' }), ...['bad-work', 'impersonation', 'reviews'].map(attack)]);
  for (const { state, pauses } of runs) {
    const moments = momentsOf(state);
    assert.ok(pauses.length >= moments.length - 1, 'every moment but the last is followed by a pause');
    for (const live of pauses) {
      const seq = live.events.at(-1).seq;
      assert.ok(moments.includes(seq));
      assert.deepEqual(describeScene(rewind(state, seq), sample), describeScene(live, sample), `event ${seq}`);
    }
    assert.equal(rewind(state, moments.at(-1)), state, 'the last moment is the present');
  }
});

test('each line has the same key in the conversation as on stage', async () => {
  for (const run of [await check(), await attack('bad-work'), await attack('reviews')]) {
    const onStage = run.scenes.filter((s) => s.turns.length > 0).map((s) => s.speech.key);
    assert.deepEqual(run.said.map((s) => s.key), onStage);
  }
});

test('a replay of a second job leaves the first one out', async () => {
  const { desk } = await check();
  desk.startJob({ request: SAMPLE_REQUEST, inputs: { ...SAMPLE_INPUTS, deliveredUnits: 9 } });
  while (desk.busy) await sleep(1);
  const state = desk.state();
  const [first] = momentsOf(state);
  assert.equal(state.events.find((e) => e.seq === first).action, 'Job started');
  assert.match(conversationOf(state).map((s) => s.en).join(' '), /only 9 came/);
  assert.doesNotMatch(conversationOf(state).map((s) => s.en).join(' '), /only 8 came/);
  const { standing } = rewind(state, first).agents.find((a) => a.id === 'daksh');
  assert.equal(standing.receiving.score, 75, 'the score he had when the second job began');
});

test('an agent that needs approval turns to the person and asks', async () => {
  const desk = new Desk({ tempo: 0 });
  desk.startJob({ request: SAMPLE_REQUEST, stepMode: true });
  const asked = [];
  while (desk.busy) {
    const { pending } = desk.network.job;
    if (pending) {
      const scene = describeScene(desk.state(), sample);
      asked.push([scene.title, scene.focus, scene.moods[scene.focus], scene.looks[scene.focus], scene.speech.en]);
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

test('a job that cannot be finished ends without anybody celebrating, and Stop makes everyone look up', async () => {
  const review = await check({ inspectionMissing: true });
  assert.equal(review.last.title, 'Needs your review');
  assert.ok(!Object.values(review.last.moods).includes('cheer'));
  const desk = new Desk({ tempo: 0.05 });
  desk.startExercise({ id: 'bad-work' });
  while (desk.network.events.length < 12) await sleep(1);
  desk.stop();
  const stopped = describeScene(desk.state(), sample);
  assert.equal(stopped.title, 'Stopped');
  assert.ok(Object.keys(stopped.places).length >= 3);
  for (const id of Object.keys(stopped.places)) assert.equal(stopped.looks[id], 'viewer', id);
});

test('what if a failure cost something else: the same ranking rule answers, and nothing real changes', async () => {
  const { state: { job: { replay } } } = await attack('bad-work');
  const frozen = JSON.stringify(replay);
  assert.deepEqual([0, 5, 10, 11, 20, 40].map((n) => whatIf(replay, n).winnerId), ['tej', 'tej', 'tej', 'daksh', 'daksh', 'daksh']);
  assert.deepEqual(whatIf(replay, 20).candidates, replay.after.candidates, 'the real penalty gives the real result');
  assert.equal(JSON.stringify(replay), frozen);
});
