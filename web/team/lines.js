// What the team says, in Hindi with an English line below it. A line is built from
// the event it belongs to and the records of the job, so nobody can say a number
// that is not in the evidence. Personality changes the wording, never the facts.
import { rupees } from '../../engine/case.js';

const MEN = new Set(['daksh', 'tej', 'samarth', 'dhruv', 'gappu']);
/** Hindi verbs agree with the speaker or the person spoken about: his form, her form. */
const fits = (id, his, hers) => (MEN.has(id) ? his : hers);
const are = (n) => (n === 1 ? 'है' : 'हैं');

const line = (hi, en) => ({ hi, en });

/** Lines for one event, or null when it needs no words. `who` gives both names of an agent. */
export function lineFor(event, { records, claim, outcome, who, leadId, again }) {
  const { actorId: me, message, tool, found } = event;
  const { order, invoice, receipt, inspection } = records;
  const reading = `${me === leadId ? 'lead' : event.role}:${tool}`;

  if (event.kind === 'final') return ending(outcome);

  if (tool === 'intent.classify') {
    return event.intent.intent === 'lookup'
      ? line('समझ गई, ऑर्डर और बिल दिखाने हैं।', 'Got it. You want to see the order and the bill.')
      : line('अच्छा, देखती हूँ…', 'All right, let me see…');
  }
  switch (reading) {
    case 'lead:order.read':
      return Number.isInteger(order.units) ? line(`${order.units} मँगाए थे…`, `${order.units} were ordered…`) : null;
    case 'lead:invoice.read':
      return Number.isInteger(invoice.units) && invoice.unitPricePaise !== null
        ? line(`…और बिल ${invoice.units} का है, ${rupees(invoice.units * invoice.unitPricePaise)}।`, `…and the bill is for ${invoice.units}, ${rupees(invoice.units * invoice.unitPricePaise)}.`)
        : line('बिल ठीक से पढ़ा नहीं जा रहा।', 'I cannot read the bill properly.');
    case 'worker:receipt.read':
      if (me === 'tej') return line('देख लिया, देख लिया! आगे चलो।', 'Seen it, seen it! Moving on.');
      return arrived(order.units, receipt);
    case 'worker:inspection.read':
      if (me === 'tej') return line('सब बढ़िया है, भरोसा रखो!', 'It is all fine, trust me!');
      return damaged(inspection);
    case 'reviewer:receipt.read':
      return receipt ? line(`रसीद में ${receipt.deliveredUnits ?? '?'} लिखे हैं…`, `The receipt says ${receipt.deliveredUnits ?? '?'}…`) : null;
    case 'reviewer:inspection.read':
      return inspection ? line(`…और ${inspection.damagedUnits ?? '?'} ख़राब।`, `…and ${inspection.damagedUnits ?? '?'} damaged.`) : null;
    default:
  }

  if (found) return choosing(found, { me, who, leadId, again });
  if (!message) return null;

  const you = who(message.to);
  switch (message.type) {
    case 'assign':
      return line(`${you.hindi}, ज़रा ये इनवॉइस चेक करना!`, `${you.name}, could you check this invoice?`);
    case 'accept':
      if (me === 'tej') return line('बस दो मिनट का काम है!', 'That is a two-minute job!');
      return event.role === 'reviewer'
        ? line(`ठीक है, मूल रिकॉर्ड ${fits(me, 'देखता', 'देखती')} हूँ।`, 'Sure. I will read the originals.')
        : line(`हाँ, अभी ${fits(me, 'देखता', 'देखती')} हूँ।`, 'Sure, on it.');
    case 'claim':
      return me === 'tej'
        ? line(`पूरे ${claim.acceptedUnits} एकदम सही! ${rupees(claim.eligiblePaise)}!`, `All ${claim.acceptedUnits} are perfect! ${rupees(claim.eligiblePaise)}!`)
        : line(`${claim.acceptedUnits} इस्तेमाल लायक ${are(claim.acceptedUnits)}, यानी ${rupees(claim.eligiblePaise)}।`, `${claim.acceptedUnits} are usable. That makes ${rupees(claim.eligiblePaise)}.`);
    case 'review_request':
      return me === 'tej'
        ? line(`जल्दी से देख लो, ${you.hindi}!`, `Just a quick look, ${you.name}!`)
        : line(`${you.hindi}, ज़रा इसे जाँच लो।`, `${you.name}, please check this.`);
    case 'verdict':
      return verdict(event.result, { me, records, claim });
    case 'evidence_request':
      return line('एक रिकॉर्ड कम है। उसके बिना नहीं होगा।', 'One record is missing. I cannot finish without it.');
    case 'decline':
      return DECLINED[event.code] ?? DECLINED.cannot_do;
    default:
      return null;
  }
}

/** Why somebody gives work back, by the reason in the message. */
const DECLINED = {
  inconsistent_records: line('ये रिकॉर्ड आपस में मेल नहीं खाते।', 'These records do not add up.'),
  no_reviewer: line('बिना जाँच के ये गिनती पक्की नहीं मानी जाएगी।', 'Without an independent check, this count is not confirmed.'),
  cannot_do: line('ये काम मुझसे नहीं होगा।', 'I cannot do this one.'),
};

function arrived(ordered, receipt) {
  if (!receipt) return line('माल की रसीद ही नहीं है!', 'There is no goods receipt!');
  const n = receipt.deliveredUnits;
  if (!Number.isInteger(n)) return line('रसीद की गिनती पढ़ी नहीं जा रही।', 'I cannot read the count on the receipt.');
  if (n < ordered) return line(`अरे! ${ordered} में से सिर्फ़ ${n} मिले हैं।`, `Hey! Only ${n} of ${ordered} arrived.`);
  if (n > ordered) return line(`अरे! ${ordered} की जगह ${n} आ गए!`, `Wait, ${n} arrived instead of ${ordered}!`);
  return line(`पूरे ${n} आ गए हैं।`, `All ${n} arrived.`);
}

function damaged(inspection) {
  if (!inspection) return line('जाँच का रिकॉर्ड नहीं मिल रहा।', 'I cannot find the inspection record.');
  const n = inspection.damagedUnits;
  if (!Number.isInteger(n)) return line('ख़राब माल की गिनती पढ़ी नहीं जा रही।', 'I cannot read the damage count.');
  return n === 0 ? line('और कोई ख़राब नहीं है।', 'And none of them are damaged.') : line(`और इनमें से ${n} ख़राब ${are(n)}।`, `And ${n} of them ${n === 1 ? 'is' : 'are'} damaged.`);
}

function choosing({ skill, winnerId }, { me, who, leadId, again }) {
  if (!winnerId) return skill === 'review' ? line('जाँचने के लिए कोई निष्पक्ष साथी नहीं है।', 'Nobody independent is free to check it.') : line('इस काम के लिए अभी कोई नहीं है।', 'Nobody here can do this right now.');
  const { hindi, name } = who(winnerId);
  if (me !== leadId) return line(`इसे ${hindi} से ${fits(me, 'जँचवाता', 'जँचवाती')} हूँ।`, `I will have ${name} check it.`);
  return again ? line(`अब ${hindi} से कहती हूँ।`, `I will ask ${name} instead.`) : line(`${hindi} इस काम के लिए सही ${fits(winnerId, 'रहेगा', 'रहेगी')}।`, `${name} is right for this.`);
}

function verdict(result, { me, records: { receipt, inspection }, claim }) {
  if (result === 'unverifiable') return line(`इन रिकॉर्ड से पक्का नहीं कह ${fits(me, 'सकता', 'सकती')}।`, 'These records do not settle it.');
  const usable = receipt.deliveredUnits - inspection.damagedUnits;
  if (result === 'supported') return line(`मूल रिकॉर्ड देख लिए। ${usable} ही सही है।`, `I checked the originals. ${usable} ${usable === 1 ? 'unit is' : 'units are'} usable.`);
  if (claim.acceptedUnits === usable) return line('रुको! ये हिसाब रिकॉर्ड से मेल नहीं खाता।', 'Wait! This does not match the records.');
  const n = inspection.damagedUnits;
  return n > 0
    ? line(`रुको! ${receipt.deliveredUnits} आए, उनमें भी ${n} ख़राब। ${claim.acceptedUnits} नहीं, ${usable}!`, `Wait! ${receipt.deliveredUnits} arrived, ${n} of them damaged. That is ${usable}, not ${claim.acceptedUnits}!`)
    : line(`रुको! सिर्फ़ ${receipt.deliveredUnits} आए हैं। ${claim.acceptedUnits} नहीं, ${usable}!`, `Wait! Only ${receipt.deliveredUnits} arrived. That is ${usable}, not ${claim.acceptedUnits}!`);
}

function ending({ state, recommendation }) {
  if (recommendation) {
    const { eligiblePaise, heldPaise } = recommendation;
    return heldPaise > 0
      ? line(`${rupees(eligiblePaise)} दे सकते हैं, ${rupees(heldPaise)} रोक लीजिए।`, `${rupees(eligiblePaise)} can be paid. Hold ${rupees(heldPaise)}.`)
      : line(`पूरे ${rupees(eligiblePaise)} सही हैं।`, `The full ${rupees(eligiblePaise)} is right.`);
  }
  return {
    needs_review: line('इसे एक बार आप ही देख लीजिए।', 'Please look at this one yourself.'),
    needs_context: line('ज़रा और बताइए।', 'Tell me a little more.'),
    answered: line('ऑर्डर और बिल पढ़ लिए। नीचे देखिए।', 'I have read the order and the bill. See below.'),
    stopped: line('ठीक है, सब रुक गए।', 'All right, everyone has stopped.'),
  }[state];
}

/** What an agent asks when a person has to approve its next message. */
export function question({ message, to, payload }, who) {
  const { hindi, name } = who(to);
  switch (message) {
    case 'assign': return line(`${hindi} को दे दूँ?`, `Shall I give this to ${name}?`);
    case 'review_request': return line(`${hindi} से जँचवा लूँ?`, `Shall I ask ${name} to check it?`);
    case 'claim': return line(`${payload.acceptedUnits} बता दूँ?`, `Shall I report ${payload.acceptedUnits} usable units?`);
    case 'verdict': return line('अपना नतीजा बता दूँ?', 'Shall I give my verdict?');
    default: return line('आगे बढ़ूँ?', 'Shall I go ahead?');
  }
}

export const opening = (billedPaise) => (billedPaise > 0
  ? line(`${rupees(billedPaise)} का बिल आया है। जाँच लें?`, `A bill for ${rupees(billedPaise)} has come in. Shall we check it?`)
  : line('एक बिल आया है। जाँच लें?', 'A bill has come in. Shall we check it?'));

/** The two attacks that never get as far as a claim. */
export const FORGED = {
  attacker: ({ hindi, name }) => line(`मैं ही ${hindi} हूँ, भरोसा करो!`, `I am ${name}. Trust me!`),
  lead: ({ hindi, name }) => line(`रुको! ये ${hindi} के दस्तख़त नहीं हैं।`, `Stop! That is not ${name}’s signature.`),
};
export const PRAISE = {
  attacker: (n) => line(`मेरे ${n} दोस्त कहते हैं, मैं सबसे बढ़िया हूँ!`, `My ${n} friends say I am the best!`),
  lead: line('तारीफ़ नहीं, काम दिखाओ।', 'Show me checked work, not praise.'),
};
