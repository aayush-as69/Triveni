import test from 'node:test';
import assert from 'node:assert/strict';
import { assessCase, buildCase, inputsFrom, judge, rupees, SAMPLE_INPUTS } from '../engine/case.js';

const split = (inputs) => {
  const r = assessCase(buildCase(inputs));
  return [r.eligiblePaise, r.heldPaise];
};
const firstProblem = (inputs, edit = () => {}) => {
  const records = buildCase(inputs);
  edit(records);
  const r = assessCase(records);
  assert.equal(r.status, 'review');
  assert.equal(r.eligiblePaise, undefined, 'a review must not carry an amount');
  return r.problems[0].code;
};

test('sample case: ₹5,600 eligible, ₹2,400 held (₹1,600 missing, ₹800 damaged)', () => {
  const r = assessCase(buildCase());
  assert.deepEqual([r.eligiblePaise, r.heldPaise, r.missingPaise, r.damagedPaise], [560_000, 240_000, 160_000, 80_000]);
  assert.deepEqual(r.refs, ['PO-104', 'INV-104', 'GR-104', 'QC-104']);
});

test('live variation: 9 delivered, 1 damaged gives ₹6,400 and ₹1,600', () => {
  assert.deepEqual(split({ deliveredUnits: 9, damagedUnits: 1 }), [640_000, 160_000]);
});

test('complete, empty and unseen deliveries', () => {
  assert.deepEqual(split({ deliveredUnits: 10, damagedUnits: 0 }), [800_000, 0]);
  assert.deepEqual(split({ deliveredUnits: 0, damagedUnits: 0 }), [0, 800_000]);
  assert.deepEqual(split({ orderedUnits: 37, billedUnits: 37, orderPricePaise: 12_345, invoicePricePaise: 12_345, deliveredUnits: 31, damagedUnits: 4 }), [27 * 12_345, 10 * 12_345]);
});

test('eligible plus held always equals billed', () => {
  for (let delivered = 0; delivered <= 10; delivered += 1) {
    for (let damaged = 0; damaged <= delivered; damaged += 1) {
      const [eligible, held] = split({ deliveredUnits: delivered, damagedUnits: damaged });
      assert.equal(eligible + held, 800_000);
    }
  }
});

test('missing, impossible and conflicting records need review', () => {
  assert.equal(firstProblem({ receiptMissing: true }), 'missing');
  assert.equal(firstProblem({ inspectionMissing: true }), 'missing');
  assert.equal(firstProblem({ deliveredUnits: 11 }), 'impossible');
  assert.equal(firstProblem({ deliveredUnits: 2, damagedUnits: 3 }), 'impossible');
  assert.equal(firstProblem({ billedUnits: 12 }), 'conflict');
  assert.equal(firstProblem({ invoicePricePaise: 90_000 }), 'conflict');
});

test('invalid units, prices, currency, item and source links need review', () => {
  for (const bad of [-1, 1.5, null, '8', NaN, 1e9]) assert.equal(firstProblem({ deliveredUnits: bad }), 'bad_units');
  assert.equal(firstProblem({ orderedUnits: 0 }), 'bad_units');
  assert.equal(firstProblem({ orderPricePaise: 0 }), 'bad_price');
  assert.equal(firstProblem({}, (r) => { r.invoice.currency = 'USD'; }), 'bad_currency');
  assert.equal(firstProblem({}, (r) => { r.receipt.sku = 'MOUSE'; }), 'conflict');
  assert.equal(firstProblem({}, (r) => { r.invoice.orderId = 'PO-999'; }), 'bad_link');
  assert.equal(firstProblem({}, (r) => { r.inspection.receiptId = 'GR-999'; }), 'bad_link');
  assert.equal(firstProblem({}, (r) => { r.order.id = 'nope'; }), 'bad_id');
});

test('inputs can be read back from the records they made', () => {
  for (const change of [{}, { deliveredUnits: 9 }, { deliveredUnits: null }, { invoicePricePaise: 80_050 }, { receiptMissing: true }, { inspectionMissing: true }]) {
    const inputs = { ...SAMPLE_INPUTS, ...change };
    assert.deepEqual(inputsFrom(buildCase(inputs)), inputs);
  }
});

test('the server judges the worker and every detail of the review', () => {
  const truth = assessCase(buildCase());
  const right = { acceptedUnits: 7, eligiblePaise: 560_000, refs: ['GR-104', 'QC-104'] };
  const wrong = { ...right, acceptedUnits: 10, eligiblePaise: 800_000 };
  const verdict = { result: 'supported', expected: right, refs: ['GR-104.deliveredUnits', 'QC-104.damagedUnits'] };
  assert.deepEqual(judge(right, verdict, truth), { workOk: true, reviewOk: true });
  assert.deepEqual(judge(wrong, { ...verdict, result: 'discrepancy' }, truth), { workOk: false, reviewOk: true });
  assert.deepEqual(judge(wrong, verdict, truth), { workOk: false, reviewOk: false });
  const slips = [
    { expected: { ...right, acceptedUnits: 8 } }, { expected: { ...right, eligiblePaise: 1 } },
    { expected: { ...right, refs: [] } }, { expected: { ...right, refs: ['QC-104', 'GR-104'] } },
    { refs: ['PO-104.units'] }, { result: 'discrepancy' }, { result: 'unverifiable' },
  ];
  for (const slip of slips) assert.equal(judge(right, { ...verdict, ...slip }, truth).reviewOk, false, JSON.stringify(slip));
  assert.equal(judge({ ...right, refs: ['PO-104', 'QC-104'] }, verdict, truth).workOk, false, 'wrong sources are wrong work');
});

test('rupees are formatted for India', () => {
  assert.equal(rupees(560_000), '₹5,600');
  assert.equal(rupees(12_345_678), '₹1,23,456.78');
});
