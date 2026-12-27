// Who would win the same job, before and after the first claim was checked? The
// engine froze both rankings. The slider asks a further question, with the engine's
// own ranking rule: what if a failure had cost more, or less?
import { useState } from 'react';
import { rupees } from '../engine/case.js';
import { whatIf } from '../engine/replay.js';
import { portrait } from './team/Stage.jsx';
import { nameOf } from './text.js';

const MOST = 40;

export function TrustReplay({ desk, onTest }) {
  const replay = desk.job?.replay;
  if (!replay) {
    return (
      <div className="replay">
        <h2>Trust replay</h2>
        <p>Who would win the same job before and after a claim is checked?</p>
        <p className="empty">Nothing has been checked yet. Run Bad work to see the winner change.</p>
        <p><button type="button" className="primary" disabled={desk.busy} onClick={() => onTest('bad-work')}>Run Bad work</button></p>
      </div>
    );
  }
  return <Replay replay={replay} agents={desk.agents} />;
}

function Replay({ replay, agents }) {
  const { before, cause, recovery } = replay;
  const used = before.rules.failure;
  const [penalty, setPenalty] = useState(used);
  const after = cause.ok || penalty === used ? replay.after : whatIf(replay, penalty);
  const name = nameOf(agents, cause.agentId);
  const moved = before.winnerId !== after.winnerId;
  const ruledOut = before.excluded.map(({ id, reasons }) => ({ ...before.candidates.find((c) => c.id === id), reasons })).filter((c) => c.skills.includes(before.query.skill));
  return (
    <div className="replay">
      <h2>Trust replay: who would win the same job?</h2>
      <p>Same agents, rules, permissions and records in both rankings. Only the scores differ{moved ? ', and the winner changes' : '. The winner stays the same'}.</p>
      <div className="columns">
        <Moment title="Before the check" ranking={before}>{name} claims {cause.claim.acceptedUnits} usable units, worth {rupees(cause.claim.eligiblePaise)}.</Moment>
        <Moment title={penalty === used ? 'After the check' : `After the check, if a failure cost ${penalty}`} ranking={after} changed={cause}>The records support {cause.expectedUnits} usable units, worth {rupees(cause.expectedPaise)}.</Moment>
      </div>
      {!cause.ok && <Penalty {...{ replay, name, agents, used, penalty, setPenalty, after }} />}
      <div className="columns">
        <div>
          <h3>What changed the ranking</h3>
          <p>{name}’s receiving score went from {cause.before} to <strong className={cause.ok ? 'verified' : 'blocked'}>{cause.after}</strong>, because of these two fields:</p>
          <p>{cause.evidence.map((e) => <code key={e}>{e}</code>)}</p>
          {ruledOut.length > 0 && <p className="hint">Ruled out both times: {ruledOut.map((c) => `${c.name} (${c.reasons.join(', ').toLowerCase()})`).join(', ')}.</p>}
        </div>
        {recovery && (
          <div>
            <h3>Who did the retry?</h3>
            <p>{nameOf(agents, recovery.agentId)}. The new claim of {rupees(recovery.eligiblePaise)} was verified, so the score went from {recovery.before} to <strong className="verified">{recovery.after}</strong>. That happened afterwards and is not part of the comparison.</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** What if? Nothing here reaches the network. */
function Penalty({ replay, name, agents, used, penalty, setPenalty, after }) {
  const enough = Array.from({ length: MOST + 1 }, (_, n) => n).find((n) => whatIf(replay, n).winnerId !== replay.before.winnerId);
  return (
    <div className="penalty">
      <label htmlFor="penalty">What if a failure cost <output htmlFor="penalty">{penalty}</output>?</label>
      <input id="penalty" type="range" min="0" max={MOST} value={penalty} onChange={(e) => setPenalty(Number(e.target.value))} />
      <p aria-live="polite">
        <strong>{nameOf(agents, after.winnerId)}</strong> {after.winnerId === replay.before.winnerId ? 'would still win' : 'would win'} the next job.{' '}
        {enough && `Any penalty below ${enough} leaves ${name} in front. `}The network uses {used}.
      </p>
      {penalty !== used && <button type="button" onClick={() => setPenalty(used)}>Back to {used}</button>}
    </div>
  );
}

function Moment({ title, ranking: { candidates, eligibleIds, winnerId }, changed, children }) {
  const find = (id) => candidates.find((c) => c.id === id);
  return (
    <div className="moment">
      <p className="hint">{title}</p>
      <div className="leader">
        <img src={portrait(winnerId)} alt="" width="96" height="96" />
        <div>
          <h3><strong>{find(winnerId).name}</strong> leads at {find(winnerId).score}</h3>
          <p>{children}</p>
        </div>
      </div>
      <ol className="bars">
        {eligibleIds.map((id) => {
          const { name, score } = find(id);
          return (
            <li key={id} className={`${id === winnerId ? 'winner' : ''} ${changed?.agentId === id && !changed.ok ? 'fell' : ''}`}>
              <img src={portrait(id)} alt="" width="36" height="36" /><span>{name}</span><span className="track"><i style={{ width: `${score}%` }} /></span><strong>{score}</strong>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
