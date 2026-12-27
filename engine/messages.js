// Signed messages between agents: one canonical form, one verification path.
import { verify } from 'node:crypto';

/** JSON with sorted keys, so signer and verifier always see the same bytes. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

// What each message must contain before anyone acts on it.
const isText = (value) => typeof value === 'string';
const isTextList = (value) => Array.isArray(value) && value.every(isText);
const isClaim = (c) => Number.isSafeInteger(c?.acceptedUnits) && Number.isSafeInteger(c.eligiblePaise) && isTextList(c.refs);
const isReason = (p) => isText(p.reason) && isTextList(p.refs);
const isVerdict = (p) => isReason(p)
  && (p.result === 'unverifiable' || (['supported', 'discrepancy'].includes(p.result) && isClaim(p.expected)));
const isAnything = () => true;

// Who may send each message, to whom, and on which kind of assignment.
// A worker holds a "receiving" assignment, so it can never send a verdict.
const worker = (a) => [a.assigneeId, a.issuerId];
const issuer = (a) => [a.issuerId, a.assigneeId];
const ROUTES = {
  assign: { on: ['receiving'], parties: issuer, valid: isAnything },
  claim: { on: ['receiving'], parties: worker, valid: isClaim },
  decline: { on: ['receiving'], parties: worker, valid: isReason },
  evidence_request: { on: ['receiving'], parties: worker, valid: isReason },
  review_request: { on: ['review'], parties: issuer, valid: isAnything },
  verdict: { on: ['review'], parties: (a, job) => [a.assigneeId, job.requesterId], valid: isVerdict },
  accept: { on: ['receiving', 'review'], parties: worker, valid: isAnything },
};

const reject = (code, reason) => ({ ok: false, code, reason });

/** Every message, honest or hostile, goes through this function. */
export function verifyMessage(envelope, { registry, consumed, job }) {
  const { signature, ...body } = envelope;
  const sender = registry.get(body.from);
  if (!sender) return reject('unknown_sender', 'The sender is not in the registry.');
  if (!verify(null, Buffer.from(canonical(body)), sender.publicKey, Buffer.from(String(signature), 'base64'))) {
    return reject('identity_mismatch', `The signature does not match the key registered for ${sender.name}.`);
  }
  if (consumed.has(body.id)) return reject('duplicate', 'This message was already used.');
  const assignment = job?.active && job.id === body.jobId ? job.assignments.get(body.assignmentId) : null;
  if (assignment?.status !== 'open') return reject('no_assignment', 'It does not point to a current assignment, so there is no work to credit.');
  const route = ROUTES[body.type];
  if (!route) return reject('not_evidence', 'Opinions are not evidence. Only checked work is scored.');
  const name = label(body.type).toLowerCase();
  if (!route.on.includes(assignment.skill)) return reject('wrong_role', `A ${name} is not allowed on a ${assignment.skill} assignment.`);
  const [from, to] = route.parties(assignment, job);
  if (body.from !== from || body.to !== to) return reject('wrong_party', 'The sender or recipient does not belong to this step.');
  if (body.step !== job.step) return reject('stale_step', 'The message belongs to a different step.');
  if (body.type === 'claim' && assignment.claim) return reject('already_claimed', 'A claim was already submitted for this assignment.');
  if (!route.valid(body.payload ?? {})) return reject('malformed', `The ${name} is incomplete, so it was not used.`);
  return { ok: true };
}

export function label(messageType) {
  const text = String(messageType).replaceAll('_', ' ');
  return text[0].toUpperCase() + text.slice(1);
}
