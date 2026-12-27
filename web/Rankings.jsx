import { Fold } from './layout.jsx';
import { portrait } from './team/Stage.jsx';
import { nameOf } from './text.js';

export function Rankings({ desk: { job, selections, agents }, onSelect }) {
  const latest = ['receiving', 'review'].map((skill) => selections.findLast((s) => s.query.skill === skill)).filter(Boolean);
  return (
    <section className="rankings" id="rankings" aria-labelledby="rankings-title">
      <h2 id="rankings-title">Why these agents?</h2>
      {latest.length === 0 && <p className="empty">Nobody has been chosen yet. Start a check to see the ranking and why others were ruled out.</p>}
      {latest.length > 0 && (
        <Fold summary={`See how ${job.id} ranked its candidates`}>
          <div className="columns">
            {latest.map((s) => (
              <div key={s.query.skill}>
                <h3>{nameOf(agents, s.byId)} looked for {s.query.skill}{selections.filter((m) => m.query.skill === s.query.skill).length > 1 ? ', second search' : ''}</h3>
                <RankingTable selection={s} onSelect={onSelect} />
              </div>
            ))}
          </div>
        </Fold>
      )}
    </section>
  );
}

function RankingTable({ selection: { candidates, eligibleIds, excluded, query, winnerId }, onSelect }) {
  const find = (id) => candidates.find((c) => c.id === id);
  const ruledOut = excluded.filter(({ id }) => find(id).skills.includes(query.skill));
  const row = (id, className, result) => {
    const c = find(id);
    return (
      <tr key={id} className={className}>
        <td className="person">{portrait(id) && <img src={portrait(id)} alt="" width="36" height="36" />}<button type="button" className="link" onClick={() => onSelect(id)}>{c.name}</button></td><td>{c.owner}</td><td className="number">{c.score}</td><td>{result}</td>
      </tr>
    );
  };
  return (
    <table>
      <thead><tr><th scope="col">Agent</th><th scope="col">Owner</th><th scope="col" className="number">Score</th><th scope="col">Result</th></tr></thead>
      <tbody>
        {eligibleIds.map((id) => row(id, id === winnerId ? 'winner' : '', id === winnerId ? 'Chosen' : 'Eligible, ranked lower'))}
        {ruledOut.map(({ id, reasons }) => row(id, 'out', reasons.join('. ')))}
      </tbody>
    </table>
  );
}
