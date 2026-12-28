// The desk as it was at an earlier moment, worked out from the record alone. The replay
// and the conversation both use this, so they can only show what really happened.

const OPENS_WORK = new Set(['assign', 'review_request']);
const KEEPS_TURN = new Set(['accept', 'claim']);

const ofThisRun = ({ events, job }) => events.filter((e) => e.jobId === (job?.id ?? null));

/** The moments of a run: each event together with the scores it moved, as a sequence number. */
export function momentsOf(desk) {
  const here = ofThisRun(desk);
  return here.filter((_, k) => here[k + 1]?.kind !== 'score').map((e) => e.seq);
}

/** The desk right after the event with this number. */
export function rewind(desk, seq) {
  const later = ofThisRun(desk).filter((e) => e.seq > seq);
  if (later.length === 0) return desk;
  const { job, exercise, attempts } = desk;
  const past = { ...desk, busy: true, events: desk.events.filter((e) => e.seq <= seq), selections: desk.selections.filter((s) => s.seq <= seq), agents: agentsBefore(desk, later) };
  const report = attempts[exercise?.id]?.report;
  if (exercise && (!report || report.jobId === (job?.id ?? null))) past.exercise = { ...exercise, status: 'running' };
  if (job) past.job = jobAt(job, ofThisRun(past));
  return past;
}

function agentsBefore({ agents, selections }, later) {
  return agents.map((agent) => ({
    ...agent,
    available: selections[0]?.candidates.find((c) => c.id === agent.id)?.available ?? agent.available,
    standing: Object.fromEntries(Object.entries(agent.standing).map(([skill, standing]) => {
      const next = later.find((e) => e.kind === 'score' && e.agentId === agent.id && e.delta.skill === skill);
      return [skill, next ? { ...standing, score: next.delta.before } : standing];
    })),
  }));
}

function jobAt(job, here) {
  const opened = here.filter((e) => OPENS_WORK.has(e.message?.type)).length;
  const scoresOf = (id) => here.filter((e) => e.kind === 'score' && e.agentId === id).length;
  const assignments = job.assignments.slice(0, opened).map((a, k) => {
    const before = job.assignments.slice(0, k).filter((b) => b.assigneeId === a.assigneeId && b.result).length;
    const checked = Boolean(a.result) && scoresOf(a.assigneeId) > before;
    const claimed = here.some((e) => e.message?.type === 'claim' && e.message.from === a.assigneeId);
    return { ...a, status: checked ? a.status : 'open', result: checked ? a.result : null, claim: claimed ? a.claim : null };
  });
  const last = here.findLast((e) => e.actorId);
  const turnId = last.message && !KEEPS_TURN.has(last.message.type) ? last.message.to : last.actorId;
  return { ...job, state: 'running', active: true, outcome: null, replay: null, pending: null, turnId, assignments };
}
