// The app as Render runs it: one public address, and a desk of their own for every visitor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Desk } from '../server/desk.js';
import { createApp } from '../server/app.js';
import { Visitors } from '../server/visitors.js';
import { SAMPLE_REQUEST } from '../engine/case.js';

const HOST = 'triveni.onrender.com';
const job = { request: SAMPLE_REQUEST };

/** One request, with any headers. fetch would not let a test choose its own host. */
async function ask(port, path, { body, address = '127.0.0.1', ...headers } = {}) {
  const sent = httpRequest({ host: address, port, path, method: body ? 'POST' : 'GET', headers: { host: HOST, ...(body && { 'content-type': 'application/json' }), ...headers }, agent: false });
  sent.end(body && JSON.stringify(body));
  const [answer] = await once(sent, 'response');
  let text = '';
  for await (const chunk of answer) text += chunk;
  return { status: answer.statusCode, cookie: answer.headers['set-cookie']?.[0], text, get state() { return JSON.parse(text); } };
}

async function online(t, options = {}) {
  const desks = [];
  const openDesk = () => {
    desks.push(new Desk({ tempo: 1000 })); // at this tempo a run never ends by itself
    return desks.at(-1);
  };
  const app = createApp({ visitors: new Visitors({ host: HOST, openDesk, ...options }), distFolder: '/nonexistent' }).listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => {
    for (const desk of desks) desk.stop();
    app.close();
  });
  const get = (path, headers) => ask(app.address().port, path, headers);
  /** A browser: it keeps the cookie it was given and sends it back. */
  const visitor = async () => {
    const cookie = (await get('/api/state')).cookie.split(';')[0];
    return { cookie, ask: (path, headers) => get(path, { cookie, ...headers }) };
  };
  return { desks, get, visitor };
}

test('online, nobody can see, stop or reset the desk of somebody else', async (t) => {
  const { desks, visitor } = await online(t);
  const asha = await visitor();
  const ravi = await visitor();
  assert.equal(desks.length, 2);
  await asha.ask('/api/job', { body: job });
  const hers = (await asha.ask('/api/state')).state;
  assert.equal(hers.busy, true);
  assert.deepEqual([(await ravi.ask('/api/state')).state.job, (await ravi.ask('/api/state')).state.busy], [null, false]);

  assert.equal((await ravi.ask('/api/job', { body: job })).status, 200, 'and one run does not block another');
  await ravi.ask('/api/stop', { body: {} });
  await ravi.ask('/api/speed', { body: { speed: 'fast' } });
  await ravi.ask('/api/reset', { body: {} });
  const later = (await asha.ask('/api/state')).state;
  assert.deepEqual([later.networkId, later.busy, later.speed], [hers.networkId, true, 'normal']);
  const file = (await ravi.ask('/api/export')).state;
  assert.notEqual(file.ownNetworkId, hers.networkId);
  assert.equal(desks.length, 2, 'a second tab, or a second request, opens no new desk');
});

test('the ticket to a desk is random, secret from scripts, and never one a visitor made up', async (t) => {
  const { desks, get, visitor } = await online(t);
  const first = await get('/api/state');
  assert.match(first.cookie, /^__Host-triveni=[\w-]{36}; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
  assert.doesNotMatch(first.text, new RegExp(first.cookie.slice(15, 51)), 'the page never sees it either');
  const known = await visitor();
  assert.equal((await known.ask('/api/state')).cookie, undefined, 'a known visitor keeps the same one');
  assert.equal((await get('/api/state', { cookie: `other=1; ${known.cookie}` })).cookie, undefined, 'also among other cookies');
  for (const made of ['1', 'a'.repeat(36), '']) {
    const opened = desks.length;
    const { cookie } = await get('/api/state', { cookie: `__Host-triveni=${made}` });
    assert.equal(desks.length, opened + 1);
    assert.doesNotMatch(cookie, new RegExp(`=${made};`));
  }
});

test('only the page at the public address may use a desk', async (t) => {
  const { desks, get } = await online(t);
  const refused = [
    { host: 'evil.example' }, { host: 'localhost' }, { host: `${HOST}:80` }, { host: `x.${HOST}` },
    { origin: 'https://evil.example' }, { origin: `http://${HOST}` }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' },
  ];
  for (const headers of refused) {
    for (const body of [undefined, {}]) {
      const answer = await get(body ? '/api/stop' : '/api/state', { ...headers, body });
      assert.deepEqual([answer.status, answer.cookie], [403, undefined], JSON.stringify(headers));
    }
  }
  assert.equal(desks.length, 0, 'and none of them costs a desk');
  for (const headers of [{}, { origin: `https://${HOST}`, 'sec-fetch-site': 'same-origin' }]) assert.equal((await get('/api/stop', { ...headers, body: {} })).status, 200);
});

test('a desk nobody uses any more goes, and its run stops', async (t) => {
  let now = 0;
  const { desks, visitor } = await online(t, { idle: 1000, now: () => now });
  const gone = await visitor();
  await gone.ask('/api/job', { body: job });
  now = 600;
  const here = await visitor();
  await here.ask('/api/job', { body: job });
  now = 1100;
  await here.ask('/api/state');
  assert.deepEqual(desks.map((d) => d.busy), [false, true], 'only the one that was left alone');
  now = 1700;
  await here.ask('/api/state'); // last used 600 before, so it stays
  assert.equal(desks[1].busy, true);
  const back = await gone.ask('/api/state');
  assert.deepEqual([back.state.job, desks.length], [null, 3], 'whoever comes back starts afresh');
  assert.ok(back.cookie);
});

test('there is a limit to the number of desks, and the one used longest ago makes room', async (t) => {
  const { desks, visitor } = await online(t, { most: 2 });
  const [first, second] = [await visitor(), await visitor()];
  for (const one of [second, first]) await one.ask('/api/job', { body: job });
  await visitor();
  assert.deepEqual(desks.map((d) => d.busy), [true, false, false], 'the second was used longest ago');
  assert.equal((await first.ask('/api/state')).cookie, undefined);
});

test('the health check answers any host and costs nothing', async (t) => {
  const { desks, get } = await online(t);
  for (const host of [HOST, '10.0.0.1:10000']) {
    const { status, text, cookie } = await get('/health', { host });
    assert.deepEqual([status, text, cookie], [200, 'ok', undefined]);
  }
  assert.equal(desks.length, 0);
});

/** Starts the real server in a process of its own, as npm start does. */
async function start(t, env) {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise((done) => probe.close(done));
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/index.js', import.meta.url))], { env: { ...process.env, RENDER_EXTERNAL_HOSTNAME: '', PORT: String(port), ...env } });
  t.after(() => server.kill('SIGKILL'));
  const [line] = await once(server.stdout.setEncoding('utf8'), 'data');
  return { server, port, line: line.trim() };
}
/** An address of this computer that other computers use, where it has one. */
const outside = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address;

test('on Render the server is open to the public, and ends at once when it is asked to', async (t) => {
  const { server, port, line } = await start(t, { RENDER_EXTERNAL_HOSTNAME: HOST });
  assert.equal(line, `Triveni is running at https://${HOST}`);
  if (outside) assert.equal((await ask(port, '/health', { address: outside })).status, 200);
  const { cookie } = await ask(port, '/api/state');
  assert.equal((await ask(port, '/api/job', { cookie: cookie.split(';')[0], body: job })).state.busy, true);
  const asked = Date.now();
  server.kill('SIGTERM');
  const [code] = await once(server, 'exit');
  assert.equal(code, 0);
  assert.ok(Date.now() - asked < 5000, 'with a run in the middle, which would take half a minute');
});

test('anywhere else nothing changes: this computer only, one desk for all tabs, no cookie', async (t) => {
  const { port, line } = await start(t, {});
  const host = `localhost:${port}`;
  assert.equal(line, `Triveni is running at http://${host}`);
  if (outside) await assert.rejects(ask(port, '/api/state', { address: outside, host }), { code: 'ECONNREFUSED' });
  const [one, two] = [await ask(port, '/api/state', { host }), await ask(port, '/api/state', { host })];
  assert.deepEqual([one.cookie, one.state.networkId], [undefined, two.state.networkId]);
  assert.equal((await ask(port, '/api/state')).status, 403, 'the public address means nothing here');
  assert.equal((await ask(port, '/health', { host })).status, 404);
});
