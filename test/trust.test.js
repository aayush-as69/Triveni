import test from 'node:test';
import assert from 'node:assert/strict';
import { Ledger } from '../engine/reputation.js';
import { rankCandidates } from '../engine/discovery.js';
import { canonical } from '../engine/messages.js';
import { claimFor } from '../engine/agents.js';
import { Network } from '../engine/network.js';
import { SAMPLE_REQUEST, buildCase } from '../engine/case.js';

const outcome = (n, result = 'success', extra = {}) => ({ jobId: `J${n}`, assignmentId: 'A1', agentId: 'x', skill: 'receiving', outcome: result, source: 'verified', ...extra });
const candidate = (id, extra = {}) => ({ id, name: id, owner: `owner-${id}`, skills: ['receiving'], tools: ['receipt.read'], available: true, score: 50, successes: 0, failures: 0, ...extra });
const query = { skill: 'receiving', needs: ['receipt.read'], exclude: [], independentFrom: [{ id: 'req', name: 'Req', owner: 'owner-req' }] };

test('score starts at 50, +5 per success, -20 per failure, bounded 0 to 100', () => {
  const ledger = new Ledger();
  assert.equal(ledger.standing('x', 'receiving').score, 50);
  ledger.record(outcome(1));
  assert.equal(ledger.standing('x', 'receiving').score, 55);
  ledger.record(outcome(2, 'failure'));
  assert.equal(ledger.standing('x', 'receiving').score, 35);
  for (let n = 3; n < 40; n += 1) ledger.record(outcome(n));
  assert.equal(ledger.standing('x', 'receiving').score, 100);
  for (let n = 40; n < 80; n += 1) ledger.record(outcome(n, 'failure'));
  assert.equal(ledger.standing('x', 'receiving').score, 0);
});

test('a failure costs the full amount even at the top, and the score recovers from zero', () => {
  const ledger = new Ledger();
  for (let n = 0; n < 14; n += 1) ledger.record(outcome(n));
  assert.equal(ledger.standing('x', 'receiving').score, 100);
  assert.deepEqual(ledger.record(outcome(14, 'failure')), { recorded: true, before: 100, after: 80 });
  for (let n = 15; n < 25; n += 1) ledger.record(outcome(n, 'failure'));
  assert.equal(ledger.record(outcome(25)).after, 5);
});

test('the same work is credited once, but a failure on it always counts', () => {
  const ledger = new Ledger();
  const work = 'the same records';
  assert.equal(ledger.record(outcome(1, 'success', { work })).after, 55);
  assert.deepEqual(ledger.record(outcome(2, 'success', { work })), { recorded: false, before: 55, after: 55 });
  assert.equal(ledger.record(outcome(3, 'success', { work, agentId: 'y' })).after, 55, 'someone else can still earn it');
  assert.equal(ledger.record(outcome(4, 'failure', { work })).after, 35);
  assert.equal(ledger.record(outcome(5, 'failure', { work })).after, 15);
});

test('the same contribution never pays twice, and other skills are untouched', () => {
  const ledger = new Ledger();
  assert.equal(ledger.record(outcome(1)).recorded, true);
  assert.equal(ledger.record(outcome(1)).recorded, false);
  assert.equal(ledger.standing('x', 'receiving').score, 55);
  assert.equal(ledger.standing('x', 'packing').score, 50);
});

test('discovery filters by skill, permission, availability, identity and owner', () => {
  const pool = [
    candidate('ok'), candidate('noskill', { skills: [] }), candidate('notool', { tools: [] }),
    candidate('away', { available: false }), candidate('req'), candidate('sibling', { owner: 'owner-req' }), candidate('failed'),
  ];
  const result = rankCandidates(pool, { ...query, exclude: ['failed'] });
  assert.deepEqual(result.eligibleIds, ['ok']);
  assert.equal(result.excluded.length, 6);
  assert.ok(result.excluded.every((e) => e.reasons.length > 0));
});

test('ranking uses score, then successes, then stable ID', () => {
  const pool = [candidate('c', { score: 60 }), candidate('b', { score: 60, successes: 6 }), candidate('d', { score: 70 }), candidate('a', { score: 60 })];
  assert.deepEqual(rankCandidates(pool, query).eligibleIds, ['d', 'b', 'a', 'c']);
  assert.deepEqual(rankCandidates(pool.toReversed(), query).eligibleIds, ['d', 'b', 'a', 'c']);
  assert.equal(rankCandidates([], query).winnerId, null);
});

test('canonical form ignores key order but not values', () => {
  assert.equal(canonical({ b: 1, a: [{ d: 2, c: 3 }] }), canonical({ a: [{ c: 3, d: 2 }], b: 1 }));
  assert.notEqual(canonical({ a: 1 }), canonical({ a: '1' }));
});

/** A real job held just before Daksh's claim, so message checks run on live state. */
async function heldAtClaim() {
  const network = new Network();
  const job = network.startJob({ request: SAMPLE_REQUEST, records: buildCase(), stepMode: true });
  await new Promise((resolve) => {
    job.onHold = () => (job.pending.message === 'claim' ? resolve() : job.proceed());
  });
  const body = { id: 'T-1', jobId: job.id, assignmentId: 'A1', step: job.step, from: 'daksh', to: 'disha', type: 'claim', payload: claimFor(7, 80_000, ['GR-104', 'QC-104']) };
  return { network, job, body };
}

test('identity is the deciding check: same message, wrong key rejected, right key accepted', async () => {
  const { network, job, body } = await heldAtClaim();
  assert.equal(network.receive(network.registry.signAs('dhruv', body)).code, 'identity_mismatch');
  assert.equal(network.ledger.standing('daksh', 'receiving').score, 70);
  assert.equal(network.receive(network.registry.signAs('daksh', body)).ok, true);
  assert.equal(network.receive(network.registry.signAs('daksh', body)).code, 'duplicate');
  job.stop();
});

test('changing any signed field breaks the message', async () => {
  const { network, job, body } = await heldAtClaim();
  const good = network.registry.signAs('daksh', body);
  const edits = { id: 'T-2', jobId: 'JOB-9', assignmentId: 'A9', step: 99, to: 'sakshi', type: 'decline', payload: claimFor(10, 80_000, []) };
  for (const [field, value] of Object.entries(edits)) {
    assert.equal(network.receive({ ...good, [field]: value }).code, 'identity_mismatch', field);
  }
  assert.equal(network.receive({ ...good, from: 'nobody' }).code, 'unknown_sender');
  job.stop();
});

test('properly signed messages still need the right assignment, party, step and type', async () => {
  const { network, job, body } = await heldAtClaim();
  const as = (id, change) => network.receive(network.registry.signAs(id, { ...body, id: `T-${JSON.stringify(change)}`, ...change })).code;
  assert.equal(as('daksh', { assignmentId: 'A7' }), 'no_assignment');
  assert.equal(as('daksh', { jobId: 'JOB-7' }), 'no_assignment');
  assert.equal(as('dhruv', { from: 'dhruv' }), 'wrong_party');
  assert.equal(as('daksh', { to: 'sakshi' }), 'wrong_party');
  assert.equal(as('daksh', { step: 0 }), 'stale_step');
  assert.equal(as('daksh', { type: 'rating' }), 'not_evidence');
  job.stop();
  assert.equal(as('daksh', { step: job.step, id: 'T-after-stop' }), 'no_assignment');
});

test('an incomplete claim is refused before it is used', async () => {
  const { network, job, body } = await heldAtClaim();
  const good = body.payload;
  const bad = [undefined, {}, { ...good, acceptedUnits: '7' }, { ...good, eligiblePaise: 1.5 }, { ...good, refs: undefined }, { ...good, refs: [1] }];
  for (const [n, payload] of bad.entries()) {
    assert.equal(network.receive(network.registry.signAs('daksh', { ...body, id: `T-bad-${n}`, payload })).code, 'malformed', JSON.stringify(payload));
  }
  assert.equal(job.assignments.get('A1').claim, null);
  assert.equal(network.receive(network.registry.signAs('daksh', body)).ok, true, 'the step was not used up');
  job.stop();
});

test('private keys never reach the export', () => {
  const text = JSON.stringify(new Network());
  assert.ok(!/PRIVATE|privateKey/i.test(text + JSON.stringify(new Network().snapshot())));
});
