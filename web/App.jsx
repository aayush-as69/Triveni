import { useState } from 'react';
import { useDesk } from './useDesk.js';
import { firstDraft, matchesJob, toForm, toInputs } from './draft.js';
import { Records } from './Records.jsx';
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
  const sample = { request: defaults.request, form: toForm(defaults.inputs) };
  const [draft, setDraft] = useState(() => firstDraft(desk));
  const [stepMode, setStepMode] = useState(false);
  const [profileId, setProfileId] = useState(null);

  const start = (event) => {
    event.preventDefault();
    act('job', { request: draft.request, inputs: toInputs(draft.form), stepMode });
  };
  const runExercise = async (id) => {
    if (await act('exercise', { id })) setDraft(sample); // exercises always use the sample case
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
          <input id="request" value={draft.request} maxLength={300} onChange={(e) => setDraft({ ...draft, request: e.target.value })} disabled={busy} />
          <label className="check"><input type="checkbox" checked={stepMode} onChange={(e) => setStepMode(e.target.checked)} disabled={busy} /> Pause before each handover</label>
          <button type="submit" className="primary" disabled={busy}>{busy ? 'Running…' : 'Start job'}</button>
        </form>

        <div className="desk">
          <Records form={draft.form} sample={defaults.inputs} setForm={(form) => setDraft({ ...draft, form })} disabled={busy} />
          <div className="live">
            <Verdict desk={desk} draft={toInputs(draft.form)} stale={Boolean(job) && !busy && !matchesJob(draft, job)} />
            <NetworkMap desk={desk} onSelect={setProfileId} />
          </div>
        </div>

        <Rankings desk={desk} onSelect={setProfileId} />
        <Exercises desk={desk} onRun={runExercise} />
        <TrustReplay job={job} agents={agents} />
        <EventList events={events} />
        <footer>All companies, people and records here are fictional. Triveni recommends an amount. It never pays anyone.</footer>
      </main>

      {busy && (
        <div className="livebar" role="region" aria-label="What is running">
          <p>
            {job?.pending
              ? <><strong>Waiting for you.</strong> {messageText(job.pending, agents)}</>
              : <><strong>{events.at(-1)?.actor ?? 'Starting'}</strong> {events.at(-1)?.action}</>}
          </p>
          {job?.pending && <button type="button" className="primary" onClick={() => act('proceed', { pendingId: job.pending.id })}>Let it proceed</button>}
          <button type="button" className="stop" onClick={() => act('stop')}>Stop</button>
        </div>
      )}
      {profileId && <Profile desk={desk} id={profileId} onClose={() => setProfileId(null)} act={act} />}
    </>
  );
}
