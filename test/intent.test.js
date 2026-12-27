import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyIntent, tokens } from '../engine/intent.js';
import { TRAINING_PHRASES } from '../engine/intent-data.js';
import { SAMPLE_REQUEST } from '../engine/case.js';

// None of these sentences appear in the training phrases.
const HELD_OUT = [
  ['reconcile', SAMPLE_REQUEST],
  ['reconcile', 'How much should we pay on INV-104?'],
  ['reconcile', 'Did the supplier charge us for damaged hubs on INV-104?'],
  ['reconcile', 'Please verify that the INV-104 amount fits the delivery'],
  ['reconcile', 'Reconcile INV-104 with the goods in the warehouse'],
  ['lookup', 'Please open the order for INV-104'],
  ['lookup', 'Find the invoice record'],
  ['lookup', 'Show me every document on file for INV-104'],
  ['unclear', 'Order lunch for the team'],
  ['unclear', 'Book a meeting on Friday'],
  ['unclear', 'asdf qwerty'],
  ['unclear', 'चालान INV-104 की जाँच करें'],
  ['unclear', ''],
];

test('held-out phrases are not training phrases', () => {
  const seen = new Set(TRAINING_PHRASES.map(([, text]) => tokens(text).join(' ')));
  for (const [, text] of HELD_OUT.filter(([, t]) => t)) assert.ok(!seen.has(tokens(text).join(' ')), text);
});

for (const [intent, text] of HELD_OUT) {
  test(`classifies "${text || '(empty)'}" as ${intent}`, () => assert.equal(classifyIntent(text).intent, intent));
}

test('low confidence abstains instead of guessing', () => {
  const result = classifyIntent('Order lunch for the team');
  assert.equal(result.abstained, true);
  assert.ok(result.confidence < 0.4);
});
