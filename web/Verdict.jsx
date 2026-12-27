import { rupees } from '../engine/case.js';

const TITLES = { needs_review: 'Needs review', needs_context: 'More detail needed', answered: 'Records opened', stopped: 'Stopped' };

export function Verdict({ desk, billed, stale }) {
  const { job, events, exercise } = desk;
  const result = job?.outcome?.recommendation;
  const billedPaise = billed.billedUnits * billed.invoicePricePaise;

  if (result) {
    return (
      <section className="verdict" aria-label="Decision" aria-live="polite">
        <div className="amounts">
          <p className="eligible"><strong>{rupees(result.eligiblePaise)}</strong> eligible for payment</p>
          <p className="held"><strong>{rupees(result.heldPaise)}</strong> on hold</p>
        </div>
        <Units {...result} />
        <p className="detail">
          {result.heldPaise > 0
            ? <>Of the {rupees(result.billedPaise)} billed, hold {rupees(result.missingPaise)} for {result.missingUnits} missing and {rupees(result.damagedPaise)} for {result.damagedUnits} damaged.</>
            : <>Everything billed arrived in good condition.</>}
          {' '}Sources: {result.refs.map((r, i) => <span className="ref" key={r}>{i > 0 && ' '}{r}{i < 3 ? ',' : '.'}{' '}</span>)}Nothing is paid.
        </p>
        {stale && <p className="notice held">You changed the records after this result. Start the job again to update it.</p>}
      </section>
    );
  }

  let title = `${Number.isSafeInteger(billedPaise) && billedPaise > 0 ? rupees(billedPaise) : 'An amount'} billed. Is it right?`;
  let detail = 'Start the job. Scout will find its own partners to check the invoice against the warehouse records.';
  let tone = '';
  if (job?.active) {
    title = job.pending ? 'Waiting for your go-ahead' : 'Agents are checking';
    detail = `${events.at(-1)?.actor}: ${events.at(-1)?.reason}`;
  } else if (job) {
    title = TITLES[job.state];
    detail = `${job.outcome.reason}${/[.?!]$/.test(job.outcome.reason) ? '' : '.'}${job.state === 'needs_review' ? ' No amount has been approved.' : ''}`;
    tone = job.state === 'stopped' ? 'blocked' : 'held';
  } else if (exercise) {
    title = exercise.running ? 'Ratings are coming in' : 'No rating counted';
    detail = 'This exercise has no invoice job. The result is below.';
  }
  return (
    <section className={`verdict ${tone}`} aria-label="Decision" aria-live="polite">
      <h2>{title}</h2>
      <p className="detail">{detail}</p>
      {stale && job && !job.active && <p className="notice held">You changed the records after this result. Start the job again to update it.</p>}
    </section>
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
