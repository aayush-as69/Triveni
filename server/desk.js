// The one piece of server state: the current network plus finished exercise
// reports. Browser input is reduced to known fields before it reaches the engine.
import { buildCase, SAMPLE_INPUTS, SAMPLE_REQUEST } from '../engine/case.js';
import { Network } from '../engine/network.js';
import { prepareScenario, SCENARIOS } from '../engine/scenarios.js';

const EXERCISES = Object.entries(SCENARIOS).filter(([id]) => id !== 'clean').map(([id, s]) => ({ id, title: s.title, tried: s.tried }));

export class InputError extends Error {}

export class Desk {
  constructor({ pace = 350 } = {}) {
    this.pace = pace;
    this.reset();
  }

  reset() {
    this.network?.job?.stop();
    this.network = new Network({ pace: this.pace });
    this.exercise = null;
    this.reports = {};
  }

  get busy() {
    return Boolean(this.network.job?.active || this.exercise?.running);
  }

  startJob({ request, inputs = {}, stepMode }) {
    this.assertIdle();
    if (typeof request !== 'string' || request.length > 300) throw new InputError('The request must be text of up to 300 characters.');
    this.exercise = null;
    this.network.startJob({ request, records: buildCase(cleanInputs(inputs)), stepMode: stepMode === true });
  }

  /** Each exercise runs in its own fresh network, which then stays open to inspect. */
  startExercise(id) {
    this.assertIdle();
    if (!EXERCISES.some((e) => e.id === id)) throw new InputError('Unknown exercise.');
    const { network, run } = prepareScenario(id, { pace: this.pace });
    const exercise = { id, running: true };
    this.network = network;
    this.exercise = exercise;
    run().then((report) => {
      if (this.exercise === exercise && !report.stopped) this.reports[id] = report;
    }).catch((error) => {
      exercise.error = error.message;
    }).finally(() => {
      exercise.running = false;
    });
  }

  stop() {
    return this.network.job?.stop() ?? false;
  }

  setAvailable(id, available) {
    this.assertIdle();
    if (!this.network.registry.get(id) || typeof available !== 'boolean') throw new InputError('Unknown agent or setting.');
    this.network.registry.setAvailable(id, available);
  }

  assertIdle() {
    if (this.busy) throw new InputError('Something is already running. Stop it first.');
  }

  /** `since` is a sequence cursor, valid only for the network it came from. */
  state({ networkId, since = 0 } = {}) {
    const { events, ...snapshot } = this.network.snapshot();
    const cursor = networkId === this.network.id ? since : 0;
    return {
      ...snapshot,
      events: events.slice(cursor),
      job: snapshot.jobs.at(-1) ?? null,
      busy: this.busy,
      exercise: this.exercise,
      exercises: EXERCISES,
      reports: this.reports,
      defaults: { inputs: SAMPLE_INPUTS, request: SAMPLE_REQUEST },
    };
  }
}

function cleanInputs(raw) {
  const clean = {};
  for (const [key, sample] of Object.entries(SAMPLE_INPUTS)) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (typeof sample === 'boolean') clean[key] = value === true;
    else clean[key] = typeof value === 'number' ? value : null; // null becomes "Needs review", not zero
  }
  return clean;
}
