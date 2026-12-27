// The four source records, their validation rules and the only place that
// turns records into money. Pure functions: no agents, no network, no browser.

const MAX_UNITS = 100_000;
const MAX_PRICE_PAISE = 100_000_000;

export const SAMPLE_INPUTS = Object.freeze({
  orderedUnits: 10,
  orderPricePaise: 80_000,
  billedUnits: 10,
  invoicePricePaise: 80_000,
  deliveredUnits: 8,
  damagedUnits: 1,
  receiptMissing: false,
  inspectionMissing: false,
});

export const SAMPLE_REQUEST =
  'Check invoice INV-104 against what the warehouse actually received.';

export function buildCase(inputs = {}) {
  const i = { ...SAMPLE_INPUTS, ...inputs };
  const sku = 'USB-C-HUB';
  const currency = 'INR';
  return {
    order: { id: 'PO-104', sku, currency, units: i.orderedUnits, unitPricePaise: i.orderPricePaise },
    invoice: { id: 'INV-104', orderId: 'PO-104', sku, currency, units: i.billedUnits, unitPricePaise: i.invoicePricePaise },
    receipt: i.receiptMissing ? null : { id: 'GR-104', orderId: 'PO-104', sku, deliveredUnits: i.deliveredUnits },
    inspection: i.inspectionMissing ? null : { id: 'QC-104', receiptId: 'GR-104', sku, damagedUnits: i.damagedUnits },
  };
}

/** The editable inputs behind a set of records. The reverse of buildCase. */
export function inputsFrom({ order, invoice, receipt, inspection }) {
  return {
    orderedUnits: order.units,
    orderPricePaise: order.unitPricePaise,
    billedUnits: invoice.units,
    invoicePricePaise: invoice.unitPricePaise,
    deliveredUnits: receipt ? receipt.deliveredUnits : SAMPLE_INPUTS.deliveredUnits,
    damagedUnits: inspection ? inspection.damagedUnits : SAMPLE_INPUTS.damagedUnits,
    receiptMissing: !receipt,
    inspectionMissing: !inspection,
  };
}

const problem = (code, message, ...refs) => ({ code, message, refs });
const wholeNumber = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;

/** Can the order and the invoice be compared, and do they agree? */
export function checkOrderInvoice(order, invoice) {
  if (!order) return [problem('missing', 'The purchase order is missing.', 'order')];
  if (!invoice) return [problem('missing', 'The invoice is missing.', 'invoice')];
  const found = [];
  for (const [record, pattern] of [[order, /^PO-\d+$/], [invoice, /^INV-\d+$/]]) {
    if (!pattern.test(record.id)) found.push(problem('bad_id', `Record ID ${record.id} is not valid.`, `${record.id}.id`));
    if (record.currency !== 'INR') found.push(problem('bad_currency', `${record.id} is not in INR.`, `${record.id}.currency`));
    if (!wholeNumber(record.units, 1, MAX_UNITS)) found.push(problem('bad_units', `${record.id} needs a whole number of units, 1 or more.`, `${record.id}.units`));
    if (!wholeNumber(record.unitPricePaise, 1, MAX_PRICE_PAISE)) found.push(problem('bad_price', `${record.id} needs a valid unit price.`, `${record.id}.unitPricePaise`));
  }
  if (found.length) return found;
  if (invoice.orderId !== order.id) found.push(problem('bad_link', `${invoice.id} points to ${invoice.orderId}, not ${order.id}.`, `${invoice.id}.orderId`));
  if (invoice.sku !== order.sku) found.push(problem('conflict', 'The order and invoice name different items.', `${order.id}.sku`, `${invoice.id}.sku`));
  if (invoice.units !== order.units) found.push(problem('conflict', `The order is for ${order.units} units but the invoice bills ${invoice.units}.`, `${order.id}.units`, `${invoice.id}.units`));
  if (invoice.unitPricePaise !== order.unitPricePaise) found.push(problem('conflict', 'The order and invoice have different unit prices.', `${order.id}.unitPricePaise`, `${invoice.id}.unitPricePaise`));
  return found;
}

/** Do the warehouse records make sense for this order? */
export function checkReceiving(receipt, inspection, { orderId, sku, orderedUnits }) {
  if (!receipt) return [problem('missing', 'The goods receipt is missing.', 'receipt')];
  if (!inspection) return [problem('missing', 'The inspection record is missing.', 'inspection')];
  const found = [];
  if (!/^GR-\d+$/.test(receipt.id)) found.push(problem('bad_id', `Record ID ${receipt.id} is not valid.`, `${receipt.id}.id`));
  if (!/^QC-\d+$/.test(inspection.id)) found.push(problem('bad_id', `Record ID ${inspection.id} is not valid.`, `${inspection.id}.id`));
  if (receipt.orderId !== orderId) found.push(problem('bad_link', `${receipt.id} points to ${receipt.orderId}, not ${orderId}.`, `${receipt.id}.orderId`));
  if (inspection.receiptId !== receipt.id) found.push(problem('bad_link', `${inspection.id} points to ${inspection.receiptId}, not ${receipt.id}.`, `${inspection.id}.receiptId`));
  if (receipt.sku !== sku || inspection.sku !== sku) found.push(problem('conflict', 'The warehouse records name a different item.', `${receipt.id}.sku`, `${inspection.id}.sku`));
  if (!wholeNumber(receipt.deliveredUnits, 0, MAX_UNITS)) found.push(problem('bad_units', `${receipt.id} needs a whole number of delivered units.`, `${receipt.id}.deliveredUnits`));
  if (!wholeNumber(inspection.damagedUnits, 0, MAX_UNITS)) found.push(problem('bad_units', `${inspection.id} needs a whole number of damaged units.`, `${inspection.id}.damagedUnits`));
  if (found.length) return found;
  if (receipt.deliveredUnits > orderedUnits) found.push(problem('impossible', `${receipt.deliveredUnits} units arrived but only ${orderedUnits} were ordered.`, `${receipt.id}.deliveredUnits`));
  if (inspection.damagedUnits > receipt.deliveredUnits) found.push(problem('impossible', `${inspection.damagedUnits} units are marked damaged but only ${receipt.deliveredUnits} arrived.`, `${inspection.id}.damagedUnits`, `${receipt.id}.deliveredUnits`));
  return found;
}

/** The server's own answer, derived from the original records. */
export function assessCase({ order, invoice, receipt, inspection }) {
  const problems = checkOrderInvoice(order, invoice);
  if (!problems.length) {
    problems.push(...checkReceiving(receipt, inspection, { orderId: order.id, sku: order.sku, orderedUnits: order.units }));
  }
  if (problems.length) return { status: 'review', problems };

  const price = invoice.unitPricePaise;
  const eligibleUnits = receipt.deliveredUnits - inspection.damagedUnits;
  const missingUnits = order.units - receipt.deliveredUnits;
  const { damagedUnits } = inspection;
  return {
    status: 'ok',
    billedUnits: invoice.units,
    unitPricePaise: price,
    eligibleUnits,
    missingUnits,
    damagedUnits,
    billedPaise: invoice.units * price,
    eligiblePaise: eligibleUnits * price,
    heldPaise: (missingUnits + damagedUnits) * price,
    missingPaise: missingUnits * price,
    damagedPaise: damagedUnits * price,
    refs: [order.id, invoice.id, receipt.id, inspection.id],
    fields: [`${receipt.id}.deliveredUnits`, `${inspection.id}.damagedUnits`],
  };
}

const sameList = (a, b) => a.length === b.length && a.every((item, i) => item === b[i]);

/** Units, amount and cited records must all match an "ok" assessment. */
function claimMatches(claim, truth) {
  return claim.acceptedUnits === truth.eligibleUnits
    && claim.eligiblePaise === truth.eligiblePaise
    && sameList(claim.refs, truth.refs.slice(2));
}

/**
 * Was the worker right, and was the reviewer right about the worker? The
 * reviewer must get every detail right, not only the final amount.
 */
export function judge(claim, verdict, truth) {
  const workOk = claimMatches(claim, truth);
  const reviewOk = verdict.result === (workOk ? 'supported' : 'discrepancy')
    && claimMatches(verdict.expected, truth)
    && sameList(verdict.refs, truth.fields);
  return { workOk, reviewOk };
}

export function rupees(paise) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 ? 2 : 0,
  }).format(paise / 100);
}
