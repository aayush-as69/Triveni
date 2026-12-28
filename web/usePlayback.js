// Which line is being said now. During a run this follows the engine. Afterwards the same
// run can be shown once more, worked out from its own record and at the same pace.
import { useEffect, useState } from 'react';
import { describeScene, showTime } from './team/scene.js';
import { momentsOf, rewind } from './team/rewind.js';
import { SPEEDS } from './team/timing.js';

export function usePlayback(desk, draft) {
  const run = `${desk.networkId}/${desk.job?.id}/${desk.events.length}`;
  const [replay, setReplay] = useState(null); // { run, moments, at, pass } while it is shown again
  const again = !desk.busy && replay?.run === run ? replay : null; // anything new ends a replay
  const shown = again ? rewind(desk, again.moments[again.at]) : desk;

  const live = describeScene(desk, draft);
  const complete = again ? describeScene(shown, draft) : live; // once everything has been said
  const { moment, turns } = complete;
  const [reached, setReached] = useState({ moment, turn: Infinity }); // what was said before the page opened is over
  const here = again ? `${again.pass}/${moment}` : moment;
  const turn = reached.moment === here ? reached.turn : 0;
  const talking = turn < turns.length - 1;

  const stop = () => {
    setReplay(null);
    setReached({ moment: live.moment, turn: Infinity });
  };
  const next = () => {
    if (talking) setReached({ moment: here, turn: turn + 1 });
    else if (again.at + 1 < again.moments.length) setReplay({ ...again, at: again.at + 1 });
    else stop();
  };
  const before = turns.slice(0, -1).reduce((sum, { time }) => sum + time, 0);
  const wait = talking ? turns[turn].time : again ? showTime(shown) - before : null;
  useEffect(() => {
    if (wait === null) return undefined;
    const timer = setTimeout(next, wait * SPEEDS[desk.speed]);
    return () => clearTimeout(timer);
  }, [here, turn, wait, desk.speed]);

  return {
    desk: shown,
    scene: talking ? describeScene(shown, draft, turn) : complete,
    live,
    replaying: Boolean(again),
    canReplay: !desk.busy && !again && momentsOf(desk).length > 0,
    start: () => setReplay({ run, moments: momentsOf(desk), at: 0, pass: (replay?.pass ?? 0) + 1 }),
    stop,
  };
}
