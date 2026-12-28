// The decision the landing page explains. Everything is worked out by the engine's own
// rules from the sample records, and a test compares it with what the real jobs give.
import { PROFILES, SEEDS, seedHistory } from '../../engine/agents.js';
import { assessCase, buildCase, SAMPLE_INPUTS } from '../../engine/case.js';
import { rankCandidates } from '../../engine/discovery.js';
import { buildReplay } from '../../engine/replay.js';
import { Ledger } from '../../engine/reputation.js';

export const records = buildCase();
export const result = assessCase(records);

// Tej comes with the Bad work test, so he is not among the regular agents.
const tej = { id: 'tej', name: 'Tej', owner: 'Rapid Receiving Co', skills: ['receiving'], tools: ['receipt.read', 'inspection.read'] };

/** Who would get the receiving job, before and after his claim is checked. */
function replayOfBadWork() {
  const ledger = new Ledger();
  for (const outcome of [...SEEDS, ...seedHistory('tej', 'receiving', 6)]) ledger.record(outcome);
  const standing = (id) => ledger.standing(id, 'receiving');
  const requester = PROFILES.find((p) => p.role === 'requester');
  const query = { skill: 'receiving', needs: tej.tools, independentFrom: [requester], exclude: [] };
  const candidates = [...PROFILES.filter((p) => p !== requester), tej].map((p) => ({ ...p, available: true, ...standing(p.id) }));
  const before = { rules: ledger.rules, query, candidates, ...rankCandidates(candidates, query) };
  const start = standing('tej').score;
  ledger.record({ jobId: 'SAMPLE', assignmentId: 'A1', agentId: 'tej', skill: 'receiving', outcome: 'failure', source: 'verified' });
  return buildReplay(before, standing, { agentId: 'tej', ok: false, claimedUnits: SAMPLE_INPUTS.billedUnits, before: start, after: standing('tej').score });
}
export const replay = replayOfBadWork();
