// Partner discovery. A pure function of (candidates, query), which is also what
// lets Trust Replay re-run a selection without touching the network.

export function rankCandidates(candidates, query) {
  const eligible = [];
  const excluded = [];
  for (const candidate of candidates) {
    const reasons = exclusionReasons(candidate, query);
    if (reasons.length) excluded.push({ id: candidate.id, reasons });
    else eligible.push(candidate);
  }
  eligible.sort((a, b) => b.score - a.score || b.successes - a.successes || (a.id < b.id ? -1 : 1));
  return { winnerId: eligible[0]?.id ?? null, eligibleIds: eligible.map((c) => c.id), excluded };
}

function exclusionReasons(candidate, { skill, needs, independentFrom, exclude }) {
  const reasons = [];
  if (!candidate.skills.includes(skill)) reasons.push(`Does not offer ${skill}`);
  const lacking = needs.filter((tool) => !candidate.tools.includes(tool));
  if (lacking.length) reasons.push(`Not permitted to use ${lacking.join(', ')}`);
  if (!candidate.available) reasons.push('Unavailable');
  for (const party of independentFrom) {
    if (party.id === candidate.id) reasons.push('Already in this job');
    else if (party.owner === candidate.owner) reasons.push(`Same owner as ${party.name}`);
  }
  if (exclude.includes(candidate.id)) reasons.push('Failed or declined this job already');
  return reasons;
}
