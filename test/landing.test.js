// The landing page explains one decision. Every number on it must be the engine's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { whatIf } from '../engine/replay.js';
import { Desk } from '../server/desk.js';
import { records, replay, result } from '../web/landing/sample.js';

const finished = async (desk) => {
  while (desk.busy) await new Promise((resolve) => setTimeout(resolve, 1));
  return desk.state();
};
const table = ({ winnerId, eligibleIds, candidates }) => ({ winnerId, order: eligibleIds.map((id) => [id, candidates.find((c) => c.id === id).score]) });

test('the sample decision on the landing page is the one a real check gives', async () => {
  const desk = new Desk({ tempo: 0 });
  desk.startJob({ request: desk.state().defaults.request });
  const { job } = await finished(desk);
  assert.deepEqual(job.records, records);
  assert.deepEqual(job.outcome.recommendation, result);
});

test('the rankings on the landing page are those of a real Bad work, at every penalty', async () => {
  const desk = new Desk({ tempo: 0 });
  desk.startExercise({ id: 'bad-work' });
  const real = (await finished(desk)).job.replay;
  assert.deepEqual([replay.before, replay.after].map(table), [real.before, real.after].map(table));
  assert.deepEqual([replay.cause.agentId, replay.cause.claimedUnits, replay.cause.before, replay.cause.after], [real.cause.agentId, real.cause.claim.acceptedUnits, real.cause.before, real.cause.after]);
  for (let penalty = 0; penalty <= 40; penalty += 1) assert.deepEqual(table(whatIf(replay, penalty)), table(whatIf(real, penalty)), `penalty ${penalty}`);
});
