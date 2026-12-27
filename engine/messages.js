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

// Who may send each message type, to whom, and on which kind of assignment.
// A worker holds a "receiving" assignment, so it can never send a verdict.
const worker = (a) => [a.assigneeId, a.issuerId];
const issuer = (a) => [a.issuerId, a.assigneeId];
const ROUTES = {
  assign: { on: ['receiving'], parties: issuer },
  claim: { on: ['receiving'], parties: worker },
  decline: { on: ['receiving'], parties: worker },
  evidence_request: { on: ['receiving'], parties: worker },
  review_request: { on: ['review'], parties: issuer },
  verdict: { on: ['review'], parties: (a, job) => [a.assigneeId, job.requesterId] },
  accept: { on: ['receiving', 'review'], parties: worker },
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
  if (!route.on.includes(assignment.skill)) return reject('wrong_role', `A ${label(body.type).toLowerCase()} is not allowed on a ${assignment.skill} assignment.`);
  const [from, to] = route.parties(assignment, job);
  if (body.from !== from || body.to !== to) return reject('wrong_party', 'The sender or recipient does not belong to this step.');
  if (body.step !== job.step) return reject('stale_step', 'The message belongs to a different step.');
  if (body.type === 'claim' && assignment.claim) return reject('already_claimed', 'A claim was already submitted for this assignment.');
  return { ok: true };
}

export function label(messageType) {
  const text = String(messageType).replaceAll('_', ' ');
  return text[0].toUpperCase() + text.slice(1);
}
