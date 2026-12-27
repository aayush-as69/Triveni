// Agent profiles and their decision policies.
//
// A policy is a function: observation in, one action out. It sees only what its
// agent has been given or has read with its own tools. It never names a partner
// in code; it picks from the ranking that discovery returned.
import { checkOrderInvoice, checkReceiving, rupees } from './case.js';

const RECEIVING_TOOLS = ['receipt.read', 'inspection.read'];
const REVIEW_TOOLS = ['order.read', 'invoice.read', 'receipt.read', 'inspection.read'];

export const PROFILES = [
  { id: 'disha', name: 'Disha', hindi: 'दिशा', owner: 'Asha Traders', role: 'requester', skills: ['requesting'], tools: ['intent.classify', 'order.read', 'invoice.read'], bio: 'Understands the request, checks the order against the invoice and finds a specialist.' },
  { id: 'daksh', name: 'Daksh', hindi: 'दक्ष', owner: 'Harbour Works', role: 'worker', skills: ['receiving', 'packing'], tools: RECEIVING_TOOLS, bio: 'Reads warehouse records and reports how many units are usable.' },
  { id: 'dhruv', name: 'Dhruv', hindi: 'ध्रुव', owner: 'Quayline Logistics', role: 'worker', skills: ['receiving'], tools: RECEIVING_TOOLS, bio: 'A second receiving specialist, ready if Daksh is not the best choice.' },
  { id: 'samarth', name: 'Samarth', hindi: 'समर्थ', owner: 'Liftwell Yard', role: 'worker', skills: ['receiving'], tools: ['receipt.read'], bio: 'Strong record on receipts, but not allowed to open inspections.' },
  { id: 'sakshi', name: 'Sakshi', hindi: 'साक्षी', owner: 'Nila Assurance', role: 'reviewer', skills: ['review'], tools: REVIEW_TOOLS, bio: 'Rechecks every claim from the original records.' },
  { id: 'dhwani', name: 'Dhwani', hindi: 'ध्वनि', owner: 'Harbour Works', role: 'reviewer', skills: ['review'], tools: REVIEW_TOOLS, bio: 'A capable reviewer with the same owner as Daksh.' },
];

/** Fictional prior outcomes. They pass through the same ledger as live ones. */
export function seedHistory(agentId, skill, successes) {
  return Array.from({ length: successes }, (_, n) => ({
    jobId: `SEED-${agentId}-${skill}-${n + 1}`, assignmentId: 'A1', agentId, skill,
    outcome: 'success', source: 'seed', evidence: ['Fictional starting history'],
  }));
}

export const SEEDS = [
  ...seedHistory('daksh', 'receiving', 4),
  ...seedHistory('daksh', 'packing', 2),
  ...seedHistory('dhruv', 'receiving', 3),
  ...seedHistory('samarth', 'receiving', 5),
  ...seedHistory('sakshi', 'review', 3),
  ...seedHistory('dhwani', 'review', 1),
];

const useTool = (tool, why) => ({ type: 'tool', tool, why });
const discover = (skill, needs, why) => ({ type: 'discover', skill, needs, why });
const send = (message, to, payload, why) => ({ type: 'send', message, to, payload, why });
const finish = (state, why, refs = []) => ({ type: 'finish', state, why, refs });

/** Disha: goal is a verified answer, or an honest stop. Uses the learned classifier. */
export function requesterPolicy(o) {
  if (o.error) return finish('needs_review', o.error);
  if (!o.intent) return useTool('intent.classify', 'Work out what the person is asking for');
  if (!o.inbox) return startCase(o);

  const { type, payload } = o.inbox;
  if (type === 'evidence_request') return finish('needs_review', payload.reason, payload.refs);
  if (type === 'decline' && payload.code !== 'cannot_do') return finish('needs_review', payload.reason, payload.refs);
  if (type === 'verdict' && payload.result === 'supported') return finish('completed', 'An independent reviewer confirmed the claim from the original records', payload.refs);
  if (type === 'verdict' && payload.result === 'unverifiable') return finish('needs_review', payload.reason, payload.refs);
  if (o.receivingAttempts > 1) return finish('needs_review', 'The one allowed replacement did not produce a verified claim either', payload.refs);
  return hireSpecialist(o);
}

// "Do not check INV-104" looks almost the same as "Check INV-104" to a word
// counter, so a plain rule catches refusals before anything is opened.
const REFUSAL = /\b(?:don[’']?t|do not|never|no need to|stop|cancel|skip) (?:want (?:you )?to )?(?:check|verif|compar|review|reconcil|match|open|show|look|start|run)/i;

function startCase(o) {
  const invoiceIds = [...new Set(o.request.toUpperCase().match(/\bINV-\d+\b/g))];
  const [invoiceId] = invoiceIds;
  if (REFUSAL.test(o.request)) return finish('needs_context', 'That reads as a request not to check, so I did nothing. Tell me what to check when you are ready.');
  if (o.intent.intent === 'unclear') return finish('needs_context', 'I could not tell what you need. Name the invoice and what to check.');
  if (!invoiceId) return finish('needs_context', 'Which invoice? Include its number, such as INV-104.');
  if (invoiceIds.length > 1) return finish('needs_context', `One invoice at a time, please. You named ${invoiceIds.join(' and ')}.`);
  if (!('order' in o.records)) return useTool('order.read', 'Open the order the invoice should match');
  if (!('invoice' in o.records)) return useTool('invoice.read', 'Open the invoice in question');
  const { order, invoice } = o.records;
  if (invoice && invoice.id !== invoiceId) return finish('needs_context', `${invoiceId} is not on this desk. The open invoice is ${invoice.id}.`);
  if (o.intent.intent === 'lookup') return finish('answered', 'Order and invoice opened. Ask for a check against the delivery to get a recommendation.', [order?.id, invoice?.id].filter(Boolean));
  const [problem] = checkOrderInvoice(order, invoice);
  if (problem) return finish('needs_review', problem.message, problem.refs);
  return hireSpecialist(o);
}

function hireSpecialist(o) {
  if (!o.ranking) return discover('receiving', RECEIVING_TOOLS, 'Find someone who can read the receipt and the inspection');
  if (!o.ranking.winnerId) return finish('needs_review', 'No eligible receiving specialist is available');
  const { order, invoice } = o.records;
  return send('assign', o.ranking.winnerId, {
    task: 'Report how many units are usable',
    orderId: order.id, invoiceId: invoice.id, sku: order.sku, orderedUnits: order.units, unitPricePaise: invoice.unitPricePaise,
  }, 'Highest verified receiving score among eligible agents');
}

/** Daksh and Dhruv: goal is a claim they can back with warehouse records. */
export function receivingPolicy(o) {
  const job = o.inbox.payload;
  if (o.error) return send('decline', o.inbox.from, { code: 'cannot_do', reason: o.error, refs: [] }, o.error);
  if (!o.sent.includes('accept')) return send('accept', o.inbox.from, {}, 'The task fits my skill and tools');
  if (!('receipt' in o.records)) return useTool('receipt.read', 'See how many units arrived');
  if (!('inspection' in o.records)) return useTool('inspection.read', 'See how many of those were damaged');

  const { receipt, inspection } = o.records;
  const [problem] = checkReceiving(receipt, inspection, job);
  if (problem?.code === 'missing') return send('evidence_request', o.inbox.from, { reason: problem.message, refs: problem.refs }, problem.message);
  if (problem) return send('decline', o.inbox.from, { code: 'inconsistent_records', reason: problem.message, refs: problem.refs }, problem.message);

  if (!o.sent.includes('claim')) {
    const acceptedUnits = receipt.deliveredUnits - inspection.damagedUnits;
    return send('claim', o.inbox.from, claimFor(acceptedUnits, job.unitPricePaise, [receipt.id, inspection.id]),
      `${receipt.deliveredUnits} arrived, ${inspection.damagedUnits} damaged`);
  }
  if (!o.ranking) return discover('review', REVIEW_TOOLS, 'Find a reviewer who is independent of both of us');
  if (!o.ranking.winnerId) return send('decline', o.inbox.from, { code: 'no_reviewer', reason: 'No independent reviewer is available, so the claim cannot be approved', refs: [] }, 'No independent reviewer is available');
  return send('review_request', o.ranking.winnerId, { task: 'Check my claim against the original records' }, 'Highest verified review score among independent agents');
}

export function claimFor(acceptedUnits, unitPricePaise, refs) {
  return { acceptedUnits, eligiblePaise: acceptedUnits * unitPricePaise, refs };
}

/**
 * Sakshi: goal is to find out whether the claim is true. It works from the held
 * side (billed minus everything missing or damaged), a different route from the
 * worker's and the server's, so a slip in one does not hide in the others.
 */
export function reviewerPolicy(o) {
  if (o.error) return verdict(o, 'unverifiable', { reason: o.error, refs: [] });
  if (!o.sent.includes('accept')) return send('accept', o.inbox.from, {}, 'I share no owner with either party');
  for (const tool of REVIEW_TOOLS) {
    if (!(tool.split('.')[0] in o.records)) return useTool(tool, 'Read the original, not the worker’s copy');
  }
  const { order, invoice, receipt, inspection } = o.records;
  const [problem] = [
    ...checkOrderInvoice(order, invoice),
    ...checkReceiving(receipt, inspection, { orderId: order?.id, sku: order?.sku, orderedUnits: order?.units }),
  ];
  if (problem) return verdict(o, 'unverifiable', { reason: problem.message, refs: problem.refs });

  const heldUnits = invoice.units - receipt.deliveredUnits + inspection.damagedUnits;
  const expected = claimFor(invoice.units - heldUnits, invoice.unitPricePaise, [receipt.id, inspection.id]);
  const refs = [`${receipt.id}.deliveredUnits`, `${inspection.id}.damagedUnits`];
  const wrong = [];
  if (o.claim.acceptedUnits !== expected.acceptedUnits) wrong.push(`claimed ${o.claim.acceptedUnits} units, records support ${expected.acceptedUnits}`);
  if (o.claim.eligiblePaise !== expected.eligiblePaise) wrong.push(`claimed ${rupees(o.claim.eligiblePaise)}, records support ${rupees(expected.eligiblePaise)}`);
  if (o.claim.refs.join() !== expected.refs.join()) wrong.push('cited the wrong records');
  if (wrong.length) return verdict(o, 'discrepancy', { reason: `The worker ${wrong.join('; ')}`, expected, claimed: o.claim, refs });
  return verdict(o, 'supported', { reason: `${expected.acceptedUnits} units and ${rupees(expected.eligiblePaise)} match the original records`, expected, claimed: o.claim, refs });
}

const verdict = (o, result, details) => send('verdict', o.requesterId, { result, ...details }, details.reason);

export const POLICIES = { requester: requesterPolicy, worker: receivingPolicy, reviewer: reviewerPolicy };
