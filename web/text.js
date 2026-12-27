import { rupees } from '../engine/case.js';

export const nameOf = (agents, id) => agents.find((a) => a.id === id)?.name ?? id;

export function messageText({ actorId, message, to, payload }, agents) {
  const from = nameOf(agents, actorId);
  const partner = nameOf(agents, to);
  switch (message) {
    case 'assign': return `${from} wants to give the receiving check to ${partner}.`;
    case 'claim': return `${from} wants to claim ${payload.acceptedUnits} usable units, worth ${rupees(payload.eligiblePaise)}.`;
    case 'review_request': return `${from} wants ${partner} to review the claim.`;
    case 'verdict': return `${from} wants to return its verdict: ${payload.reason}.`;
    default: return `${from} wants to message ${partner}.`;
  }
}

/** Short form of an exclusion reason for tight spaces. */
export function shortReason(reason = '') {
  if (reason.startsWith('Not permitted')) return 'No permission';
  if (reason.startsWith('Same owner')) return 'Same owner';
  if (reason.startsWith('Failed')) return 'Failed this job';
  return reason;
}
