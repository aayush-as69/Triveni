// Turns engine state into a scene: who is on stage, in what mood, who speaks and
// who holds the paper. A plain function of the state, so a reload, a second tab or
// a test always sees the same scene, and nothing on stage can happen that did not
// happen in the engine.
import { rupees } from '../../engine/case.js';
import { describeLanes } from '../network.js';
import { FORGED, lineFor, opening, PRAISE, question } from './lines.js';

const ROLE = { requester: 'Coordinator', worker: 'Receiving', reviewer: 'Review' };

export function describeScene(desk, draft) {
  const { agents, job, exercise, exercises } = desk;
  const [lead, workers, reviewers] = describeLanes(desk);
  const who = (id) => agents.find((a) => a.id === id) ?? { name: id, hindi: id };
  const scene = {
    leadId: lead.chosen.id, places: {}, moods: {}, looks: {}, facing: {}, step: {},
    speech: [], paper: lead.chosen.id, handover: null, focus: lead.chosen.id, caught: false,
    goods: exercise && !job ? null : goodsFrom(job?.records ?? draft),
    title: '', stars: null,
  };
  const attackerId = exercises.find((e) => e.id === exercise?.id)?.actor;
  const context = { desk, scene, lead, workers, reviewers, who, attackerId, draft };

  scene.places[lead.chosen.id] = { at: 'left' };
  if (exercise && !job) ratings(context);
  else if (!job) waiting(context);
  else working(context);

  scene.captions = captions(context);
  return scene;
}

/** Nothing has started: everyone is here, and the coordinator waits for the person. */
function waiting({ scene, lead, workers, reviewers, draft }) {
  const billed = draft.invoice.units * draft.invoice.unitPricePaise;
  scene.title = `${billed > 0 ? rupees(billed) : 'An amount'} billed. Is it right?`;
  scene.speech = [{ key: `open-${billed}`, by: lead.chosen.id, ...opening(billed) }];
  address(scene, lead.chosen.id);
  seat(scene, workers.others, 'worker');
  seat(scene, reviewers.others, 'reviewer', workers);
}

function ratings({ desk, scene, lead, attackerId }) {
  const refused = desk.events.filter((e) => e.refused).length;
  const { status } = desk.exercise;
  const done = status === 'finished';
  const none = refused === 5; // not one of them counted
  scene.places[attackerId] = { at: 'middle' };
  scene.stars = { sent: 5, refused };
  scene.paper = null;
  scene.focus = done ? lead.chosen.id : attackerId;
  scene.title = { running: 'Five stars from five friends', finished: none ? 'All five ratings refused' : `${refused} of 5 ratings refused`, stopped: 'Stopped', failed: 'Something went wrong' }[status];
  scene.moods = { [attackerId]: done && none ? 'sad' : 'boast', [lead.chosen.id]: refused ? 'halt' : 'doubt' };
  scene.looks = { [attackerId]: done ? lead.chosen.id : 'viewer', [lead.chosen.id]: attackerId };
  scene.speech = [
    { key: 'praise', by: attackerId, ...PRAISE.attacker(5) },
    ...(refused ? [{ key: 'refused', by: lead.chosen.id, ...PRAISE.lead }] : []),
  ];
  if (status === 'stopped') {
    scene.moods = {};
    scene.speech = [];
  }
}

function working(context) {
  const { desk, scene, lead, workers, reviewers, attackerId } = context;
  const { job, events } = desk;
  const leadId = lead.chosen.id;
  const here = events.filter((e) => e.jobId === job.id && e.kind !== 'score');
  const now = here.at(-1);

  // Where everyone stands follows from who was hired and whose work failed.
  for (const worker of workers.failed) scene.places[worker.id] = { at: 'behind' };
  if (workers.chosen) scene.places[workers.chosen.id] = { at: workers.chosen.failed ? 'behind' : 'middle' };
  if (reviewers.chosen) scene.places[reviewers.chosen.id] = { at: 'right' };
  const searching = !scene.places[workers.chosen?.id]?.at.includes('middle') && now.message?.type !== 'verdict';
  if (job.active && searching) seat(scene, workers.others, 'worker');
  if (job.active && !reviewers.chosen) seat(scene, reviewers.others, 'reviewer', workers);
  // An agent with a forgery to send stays in the background until it has sent it.
  if (desk.exercise?.id === 'impersonation' && desk.exercise.status === 'running' && !scene.places[attackerId] && !here.some((e) => e.refused)) scene.places[attackerId] = { at: 'behind' };

  const passed = here.findLast((e) => ['assign', 'review_request', 'verdict'].includes(e.message?.type));
  if (passed) scene.paper = passed.message.type === 'verdict' ? leadId : passed.message.to;
  if (passed && passed === now && passed.message.type !== 'verdict') scene.handover = { key: passed.seq, from: passed.message.from, to: passed.message.to };

  if (job.pending) ask(context, job.pending);
  else act(context, now);
  scene.speech.push(...latestLine(context, here, now));
}

/** A person has to approve the next message, so the agent turns to them. */
function ask({ scene, who }, pending) {
  const { actorId, to, message } = pending;
  address(scene, actorId);
  scene.speech = [{ key: pending.id, by: actorId, ...question(pending, who) }];
  scene.title = message === 'assign' || message === 'review_request' ? `Hand off to ${who(to).name}?` : message === 'claim' ? `Send the claim to ${who(to).name}?` : message === 'verdict' ? `Send the verdict to ${who(to).name}?` : 'Let this message go?';
}

/** The latest event decides the mood of everyone it touches. */
function act({ desk, scene, lead, workers, reviewers, who, attackerId }, event) {
  const { job } = desk;
  const leadId = lead.chosen.id;
  const { actorId, message, tool, found, refused } = event;
  scene.focus = scene.places[actorId] ? actorId : leadId;
  for (const { id } of [...workers.failed, ...(workers.chosen?.failed ? [workers.chosen] : [])]) {
    scene.moods[id] = 'sad';
    scene.looks[id] = 'goods';
  }
  if (scene.places[attackerId]?.at === 'behind' && !workers.failed.length && !workers.chosen?.failed) scene.moods[attackerId] = 'think';
  const team = [leadId, workers.chosen?.id, reviewers.chosen?.id].filter((id) => scene.places[id] && scene.places[id].at !== 'behind');

  if (refused) {
    scene.places[attackerId] = { at: 'guest' };
    Object.assign(scene.moods, { [attackerId]: 'sad', [leadId]: 'halt' });
    Object.assign(scene.looks, { [attackerId]: leadId, [leadId]: attackerId });
    scene.caught = true;
    scene.focus = attackerId;
    scene.title = `That is not ${refused.as}`;
    const real = desk.agents.find((a) => a.name === refused.as);
    scene.speech = [{ key: `forged-${event.seq}`, by: attackerId, ...FORGED.attacker(real) }, { key: `caught-${event.seq}`, by: leadId, ...FORGED.lead(real) }];
    if (workers.chosen) scene.moods[workers.chosen.id] = 'doubt';
    return;
  }
  if (event.kind === 'final') {
    const { state } = job.outcome;
    scene.title = { completed: 'Check complete', needs_review: 'Needs your review', needs_context: 'More detail needed', answered: 'Order and invoice read', stopped: 'Stopped' }[state];
    for (const id of team) scene.moods[id] = state === 'completed' ? 'cheer' : 'idle';
    address(scene, leadId);
    if (state === 'completed') for (const id of team) if (id !== leadId) scene.looks[id] = 'viewer';
    if (state === 'completed') scene.moods[leadId] = 'talk';
    return;
  }
  for (const id of Object.keys(scene.places)) if (id !== actorId) scene.looks[id] ??= actorId; // everyone watches whoever acts
  const worker = who(actorId).role === 'worker';

  if (tool) {
    scene.moods[actorId] = tool === 'intent.classify' ? 'think' : actorId === leadId ? 'read' : worker ? 'count' : 'write';
    if (worker) scene.looks[actorId] = 'goods';
    scene.title = tool === 'intent.classify' ? 'Reading the request' : actorId === leadId ? 'Reading the invoice' : worker ? 'Counting the delivery' : 'Checking the originals';
  } else if (found) {
    scene.moods[actorId] = 'think';
    for (const [id, place] of Object.entries(scene.places)) {
      if (place.at !== 'bench' || (who(id).role === 'reviewer') !== (found.skill === 'review')) continue;
      const eligible = desk.selections.at(-1).eligibleIds.includes(id);
      scene.moods[id] = eligible ? 'me' : 'idle';
      scene.looks[id] = actorId;
    }
    if (scene.places[found.winnerId]) scene.looks[actorId] = found.winnerId;
    scene.title = found.winnerId ? `Choosing ${found.skill === 'review' ? 'a reviewer' : 'a specialist'}` : 'Nobody qualifies';
  } else if (message) {
    scene.moods[actorId] = 'talk';
    scene.looks[actorId] = message.to;
    scene.looks[message.to] = actorId;
    scene.title = `${who(actorId).name} takes the ${worker ? 'job' : 'review'}`;
    if (message.type === 'claim') scene.title = `${who(actorId).name} has a count`;
    if (scene.handover) scene.title = `Handing over to ${who(message.to).name}`;
    if (['decline', 'evidence_request'].includes(message.type)) {
      scene.moods[actorId] = 'doubt';
      scene.title = { no_reviewer: 'Nobody independent can check it', inconsistent_records: 'The records do not add up', cannot_do: `${who(actorId).name} cannot do this` }[event.code] ?? 'A record is missing';
    }
    if (message.type === 'verdict') {
      const { result } = event;
      scene.moods[actorId] = { supported: 'cheer', discrepancy: 'halt' }[result] ?? 'doubt';
      scene.title = { supported: 'Count confirmed', discrepancy: 'Count mismatch' }[result] ?? 'Not enough evidence';
      if (result === 'supported' && workers.chosen) scene.moods[workers.chosen.id] = 'cheer';
      if (result === 'discrepancy') { // she steps in between them
        scene.step[actorId] = -0.42;
        scene.facing[actorId] = -24;
        scene.moods[leadId] = 'doubt';
        scene.looks[actorId] = workers.chosen?.id;
      }
    }
  } else {
    scene.moods[actorId] = 'think';
    scene.title = 'Reading the request';
  }
}

/** The last thing somebody on stage said stays up until the next line. */
function latestLine({ desk, scene, who }, here, now) {
  if (scene.speech.length) return [];
  const { job } = desk;
  const leadId = scene.leadId;
  for (let k = here.length - 1; k >= 0; k -= 1) {
    const event = here[k];
    const by = event.kind === 'final' ? leadId : event.actorId;
    if (!by || !scene.places[by] || (event !== now && !event.tool && event.message?.type !== 'accept')) return [];
    const work = job.assignments.findLast((a) => a.skill === 'receiving' && a.claim);
    const words = lineFor({ ...event, role: who(by).role, result: event.result }, {
      records: job.records, claim: work?.claim, outcome: job.outcome, who, leadId,
      again: desk.selections.filter((s) => s.query.skill === 'receiving').length > 1,
    });
    if (words) return [{ key: event.seq, by, ...words }];
    if (here[k - 1]?.actorId !== event.actorId) return [];
  }
  return [];
}

/** Turns to the person at the screen. */
function address(scene, id) {
  scene.moods[id] = 'ask';
  scene.looks[id] = 'viewer';
  scene.facing[id] = scene.places[id]?.at === 'left' ? 8 : scene.places[id]?.at === 'right' ? -8 : 0;
  scene.focus = id;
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
function goodsFrom({ order, receipt, inspection }) {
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
