// Live state from the local server. Events arrive through a sequence cursor and
// are only ever displayed, never invented here.
import { useCallback, useEffect, useRef, useState } from 'react';

const TIMEOUT = 5000;

export function useDesk() {
  const [desk, setDesk] = useState(null);
  const [error, setError] = useState(null);
  const latest = useRef(null);
  const lastAnswer = useRef('');
  const queue = useRef(Promise.resolve());

  /** Asks for the latest state, or performs an action. Both answer with the state. */
  const call = useCallback((action, body) => {
    // One request at a time, so an older answer can never overwrite a newer one.
    const turn = queue.current.then(async () => {
      const { networkId = '', events = [] } = latest.current ?? {};
      const signal = AbortSignal.timeout(TIMEOUT);
      const response = await (action
        ? fetch(`/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
        : fetch(`/api/state?network=${networkId}&since=${events.at(-1)?.seq ?? 0}`, { signal }));
      const answer = await response.text();
      if (!response.ok) throw new Error(JSON.parse(answer).error);
      if (answer === lastAnswer.current) return; // nothing changed, so nothing is drawn again
      lastAnswer.current = answer;
      const next = JSON.parse(answer);
      const known = next.networkId === networkId ? events : [];
      const lastSeq = known.at(-1)?.seq ?? 0;
      latest.current = { ...next, events: [...known, ...next.events.filter((e) => e.seq > lastSeq)] };
      setDesk(latest.current);
    });
    queue.current = turn.catch(() => {});
    return turn;
  }, []);

  // Quick while something runs, slow while idle. A change of pace starts at once.
  const busy = desk?.busy ?? false;
  useEffect(() => {
    let timer;
    let live = true;
    const poll = async () => {
      try {
        await call();
        setError((e) => (e?.offline ? null : e));
      } catch {
        setError({ offline: true, message: 'The local server is not answering. Check that it is still running in your terminal.' });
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
      setError({ message: e instanceof TypeError || e.name === 'TimeoutError' ? 'No answer from the local server. If the action went through, it will show here.' : e.message });
      return false;
    }
  }, [call]);

  const dismiss = useCallback(() => setError(null), []);

  return { desk, error, act, dismiss };
}
