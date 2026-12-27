import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { describeNetwork } from '../web/network.js';
import { Desk } from '../server/desk.js';
import { SAMPLE_REQUEST } from '../engine/case.js';

const settled = async (desk) => {
  while (desk.busy) await sleep(1);
  return describeNetwork(desk.state());
};
const attack = (id) => {
  const desk = new Desk({ pace: 0 });
  desk.startExercise({ id });
  return settled(desk);
};
const brief = (agent) => agent && [agent.name, agent.note, agent.change];

test('an untouched network shows candidates and nobody chosen', () => {
  const { lanes, refused, handover } = describeNetwork(new Desk({ pace: 0 }).state());
  assert.deepEqual(lanes.map((l) => l.chosen?.name ?? null), ['Scout', null, null]);
  assert.deepEqual(lanes[1].others.map((a) => [a.name, a.score, a.note]), [['Gantry', 75, ''], ['Dock', 70, ''], ['Pier', 65, '']]);
  assert.deepEqual([refused, handover], [[], null]);
});

test('bad work: the rejected claim, the replacement and every score change are visible', async () => {
  const [, receiving, review] = (await attack('bad-work')).lanes;
  assert.deepEqual(receiving.failed.map(brief), [['Swift', '₹8,000 rejected', -20]]);
  assert.deepEqual(brief(receiving.chosen), ['Dock', 'Took over', 5]);
  assert.deepEqual(brief(review.chosen), ['Proof', 'Verified', 10]);
  assert.deepEqual(receiving.others.map(brief), [['Gantry', 'No permission', 0], ['Pier', 'Eligible', 0]]);
});

test('refused messages appear without blaming the agent they named', async () => {
  const forged = await attack('impersonation');
  assert.deepEqual(forged.refused.map(({ name, type, as }) => [name, type, as]), [['Unverified sender', 'claim', 'Dock']]);
  assert.deepEqual(brief(forged.lanes[1].chosen), ['Dock', 'Verified', 5]);
  assert.deepEqual(brief(forged.lanes[1].others.find((a) => a.id === 'mirage')), ['Mirage', 'Eligible', 0]);
  assert.deepEqual((await attack('reviews')).refused.map((r) => r.name), ['Fan 1', 'Fan 2', 'Fan 3', 'Fan 4', 'Fan 5']);
});

test('while a job runs, the picture shows whose turn it is and what is waiting', async () => {
  const desk = new Desk({ pace: 0 });
  desk.startJob({ request: SAMPLE_REQUEST, stepMode: true });
  const waiting = async (message) => {
    while (desk.network.job.pending?.message !== message) await sleep(1);
    return describeNetwork(desk.state());
  };
  const first = await waiting('assign');
  assert.equal(first.lanes[0].chosen.working, true);
  assert.deepEqual([first.handover.from, first.handover.to, first.handover.waiting], ['scout', 'dock', true]);
  desk.proceed({ pendingId: desk.network.job.pending.id });
  const second = await waiting('claim');
  assert.deepEqual([second.lanes[0].chosen.working, second.lanes[1].chosen.note], [false, 'Waiting for you']);
  desk.stop();
  const stopped = describeNetwork(desk.state());
  assert.equal(stopped.handover, null);
  assert.ok(stopped.lanes.every((lane) => !lane.chosen?.working));

  desk.pace = 5;
  desk.reset();
  desk.startJob({ request: SAMPLE_REQUEST });
  assert.equal(describeNetwork(desk.state()).lanes[0].chosen.note, 'Working now');
  desk.stop();
});
