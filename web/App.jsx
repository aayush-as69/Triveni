import { useRef, useState } from 'react';
import { useDesk } from './useDesk.js';
import { firstDraft, matchesJob, toForm, toInputs } from './draft.js';
import { RunPanel } from './RunPanel.jsx';
import { StatusBar } from './StatusBar.jsx';
import { Records } from './Records.jsx';
import { Verdict } from './Verdict.jsx';
import { NetworkMap } from './NetworkMap.jsx';
import { TrustReplay } from './TrustReplay.jsx';
import { AttackReports } from './AttackReports.jsx';
import { Rankings } from './Rankings.jsx';
import { EventList } from './EventList.jsx';
import { Profile } from './Profile.jsx';

export function App() {
  const { desk, error, act, dismiss } = useDesk();
  if (!desk) return <main className="loading">{error ? error.message : 'Opening the desk…'}</main>;
  return <Desk desk={desk} error={error} act={act} dismiss={dismiss} />;
}

function Desk({ desk, error, act, dismiss }) {
  const { job, busy, defaults, networkId } = desk;
  const sample = { request: defaults.request, form: toForm(defaults.inputs) };
  const [draft, setDraft] = useState(() => firstDraft(desk));
  const [stepMode, setStepMode] = useState(false);
  const [profileId, setProfileId] = useState(null);
  const startedFrom = useRef(null); // the control that started the run, so focus can return to it
  const stale = Boolean(job) && !busy && !matchesJob(draft, job);

  const run = (action, body) => {
    startedFrom.current = document.activeElement;
    return act(action, body);
  };
  const start = () => run('job', { request: draft.request, inputs: toInputs(draft.form), stepMode });
  const attack = async (id) => {
    if (await run('exercise', { id })) setDraft(sample); // attacks always use the sample case
  };
  const reset = async () => {
    if (!await act('reset')) return;
    setDraft(sample);
    setStepMode(false);
    setProfileId(null);
  };

  return (
    <>
      <header className="masthead">
        <div className="brand">
          <svg viewBox="0 0 92 40" aria-hidden="true"><path d="M2 5c40 0 34 15 60 15M2 20h60M2 35c40 0 34-15 60-15" /><path className="joined" d="M62 20h28" /></svg>
          <h1>Triveni <span lang="hi">त्रिवेणी</span></h1>
        </div>
        <p>Three agents. One verified decision.</p>
        <button type="button" onClick={reset}>Reset demo</button>
        <a href="/api/export" download>Export evidence</a>
      </header>

      <main data-seen={`${networkId}:${desk.events.length}`}>{/* the state on screen, for the browser checks */}
        <RunPanel desk={desk} draft={draft} setDraft={setDraft} stepMode={stepMode} setStepMode={setStepMode} onStart={start} onAttack={attack} />
        <StatusBar desk={desk} error={error} act={act} dismiss={dismiss} startedFrom={startedFrom} />

        <div className="desk">
          <Records form={draft.form} sample={defaults.inputs} setForm={(form) => setDraft({ ...draft, form })} disabled={busy} stale={stale} />
          <div className="live">
            <Verdict desk={desk} draft={toInputs(draft.form)} stale={stale} onAttack={attack} />
            <NetworkMap desk={desk} onSelect={setProfileId} />
          </div>
        </div>

        <TrustReplay desk={desk} />
        <AttackReports desk={desk} />
        <Rankings desk={desk} onSelect={setProfileId} />
        <EventList key={networkId} events={desk.events} />
        <footer>All companies, people and records here are fictional. Triveni recommends an amount. It never pays anyone.</footer>
      </main>

      {profileId && <Profile desk={desk} id={profileId} onClose={() => setProfileId(null)} act={act} />}
    </>
  );
}
