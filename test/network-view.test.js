import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { describeLanes } from '../web/network.js';
import { Desk } from '../server/desk.js';
import { SAMPLE_REQUEST } from '../engine/case.js';

const settled = async (desk) => {
  while (desk.busy) await sleep(1);
  return describeLanes(desk.state());
};
const attack = (id) => {
  const desk = new Desk({ pace: 0 });
  desk.startExercise({ id });
  return settled(desk);
};
const brief = (agent) => agent && [agent.name, agent.note, agent.change];

test('an untouched network shows candidates and nobody chosen', () => {
  const lanes = describeLanes(new Desk({ pace: 0 }).state());
  assert.deepEqual(lanes.map((l) => l.chosen?.name ?? null), ['Disha', null, null]);
  assert.deepEqual(lanes[1].others.map((a) => [a.name, a.score, a.note]), [['Samarth', 75, ''], ['Daksh', 70, ''], ['Dhruv', 65, '']]);
});

test('bad work: the rejected claim, the replacement and every score change are visible', async () => {
  const [, receiving, review] = await attack('bad-work');
  assert.deepEqual(receiving.failed.map(brief), [['Tej', '₹8,000 rejected', -20]]);
  assert.deepEqual(brief(receiving.chosen), ['Daksh', 'Took over', 5]);
  assert.deepEqual(brief(review.chosen), ['Sakshi', 'Verified', 10]);
  assert.deepEqual(receiving.others.map(brief), [['Samarth', 'No permission', 0], ['Dhruv', 'Eligible', 0]]);
});

test('a forged message changes nobody\'s score or place', async () => {
  const [, receiving] = await attack('impersonation');
  assert.deepEqual(brief(receiving.chosen), ['Daksh', 'Verified', 5]);
  assert.deepEqual(brief(receiving.others.find((a) => a.id === 'maya')), ['Maya', 'Eligible', 0]);
});

test('while a job runs, the notes show whose turn it is and who is waiting', async () => {
  const desk = new Desk({ pace: 0 });
  desk.startJob({ request: SAMPLE_REQUEST, stepMode: true });
  const waiting = async (message) => {
    while (desk.network.job.pending?.message !== message) await sleep(1);
    return describeLanes(desk.state()).map((lane) => lane.chosen?.note ?? null);
  };
  assert.deepEqual(await waiting('assign'), ['Waiting for you', null, null]);
  desk.proceed({ pendingId: desk.network.job.pending.id });
  assert.deepEqual(await waiting('claim'), ['', 'Waiting for you', null]);
  desk.stop();
  assert.ok(describeLanes(desk.state()).every((lane) => !/Waiting|Working/.test(lane.chosen?.note ?? '')));

  desk.pace = 5;
  desk.reset();
  desk.startJob({ request: SAMPLE_REQUEST });
  assert.equal(describeLanes(desk.state())[0].chosen.note, 'Working now');
  desk.stop();
});
