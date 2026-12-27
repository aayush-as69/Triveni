// Trust Replay. The first selection of a job, ranked again with only the scores
// changed, so nothing else can explain a new winner. Pure and frozen: looking at
// a replay cannot send a message or move a score.
import { rankCandidates } from './discovery.js';
import { frozenCopy } from './freeze.js';

export function buildReplay(before, standingOf, cause) {
  const candidates = before.candidates.map((c) => ({ ...c, ...standingOf(c.id) }));
  const after = { ...before, candidates, ...rankCandidates(candidates, before.query) };
  return frozenCopy({ before, after, cause, recovery: null });
}

/** What really happened next. Kept apart from the comparison above. */
export function addRecovery(replay, recovery) {
  return frozenCopy({ ...replay, recovery });
}
