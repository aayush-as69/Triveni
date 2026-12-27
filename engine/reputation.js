// Reputation is derived from an append-only list of checked outcomes.
// Nothing can write a score directly.

export const RULES = Object.freeze({ base: 50, success: 5, failure: 20, min: 0, max: 100 });

export class Ledger {
  #entries = [];
  #paid = new Set();

  constructor(rules = RULES) {
    this.rules = Object.freeze({ ...RULES, ...rules });
  }

  /**
   * One terminal outcome per assigned contribution. A second attempt to record
   * the same job + assignment changes nothing.
   */
  record({ jobId, assignmentId, agentId, skill, outcome, source, evidence = [] }) {
    if (outcome !== 'success' && outcome !== 'failure') throw new Error(`Unknown outcome: ${outcome}`);
    const key = `${jobId}/${assignmentId}`;
    const before = this.standing(agentId, skill).score;
    if (this.#paid.has(key)) return { recorded: false, before, after: before };
    this.#paid.add(key);
    this.#entries.push(Object.freeze({ jobId, assignmentId, agentId, skill, outcome, source, evidence: Object.freeze([...evidence]) }));
    return { recorded: true, before, after: this.standing(agentId, skill).score };
  }

  standing(agentId, skill) {
    const mine = this.#entries.filter((e) => e.agentId === agentId && e.skill === skill);
    const successes = mine.filter((e) => e.outcome === 'success').length;
    const failures = mine.length - successes;
    const { base, success, failure, min, max } = this.rules;
    const score = Math.min(max, Math.max(min, base + success * successes - failure * failures));
    return { score, successes, failures };
  }

  entries(agentId) {
    return this.#entries.filter((e) => !agentId || e.agentId === agentId);
  }
}
