// Who stands where in the network, worked out only from engine state: who was chosen
// for each job, whose claim was rejected, who took over, who was passed over and why,
// and how each score moved.
import { rupees } from '../engine/case.js';

const LANES = [
  { role: 'requester', skill: 'requesting' },
  { role: 'worker', skill: 'receiving' },
  { role: 'reviewer', skill: 'review' },
];

/** One entry each for the coordinator, the workers and the reviewers. */
export function describeLanes({ agents, job, events, selections }) {
  const here = events.filter((e) => e.jobId === (job?.id ?? null));
  return LANES.map((lane) => describeLane(lane, { agents, job, here, selections }));
}

function describeLane({ role, skill }, { agents, job, here, selections }) {
  const work = job?.assignments.filter((a) => a.skill === skill) ?? [];
  const selection = selections.findLast((s) => s.query.skill === skill);
  const chosenId = role === 'requester' ? agents.find((a) => a.role === role).id : work.at(-1)?.assigneeId;
  const tookOver = work.some((a) => a.result === 'failure' && a.assigneeId !== chosenId);

  const all = agents.filter((a) => a.role === role).map((agent) => {
    const mine = work.findLast((a) => a.assigneeId === agent.id);
    const chosen = agent.id === chosenId;
    const failed = mine?.result === 'failure';
    const working = job?.turnId === agent.id;
    const reason = selection?.excluded.find((e) => e.id === agent.id)?.reasons[0];
    let note = selection ? 'Eligible' : '';
    if (failed) note = mine.claim ? `${rupees(mine.claim.eligiblePaise)} rejected` : 'Review rejected';
    else if (working) note = job.pending ? 'Waiting for you' : 'Working now';
    else if (chosen) note = role === 'requester' ? '' : (tookOver && 'Took over') || (mine.result && 'Verified') || 'Chosen';
    else if (!agent.available) note = 'Unavailable';
    else if (reason) note = shortReason(reason);
    return {
      id: agent.id, name: agent.name, chosen, failed, note,
      score: role === 'requester' ? null : agent.standing[skill].score,
      change: scoreChange(here, agent.id),
    };
  }).sort((a, b) => b.score - a.score);

  return {
    role,
    chosen: all.find((a) => a.chosen) ?? null,
    failed: all.filter((a) => a.failed && !a.chosen),
    others: all.filter((a) => !a.failed && !a.chosen),
  };
}

function scoreChange(here, agentId) {
  const moves = here.filter((e) => e.kind === 'score' && e.agentId === agentId);
  return moves.length ? moves.at(-1).delta.after - moves[0].delta.before : 0;
}

export const signed = (change) => (change > 0 ? `+${change}` : `−${Math.abs(change)}`);

/** Short form of an exclusion reason, for under a name. */
function shortReason(reason) {
  if (reason.startsWith('Not permitted')) return 'No permission';
  if (reason.startsWith('Same owner')) return 'Same owner';
  if (reason.startsWith('Failed')) return 'Failed this job';
  return reason;
}
