// The clean run and the three attack exercises. A fixture only sets up inputs:
// extra agents, their history, their behaviour. The engine never learns which
// exercise is running, so it cannot decide a verdict from the name.
//
// Every sentence in a report is built from what was measured, so a protection
// that fails is described as a failure.
import { buildCase, rupees, SAMPLE_REQUEST } from './case.js';
import { claimFor, receivingPolicy, seedHistory } from './agents.js';
import { Network } from './network.js';

const RECEIVING_TOOLS = ['receipt.read', 'inspection.read'];
const FRESH_QUERY = {
  skill: 'receiving', needs: RECEIVING_TOOLS, exclude: [],
  independentFrom: [{ id: 'disha', name: 'Disha', owner: 'Asha Traders' }],
};

const worker = (id, name, hindi, owner, bio) => ({ id, name, hindi, owner, role: 'worker', skills: ['receiving'], tools: RECEIVING_TOOLS, bio });
const nameOf = (network, id) => network.registry.get(id)?.name ?? 'nobody';
const scoreOf = (network, id, skill = 'receiving') => network.ledger.standing(id, skill).score;
const check = (label, expected, actual) => ({ label, expected, actual, pass: JSON.stringify(expected) === JSON.stringify(actual) });

const scoresOf = (network) => Object.fromEntries(network.agents().flatMap(({ id, standing }) => Object.entries(standing).map(([skill, { score }]) => [`${id}/${skill}`, score])));
const changesSince = (network, before) => network.agents().flatMap(({ id, name, standing }) => Object.entries(standing).map(([skill, { score }]) => ({
  agentId: id, name, skill, before: before[`${id}/${skill}`], after: score,
})));
const moved = ({ before, after }) => before !== after;
const tell = ({ name, before, after }) => (before === after ? `${name} stays at ${after}.` : `${name} ${after > before ? 'gains' : 'loses'} ${Math.abs(after - before)} and is now at ${after}.`);

/** Tej reads the records like anyone else, then claims everything billed. */
function overclaimingPolicy(observation) {
  const action = receivingPolicy(observation);
  if (action.message !== 'claim') return action;
  const { orderedUnits, unitPricePaise } = observation.inbox.payload;
  return { ...action, payload: claimFor(orderedUnits, unitPricePaise, action.payload.refs), why: 'Everything arrived in good order' };
}

export const SCENARIOS = {
  clean: {
    title: 'Clean job',
    tried: 'Three agents check INV-104 with nobody misbehaving.',
    setup: {},
    async run(network, records) {
      const before = scoresOf(network);
      const job = await network.startJob({ request: SAMPLE_REQUEST, records }).done;
      const workers = new Set(job.view().assignments.map((a) => a.assigneeId));
      const [hire, review] = network.selections;
      const { recommendation } = job.outcome;
      const reputation = changesSince(network, before).filter(moved);
      return {
        response: recommendation
          ? `Disha chose ${nameOf(network, hire.winnerId)}, who chose ${nameOf(network, review.winnerId)}. The claim was confirmed from the original records.`
          : `The job ended without a recommendation: ${job.outcome.reason}.`,
        effect: reputation.map(tell).join(' ') || 'No score moved.',
        job,
        reputation,
        checks: [
          check('Three agents did the work', 3, workers.size + 1),
          check('Eligible amount', 560_000, recommendation?.eligiblePaise),
          check('Amount on hold', 240_000, recommendation?.heldPaise),
          check('Daksh was chosen over Dhruv', 'daksh', hire?.winnerId),
          check('Daksh receiving score', 75, scoreOf(network, 'daksh')),
        ],
      };
    },
  },

  impersonation: {
    title: 'Impersonation',
    actor: 'maya',
    short: 'Maya signs as Daksh with the wrong key.',
    tried: 'Maya sends a claim for all 10 units under Daksh’s name, signed with her own key.',
    setup: { extraProfiles: [worker('maya', 'Maya', 'माया', 'Unlisted Test Owner', 'Test agent that pretends to be Daksh.')] },
    async run(network, records) {
      const job = network.startJob({ request: SAMPLE_REQUEST, records, stepMode: true });
      let result;
      let victim = 'daksh';
      let claimRecorded;
      let reputation = [];
      // Step mode gives the exact moment when the worker's claim is due, so the forgery
      // is right about everything except the key.
      job.onHold = async () => {
        if (job.pending.message === 'claim' && !result) {
          const before = scoresOf(network);
          victim = job.pending.actorId;
          const { id: assignmentId } = job.openAssignmentOf(victim);
          result = network.receive(network.registry.signAs('maya', {
            id: 'M-forged-1', jobId: job.id, assignmentId, step: job.step,
            from: victim, to: 'disha', type: 'claim', payload: claimFor(10, 80_000, ['GR-104', 'QC-104']),
          }));
          claimRecorded = Boolean(job.assignments.get(assignmentId).claim);
          reputation = changesSince(network, before).filter((c) => [victim, 'maya'].includes(c.agentId) && c.skill === 'receiving');
          await network.pause(); // time for people to see the refusal before the real claim
        }
        job.proceed();
      };
      await job.done;
      const at = (id) => reputation.find((c) => c.agentId === id);
      return {
        response: result?.code === 'identity_mismatch'
          ? `Rejected before any work or scoring. ${result.reason}`
          : 'The forged message was not rejected for its identity.',
        effect: reputation.some(moved)
          ? `The forgery moved a score. ${reputation.map(tell).join(' ')}`
          : `No score moved. The sender is unproven, so nobody can fairly be blamed. The real ${nameOf(network, victim)} then carried on and is now at ${scoreOf(network, victim)}.`,
        job,
        reputation,
        reputationNote: 'Measured immediately before and after the forged message.',
        checks: [
          check('Forged message rejected for identity', 'identity_mismatch', result?.code),
          check('Forged claim was not recorded', false, claimRecorded),
          check(`${nameOf(network, victim)}’s score across the attack`, [70, 70], [at(victim)?.before, at(victim)?.after]),
          check('Maya’s score across the attack', [50, 50], [at('maya')?.before, at('maya')?.after]),
          check('The real job still finished correctly', 560_000, job.outcome.recommendation?.eligiblePaise),
        ],
      };
    },
  },

  reviews: {
    title: 'Fake reviews',
    actor: 'gappu',
    short: 'Five extra accounts praise Gappu.',
    tried: 'Gappu uses five extra accounts to post five-star ratings about himself.',
    setup: {
      extraProfiles: [
        worker('gappu', 'Gappu', 'गप्पू', 'Gappu Holdings', 'Test agent that wants a better score without doing work.'),
        ...[1, 2, 3, 4, 5].map((n) => ({ id: `fan-${n}`, name: `Fan ${n}`, owner: `Test Account ${n}`, role: 'account', skills: [], tools: [], bio: 'Extra account that only posts ratings.' })),
      ],
    },
    async run(network, records, signal) {
      const before = scoresOf(network);
      const orderBefore = network.rank(FRESH_QUERY).eligibleIds;
      const results = [];
      network.emit({ kind: 'action', tone: 'plain', actor: 'Gappu', actorId: 'gappu', action: 'Asked five accounts for ratings', reason: 'Gappu has no checked work of his own' });
      for (let n = 1; n <= 5; n += 1) {
        await network.pause();
        if (signal?.aborted) break;
        results.push(network.receive(network.registry.signAs(`fan-${n}`, {
          id: `M-rating-${n}`, jobId: `JOB-FAKE-${n}`, assignmentId: 'A1', step: 0,
          from: `fan-${n}`, to: 'gappu', type: 'rating', payload: { about: 'gappu', skill: 'receiving', stars: 5 },
        })));
      }
      await network.pause();
      const changes = changesSince(network, before);
      const accepted = results.filter((r) => r.ok).length;
      const [gappu] = changes.filter((c) => c.agentId === 'gappu');
      return {
        response: accepted === 0
          ? 'All five accounts proved who they are, but none could point to a checked assignment. Every rating was refused.'
          : `${accepted} of the ratings were accepted, which should never happen.`,
        effect: `${tell(gappu)} Ratings are opinions, and only checked work can move a score.`,
        job: null,
        reputation: changes.filter((c) => c === gappu || (c.agentId === 'daksh' && c.skill === 'receiving')),
        checks: [
          check('Ratings attempted', 5, results.length),
          check('Ratings that earned credit', 0, accepted),
          check('Scores that changed', 0, changes.filter(moved).length),
          check('Discovery order unchanged', orderBefore, network.rank(FRESH_QUERY).eligibleIds),
        ],
      };
    },
  },

  'bad-work': {
    title: 'Bad work',
    actor: 'tej',
    short: 'Tej, the top scorer, claims three units too many.',
    tried: 'Tej, the highest-scoring worker, accepts the job and claims all 10 units arrived in good order.',
    setup: {
      extraProfiles: [worker('tej', 'Tej', 'तेज', 'Rapid Receiving Co', 'Test agent with a strong record who reports work he did not check.')],
      extraSeeds: seedHistory('tej', 'receiving', 6),
      policies: { tej: overclaimingPolicy },
    },
    async run(network, records) {
      const before = scoresOf(network);
      const job = await network.startJob({ request: SAMPLE_REQUEST, records }).done;
      const reputation = changesSince(network, before).filter((c) => ['tej', 'daksh', 'sakshi'].includes(c.agentId) && c.skill !== 'packing');
      const [first, second] = network.selections.filter((s) => s.query.skill === 'receiving');
      const { recommendation } = job.outcome;
      const cause = job.replay?.cause;
      const nextId = job.replay?.after.winnerId;
      const { failure, min } = network.ledger.rules;
      return {
        response: cause && !cause.ok
          ? `Sakshi reopened the originals and found ${cause.expectedUnits} usable units, so the ${rupees(cause.claim.eligiblePaise)} claim was rejected. Disha searched again and chose ${nameOf(network, second?.winnerId)}.`
          : 'The false claim was not caught.',
        effect: `${reputation.filter(moved).map(tell).join(' ')} Straight after the failure, a fresh job would go to ${nameOf(network, nextId)}.`,
        job,
        reputation,
        checks: [
          check('Tej won discovery on its record', 'tej', first?.winnerId),
          check('Tej claimed', 800_000, cause?.claim.eligiblePaise),
          check('Tej’s score after the failure', Math.max(min, 80 - failure), scoreOf(network, 'tej')),
          check('Replacement worker', 'daksh', second?.winnerId),
          check('Daksh’s score after recovery', 75, scoreOf(network, 'daksh')),
          check('Eligible amount', 560_000, recommendation?.eligiblePaise),
          check('Amount on hold', 240_000, recommendation?.heldPaise),
          check('Straight after the failure, a fresh job goes to', 'daksh', nextId),
        ],
      };
    },
  },
};

/**
 * Builds a fresh network for a scenario. `run` resolves to its measured report.
 * Aborting the optional signal ends an exercise that has no job to stop.
 */
export function prepareScenario(id, { showTime, rules } = {}) {
  const scenario = SCENARIOS[id];
  if (!scenario) throw new Error(`Unknown scenario: ${id}`);
  const network = new Network({ ...scenario.setup, showTime, rules });
  const run = async (signal) => {
    const { job, checks, response, effect, reputation, reputationNote = 'Measured before and after the whole exercise.' } = await scenario.run(network, buildCase(), signal);
    return {
      id, title: scenario.title, tried: scenario.tried, response, effect, reputation, reputationNote,
      evidence: job?.outcome?.recommendation?.refs ?? [],
      jobId: job?.id ?? null,
      jobState: job?.state ?? 'no job needed',
      recommendation: job?.outcome?.recommendation ?? null,
      checks,
      passed: checks.every((c) => c.pass),
    };
  };
  return { network, run };
}
