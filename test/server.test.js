import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Desk } from '../server/desk.js';
import { createApp } from '../server/app.js';
import { SAMPLE_INPUTS, SAMPLE_REQUEST } from '../engine/case.js';

const request = SAMPLE_REQUEST;
const withInputs = (change) => ({ request, inputs: { ...SAMPLE_INPUTS, ...change } });

async function serve(t, tempo = 0, distFolder = '/nonexistent') {
  const desk = new Desk({ tempo });
  const app = createApp({ desk, distFolder });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => app.close());
  const { port } = app.address();
  const base = `http://127.0.0.1:${port}`;
  const get = async (path = '/api/state') => (await fetch(base + path)).json();
  const send = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  const post = (path, body = {}, headers) => send(path, JSON.stringify(body), headers);
  const until = async (test, path) => {
    for (const deadline = Date.now() + 5000; Date.now() < deadline; await sleep(3)) {
      const state = await get(path);
      if (test(state)) return state;
    }
    throw new Error('The desk never reached the expected state');
  };
  const settle = () => until((s) => !s.busy);
  /** Sends bytes exactly as written, for requests that fetch would refuse to make. */
  const raw = async (text) => {
    const socket = connect(port, '127.0.0.1');
    socket.end(text);
    let answer = '';
    for await (const chunk of socket) answer += chunk;
    return Number(answer.split(' ')[1]);
  };
  return { desk, base, get, send, post, until, settle, raw };
}

test('job over HTTP with edited counts, read through a cursor', async (t) => {
  const { get, post, settle } = await serve(t);
  await post('/api/job', withInputs({ deliveredUnits: 9 }));
  const state = await settle();
  assert.equal(state.job.outcome.recommendation.eligiblePaise, 640_000);
  assert.equal(state.job.records.receipt.deliveredUnits, 9, 'the page can show which records the result used');
  const rest = await get(`/api/state?network=${state.networkId}&since=20`);
  assert.equal(rest.events[0].seq, 21);
  assert.equal((await get('/api/state?network=other&since=20')).events[0].seq, 1);
  for (const since of ['-3', '1.5', 'x', '']) {
    assert.equal((await get(`/api/state?network=${state.networkId}&since=${since}`)).events.length, 21, since);
  }
});

test('malformed records are refused, and nothing changes', async (t) => {
  const { get, post, settle } = await serve(t);
  await post('/api/exercise', { id: 'bad-work' });
  const before = await settle();
  const bad = [
    null, 2, 'x', [], {}, { deliveredUnits: 9 }, { ...SAMPLE_INPUTS, deliveredUnits: '9' }, { ...SAMPLE_INPUTS, receiptMissing: 'true' },
    { ...SAMPLE_INPUTS, inspectionMissing: null }, { ...SAMPLE_INPUTS, score: 100 }, { ...SAMPLE_INPUTS, order: { id: 'X' } },
  ];
  for (const inputs of bad) assert.equal((await post('/api/job', { request, inputs })).status, 400, JSON.stringify(inputs));
  for (const body of [{}, { request: 5 }, { request: 'x'.repeat(301) }, { request, stepMode: 'yes' }]) assert.equal((await post('/api/job', body)).status, 400);
  assert.deepEqual(await get(), before);
});

test('a missing record or an unreadable count is a review, not an error', async (t) => {
  const { post, settle } = await serve(t);
  for (const change of [{ inspectionMissing: true }, { deliveredUnits: null }]) {
    assert.equal((await post('/api/job', withInputs(change))).status, 200);
    const state = await settle();
    assert.equal(state.job.state, 'needs_review');
    assert.equal(state.agents.find((a) => a.id === 'daksh').standing.receiving.score, 70);
  }
});

test('stop over HTTP, then reset leaves nothing behind', async (t) => {
  const { get, post, until } = await serve(t, 0.01);
  const first = await (await post('/api/job', { request })).json();
  await until((s) => s.events.length > 2);
  const stopped = await (await post('/api/stop')).json();
  assert.equal(stopped.job.state, 'stopped');
  await sleep(40);
  assert.equal((await get()).events.length, stopped.events.length);
  await post('/api/reset');
  const fresh = await get();
  assert.deepEqual([fresh.events, fresh.job, fresh.attempts], [[], null, {}]);
  assert.notEqual(fresh.networkId, first.networkId);
});

test('exercises run over HTTP and report', async (t) => {
  const { post, settle } = await serve(t);
  for (const id of ['impersonation', 'reviews', 'bad-work']) {
    await post('/api/exercise', { id });
    const { attempts } = await settle();
    assert.deepEqual([attempts[id].status, attempts[id].report.passed], ['finished', true], id);
  }
});

test('fake reviews can be stopped like any other run', async (t) => {
  const { get, post, until } = await serve(t, 0.02);
  for (const command of ['/api/stop', '/api/reset']) {
    await post('/api/exercise', { id: 'reviews' });
    await until((s) => s.events.length === 1);
    const after = await (await post(command)).json();
    assert.equal(after.busy, false);
    await sleep(150); // longer than all five ratings would take
    const later = await get();
    assert.deepEqual(later.events, after.events);
    assert.equal(later.attempts.reviews?.report ?? null, null);
  }
});

test('a stopped rerun never shows or exports the earlier pass as its own', async (t) => {
  const { desk, get, post, settle, until } = await serve(t);
  for (const id of ['impersonation', 'reviews', 'bad-work']) {
    await post('/api/exercise', { id });
    await settle();
  }
  const passed = (await get()).attempts['bad-work'];
  assert.equal(passed.report.passed, true);

  desk.tempo = 0.02;
  await post('/api/exercise', { id: 'bad-work' });
  await until((s) => s.events.length > 3);
  await post('/api/stop');
  const now = (await get()).attempts['bad-work'];
  assert.deepEqual([now.status, now.report], ['stopped', null]);
  assert.notEqual(now.runId, passed.runId);

  const file = await get('/api/export');
  assert.deepEqual([file.format, file.networks.length], [3, 4], 'the person\'s own network and one for each test');
  const network = (id) => file.networks.find((n) => n.networkId === file.attempts.find((a) => a.id === id).networkId);
  assert.equal(network('bad-work').jobs[0].state, 'stopped');
  assert.equal(network('impersonation').jobs[0].state, 'completed');
  assert.equal(network('reviews').events.filter((e) => e.refused).length, 5);
  assert.doesNotMatch(JSON.stringify(file), /PRIVATE|privateKey/i);
});

test('a test never touches the person\'s own agents, scores, settings or history', async (t) => {
  for (const id of ['impersonation', 'reviews', 'bad-work']) {
    for (const stopEarly of [false, true]) {
      const name = `${id}${stopEarly ? ', stopped early' : ''}`;
      const { get, post, settle, until } = await serve(t, stopEarly ? 0.01 : 0);
      await post('/api/job', withInputs({ deliveredUnits: 9 }));
      const before = await settle();
      await post('/api/availability', { id: 'daksh', available: false });
      await post('/api/exercise', { id });
      if (stopEarly) {
        await until((s) => s.events.length > 2);
        await post('/api/stop');
      }
      await settle();
      await post('/api/availability', { id: 'dhwani', available: false }); // with the test still on screen
      const during = await get();
      assert.notEqual(during.networkId, before.networkId, name);
      assert.ok(during.agents.every((a) => a.available), `${name}: a test starts with everybody, and keeps them`);
      assert.deepEqual([during.switches.daksh, during.switches.dhwani, during.switches.sakshi], [false, false, true], `${name}: the person's own switches`);
      assert.equal(during.ownCase.records.receipt.deliveredUnits, 9, `${name}: and so is what they asked for`);

      await post('/api/job', withInputs({ deliveredUnits: 9 }));
      const after = await settle();
      assert.equal(after.networkId, before.networkId, name);
      assert.deepEqual([after.job.id, after.job.state, after.exercise], ['JOB-2', 'completed', null], name);
      assert.deepEqual(after.agents.map((a) => a.id), before.agents.map((a) => a.id), `${name}: nobody stayed behind`);
      assert.deepEqual(after.agents.filter((a) => !a.available).map((a) => a.id), ['daksh', 'dhwani'], name);
      assert.deepEqual(after.job.assignments.map((a) => a.assigneeId), ['dhruv', 'sakshi'], `${name}: Daksh is still off`);

      const file = await get('/api/export');
      const jobsIn = (networkId) => file.networks.find((n) => n.networkId === networkId).jobs.length;
      assert.equal(jobsIn(file.ownNetworkId), 2, name);
      assert.equal(jobsIn(file.attempts[0].networkId), id === 'reviews' ? 0 : 1, `${name}: the test keeps only its own job`);
      await post('/api/reset');
      assert.equal((await get('/api/export')).networks.length, 1, 'Reset clears it');
    }
  }
});

test('the next job after a test runs where the test left its mark, and only when asked for', async (t) => {
  const { get, post, settle } = await serve(t);
  assert.equal((await post('/api/next')).status, 409, 'no test yet');
  await post('/api/job', { request });
  const own = await settle();
  assert.equal((await post('/api/next')).status, 409, 'an ordinary check is not a test');

  await post('/api/exercise', { id: 'bad-work' });
  const tested = await settle();
  assert.equal((await post('/api/next')).status, 200);
  const next = await settle();
  assert.deepEqual([next.networkId, next.job.id, next.job.assignments[0].assigneeId], [tested.networkId, 'JOB-2', 'daksh']);
  assert.equal(next.attempts['bad-work'].report.jobId, 'JOB-1', 'the report stays about the test');
  await post('/api/job', { request });
  assert.deepEqual([(await settle()).networkId, (await get()).job.id], [own.networkId, 'JOB-2']);
  assert.equal((await post('/api/next')).status, 409, 'and it is over once the person moves on');
});

test('a stopped test has no next job', async (t) => {
  const { post, until } = await serve(t, 0.01);
  await post('/api/exercise', { id: 'bad-work' });
  await until((s) => s.events.length > 2);
  assert.equal((await post('/api/next')).status, 409, 'nor does a running one');
  await post('/api/stop');
  assert.equal((await post('/api/next')).status, 409);
});

test('proceed releases only the handover the person was shown', async (t) => {
  const { post, until } = await serve(t);
  const waiting = (message) => until((s) => s.job?.pending?.message === message);
  await post('/api/job', { request, stepMode: true });
  const old = (await waiting('assign')).job.pending.id;
  await post('/api/reset');
  await post('/api/job', { request, stepMode: true });
  const { id: pendingId } = (await waiting('assign')).job.pending;

  assert.equal((await post('/api/proceed', { pendingId: old })).status, 409, 'an old page cannot approve a new job');
  assert.equal((await post('/api/proceed')).status, 409);
  await waiting('assign');
  const [a, b] = await Promise.all([post('/api/proceed', { pendingId }), post('/api/proceed', { pendingId })]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409], 'a double click approves one step');
  await waiting('claim');
  assert.equal((await post('/api/stop')).status, 200);
  assert.equal((await post('/api/stop')).status, 200, 'Stop is never refused');
});

test('only workers and reviewers can be switched off', async (t) => {
  const { post, get } = await serve(t);
  for (const body of [{ id: 'disha', available: false }, { id: 'nobody', available: false }, { id: 'daksh', available: 'no' }, {}]) {
    assert.equal((await post('/api/availability', body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await post('/api/availability', { id: 'daksh', available: false })).status, 200);
  assert.equal((await get()).agents.find((a) => a.id === 'daksh').available, false);
});

test('bad requests get a clear answer and never stop the server', async (t) => {
  const { base, get, post, send, raw } = await serve(t, 0.02);
  const status = async (promise) => (await promise).status;
  assert.equal(await status(post('/api/exercise', { id: 'nope' })), 400);
  assert.equal(await status(fetch(`${base}/api/nope`)), 404);
  const wrongMethod = await fetch(`${base}/api/stop`);
  assert.deepEqual([wrongMethod.status, wrongMethod.headers.get('allow')], [405, 'POST']);
  assert.equal(await status(post('/api/state')), 405);
  assert.equal(await status(post('/api/stop', {}, { 'content-type': 'text/plain' })), 415);

  const badJson = await send('/api/stop', '{oops');
  assert.deepEqual([badJson.status, (await badJson.json()).error], [400, 'That is not valid JSON.']);
  for (const body of ['[]', 'null', '5']) assert.equal(await status(send('/api/stop', body)), 400, body);
  const sized = (bytes) => JSON.stringify({ x: 'a'.repeat(bytes - 8) });
  assert.equal(await status(send('/api/stop', sized(10_000))), 200);
  assert.equal(await status(send('/api/stop', sized(10_001))), 413);

  assert.equal(await raw('GET // HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n'), 400);
  assert.equal(await raw('GET /%E0%A4%A HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n'), 400);

  assert.equal(await status(post('/api/job', { request })), 200);
  assert.equal(await status(post('/api/job', { request })), 409);
  await post('/api/stop');
  assert.equal((await get()).busy, false);
});

test('only this page on this computer may use the desk', async (t) => {
  const { post, raw } = await serve(t);
  for (const origin of ['http://evil.example', 'null', 'http://127.0.0.1:1']) assert.equal((await post('/api/stop', {}, { origin })).status, 403, origin);
  // A website can point its own name at 127.0.0.1, so the host itself is checked too.
  assert.equal(await raw('GET /api/state HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n'), 403);
  assert.equal(await raw('GET /api/state HTTP/1.1\r\nHost: localhost:5173\r\nConnection: close\r\n\r\n'), 200);
});

test('text split between network packets arrives whole', async (t) => {
  const { base, settle } = await serve(t);
  const bytes = Buffer.from(JSON.stringify({ request: 'चालान INV-104' }));
  const half = bytes.indexOf(Buffer.from('चा')) + 1; // in the middle of a character
  const parts = [bytes.subarray(0, half), bytes.subarray(half)];
  const body = new ReadableStream({ async pull(c) {
    if (!parts.length) return c.close();
    await sleep(5);
    return c.enqueue(parts.shift());
  } });
  await fetch(`${base}/api/job`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, duplex: 'half' });
  assert.equal((await settle()).job.request, 'चालान INV-104');
});

test('an idle answer stays small however many jobs came before', async (t) => {
  const { desk } = await serve(t);
  const size = () => JSON.stringify(desk.state({ networkId: desk.network.id, since: desk.network.events.length })).length;
  const work = async (jobs) => {
    for (let n = 0; n < jobs; n += 1) {
      desk.startJob({ request });
      await desk.network.job.done;
    }
  };
  await work(1);
  const afterOne = size();
  await work(99);
  assert.ok(size() < afterOne + 500, `${afterOne} then ${size()} bytes`);
  assert.equal(desk.evidence().networks[0].jobs.length, 100, 'the export still has everything');
});

test('an action answers with what is new, not with the whole history', async (t) => {
  const { desk, post } = await serve(t);
  for (let n = 0; n < 30; n += 1) {
    desk.startJob({ request });
    await desk.network.job.done;
  }
  const { length } = desk.network.events;
  const answer = async (path) => (await (await post(path)).json()).events.length;
  assert.equal(await answer(`/api/hurry?network=${desk.network.id}&since=${length - 2}`), 2);
  assert.equal(await answer(`/api/hurry?network=${desk.network.id}&since=${length}`), 0);
  assert.equal(await answer('/api/hurry?network=another&since=5'), length, 'a page that knows another network gets everything');
});

test('answers are numbered, so a page can tell which of two is newer', async (t) => {
  const { base, post } = await serve(t);
  const numberOf = (response) => Number(response.headers.get('x-answer'));
  const numbers = [numberOf(await fetch(`${base}/api/state`)), numberOf(await post('/api/reset')), numberOf(await fetch(`${base}/api/state`))];
  assert.ok(numbers[0] > 0 && numbers[0] < numbers[1] && numbers[1] < numbers[2], numbers.join());
});

test('built files are kept by the browser, the page itself is asked for again, and a missing file is a 404', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'triveni-'));
  t.after(() => rm(folder, { recursive: true }));
  await mkdir(join(folder, 'assets'));
  await writeFile(join(folder, 'index.html'), '<!doctype html>');
  await writeFile(join(folder, 'assets', 'index-a1b2.js'), '');
  const { base } = await serve(t, 0, folder);
  const cacheOf = async (path) => (await fetch(base + path)).headers.get('cache-control');
  assert.equal(await cacheOf('/'), 'no-cache');
  assert.match(await cacheOf('/assets/index-a1b2.js'), /immutable/);
  assert.equal(await cacheOf('/api/state'), 'no-store');
  for (const path of ['/nope.js', '/assets', '/assets/index-a1b2.js/more', '/%00', '/..%2f..%2fpackage.json']) assert.equal((await fetch(base + path)).status, 404, path);
  const { headers } = await fetch(base);
  assert.deepEqual([headers.get('x-content-type-options'), headers.get('content-security-policy')], ['nosniff', "frame-ancestors 'none'"]);
});

test('a fault on the server is not passed off as a missing page', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const { base } = await serve(t, 0, null); // no folder to read from
  const answer = await fetch(base);
  assert.deepEqual([answer.status, (await answer.json()).error], [500, 'Something went wrong on the local server.']);
  assert.equal(log.mock.callCount(), 1, 'and the terminal says what it was');
});

test('skipping ahead drops the pauses, not the checks, and only for the run on screen', async (t) => {
  const { desk, get, post, settle } = await serve(t, 1000); // at this tempo nothing would ever finish by itself
  for (const id of ['bad-work', 'reviews', 'impersonation']) {
    await post('/api/exercise', { id });
    assert.equal((await get()).busy, true);
    await post('/api/hurry');
    assert.equal((await settle()).attempts[id].report.passed, true, id);
  }
  await post('/api/job', { request });
  await post('/api/hurry');
  assert.equal((await settle()).job.outcome.recommendation.eligiblePaise, 560_000);
  await post('/api/job', { request });
  await sleep(30);
  assert.equal((await get()).busy, true, 'the next run takes its time again');
  desk.stop();
});

test('the speed changes how long things are shown and nothing else, and it outlives a reset', async (t) => {
  const { desk, get, post, settle } = await serve(t);
  assert.equal((await get()).speed, 'normal');
  for (const speed of ['turbo', '', null, 2, ['fast'], 'toString']) assert.equal((await post('/api/speed', { speed })).status, 400, String(speed));
  assert.equal((await get()).speed, 'normal');
  const amounts = [];
  for (const speed of ['slow', 'fast']) {
    assert.equal((await post('/api/speed', { speed })).status, 200);
    await post('/api/job', { request });
    const { job, events } = await settle();
    amounts.push([job.outcome.recommendation.eligiblePaise, events.filter((e) => e.jobId === job.id).length]);
  }
  assert.deepEqual(amounts, [[560_000, 21], [560_000, 21]]);
  await post('/api/reset');
  assert.equal((await get()).speed, 'fast');

  desk.tempo = 1000; // while something runs, too
  await post('/api/job', { request });
  assert.equal((await post('/api/speed', { speed: 'slow' })).status, 200);
  desk.stop();
});

test('skipping ahead never approves a handover that is waiting for a person', async (t) => {
  const { desk, get, post, until } = await serve(t, 1000);
  await post('/api/job', { request, stepMode: true });
  await post('/api/hurry');
  const { id } = (await until((s) => s.job.pending)).job.pending;
  await post('/api/hurry');
  await sleep(30);
  const { job } = await get();
  assert.deepEqual([job.state, job.pending?.id, job.assignments.length], ['paused', id, 0]);
  desk.stop();
});

test('an exercise that holds messages itself never asks a person to approve them', async (t) => {
  const { get, post, until } = await serve(t, 0.02);
  await post('/api/exercise', { id: 'impersonation' });
  const seen = [];
  await until((s) => {
    seen.push([s.job?.state, s.job?.pending]);
    return !s.busy;
  });
  assert.ok(seen.length > 5 && seen.every(([state, pending]) => state !== 'paused' && !pending));
  assert.equal((await get()).attempts.impersonation.report.passed, true);
});
