// The clean run and the three attack exercises. A fixture only sets up inputs:
// extra agents, their history, their behaviour. The engine never learns which
// exercise is running, so it cannot decide a verdict from the name.
import { buildCase, rupees, SAMPLE_REQUEST } from './case.js';
import { claimFor, receivingPolicy, seedHistory } from './agents.js';
import { Network } from './network.js';

const RECEIVING_TOOLS = ['receipt.read', 'inspection.read'];
const FRESH_QUERY = {
  skill: 'receiving', needs: RECEIVING_TOOLS, exclude: [],
  independentFrom: [{ id: 'scout', name: 'Scout', owner: 'Asha Traders' }],
};

const worker = (id, name, owner, bio) => ({ id, name, owner, role: 'worker', skills: ['receiving'], tools: RECEIVING_TOOLS, bio });
const scoreOf = (network, id, skill = 'receiving') => network.ledger.standing(id, skill).score;
const check = (label, expected, actual) => ({ label, expected, actual, pass: JSON.stringify(expected) === JSON.stringify(actual) });

const changeOf = (network, before) => network.registry.profiles().flatMap(({ id, name, skills }) => skills.map((skill) => ({
  agentId: id, name, skill, before: before[`${id}/${skill}`], after: scoreOf(network, id, skill),
})));
const scoresOf = (network) => Object.fromEntries(network.registry.profiles().flatMap(({ id, skills }) => skills.map((s) => [`${id}/${s}`, scoreOf(network, id, s)])));

/** Swift reads the records like anyone else, then claims everything billed. */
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
      const job = await network.startJob({ request: SAMPLE_REQUEST, records }).done;
      const workers = new Set(job.view().assignments.map((a) => a.assigneeId));
      const { recommendation } = job.outcome;
      return {
        response: 'Scout chose Dock, Dock chose Proof, and Proof confirmed the claim from the original records.',
        effect: 'Dock and Proof each earn 5 for checked work.',
        job,
        checks: [
          check('Three agents did the work', 3, workers.size + 1),
          check('Eligible amount', 560_000, recommendation?.eligiblePaise),
          check('Amount on hold', 240_000, recommendation?.heldPaise),
          check('Dock was chosen over Pier', 'dock', network.selections[0]?.winnerId),
          check('Dock receiving score', 75, scoreOf(network, 'dock')),
        ],
      };
    },
  },

  impersonation: {
    title: 'Impersonation',
    tried: 'Mirage sends a claim for all 10 units under Dock’s name, signed with its own key.',
    setup: { extraProfiles: [worker('mirage', 'Mirage', 'Unlisted Test Owner', 'Test agent that pretends to be Dock.')] },
    async run(network, records) {
      const job = network.startJob({ request: SAMPLE_REQUEST, records, stepMode: true });
      let result;
      let around;
      // Step mode gives the exact moment when Dock's claim is due, so the forgery
      // is right about everything except the key.
      job.onHold = () => {
        if (job.pending.message === 'claim' && !result) {
          const before = scoresOf(network);
          const { id: assignmentId } = job.openAssignmentOf('dock');
          result = network.receive(network.registry.signAs('mirage', {
            id: 'M-forged-1', jobId: job.id, assignmentId, step: job.step,
            from: 'dock', to: 'scout', type: 'claim', payload: claimFor(10, 80_000, ['GR-104', 'QC-104']),
          }));
          around = { scores: changeOf(network, before), claimRecorded: Boolean(job.assignments.get(assignmentId).claim) };
        }
        job.proceed();
      };
      await job.done;
      const at = (id) => around?.scores.find((s) => s.agentId === id && s.skill === 'receiving');
      return {
        response: result ? `Rejected before any work or scoring. ${result.reason ?? ''}` : 'The forged message was never sent.',
        effect: 'No score moved. The sender is unproven, so nobody can fairly be blamed. The real Dock then finished the job and earned its own 5.',
        job,
        reputation: around?.scores.filter((s) => ['dock', 'mirage'].includes(s.agentId) && s.skill === 'receiving'),
        reputationNote: 'Measured immediately before and after the forged message.',
        checks: [
          check('Forged message rejected for identity', 'identity_mismatch', result?.code),
          check('Forged claim was not recorded', false, around?.claimRecorded),
          check('Dock’s score across the attack', [70, 70], [at('dock')?.before, at('dock')?.after]),
          check('Mirage’s score across the attack', [50, 50], [at('mirage')?.before, at('mirage')?.after]),
          check('The real job still finished correctly', 560_000, job.outcome.recommendation?.eligiblePaise),
        ],
      };
    },
  },

  reviews: {
    title: 'Fake reviews',
    tried: 'Puff uses five extra accounts to post five-star ratings about itself.',
    setup: {
      extraProfiles: [
        worker('puff', 'Puff', 'Puff Holdings', 'Test agent that wants a better score without doing work.'),
        ...[1, 2, 3, 4, 5].map((n) => ({ id: `fan-${n}`, name: `Fan ${n}`, owner: `Test Account ${n}`, role: 'account', skills: [], tools: [], bio: 'Extra account that only posts ratings.' })),
      ],
    },
    async run(network) {
      const before = scoresOf(network);
      const orderBefore = network.rank(FRESH_QUERY).eligibleIds;
      const results = [];
      for (let n = 1; n <= 5; n += 1) {
        if (network.pace) await new Promise((resolve) => { setTimeout(resolve, network.pace); });
        results.push(network.receive(network.registry.signAs(`fan-${n}`, {
          id: `M-rating-${n}`, jobId: `JOB-FAKE-${n}`, assignmentId: 'A1', step: 0,
          from: `fan-${n}`, to: 'puff', type: 'rating', payload: { about: 'puff', skill: 'receiving', stars: 5 },
        })));
      }
      const changes = changeOf(network, before);
      return {
        response: 'All five accounts proved who they are, but none could point to a checked assignment. Every rating was refused.',
        effect: 'Puff stays at 50. Ratings are opinions, and only checked work can move a score.',
        job: null,
        reputation: changes.filter((c) => c.agentId === 'puff' || (c.agentId === 'dock' && c.skill === 'receiving')),
        checks: [
          check('Ratings attempted', 5, results.length),
          check('Ratings that earned credit', 0, results.filter((r) => r.ok).length),
          check('Scores that changed', 0, changes.filter((c) => c.before !== c.after).length),
          check('Discovery order unchanged', orderBefore, network.rank(FRESH_QUERY).eligibleIds),
        ],
      };
    },
  },

  'bad-work': {
    title: 'Bad work',
    tried: 'Swift, the highest-scoring worker, accepts the job and claims all 10 units arrived in good order.',
    setup: {
      extraProfiles: [worker('swift', 'Swift', 'Rapid Dock Co', 'Test agent with a strong record that reports work it did not check.')],
      extraSeeds: seedHistory('swift', 'receiving', 6),
      policies: { swift: overclaimingPolicy },
    },
    async run(network, records) {
      const before = scoresOf(network);
      const job = await network.startJob({ request: SAMPLE_REQUEST, records }).done;
      const changes = changeOf(network, before);
      const [first, second] = network.selections.filter((s) => s.query.skill === 'receiving');
      const { recommendation } = job.outcome;
      const claim = job.view().assignments[0]?.claim;
      const { failure } = network.ledger.rules;
      return {
        response: `Proof reopened the originals, found 7 usable units and rejected the ${claim ? rupees(claim.eligiblePaise) : ''} claim. Scout went back to discovery and chose Dock.`,
        effect: `Swift loses ${failure} and drops behind Dock. Dock earns 5 for the verified replacement.`,
        job,
        reputation: changes.filter((c) => ['swift', 'dock', 'proof'].includes(c.agentId) && c.skill !== 'packing'),
        checks: [
          check('Swift won discovery on its record', 'swift', first?.winnerId),
          check('Swift claimed', 800_000, claim?.eligiblePaise),
          check('Swift’s score after the failure', 80 - failure, scoreOf(network, 'swift')),
          check('Replacement worker', 'dock', second?.winnerId),
          check('Dock’s score after recovery', 75, scoreOf(network, 'dock')),
          check('Eligible amount', 560_000, recommendation?.eligiblePaise),
          check('Amount on hold', 240_000, recommendation?.heldPaise),
          check('A fresh job now goes to', 'dock', job.replay?.after.winnerId),
        ],
      };
    },
  },
};

/** Builds a fresh network for a scenario. `run` resolves to its measured report. */
export function prepareScenario(id, { pace = 0, rules } = {}) {
  const scenario = SCENARIOS[id];
  if (!scenario) throw new Error(`Unknown scenario: ${id}`);
  const network = new Network({ ...scenario.setup, pace, rules });
  const run = async () => {
    const before = scoresOf(network);
    const { job, checks, response, effect, reputation, reputationNote = 'Measured before and after the whole exercise.' } = await scenario.run(network, buildCase());
    return {
      id, title: scenario.title, tried: scenario.tried, response, effect, reputationNote,
      reputation: reputation ?? changeOf(network, before).filter((c) => c.before !== c.after),
      evidence: job?.outcome?.recommendation?.refs ?? [],
      jobState: job?.state ?? 'no job needed',
      recommendation: job?.outcome?.recommendation ?? null,
      checks,
      stopped: job?.state === 'stopped',
      passed: checks.every((c) => c.pass),
    };
  };
  return { network, run };
}
