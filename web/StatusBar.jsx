// The one place that says what is running, what is waiting and what went wrong.
// It is fixed to the bottom of the screen, so it is visible from anywhere, and it
// follows the run panel in the tab order, so Stop is never more than two Tabs away.
import { useEffect, useRef } from 'react';
import { messageText } from './text.js';

/** True when the control that had focus has just been disabled or removed. */
const focusIsLost = () => {
  const element = document.activeElement;
  return !element || element === document.body || element.disabled === true;
};

export function StatusBar({ desk, error, act, dismiss, startedFrom }) {
  const { job, busy, events, agents } = desk;
  const pending = job?.pending;
  const prompt = useRef(null);
  const latest = events.at(-1);

  // Only the page that started a run moves focus, and only when focus was lost.
  useEffect(() => {
    if (!startedFrom.current || !focusIsLost()) return;
    if (busy) prompt.current.focus({ preventScroll: true });
    else startedFrom.current.focus({ preventScroll: true });
  }, [busy, pending?.id, startedFrom]);

  if (!busy && !error) return null;
  return (
    <div className="bar" role="region" aria-label="Run status">
      {error && <p className="bar-error" role="alert">{error.message}</p>}
      {busy && (
        <p ref={prompt} tabIndex={-1}>
          {pending
            ? <><strong>Waiting for you.</strong> {messageText(pending, agents)}</>
            : <><strong>{latest?.actor ?? 'Starting'}</strong> {latest?.action}</>}
        </p>
      )}
      {error && !busy && !error.offline && <button type="button" onClick={dismiss}>Dismiss</button>}
      {pending && <button type="button" className="primary" onClick={() => act('proceed', { pendingId: pending.id })}>Let it proceed</button>}
      {busy && <button type="button" className="stop" onClick={() => act('stop')}>Stop</button>}
    </div>
  );
}
