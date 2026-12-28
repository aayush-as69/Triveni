// Live state from the server. Events arrive through a sequence cursor and
// are only ever displayed, never invented here.
import { useCallback, useEffect, useRef, useState } from 'react';

const TIMEOUT = 5000;
const SILENT = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  ? 'The local server is not answering. Check that it is still running in your terminal.'
  : 'The server is not answering. It may be waking up, which takes about a minute.';

export function useDesk() {
  const [desk, setDesk] = useState(null);
  const [error, setError] = useState(null);
  const latest = useRef(null);
  const lastAnswer = useRef({ number: 0, text: '' });
  const queue = useRef(Promise.resolve());

  /** Asks for the latest state, or performs an action. Both answer with the state. */
  const call = useCallback((action, body) => {
    const send = async () => {
      const asked = latest.current ?? { networkId: '', events: [] };
      const address = `/api/${action ?? 'state'}?network=${asked.networkId}&since=${asked.events.at(-1)?.seq ?? 0}`;
      const signal = AbortSignal.timeout(TIMEOUT);
      const response = await fetch(address, action ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal } : { signal });
      const text = await response.text();
      if (!response.ok) throw new Error(JSON.parse(text).error);
      // The server numbers its answers, so a late one can never replace a newer one.
      const number = Number(response.headers.get('x-answer'));
      if (number < lastAnswer.current.number) return;
      const same = text === lastAnswer.current.text;
      lastAnswer.current = { number, text };
      if (same) return; // nothing changed, so nothing is drawn again
      const next = JSON.parse(text);
      // It holds only what is new, so it continues what is on screen, or what was when it was asked for.
      const known = [latest.current, asked].find((d) => d?.networkId === next.networkId)?.events ?? [];
      const lastSeq = known.at(-1)?.seq ?? 0;
      latest.current = { ...next, events: [...known, ...next.events.filter((e) => e.seq > lastSeq)] };
      setDesk(latest.current);
    };
    // Actions arrive in the order they were pressed. Stop and reading wait for nothing.
    if (!action || action === 'stop') return send();
    const turn = queue.current.then(send);
    queue.current = turn.catch(() => {});
    return turn;
  }, []);

  // Quick while something runs, slow while idle. A change of pace starts at once.
  const busy = desk?.busy ?? false;
  useEffect(() => {
    let timer;
    let live = true;
    const poll = async () => {
      const { number } = lastAnswer.current;
      try {
        await call();
        setError((e) => (e?.offline ? null : e));
      } catch {
        // Not offline if anything else was answered in the meantime.
        if (live && lastAnswer.current.number === number) setError({ offline: true, message: SILENT });
      }
      if (live) timer = setTimeout(poll, busy ? 200 : 1200);
    };
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [call, busy]);

  /** Resolves to true only if the server accepted the action. */
  const act = useCallback(async (action, body = {}) => {
    try {
      await call(action, body);
      setError(null);
      return true;
    } catch (e) {
      setError({ message: e instanceof TypeError || e.name === 'TimeoutError' ? 'No answer from the server. If the action went through, it will show here.' : e.message });
      return false;
    }
  }, [call]);

  const dismiss = useCallback(() => setError(null), []);

  return { desk, error, act, dismiss };
}
