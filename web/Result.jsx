// What came out of the check, and the headline above the stage.
import { rupees } from '../engine/case.js';
import { portrait } from './team/Stage.jsx';
import { messageText, nameOf, recordFacts, sentence } from './text.js';

/** One headline for the moment, with the engine's own reason under it. */
export function StageTitle({ desk, scene }) {
  const { job, busy, events, agents, exercise } = desk;
  const result = job?.outcome?.recommendation;
  const latest = events.findLast((e) => e.kind !== 'score');
  return (
    <div className={`stage-title ${job?.outcome && !result ? 'final' : ''}`}>
      <p className="sr-only" role="status">{!busy && job && (result ? `${job.id}: ${rupees(result.eligiblePaise)} eligible, ${rupees(result.heldPaise)} on hold.` : `${job.id}: ${scene.title}.`)}</p>
      <h2>{scene.title}</h2>
      {!job && !exercise
        ? <p><strong lang="hi">तीन साथी, एक भरोसेमंद फ़ैसला।</strong> <span>Three agents. One verified decision.</span></p>
        : <p>{job?.pending ? messageText(job.pending, agents) : job?.outcome ? sentence(job.outcome.reason) : latest && sentence(latest.reason)}</p>}
    </div>
  );
}

/** Candidates who did not get the work, and why. */
export function PassedOver({ scene, desk: { selections }, onSelect }) {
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

export function Result({ desk, stale }) {
  const { job, busy } = desk;
  const result = job?.outcome?.recommendation;
  return (
    <section className="result" aria-label="Decision">
      {result ? <Split result={result} /> : <p className="empty">{waitingText(desk)}</p>}
      {job && <Basis job={job} />}
      {stale && <p className="strip held">The request or records have changed since {job.id}. Start the check again to use them.</p>}
      {!busy && !stale && <Story desk={desk} />}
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

/** The records this job used, whatever the drawer says now. */
function Basis({ job }) {
  const facts = recordFacts(job.records);
  return (
    <p className="basis">
      {job.id} {job.active ? 'is using' : 'used'} these records: {facts.map((fact, i) => <span key={fact}>{i > 0 && (i === facts.length - 1 ? ' and ' : ', ')}<span className="fact">{fact}</span></span>)}. Nothing is paid.
    </p>
  );
}

/** The one-line outcome of a test scenario, or a pointer to the evidence. */
function Story({ desk: { job, exercise, attempts, agents } }) {
  const attempt = exercise?.status === 'finished' ? attempts[exercise.id] : null;
  if (attempt) {
    const { report } = attempt;
    const before = job?.replay?.before.winnerId;
    const after = job?.replay?.after.winnerId;
    return (
      <p className={`strip ${report.passed ? 'good' : 'bad'}`}>
        <span><strong>{report.title}: {report.passed ? 'contained' : 'not contained'}.</strong> {report.response}</span>
        {before !== after && <a href="#replay">Compare {nameOf(agents, before)} and {nameOf(agents, after)}</a>}
        <a href={`#report-${attempt.runId}`}>View evidence</a>
      </p>
    );
  }
  if (!job) return null;
  return (
    <p className="strip good">
      <span>{job.state === 'completed' ? 'Everyone was honest this time. Try a test scenario to see what happens when one of them is not.' : 'Every step is on record.'}</span>
      <a href="#evidence">View evidence</a>
    </p>
  );
}
