// What came out of the check, and the headline above the stage.
import { rupees } from '../engine/case.js';
import { useWide } from './layout.jsx';
import { portrait } from './team/Stage.jsx';
import { listed, messageText, nameOf, sentence, whatWasRead } from './text.js';

/** How a job ended, for a screen reader. A replay never says it again. */
export function Announcement({ desk: { job, busy }, title }) {
  const result = job?.outcome?.recommendation;
  return <p className="sr-only" role="status">{!busy && job && (result ? `${job.id}: ${rupees(result.eligiblePaise)} eligible, ${rupees(result.heldPaise)} on hold.` : `${job.id}: ${title}.`)}</p>;
}

/** One headline for the moment, with the engine's own reason under it. */
export function StageTitle({ desk, scene }) {
  const { job, events, agents, exercise } = desk;
  const latest = events.findLast((e) => e.kind !== 'score');
  const early = latest?.refused?.as && !scene.caught; // the reason would give away what is about to be found out
  return (
    <div className={`stage-title ${job?.outcome && !job.outcome.recommendation ? 'final' : ''}`}>
      <h2>{scene.title}</h2>
      {!job && !exercise
        ? <p><strong lang="hi">तीन साथी, एक भरोसेमंद फ़ैसला।</strong> <span>Three agents. One verified decision.</span></p>
        : <p>{job?.pending ? messageText(job.pending, agents) : job?.outcome ? sentence(job.outcome.reason) : latest && !early && sentence(latest.reason)}</p>}
    </div>
  );
}

/** On a phone, everybody, because the stage has room for one. Elsewhere, those who were passed over, and why. */
export function Others({ scene, desk: { agents, selections }, onSelect }) {
  const wide = useWide();
  if (!wide) {
    return (
      <ul className="roster" aria-label="Everyone in the network">
        {agents.filter(({ id }) => portrait(id)).map(({ id, name }) => (
          <li key={id}><button type="button" onClick={() => onSelect(id)}><img src={portrait(id)} alt="" width="44" height="44" />{name}</button></li>
        ))}
      </ul>
    );
  }
  const others = scene.captions.filter((c) => !c.place && c.note);
  if (selections.length < 2 || others.length === 0) return null;
  return (
    <ul className="passed-over" aria-label="Agents who were not chosen">
      {others.map(({ id, name, score, note }) => (
        <li key={id}><button type="button" onClick={() => onSelect(id)}><img src={portrait(id)} alt="" width="32" height="32" /> {name} {score}, {note === 'Eligible' ? 'ranked lower' : note.toLowerCase()}</button></li>
      ))}
    </ul>
  );
}

export function Result({ desk, stale, onNext }) {
  const { job, busy } = desk;
  const result = job?.outcome?.recommendation;
  return (
    <section className="result" aria-label="Decision">
      {result ? <Split result={result} /> : <p className="empty">{waitingText(desk)}</p>}
      {job && <Basis desk={desk} />}
      {stale && <p className="strip held">The request or records have changed since {job.id}. Start the check again to use them.</p>}
      {!busy && !stale && <Story desk={desk} onNext={onNext} />}
    </section>
  );
}

function waitingText({ job, busy, exercise }) {
  if (busy) return job ? 'The amount will appear here once the count has been checked.' : 'This scenario has no invoice to check. It only tries to change a score.';
  if (job) return { needs_review: 'No amount has been approved.', needs_context: 'Nothing was checked yet.', answered: 'Nothing was checked, because you only asked to see the records.', stopped: 'Stopped before a decision. What happened so far is kept.' }[job.state];
  if (exercise) return { finished: 'No amount to decide. This scenario only tries to change a score.', stopped: 'You stopped this scenario before it finished, so it has no result.', failed: 'This scenario did not finish, so it has no result. The terminal shows why.' }[exercise.status];
  return 'What can be paid and what should be held will appear here, with the records behind it.';
}

function Split({ result }) {
  return (
    <div className="split">
      <Amount paise={result.eligiblePaise} className="eligible">Eligible for payment</Amount>
      <Amount paise={result.heldPaise} className="held">On hold</Amount>
      <Units {...result} />
    </div>
  );
}

/** Large for normal sums, smaller only when a figure is too long to fit. Never rounded. */
function Amount({ paise, className, children }) {
  const text = rupees(paise);
  return <p className={`amount ${className}`} style={{ '--characters': text.length }}><strong>{text}</strong> <span>{children}</span></p>;
}

/** Always in true proportion: one cell per unit up to 40, then a single strip. */
function Units({ eligibleUnits, missingUnits, damagedUnits, billedUnits }) {
  const groups = [['ok', eligibleUnits, 'usable'], ['damaged', damagedUnits, 'damaged'], ['missing', missingUnits, 'missing']].filter(([, n]) => n > 0);
  const each = billedUnits <= 40;
  const pieces = each ? groups.flatMap(([kind, n]) => Array.from({ length: n }, () => [kind, 1])) : groups;
  return (
    <div className="units">
      <div className={each ? 'cells' : 'cells solid'} role="img" aria-label={groups.map(([, n, word]) => `${n} ${word}`).join(', ')}>
        {pieces.map(([kind, n], i) => <i key={i} className={kind} style={{ flexGrow: n }} />)}
      </div>
      <ul className="legend">{groups.map(([kind, n, word]) => <li key={kind}><i className={kind} />{n.toLocaleString('en-IN')} {word}</li>)}</ul>
    </div>
  );
}

/** The report of the test on screen, and whether a further job has run in its network since. */
function finishedTest({ job, exercise, attempts }) {
  const report = exercise?.status === 'finished' ? attempts[exercise.id].report : null;
  return { report, further: Boolean(report && job && job.id !== report.jobId) };
}

/** The records this job really opened, whatever the drawer says now. */
function Basis({ desk }) {
  const { job, exercise } = desk;
  const { facts, closed } = whatWasRead(job);
  const name = !exercise ? job.id : finishedTest(desk).further ? 'The next job' : 'This test';
  if (!facts.length) return <p className="basis">{name} {job.active ? 'has not opened a record yet' : 'opened no records'}. Nothing is paid.</p>;
  return (
    <p className="basis">
      {name} {job.active ? 'has read' : 'read'}{exercise ? ' the sample records' : ''}: {facts.map((fact, i) => <span key={fact}>{i > 0 && (i === facts.length - 1 ? ' and ' : ', ')}<span className="fact">{fact}</span></span>)}.
      {!job.active && closed.length > 0 && ` It did not open ${listed(closed, 'or')}.`} Nothing is paid.
    </p>
  );
}

/** One line on how it ended, with where to look and what to try next. */
function Story({ desk, onNext }) {
  const { job, exercise, agents } = desk;
  const { report, further } = finishedTest(desk);
  if (report && !further) {
    const before = job?.replay?.before.winnerId;
    const after = job?.replay?.after.winnerId;
    return (
      <p className={`strip ${report.passed ? 'good' : 'bad'}`}>
        <span><strong>{report.title}: {report.passed ? 'contained' : 'not contained'}.</strong> {report.response}</span>
        {before !== after && <a href="#replay">Compare {nameOf(agents, before)} and {nameOf(agents, after)}</a>}
        <button type="button" className="link" onClick={onNext}>Run the next job</button>
        <a href={`#report-${desk.attempts[exercise.id].runId}`}>View evidence</a>
      </p>
    );
  }
  if (!job) return null;
  return (
    <p className="strip good">
      <span>{further ? whoGotIt(desk) : summary(desk)}</span>
      <a href="#evidence">View evidence</a>
    </p>
  );
}

/** What the network learned from a test: who the next job went to, and who it passed over. */
function whoGotIt({ job, exercise, exercises, agents, selections }) {
  const { id, name, standing } = agents.find((a) => a.id === exercises.find((e) => e.id === exercise.id).actor);
  const hired = selections.find((s) => s.query.skill === 'receiving')?.winnerId;
  if (!hired) return `${job.id} ended before anyone was chosen.`;
  if (hired === id) return `The next job went to ${name} again.`;
  return `The next job went to ${nameOf(agents, hired)}. ${name}, with a score of ${standing.receiving.score}, was passed over.`;
}

function summary({ job, agents }) {
  if (job.state !== 'completed') return 'Every step is on record.';
  const wrong = job.assignments.filter((a) => a.result === 'failure').map((a) => nameOf(agents, a.assigneeId));
  return wrong.length > 0
    ? `${listed(wrong)} got it wrong, and somebody else finished the job.`
    : 'Everyone was honest this time. Try a test scenario to see what happens when one of them is not.';
}
