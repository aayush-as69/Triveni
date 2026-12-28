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
  assert.deepEqual([...job.assignments.values()].map((a) => a.assigneeId), ['daksh', 'sakshi']);
  assert.deepEqual(network.selections.map((s) => s.winnerId), ['daksh', 'sakshi']);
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

test('a request that names two invoices is a question, and naming one twice is not', async () => {
  const ask = async (request) => (await new Network().startJob({ request, records: buildCase() }).done).state;
  assert.equal(await ask('Check invoices INV-104 and INV-205 against the delivery'), 'needs_context');
  assert.equal(await ask('Check invoices INV-205 and INV-104 against the delivery'), 'needs_context');
  assert.equal(await ask('Check invoice INV-104 against the delivery. INV-104 is urgent.'), 'completed');
});

test('a job remembers which records were really opened, and not only which exist', async () => {
  const opened = async (request, inputs, off = []) => {
    const network = new Network();
    for (const id of off) network.registry.setAvailable(id, false);
    return (await network.startJob({ request, records: buildCase(inputs) }).done).view().opened;
  };
  const all = ['order', 'invoice', 'receipt', 'inspection'];
  assert.deepEqual(await opened(SAMPLE_REQUEST), all);
  assert.deepEqual(await opened(SAMPLE_REQUEST, { inspectionMissing: true }), all, 'somebody looked for the missing one');
  assert.deepEqual(await opened('Please open the order for INV-104'), ['order', 'invoice']);
  assert.deepEqual(await opened(SAMPLE_REQUEST, {}, ['daksh', 'dhruv']), ['order', 'invoice']);
  assert.deepEqual(await opened('Order lunch for the team'), []);
});

test('work that is given back says why, in a form the page can use', async () => {
  const reasonFor = async (inputs, off = []) => {
    const network = new Network();
    for (const id of off) network.registry.setAvailable(id, false);
    await runCase(network, inputs);
    return network.events.find((e) => e.message?.type === 'decline')?.code;
  };
  assert.equal(await reasonFor({}, ['sakshi']), 'no_reviewer');
  assert.equal(await reasonFor({ deliveredUnits: 12, damagedUnits: 0 }), 'inconsistent_records');
});

test('a pause that breaks ends the job instead of leaving it hanging', async () => {
  const network = new Network({ showTime: () => 1 });
  const job = start(network);
  network.rush = { signal: 'broken' }; // the timer refuses this
  await job.done;
  assert.deepEqual([job.active, job.state, job.outcome.recommendation], [false, 'needs_review', null]);
  assert.equal(verifiedEntries(network), 0);
});

test('an exercise that breaks while it holds a message ends the job instead of the server', async (t) => {
  const terminal = t.mock.method(console, 'error', () => {});
  const network = new Network();
  const job = network.startJob({ request: SAMPLE_REQUEST, records: buildCase(), stepMode: true });
  job.onHold = async () => { throw new Error('a mistake in the exercise'); };
  await job.done;
  assert.deepEqual([job.state, job.pending, job.outcome.recommendation], ['needs_review', null, null]);
  assert.equal(terminal.mock.callCount(), 1);
});

test('turning Sakshi off stops the job, turning Daksh off as well lets Dhruv and Dhwani finish it', async () => {
  const network = new Network();
  network.registry.setAvailable('sakshi', false);
  assert.equal((await runCase(network)).state, 'needs_review', 'Dhwani shares an owner with Daksh');
  network.registry.setAvailable('daksh', false);
  const job = await runCase(network);
  assert.deepEqual([job.state, ...[...job.assignments.values()].map((a) => a.assigneeId)], ['completed', 'dhruv', 'dhwani']);
});

test('changed availability changes the partner without code changes', async () => {
  const network = new Network();
  network.registry.setAvailable('daksh', false);
  const job = await runCase(network);
  assert.equal(network.selections[0].winnerId, 'dhruv');
  assert.equal(job.state, 'completed');
});

test('no independent reviewer is a safe, visible stop', async () => {
  const network = new Network();
  network.registry.setAvailable('sakshi', false);
  const job = await runCase(network);
  assert.equal(job.state, 'needs_review');
  assert.match(job.outcome.reason, /independent reviewer/);
  const review = network.selections.at(-1);
  assert.deepEqual(review.excluded.find((e) => e.id === 'dhwani').reasons, ['Same owner as Daksh']);
  assert.equal(score(network, 'daksh'), 70);
});

test('nobody to do the work is also a safe stop', async () => {
  const network = new Network();
  network.registry.setAvailable('daksh', false);
  network.registry.setAvailable('dhruv', false);
  assert.equal((await runCase(network)).state, 'needs_review');
});

test('permission is enforced again at the tool call', async () => {
  const network = new Network({ policies: { daksh: (o) => (o.sent.includes('accept') && !o.error ? { type: 'tool', tool: 'invoice.read', why: 'snoop' } : receivingPolicy(o)) } });
  const job = await runCase(network);
  assert.ok(network.events.some((e) => e.action === 'Action refused' && /not permitted to use invoice.read/.test(e.reason)));
  assert.equal(job.assignments.get('A2').assigneeId, 'dhruv', 'Daksh declined, Dhruv replaced it');
  assert.equal(job.state, 'completed');
  assert.equal(score(network, 'daksh'), 70);
  const outsider = callTool(job, network.registry.get('dhruv'), 'receipt.read');
  assert.equal(outsider.ok, false, 'no open assignment, no access');
});

test('agents only observe what they were given or read', async () => {
  const seen = [];
  await runCase(new Network({ policies: { daksh: (o) => { seen.push(o); return receivingPolicy(o); } } }));
  for (const o of seen) {
    assert.equal(o.request, undefined);
    assert.ok(Object.keys(o.records).every((k) => ['receipt', 'inspection'].includes(k)));
    assert.ok(Object.isFrozen(o.records));
  }
});

test('bad work: one replacement, then a stop when retries run out', async () => {
  const network = new Network({ policies: { daksh: overclaim, dhruv: overclaim } });
  const job = await runCase(network);
  assert.equal(job.state, 'needs_review');
  assert.equal(job.attempts('receiving').length, 2);
  assert.deepEqual([score(network, 'daksh'), score(network, 'dhruv')], [50, 45]);
  assert.equal(score(network, 'daksh', 'packing'), 60, 'unrelated skill unchanged');
});

test('a worker cannot approve itself, skip review or pick an ineligible partner', async () => {
  const attempts = {
    selfApprove: (o) => (o.sent.includes('claim') ? { type: 'send', message: 'verdict', to: 'disha', payload: { result: 'supported' }, why: '' } : receivingPolicy(o)),
    finish: () => ({ type: 'finish', state: 'completed', why: '', refs: [] }),
    ownReviewer: (o) => (o.ranking ? { type: 'send', message: 'review_request', to: 'dhwani', payload: {}, why: '' } : receivingPolicy(o)),
  };
  for (const [name, cheat] of Object.entries(attempts)) {
    const network = new Network({ policies: { daksh: (o) => (o.error ? receivingPolicy(o) : cheat(o)) } });
    const job = await runCase(network);
    assert.ok(network.events.some((e) => e.action === 'Action refused' && e.actorId === 'daksh'), name);
    assert.equal(score(network, 'daksh'), 70, name);
    assert.notEqual(job.assignments.get('A2')?.assigneeId, 'dhwani');
  }
});

test('Disha cannot issue a recommendation without a verified claim', async () => {
  let tried = false;
  const network = new Network({ policies: { disha: (o) => {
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
  const network = new Network({ policies: { daksh: overclaim, sakshi: lazy } });
  const job = await runCase(network);
  assert.equal(job.state, 'needs_review');
  assert.deepEqual([score(network, 'daksh'), score(network, 'sakshi', 'review')], [50, 45]);
});

test('new work adds to the history, repeating the same work does not', async () => {
  const network = new Network();
  const first = await runCase(network);
  assert.deepEqual([score(network, 'daksh'), score(network, 'sakshi', 'review')], [75, 70]);

  const repeat = await runCase(network);
  assert.equal(repeat.state, 'completed', 'the answer is still given');
  assert.deepEqual([score(network, 'daksh'), score(network, 'sakshi', 'review')], [75, 70]);
  assert.ok(network.events.some((e) => e.jobId === repeat.id && /already earned its credit/.test(e.reason)));

  await runCase(network, { deliveredUnits: 9 });
  assert.deepEqual([score(network, 'daksh'), score(network, 'sakshi', 'review')], [80, 75]);

  const entry = network.ledger.entries('daksh').find((e) => e.jobId === first.id);
  assert.equal(network.ledger.record(entry).recorded, false);
});

test('a wrong claim on familiar records still costs 20', async () => {
  const network = new Network();
  await runCase(network);
  network.policies.daksh = overclaim;
  await runCase(network);
  assert.equal(score(network, 'daksh'), 55);
});

test('stop: nothing changes afterwards, even when an answer arrives late', async () => {
  let arrive;
  const asked = Promise.withResolvers();
  const slow = (o) => (o.sent.includes('accept') ? new Promise((resolve) => {
    arrive = () => resolve(reviewerPolicy(o));
    asked.resolve();
  }) : reviewerPolicy(o));
  const network = new Network({ policies: { sakshi: slow } });
  const job = start(network);
  await asked.promise;
  assert.equal(job.stop(), true);
  const frozen = JSON.stringify(network.snapshot());
  await job.done; // Stop does not wait for the agent
  arrive();
  await sleep(5);
  assert.equal(JSON.stringify(network.snapshot()), frozen);
  assert.equal(job.state, 'stopped');
  assert.equal(job.outcome.recommendation, null);
  assert.equal(job.stop(), false);
});

test('stop wins even when the answer lands at the same instant', async () => {
  let arrive;
  const asked = Promise.withResolvers();
  const network = new Network({ policies: { sakshi: (o) => new Promise((resolve) => {
    arrive = () => resolve(reviewerPolicy(o));
    asked.resolve();
  }) } });
  const job = start(network);
  await asked.promise;
  arrive();
  job.stop();
  const frozen = JSON.stringify(network.snapshot());
  await job.done;
  assert.equal(JSON.stringify(network.snapshot()), frozen);
});

test('an agent that never answers cannot hold the job, with or without Stop', async () => {
  const silent = { daksh: () => new Promise(() => {}) };
  const timedOut = await runCase(new Network({ policies: silent, patience: 20 }));
  assert.equal(timedOut.state, 'needs_review');
  assert.match(timedOut.outcome.reason, /^Daksh did not answer in time/);
  assert.equal(timedOut.assignments.get('A1').status, 'cancelled');

  const job = start(new Network({ policies: silent }));
  await sleep(5);
  job.stop();
  assert.equal((await job.done).state, 'stopped');
});

test('step mode holds every handover, and stop there commits nothing further', async () => {
  const cases = { assign: {}, claim: {}, review_request: {}, verdict: {}, decline: { damagedUnits: 9 }, evidence_request: { inspectionMissing: true } };
  for (const [target, inputs] of Object.entries(cases)) {
    const network = new Network();
    const job = start(network, inputs, { stepMode: true });
    const seen = new Set();
    job.onHold = () => {
      assert.ok(!seen.has(job.pending.id), 'each handover has its own ID');
      seen.add(job.pending.id);
      if (job.pending.message === target) job.stop();
      else job.proceed();
    };
    await job.done;
    assert.equal(job.state, 'stopped', target);
    assert.equal(network.events.at(-1).action, 'Stopped the job');
    assert.equal(verifiedEntries(network), 0);
    assert.ok([...job.assignments.values()].every((a) => a.status !== 'open'));
  }
});

test('a new network starts clean and old work cannot leak into it', async () => {
  const old = new Network({ showTime: () => 1 });
  const job = start(old);
  await sleep(4);
  job.stop();
  const fresh = new Network();
  await job.done;
  assert.equal(fresh.events.length, 0);
  assert.equal(score(fresh, 'daksh'), 70);
  assert.notEqual(fresh.id, old.id);
  assert.notEqual(fresh.registry.get('daksh').fingerprint, old.registry.get('daksh').fingerprint);
});

test('only one job at a time', async () => {
  const network = new Network({ showTime: () => 1 });
  const job = start(network);
  assert.throws(() => start(network), /already running/);
  job.stop();
  await job.done;
});

test('a malformed claim is not used, and another worker takes over', async () => {
  const sloppy = (o) => {
    const action = receivingPolicy(o);
    return action.message === 'claim' ? { ...action, payload: { acceptedUnits: 7 } } : action;
  };
  const network = new Network({ policies: { daksh: sloppy } });
  const job = await runCase(network);
  assert.deepEqual([job.assignments.get('A1').claim, job.assignments.get('A2').assigneeId, job.state], [null, 'dhruv', 'completed']);
  assert.equal(score(network, 'daksh'), 70);
});

test('a crashing or looping agent ends in review, closes its work and leaks no details', async (t) => {
  const terminal = t.mock.method(console, 'error', () => {});
  const network = new Network({ policies: { daksh: () => { throw new Error('secret detail'); } } });
  const crash = await runCase(network);
  assert.equal(crash.state, 'needs_review');
  assert.equal(terminal.mock.calls[0].arguments[1].message, 'secret detail', 'the terminal shows the cause');
  assert.doesNotMatch(JSON.stringify(network.snapshot()), /secret detail/);
  assert.ok([...crash.assignments.values()].every((a) => a.status !== 'open'));
  const loop = await runCase(new Network({ policies: { daksh: () => ({ type: 'tool', tool: 'receipt.read', why: 'again' }) } }));
  assert.equal(loop.state, 'needs_review');
});

test('a review with one wrong detail earns nothing and stops the job', async () => {
  const careless = (o) => {
    const action = reviewerPolicy(o);
    if (action.message !== 'verdict') return action;
    return { ...action, payload: { ...action.payload, expected: { ...action.payload.expected, acceptedUnits: 8 } } };
  };
  const network = new Network({ policies: { sakshi: careless } });
  const job = await runCase(network);
  assert.equal(job.state, 'needs_review');
  assert.equal(score(network, 'sakshi', 'review'), 45);
});

test('an export cannot be used to change the network', async () => {
  const network = new Network();
  await runCase(network);
  const copy = network.snapshot();
  copy.events.length = 0;
  copy.selections.length = 0;
  copy.jobs[0].assignments[0].status = 'open';
  assert.equal(network.snapshot().events.length, 21);
  assert.equal(network.snapshot().selections.length, 2);
  assert.equal(network.snapshot().jobs[0].assignments[0].status, 'closed');
});

test('failure penalty decides who gets the next job', async () => {
  const tej = { id: 'tej', name: 'Tej', owner: 'Rapid Receiving Co', role: 'worker', skills: ['receiving'], tools: ['receipt.read', 'inspection.read'], bio: '' };
  const freshWinner = async (failure) => {
    const network = new Network({ extraProfiles: [tej], extraSeeds: seedHistory('tej', 'receiving', 6), policies: { tej: overclaim }, rules: { failure } });
    const job = await runCase(network);
    assert.equal(job.assignments.get('A3').assigneeId, 'daksh', 'the failed worker is always excluded from its own retry');
    return job.replay.after.winnerId;
  };
  assert.equal(await freshWinner(20), 'daksh');
  assert.equal(await freshWinner(5), 'tej');
});
