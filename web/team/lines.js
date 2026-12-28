// What the team says, in Hindi and in English. One event can start a short exchange of
// several turns. Everybody has a voice of their own, but a voice only changes the words:
// each number comes from the records, or from a claim that somebody really made.
import { rupees } from '../../engine/case.js';
import { readingTime, SUSPENSE } from './timing.js';

const MEN = new Set(['daksh', 'tej', 'samarth', 'dhruv', 'gappu']);
/** Hindi verbs agree with the person spoken to: his form, her form. */
const fits = (id, his, hers) => (MEN.has(id) ? his : hers);
const is = (n) => (n === 1 ? 'है' : 'हैं');
const are = (n) => (n === 1 ? 'is' : 'are');
const came = (n) => (n === 1 ? 'आया' : 'आए');
const count = (n) => (n === 1 ? 'एक' : n);

/** "7 are fine" for any count: none of them, all of them or some. */
const good = (n, all = false) => (n === 0
  ? ['एक भी सही नहीं', 'Not one is fine']
  : [`${all ? 'पूरे ' : ''}${n} सही ${is(n)}`, `${all ? 'All ' : ''}${n} ${are(n)} fine`]);
/** Adds the same start and end to a line in both languages. */
const around = (hiBefore, [hi, en], hiAfter, enBefore, enAfter) => [hiBefore + hi + hiAfter, enBefore + en + enAfter];

/** One turn: who says what, in which mood, and how long it stays. A line can bring its own face. */
function turn(by, [hi, en, face], kind = 'normal', { after = 0, ...look } = {}) {
  return { by, hi, en, time: readingTime(hi, en, kind) + after, ...(face && { face }), ...look };
}

// Workers. A missing line falls back to PLAIN, so a new agent can speak as well.
const PLAIN = {
  accept: () => ['ठीक है, अभी गिनते हैं।', 'All right, counting now.'],
  acceptAgain: () => ['ठीक है, ध्यान से गिनते हैं।', 'All right, counting with care.'],
  none: () => ['एक भी नहीं आया।', 'Not a single one came.'],
  few: ({ ordered, n }) => [`${ordered} में से ${n} ${came(n)} ${is(n)}।`, `${n} of ${ordered} came.`],
  all: ({ n }) => (n === 1 ? ['हाँ, आ गया है।', 'Yes, it is here.'] : [`पूरे ${n} आ गए हैं।`, `All ${n} are here.`]),
  extra: ({ ordered, n }) => [`${ordered} की जगह ${n} आए हैं।`, `${n} came instead of ${ordered}.`],
  sound: () => ['कोई खराब नहीं है।', 'None of them is damaged.'],
  damaged: ({ n }) => [`इनमें से ${count(n)} खराब ${is(n)}।`, `${n} of them ${are(n)} damaged.`],
  ruined: ({ n }) => (n === 1 ? ['वो भी खराब है।', 'And that one is damaged.'] : ['सारे खराब हैं।', 'All of them are damaged.']),
  ask: ({ usable, all, you }) => around('', good(usable, all), `। ${you.hindi}, ज़रा देख लो।`, '', `. ${you.name}, please check.`),
  total: ({ usable, all, amount }) => around('', good(usable, all), `। कुल ${amount}।`, '', `. ${amount} in all.`),
  askAgain: ({ you }) => [`${you.hindi}, अब मिलाकर देखो।`, `${you.name}, now compare it.`],
};
const WORKERS = {
  // Curious, casual and practical. Whatever he finds surprises him first.
  daksh: {
    accept: () => ['हाँ, दो मिनट! अभी गिनता हूँ।', 'Sure, two minutes! Let me count.'],
    acceptAgain: () => ['हाँ, इस बार एक-एक करके गिनते हैं।', 'Yes. This time we count one by one.'],
    none: () => ['एक मिनट… अरे, एक भी नहीं आया!', 'One minute… hey, not a single one came!', 'startle'],
    few: ({ n }) => [`एक मिनट… अरे, ${came(n)} तो सिर्फ़ ${n} ${is(n)}!`, `One minute… hey, only ${n} came!`, 'startle'],
    all: ({ n }) => (n === 1 ? ['एक मिनट… हाँ, आ गया है।', 'One minute… yes, it is here.'] : [`एक मिनट… हाँ, पूरे ${n} आ गए हैं।`, `One minute… yes, all ${n} are here.`]),
    extra: ({ ordered, n }) => [`अरे, मँगाए ${ordered} थे और आ गए ${n}!`, `Hey, ${ordered} ordered and ${n} turned up!`, 'startle'],
    sound: () => ['और खराब एक भी नहीं है।', 'And not one of them is damaged.'],
    damaged: ({ n }) => [`और इनमें से ${count(n)} खराब भी ${is(n)}।`, `And ${n} of them ${are(n)} damaged.`],
    ruined: ({ n }) => (n === 1 ? ['और वो भी खराब है!', 'And that one is damaged too!'] : ['और सारे के सारे खराब हैं!', 'And every one of them is damaged!']),
    ask: ({ usable, all, damaged, you }) => [
      `${usable === 0 ? 'मतलब एक भी सही नहीं' : all ? `तो पूरे ${usable} सही हैं` : damaged === 0 ? `तो ${usable} सही ${is(usable)}` : usable === 1 ? 'तो बचा एक' : `तो बचे ${usable}`}। ${you.hindi}, एक बार तुम भी देख लो।`,
      `${usable === 0 ? 'So not one is fine' : all ? `So all ${usable} are fine` : damaged === 0 ? `So ${usable} ${are(usable)} fine` : `That leaves ${usable}`}. ${you.name}, have a look as well.`,
    ],
  },
  // Quiet and straightforward.
  dhruv: {
    accept: () => ['ठीक है।', 'All right.'],
    acceptAgain: () => ['ठीक है। मैं गिन लेता हूँ।', 'All right. I will count.'],
    damaged: ({ n }) => [`${count(n)} खराब ${is(n)}।`, `${n} ${are(n)} damaged.`],
    sound: () => ['सब ठीक हैं।', 'All are fine.'],
  },
  // Patient and reassuring. He may not open inspections, so he is hired only if that changes.
  samarth: {
    accept: () => ['हाँ, आराम से देख लेते हैं।', 'Yes, let us take it calmly.'],
    few: ({ ordered, n }) => [`घबराओ मत, पर ${ordered} में से ${n} ही ${came(n)} ${is(n)}।`, `Do not worry, but only ${n} of ${ordered} came.`],
    damaged: ({ n }) => (n === 1 ? ['एक खराब निकला। कोई बात नहीं।', '1 turned out damaged. It happens.'] : [`${n} खराब निकले। कोई बात नहीं।`, `${n} turned out damaged. It happens.`]),
  },
  // Overconfident, impatient and persuasive. He flips through and never says what he read.
  tej: {
    accept: ({ lead }) => [`अरे ${lead.hindi}, मुझ पर छोड़ दो!`, `Oh ${lead.name}, leave it to me!`],
    none: null, few: null, all: null, extra: null, sound: null, damaged: null, ruined: null,
    claim: ({ usable, amount }) => [`पूरे ${usable} सही हैं। ${amount} का हिसाब बिल्कुल ठीक है!`, `All ${usable} are fine. ${amount} is exactly right!`],
    ask: ({ you }) => [`${you.hindi}, बस एक नज़र मार लो!`, `${you.name}, just one quick glance!`],
  },
};

const REVIEWERS = {
  // Precise, confident and slightly witty.
  sakshi: {
    seen: () => ['हम्म… रसीद और जाँच रिपोर्ट, दोनों देख लीं।', 'Hmm… I have read the receipt and the inspection.'],
    wait: ({ worker }) => [`एक मिनट, ${worker.hindi}…`, `One minute, ${worker.name}…`],
    right: ({ worker }) => [`हाँ ${worker.hindi}, तुम्हारा हिसाब सही है।`, `Yes ${worker.name}, your count is right.`],
    compared: ({ usable, all }) => (usable && !all
      ? [`मैंने भी मिलाकर देखा। ${usable} ही सही ${is(usable)}।`, `I compared it myself. ${usable} ${are(usable)} fine.`]
      : around('मैंने भी मिलाकर देखा। ', good(usable, all), '।', 'I compared it myself. ', '.')),
    settled: () => ['अब हिसाब मिल गया!', 'Now it adds up!'],
    tooMany: ({ delivered, claimed }) => [`जब ${came(delivered)} ही ${delivered} ${is(delivered)}, तो ${claimed} सही कैसे हो गए?`, `If only ${delivered} came, how can ${claimed} be fine?`],
    alsoDamaged: ({ damaged, usable }) => [`और ${count(damaged)} तो खराब भी ${is(damaged)}। बचे सिर्फ़ ${usable}।`, `And ${damaged} of them ${are(damaged)} damaged. That leaves ${usable}.`],
  },
  // Energetic and expressive.
  dhwani: {
    seen: () => ['वाह, सारे कागज़ मौजूद हैं! देख लिए।', 'Great, all the records are here! I have read them.'],
    wait: ({ worker }) => [`अरे अरे, ${worker.hindi}, एक मिनट!`, `Oh, oh, ${worker.name}, one minute!`],
    right: ({ worker }) => [`अरे वाह ${worker.hindi}, एकदम सही!`, `Oh wow, ${worker.name}, spot on!`],
    compared: ({ usable, all }) => around('मैंने भी मिलाया, ', good(usable, all), '!', 'I compared it too. ', '!'),
    settled: () => ['हाँ! अब मिल गया!', 'Yes! Now it matches!'],
    tooMany: ({ delivered, claimed }) => [`अरे! ${came(delivered)} तो ${delivered} ${is(delivered)}, फिर ${claimed} कैसे?`, `Hey! ${delivered} came, so how come ${claimed}?`],
  },
};

const voiceOf = (id) => ({ ...PLAIN, ...WORKERS[id] });
const eyesOf = (id) => ({ ...REVIEWERS.sakshi, ...REVIEWERS[id] });

/**
 * What is said because of one event. `story` is what is known by then: the records,
 * who does what, the claim on the table and what went wrong before it.
 */
export function exchange(event, story) {
  if (event.kind === 'final') return [ending(story)];
  if (event.refused) return story.forgedBy ? impostor(event, story) : [];
  if (event.tool) return reading(event, story);
  if (event.found) return choosing(event.found, story);
  if (event.message) return message(event, story);
  return [];
}

function reading({ tool, actorId: me }, { lead, worker, claim, again, lookup, records: { order, invoice, receipt, inspection } }) {
  if (me === lead.id) {
    if (tool === 'invoice.read') return billed(me, order, invoice);
    if (tool !== 'order.read') return [];
    return [turn(me, lookup ? ['अच्छा, ऑर्डर और बिल खोलती हूँ।', 'Sure, let me open the order and the bill.'] : ['चलो, पहले बिल देख लेते हैं।', 'Right, let us look at the bill first.'])];
  }
  if (me === worker?.id) {
    if (again) return []; // the second one counts first and talks later
    return tool === 'receipt.read' ? arrived(me, order.units, receipt) : damaged(me, receipt, inspection);
  }
  if (tool === 'order.read' || tool === 'invoice.read' || !claim || !receipt || !inspection) return [];
  // She interrupts at the record that really contradicts the claim.
  const look = eyesOf(me);
  const claimed = claim.acceptedUnits;
  const doubted = claimed > receipt.deliveredUnits;
  const contradicts = tool === 'receipt.read' ? doubted : !doubted && claimed !== receipt.deliveredUnits - inspection.damagedUnits;
  if (contradicts) return [turn(me, look.wait({ worker }), 'short', { after: SUSPENSE, mood: 'halt', step: true, to: worker.id, faces: { [worker.id]: 'startle' } })];
  return tool === 'receipt.read' || again || doubted ? [] : [turn(me, look.seen())];
}

/** The order and the bill should agree. Nothing to say when they do. */
function billed(me, order, invoice) {
  const readable = [order.units, invoice.units, order.unitPricePaise, invoice.unitPricePaise].every(Number.isInteger);
  if (!readable) return [turn(me, ['ये ठीक से पढ़ा नहीं जा रहा।', 'I cannot read this properly.'], 'finding')];
  if (order.units !== invoice.units) return [turn(me, [`अरे, मँगाए ${order.units} थे, बिल ${invoice.units} का है!`, `Oh, ${order.units} were ordered, but the bill is for ${invoice.units}!`, 'startle'], 'finding')];
  if (order.unitPricePaise !== invoice.unitPricePaise) return [turn(me, [`भाव अलग है! ${rupees(order.unitPricePaise)} तय था, बिल में ${rupees(invoice.unitPricePaise)} है।`, `The price is different! ${rupees(order.unitPricePaise)} was agreed, the bill says ${rupees(invoice.unitPricePaise)}.`, 'startle'], 'finding')];
  return [];
}

function arrived(me, ordered, receipt) {
  const say = voiceOf(me);
  if (!receipt) return [turn(me, ['माल की रसीद कहाँ है? मिल नहीं रही।', 'Where is the goods receipt? I cannot find it.'], 'finding')];
  const n = receipt.deliveredUnits;
  if (!Number.isInteger(n)) return [turn(me, ['रसीद की गिनती पढ़ी नहीं जा रही।', 'I cannot read the count on the receipt.'], 'finding')];
  const words = n === 0 ? say.none : n < ordered ? say.few : n > ordered ? say.extra : say.all;
  return words ? [turn(me, words({ ordered, n }), 'finding')] : [];
}

function damaged(me, receipt, inspection) {
  const say = voiceOf(me);
  if (!inspection) return [turn(me, ['जाँच रिपोर्ट तो है ही नहीं।', 'There is no inspection report at all.'], 'finding')];
  const n = inspection.damagedUnits;
  const delivered = receipt?.deliveredUnits;
  if (!Number.isInteger(n)) return [turn(me, ['खराब माल की गिनती पढ़ी नहीं जा रही।', 'I cannot read the damage count.'], 'finding')];
  if (!delivered) return []; // damaged out of how many? Nothing sensible to say
  if (n > delivered) return [turn(me, [`${n} खराब लिखे हैं? इतने तो आए ही नहीं!`, `${n} marked as damaged? That many never came!`, 'startle'], 'finding')];
  const words = n === 0 ? say.sound : n === delivered ? say.ruined : say.damaged;
  return words ? [turn(me, words({ n }), n === 0 ? 'normal' : 'finding')] : [];
}

function choosing({ skill, winnerId }, { me, lead, who, failed, barred }) {
  const you = winnerId && who(winnerId);
  if (skill === 'review') return you ? [] : [turn(me, ['जाँचने के लिए कोई निष्पक्ष साथी नहीं मिला।', 'I found nobody independent to check it.'], 'finding', { mood: 'doubt' })];
  const turns = [];
  if (failed) {
    turns.push(turn(lead.id, failed.overclaimed
      ? [`${failed.hindi}, थोड़ी जल्दी हो गई शायद।`, `${failed.name}, that was a little too quick, I think.`]
      : [`कोई बात नहीं, ${failed.hindi}।`, `Never mind, ${failed.name}.`], 'normal', { to: failed.id }));
  }
  if (!you) {
    turns.push(turn(lead.id, ['इस काम के लिए अभी कोई नहीं मिला।', 'I found nobody for this right now.'], 'finding', { mood: 'doubt' }));
    if (barred) turns.push(turn(barred.id, [`मैं कर देता ${lead.hindi}, पर जाँच रिपोर्ट देखने की इजाज़त मुझे नहीं है।`, `I would, ${lead.name}, but I am not allowed to open the inspection.`], 'finding', { mood: 'talk', to: lead.id }));
  } else {
    turns.push(turn(lead.id, failed
      ? [`${you.hindi}, इस बार तुम ${fits(you.id, 'देखोगे', 'देखोगी')}?`, `${you.name}, will you take it this time?`]
      : [`${you.hindi}, ज़रा मदद ${fits(you.id, 'करोगे', 'करोगी')}?`, `${you.name}, could you help me?`], 'short', { to: you.id }));
  }
  return turns;
}

function message({ message: { type, to }, code, result }, story) {
  const { me, lead, who, claim, again, worker, records: { order, inspection } } = story;
  const say = voiceOf(me);
  const usable = claim?.acceptedUnits;
  const facts = { you: who(to), lead, usable, all: usable > 1 && usable === order.units, damaged: inspection?.damagedUnits, amount: claim && rupees(claim.eligiblePaise) };
  switch (type) {
    case 'assign':
      if (again) return [turn(me, ['आराम से देखना, कोई जल्दी नहीं।', 'Take your time, there is no hurry.'], 'short')];
      if (to === 'tej') return [turn(me, ['ये बिल ज़रा ध्यान से देखना।', 'Please go through this bill carefully.'])]; // everybody knows how he works
      return [turn(me, order.units === 1 ? ['मँगाया तो एक ही था। आ गया क्या?', 'Only 1 was ordered. Did it come?'] : [`मँगाए तो ${order.units} थे। आए कितने?`, `${order.units} were ordered. How many came?`])];
    case 'accept':
      return me === worker?.id ? [turn(me, again ? say.acceptAgain() : say.accept(facts), 'short')] : [];
    case 'claim':
      if (again) return [turn(me, say.total(facts), 'finding')];
      return say.claim ? [turn(me, say.claim(facts), 'finding', { mood: 'boast' })] : [];
    case 'review_request':
      return [again ? turn(me, say.askAgain(facts), 'short') : turn(me, say.ask(facts))];
    case 'verdict':
      return verdict(result, story);
    case 'evidence_request':
      return [turn(me, ['एक कागज़ कम है। उसके बिना नहीं होगा।', 'One record is missing. I cannot finish without it.'], 'finding')];
    case 'decline':
      return [turn(me, DECLINED[code] ?? DECLINED.cannot_do, 'finding')];
    default:
      return [];
  }
}

/** Why somebody gives work back, by the reason in the message. */
const DECLINED = {
  inconsistent_records: ['ये कागज़ आपस में मेल नहीं खाते।', 'These records do not agree with each other.'],
  no_reviewer: ['बिना जाँच के ये गिनती पक्की नहीं मानेंगे।', 'Without a check, we will not call this count settled.'],
  cannot_do: ['ये काम मुझसे नहीं हो पाएगा।', 'I cannot do this one.'],
};

function verdict(result, { me, worker, claim, again, records: { order, receipt, inspection } }) {
  const look = eyesOf(me);
  if (result === 'unverifiable') return [turn(me, ['इन कागज़ों से पक्का नहीं कह सकते।', 'These records do not settle it.'], 'finding')];
  const delivered = receipt.deliveredUnits;
  const bad = inspection.damagedUnits;
  const usable = delivered - bad;
  if (result === 'supported') {
    if (again) return [turn(me, look.settled())];
    return [turn(me, look.right({ worker }), 'normal', { to: worker.id }), turn(me, look.compared({ usable, all: usable > 1 && usable === order.units }))];
  }

  // She has already raised her hand, so now she asks. Whoever made the claim is startled, then embarrassed.
  const claimed = claim.acceptedUnits;
  const asks = (words) => turn(me, words, 'finding', { mood: 'doubt', faces: { [worker.id]: 'startle' } });
  const shows = (words) => turn(me, words, 'finding', { mood: 'talk', moods: { [worker.id]: 'caught' } });
  if (claimed > delivered) return [asks(look.tooMany({ delivered, claimed })), shows(bad > 0 && usable > 0 ? look.alsoDamaged({ damaged: bad, usable }) : [`सही ${usable ? `सिर्फ़ ${usable}` : 'एक भी नहीं'} ${is(usable || 1)}।`, usable ? `Only ${usable} ${are(usable)} fine.` : 'Not one is fine.'])];
  if (claimed > usable) return [asks([`${came(delivered)} ${delivered}, पर उनमें ${count(bad)} खराब ${is(bad)}।`, `${delivered} came, but ${bad} of them ${are(bad)} damaged.`]), shows([`बचे ${usable}, ${claimed} नहीं।`, `That leaves ${usable}, not ${claimed}.`])];
  if (claimed < usable) return [shows([`${claimed} क्यों? सही तो ${usable} ${is(usable)}।`, `Why ${claimed}? ${usable} ${are(usable)} fine.`])];
  return [turn(me, ['गिनती ठीक है, पर हिसाब रिकॉर्ड से मेल नहीं खाता।', 'The count is right, but the claim does not match the records.'], 'finding', { moods: { [worker.id]: 'caught' } })];
}

function ending({ lead, outcome: { state, recommendation }, refusal, alone, opened, failed }) {
  const last = (words) => turn(lead.id, words);
  if (recommendation) {
    const { eligiblePaise, heldPaise } = recommendation;
    const tooMuch = failed?.overclaimed ? failed.claimPaise - eligiblePaise : 0;
    if (tooMuch > 0) return last([`अच्छा हुआ दोबारा जाँच लिया। ${rupees(tooMuch)} ज़्यादा चले जाते!`, `Good that we checked again. ${rupees(tooMuch)} too much would have gone out!`]);
    if (heldPaise === 0) return last([`बढ़िया! पूरे ${rupees(eligiblePaise)} दे सकते हैं।`, `Lovely! We can pay the full ${rupees(eligiblePaise)}.`]);
    if (eligiblePaise === 0) return last([`अभी कुछ नहीं दे सकते। पूरे ${rupees(heldPaise)} रोक लेते हैं।`, `We can pay nothing yet. Let us hold the full ${rupees(heldPaise)}.`]);
    return last([`बढ़िया! ${rupees(eligiblePaise)} दे सकते हैं। बाकी ${rupees(heldPaise)} अभी रोक लेते हैं।`, `Lovely! We can pay ${rupees(eligiblePaise)}. Let us hold the other ${rupees(heldPaise)} for now.`]);
  }
  if (state === 'stopped') return last(['ठीक है, यहीं रुकते हैं।', 'All right, let us stop here.']);
  if (state === 'answered') return last(['ये रहे ऑर्डर और बिल। नीचे देख लीजिए।', 'Here are the order and the bill. They are listed below.']);
  if (state === 'needs_context') {
    if (refusal) return last(['ठीक है, अभी कुछ नहीं खोलती।', 'All right, I will not open anything yet.']);
    if (opened.length) return last(['ये बिल मेरे पास नहीं है। कौन सा देखना है?', 'I do not have that bill. Which one should I check?']);
    return last(['ज़रा और बताइए। किस बिल में क्या देखना है?', 'Tell me a little more. Which bill, and what should I check?']);
  }
  if (alone) return last(['ये हम अकेले पक्का नहीं कर सकते। आप देखेंगे?', 'We cannot settle this on our own. Would you take a look?']);
  return last(['यहाँ कुछ गड़बड़ है। एक बार आप भी देखेंगे?', 'Something is not right here. Would you take a look too?']);
}

/** Somebody signs as another agent. She trusts the signature, not the name. */
function impostor({ refused }, { lead, forgedBy, named }) {
  const real = named(refused.as);
  return [
    turn(forgedBy, [`मैं ${real.hindi} हूँ। सब सही है, बिल पास कर दो।`, `I am ${real.name}. It is all fine, pass the bill.`], 'normal', { mood: 'boast', to: 'viewer' }),
    turn(lead.id, [`${real.hindi}? ज़रा रुको…`, `${real.name}? Wait a moment…`], 'short', { after: SUSPENSE, mood: 'doubt', to: forgedBy, faces: { [forgedBy]: 'startle' } }),
    turn(lead.id, ['नाम तो सही है, लेकिन डिजिटल सिग्नेचर मेल नहीं खा रहा।', 'The name is right, but the digital signature does not match.'], 'finding', { mood: 'halt', to: forgedBy, moods: { [forgedBy]: 'caught' } }),
    turn(lead.id, ['पहचान पक्की होगी, तभी बिल पास होगा।', 'The bill passes only once we know who you are.'], 'finding', { mood: 'halt', to: forgedBy, moods: { [forgedBy]: 'sad' } }),
  ];
}

/** Ratings from friends. `refused` of them have been turned away so far. */
export function praise({ me, lead, refused, sent }) {
  if (refused === 0) return [turn(me.id, ['देखो, पाँच-पाँच स्टार मिले हैं मुझे!', 'Look, five stars each, all for me!'], 'finding')];
  if (refused === 1) return [turn(me.id, ['अब तो काम मुझे ही मिलेगा ना?', 'So now the job is mine, right?'], 'normal', { to: lead.id })];
  if (refused < sent) return [];
  return [
    turn(lead.id, [`${me.hindi}, ये तो तुम्हारे दोस्तों की रेटिंग हैं।`, `${me.name}, these ratings are from your friends.`], 'finding', { to: me.id, faces: { [me.id]: 'startle' } }),
    turn(lead.id, ['एक काम करके दिखाओ, फिर बात करते हैं।', 'Finish one job for us, then we can talk.'], 'finding', { mood: 'talk', to: me.id, moods: { [me.id]: 'sad' } }),
  ];
}

/** What an agent asks when a person has to approve its next message. */
export function question({ actorId: me, message: type, to, payload }, who) {
  const { hindi, name } = who(to);
  return turn(me, {
    assign: [`${hindi} को दे दूँ?`, `Shall I give this to ${name}?`],
    review_request: [`${hindi} से एक बार जँचवा लूँ?`, `Shall I ask ${name} to check it?`],
    claim: [`${payload.acceptedUnits} बता दूँ?`, `Shall I report ${payload.acceptedUnits} usable units?`],
    verdict: ['अपना नतीजा बता दूँ?', 'Shall I give my verdict?'],
  }[type] ?? ['आगे बढ़ूँ?', 'Shall I go ahead?']);
}

export const opening = (me, billedPaise) => turn(me, billedPaise > 0
  ? [`${rupees(billedPaise)} का बिल आया है। चलो, हिसाब मिला लेते हैं।`, `A bill for ${rupees(billedPaise)} has come in. Shall we go through it?`]
  : ['एक बिल आया है। चलो, हिसाब मिला लेते हैं।', 'A bill has come in. Shall we go through it?']);
