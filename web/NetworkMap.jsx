// The centrepiece: three lanes, one per role, flowing into one decision. With
// enough room it is a drawing, otherwise the same facts become rows of buttons.
import { rupees } from '../engine/case.js';
import { describeNetwork, signed } from './network.js';
import { nameOf } from './text.js';

const LANE_Y = { requester: 56, worker: 170, reviewer: 284 };
const SLOTS = [50, 146, 242, 338];
const CHOSEN_X = 446;
const END = { x: 648, y: LANE_Y.worker };

export function NetworkMap({ desk, onSelect }) {
  const network = describeNetwork(desk);
  return (
    <section className="map" aria-labelledby="map-title">
      <div className="map-head">
        <h2 id="map-title">Agent network</h2>
        <p className="hint">The number is a trust score. Select an agent for its owner, permissions and evidence.</p>
      </div>
      <Drawing network={network} job={desk.job} onSelect={onSelect} />
      <Rows network={network} agents={desk.agents} onSelect={onSelect} />
    </section>
  );
}

/** Chosen agents share one column. A failed one stands next to its replacement. */
function place(lanes) {
  return lanes.flatMap(({ role, chosen, failed, others }) => {
    const y = LANE_Y[role];
    return [
      ...others.map((agent, i) => ({ ...agent, x: SLOTS[i], y })),
      ...failed.map((agent, i) => ({ ...agent, x: SLOTS.at(-1 - i), y })),
      ...(chosen ? [{ ...chosen, x: CHOSEN_X, y }] : []),
    ];
  });
}

function Drawing({ network, job, onSelect }) {
  const { lanes, refused, handover } = network;
  const nodes = place(lanes);
  const verified = job?.state === 'completed';
  const amount = verified ? rupees(job.outcome.recommendation.eligiblePaise) : '';
  return (
    <svg viewBox="0 0 760 346" role="group" aria-label="Three roles flowing into one decision">
      {lanes.map(({ role, label, chosen, failed }) => {
        const y = LANE_Y[role];
        return (
          <g key={role}>
            <text className="lane" x="14" y={y - 35}>{label}</text>
            {chosen ? (
              <path className={`stream ${verified ? 'verified' : ''} ${chosen.failed ? 'broken' : ''}`} d={`M${CHOSEN_X + 27} ${y}C${CHOSEN_X + 112} ${y} ${END.x - 92} ${END.y} ${END.x - 4} ${END.y}`} />
            ) : (
              <g className="empty-seat"><circle cx={CHOSEN_X} cy={y} r="24" /><text x={CHOSEN_X} y={y + 40}>Not chosen yet</text></g>
            )}
            {chosen && failed.length > 0 && <path className="replaced" d={`M${SLOTS.at(-1) + 28} ${y}H${CHOSEN_X - 33}m-7 -6l7 6l-7 6`} />}
          </g>
        );
      })}
      <g className={`decision ${verified ? 'verified' : ''}`}>
        <rect x={END.x - 4} y={END.y - 32} width="112" height="64" />
        <text x={END.x + 52} y={END.y - 1}>{verified ? (amount.length <= 9 && amount) || 'Verified' : 'Decision'}</text>
        <text className="small" x={END.x + 52} y={END.y + 18}>{verified ? (amount.length <= 9 && 'verified') || 'amount above' : (!job && 'not started') || (job.active ? 'pending' : 'not issued')}</text>
      </g>
      {refused.length > 0 && <Refused messages={refused.slice(-5)} />}
      {nodes.map((node) => <Node key={node.id} {...node} onSelect={onSelect} />)}
      {handover && <Handover key={handover.id} {...handover} nodes={nodes} />}
    </svg>
  );
}

function Node({ id, name, x, y, chosen, failed, working, waiting, note, score, change, onSelect }) {
  const label = [name, score, note, change ? signed(change) : ''].filter((part) => part !== null && part !== '').join(' ');
  return (
    <g className={`node ${chosen ? 'chosen' : ''} ${failed ? 'failed' : ''}`} transform={`translate(${x} ${y})`} role="button" tabIndex="0" aria-label={label}
      onClick={() => onSelect(id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(id); } }}>
      {working && <circle className={waiting ? 'ring waiting' : 'ring'} r="30" />}
      <circle r="24" />
      <text className="name" y="40">{name}{' '}</text>
      {score === null
        ? <path className="glass" d="M-9 -3a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0M2.5 2.5L9 9" />
        : <text className="score" y="6">{score}{' '}</text>}
      <text className="note" y="55">{note}{' '}</text>
      {change !== 0 && (
        <g className={`change ${change > 0 ? 'up' : 'down'}`} transform="translate(-25 -20)"><rect x="-18" y="-10" width="36" height="20" rx="3" /><text y="5">{signed(change)}</text></g>
      )}
    </g>
  );
}

/** Messages that never got in: drawn outside the network, stopped by a bar. */
function Refused({ messages }) {
  const y = LANE_Y.requester - 4;
  const xs = messages.map((_, i) => 176 + i * 42);
  return (
    <g className="refused" role="img" aria-label={`Refused: ${messages.map(refusedText).join('; ')}`}>
      <text className="lane" x="156" y="20">Refused</text>
      {messages.map(({ seq, name, as }, i) => (
        <g key={seq} transform={`translate(${xs[i]} ${y})`}>
          <circle r="12" /><path d="M-4 -4l8 8m0 -8l-8 8" />
          <text y="28">{name}</text>
          {as && <text y="43">posing as {as}</text>}
        </g>
      ))}
      <path className="wall" d={`M${xs.at(-1) + 18} ${y}H${CHOSEN_X - 42}`} /><path d={`M${CHOSEN_X - 38} ${y - 13}v26`} />
    </g>
  );
}

const refusedText = ({ name, type, as }) => `${name}, ${type}${as ? `, posing as ${as}` : ''}`;
const words = (type) => type.replaceAll('_', ' ');

function Handover({ from, to, type, waiting, nodes }) {
  const a = nodes.find((n) => n.id === from);
  const b = nodes.find((n) => n.id === to);
  if (!a || !b) return null;
  const { path, end, text } = a.x === b.x ? besideTheColumn(a, b) : acrossTheLane(a, b);
  return (
    <g className={`handover ${waiting ? 'waiting' : ''}`} aria-hidden="true">
      <path pathLength={waiting ? undefined : 1} d={path} />
      <circle cx={end.x} cy={end.y} r="4.5" />
      <text x={text.x} y={text.y}>{words(type)}{waiting && '?'}</text>
    </g>
  );
}

/** Between two chosen agents: a curve on the right, wide enough to pass the middle lane. */
function besideTheColumn(a, b) {
  const down = b.y > a.y ? 1 : -1;
  const start = { x: a.x + 16, y: a.y + 21 * down };
  const end = { x: b.x + 16, y: b.y - 30 * down };
  const bend = { x: a.x + (Math.abs(a.y - b.y) > LANE_Y.worker ? 160 : 66), y: (start.y + end.y) / 2 };
  return { path: `M${start.x} ${start.y}Q${bend.x} ${bend.y} ${end.x} ${end.y}`, end, text: { x: (start.x + bend.x) / 2 + 9, y: bend.y + 5 } };
}

/** To a candidate who is not chosen yet: down into the gap between lanes, then left. */
function acrossTheLane(a, b) {
  const gap = b.y - 28;
  const end = { x: b.x + 20, y: b.y - 20 };
  return {
    path: `M${a.x - 20} ${a.y + 20}C${a.x - 130} ${a.y + 26} ${b.x + 230} ${gap} ${b.x + 130} ${gap}H${b.x + 38}Q${b.x + 26} ${gap} ${end.x} ${end.y}`,
    end, text: { x: a.x - 150, y: a.y + 14 },
  };
}

function Rows({ network: { lanes, refused, handover }, agents, onSelect }) {
  return (
    <div className="rows">
      {handover && <p className={`latest ${handover.waiting ? 'held' : 'verified'}`}>{handover.waiting ? 'Waiting: ' : 'Latest: '}{nameOf(agents, handover.from)} to {nameOf(agents, handover.to)}, {words(handover.type)}</p>}
      {refused.length > 0 && <p className="latest blocked">Refused: {refused.map(refusedText).join('; ')}</p>}
      {lanes.map(({ role, label, chosen, failed, others }) => (
        <div key={role}>
          <h3>{label}</h3>
          {failed.map((agent) => <Row key={agent.id} {...agent} onSelect={onSelect} />)}
          {chosen ? <Row {...chosen} onSelect={onSelect} /> : <p className="hint">Not chosen yet</p>}
          {others.length > 0 && (
            <details>
              <summary>{others.length} {chosen ? 'other' : 'possible'} {others.length === 1 ? 'agent' : 'agents'}</summary>
              {others.map((agent) => <Row key={agent.id} {...agent} onSelect={onSelect} />)}
            </details>
          )}
        </div>
      ))}
    </div>
  );
}

function Row({ id, name, chosen, failed, working, waiting, note, score, change, onSelect }) {
  return (
    <button type="button" className={`row ${chosen ? 'chosen' : ''} ${failed ? 'failed' : ''} ${working ? 'working' : ''} ${waiting ? 'waiting' : ''}`} onClick={() => onSelect(id)}>
      <span className="name">{name}</span>
      {note && <span className="note">{note}</span>}
      {change !== 0 && <span className={`change ${change > 0 ? 'up' : 'down'}`}>{signed(change)}</span>}
      <span className="score">{score}</span>
    </button>
  );
}
