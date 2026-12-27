// Browser checks on the real app, using the Chrome or Edge already installed.
// Run "npm run build" first, then "npm run test:browser".
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { Desk } from '../server/desk.js';
import { createApp } from '../server/app.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const FAST = 15;
const SLOW = 250; // leaves time to press Stop in the middle

let app;
let base;
let browser;
const desk = new Desk({ pace: FAST });

before(async () => {
  assert.ok(existsSync(`${dist}index.html`), 'Run "npm run build" first');
  app = createApp({ desk, distFolder: dist }).listen(0, '127.0.0.1');
  await once(app, 'listening');
  base = `http://127.0.0.1:${app.address().port}`;
  browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
});
after(async () => {
  await browser?.close();
  app?.close();
  app?.closeAllConnections();
});

/** A separate visitor each time, so tabs share only what the server shares. */
async function open(t, { width = 1440, height = 900, url = base } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.problems = [];
  page.on('console', (m) => m.type() === 'error' && page.problems.push(m.text()));
  page.on('pageerror', (e) => page.problems.push(String(e)));
  await page.goto(url);
  await page.locator('.verdict').waitFor();
  return page;
}
const fresh = (t, options, pace = FAST) => {
  desk.pace = pace;
  desk.reset();
  return open(t, options);
};

const button = (page, name) => page.getByRole('button', { name, exact: true });
const saying = (page, text) => page.getByText(text).first().waitFor();
const delivered = (page) => page.getByLabel('Delivered');
const verdict = (page) => page.locator('.verdict').innerText();
const changed = (page) => page.locator('.verdict .notice').count();
const idle = (page) => button(page, 'Start job').waitFor();
const run = async (page) => {
  await button(page, 'Start job').click();
  await button(page, 'Running…').waitFor();
  await idle(page);
};

test('a result stays with the records it used, after edits, reloads and in a second tab', async (t) => {
  const page = await fresh(t);
  await run(page);
  assert.match(await verdict(page), /₹5,600[^]*₹2,400[^]*JOB-1 used[^]*8 delivered \(GR-104\)/);

  await delivered(page).fill('9');
  assert.match(await verdict(page), /₹5,600[^]*8 delivered[^]*have changed since JOB-1/);
  await run(page);
  assert.match(await verdict(page), /₹6,400[^]*₹1,600[^]*JOB-2 used[^]*9 delivered/);
  assert.equal(await changed(page), 0);

  await page.reload();
  await page.locator('.verdict').waitFor();
  const second = await open(t);
  for (const tab of [page, second]) {
    assert.equal(await delivered(tab).inputValue(), '9');
    assert.match(await verdict(tab), /₹6,400[^]*9 delivered/);
    assert.equal(await changed(tab), 0);
  }

  await second.getByLabel('What should the agents check?').fill('Verify the INV-104 amount against the delivery');
  assert.equal(await changed(second), 1, 'a different request is a change too');
  assert.equal(await changed(page), 0);
  assert.deepEqual([...page.problems, ...second.problems], []);

  await second.route('**/api/job', (route) => route.abort());
  await button(second, 'Start job').click();
  await second.getByRole('alert').waitFor();
  assert.match(await verdict(second), /₹6,400[^]*have changed since JOB-2/, 'a failed start does not relabel the old result');
});

test('stopping a rerun removes the earlier pass from the page and the download', async (t) => {
  const page = await fresh(t);
  await button(page, 'Run bad work').click();
  await saying(page, 'Attack contained, 8 of 8 checks passed');
  desk.pace = SLOW;
  await button(page, 'Run bad work').click();
  await button(page, 'Stop').click();
  await saying(page, 'Stopped before it finished');
  assert.equal(await page.getByText('Attack contained').count(), 0);

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Export evidence' }).click()]);
  const file = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.deepEqual(file.attempts.map((a) => [a.id, a.status, a.report]), [['bad-work', 'stopped', null]]);
  assert.equal(file.networks[0].jobs[0].state, 'stopped');
  assert.deepEqual(page.problems, []);
});

test('all three attacks run from the page, and Trust Replay changes nothing', async (t) => {
  const page = await fresh(t);
  for (const [name, checks] of [['Run impersonation', 5], ['Run fake reviews', 4], ['Run bad work', 8]]) {
    await button(page, name).click();
    await saying(page, `Attack contained, ${checks} of ${checks} checks passed`);
  }
  const before = await page.locator('.events li').count();
  await button(page, 'Before failure').click();
  await saying(page, 'Swift would get the job.');
  await button(page, 'After verification').click();
  await saying(page, 'Dock would get the job.');
  assert.equal(await page.locator('.events li').count(), before);
});

test('fake reviews can be stopped too', async (t) => {
  const page = await fresh(t, {}, SLOW);
  await button(page, 'Run fake reviews').click();
  await page.locator('.events li').first().waitFor();
  await button(page, 'Stop').click();
  await saying(page, 'Stopped before it finished');
  const events = await page.locator('.events li').count();
  await page.waitForTimeout(SLOW * 6);
  assert.equal(await page.locator('.events li').count(), events);
  await idle(page);
});

test('progress and Stop appear as soon as something starts', async (t) => {
  const page = await fresh(t, {}, SLOW);
  for (const wait of [0, 300, 600, 900]) {
    await page.waitForTimeout(wait); // different moments between two idle checks
    await button(page, 'Start job').click();
    await page.locator('.events li').nth(1).waitFor({ timeout: 800 }); // the first arrives with the click, the second shows live progress
    await button(page, 'Stop').click({ timeout: 800 });
    await saying(page, 'Stopped by a person');
    await button(page, 'Reset demo').click();
    await saying(page, 'No events yet');
  }
});

test('step mode waits at every handover, Stop never moves, and Reset restores the defaults', async (t) => {
  const page = await fresh(t, { width: 390, height: 844 });
  await page.getByLabel('What should the agents check?').fill('Verify the INV-104 amount against the delivery');
  await page.getByLabel('Pause before each handover').check();
  await button(page, 'Start job').click();
  const stop = button(page, 'Stop');
  for (const message of ['give the receiving check to Dock', 'claim 7 usable units', 'wants Proof to review', 'return its verdict']) {
    await saying(page, new RegExp(message));
    const place = await stop.boundingBox();
    desk.pace = SLOW;
    await button(page, 'Let it proceed').click();
    if (await stop.isVisible()) assert.equal((await stop.boundingBox()).x, place.x);
  }
  await saying(page, 'eligible for payment');

  await button(page, 'Reset demo').click();
  await saying(page, '₹8,000 billed. Is it right?');
  assert.equal(await page.getByLabel('Pause before each handover').isChecked(), false);
  assert.match(await page.getByLabel('What should the agents check?').inputValue(), /^Check invoice INV-104/);
});

test('an inexact price is pointed out and never approved', async (t) => {
  const page = await fresh(t);
  await page.getByLabel('Unit price').first().fill('800.001');
  await saying(page, 'up to two decimals');
  await run(page);
  assert.match(await verdict(page), /Needs review[^]*unit price[^]*No amount has been approved/);
});

test('very long text never pushes the page sideways', async (t) => {
  for (const width of [320, 390, 768, 1024, 1440]) {
    const page = await fresh(t, { width, height: 844 });
    await page.getByLabel('What should the agents check?').fill('x'.repeat(300));
    await run(page);
    await saying(page, 'More detail needed');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px`);
  }
});

test('agents open from the keyboard, and their names match what is on screen', async (t) => {
  const page = await fresh(t);
  await run(page);
  const dock = page.getByRole('button', { name: 'Dock 75 Chosen' });
  await dock.focus();
  await page.keyboard.press('Enter');
  await saying(page, 'Harbour Works');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
});

test('losing the server is announced, and the page recovers by itself', async (t) => {
  const page = await fresh(t);
  await page.context().setOffline(true);
  await saying(page, 'The local server is not answering');
  await page.context().setOffline(false);
  await page.getByRole('alert').waitFor({ state: 'detached' });
});

test('npm run dev serves the app from source, without console errors', async (t) => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();

  const server = spawn(process.execPath, ['server/index.js', '--dev'], { cwd: root, env: { ...process.env, PORT: port } });
  t.after(() => server.kill());
  await once(server.stdout, 'data');
  const page = await open(t, { url: `http://localhost:${port}` });
  await button(page, 'Start job').click();
  await saying(page, 'eligible for payment');
  assert.deepEqual(page.problems, []);
});
