import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { Desk } from '../server/desk.js';
import { createApp } from '../server/app.js';

async function serve(t, pace = 0) {
  const app = createApp({ desk: new Desk({ pace }), distFolder: '/nonexistent' });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const get = async (path = '/api/state') => (await fetch(base + path)).json();
  const post = (path, body = {}, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const settle = async () => {
    let state = await get();
    while (state.busy) {
      await sleep(5);
      state = await get();
    }
    return state;
  };
  return { get, post, settle };
}
const request = 'Check invoice INV-104 against what the warehouse actually received.';

test('job over HTTP with edited counts, read through a cursor', async (t) => {
  const { get, post, settle } = await serve(t);
  await post('/api/job', { request, inputs: { deliveredUnits: 9, damagedUnits: 1 } });
  const state = await settle();
  assert.equal(state.job.outcome.recommendation.eligiblePaise, 640_000);
  const rest = await get(`/api/state?network=${state.networkId}&since=20`);
  assert.equal(rest.events[0].seq, 21);
  assert.equal((await get('/api/state?network=other&since=20')).events[0].seq, 1);
});

test('the browser cannot supply scores, identities or permissions', async (t) => {
  const { post, settle } = await serve(t);
  await post('/api/job', { request, inputs: { score: 100, order: { id: 'X' }, deliveredUnits: '9' }, agents: [], requesterId: 'pier' });
  const state = await settle();
  assert.equal(state.job.state, 'needs_review', 'text where a number belongs is not trusted');
  assert.equal(state.agents.find((a) => a.id === 'pier').standing.receiving.score, 65);
});

test('stop over HTTP, then reset leaves nothing behind', async (t) => {
  const { get, post } = await serve(t, 5);
  const first = await (await post('/api/job', { request })).json();
  await sleep(40);
  const stopped = await (await post('/api/stop')).json();
  assert.equal(stopped.job.state, 'stopped');
  await sleep(40);
  assert.equal((await get()).events.length, stopped.events.length);
  await post('/api/reset');
  const fresh = await get();
  assert.equal(fresh.events.length, 0);
  assert.equal(fresh.job, null);
  assert.notEqual(fresh.networkId, first.networkId);
});

test('exercises run over HTTP and report', async (t) => {
  const { post, settle } = await serve(t);
  for (const id of ['impersonation', 'reviews', 'bad-work']) {
    await post('/api/exercise', { id });
    assert.equal((await settle()).reports[id].passed, true, id);
  }
});

test('bad input, double starts and other origins are refused', async (t) => {
  const { post } = await serve(t, 20);
  assert.equal((await post('/api/exercise', { id: 'nope' })).status, 400);
  assert.equal((await post('/api/job', { request: 5 })).status, 400);
  assert.equal((await post('/api/job', { request }, { origin: 'http://evil.example' })).status, 403);
  assert.equal((await post('/api/job', { request })).status, 200);
  assert.equal((await post('/api/job', { request })).status, 400);
  await post('/api/stop');
});
