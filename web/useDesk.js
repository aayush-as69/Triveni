// Live state from the local server. Events arrive through a sequence cursor and
// are only ever displayed, never invented here.
import { useCallback, useEffect, useRef, useState } from 'react';

export function useDesk() {
  const [desk, setDesk] = useState(null);
  const [error, setError] = useState(null);
  const latest = useRef(null);
  const issued = useRef(0);
  const applied = useRef(0);

  const call = useCallback(async (path, options) => {
    issued.current += 1;
    const ticket = issued.current;
    const response = await fetch(path, options);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    if (ticket < applied.current) return; // an older answer must not overwrite a newer one
    applied.current = ticket;
    const known = latest.current?.networkId === body.networkId ? latest.current.events : [];
    const lastSeq = known.at(-1)?.seq ?? 0;
    latest.current = { ...body, events: [...known, ...body.events.filter((e) => e.seq > lastSeq)] };
    setDesk(latest.current);
  }, []);

  useEffect(() => {
    let timer;
    let live = true;
    const poll = async () => {
      const { networkId = '', events = [] } = latest.current ?? {};
      try {
        await call(`/api/state?network=${networkId}&since=${events.at(-1)?.seq ?? 0}`);
        setError((e) => (e?.offline ? null : e));
      } catch {
        setError({ offline: true, message: 'The local server is not answering. Check that npm run dev is still running.' });
      }
      if (live) timer = setTimeout(poll, latest.current?.busy ? 200 : 1200);
    };
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [call]);

  const act = useCallback(async (action, body = {}) => {
    try {
      await call(`/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      setError(null);
    } catch (e) {
      setError({ message: e.message });
    }
  }, [call]);

  return { desk, error, act };
}
