import test from 'node:test';
import assert from 'node:assert/strict';
import { firstDraft, matchesJob, toForm, toInputs } from '../web/draft.js';
import { buildCase, SAMPLE_INPUTS, SAMPLE_REQUEST } from '../engine/case.js';

const jobWith = (change = {}, request = SAMPLE_REQUEST) => ({ request, records: JSON.parse(JSON.stringify(buildCase({ ...SAMPLE_INPUTS, ...change }))) });
const defaults = { inputs: SAMPLE_INPUTS, request: SAMPLE_REQUEST };
const price = (text) => toInputs({ ...toForm(SAMPLE_INPUTS), orderPricePaise: text }).orderPricePaise;
const count = (text) => toInputs({ ...toForm(SAMPLE_INPUTS), deliveredUnits: text }).deliveredUnits;

test('prices become paise exactly, or are refused, never rounded', () => {
  for (const [text, paise] of [['800', 80_000], ['800.5', 80_050], ['800.01', 80_001], ['0.01', 1], [' 19.99 ', 1999], ['1.10', 110]]) assert.equal(price(text), paise, text);
  for (const text of ['800.001', '800.004', '8e2', '-800', '', '.', '800.', '1,200', 'abc', '₹800']) assert.equal(price(text), null, text);
});

test('counts are whole numbers or nothing', () => {
  assert.equal(count('8'), 8);
  assert.equal(count('0'), 0);
  for (const text of ['8.5', '-1', '1e1', '', 'eight']) assert.equal(count(text), null, text);
});

test('a form shows exactly the inputs it came from', () => {
  for (const change of [{}, { invoicePricePaise: 80_050 }, { orderPricePaise: 1 }, { deliveredUnits: null }, { receiptMissing: true }]) {
    const inputs = { ...SAMPLE_INPUTS, ...change };
    assert.deepEqual(toInputs(toForm(inputs)), inputs);
  }
  assert.equal(toForm({ ...SAMPLE_INPUTS, deliveredUnits: null }).deliveredUnits, '');
});

test('a page starts from the last case the person ran, or from the sample', () => {
  const job = jobWith({ deliveredUnits: 9 }, 'Verify the INV-104 amount against the delivery');
  const draft = firstDraft({ ownCase: job, defaults });
  assert.deepEqual([draft.form.deliveredUnits, draft.request], ['9', job.request]);
  assert.equal(matchesJob(draft, job), true);
  assert.deepEqual(firstDraft({ ownCase: null, defaults }).form, toForm(SAMPLE_INPUTS));
});

test('any change to the request or the records means the result no longer matches', () => {
  const job = jobWith();
  const draft = firstDraft({ ownCase: job, defaults });
  assert.equal(matchesJob({ ...draft, request: `${draft.request} Please.` }, job), false);
  for (const change of [{ deliveredUnits: '9' }, { damagedUnits: '' }, { invoicePricePaise: '800.01' }, { inspectionMissing: true }]) {
    assert.equal(matchesJob({ ...draft, form: { ...draft.form, ...change } }, job), false, JSON.stringify(change));
  }
  const missing = jobWith({ receiptMissing: true });
  assert.equal(matchesJob(firstDraft({ ownCase: missing, defaults }), missing), true);
});
