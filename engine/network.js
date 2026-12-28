// One isolated network: registry, ledger, event history and jobs, all in memory.
// Resetting means throwing this object away and making a new one.
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Registry } from './registry.js';
import { Ledger } from './reputation.js';
import { rankCandidates } from './discovery.js';
import { label, verifyMessage } from './messages.js';
import { frozenCopy } from './freeze.js';
import { PROFILES, SEEDS, POLICIES } from './agents.js';
import { Job } from './job.js';

export class Network {
  /**
   * `showTime` says how many milliseconds people need to follow the latest events. The
   * engine knows nothing about how they are shown. `patience` is how long an agent may
   * take to answer.
   */
  constructor({ extraProfiles = [], extraSeeds = [], policies = {}, rules, showTime = () => 0, patience = 10_000 } = {}) {
    this.id = randomUUID().slice(0, 8);
    this.registry = new Registry([...PROFILES, ...extraProfiles]);
    this.ledger = new Ledger(rules);
    for (const seed of [...SEEDS, ...extraSeeds]) this.ledger.record(seed);
    this.policies = policies;
    this.showTime = showTime;
    this.patience = patience;
    this.events = [];
    this.followed = 0; // how many of them people have had time for
    this.jobs = [];
    this.selections = [];
    this.consumed = new Set();
    this.messageCount = 0;
    this.takeTime();
  }

  /** Lets the people watching catch up. Skipping it changes no check and no result. */
  async pause() {
    const news = this.events.slice(this.followed);
    this.followed = this.events.length;
    const time = this.hurried || !news.length ? 0 : this.showTime(news);
    if (!time) return;
    await sleep(time, null, { signal: this.rush.signal }).catch((error) => {
      if (error.name !== 'AbortError') throw error; // hurried, which is fine
    });
  }

  /** Ends the current pause and skips the rest, until the next job. */
  hurry() {
    this.hurried = true;
    this.rush.abort();
  }

  takeTime() {
    this.hurried = false;
    this.rush = new AbortController();
  }

  get job() {
    return this.jobs.at(-1) ?? null;
  }

  policyFor(agentId) {
    return this.policies[agentId] ?? POLICIES[this.registry.get(agentId).role];
  }

  startJob({ request, records, stepMode = false }) {
    if (this.job?.active) throw new Error('A job is already running');
    this.takeTime();
    const job = new Job(this, { id: `JOB-${this.jobs.length + 1}`, request, records, requesterId: 'disha', stepMode });
    this.jobs.push(job);
    job.done = job.run();
    return job;
  }

  emit(event) {
    const entry = Object.freeze({ seq: this.events.length + 1, time: new Date().toISOString(), jobId: this.job?.id ?? null, ...event });
    this.events.push(entry);
    return entry;
  }

  /** Discovery with the scores as they stand now. The result is frozen for replay. */
  rank(query) {
    const candidates = this.registry.profiles().map(({ id, name, owner, skills, tools, available }) => ({
      id, name, owner, skills, tools, available, ...this.ledger.standing(id, query.skill),
    }));
    return frozenCopy({ query, rules: this.ledger.rules, candidates, ...rankCandidates(candidates, query) });
  }

  nextMessageId() {
    this.messageCount += 1;
    return `M-${this.messageCount}`;
  }

  /** The single door for messages. A rejected one changes no job, score or ranking. */
  receive(envelope) {
    const result = verifyMessage(envelope, { registry: this.registry, consumed: this.consumed, job: this.job });
    if (!result.ok) {
      const claimed = this.registry.get(envelope.from)?.name ?? envelope.from;
      const identified = !['identity_mismatch', 'unknown_sender'].includes(result.code);
      this.emit({
        kind: 'rejected', tone: 'blocked', code: result.code,
        actor: identified ? claimed : 'Unverified sender',
        actorId: identified ? envelope.from : null,
        action: `${label(envelope.type)} rejected${identified ? '' : `, claimed to be ${claimed}`}`,
        reason: result.reason,
        refused: { type: envelope.type, as: identified ? null : claimed },
      });
      return result;
    }
    this.consumed.add(envelope.id);
    return { ok: true, nextActor: this.job.apply({ ...envelope, payload: envelope.payload ?? {} }) };
  }

  /** Public profiles with their scores. */
  agents() {
    return this.registry.profiles().map((p) => ({
      ...p, standing: Object.fromEntries(p.skills.map((s) => [s, this.ledger.standing(p.id, s)])),
    }));
  }

  /** The full record, for exports. Contains no private keys. */
  snapshot() {
    return {
      networkId: this.id,
      rules: this.ledger.rules,
      agents: this.agents().map((a) => ({ ...a, evidence: this.ledger.entries(a.id) })),
      events: [...this.events],
      jobs: this.jobs.map((j) => j.view()),
      selections: [...this.selections],
    };
  }
}
