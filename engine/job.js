// One job. The loop asks whichever agent holds the turn for an action, checks
// that action against the rules, and carries it out. It contains no agent names
// and no fixed order of steps: agents decide who acts next by who they message.
import { assessCase, judge } from './case.js';
import { callTool } from './sources.js';
import { addRecovery, buildReplay } from './replay.js';
import { frozenCopy } from './freeze.js';
import { canonical, label } from './messages.js';

const MAX_ACTIONS = 60;
const MAX_RECEIVING_ATTEMPTS = 2; // the first worker plus one replacement
const OPENS_ASSIGNMENT = { assign: 'receiving', review_request: 'review' };
const KEEPS_TURN = new Set(['accept', 'claim']);
// How long people get to follow each step, in beats.
const BEATS = { tool: 1.7, discover: 2.2, assign: 4.4, accept: 1.5, claim: 2.8, review_request: 4.4, verdict: 3.4, decline: 3, evidence_request: 3 };
const FINAL_STATES = new Set(['completed', 'needs_review', 'needs_context', 'answered']);

const freshMemory = () => ({ inbox: null, records: {}, intent: null, ranking: null, sent: [], error: null, claim: null });

export class Job {
  constructor(network, { id, request, records, requesterId, stepMode }) {
    Object.assign(this, { network, id, request, requesterId, stepMode });
    this.records = frozenCopy(records);
    this.state = 'running';
    this.step = 0;
    this.holds = 0;
    this.assignments = new Map();
    this.memories = new Map([[requesterId, freshMemory()]]);
    this.failedWorkers = [];
    this.opened = new Set(); // the kinds of record somebody asked for, found or not
    this.pending = null;
    this.verified = null;
    this.outcome = null;
    this.replay = null;
    const { promise, resolve } = Promise.withResolvers();
    this.ended = promise;
    this.markEnded = resolve;
  }

  get active() {
    return this.state === 'running' || this.state === 'paused';
  }

  async run() {
    this.turnId = this.requesterId;
    this.log(this.turnId, 'Job started', this.request);
    let beat = 1;
    for (let n = 0; n < MAX_ACTIONS && this.active; n += 1) {
      const actorId = this.turnId;
      try {
        await Promise.race([this.network.pause(beat), this.ended]);
        if (!this.active) break;
        const action = await this.ask(actorId);
        if (!this.active) break; // the job ended while the agent was thinking
        this.turnId = await this.perform(actorId, action);
        beat = BEATS[action.message ?? action.type] ?? 1;
      } catch (error) {
        if (this.active) this.fail(actorId, error);
      }
    }
    if (this.active) this.close('needs_review', 'The agents used up their action budget');
    return this;
  }

  /** Waits for one decision, until the job ends or the agent runs out of time. */
  async ask(actorId) {
    const giveUp = () => this.close('needs_review', `${this.nameOf(actorId)} did not answer in time, so nothing was approved`);
    const timer = setTimeout(giveUp, this.network.patience);
    try {
      const decide = this.network.policyFor(actorId);
      return await Promise.race([decide(this.observe(actorId)), this.ended]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Only what this agent was told or has read itself. */
  observe(agentId) {
    const requester = agentId === this.requesterId;
    return frozenCopy({
      ...this.memories.get(agentId),
      requesterId: this.requesterId,
      ...(requester && { request: this.request, receivingAttempts: this.attempts('receiving').length }),
    });
  }

  async perform(actorId, action) {
    switch (action.type) {
      case 'tool': return this.useTool(actorId, action);
      case 'discover': return this.discover(actorId, action);
      case 'send': return this.send(actorId, action);
      case 'finish': return this.finish(actorId, action);
      default: return this.refuse(actorId, `Unknown action ${action.type}`);
    }
  }

  useTool(actorId, { tool, why }) {
    const agent = this.network.registry.get(actorId);
    const result = callTool(this, agent, tool);
    if (!result.ok) return this.refuse(actorId, result.reason);
    const memory = this.memories.get(actorId);
    if (result.slot === 'intent') {
      memory.intent = result.value;
      const { intent, confidence, abstained } = result.value;
      this.log(actorId, `Used ${tool}`, `${why}. Predicted “${intent}” at ${Math.round(confidence * 100)}% similarity${abstained ? ', below the threshold' : ''}.`, { tool, intent: result.value });
    } else {
      memory.records[result.kind] = result.value;
      this.opened.add(result.kind);
      this.log(actorId, `Used ${tool}`, result.value ? why : `No ${result.kind} record exists`, { tool, refs: result.value ? [result.value.id] : [], tone: result.value ? 'plain' : 'held' });
    }
    return actorId;
  }

  discover(actorId, { skill, needs, why }) {
    const selection = this.rankFor(actorId, skill, needs);
    this.memories.get(actorId).ranking = selection;
    const { winnerId, eligibleIds, excluded, candidates } = selection;
    const winner = candidates.find((c) => c.id === winnerId);
    const ruledOut = excluded.filter((e) => candidates.find((c) => c.id === e.id).skills.includes(skill)).length;
    const entry = this.log(actorId, `Asked the network for ${skill}`, winner
      ? `${why}. ${winner.name} leads ${eligibleIds.length} eligible with ${winner.score}; ${ruledOut} ruled out.`
      : `${why}. Nobody qualifies.`, { found: { skill, winnerId }, tone: winner ? 'plain' : 'held' });
    this.network.selections.push(frozenCopy({ ...selection, seq: entry.seq, jobId: this.id, byId: actorId }));
    return actorId;
  }

  /** The job, not the agent, decides who must be independent and who is excluded. */
  rankFor(actorId, skill, needs) {
    const parties = [...new Set([this.requesterId, actorId])].map((id) => {
      const { name, owner } = this.network.registry.get(id);
      return { id, name, owner };
    });
    return this.network.rank({ skill, needs, independentFrom: parties, exclude: skill === 'receiving' ? this.failedWorkers : [] });
  }

  async send(actorId, { message, to, payload, why }) {
    if (this.stepMode && message !== 'accept') {
      await this.hold({ actorId, message, to, payload, why });
      if (!this.active) return actorId;
    }
    let assignment = this.openAssignmentOf(actorId);
    if (OPENS_ASSIGNMENT[message]) {
      const opened = this.openAssignment(actorId, message, to);
      if (opened.error) return this.refuse(actorId, opened.error);
      assignment = opened;
    }
    const { registry } = this.network;
    const envelope = registry.signAs(actorId, {
      id: this.network.nextMessageId(), jobId: this.id, assignmentId: assignment?.id ?? null,
      step: this.step, from: actorId, to, type: message, payload,
    });
    const result = this.network.receive(envelope);
    if (!result.ok) {
      if (OPENS_ASSIGNMENT[message]) this.assignments.delete(assignment.id);
      return this.refuse(actorId, result.reason);
    }
    return result.nextActor;
  }

  /** Re-checks eligibility at the moment of assignment, not only at discovery. */
  openAssignment(issuerId, message, assigneeId) {
    const skill = OPENS_ASSIGNMENT[message];
    const ranking = this.memories.get(issuerId).ranking;
    const subject = skill === 'review' ? this.openAssignmentOf(issuerId) : null;
    if (skill === 'receiving' && issuerId !== this.requesterId) return { error: 'Only the requester can assign receiving work' };
    if (skill === 'receiving' && this.attempts(skill).length >= MAX_RECEIVING_ATTEMPTS) return { error: 'The one allowed replacement was already used' };
    if (skill === 'review' && !subject?.claim) return { error: 'There is no claim to review' };
    if (!ranking || !this.rankFor(issuerId, skill, ranking.query.needs).eligibleIds.includes(assigneeId)) return { error: 'That partner is not eligible for this work' };
    const assignment = { id: `A${this.assignments.size + 1}`, skill, issuerId, assigneeId, subjectId: subject?.id ?? null, status: 'open', claim: null, result: null };
    this.assignments.set(assignment.id, assignment);
    return assignment;
  }

  /** Called by the network after a message passes verification. Returns who acts next. */
  apply({ from, to, type, payload, assignmentId }) {
    const assignment = this.assignments.get(assignmentId);
    this.step += 1;
    const tone = payload.result === 'supported' ? 'verified' : payload.result === 'discrepancy' ? 'blocked' : ['decline', 'evidence_request'].includes(type) || payload.result ? 'held' : 'plain';
    const reason = payload.reason
      ?? (type === 'claim' ? `${payload.acceptedUnits} units usable, citing ${payload.refs.join(' and ')}` : null)
      ?? payload.task ?? 'Signature, recipient and step verified';
    this.log(from, `${label(type)} → ${this.nameOf(to)}`, reason, { tone, message: { type, from, to }, ...(payload.result && { result: payload.result }), ...(payload.code && { code: payload.code }), refs: payload.refs ?? [] });
    this.memories.get(from)?.sent.push(type);

    if (type === 'claim') assignment.claim = frozenCopy(payload);
    if (KEEPS_TURN.has(type)) return from;

    if (OPENS_ASSIGNMENT[type]) {
      this.memories.set(to, freshMemory());
      this.memories.get(to).claim = this.assignments.get(assignment.subjectId)?.claim ?? null;
    } else if (type === 'verdict') {
      this.commit(assignment, payload);
    } else {
      assignment.status = 'closed';
      if (payload.code === 'cannot_do') this.failedWorkers.push(from);
    }
    const inbox = this.memories.get(to);
    Object.assign(inbox, { inbox: { from, type, payload }, ranking: null });
    return to;
  }

  /**
   * The server's objective check. Both the worker and the reviewer are compared
   * with the original records before any score moves.
   */
  commit(review, verdict) {
    const work = this.assignments.get(review.subjectId);
    review.status = 'closed';
    work.status = 'closed';
    const truth = assessCase(this.records);
    if (truth.status !== 'ok') return; // bad source data is nobody's fault

    const { workOk, reviewOk } = judge(work.claim, verdict, truth);
    const { receipt, inspection } = this.records;
    const evidence = [`${receipt.id}.deliveredUnits = ${receipt.deliveredUnits}`, `${inspection.id}.damagedUnits = ${inspection.damagedUnits}`];
    const change = this.score(work, workOk, evidence, [this.records]);
    this.score(review, reviewOk, evidence, [this.records, work.claim]);
    this.updateReplay(work, workOk, change, truth, evidence);

    if (!workOk) this.failedWorkers.push(work.assigneeId);
    if (!reviewOk) this.close('needs_review', 'The review disagrees with the server’s own check of the records');
    else if (workOk) this.verified = truth;
  }

  /** `work` is what was checked: the same work earns credit only once. */
  score(assignment, ok, evidence, work) {
    const { assigneeId: agentId, skill, id: assignmentId } = assignment;
    assignment.result = ok ? 'success' : 'failure';
    const change = this.network.ledger.record({ jobId: this.id, assignmentId, agentId, skill, outcome: assignment.result, source: 'verified', work: canonical(work), evidence });
    this.network.emit({
      kind: 'score', actor: 'Network', actorId: null, agentId,
      action: `${this.nameOf(agentId)}’s ${skill} score ${change.recorded ? 'updated' : 'unchanged'}`,
      reason: !change.recorded ? 'Correct, but this exact work already earned its credit' : ok ? 'Work matches the original records' : 'Work contradicts the original records',
      tone: ok ? 'verified' : 'blocked', delta: { skill, before: change.before, after: change.after }, refs: evidence,
    });
    return change;
  }

  updateReplay(work, ok, { before, after }, truth, evidence) {
    const { selections, ledger } = this.network;
    if (!this.replay) {
      const first = selections.find((s) => s.jobId === this.id && s.query.skill === work.skill);
      const cause = { agentId: work.assigneeId, ok, claim: work.claim, expectedUnits: truth.eligibleUnits, expectedPaise: truth.eligiblePaise, before, after, evidence };
      this.replay = buildReplay(first, (id) => ledger.standing(id, work.skill), cause);
    } else if (ok) {
      this.replay = addRecovery(this.replay, { agentId: work.assigneeId, before, after, eligiblePaise: truth.eligiblePaise });
    }
  }

  finish(actorId, { state, why, refs }) {
    if (actorId !== this.requesterId || !FINAL_STATES.has(state)) return this.refuse(actorId, 'Only the requester can close the job');
    if (state === 'completed' && !this.verified) return this.refuse(actorId, 'No independently verified claim exists');
    this.close(state, why, refs);
    return actorId;
  }

  close(state, reason, refs = []) {
    this.end({ state, reason, refs, recommendation: state === 'completed' ? this.verified : null });
    const titles = { completed: 'Recommendation issued', needs_review: 'Needs review', needs_context: 'More detail needed', answered: 'Records read' };
    this.log(this.requesterId, titles[state], reason, { tone: state === 'completed' ? 'verified' : 'held', refs, kind: 'final' });
  }

  /** A broken agent ends the job. The error is printed in the terminal, never shown or exported. */
  fail(actorId, error) {
    console.error(`${this.nameOf(actorId)} failed:`, error);
    this.close('needs_review', `${this.nameOf(actorId)} stopped working, so nothing was approved`);
  }

  /** Human Stop. Once this returns, nothing else in this job can commit. */
  stop() {
    if (!this.active) return false;
    this.end({ state: 'stopped', reason: 'Stopped by a person. Recorded history is kept.', refs: [], recommendation: null });
    this.network.emit({ kind: 'final', actor: 'You', actorId: null, action: 'Stopped the job', reason: 'Pending work cancelled. Late answers will be ignored.', tone: 'blocked' });
    return true;
  }

  /** Every ending passes through here: nothing stays open and nobody keeps waiting. */
  end(outcome) {
    this.state = outcome.state;
    this.outcome = frozenCopy(outcome);
    for (const a of this.assignments.values()) if (a.status === 'open') a.status = 'cancelled';
    this.release?.();
    this.markEnded();
  }

  /** Step mode: wait until a person lets this exact message go ahead. */
  hold(message) {
    this.holds += 1;
    this.state = 'paused';
    this.pending = { id: `${this.network.id}/${this.id}/${this.holds}`, ...message };
    const { promise, resolve } = Promise.withResolvers();
    this.release = () => {
      this.release = null;
      this.pending = null;
      if (this.state === 'paused') this.state = 'running';
      resolve();
    };
    this.onHold?.();
    return promise;
  }

  proceed() {
    this.release?.();
  }

  refuse(actorId, reason) {
    this.memories.get(actorId).error = reason;
    this.log(actorId, 'Action refused', reason, { tone: 'blocked' });
    return actorId;
  }

  isParticipant(agentId) {
    return agentId === this.requesterId || Boolean(this.openAssignmentOf(agentId));
  }

  openAssignmentOf(agentId) {
    return [...this.assignments.values()].findLast((a) => a.assigneeId === agentId && a.status === 'open');
  }

  attempts(skill) {
    return [...this.assignments.values()].filter((a) => a.skill === skill);
  }

  nameOf(agentId) {
    return this.network.registry.get(agentId).name;
  }

  log(actorId, action, reason, extra = {}) {
    return this.network.emit({ kind: 'action', tone: 'plain', actor: this.nameOf(actorId), actorId, action, reason, jobId: this.id, ...extra });
  }

  view() {
    const { id, request, stepMode, records, outcome, replay, failedWorkers, opened } = this;
    // An exercise that uses the holds itself is not waiting for a person.
    const pending = this.onHold ? null : this.pending;
    const state = this.state === 'paused' && !pending ? 'running' : this.state;
    return { id, request, state, active: this.active, turnId: this.active ? this.turnId : null, stepMode, records, pending, outcome, replay, failedWorkers: [...failedWorkers], opened: [...opened], assignments: [...this.assignments.values()].map((a) => ({ ...a })) };
  }
}
