// How the show looks and how fast it goes. None of this changes a check or a result.
import { useEffect, useState } from 'react';
import { LEVELS } from './team/quality.js';
import { SPEEDS } from './team/timing.js';

const capital = (word) => word[0].toUpperCase() + word.slice(1);
export const LANGUAGES = ['both', 'hi', 'en'];
export const QUALITIES = ['auto', ...LEVELS];

/** A choice this browser remembers. Without storage it lasts until the page is closed. */
export function useRemembered(name, options) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(`triveni.${name}`);
      return options.includes(saved) ? saved : options[0];
    } catch {
      return options[0];
    }
  });
  const choose = (next) => {
    setValue(next);
    try {
      localStorage.setItem(`triveni.${name}`, next);
    } catch {
      // A private window may refuse. The choice still counts for now.
    }
  };
  return [value, choose];
}

/** `theatre` is the ref that holds the 3D part while it runs. */
export function Settings({ language, onLanguage, speed, onSpeed, quality, onQuality, theatre }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" popoverTarget="settings">Settings</button>
      <div id="settings" popover="auto" className="settings" role="dialog" aria-label="Settings" onToggle={(e) => setOpen(e.newState === 'open')}>
        <Choice name="language" legend="The team speaks" value={language} onChange={onLanguage} options={[['both', 'Both'], ['hi', <span key="hi" lang="hi">हिन्दी</span>], ['en', 'English']]} />
        <Choice name="speed" legend="Speed" value={speed} onChange={onSpeed} options={Object.keys(SPEEDS).map((id) => [id, capital(id)])} />
        <Choice name="quality" legend="3D quality" value={quality} onChange={onQuality} options={QUALITIES.map((id) => [id, capital(id)])} />
        {open && <Now quality={quality} theatre={theatre} />}
      </div>
    </>
  );
}

function Choice({ name, legend, value, onChange, options }) {
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      <div>
        {options.map(([id, label]) => (
          <label key={id}><input type="radio" name={name} checked={value === id} onChange={() => onChange(id)} /><span>{label}</span></label>
        ))}
      </div>
    </fieldset>
  );
}

/** What the 3D part is doing right now, measured once a second. */
function Now({ quality, theatre }) {
  const [report, setReport] = useState(() => theatre.current?.report());
  useEffect(() => {
    const timer = setInterval(() => setReport(theatre.current?.report()), 1000);
    return () => clearInterval(timer);
  }, []);
  let text = 'Still pictures, because 3D is not running.';
  if (report?.still) text = 'Poses without movement.';
  else if (report) text = `${quality === 'auto' ? `Auto has picked ${capital(report.level)}. ` : ''}${report.fps} FPS${report.idle ? ', fewer while nobody moves' : ''}.`;
  return <p className="hint">{text}</p>;
}
