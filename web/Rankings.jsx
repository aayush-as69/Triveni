import { nameOf } from './text.js';

export function Rankings({ desk, onSelect }) {
  const { job, selections, agents } = desk;
  const mine = selections.filter((s) => s.jobId === job?.id);
  const latest = ['receiving', 'review'].map((skill) => mine.findLast((s) => s.query.skill === skill)).filter(Boolean);
  return (
    <section className="rankings" aria-labelledby="rankings-title">
      <h2 id="rankings-title">How partners were chosen</h2>
      {latest.length === 0 && <p className="empty">Nobody has been chosen yet. Start a job to see the ranking and why others were ruled out.</p>}
      <div className="columns">
        {latest.map((s) => (
          <div key={s.query.skill}>
            <h3>{nameOf(agents, s.byId)} looked for {s.query.skill}{mine.filter((m) => m.query.skill === s.query.skill).length > 1 ? ', second search' : ''}</h3>
            <RankingTable selection={s} onSelect={onSelect} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function RankingTable({ selection, onSelect }) {
  const { candidates, eligibleIds, excluded, query, winnerId } = selection;
  const find = (id) => candidates.find((c) => c.id === id);
  const ruledOut = excluded.filter(({ id }) => find(id).skills.includes(query.skill));
  const name = (c) => (onSelect ? <button type="button" className="link" onClick={() => onSelect(c.id)}>{c.name}</button> : c.name);
  return (
    <table>
      <thead><tr><th scope="col">Agent</th><th scope="col">Owner</th><th scope="col" className="number">Score</th><th scope="col">Result</th></tr></thead>
      <tbody>
        {eligibleIds.map((id) => {
          const c = find(id);
          return <tr key={id} className={id === winnerId ? 'winner' : ''}><td>{name(c)}</td><td>{c.owner}</td><td className="number">{c.score}</td><td>{id === winnerId ? 'Chosen' : 'Eligible, ranked lower'}</td></tr>;
        })}
        {ruledOut.map(({ id, reasons }) => {
          const c = find(id);
          return <tr key={id} className="out"><td>{name(c)}</td><td>{c.owner}</td><td className="number">{c.score}</td><td>{reasons.join('. ')}</td></tr>;
        })}
      </tbody>
    </table>
  );
}
