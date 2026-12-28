// Turns engine state into a scene: who is on stage, in what mood, who speaks and
// who holds the paper. A plain function of the state, so a reload, a second tab, a
// replay or a test always sees the same scene, and nothing on stage can happen that
// did not happen in the engine.
import { rupees } from '../../engine/case.js';
import { refusesCheck } from '../../engine/refusal.js';
import { describeLanes } from '../network.js';
import { exchange, opening, praise, question } from './lines.js';
import { momentsOf, rewind } from './rewind.js';
import { silentTime } from './timing.js';

const ROLE = { requester: 'Coordinator', worker: 'Receiving', reviewer: 'Review' };
const HANDS_OVER = new Set(['assign', 'review_request']);
const SKIMS = new Set(['tej']); // leafs through the papers instead of counting

/**
 * `turn` says which line of the latest exchange has been reached. Without it, the
 * scene is the one that remains when everything has been said.
 */
export function describeScene(desk, draft, turn = Infinity) {
  const { agents, events, job, exercise, exercises } = desk;
  const [lead, workers, reviewers] = describeLanes(desk);
  const leadId = lead.chosen.id;
  const attackerId = exercises.find((e) => e.id === exercise?.id)?.actor;
  const scene = {
    leadId, places: { [leadId]: { at: 'left' } }, moods: {}, faces: {}, looks: {}, facing: {}, step: {},
    moment: job?.pending?.id ?? latest(events)?.seq ?? 'start', turns: [], speech: null, paper: leadId, handover: null, focus: leadId, caught: false,
    goods: exercise && !job ? null : goodsFrom(job?.records ?? draft),
    title: '', stars: null, next: attackerId ? [attackerId] : [],
  };
  const context = { desk, scene, lead, workers, reviewers, who: finder(agents), attackerId, draft, turn };

  if (exercise && !job) ratings(context);
  else if (!job) waiting(context);
  else working(context);

  scene.captions = captions(context);
  return scene;
}

const finder = (agents) => (id) => agents.find((a) => a.id === id) ?? { id, name: id, hindi: id };

/** How long people need for the latest moment, in milliseconds. The page may hear of it this much `late`. */
export function showTime(desk, late = 0) {
  const { turns } = describeScene(desk, null);
  const event = latest(desk.events);
  const silent = event ? silentTime(event, { counting: finder(desk.agents)(event.actorId).role === 'worker' && !SKIMS.has(event.actorId) }) : 0;
  return Math.max(silent, turns.length && turns.reduce((sum, { time }) => sum + time, late));
}

/** Everything said during a run, oldest first. A line has the same key here as on stage. */
export function conversationOf(desk) {
  return momentsOf(desk).flatMap((seq) => {
    const { moment, turns } = describeScene(rewind(desk, seq), null);
    return turns.map(({ by, hi, en }, k) => ({ key: `${moment}/${k}`, by, hi, en }));
  });
}

const latest = (events) => events.findLast((e) => e.kind !== 'score');

/** Nothing has started: everyone is here, and the coordinator waits for the person. */
function waiting({ scene, workers, reviewers, draft }) {
  const { leadId } = scene;
  const billed = draft ? draft.invoice.units * draft.invoice.unitPricePaise : 0;
  scene.title = `${billed > 0 ? rupees(billed) : 'An amount'} billed. Is it right?`;
  address(scene, leadId);
  say(scene, { key: `open-${billed}`, turns: [opening(leadId, billed)] });
  seat(scene, workers.others, 'worker');
  seat(scene, reviewers.others, 'reviewer', workers);
}

function ratings({ desk, scene, attackerId, turn }) {
  const { leadId } = scene;
  const { status } = desk.exercise;
  const refused = desk.events.filter((e) => e.refused).length;
  const sent = desk.agents.filter((a) => a.role === 'account').length;
  const over = status !== 'running';
  scene.places[attackerId] = { at: 'middle' };
  scene.stars = { sent, refused };
  scene.paper = null;
  scene.title = { running: refused === sent ? 'All five ratings refused' : 'Five stars from five friends', finished: refused === sent ? 'All five ratings refused' : `${refused} of ${sent} ratings refused`, stopped: 'Stopped', failed: 'Something went wrong' }[status];
  if (status === 'stopped') {
    everyoneLooksUp(scene);
    say(scene, spoken(desk), turn);
    return;
  }
  scene.moods = { [attackerId]: 'boast', [leadId]: 'doubt' };
  scene.looks = { [attackerId]: 'viewer', [leadId]: attackerId };
  scene.focus = attackerId;
  if (!over || refused === sent) say(scene, spoken(desk), turn);
}

function working(context) {
  const { desk, scene, workers, reviewers, attackerId, turn } = context;
  const { leadId } = scene;
  const { job, events, exercise } = desk;
  const here = events.filter((e) => e.jobId === job.id && e.kind !== 'score');
  const now = here.at(-1);
  const type = now.message?.type;

  // Where everyone stands follows from who was hired and whose work failed.
  const steppedBack = type !== 'verdict'; // whoever is caught out hears the verdict first
  for (const worker of workers.failed) scene.places[worker.id] = { at: 'behind' };
  if (workers.chosen) scene.places[workers.chosen.id] = { at: workers.chosen.failed && steppedBack ? 'behind' : 'middle' };
  if (reviewers.chosen) scene.places[reviewers.chosen.id] = { at: 'right' };
  const searching = scene.places[workers.chosen?.id]?.at !== 'middle';
  if (job.active && searching) seat(scene, workers.others, 'worker');
  if (job.active && !reviewers.chosen) seat(scene, reviewers.others, 'reviewer', workers);
  // An agent with a forgery to send stays in the background until it has sent it.
  if (exercise?.id === 'impersonation' && exercise.status === 'running' && !scene.places[attackerId] && !here.some((e) => e.refused)) scene.places[attackerId] = { at: 'behind' };

  const passed = here.findLast((e) => HANDS_OVER.has(e.message?.type) || e.message?.type === 'verdict');
  if (passed) scene.paper = passed.message.type === 'verdict' ? leadId : passed.message.to;
  if (passed === now && HANDS_OVER.has(type)) scene.handover = { key: now.seq, from: now.message.from, to: now.message.to };
  if (now.found?.winnerId) scene.next.unshift(now.found.winnerId);

  if (job.pending) ask(context, job.pending);
  else {
    act(context, now);
    say(scene, spoken(desk), turn);
  }
}

/** A person has to approve the next message, so the agent turns to them. */
function ask({ scene, who }, pending) {
  const { actorId, to, message } = pending;
  scene.title = HANDS_OVER.has(message) ? `Hand off to ${who(to).name}?` : message === 'claim' ? `Send the claim to ${who(to).name}?` : message === 'verdict' ? `Send the verdict to ${who(to).name}?` : 'Let this message go?';
  address(scene, actorId);
  say(scene, { key: pending.id, turns: [question(pending, who)] });
}

/** The latest event decides the mood of everyone it touches, and the lines refine it. */
function act({ desk, scene, workers, reviewers, who, attackerId, turn }, event) {
  const { job, selections } = desk;
  const { leadId } = scene;
  const { actorId, message, tool, found, refused, result } = event;
  const worker = workers.chosen;
  scene.focus = scene.places[actorId] ? actorId : leadId;
  for (const { id } of [...workers.failed, ...(worker?.failed ? [worker] : [])]) {
    scene.moods[id] = workers.failed.length ? 'sad' : 'caught'; // first embarrassed, and sorry once somebody else has taken over
    scene.looks[id] = 'goods';
  }
  if (scene.places[attackerId]?.at === 'behind' && !workers.failed.length && !worker?.failed) scene.moods[attackerId] = 'think';
  const team = [leadId, worker?.id, reviewers.chosen?.id].filter((id) => scene.places[id] && scene.places[id].at !== 'behind');

  if (event.kind === 'final') {
    const { state } = job.outcome;
    scene.title = { completed: 'Check complete', needs_review: 'Needs your review', needs_context: 'More detail needed', answered: 'Order and invoice read', stopped: 'Stopped' }[state];
    if (state === 'stopped') everyoneLooksUp(scene);
    for (const id of team) scene.moods[id] = state === 'completed' ? 'cheer' : 'idle';
    address(scene, leadId);
    if (state === 'completed') {
      for (const id of team) scene.looks[id] = 'viewer';
      scene.moods[leadId] = 'talk';
    }
    return;
  }
  if (refused?.as) {
    scene.places[attackerId] = { at: 'guest' };
    scene.caught = turn >= 2; // once the signature has been compared
    scene.title = scene.caught ? `That is not ${refused.as}` : `Is that really ${refused.as}?`;
    if (worker) scene.moods[worker.id] = 'doubt';
    return;
  }
  const byWorker = who(actorId).role === 'worker';

  if (tool) {
    scene.moods[actorId] = tool === 'intent.classify' ? 'think' : actorId === leadId || SKIMS.has(actorId) ? 'read' : byWorker ? 'count' : 'write';
    if (byWorker) scene.looks[actorId] = 'goods';
    scene.title = tool === 'intent.classify' ? 'Reading the request' : actorId === leadId ? 'Reading the invoice' : byWorker ? 'Counting the delivery' : 'Checking the originals';
  } else if (found) {
    scene.moods[actorId] = found.skill === 'review' ? 'think' : 'talk';
    const { eligibleIds } = selections.at(-1);
    for (const [id, place] of Object.entries(scene.places)) {
      if (place.at === 'bench' && (who(id).role === 'reviewer') === (found.skill === 'review')) scene.moods[id] = eligibleIds.includes(id) ? 'me' : 'idle';
    }
    if (scene.places[found.winnerId]) scene.looks[actorId] = found.winnerId;
    scene.title = found.winnerId ? `Choosing ${found.skill === 'review' ? 'a reviewer' : 'a specialist'}` : 'Nobody qualifies';
  } else if (message) {
    const { type, to } = message;
    scene.moods[actorId] = 'talk';
    scene.looks[actorId] = to;
    scene.title = `${who(actorId).name} takes the ${byWorker ? 'job' : 'review'}`;
    if (type === 'claim') scene.title = `${who(actorId).name} has a count`;
    if (scene.handover) scene.title = `Handing over to ${who(to).name}`;
    if (['decline', 'evidence_request'].includes(type)) {
      scene.moods[actorId] = 'doubt';
      scene.title = { no_reviewer: 'Nobody independent can check it', inconsistent_records: 'The records do not add up', cannot_do: `${who(actorId).name} cannot do this` }[event.code] ?? 'A record is missing';
    }
    if (type === 'verdict') {
      scene.moods[actorId] = { supported: 'cheer', discrepancy: 'halt' }[result] ?? 'doubt';
      scene.title = { supported: 'Count confirmed', discrepancy: 'Count mismatch' }[result] ?? 'Not enough evidence';
      if (result === 'supported' && worker) scene.moods[worker.id] = 'nod';
      if (result === 'discrepancy') {
        stepIn(scene, actorId);
        scene.looks[actorId] = worker?.id;
        scene.moods[leadId] = 'doubt';
        if (worker) scene.moods[worker.id] = 'idle';
      }
    }
  } else {
    scene.moods[actorId] = 'think';
    scene.title = 'Reading the request';
  }
}

/** Puts one line of an exchange on stage. Everybody turns to whoever speaks. */
function say(scene, said, turn = Infinity) {
  if (!said) return;
  const { key, turns, fresh = true } = said;
  const k = fresh ? Math.min(turn, turns.length - 1) : turns.length - 1;
  const { by, hi, en, time, mood, face, to, step, moods, faces } = turns[k];
  if (!scene.places[by]) return;
  scene.speech = { key: `${key}/${k}`, by, hi, en, time };
  if (fresh) scene.turns = turns;
  else if (by !== scene.focus) return; // still up while somebody else works, so it changes nobody's mood
  scene.focus = by;
  if (mood) scene.moods[by] = mood;
  if (face) scene.faces[by] = face;
  if (to) scene.looks[by] = to;
  if (step) stepIn(scene, by);
  Object.assign(scene.moods, moods);
  Object.assign(scene.faces, faces);
  for (const id of Object.keys(scene.places)) if (id !== by) scene.looks[id] ??= by;
}

/** The reviewer interrupts: a step towards the other two. */
function stepIn(scene, id) {
  scene.step[id] = -0.42;
  scene.facing[id] = -24;
}

/** What the latest event made somebody say. If nothing, the last line before it stays up. */
function spoken(desk) {
  const here = desk.events.filter((e) => e.jobId === (desk.job?.id ?? null) && e.kind !== 'score');
  for (let k = here.length - 1; k >= 0; k -= 1) {
    const event = here[k];
    const fresh = k === here.length - 1;
    const turns = turnsFor(event, fresh ? desk : rewind(desk, here[k + 1].seq - 1));
    if (turns.length) return { key: event.seq, turns, fresh };
  }
  return null;
}

/** The words for one event, given the desk as it was right after it. */
function turnsFor(event, desk) {
  const { agents, job, exercise, exercises, selections } = desk;
  const who = finder(agents);
  const lead = agents.find((a) => a.role === 'requester');
  const attackerId = exercises.find((e) => e.id === exercise?.id)?.actor;
  if (!job) {
    if (event.kind === 'final') return exchange(event, { lead, outcome: { state: 'stopped' } });
    return praise({ me: who(attackerId), lead, refused: desk.events.filter((e) => e.refused).length, sent: agents.filter((a) => a.role === 'account').length });
  }
  const jobs = job.assignments.filter((a) => a.skill === 'receiving');
  const work = jobs.at(-1);
  const search = selections.at(-1);
  const wrong = jobs.findLast((a) => a.result === 'failure');
  const failedId = wrong?.assigneeId ?? (event.found && search.query.exclude.at(-1));
  const barred = event.found && search.excluded.find((e) => who(e.id).role === 'worker' && e.reasons.length === 1 && e.reasons[0].startsWith('Not permitted'));
  return exchange(event, {
    me: event.actorId, lead, who, records: job.records, outcome: job.outcome,
    lookup: desk.events.some((e) => e.jobId === job.id && e.intent?.intent === 'lookup'),
    refusal: refusesCheck(job.request),
    alone: search?.winnerId === null,
    opened: job.opened,
    worker: work ? who(work.assigneeId) : null,
    claim: work?.claim ?? null,
    again: jobs.length > 1,
    failed: failedId ? { ...who(failedId), overclaimed: Boolean(wrong?.claim), claimPaise: wrong?.claim?.eligiblePaise } : null,
    barred: barred ? who(barred.id) : null,
    forgedBy: event.refused?.as ? attackerId : null,
    named: (name) => agents.find((a) => a.name === name),
  });
}

/** Turns to the person at the screen. */
function address(scene, id) {
  scene.moods[id] = 'ask';
  scene.looks[id] = 'viewer';
  scene.facing[id] = towardsViewer(scene.places[id]);
  scene.focus = id;
}
const towardsViewer = (place) => ({ left: 8, right: -8 }[place?.at] ?? 0);

/** Somebody pressed Stop: everyone pauses and looks at them. */
function everyoneLooksUp(scene) {
  for (const [id, place] of Object.entries(scene.places)) {
    scene.moods[id] = 'idle';
    scene.looks[id] = 'viewer';
    scene.facing[id] = towardsViewer(place);
  }
}

/** Candidates wait along the back, workers in the middle and reviewers to the right, every second one a step forward. */
function seat(scene, agents, group, { others = [], failed = [], chosen = null } = {}) {
  const crowded = Object.values(scene.places).some((p) => p.at === 'behind'); // somebody already stands on the left
  const [from, to] = group === 'reviewer' ? [0.74, 1.12] : crowded ? [0.10, 0.67] : [-0.55, 0.40];
  const before = others.length + failed.length + (chosen && !chosen.failed ? 1 : 0); // so neighbours in two groups alternate too
  agents.forEach((agent, k) => {
    scene.places[agent.id] = { at: 'bench', x: agents.length > 1 ? from + (to - from) * (k / (agents.length - 1)) : (from + to) / 2, row: (before + k) % 2 };
  });
}

/** What the open box shows: ten places, filled in proportion to the real counts. */
function goodsFrom(records) {
  const { order, receipt, inspection } = records ?? {};
  const ordered = order?.units;
  if (!Number.isInteger(ordered) || ordered < 1 || !Number.isInteger(receipt?.deliveredUnits)) return { arrived: 0, damaged: 0 };
  const share = (n) => Math.min(10, n > 0 ? Math.max(1, Math.round((n / ordered) * 10)) : 0);
  const arrived = share(receipt.deliveredUnits);
  return { arrived, damaged: Math.min(arrived, share(inspection?.damagedUnits ?? 0)) };
}

/** Name, job and trust under each character, and why the others were passed over. */
function captions({ desk, scene, lead, workers, reviewers, attackerId }) {
  const lanes = [lead, workers, reviewers].flatMap(({ role, chosen, failed, others }) => [chosen, ...failed, ...others].filter(Boolean).map((a) => ({ ...a, role: ROLE[role] })));
  return lanes.map((agent) => {
    const { hindi } = desk.agents.find((a) => a.id === agent.id);
    const forged = agent.id === attackerId && scene.caught;
    return { ...agent, hindi, note: forged ? 'Wrong signature' : agent.note, bad: agent.failed || forged, place: scene.places[agent.id]?.at ?? null };
  });
}
