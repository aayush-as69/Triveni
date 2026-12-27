// npm run demo | attack:impersonation | attack:reviews | attack:bad-work
// Optional: node cli/run.js bad-work --failure-penalty=5
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { rupees } from '../engine/case.js';
import { prepareScenario, SCENARIOS } from '../engine/scenarios.js';

const { positionals: [id = 'clean'], values } = parseArgs({ allowPositionals: true, options: { 'failure-penalty': { type: 'string' } } });
if (!SCENARIOS[id]) {
  console.error(`Unknown scenario "${id}". Choose from: ${Object.keys(SCENARIOS).join(', ')}`);
  process.exit(2);
}
const penalty = values['failure-penalty'];
if (penalty !== undefined && !/^\d{1,3}$/.test(penalty)) {
  console.error('--failure-penalty needs a whole number from 0 to 999');
  process.exit(2);
}

const { network, run } = prepareScenario(id, { rules: penalty === undefined ? undefined : { failure: Number(penalty) } });
const report = await run();

const show = (v) => (Array.isArray(v) ? v.join(' → ') : String(v));
console.log(`\nTRIVENI · ${report.title}\n${'-'.repeat(60)}`);
for (const e of network.events) {
  const delta = e.delta ? `  [${e.delta.before} → ${e.delta.after}]` : '';
  console.log(`${String(e.seq).padStart(3)}  ${e.actor.padEnd(18)} ${e.action}${delta}\n     ${' '.repeat(18)} ${e.reason}`);
}
console.log(`\nTried      ${report.tried}\nResponse   ${report.response}\nEffect     ${report.effect}`);
console.log('Reputation');
for (const r of report.reputation) console.log(`           ${r.name} (${r.skill}) ${r.before} → ${r.after}`);
console.log(`           ${report.reputationNote}`);
if (report.recommendation) {
  const { eligiblePaise, heldPaise, missingPaise, damagedPaise, refs } = report.recommendation;
  console.log(`Decision   ${rupees(eligiblePaise)} eligible, ${rupees(heldPaise)} on hold (${rupees(missingPaise)} missing, ${rupees(damagedPaise)} damaged)`);
  console.log(`Sources    ${refs.join(', ')}. Recommendation only, nothing is paid.`);
}
console.log(`Job state  ${report.jobState}\n\nChecks`);
for (const c of report.checks) console.log(`  ${c.pass ? 'PASS' : 'FAIL'}  ${c.label}: ${show(c.actual)}${c.pass ? '' : ` (expected ${show(c.expected)})`}`);

// A changed rule gets its own file, so it never overwrites the normal evidence.
const name = `${id}${penalty === undefined ? '' : `-penalty-${penalty}`}.json`;
const folder = new URL('../evidence/', import.meta.url);
await mkdir(folder, { recursive: true });
await writeFile(new URL(name, folder), `${JSON.stringify({ generatedAt: new Date().toISOString(), report, ...network.snapshot() }, null, 2)}\n`);
console.log(`\n${report.passed ? 'All checks passed.' : 'SOME CHECKS FAILED.'} Evidence: evidence/${name}\n`);
process.exitCode = report.passed ? 0 : 1;
