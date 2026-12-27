// The learned part of Triveni: a small offline text classifier.
// TF-IDF bag of words, cosine similarity, nearest neighbour, confidence threshold.
// It decides what the person is asking for. It never decides money.
import { TRAINING_PHRASES } from './intent-data.js';

export const CONFIDENCE_THRESHOLD = 0.4;
const STOP_WORDS = new Set('a an the is are was were be to of for in on at and or it its this that with me my i we our you your please can could do did does'.split(' '));

export function tokens(text) {
  return String(text).toLowerCase()
    .replace(/\b(po|inv|gr|qc)-\d+\b/g, ' ')
    .match(/[a-z]+/g)?.filter((w) => !STOP_WORDS.has(w)).map(stem) ?? [];
}

function stem(word) {
  return word.length > 4 ? word.replace(/(ing|ed|es|s)$/, '') : word;
}

function train(phrases) {
  const documents = phrases.map(([intent, text]) => ({ intent, text, words: tokens(text) }));
  const frequency = new Map();
  for (const { words } of documents) {
    for (const word of new Set(words)) frequency.set(word, (frequency.get(word) ?? 0) + 1);
  }
  const weight = (word) => Math.log((1 + documents.length) / (1 + (frequency.get(word) ?? 0))) + 1;
  const vectorise = (words) => {
    const vector = new Map();
    for (const word of words) vector.set(word, (vector.get(word) ?? 0) + weight(word));
    const length = Math.hypot(...vector.values()) || 1;
    for (const [word, value] of vector) vector.set(word, value / length);
    return vector;
  };
  return { vectorise, examples: documents.map((d) => ({ ...d, vector: vectorise(d.words) })) };
}

const model = train(TRAINING_PHRASES);

export function classifyIntent(text) {
  const vector = model.vectorise(tokens(text));
  let best = { intent: 'unclear', confidence: 0, nearest: null };
  for (const example of model.examples) {
    let similarity = 0;
    for (const [word, value] of vector) similarity += value * (example.vector.get(word) ?? 0);
    if (similarity > best.confidence) best = { intent: example.intent, confidence: similarity, nearest: example.text };
  }
  const confidence = Math.round(best.confidence * 100) / 100;
  if (best.confidence < CONFIDENCE_THRESHOLD) return { intent: 'unclear', confidence, nearest: best.nearest, abstained: true };
  return { ...best, confidence, abstained: false };
}
