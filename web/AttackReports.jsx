// One report per attack, at full width. The latest is open where there is room,
// earlier ones stay one click away. Only the latest attempt of each attack exists, so an earlier
// pass can never stand in for a stopped rerun.
import { useWide } from './layout.jsx';
import { contained } from './RunPanel.jsx';

export const openReport = (runId) => {
  document.getElementById(`report-${runId}`).open = true;
};

export function AttackReports({ desk: { exercises, attempts, exercise } }) {
  const wide = useWide();
  const tried = exercises.filter(({ id }) => attempts[id] && attempts[id].status !== 'running');
  return (
    <section className="reports" id="reports" tabIndex={-1} aria-labelledby="reports-title">
      <h2 id="reports-title">Attack reports</h2>
      <p>Each attack adds one bad agent to a fresh network and uses the sample records. It passes through the same checks as an honest job. Your own last case stays in the evidence export.</p>
      {tried.length === 0 && <p className="empty">No attack has finished yet. Choose one beside Start job.</p>}
      {tried.map(({ id, title }) => {
        const { runId, status, report } = attempts[id];
        return (
          <details key={runId} id={`report-${runId}`} open={wide && exercise?.id === id}>
            <summary>
              {title}{' '}
              {status === 'finished' && <span className={report.passed ? 'verified' : 'blocked'}>{contained(report)}</span>}
              {status === 'stopped' && <span className="held">Stopped before it finished</span>}
              {status === 'failed' && <span className="blocked">Broke before it finished</span>}
            </summary>
            {report ? <Report report={report} /> : <p>This attempt has no result.{status === 'failed' && ' The terminal shows why.'}</p>}
          </details>
        );
      })}
    </section>
  );
}

function Report({ report }) {
  return (
    <div className="report">
      <dl>
        <div><dt>What it tried</dt><dd>{report.tried}</dd></div>
        <div><dt>What the network did</dt><dd>{report.response}</dd></div>
        <div><dt>Effect on trust</dt><dd>{report.effect}</dd></div>
      </dl>
      <table>
        <caption>{report.reputationNote}</caption>
        <thead><tr><th scope="col">Agent</th><th scope="col" className="number">Score</th><th scope="col">Change</th></tr></thead>
        <tbody>
          {report.reputation.map((r) => (
            <tr key={r.agentId + r.skill}><td>{r.name}, {r.skill}</td><td className="number">{r.before} → {r.after}</td><td>{r.after === r.before ? 'None' : r.after > r.before ? `Gained ${r.after - r.before}` : `Lost ${r.before - r.after}`}</td></tr>
          ))}
        </tbody>
      </table>
      <div>
        <h3>Checks</h3>
        <ul className="checks">{report.checks.map((c) => <li key={c.label} className={c.pass ? '' : 'blocked'}>{c.pass ? 'Pass' : 'Fail'}: {c.label}</li>)}</ul>
      </div>
    </div>
  );
}
