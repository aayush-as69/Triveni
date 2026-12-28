// The one piece of server state: the person's own network, the latest attempt of each
// exercise in a network of its own, and which of them is on screen. A test can never
// change the person's agents, scores or history. Browser input is checked here before
// it reaches the engine.
import { randomUUID } from 'node:crypto';
import { buildCase, SAMPLE_INPUTS, SAMPLE_REQUEST } from '../engine/case.js';
import { Network } from '../engine/network.js';
import { prepareScenario, SCENARIOS } from '../engine/scenarios.js';
import { showTime } from '../web/team/scene.js';
import { SPEEDS } from '../web/team/timing.js';

const EXERCISES = Object.entries(SCENARIOS).filter(([id]) => id !== 'clean').map(([id, { title, actor, short, tried }]) => ({ id, title, actor, short, tried }));
const HIREABLE = ['worker', 'reviewer'];
const POLLING = 200; // how much later the page may hear of an event, in milliseconds

/** An error the person may read, with the HTTP status that fits it. */
export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export class Desk {
  /** At `tempo` 1 everybody has time to read what is said. Tests use almost 0. */
  constructor({ tempo = 1 } = {}) {
    this.tempo = tempo;
    this.speed = 'normal';
    this.pacing = { showTime: () => this.showTime() };
    this.reset();
  }

  /**
   * How long the run waits before its next step: as long as people need for the latest
   * one. The engine only knows that it waits. What is said, and for how long, is decided
   * by the same functions that show it on the page.
   */
  showTime() {
    return this.tempo && this.tempo * SPEEDS[this.speed] * showTime(this.state(), POLLING);
  }

  /** Slow, normal or fast. It changes no check and no result, so it may change at any time. */
  setSpeed({ speed }) {
    if (typeof speed !== 'string' || !Object.hasOwn(SPEEDS, speed)) throw new RequestError(400, 'The speed must be slow, normal or fast.');
    this.speed = speed;
  }

  /** A new network with new keys. Nothing from before the reset survives. */
  reset() {
    this.stop();
    this.own = new Network(this.pacing); // the person's checks, one after another
    this.network = this.own; // the one on screen: theirs, or an exercise's
    this.attempt = null; // the exercise on screen, if there is one
    this.attempts = {}; // the latest attempt of each exercise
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
    this.network = this.own;
    this.own.startJob({ request, records: buildCase(inputs), stepMode });
  }

  /**
   * Each attempt has its own ID and its own fresh network. Starting again replaces
   * the earlier attempt, so an old pass can never stand in for a new run.
   */
  startExercise({ id }) {
    this.assertIdle();
    if (!EXERCISES.some((e) => e.id === id)) throw new RequestError(400, 'Unknown exercise.');
    const { network, run } = prepareScenario(id, this.pacing);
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

  /** The sample job once more, in the network of the test on screen, to see what it learned. */
  startNextJob() {
    this.assertIdle();
    if (this.attempt?.status !== 'finished') throw new RequestError(409, 'Finish a test scenario first.');
    this.network.startJob({ request: SAMPLE_REQUEST, records: buildCase() });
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

  /** For the person's own checks only. Every test starts with everybody available. */
  setAvailable({ id, available }) {
    this.assertIdle();
    const agent = this.own.registry.get(id);
    if (!HIREABLE.includes(agent?.role) || typeof available !== 'boolean') throw new RequestError(400, 'Only workers and reviewers can be switched on or off.');
    this.own.registry.setAvailable(id, available);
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
    const { network, attempt, own } = this;
    const { job } = network;
    const last = own.job;
    return {
      networkId: network.id,
      agents: network.agents().map((agent) => ({ ...agent, ...this.trustSummary(agent.id) })),
      events: network.events.slice(networkId === network.id ? since : 0),
      job: job?.view() ?? null,
      selections: network.selections.filter((s) => s.jobId === job?.id),
      busy: this.busy,
      speed: this.speed,
      ownCase: last && { request: last.request, records: last.records }, // what the person last asked for
      switches: Object.fromEntries(own.registry.profiles().filter((p) => HIREABLE.includes(p.role)).map((p) => [p.id, p.available])),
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

  /** The download: the person's own network, and that of the latest attempt of each exercise. */
  evidence() {
    const attempts = Object.values(this.attempts);
    const networks = [this.own, ...attempts.map((a) => a.network)];
    return {
      format: 3,
      exportedAt: new Date().toISOString(),
      ownNetworkId: this.own.id,
      attempts: attempts.map(({ runId, id, status, report, network }) => ({ runId, id, status, networkId: network.id, report })),
      networks: networks.map((network) => network.snapshot()),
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
