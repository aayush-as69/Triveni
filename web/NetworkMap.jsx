// Three lanes, one per role, flowing into one decision. Every mark comes from
// engine state: who was chosen, who was ruled out, and the latest message.
import { rupees } from '../engine/case.js';
import { shortReason } from './text.js';

const LANES = [
  { role: 'requester', skill: 'requesting', label: 'Requester', y: 64 },
  { role: 'worker', skill: 'receiving', label: 'Receiving specialist', y: 194 },
  { role: 'reviewer', skill: 'review', label: 'Independent reviewer', y: 324 },
];
const SLOTS = [50, 146, 242, 338];
const CHOSEN_X = 440;
const END = { x: 650, y: 194 };

function layout({ agents, job, selections }) {
  return LANES.map((lane) => {
    const chosenId = lane.role === 'requester' ? 'scout' : job?.assignments.findLast((a) => a.skill === lane.skill)?.assigneeId;
    const selection = selections.findLast((s) => s.query.skill === lane.skill && s.jobId === job?.id);
    const nodes = agents.filter((a) => a.role === lane.role)
      .sort((a, b) => b.standing[lane.skill].score - a.standing[lane.skill].score)
      .map((agent) => {
        const chosen = agent.id === chosenId;
        const failed = job?.assignments.some((a) => a.assigneeId === agent.id && a.result === 'failure');
        const reason = selection?.excluded.find((e) => e.id === agent.id)?.reasons[0];
        let note = '';
        if (failed) note = 'Claim rejected';
        else if (!agent.available) note = 'Unavailable';
        else if (chosen) note = lane.role === 'requester' ? '' : 'Chosen';
        else if (reason) note = shortReason(reason);
        else if (selection) note = 'Eligible';
        return { agent, chosen, failed, note, score: lane.role === 'requester' ? null : agent.standing[lane.skill].score };
      });
    let slot = 0;
    for (const node of nodes) {
      node.x = node.chosen ? CHOSEN_X : SLOTS[slot];
      if (!node.chosen) slot += 1;
      node.y = lane.y;
    }
    return { ...lane, nodes, chosen: nodes.find((n) => n.chosen) };
  });
}

export function NetworkMap({ desk, onSelect }) {
  const { job, events, agents } = desk;
  const lanes = layout(desk);
  const nodes = lanes.flatMap((l) => l.nodes);
  const verified = job?.state === 'completed';
  const message = job?.active ? events.findLast((e) => e.message && e.jobId === job.id)?.message : null;
  const seq = events.findLast((e) => e.message)?.seq;
  const accounts = agents.filter((a) => a.role === 'account').length;

  return (
    <section className="map" aria-label="Agent network">
      <svg viewBox="0 0 760 392" role="group" aria-label="Three roles flowing into one decision">
        {lanes.map(({ role, label, y, chosen }) => (
          <g key={role}>
            <text className="lane" x="14" y={y - 42}>{label}</text>
            {chosen ? (
              <path className={`stream ${verified ? 'verified' : ''} ${chosen.failed ? 'failed' : ''}`} d={`M${CHOSEN_X + 26} ${y}C${CHOSEN_X + 120} ${y} ${END.x - 90} ${END.y} ${END.x - 4} ${END.y}`} />
            ) : (
              <g className="open"><circle cx={CHOSEN_X} cy={y} r="24" /><text x={CHOSEN_X} y={y + 42}>Not chosen yet</text></g>
            )}
          </g>
        ))}
        <g className={`decision ${verified ? 'verified' : ''}`}>
          <rect x={END.x - 4} y={END.y - 30} width="104" height="60" />
          <text x={END.x + 48} y={END.y - 2}>{verified ? rupees(job.outcome.recommendation.eligiblePaise) : 'Decision'}</text>
          <text className="small" x={END.x + 48} y={END.y + 17}>{verified ? 'verified' : job && !job.active ? 'not issued' : 'pending'}</text>
        </g>
        {message && <Message key={seq} message={message} nodes={nodes} />}
        {nodes.map(({ agent, x, y, chosen, failed, note, score }) => (
          <g key={agent.id} className={`node ${chosen ? 'chosen' : ''} ${failed ? 'failed' : ''}`} transform={`translate(${x} ${y})`} role="button" tabIndex="0"
            aria-label={[agent.name, score, note].filter((part) => part !== null && part !== '').join(' ')}
            onClick={() => onSelect(agent.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(agent.id); } }}>
            <circle r="24" />
            <text className="name" y="42">{agent.name}{' '}</text>
            {score === null
              ? <path className="glass" d="M-9 -3a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0M2.5 2.5L9 9" />
              : <text className="score" y="6">{score}{' '}</text>}
            <text className="note" y="57">{note}</text>
          </g>
        ))}
      </svg>

      <div className="roles">
        {lanes.map((lane) => (
          <div key={lane.role}>
            <h3>{lane.label}</h3>
            {[...lane.nodes].sort((a, b) => b.chosen - a.chosen).map(({ agent, chosen, failed, note, score }) => (
              <button type="button" key={agent.id} className={`${chosen ? 'chosen' : ''} ${failed ? 'failed' : ''}`} onClick={() => onSelect(agent.id)}>
                <span>{agent.name}</span><span className="note">{note}</span><span className="score">{score ?? ''}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="hint">Numbers are trust scores. Select an agent to see its owner, permissions and evidence.{accounts > 0 && ` ${accounts} extra accounts exist here only to post ratings.`}</p>
    </section>
  );
}

function Message({ message: { type, from, to }, nodes }) {
  const a = nodes.find((n) => n.agent.id === from);
  const b = nodes.find((n) => n.agent.id === to);
  if (!a || !b) return null;
  const down = b.y > a.y ? 1 : -1;
  const y1 = a.y + 22 * down;
  const y2 = b.y - 28 * down;
  const bend = Math.max(a.x, b.x) + 62;
  const midY = (y1 + y2) / 2;
  return (
    <g className="message" aria-label={`${a.agent.name} to ${b.agent.name}: ${type}`}>
      <path pathLength="1" d={`M${a.x + 14} ${y1}Q${bend} ${midY} ${b.x + 14} ${y2}`} />
      <circle cx={b.x + 14} cy={y2} r="4" />
      <text x={bend - 18} y={midY + 5}>{type.replaceAll('_', ' ')}</text>
    </g>
  );
}
