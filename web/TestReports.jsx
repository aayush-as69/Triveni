// One report per test scenario. The latest is open where there is room, earlier ones
// stay one click away. Only the latest attempt of each exists, so an earlier pass can
// never stand in for a stopped rerun.
import { useWide } from './layout.jsx';
import { contained } from './Scenarios.jsx';

export function TestReports({ desk: { exercises, attempts, exercise }, wanted }) {
  const wide = useWide();
  const tried = exercises.filter(({ id }) => attempts[id] && attempts[id].status !== 'running');
  const expired = wanted && !tried.some(({ id }) => `report-${attempts[id].runId}` === wanted);
  return (
    <section id="reports" className="reports" tabIndex={-1} aria-labelledby="reports-title">
      <h2 id="reports-title">Test reports</h2>
      <p>Each test adds one bad agent to a fresh network and uses the sample records. It passes through the same checks as an honest job. Your own checks, scores and settings are not touched.</p>
      {expired && <p className="strip held">That report is no longer here. Only the latest attempt of each test is kept, until Reset.</p>}
      {tried.length === 0 && <p className="empty">No test has finished yet. Choose one under Test scenarios in the workspace.</p>}
      {tried.map(({ id, title }) => {
        const { runId, status, report } = attempts[id];
        return (
          <details key={runId} id={`report-${runId}`} tabIndex={-1} open={wide && exercise?.id === id}>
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
