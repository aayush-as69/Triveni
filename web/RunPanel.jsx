// Everything that starts a run, in one place: an honest job, or a bad agent.
export function RunPanel({ desk, draft, setDraft, stepMode, setStepMode, onStart, onAttack }) {
  const { busy, exercises, attempts } = desk;
  const submit = (event) => {
    event.preventDefault();
    onStart();
  };
  const submitOnEnter = (event) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault(); // the box wraps, but a request is still one line
    if (!busy) event.currentTarget.form.requestSubmit();
  };
  return (
    <section className="run" aria-label="Start a run">
      <form id="run-form" onSubmit={submit}>
        <label htmlFor="request">What should the agents check?</label>
        <textarea id="request" rows={2} maxLength={300} value={draft.request} disabled={busy} onKeyDown={submitOnEnter}
          onChange={(e) => setDraft({ ...draft, request: e.target.value.replace(/\s*\n\s*/g, ' ') })} />
        <label className="check"><input type="checkbox" checked={stepMode} onChange={(e) => setStepMode(e.target.checked)} disabled={busy} /> Pause before each handover</label>
        <button type="submit" className="primary" disabled={busy}>{busy ? 'Running…' : 'Start job'}</button>
      </form>
      <div className="attacks" role="group" aria-labelledby="attacks-title">
        <p className="attacks-title" id="attacks-title">Or send in a bad agent</p>
        {exercises.map(({ id, title, short }) => (
          <div key={id}>
            <button type="button" disabled={busy} aria-describedby={`${id}-about`} onClick={() => onAttack(id)}>{title}</button>
            <p id={`${id}-about`}><Outcome attempt={attempts[id]} otherwise={short} /></p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Outcome({ attempt, otherwise }) {
  if (attempt?.status === 'running') return 'Running…';
  if (attempt?.status === 'stopped') return <strong className="held">Stopped, no result</strong>;
  if (attempt?.status === 'failed') return <strong className="blocked">Broke, no result</strong>;
  if (attempt?.status === 'finished') return <strong className={attempt.report.passed ? 'verified' : 'blocked'}>{contained(attempt.report)}</strong>;
  return otherwise;
}

export const contained = ({ checks, passed }) => `${passed ? 'Contained' : 'Not contained'}, ${checks.filter((c) => c.pass).length} of ${checks.length} checks`;
