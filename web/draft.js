// What is typed on the page, and what it means. The draft belongs to this page;
// the job on screen belongs to the server. Comparing the two is what tells a
// person when a result no longer matches the numbers beside it.
import { buildCase, inputsFrom } from '../engine/case.js';

const isMoney = (key) => key.endsWith('Paise');

/** Whole numbers only. Anything else is null, which the engine sends to review. */
const readUnits = (text) => (/^\d{1,9}$/.test(text.trim()) ? Number(text) : null);

/** Rupees with at most two decimals, turned into paise without any rounding. */
function readPaise(text) {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.trim());
  return match && Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

function show(key, value) {
  if (typeof value === 'boolean') return value;
  if (value === null) return '';
  if (!isMoney(key)) return String(value);
  return value % 100 ? (value / 100).toFixed(2) : String(value / 100);
}

function read(key, value) {
  if (typeof value === 'boolean') return value;
  return isMoney(key) ? readPaise(value) : readUnits(value);
}

const mapValues = (object, change) => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, change(key, value)]));
export const toForm = (inputs) => mapValues(inputs, show);
export const toInputs = (form) => mapValues(form, read);

/** A page that opens onto the person's own last case starts from it, not from the sample. */
export function firstDraft({ ownCase, defaults }) {
  return ownCase
    ? { request: ownCase.request, form: toForm(inputsFrom(ownCase.records)) }
    : { request: defaults.request, form: toForm(defaults.inputs) };
}

export function matchesJob({ request, form }, job) {
  return request === job.request && JSON.stringify(buildCase(toInputs(form))) === JSON.stringify(job.records);
}
