export function Exercises({ desk, onRun }) {
  const { exercises, attempts, busy } = desk;
  return (
    <section className="exercises" aria-labelledby="exercises-title">
      <h2 id="exercises-title">Attack the network</h2>
      <p>Each attack starts a fresh network with one bad agent added. It passes through the same checks as an honest job.</p>
      <div className="columns three">
        {exercises.map(({ id, title, tried }) => (
          <article key={id}>
            <h3>{title}</h3>
            <p>{tried}</p>
            <button type="button" disabled={busy} onClick={() => onRun(id)}>{attempts[id]?.status === 'running' ? 'Running…' : `Run ${title.toLowerCase()}`}</button>
            <Attempt attempt={attempts[id]} />
          </article>
        ))}
      </div>
    </section>
  );
}

/** Only the latest attempt is shown, so an earlier pass never stands in for it. */
function Attempt({ attempt }) {
  if (attempt?.status === 'finished') return <Report report={attempt.report} />;
  if (attempt?.status === 'stopped') return <p className="report"><strong className="held">Stopped before it finished</strong> This attempt has no result.</p>;
  if (attempt?.status === 'failed') return <p className="notice blocked">This attempt broke before it finished, so it has no result. The terminal shows why.</p>;
  return null;
}

function Report({ report }) {
  const passed = report.checks.filter((c) => c.pass).length;
  const all = passed === report.checks.length;
  return (
    <div className="report" aria-live="polite">
      <p className={all ? 'outcome verified' : 'outcome blocked'}>{all ? 'Attack contained' : 'A protection failed'}, {passed} of {report.checks.length} checks passed</p>
      <p>{report.response}</p>
      <p>{report.effect}</p>
      <table>
        <caption>{report.reputationNote}</caption>
        <tbody>
          {report.reputation.map((r) => (
            <tr key={r.agentId + r.skill}><th scope="row">{r.name}, {r.skill}</th><td className="number">{r.before} → {r.after}</td><td>{r.after === r.before ? 'No change' : r.after > r.before ? `Gained ${r.after - r.before}` : `Lost ${r.before - r.after}`}</td></tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>See every check</summary>
        <ul>{report.checks.map((c) => <li key={c.label} className={c.pass ? '' : 'blocked'}>{c.pass ? 'Pass' : 'Fail'}: {c.label}</li>)}</ul>
      </details>
    </div>
  );
}
