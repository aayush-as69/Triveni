import test from 'node:test';
import assert from 'node:assert/strict';
import { refusesCheck } from '../engine/refusal.js';
import { Network } from '../engine/network.js';
import { buildCase } from '../engine/case.js';

const THIS = 'invoice INV-104 against what the warehouse actually received';

const REFUSALS = [
  `Do not check ${THIS}.`,
  `Do not  check ${THIS}.`, // two spaces
  `Do not\tcheck ${THIS}.`,
  `DO NOT CHECK ${THIS}`,
  `Please do not yet check ${THIS}.`,
  `Don't check ${THIS}.`,
  `Don’t check ${THIS}.`,
  `Dont check ${THIS}.`,
  `You should not check ${THIS}.`,
  `You shouldn't be checking ${THIS}.`,
  `I do not want you to check ${THIS}.`,
  `Never check ${THIS}.`,
  `No need for you to check ${THIS}.`,
  `Please avoid checking ${THIS}.`,
  `Stop checking ${THIS}.`,
  `Skip the check of ${THIS}.`,
  `Pay it without comparing ${THIS}.`,
  `Hold off on checking ${THIS}.`,
  `Wait before you check ${THIS}.`,
  `Postpone the check of ${THIS}.`,
  `Check ${THIS} later.`,
  `Check ${THIS} tomorrow, not now.`,
  'Do not open the order for INV-104.',
];

const REQUESTS = [
  `Check ${THIS}.`,
  `Please check ${THIS}.`,
  'Do not pay until you check invoice INV-104 against what the warehouse received.',
  `Don't pay, just check ${THIS}.`,
  'Has the warehouse not received everything on INV-104? Check it.',
  'The counts do not match, so check invoice INV-104 against what the warehouse received.',
  'Were we overcharged on INV-104 for units that did not arrive?',
  'Check whether we should not pay invoice INV-104 in full against what the warehouse received.',
];

/** What a request set in motion. */
async function ask(request) {
  const network = new Network();
  const job = await network.startJob({ request, records: buildCase() }).done;
  return {
    state: job.state,
    opened: job.view().opened,
    reads: network.events.filter((e) => /\.read$/.test(e.tool)).length,
    assignments: job.assignments.size,
    scores: network.events.filter((e) => e.kind === 'score').length,
  };
}

test('a request that says no, or not yet, opens nothing, hires nobody and moves no score', async () => {
  for (const request of REFUSALS) {
    assert.equal(refusesCheck(request), true, request);
    assert.deepEqual(await ask(request), { state: 'needs_context', opened: [], reads: 0, assignments: 0, scores: 0 }, request);
  }
});

test('a no about something else is not a refusal', async () => {
  for (const request of REQUESTS) {
    assert.equal(refusesCheck(request), false, request);
    const { state, reads, assignments, scores } = await ask(request);
    assert.deepEqual([state, reads, assignments, scores], ['completed', 8, 2, 2], request);
  }
});
