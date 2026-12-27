import { useState } from 'react';
import { useDesk } from './useDesk.js';
import { Records, toForm, toInputs } from './Records.jsx';
import { Verdict } from './Verdict.jsx';
import { NetworkMap } from './NetworkMap.jsx';
import { Rankings } from './Rankings.jsx';
import { Exercises } from './Exercises.jsx';
import { TrustReplay } from './TrustReplay.jsx';
import { EventList } from './EventList.jsx';
import { Profile } from './Profile.jsx';
import { messageText } from './text.js';

export function App() {
  const { desk, error, act } = useDesk();
  if (!desk) return <main className="loading">{error ? error.message : 'Opening the desk…'}</main>;
  return <Desk desk={desk} error={error} act={act} />;
}

function Desk({ desk, error, act }) {
  const { job, busy, defaults, events, agents } = desk;
  const [request, setRequest] = useState(defaults.request);
  const [form, setForm] = useState(() => toForm(defaults.inputs));
  const [ranForm, setRanForm] = useState(null);
  const [stepMode, setStepMode] = useState(false);
  const [profileId, setProfileId] = useState(null);

  const start = (event) => {
    event.preventDefault();
    setRanForm(form);
    act('job', { request, inputs: toInputs(form), stepMode });
  };
  const runExercise = (id) => {
    const sample = toForm(defaults.inputs); // exercises always use the sample case
    setForm(sample);
    setRanForm(sample);
    act('exercise', { id });
  };
  const reset = () => {
    setRequest(defaults.request);
    setForm(toForm(defaults.inputs));
    setRanForm(null);
    act('reset');
  };

  return (
    <>
      <header className="masthead">
        <div className="brand">
          <svg viewBox="0 0 92 40" aria-hidden="true"><path d="M2 5c40 0 34 15 60 15M2 20h60M2 35c40 0 34-15 60-15" /><path className="joined" d="M62 20h28" /></svg>
          <h1>Triveni <span lang="hi">त्रिवेणी</span></h1>
          <p>Three agents. One verified decision.</p>
        </div>
        <div className="masthead-actions">
          <a href="/api/export" download>Export evidence</a>
          <button type="button" onClick={reset}>Reset demo</button>
        </div>
      </header>

      <main>
        {error && <p className="notice blocked" role="alert">{error.message}</p>}

        <form className="request" onSubmit={start}>
          <label htmlFor="request">What should the agents check?</label>
          <input id="request" value={request} maxLength={300} onChange={(e) => setRequest(e.target.value)} disabled={busy} />
          <label className="check"><input type="checkbox" checked={stepMode} onChange={(e) => setStepMode(e.target.checked)} disabled={busy} /> Pause before each handover</label>
          <button type="submit" className="primary" disabled={busy}>{busy ? 'Running…' : 'Start job'}</button>
        </form>

        <div className="desk">
          <Records form={form} setForm={setForm} disabled={busy} />
          <div className="live">
            <Verdict desk={desk} billed={toInputs(form)} stale={!busy && ranForm && JSON.stringify(ranForm) !== JSON.stringify(form)} />
            <NetworkMap desk={desk} onSelect={setProfileId} />
          </div>
        </div>

        <Rankings desk={desk} onSelect={setProfileId} />
        <Exercises desk={desk} onRun={runExercise} />
        <TrustReplay job={job} agents={agents} />
        <EventList events={events} />
        <footer>All companies, people and records here are fictional. Triveni recommends an amount. It never pays anyone.</footer>
      </main>

      {job?.active && (
        <div className="livebar" role="region" aria-label="Running job">
          <p>
            {job.pending
              ? <><strong>Waiting for you.</strong> {messageText(job.pending, agents)}</>
              : <><strong>{events.at(-1)?.actor}</strong> {events.at(-1)?.action}</>}
          </p>
          {job.pending && <button type="button" className="primary" onClick={() => act('proceed')}>Let it proceed</button>}
          <button type="button" className="stop" onClick={() => act('stop')}>Stop</button>
        </div>
      )}
      {profileId && <Profile desk={desk} id={profileId} onClose={() => setProfileId(null)} act={act} />}
    </>
  );
}
