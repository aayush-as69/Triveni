import { useEffect, useRef, useState } from 'react';
import { buildCase } from '../engine/case.js';
import { useDesk } from './useDesk.js';
import { firstDraft, matchesJob, toForm, toInputs } from './draft.js';
import { usePlayback } from './usePlayback.js';
import { Stage } from './team/Stage.jsx';
import { Conversation } from './Conversation.jsx';
import { LANGUAGES, QUALITIES, Settings, useRemembered } from './Settings.jsx';
import { RunPanel } from './RunPanel.jsx';
import { StatusBar } from './StatusBar.jsx';
import { RecordsDrawer } from './Records.jsx';
import { Announcement, Others, Result, StageTitle } from './Result.jsx';
import { Scenarios } from './Scenarios.jsx';
import { TrustReplay } from './TrustReplay.jsx';
import { TestReports } from './TestReports.jsx';
import { Rankings } from './Rankings.jsx';
import { EventList } from './EventList.jsx';
import { Profile } from './Profile.jsx';
import brand from './landing/art/brand.svg';

const TABS = [['workspace', 'Workspace'], ['replay', 'Trust replay'], ['evidence', 'Evidence']];

/** A run is no use below the fold. Scrolls only when part of the stage is out of sight. */
function bringIntoView(stage) {
  const { top, bottom } = stage.getBoundingClientRect();
  const bar = document.querySelector('.bar')?.offsetHeight ?? 0;
  if (top < 0 || bottom > innerHeight - bar) stage.scrollIntoView({ block: 'start' });
}

export default function App({ arrived }) {
  const { desk, error, act, dismiss } = useDesk();
  if (!desk) return <main className="loading">{error ? error.message : 'Opening the desk…'}</main>;
  return <Desk {...{ desk, error, act, dismiss, arrived }} />;
}

/**
 * The open tab lives in the address, so links, Back and reload all work. The landing page
 * also links to one agent, and to the test scenarios.
 */
function useTab(arrived) {
  const read = () => location.hash.slice(1);
  const [hash, setHash] = useState(read);
  useEffect(() => {
    const change = () => setHash(read());
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  const report = hash.startsWith('report-') ? hash : null;
  const agent = hash.startsWith('agent-') ? hash.slice('agent-'.length) : null;
  const tab = report ? 'evidence' : TABS.some(([id]) => id === hash) ? hash : 'workspace';

  const first = useRef(!arrived);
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
  return { tab, report, agent };
}

function Desk({ desk, error, act, dismiss, arrived }) {
  const { job, busy, defaults, networkId, exercise } = desk;
  const sample = { request: defaults.request, form: toForm(defaults.inputs) };
  const { tab, report, agent } = useTab(arrived);
  const [draft, setDraft] = useState(() => firstDraft(desk));
  const [stepMode, setStepMode] = useState(false);
  const [starting, setStarting] = useState(null); // what was just pressed, until the server has answered
  const [profileId, setProfileId] = useState(agent);
  useEffect(() => setProfileId(agent), [agent]);
  const [talkOpen, setTalkOpen] = useState(false);
  const [soon, setSoon] = useState(null); // a character a person is about to call
  const [language, setLanguage] = useRemembered('language', LANGUAGES);
  const [quality, setQuality] = useRemembered('quality', QUALITIES);
  const [wantedSpeed, setWantedSpeed] = useState(null); // shown at once, until the server has confirmed it
  const theatre = useRef(null);
  const replayButton = useRef(null);
  const startedFrom = useRef(null); // the control that started the run, so focus can return to it
  const drawer = useRef(null);
  const inputs = toInputs(draft.form);
  const stale = Boolean(job) && !busy && !exercise && !matchesJob(draft, job); // a test has its own records
  const profiled = desk.agents.some((a) => a.id === profileId);
  if (profileId && !profiled) setProfileId(null); // gone since, after a reset in another tab
  const playback = usePlayback(desk, buildCase(inputs));
  const { scene } = playback;

  const showStage = () => {
    if (tab !== 'workspace') location.hash = 'workspace';
    bringIntoView(document.querySelector('.stage'));
  };
  const run = async (action, body) => {
    if (starting) return;
    startedFrom.current = document.activeElement;
    drawer.current.close();
    if (tab !== 'workspace') location.hash = 'workspace';
    setStarting(body?.id ?? action);
    const started = await act(action, body);
    setStarting(null);
    if (started) bringIntoView(document.querySelector('.stage'));
  };
  const start = () => run('job', { request: draft.request, inputs, stepMode });
  const test = (id) => run('exercise', { id });
  const setSpeed = async (speed) => {
    setWantedSpeed(speed);
    await act('speed', { speed });
    setWantedSpeed(null);
  };
  const replay = () => {
    playback.start();
    showStage();
  };
  const endReplay = () => {
    playback.stop();
    replayButton.current?.focus({ preventScroll: true }); // the button that was pressed goes away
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
        <h1><a className="brand" href="#home"><img src={brand} width="188" height="53" alt="Triveni, about this project" /></a></h1>
        <nav aria-label="Pages">
          {TABS.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>{label}</a>)}
        </nav>
        <button type="button" onClick={reset}>Reset demo</button>
        <a className="export" href="/api/export" download>Export evidence</a>
      </header>

      <main data-seen={`${networkId}:${desk.events.length}`}>{/* the state on screen, for the browser checks */}
        <StatusBar desk={desk} title={scene.title} error={error} act={act} dismiss={dismiss} startedFrom={startedFrom} starting={starting} onEndReplay={playback.replaying ? endReplay : null} />
        <Announcement desk={desk} title={playback.live.title} />

        <section id="workspace" hidden={tab !== 'workspace'} tabIndex={-1} aria-label="Workspace">
          <RunPanel busy={busy} starting={starting} draft={draft} setDraft={setDraft} sample={defaults.inputs} stepMode={stepMode} setStepMode={setStepMode} onStart={start} onRecords={() => drawer.current.showModal()} />
          <div className="show">
            <Stage scene={scene} language={language} quality={quality} theatre={theatre} soon={soon} onSelect={setProfileId}>
              <StageTitle desk={playback.desk} scene={scene} />
            </Stage>
            <Others scene={playback.live} desk={desk} onSelect={setProfileId} />
            <div className="tools">
              {(playback.canReplay || playback.replaying) && <button type="button" ref={replayButton} aria-pressed={playback.replaying} onClick={playback.replaying ? playback.stop : replay}>Replay</button>}
              <button type="button" onClick={() => setTalkOpen(true)}>Conversation</button>
              <Settings language={language} onLanguage={setLanguage} speed={wantedSpeed ?? desk.speed} onSpeed={setSpeed} quality={quality} onQuality={setQuality} theatre={theatre} />
            </div>
          </div>
          <Result desk={desk} stale={stale} onNext={() => run('next')} />
          <Scenarios desk={desk} starting={starting} onTest={test} onNear={setSoon} />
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
      {talkOpen && <Conversation desk={desk} upTo={scene.speech?.key} language={language} onReplay={replay} onClose={() => setTalkOpen(false)} act={act} />}
      {profiled && <Profile key={profileId} desk={desk} id={profileId} onClose={() => setProfileId(null)} act={act} />}
    </>
  );
}
