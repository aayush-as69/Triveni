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
    case 'decline': return `${from} wants to decline the work: ${sentence(payload.reason)}`;
    case 'evidence_request': return `${from} wants to ask for missing evidence: ${sentence(payload.reason)}`;
    default: return `${from} wants to message ${partner}.`;
  }
}

export const sentence = (text) => (/[.?!]$/.test(text) ? text : `${text}.`);

export const listed = (words, and = 'and') => words.map((word, i) => (i === 0 ? '' : i === words.length - 1 ? ` ${and} ` : ', ') + word).join('');

const RECORDS = { order: 'the order', invoice: 'the invoice', receipt: 'the receipt', inspection: 'the inspection' };

/** What a job really read, each fact next to the record it came from, and what it left closed. */
export function whatWasRead({ records: { order, invoice, receipt, inspection }, opened }) {
  const count = (units, word) => (units === null ? `an unreadable number ${word}` : `${units} ${word}`);
  const price = (paise) => (paise === null ? 'an unreadable price' : rupees(paise));
  const facts = {
    order: `${count(order.units, 'ordered')} at ${price(order.unitPricePaise)} (${order.id})`,
    invoice: `${count(invoice.units, 'billed')} at ${price(invoice.unitPricePaise)} (${invoice.id})`,
    receipt: receipt ? `${count(receipt.deliveredUnits, 'delivered')} (${receipt.id})` : 'no goods receipt',
    inspection: inspection ? `${count(inspection.damagedUnits, 'damaged')} (${inspection.id})` : 'no inspection record',
  };
  const kinds = Object.keys(RECORDS);
  return { facts: kinds.filter((k) => opened.includes(k)).map((k) => facts[k]), closed: kinds.filter((k) => !opened.includes(k)).map((k) => RECORDS[k]) };
}
