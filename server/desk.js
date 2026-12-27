// The one piece of server state: the network on screen, plus the latest attempt
// of each exercise. Browser input is checked here before it reaches the engine.
import { randomUUID } from 'node:crypto';
import { buildCase, SAMPLE_INPUTS, SAMPLE_REQUEST } from '../engine/case.js';
import { Network } from '../engine/network.js';
import { prepareScenario, SCENARIOS } from '../engine/scenarios.js';

const EXERCISES = Object.entries(SCENARIOS).filter(([id]) => id !== 'clean').map(([id, { title, actor, short, tried }]) => ({ id, title, actor, short, tried }));
const HIREABLE = ['worker', 'reviewer'];

/** An error the person may read, with the HTTP status that fits it. */
export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export class Desk {
  constructor({ pace = 540 } = {}) {
    this.pace = pace;
    this.reset();
  }

  /** A new network with new keys. Nothing from before the reset survives. */
  reset() {
    this.stop();
    this.network = new Network({ pace: this.pace });
    this.attempt = null; // the exercise on screen, if there is one
    this.attempts = {}; // the latest attempt of each exercise
    this.ownCase = null; // the network of the person's own last job, kept for the export
  }

  get busy() {
    return Boolean(this.network.job?.active || this.attempt?.status === 'running');
  }

  startJob({ request, inputs = SAMPLE_INPUTS, stepMode = false }) {
    this.assertIdle();
    if (typeof request !== 'string' || request.length > 300) throw new RequestError(400, 'The request must be text of up to 300 characters.');
    if (typeof stepMode !== 'boolean') throw new RequestError(400, 'stepMode must be true or false.');
    checkInputs(inputs);
    this.attempt = null;
    this.ownCase = this.network;
    this.network.startJob({ request, records: buildCase(inputs), stepMode });
  }

  /**
   * Each attempt has its own ID and its own fresh network, which then stays open
   * to inspect. Starting again replaces the earlier attempt, so an old pass can
   * never stand in for a new run.
   */
  startExercise({ id }) {
    this.assertIdle();
    if (!EXERCISES.some((e) => e.id === id)) throw new RequestError(400, 'Unknown exercise.');
    const { network, run } = prepareScenario(id, { pace: this.pace });
    const attempt = { runId: randomUUID().slice(0, 8), id, status: 'running', report: null, network, abort: new AbortController() };
    this.network = network;
    this.attempt = attempt;
    this.attempts[id] = attempt;
    const settle = (status, report = null) => {
      if (attempt.status === 'running') Object.assign(attempt, { status, report });
    };
    run(attempt.abort.signal).then((report) => settle('finished', report), (error) => {
      console.error('An exercise failed:', error);
      settle('failed');
    });
  }

  /** Stops whatever is running. Never refused, because stopping is the safe direction. */
  stop() {
    const { network, attempt } = this;
    const exercise = attempt?.status === 'running';
    if (exercise) {
      attempt.status = 'stopped';
      attempt.abort.abort();
    }
    const jobStopped = network?.job?.stop();
    network?.hurry(); // nobody has to wait out a pause any more
    if (exercise && !jobStopped) network.emit({ kind: 'final', actor: 'You', actorId: null, action: 'Stopped the exercise', reason: 'Nothing more will be sent.', tone: 'blocked' });
  }

  /** Drops the pauses that let people follow. Every check still runs. */
  hurry() {
    this.network.hurry();
  }

  /** Releases one handover, and only the exact one the person was shown. */
  proceed({ pendingId }) {
    const { job } = this.network;
    if (!job?.pending || job.pending.id !== pendingId) throw new RequestError(409, 'That handover is no longer waiting.');
    job.proceed();
  }

  setAvailable({ id, available }) {
    this.assertIdle();
    const agent = this.network.registry.get(id);
    if (!HIREABLE.includes(agent?.role) || typeof available !== 'boolean') throw new RequestError(400, 'Only workers and reviewers can be switched on or off.');
    this.network.registry.setAvailable(id, available);
  }

  assertIdle() {
    if (this.busy) throw new RequestError(409, 'Something is already running. Stop it first.');
  }

  /**
   * What the page needs: the current job, its selections, and the events after
   * `since`, a sequence cursor that is valid only for the network it came from.
   * Its size does not grow with the number of past jobs.
   */
  state({ networkId, since = 0 } = {}) {
    const { network, attempt } = this;
    const { job } = network;
    return {
      networkId: network.id,
      agents: network.agents().map((agent) => ({ ...agent, ...this.trustSummary(agent.id) })),
      events: network.events.slice(networkId === network.id ? since : 0),
      job: job?.view() ?? null,
      selections: network.selections.filter((s) => s.jobId === job?.id),
      busy: this.busy,
      exercise: attempt && { id: attempt.id, status: attempt.status },
      exercises: EXERCISES,
      attempts: Object.fromEntries(Object.values(this.attempts).map(({ runId, id, status, report }) => [id, { runId, status, report }])),
      defaults: { inputs: SAMPLE_INPUTS, request: SAMPLE_REQUEST },
    };
  }

  trustSummary(agentId) {
    const entries = this.network.ledger.entries(agentId);
    const checked = entries.filter((e) => e.source === 'verified');
    return { seeded: entries.length - checked.length, checked: checked.length, lastChecked: checked.at(-1) ?? null };
  }

  /** The download: the current network, the person's own last case, and every attempt's network. */
  evidence() {
    const attempts = Object.values(this.attempts);
    const networks = new Set([this.network, this.ownCase ?? this.network, ...attempts.map((a) => a.network)]);
    return {
      format: 2,
      exportedAt: new Date().toISOString(),
      currentNetworkId: this.network.id,
      attempts: attempts.map(({ runId, id, status, report, network }) => ({ runId, id, status, networkId: network.id, report })),
      networks: [...networks].map((network) => network.snapshot()),
    };
  }
}

/** All fields or none, each of the right type. Nothing is guessed or filled in. */
function checkInputs(inputs) {
  if (inputs === null || typeof inputs !== 'object' || Array.isArray(inputs)) throw new RequestError(400, 'inputs must be an object.');
  if (Object.keys(inputs).some((key) => !Object.hasOwn(SAMPLE_INPUTS, key))) throw new RequestError(400, 'inputs has a field this desk does not know.');
  for (const [key, sample] of Object.entries(SAMPLE_INPUTS)) {
    const value = inputs[key];
    if (typeof sample === 'boolean' && typeof value !== 'boolean') throw new RequestError(400, `${key} must be true or false.`);
    // An unreadable count arrives as null and becomes "Needs review", not zero.
    if (typeof sample === 'number' && value !== null && typeof value !== 'number') throw new RequestError(400, `${key} must be a number, or null if it cannot be read.`);
  }
}
