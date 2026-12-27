import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { Network } from '../engine/network.js';
import { SAMPLE_REQUEST, buildCase } from '../engine/case.js';
import { POLICIES, claimFor, receivingPolicy, reviewerPolicy, seedHistory } from '../engine/agents.js';
import { callTool } from '../engine/sources.js';

const start = (network, inputs, options) => network.startJob({ request: SAMPLE_REQUEST, records: buildCase(inputs), ...options });
const runCase = (network, inputs, options) => start(network, inputs, options).done;
const score = (network, id, skill = 'receiving') => network.ledger.standing(id, skill).score;
const verifiedEntries = (network) => network.ledger.entries().filter((e) => e.source === 'verified').length;
const overclaim = (o) => {
  const action = receivingPolicy(o);
  return action.message === 'claim' ? { ...action, payload: claimFor(10, 80_000, action.payload.refs) } : action;
};

test('clean job: three agents, chosen by discovery, reach the right split', async () => {
  const network = new Network();
  const job = await runCase(network);
  assert.equal(job.state, 'completed');
  assert.equal(job.outcome.recommendation.eligiblePaise, 560_000);
  assert.deepEqual([...job.assignments.values()].map((a) => a.assigneeId), ['dock', 'proof']);
  assert.deepEqual(network.selections.map((s) => s.winnerId), ['dock', 'proof']);
});

test('the answer follows the records', async () => {
  const job = await runCase(new Network(), { deliveredUnits: 9, damagedUnits: 1 });
  assert.deepEqual([job.outcome.recommendation.eligiblePaise, job.outcome.recommendation.heldPaise], [640_000, 160_000]);
  const full = await runCase(new Network(), { deliveredUnits: 10, damagedUnits: 0 });
  assert.equal(full.outcome.recommendation.heldPaise, 0);
});

test('missing, impossible or conflicting records stop for review and cost nobody', async () => {
  for (const inputs of [{ inspectionMissing: true }, { receiptMissing: true }, { deliveredUnits: 12 }, { billedUnits: 11 }, { damagedUnits: null }]) {
    const network = new Network();
    const job = await runCase(network, inputs);
    assert.equal(job.state, 'needs_review', JSON.stringify(inputs));
    assert.equal(job.outcome.recommendation, null);
    assert.ok(job.outcome.reason);
    assert.equal(verifiedEntries(network), 0);
  }
});

test('requests: unknown text, no invoice, wrong invoice and lookup', async () => {
  const ask = async (request) => (await new Network().startJob({ request, records: buildCase() }).done).state;
  assert.equal(await ask('Order lunch for the team'), 'needs_context');
  assert.equal(await ask('Check the invoice against the delivery'), 'needs_context');
  assert.equal(await ask('Verify the INV-999 amount against the delivery'), 'needs_context');
  assert.equal(await ask('Please open the order for INV-104'), 'answered');
});

test('changed availability changes the partner without code changes', async () => {
  const network = new Network();
  network.registry.setAvailable('dock', false);
  const job = await runCase(network);
  assert.equal(network.selections[0].winnerId, 'pier');
  assert.equal(job.state, 'completed');
});

test('no independent reviewer is a safe, visible stop', async () => {
  const network = new Network();
  network.registry.setAvailable('proof', false);
  const job = await runCase(network);
  assert.equal(job.state, 'needs_review');
  assert.match(job.outcome.reason, /independent reviewer/);
  const review = network.selections.at(-1);
  assert.deepEqual(review.excluded.find((e) => e.id === 'echo').reasons, ['Same owner as Dock']);
  assert.equal(score(network, 'dock'), 70);
});

test('nobody to do the work is also a safe stop', async () => {
  const network = new Network();
  network.registry.setAvailable('dock', false);
  network.registry.setAvailable('pier', false);
  assert.equal((await runCase(network)).state, 'needs_review');
});

test('permission is enforced again at the tool call', async () => {
  const network = new Network({ policies: { dock: (o) => (o.sent.includes('accept') && !o.error ? { type: 'tool', tool: 'invoice.read', why: 'snoop' } : receivingPolicy(o)) } });
  const job = await runCase(network);
  assert.ok(network.events.some((e) => e.action === 'Action refused' && /not permitted to use invoice.read/.test(e.reason)));
  assert.equal(job.assignments.get('A2').assigneeId, 'pier', 'Dock declined, Pier replaced it');
  assert.equal(job.state, 'completed');
  assert.equal(score(network, 'dock'), 70);
  const outsider = callTool(job, network.registry.get('pier'), 'receipt.read');
  assert.equal(outsider.ok, false, 'no open assignment, no access');
});

test('agents only observe what they were given or read', async () => {
  const seen = [];
  await runCase(new Network({ policies: { dock: (o) => { seen.push(o); return receivingPolicy(o); } } }));
  for (const o of seen) {
    assert.equal(o.request, undefined);
    assert.ok(Object.keys(o.records).every((k) => ['receipt', 'inspection'].includes(k)));
    assert.ok(Object.isFrozen(o.records));
  }
});

test('bad work: one replacement, then a stop when retries run out', async () => {
  const network = new Network({ policies: { dock: overclaim, pier: overclaim } });
  const job = await runCase(network);
  assert.equal(job.state, 'needs_review');
  assert.equal(job.attempts('receiving').length, 2);
  assert.deepEqual([score(network, 'dock'), score(network, 'pier')], [50, 45]);
  assert.equal(score(network, 'dock', 'packing'), 60, 'unrelated skill unchanged');
});

test('a worker cannot approve itself, skip review or pick an ineligible partner', async () => {
  const attempts = {
    selfApprove: (o) => (o.sent.includes('claim') ? { type: 'send', message: 'verdict', to: 'scout', payload: { result: 'supported' }, why: '' } : receivingPolicy(o)),
    finish: () => ({ type: 'finish', state: 'completed', why: '', refs: [] }),
    ownReviewer: (o) => (o.ranking ? { type: 'send', message: 'review_request', to: 'echo', payload: {}, why: '' } : receivingPolicy(o)),
  };
  for (const [name, cheat] of Object.entries(attempts)) {
    const network = new Network({ policies: { dock: (o) => (o.error ? receivingPolicy(o) : cheat(o)) } });
    const job = await runCase(network);
    assert.ok(network.events.some((e) => e.action === 'Action refused' && e.actorId === 'dock'), name);
    assert.equal(score(network, 'dock'), 70, name);
    assert.notEqual(job.assignments.get('A2')?.assigneeId, 'echo');
  }
});

test('Scout cannot issue a recommendation without a verified claim', async () => {
  let tried = false;
  const network = new Network({ policies: { scout: (o) => {
    if (tried) return POLICIES.requester(o);
    tried = true;
    return { type: 'finish', state: 'completed', why: 'trust me', refs: [] };
  } } });
  const job = await runCase(network);
  assert.equal(job.state, 'needs_review');
  assert.equal(job.outcome.recommendation, null);
});

test('a reviewer that waves bad work through is caught by the server check', async () => {
  const lazy = (o) => {
    const action = reviewerPolicy(o);
    return action.message === 'verdict' ? { ...action, payload: { ...action.payload, result: 'supported', reason: 'Looks fine' } } : action;
  };
  const network = new Network({ policies: { dock: overclaim, proof: lazy } });
  const job = await runCase(network);
  assert.equal(job.state, 'needs_review');
  assert.deepEqual([score(network, 'dock'), score(network, 'proof', 'review')], [50, 45]);
});

test('history carries into the next job, and a finished job never pays twice', async () => {
  const network = new Network();
  const first = await runCase(network);
  await runCase(network);
  assert.equal(score(network, 'dock'), 80);
  const entry = network.ledger.entries('dock').find((e) => e.jobId === first.id);
  assert.equal(network.ledger.record(entry).recorded, false);
  assert.equal(score(network, 'dock'), 80);
});

test('stop: nothing changes afterwards, even when an answer arrives late', async () => {
  let answer;
  const asked = new Promise((resolve) => {
    answer = { arrive: null, resolve };
  });
  const slow = (o) => (o.sent.includes('accept') ? new Promise((resolve) => {
    answer.arrive = () => resolve(reviewerPolicy(o));
    answer.resolve();
  }) : reviewerPolicy(o));
  const network = new Network({ policies: { proof: slow } });
  const job = start(network);
  await asked;
  assert.equal(job.stop(), true);
  const frozen = JSON.stringify(network.snapshot());
  answer.arrive();
  await job.done;
  await sleep(5);
  assert.equal(JSON.stringify(network.snapshot()), frozen);
  assert.equal(job.discardedLate, 1);
  assert.equal(job.state, 'stopped');
  assert.equal(job.outcome.recommendation, null);
  assert.equal(job.stop(), false);
});

test('stop works at every held step and commits nothing further', async () => {
  for (const target of ['assign', 'claim', 'review_request', 'verdict']) {
    const network = new Network();
    const job = start(network, {}, { stepMode: true });
    job.onHold = () => (job.pending.message === target ? job.stop() : job.proceed());
    await job.done;
    assert.equal(job.state, 'stopped', target);
    assert.equal(network.events.at(-1).action, 'Stopped the job');
    assert.equal(verifiedEntries(network), 0);
    assert.ok([...job.assignments.values()].every((a) => a.status !== 'open'));
  }
});

test('a new network starts clean and old work cannot leak into it', async () => {
  const old = new Network({ pace: 1 });
  const job = start(old);
  await sleep(4);
  job.stop();
  const fresh = new Network();
  await job.done;
  assert.equal(fresh.events.length, 0);
  assert.equal(score(fresh, 'dock'), 70);
  assert.notEqual(fresh.id, old.id);
  assert.notEqual(fresh.registry.get('dock').fingerprint, old.registry.get('dock').fingerprint);
});

test('only one job at a time', async () => {
  const network = new Network({ pace: 1 });
  const job = start(network);
  assert.throws(() => start(network), /already running/);
  job.stop();
  await job.done;
});

test('a malformed message from an agent ends in review', async () => {
  const job = await runCase(new Network({ policies: { dock: (o) => (o.sent.includes('accept') ? { type: 'send', message: 'claim', to: 'scout', payload: { acceptedUnits: 7 }, why: '' } : receivingPolicy(o)) } }));
  assert.equal(job.state, 'needs_review');
});

test('a crashing or looping agent ends in review, not in a hang', async () => {
  const crash = await runCase(new Network({ policies: { dock: () => { throw new Error('boom'); } } }));
  assert.equal(crash.state, 'needs_review');
  const loop = await runCase(new Network({ policies: { dock: () => ({ type: 'tool', tool: 'receipt.read', why: 'again' }) } }));
  assert.equal(loop.state, 'needs_review');
});

test('failure penalty decides who gets the next job', async () => {
  const swift = { id: 'swift', name: 'Swift', owner: 'Rapid Dock Co', role: 'worker', skills: ['receiving'], tools: ['receipt.read', 'inspection.read'], bio: '' };
  const freshWinner = async (failure) => {
    const network = new Network({ extraProfiles: [swift], extraSeeds: seedHistory('swift', 'receiving', 6), policies: { swift: overclaim }, rules: { failure } });
    const job = await runCase(network);
    assert.equal(job.assignments.get('A3').assigneeId, 'dock', 'the failed worker is always excluded from its own retry');
    return job.replay.after.winnerId;
  };
  assert.equal(await freshWinner(20), 'dock');
  assert.equal(await freshWinner(5), 'swift');
});
