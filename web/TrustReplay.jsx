// Read-only. The engine ranked the same candidates twice and froze both results.
// They stand side by side, so there is no view to switch and nothing to reset.
import { rupees } from '../engine/case.js';
import { nameOf } from './text.js';

export function TrustReplay({ desk: { job, agents } }) {
  const replay = job?.replay;
  if (!replay) {
    return (
      <section className="replay" id="replay" aria-labelledby="replay-title">
        <h2 id="replay-title">Trust Replay</h2>
        <p className="empty">Who would win the same job before and after a claim is checked? Run Bad work to see the winner change.</p>
      </section>
    );
  }
  const { before, after, cause, recovery } = replay;
  const name = nameOf(agents, cause.agentId);
  const moved = before.winnerId !== after.winnerId;
  const ruledOut = before.excluded.map(({ id, reasons }) => ({ ...before.candidates.find((c) => c.id === id), reasons })).filter((c) => c.skills.includes(before.query.skill));
  return (
    <section className="replay" id="replay" tabIndex={-1} aria-labelledby="replay-title">
      <h2 id="replay-title">Trust Replay: who would win the same job?</h2>
      <p>Same agents, rules, permissions and records in both rankings. Only the scores differ{moved ? ', and the winner changes' : '. The winner stays the same'}.</p>
      <div className="columns">
        <Moment title="Before the check" ranking={before}>{name} claims {cause.claim.acceptedUnits} usable units, worth {rupees(cause.claim.eligiblePaise)}.</Moment>
        <Moment title="After the check" ranking={after} changed={cause}>The records support {cause.expectedUnits} usable units, worth {rupees(cause.expectedPaise)}.</Moment>
        <div>
          <h3>What changed the ranking</h3>
          <p>{name}’s receiving score went from {cause.before} to <strong className={cause.ok ? 'verified' : 'blocked'}>{cause.after}</strong>, because of these two fields:</p>
          <p>{cause.evidence.map((e) => <code key={e}>{e}</code>)}</p>
          {ruledOut.length > 0 && <p className="hint">Ruled out both times: {ruledOut.map((c) => `${c.name} (${c.reasons.join(', ').toLowerCase()})`).join(', ')}.</p>}
        </div>
        {recovery && (
          <div>
            <h3>Who did the retry?</h3>
            <p>{nameOf(agents, recovery.agentId)}. Its {rupees(recovery.eligiblePaise)} claim was verified, so it went from {recovery.before} to <strong className="verified">{recovery.after}</strong>. That happened afterwards and is not part of the comparison.</p>
          </div>
        )}
      </div>
    </section>
  );
}

function Moment({ title, ranking: { candidates, eligibleIds, winnerId }, changed, children }) {
  const find = (id) => candidates.find((c) => c.id === id);
  return (
    <div className={`moment ${changed && !changed.ok ? 'after' : ''}`}>
      <p className="hint">{title}</p>
      <h3><strong>{find(winnerId).name}</strong> leads at {find(winnerId).score}</h3>
      <p>{children}</p>
      <ol className="bars">
        {eligibleIds.map((id) => {
          const { name, score } = find(id);
          return (
            <li key={id} className={`${id === winnerId ? 'winner' : ''} ${changed?.agentId === id && !changed.ok ? 'fell' : ''}`}>
              <span>{name}</span><span className="track"><i style={{ width: `${score}%` }} /></span><strong>{score}</strong>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
