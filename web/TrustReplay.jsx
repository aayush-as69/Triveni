// Read-only. Both rankings were computed and frozen by the engine; switching
// between them sends nothing and changes nothing.
import { useState } from 'react';
import { rupees } from '../engine/case.js';
import { RankingTable } from './Rankings.jsx';
import { nameOf } from './text.js';

export function TrustReplay({ job, agents }) {
  const [view, setView] = useState('after');
  const replay = job?.replay;
  if (!replay) {
    return (
      <section className="replay" aria-labelledby="replay-title">
        <h2 id="replay-title">Trust Replay</h2>
        <p className="empty">Once a claim is checked, this shows who would win the same job before and after. Run the bad work attack to see the winner change.</p>
      </section>
    );
  }
  const { cause, recovery } = replay;
  const name = nameOf(agents, cause.agentId);
  const winner = (v) => nameOf(agents, replay[v].winnerId);
  const changed = replay.before.winnerId !== replay.after.winnerId;
  return (
    <section className="replay" aria-labelledby="replay-title">
      <h2 id="replay-title">Trust Replay</h2>
      <p>Imagine the same job arriving fresh. Same agents, rules, permissions and records. Only the scores differ.</p>
      <div className="columns">
        <div>
          <div className="switch" role="group" aria-label="Point in time">
            <button type="button" aria-pressed={view === 'before'} onClick={() => setView('before')}>{cause.ok ? 'Before' : 'Before failure'}</button>
            <button type="button" aria-pressed={view === 'after'} onClick={() => setView('after')}>After verification</button>
          </div>
          <p className="winner-line"><strong>{winner(view)}</strong> would get the job.</p>
          <RankingTable selection={replay[view]} />
        </div>
        <div>
          <h3>What changed it</h3>
          <dl>
            <div><dt>{name} claimed</dt><dd>{cause.claim.acceptedUnits} units, {rupees(cause.claim.eligiblePaise)}</dd></div>
            <div><dt>The records support</dt><dd>{cause.expectedUnits} units, {rupees(cause.expectedPaise)}</dd></div>
            <div><dt>Exact fields</dt><dd>{cause.evidence.map((e) => <code key={e}>{e}</code>)}</dd></div>
            <div><dt>{name}’s receiving score</dt><dd className={cause.ok ? 'verified' : 'blocked'}>{cause.before} → {cause.after}</dd></div>
          </dl>
          <p>{changed ? `The first pick moves from ${winner('before')} to ${winner('after')} because of the score alone.` : `The first pick stays ${winner('after')}.`}</p>
          {recovery && (
            <>
              <h3>What actually happened next</h3>
              <p>{nameOf(agents, recovery.agentId)} took the retry, its {rupees(recovery.eligiblePaise)} claim was verified, and its score went from {recovery.before} to {recovery.after}. That gain is not part of the comparison.</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
