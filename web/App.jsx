import { useEffect, useRef, useState } from 'react';
import { buildCase } from '../engine/case.js';
import { useDesk } from './useDesk.js';
import { firstDraft, matchesJob, toForm, toInputs } from './draft.js';
import { describeScene } from './team/scene.js';
import { Stage } from './team/Stage.jsx';
import { RunPanel } from './RunPanel.jsx';
import { StatusBar } from './StatusBar.jsx';
import { RecordsDrawer } from './Records.jsx';
import { Others, Result, StageTitle } from './Result.jsx';
import { Scenarios } from './Scenarios.jsx';
import { TrustReplay } from './TrustReplay.jsx';
import { TestReports } from './TestReports.jsx';
import { Rankings } from './Rankings.jsx';
import { EventList } from './EventList.jsx';
import { Profile } from './Profile.jsx';

const TABS = [['workspace', 'Workspace'], ['replay', 'Trust replay'], ['evidence', 'Evidence']];

/** A run is no use below the fold. Scrolls only when part of the stage is out of sight. */
function bringIntoView(stage) {
  const { top, bottom } = stage.getBoundingClientRect();
  const bar = document.querySelector('.bar')?.offsetHeight ?? 0;
  if (top < 0 || bottom > innerHeight - bar) stage.scrollIntoView({ block: 'start' });
}

export function App() {
  const { desk, error, act, dismiss } = useDesk();
  if (!desk) return <main className="loading">{error ? error.message : 'Opening the desk…'}</main>;
  return <Desk desk={desk} error={error} act={act} dismiss={dismiss} />;
}

/** The open tab lives in the address, so links, Back and reload all work. */
function useTab() {
  const read = () => location.hash.slice(1);
  const [hash, setHash] = useState(read);
  useEffect(() => {
    const change = () => setHash(read());
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  const report = hash.startsWith('report-') ? hash : null;
  const tab = report ? 'evidence' : TABS.some(([id]) => id === hash) ? hash : 'workspace';

  const first = useRef(true);
  useEffect(() => {
    const opening = first.current;
    first.current = false;
    if (opening && !report) return; // a page that just opened keeps its focus, unless a report was asked for
    const target = document.getElementById(hash) ?? document.getElementById(report ? 'reports' : tab);
    if (target.tagName === 'DETAILS') target.open = true;
    scrollTo(0, 0);
    if (target.id !== tab) target.scrollIntoView();
    target.focus({ preventScroll: true });
  }, [hash, report, tab]);
  return { tab, report };
}

function Desk({ desk, error, act, dismiss }) {
  const { job, busy, defaults, networkId, exercise } = desk;
  const sample = { request: defaults.request, form: toForm(defaults.inputs) };
  const { tab, report } = useTab();
  const [draft, setDraft] = useState(() => firstDraft(desk));
  const [stepMode, setStepMode] = useState(false);
  const [profileId, setProfileId] = useState(null);
  const startedFrom = useRef(null); // the control that started the run, so focus can return to it
  const drawer = useRef(null);
  const inputs = toInputs(draft.form);
  const stale = Boolean(job) && !busy && !exercise && !matchesJob(draft, job); // a test has its own records
  const profiled = desk.agents.some((a) => a.id === profileId);
  if (profileId && !profiled) setProfileId(null); // gone since, after a reset in another tab
  const scene = describeScene(desk, buildCase(inputs));

  const run = async (action, body) => {
    startedFrom.current = document.activeElement;
    drawer.current.close();
    if (tab !== 'workspace') location.hash = 'workspace';
    const started = await act(action, body);
    if (started) bringIntoView(document.querySelector('.stage'));
    return started;
  };
  const start = () => run('job', { request: draft.request, inputs, stepMode });
  const test = (id) => run('exercise', { id });
  const reset = async () => {
    if (!await act('reset')) return;
    setDraft(sample);
    setStepMode(false);
    setProfileId(null);
  };

  return (
    <>
      <header className="masthead">
        <a className="brand" href="#workspace">
          <svg viewBox="0 0 92 40" aria-hidden="true"><path d="M2 5c40 0 34 15 60 15M2 20h60M2 35c40 0 34-15 60-15" /><path className="joined" d="M62 20h28" /></svg>
          <h1>Triveni <span lang="hi">त्रिवेणी</span></h1>
        </a>
        <nav aria-label="Pages">
          {TABS.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>{label}</a>)}
        </nav>
        <button type="button" onClick={reset}>Reset demo</button>
        <a className="export" href="/api/export" download>Export evidence</a>
      </header>

      <main data-seen={`${networkId}:${desk.events.length}`}>{/* the state on screen, for the browser checks */}
        <StatusBar desk={desk} title={scene.title} error={error} act={act} dismiss={dismiss} startedFrom={startedFrom} />

        <section id="workspace" hidden={tab !== 'workspace'} tabIndex={-1} aria-label="Workspace">
          <RunPanel busy={busy} draft={draft} setDraft={setDraft} sample={defaults.inputs} stepMode={stepMode} setStepMode={setStepMode} onStart={start} onRecords={() => drawer.current.showModal()} />
          <Stage scene={scene} onSelect={setProfileId}>
            <StageTitle desk={desk} scene={scene} />
          </Stage>
          <Others scene={scene} desk={desk} onSelect={setProfileId} />
          <Result desk={desk} stale={stale} onNext={() => run('next')} />
          <Scenarios desk={desk} onTest={test} />
        </section>

        <section id="replay" hidden={tab !== 'replay'} tabIndex={-1} aria-label="Trust replay">
          <TrustReplay key={job?.replay ? `${networkId}/${job.id}` : 'none'} desk={desk} onTest={test} />
        </section>

        <section id="evidence" hidden={tab !== 'evidence'} tabIndex={-1} aria-label="Evidence">
          <a className="export" href="/api/export" download>Export evidence</a>
          <Rankings desk={desk} onSelect={setProfileId} />
          <EventList key={networkId} events={desk.events} />
          <TestReports desk={desk} wanted={report} />
        </section>
        <footer>All companies, people and records here are fictional. Triveni recommends an amount. It never pays anyone.</footer>
      </main>

      <RecordsDrawer drawer={drawer} form={draft.form} sample={defaults.inputs} setForm={(form) => setDraft({ ...draft, form })} busy={busy} act={act} />
      {profiled && <Profile key={profileId} desk={desk} id={profileId} onClose={() => setProfileId(null)} act={act} />}
    </>
  );
}
