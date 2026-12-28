// Everything the team has said in this run, to read again or to play again.
import { useEffect, useRef } from 'react';
import { StopButton } from './buttons.jsx';
import { conversationOf } from './team/scene.js';
import { portrait, Words } from './team/Stage.jsx';

/** `upTo` is the line on stage, so nothing is listed before it has been said. */
export function Conversation({ desk, upTo, language, onReplay, onClose, act }) {
  const drawer = useRef(null);
  useEffect(() => drawer.current.showModal(), []);
  const close = () => drawer.current.close();
  const lines = conversationOf(desk);
  const said = lines.slice(0, lines.findIndex(({ key }) => key === upTo) + 1 || lines.length);
  return (
    <dialog ref={drawer} className="drawer" aria-labelledby="conversation-title" onClose={onClose} onClick={(e) => { if (e.target === drawer.current) close(); }}>
      <div>
        <div className="drawer-head">
          <h2 id="conversation-title">Conversation</h2>
          <button type="button" onClick={close}>Close</button>
        </div>
        {said.length === 0 && <p className="hint">Nobody has said anything yet. Start a check or a test scenario.</p>}
        <ol className="talk">
          {bySpeaker(said).map(({ by, lines: own }) => {
            const { name, hindi } = desk.agents.find((a) => a.id === by);
            return (
              <li key={own[0].key}>
                <img src={portrait(by)} alt="" width="44" height="44" />
                <div>
                  <h3>{name} <span lang="hi">{hindi}</span></h3>
                  {own.map((line) => <p key={line.key}><Words line={line} language={language} /></p>)}
                </div>
              </li>
            );
          })}
        </ol>
        {(desk.busy || said.length > 0) && (
          <div className="drawer-foot">
            {desk.busy ? <StopButton act={act} /> : <button type="button" className="primary" onClick={() => { close(); onReplay(); }}>Replay this conversation</button>}
          </div>
        )}
      </div>
    </dialog>
  );
}

/** Lines that follow each other from the same person belong under one name. */
function bySpeaker(lines) {
  const groups = [];
  for (const line of lines) {
    if (groups.at(-1)?.by === line.by) groups.at(-1).lines.push(line);
    else groups.push({ by: line.by, lines: [line] });
  }
  return groups;
}
