// What the network picture says, worked out only from engine state: who holds the
// turn, who was chosen, whose claim was rejected, who took over, how each score
// moved, and which messages were refused at the door.
import { rupees } from '../engine/case.js';

const LANES = [
  { role: 'requester', skill: 'requesting', label: 'Requester' },
  { role: 'worker', skill: 'receiving', label: 'Receiving specialist' },
  { role: 'reviewer', skill: 'review', label: 'Independent reviewer' },
];

export function describeNetwork({ agents, job, events, selections }) {
  const here = events.filter((e) => e.jobId === (job?.id ?? null));
  return {
    lanes: LANES.map((lane) => describeLane(lane, { agents, job, here, selections })),
    refused: here.filter((e) => e.refused).map((e) => ({ seq: e.seq, name: e.actor, type: e.refused.type, as: e.refused.as })),
    handover: latestHandover(job, here),
  };
}

function describeLane({ role, skill, label }, { agents, job, here, selections }) {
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
      id: agent.id, name: agent.name, chosen, failed, working, waiting: working && Boolean(job.pending), note,
      score: role === 'requester' ? null : agent.standing[skill].score,
      change: scoreChange(here, agent.id),
    };
  }).sort((a, b) => b.score - a.score);

  return {
    role, label,
    chosen: all.find((a) => a.chosen) ?? null,
    failed: all.filter((a) => a.failed && !a.chosen),
    others: all.filter((a) => !a.failed && !a.chosen),
  };
}

function scoreChange(here, agentId) {
  const moves = here.filter((e) => e.kind === 'score' && e.agentId === agentId);
  return moves.length ? moves.at(-1).delta.after - moves[0].delta.before : 0;
}

/** The message waiting for a person, or the last one that was delivered. */
function latestHandover(job, here) {
  if (!job?.active) return null;
  if (job.pending) return { from: job.pending.actorId, to: job.pending.to, type: job.pending.message, waiting: true, id: job.pending.id };
  const event = here.findLast((e) => e.message);
  return event ? { ...event.message, waiting: false, id: event.seq } : null;
}

export const signed = (change) => (change > 0 ? `+${change}` : `−${Math.abs(change)}`);

/** Short form of an exclusion reason for tight spaces. */
function shortReason(reason) {
  if (reason.startsWith('Not permitted')) return 'No permission';
  if (reason.startsWith('Same owner')) return 'Same owner';
  if (reason.startsWith('Failed')) return 'Failed this job';
  return reason;
}
