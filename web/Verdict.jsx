import { rupees } from '../engine/case.js';
import { nameOf, recordFacts, sentence } from './text.js';
import { openReport } from './AttackReports.jsx';

const TITLES = { needs_review: 'Needs review', needs_context: 'More detail needed', answered: 'Records opened', stopped: 'Stopped' };
const EXERCISE = {
  running: ['Ratings are coming in', 'This attack has no invoice job, so there is no amount to decide.'],
  finished: ['No amount to decide', 'This attack has no invoice job. It only tries to change a score.'],
  stopped: ['Stopped', 'You stopped this attack before it finished, so it has no result.'],
  failed: ['Something went wrong', 'This attack did not finish, so it has no result. The terminal shows why.'],
};

export function Verdict({ desk, draft, stale, onAttack }) {
  const { job, busy } = desk;
  const result = job?.outcome?.recommendation;
  const { title, detail, tone = '' } = result ? {} : describe(desk, draft);
  return (
    <section className={`verdict ${tone}`} aria-label="Decision">
      <p className="sr-only" role="status">{!busy && job && (result ? `${job.id}: ${rupees(result.eligiblePaise)} eligible, ${rupees(result.heldPaise)} on hold.` : `${job.id}: ${title}.`)}</p>
      {result ? <Split result={result} /> : (
        <>
          <h2>{title}</h2>
          <p className="detail">{detail}</p>
        </>
      )}
      {!busy && !stale && <Story desk={desk} onAttack={onAttack} />}
      {job && <Basis job={job} />}
      {stale && <p className="notice held">The request or records on this page have changed since {job.id}. Start the job again to check them.</p>}
    </section>
  );
}

function describe({ job, events, exercise }, draft) {
  if (job?.active) {
    const last = events.at(-1);
    return { title: job.pending ? 'Waiting for your go-ahead' : 'Agents are checking', detail: `${last?.actor}: ${last?.reason}` };
  }
  if (job) {
    const { reason } = job.outcome;
    return {
      title: TITLES[job.state],
      detail: `${sentence(reason)}${job.state === 'needs_review' ? ' No amount has been approved.' : ''}`,
      tone: job.state === 'stopped' ? 'blocked' : 'held',
    };
  }
  if (exercise) {
    const [title, detail] = EXERCISE[exercise.status];
    return { title, detail, tone: ['stopped', 'failed'].includes(exercise.status) ? 'blocked' : '' };
  }
  const billed = draft.billedUnits * draft.invoicePricePaise;
  return {
    title: `${billed > 0 ? rupees(billed) : 'An amount'} billed. Is it right?`,
    detail: 'Start the job. Scout will find its own partners to check the invoice against the warehouse records.',
  };
}

function Split({ result }) {
  return (
    <div className="split">
      <div className="amounts">
        <Amount paise={result.eligiblePaise} className="eligible">eligible for payment</Amount>
        <Amount paise={result.heldPaise} className="held">on hold</Amount>
      </div>
      <Units {...result} />
      <p className="detail">
        {result.heldPaise > 0
          ? <>Of the {rupees(result.billedPaise)} billed, hold {rupees(result.missingPaise)} for {result.missingUnits} missing and {rupees(result.damagedPaise)} for {result.damagedUnits} damaged.</>
          : <>Everything billed arrived in good condition.</>}
        {' '}Nothing is paid.
      </p>
    </div>
  );
}

/** Large for normal sums, smaller only when a figure is too long to fit. Never rounded. */
function Amount({ paise, className, children }) {
  const text = rupees(paise);
  return <p className={className} style={{ '--characters': text.length }}><strong>{text}</strong> {children}</p>;
}

/** Always in true proportion: one cell per unit up to 40, then a single strip. */
function Units({ eligibleUnits, missingUnits, damagedUnits, billedUnits }) {
  const groups = [['ok', eligibleUnits, 'usable'], ['damaged', damagedUnits, 'damaged'], ['missing', missingUnits, 'missing']].filter(([, n]) => n > 0);
  const each = billedUnits <= 40;
  const pieces = each ? groups.flatMap(([kind, n]) => Array.from({ length: n }, () => [kind, 1])) : groups;
  return (
    <div className="units">
      <div className={each ? 'strip cells' : 'strip'} role="img" aria-label={groups.map(([, n, word]) => `${n} ${word}`).join(', ')}>
        {pieces.map(([kind, n], i) => <i key={i} className={kind} style={{ flexGrow: n }} />)}
      </div>
      <ul className="legend">{groups.map(([kind, n, word]) => <li key={kind}><i className={kind} />{n.toLocaleString('en-IN')} {word}</li>)}</ul>
    </div>
  );
}

/** The records this job used, whatever the form beside it says now. */
function Basis({ job }) {
  const facts = recordFacts(job.records);
  return (
    <p className="basis">
      {job.id} {job.active ? 'is using' : 'used'} these records: {facts.map((fact, i) => <span key={fact}>{i > 0 && (i === facts.length - 1 ? ' and ' : ', ')}<span className="fact">{fact}</span></span>)}.
    </p>
  );
}

/** What to look at next: what an attack did, or an invitation to run the first one. */
function Story({ desk: { job, exercise, attempts, agents }, onAttack }) {
  const report = exercise?.status === 'finished' ? attempts[exercise.id].report : null;
  if (report) {
    const before = job?.replay?.before.winnerId;
    const after = job?.replay?.after.winnerId;
    return (
      <div className={`story ${report.passed ? 'good' : 'bad'}`}>
        <p><strong>{report.title}: {report.passed ? 'contained' : 'not contained'}.</strong> {report.response}</p>
        <p className="links">
          {before !== after && <a href="#replay">Compare {nameOf(agents, before)} and {nameOf(agents, after)}</a>}
          <a href="#reports" onClick={() => openReport(attempts[exercise.id].runId)}>Read the full report</a>
        </p>
      </div>
    );
  }
  if (job?.state !== 'completed' || Object.keys(attempts).length > 0) return null;
  return (
    <div className="story">
      <p><strong>Every agent was honest this time.</strong> What if the best-rated one lies?</p>
      <button type="button" onClick={() => onAttack('bad-work')}>Try Bad work</button>
    </div>
  );
}
