import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareScenario, SCENARIOS } from '../engine/scenarios.js';
import { readFile, readdir } from 'node:fs/promises';

const run = async (id) => {
  const { network, run: go } = prepareScenario(id);
  return { network, report: await go() };
};

for (const id of Object.keys(SCENARIOS)) {
  test(`${id}: every published check passes`, async () => {
    const { report } = await run(id);
    assert.deepEqual(report.checks.filter((c) => !c.pass), []);
    assert.ok(report.checks.length >= 4);
  });
}

test('impersonation is logged without blaming a registered agent', async () => {
  const { network } = await run('impersonation');
  const event = network.events.find((e) => e.kind === 'rejected');
  assert.equal(event.code, 'identity_mismatch');
  assert.equal(event.actorId, null);
});

test('fake reviews: five rejected events, no job, no score events', async () => {
  const { network, report } = await run('reviews');
  assert.equal(network.events.filter((e) => e.kind === 'rejected').length, 5);
  assert.equal(network.events.filter((e) => e.kind === 'score').length, 0);
  assert.equal(report.jobState, 'no job needed');
});

test('bad work: replay changes only reputation and touches nothing', async () => {
  const { network } = await run('bad-work');
  const { replay } = network.job;
  const before = JSON.stringify(network.snapshot());
  assert.deepEqual([replay.before.winnerId, replay.after.winnerId], ['swift', 'dock']);
  assert.deepEqual(replay.before.query, replay.after.query);
  const facts = ({ id, name, owner, skills, tools, available }) => ({ id, name, owner, skills, tools, available });
  assert.deepEqual(replay.before.candidates.map(facts), replay.after.candidates.map(facts));
  assert.deepEqual(replay.after.candidates.filter((c, i) => c.score !== replay.before.candidates[i].score).map((c) => c.id), ['swift']);
  assert.deepEqual([replay.recovery.agentId, replay.recovery.before, replay.recovery.after], ['dock', 70, 75]);
  assert.throws(() => { replay.after.winnerId = 'swift'; }, TypeError);
  assert.equal(JSON.stringify(network.snapshot()), before);
});

test('bad work changes what happens on the next real job', async () => {
  const { network } = await run('bad-work');
  const job = await network.startJob({ request: 'Check invoice INV-104 against what the warehouse actually received.', records: network.job.records }).done;
  assert.equal(job.assignments.get('A1').assigneeId, 'dock');
});

test('the bad-work report describes what was measured under either penalty', async () => {
  const effect = async (failure) => (await prepareScenario('bad-work', { rules: { failure } }).run()).effect;
  assert.match(await effect(20), /Swift loses 20 and is now at 60\..*a fresh job would go to Dock\./);
  assert.match(await effect(5), /Swift loses 5 and is now at 75\..*a fresh job would go to Swift\./);
});

test('at a penalty of 5, Swift even wins the next real job on a tie', async () => {
  const { network, run: go } = prepareScenario('bad-work', { rules: { failure: 5 } });
  await go();
  const job = await network.startJob({ request: 'Check invoice INV-104 against what the warehouse actually received.', records: network.job.records }).done;
  assert.equal(job.assignments.get('A1').assigneeId, 'swift');
});

test('the decision engine does not know the exercises exist', async () => {
  const folder = new URL('../engine/', import.meta.url);
  for (const file of (await readdir(folder)).filter((f) => f !== 'scenarios.js')) {
    assert.doesNotMatch(await readFile(new URL(file, folder), 'utf8'), /mirage|puff|swift|fan-|bad-work|impersonation/i, file);
  }
});
