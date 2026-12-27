// The person's side of the conversation: what to check, and the button that starts it.
import { useWide } from './layout.jsx';
import { caseName } from './Records.jsx';

export function RunPanel({ busy, draft, setDraft, sample, stepMode, setStepMode, onStart, onRecords }) {
  const wide = useWide(); // on a phone the button sits in the bar at the bottom, within reach of a thumb
  const submit = (event) => {
    event.preventDefault();
    if (!busy) onStart();
  };
  const submitOnEnter = (event) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault(); // the box wraps, but a request is still one line
    if (!busy) event.currentTarget.form.requestSubmit();
  };
  return (
    <form id="run-form" className="run" aria-label="Start a check" onSubmit={submit}>
      <div className="case">
        <h2>Invoice INV-104</h2>
        <p>{caseName(draft.form, sample)}</p>
      </div>
      <div className="ask">
        <label htmlFor="request">Ask Disha <span lang="hi">दिशा</span></label>
        <textarea id="request" rows={1} maxLength={300} value={draft.request} disabled={busy} onKeyDown={submitOnEnter}
          onChange={(e) => setDraft({ ...draft, request: e.target.value.replace(/\s*\n\s*/g, ' ') })} />
      </div>
      <label className="check"><input type="checkbox" checked={stepMode} onChange={(e) => setStepMode(e.target.checked)} disabled={busy} /> Pause before each handover</label>
      <button type="button" className="records-button" onClick={onRecords}>4 source records</button>
      {wide && <StartButton busy={busy} />}
    </form>
  );
}

export const StartButton = ({ busy }) => <button type="submit" form="run-form" className="primary" disabled={busy}>{busy ? 'Running…' : 'Start check'}</button>;
