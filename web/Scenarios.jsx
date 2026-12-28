// The three attacks, each with the face of the agent behind it.
import { portrait } from './team/Stage.jsx';

/** `onNear` hears who may be needed in a moment, so that character can load early. */
export function Scenarios({ desk: { busy, exercises, attempts }, starting, onTest, onNear }) {
  return (
    <section id="scenarios" className="scenarios" tabIndex={-1} aria-labelledby="scenarios-title">
      <div>
        <h2 id="scenarios-title">Test scenarios</h2>
        <p>Send in a bad agent and watch the network handle it.</p>
      </div>
      {exercises.map(({ id, title, actor, short }) => (
        <button type="button" key={id} disabled={busy} onClick={() => onTest(id)} onPointerEnter={() => onNear(actor)} onFocus={() => onNear(actor)}>
          <img src={portrait(actor)} alt="" width="64" height="64" />
          <span><strong>{title}</strong> {starting === id && !busy ? <span>Starting…</span> : <Outcome attempt={attempts[id]} otherwise={short} />}</span>
        </button>
      ))}
    </section>
  );
}

function Outcome({ attempt, otherwise }) {
  if (attempt?.status === 'running') return <span>Running…</span>;
  if (attempt?.status === 'stopped') return <span className="held">Stopped, no result</span>;
  if (attempt?.status === 'failed') return <span className="blocked">Broke, no result</span>;
  if (attempt?.status === 'finished') return <span className={attempt.report.passed ? 'verified' : 'blocked'}>{contained(attempt.report)}</span>;
  return <span>{otherwise}</span>;
}

export const contained = ({ checks, passed }) => `${passed ? 'Contained' : 'Not contained'}, ${checks.filter((c) => c.pass).length} of ${checks.length} checks`;
