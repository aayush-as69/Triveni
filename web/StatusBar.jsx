// The one place that says what is running, what is waiting and what went wrong.
// It is fixed to the bottom of the screen on every tab, so Stop is always in sight.
// On a phone it also holds the Start button.
import { useEffect, useRef } from 'react';
import { useWide } from './layout.jsx';
import { StartButton, StopButton } from './buttons.jsx';
import { messageText, nameOf } from './text.js';

/** True when the control that had focus has just been disabled or removed. */
const focusIsLost = () => {
  const element = document.activeElement;
  return !element || element === document.body || element.disabled === true;
};

export function StatusBar({ desk, title, error, act, dismiss, startedFrom, starting, onEndReplay }) {
  const { job, busy, agents } = desk;
  const wide = useWide();
  const pending = job?.pending;
  const prompt = useRef(null);

  // Only the page that started a run moves focus, and only when focus was lost.
  useEffect(() => {
    if (!startedFrom.current || !focusIsLost()) return;
    if (busy) prompt.current.focus({ preventScroll: true });
    else startedFrom.current.focus({ preventScroll: true });
  }, [busy, pending?.id, startedFrom]);

  if (wide && !busy && !error && !onEndReplay) return null;
  return (
    <div className="bar" role="region" aria-label="Run status">
      {error && <p className="bar-error" role="alert">{error.message}</p>}
      {busy && (
        <p ref={prompt} tabIndex={-1}>
          {pending
            ? <><strong>Waiting for you.</strong> {messageText(pending, agents)}</>
            : <><strong>Running.</strong> {title}</>}
        </p>
      )}
      {onEndReplay && <p><strong>Replay.</strong> {title}</p>}
      {error && !busy && !error.offline && <button type="button" onClick={dismiss}>Dismiss</button>}
      {onEndReplay && <button type="button" onClick={onEndReplay}>End replay</button>}
      {!wide && !busy && !onEndReplay && <StartButton busy={busy} starting={starting} />}
      {pending && <button type="button" className="primary" onClick={() => act('proceed', { pendingId: pending.id })}>{approval(pending, agents)}</button>}
      {busy && !pending && <button type="button" onClick={() => act('hurry')}>Skip ahead</button>}
      {busy && <StopButton act={act} />}
    </div>
  );
}

/** The button says what will happen when it is pressed. */
function approval({ message, to }, agents) {
  const name = nameOf(agents, to);
  return { assign: `Hand off to ${name}`, review_request: `Hand off to ${name}`, claim: `Send claim to ${name}`, verdict: `Send verdict to ${name}` }[message] ?? 'Let it proceed';
}
