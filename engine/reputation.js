// Reputation is derived from an append-only list of checked outcomes.
// Nothing can write a score directly.

export const RULES = Object.freeze({ base: 50, success: 5, failure: 20, min: 0, max: 100 });

export class Ledger {
  #entries = [];
  #contributions = new Set();
  #credited = new Set();

  constructor(rules = RULES) {
    this.rules = Object.freeze({ ...RULES, ...rules });
  }

  /**
   * One outcome per assigned contribution. A success is also credited only once
   * for the same `work`, so repeating an easy job earns nothing. A failure
   * always counts.
   */
  record({ jobId, assignmentId, agentId, skill, outcome, source, work = null, evidence = [] }) {
    if (outcome !== 'success' && outcome !== 'failure') throw new Error(`Unknown outcome: ${outcome}`);
    const before = this.standing(agentId, skill).score;
    const unchanged = { recorded: false, before, after: before };

    const contribution = `${jobId}/${assignmentId}`;
    if (this.#contributions.has(contribution)) return unchanged;
    this.#contributions.add(contribution);

    if (outcome === 'success' && work) {
      const credit = `${agentId}/${skill}/${work}`;
      if (this.#credited.has(credit)) return unchanged;
      this.#credited.add(credit);
    }
    this.#entries.push(Object.freeze({ jobId, assignmentId, agentId, skill, outcome, source, evidence: Object.freeze([...evidence]) }));
    return { recorded: true, before, after: this.standing(agentId, skill).score };
  }

  /**
   * Outcomes are applied in order and kept between min and max at every step,
   * so a checked failure always costs its full amount, even at the top.
   */
  standing(agentId, skill) {
    const { base, success, failure, min, max } = this.rules;
    const standing = { score: base, successes: 0, failures: 0 };
    for (const entry of this.#entries) {
      if (entry.agentId !== agentId || entry.skill !== skill) continue;
      const ok = entry.outcome === 'success';
      standing[ok ? 'successes' : 'failures'] += 1;
      standing.score = Math.min(max, Math.max(min, standing.score + (ok ? success : -failure)));
    }
    return standing;
  }

  entries(agentId) {
    return this.#entries.filter((e) => !agentId || e.agentId === agentId);
  }
}
