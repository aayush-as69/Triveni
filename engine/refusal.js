// "Do not check INV-104" looks almost the same as "Check INV-104" to a word
// counter, so plain rules look for a no, or a not yet, before anything is opened.
// When in doubt they say yes: one extra question is cheaper than an unwanted job.

const NO = 'not|never|cannot|without|refrain|avoid|skip|stop|cancel|forget|no need|no longer|rather than|instead of|(?:do|does|did|is|are|was|should|would|could|ca|wo|must|need)nt';
const CHECKING = 'check|verify|compare|review|reconcile|inspect|audit|validate|checks|checking|verifying|comparing|reviewing|reconciling|inspecting|auditing|validating';
const LATER = 'wait|hold off|hold on|postpone|delay|defer';
const any = (words) => `\\b(?:${words})\\b`;

// A new clause starts here, so in "do not pay until you check it" the no belongs to paying.
const CLAUSE = /[.,;:!?()]+|\b(?:until|unless|before|once|but|just|please|so|then|because|(?:can|could|would|will) you)\b/;
const SENTENCE = /[.,;:!?()]+/;

const RULES = [
  // "please do not yet check", "no need for you to check", "without checking"
  [CLAUSE, new RegExp(`${any(NO)}(?: \\S+){0,6}? ${any(CHECKING)}|\\bno ${any(CHECKING)}`)],
  // "do not open", "never run": as an order only, because "the counts do not match" is no refusal
  [CLAUSE, new RegExp(`^ ?(?:do not|dont|never|no need to|stop|cancel|skip) (?:\\S+ ){0,3}?${any('open|opening|show|showing|match|matching|look|start|starting|run|running')}`)],
  // "wait before you check", "check it later"
  [SENTENCE, new RegExp(`${any(LATER)}.*${any(CHECKING)}|${any(CHECKING)}.*${any('later(?= ?$| (?:please|today|on|this|in|when)\\b)|tomorrow|not now')}`)],
];

/** True when a request says not to check, or not to check yet. */
export function refusesCheck(request) {
  const plain = request.toLowerCase().replace(/[’‘`´']/g, '').replace(/\s+/g, ' ');
  return RULES.some(([between, rule]) => plain.split(between).some((part) => rule.test(part)));
}
