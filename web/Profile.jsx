import { useEffect, useRef } from 'react';
import { StopButton } from './buttons.jsx';
import { portrait } from './team/Stage.jsx';

const PERSONALITY = {
  disha: 'Caring team leader. Calm, friendly and encouraging.',
  daksh: 'Curious problem solver. Casual, observant and practical.',
  sakshi: 'Intelligent investigator. Precise, confident and slightly witty.',
  dhruv: 'Dependable specialist. Quiet and straightforward.',
  samarth: 'Experienced colleague. Patient and reassuring.',
  dhwani: 'Cheerful reviewer. Energetic and expressive.',
  tej: 'Overconfident shortcut taker. Impatient and persuasive.',
  maya: 'Clever impersonator. Charming, and suspiciously confident.',
  gappu: 'Lovable show-off. Dramatic and funny.',
};

export function Profile({ desk, id, onClose, act }) {
  const dialog = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    dialog.current.showModal();
    // The agent can go away while its profile is open, so focus is handed back by hand.
    return () => (opener.isConnected ? opener : document.querySelector('main > section:not([hidden])')).focus({ preventScroll: true });
  }, []);
  const agent = desk.agents.find((a) => a.id === id);

  const selection = desk.selections.findLast((s) => s.candidates.find((c) => c.id === id)?.skills.includes(s.query.skill));
  const ruledOut = selection?.excluded.find((e) => e.id === id);
  let choice = 'Not considered in this job yet.';
  if (agent.role === 'requester') choice = 'Runs the job on behalf of the person asking.';
  else if (selection?.winnerId === id) choice = 'Chosen: the highest score among eligible agents.';
  else if (ruledOut) choice = `Ruled out: ${ruledOut.reasons.join('. ')}.`;
  else if (selection) choice = 'Eligible, but another agent ranked higher.';

  const latest = desk.events.findLast((e) => e.actorId === id);
  const { seeded, checked, lastChecked: last } = agent;

  return (
    <dialog ref={dialog} className="profile" onClose={onClose} aria-labelledby="profile-title" onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="profile-actions">
          <button type="button" onClick={() => dialog.current.close()}>Close</button>
          {desk.busy && <StopButton act={act} />}
        </div>
        <div className="profile-head">
          {portrait(id) && <img src={portrait(id)} alt="" width="104" height="104" />}
          <div>
            <h2 id="profile-title">{agent.name} {agent.hindi && <span lang="hi">{agent.hindi}</span>}</h2>
            {PERSONALITY[id] && <p className="hint">{PERSONALITY[id]}</p>}
          </div>
        </div>
        <p>{agent.bio}</p>
        <dl>
          <div><dt>Owner</dt><dd>{agent.owner}</dd></div>
          <div><dt>Agent ID</dt><dd><code>{agent.id}</code></dd></div>
          <div><dt>Key fingerprint</dt><dd><code>{agent.fingerprint}</code></dd></div>
          <div><dt>Allowed tools</dt><dd>{agent.tools.length ? agent.tools.map((t) => <code key={t}>{t}</code>) : 'None'}</dd></div>
        </dl>
        <h3>Trust by skill</h3>
        {agent.role === 'requester' ? <p>Disha is not scored. Nobody independent checks her part, so she earns nothing for it.</p> : agent.skills.length === 0 ? <p>This account offers no skill.</p> : (
          <table>
            <thead><tr><th scope="col">Skill</th><th scope="col" className="number">Score</th><th scope="col" className="number">Verified</th><th scope="col" className="number">Failed</th></tr></thead>
            <tbody>{agent.skills.map((s) => <tr key={s}><td>{s}</td><td className="number">{agent.standing[s].score}</td><td className="number">{agent.standing[s].successes}</td><td className="number">{agent.standing[s].failures}</td></tr>)}</tbody>
          </table>
        )}
        {agent.role !== 'requester' && <p>{seeded} fictional starting {seeded === 1 ? 'outcome' : 'outcomes'}, {checked} earned in this demo.</p>}
        <h3>Last verified collaboration</h3>
        <p>{last ? `${last.jobId}, ${last.skill}: ${last.outcome}. Evidence: ${last.evidence.join(', ')}.` : 'None in this demo yet.'}</p>
        <h3>Selection</h3>
        <p>{choice}</p>
        <h3>Latest decision</h3>
        <p>{latest ? `${latest.action}. ${latest.reason}` : 'No action yet.'}</p>
        {id in desk.switches && (
          <label className="check"><input type="checkbox" checked={desk.switches[id]} disabled={desk.busy} onChange={(e) => act('availability', { id, available: e.target.checked })} /> {desk.exercise ? 'Available for your own checks' : 'Available for work'}</label>
        )}
      </div>
    </dialog>
  );
}
