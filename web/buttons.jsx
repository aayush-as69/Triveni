// The two buttons that appear in more than one place.
import { useState } from 'react';

/** Answers at once: it says that something is starting before the server has confirmed it. */
export const StartButton = ({ busy, starting }) => <button type="submit" form="run-form" className="primary" disabled={busy}>{busy ? 'Running…' : starting ? 'Starting…' : 'Start check'}</button>;

/** Sent ahead of everything else. Says so until the server has confirmed it. */
export function StopButton({ act }) {
  const [sent, setSent] = useState(false);
  const stop = async () => {
    setSent(true);
    await act('stop');
    setSent(false);
  };
  return <button type="button" className="stop" onClick={stop}>{sent ? 'Stopping…' : 'Stop job'}</button>;
}
