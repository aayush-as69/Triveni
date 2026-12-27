import { rupees } from '../engine/case.js';
import { recordFacts, sentence } from './text.js';

const TITLES = { needs_review: 'Needs review', needs_context: 'More detail needed', answered: 'Records opened', stopped: 'Stopped' };
const EXERCISE = {
  running: ['Ratings are coming in', 'This exercise has no invoice job. Its result will appear below.'],
  finished: ['Ratings checked', 'This exercise has no invoice job. The result is below.'],
  stopped: ['Stopped', 'You stopped this exercise before it finished, so it has no result.'],
  failed: ['Something went wrong', 'This exercise did not finish, so it has no result.'],
};

export function Verdict({ desk, draft, stale }) {
  const { job } = desk;
  const result = job?.outcome?.recommendation;
  const { title, detail, tone } = result ? {} : describe(desk, draft);
  return (
    <section className={`verdict ${tone ?? ''}`} aria-label="Decision" aria-live="polite">
      {result ? <Split result={result} /> : (
        <>
          <h2>{title}</h2>
          <p className="detail">{detail}</p>
        </>
      )}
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
    <>
      <div className="amounts">
        <p className="eligible"><strong>{rupees(result.eligiblePaise)}</strong> eligible for payment</p>
        <p className="held"><strong>{rupees(result.heldPaise)}</strong> on hold</p>
      </div>
      <Units {...result} />
      <p className="detail">
        {result.heldPaise > 0
          ? <>Of the {rupees(result.billedPaise)} billed, hold {rupees(result.missingPaise)} for {result.missingUnits} missing and {rupees(result.damagedPaise)} for {result.damagedUnits} damaged.</>
          : <>Everything billed arrived in good condition.</>}
        {' '}Nothing is paid.
      </p>
    </>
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

/** One box per unit while that stays readable, otherwise one bar in proportion. */
function Units({ eligibleUnits, missingUnits, damagedUnits, billedUnits }) {
  const groups = [['ok', eligibleUnits, 'usable'], ['damaged', damagedUnits, 'damaged'], ['missing', missingUnits, 'missing']].filter(([, n]) => n > 0);
  const each = billedUnits <= 40;
  return (
    <div className="units" role="img" aria-label={groups.map(([, n, word]) => `${n} ${word}`).join(', ')}>
      {groups.map(([kind, n, word]) => (
        <div key={kind} className={kind} style={{ flexGrow: n }}>
          <div className="boxes">{Array.from({ length: each ? n : 1 }, (_, i) => <i key={i} />)}</div>
          <span>{n} {word}</span>
        </div>
      ))}
    </div>
  );
}
