// Browser checks on the real app, using the Chrome or Edge already installed.
// Run "npm run build" first, then "npm run test:browser".
// CPU_SLOWDOWN=8 runs the same checks on an eight times slower page.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { Desk } from '../server/desk.js';
import { createApp } from '../server/app.js';
import { SAMPLE_INPUTS, SAMPLE_REQUEST } from '../engine/case.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const slowdown = Number(process.env.CPU_SLOWDOWN) || 1;
const PATIENCE = 20_000;
const FAST = 5;
const SLOW = 400; // leaves time to press Stop in the middle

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
async function open(t, { width = 1440, height = 900, url = base, clock = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(PATIENCE);
  if (slowdown > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slowdown });
  page.problems = [];
  page.on('console', (m) => m.type() === 'error' && page.problems.push(m.text()));
  page.on('pageerror', (e) => page.problems.push(String(e)));
  if (clock) await page.clock.install(); // before the page loads, so every timer can be frozen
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
const request = (page) => page.getByLabel('What should the agents check?');
const delivered = (page) => page.getByLabel('Delivered');
const verdict = (page) => page.locator('.verdict').innerText();
const changed = (page) => page.locator('.verdict .notice').count();
const focused = (page) => page.evaluate(() => document.activeElement.textContent.trim());
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function until(ready, what) {
  for (const deadline = Date.now() + PATIENCE; Date.now() < deadline; await sleep(5)) if (ready()) return;
  throw new Error(`The desk never reached: ${what}`);
}
/** Waits for the server to finish, then for this page to show exactly that state. */
async function settled(page) {
  await until(() => !desk.busy, 'idle');
  await page.locator(`main[data-seen="${desk.network.id}:${desk.network.events.length}"]`).waitFor();
  await button(page, 'Start job').waitFor();
}
/** Presses a button and waits for the server's answer, not for a passing label. */
const press = (page, name) => Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), button(page, name).click()]);
const run = async (page, name = 'Start job') => {
  await press(page, name);
  await settled(page);
};
const holdAt = async (page, message, words) => {
  await until(() => desk.network.job?.pending?.message === message, message);
  await saying(page, words);
};
const finishJob = async (inputs = {}) => {
  desk.startJob({ request: SAMPLE_REQUEST, inputs: { ...SAMPLE_INPUTS, ...inputs } });
  await desk.network.job.done;
};

test('a result stays with the records it used, after edits, reloads and in a second tab', async (t) => {
  const page = await fresh(t);
  await run(page);
  assert.match(await verdict(page), /₹5,600[^]*₹2,400[^]*JOB-1 used[^]*8 delivered \(GR-104\)/);

  await delivered(page).fill('9');
  assert.match(await verdict(page), /₹5,600[^]*8 delivered[^]*have changed since JOB-1/);
  await run(page, 'Check the changed case');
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
  await request(second).fill('Verify the INV-104 amount against the delivery');
  assert.equal(await changed(second), 1, 'a different request is a change too');
  assert.equal(await changed(page), 0);
  assert.deepEqual([...page.problems, ...second.problems], []);
});

test('the chart keeps true proportions, and the longest amount fits at every width', async (t) => {
  const shares = (page) => page.evaluate(() => {
    const widths = {};
    for (const piece of document.querySelectorAll('.strip i')) widths[piece.className] = (widths[piece.className] ?? 0) + piece.getBoundingClientRect().width;
    const total = Object.values(widths).reduce((a, b) => a + b);
    return Object.values(widths).map((width) => Math.round((width / total) * 100));
  });
  const page = await fresh(t, { width: 390 });
  await finishJob();
  await settled(page);
  assert.deepEqual(await shares(page), [70, 10, 20]);
  await finishJob({ orderedUnits: 100, billedUnits: 100, deliveredUnits: 99 });
  await settled(page);
  assert.deepEqual(await shares(page), [98, 1, 1]);

  await finishJob({ orderedUnits: 100_000, billedUnits: 100_000, deliveredUnits: 99_999, orderPricePaise: 99_999_999, invoicePricePaise: 99_999_999 });
  await settled(page);
  for (const width of [320, 360, 390, 760, 761, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const cut = await page.evaluate(() => [...document.querySelectorAll('.amounts strong')].filter((amount) => {
      const text = document.createRange();
      text.selectNodeContents(amount);
      return text.getBoundingClientRect().right > document.querySelector('.verdict').getBoundingClientRect().right;
    }).length);
    assert.deepEqual([await noSideways(page), cut], [true, 0], `${width}px`);
  }
});

test('agent names stay readable: a drawing when it fits, rows of buttons when it does not', async (t) => {
  const page = await fresh(t);
  await run(page);
  for (const [width, drawn] of [[390, false], [761, false], [768, false], [1024, false], [1280, true], [1440, true]]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.locator('.map svg').isVisible(), drawn, `${width}px`);
    assert.equal(await page.getByRole('button', { name: /^Dock/ }).first().isVisible(), true);
    if (drawn) assert.ok(await page.evaluate(() => 12.5 * document.querySelector('.node .note').getScreenCTM().a) >= 12, `${width}px text`);
  }
});

test('all three attacks run from the first screen, and the change of winner is spelled out', async (t) => {
  const page = await fresh(t);
  for (const [name, checks] of [['Impersonation', 5], ['Fake reviews', 4], ['Bad work', 8]]) {
    assert.ok((await button(page, name).boundingBox()).y < 300, `${name} is in sight without scrolling`);
    await run(page, name);
    await saying(page, `Contained, ${checks} of ${checks} checks`);
  }
  await page.getByRole('button', { name: 'Swift 60 ₹8,000 rejected −20' }).waitFor();
  await page.getByRole('button', { name: 'Dock 75 Took over +5' }).waitFor();
  await page.getByRole('link', { name: 'Compare Swift and Dock' }).click();
  const moments = await page.locator('.moment h3').allInnerTexts();
  assert.deepEqual(moments, ['Swift leads at 80', 'Dock leads at 70'], 'both moments are on screen together');
  assert.equal(await page.locator('.reports details').count(), 3, 'earlier reports stay available');
  assert.deepEqual(page.problems, []);
});

test('stopping a rerun removes the earlier pass from the page and the download', async (t) => {
  const page = await fresh(t);
  await run(page, 'Bad work');
  await saying(page, 'Contained, 8 of 8 checks');
  desk.pace = SLOW;
  await press(page, 'Bad work');
  await press(page, 'Stop');
  await settled(page);
  await saying(page, 'Stopped before it finished');
  assert.equal(await page.getByText('Contained').count(), 0);

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Export evidence' }).click()]);
  const file = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.deepEqual(file.attempts.map((a) => [a.id, a.status, a.report]), [['bad-work', 'stopped', null]]);
  assert.equal(file.networks[0].jobs[0].state, 'stopped');
});

test('fake reviews can be stopped too', async (t) => {
  const page = await fresh(t, {}, SLOW);
  await press(page, 'Fake reviews');
  await until(() => desk.network.events.length > 0, 'the first rating');
  await press(page, 'Stop');
  await settled(page);
  const events = desk.network.events.length;
  await sleep(SLOW * 5);
  assert.equal(desk.network.events.length, events);
  await saying(page, 'Stopped before it finished');
});

test('progress is fetched at once when something starts, not at the next idle check', async (t) => {
  const page = await fresh(t, { clock: true });
  await page.clock.pauseAt(Date.now() + 60_000); // no timer fires from here on
  await sleep(300 * slowdown); // let a check that is already under way finish
  const next = page.waitForRequest((r) => r.url().includes('/api/state'));
  await press(page, 'Start job');
  await next;
});

test('step mode by keyboard: focus finds the prompt, Proceed is next, and nothing hides behind the bar', async (t) => {
  const page = await fresh(t, { width: 390, height: 844 });
  await page.getByLabel('Pause before each handover').check();
  await request(page).focus();
  await page.keyboard.press('Enter');
  await holdAt(page, 'assign', 'give the receiving check to Dock');
  await page.waitForFunction(() => document.activeElement.textContent.startsWith('Waiting for you'));
  await page.keyboard.press('Tab');
  assert.equal(await focused(page), 'Let it proceed');
  await page.keyboard.press('Tab');
  assert.equal(await focused(page), 'Stop');
  await page.setViewportSize({ width: 390, height: 560 }); // a phone zoomed in: controls would start out under the bar
  await page.evaluate(() => scrollTo(0, 0));
  for (const key of [...Array(25).fill('Tab'), ...Array(25).fill('Shift+Tab')]) {
    await page.keyboard.press(key);
    const hidden = await page.evaluate(() => {
      const element = document.activeElement;
      if (element === document.body || element.closest('.bar')) return null;
      const { top, bottom } = element.getBoundingClientRect();
      return bottom > document.querySelector('.bar').getBoundingClientRect().top || top < 0 ? element.textContent : null;
    });
    assert.equal(hidden, null);
  }

  // Approve by keyboard, then stop from inside a profile.
  await button(page, 'Let it proceed').focus();
  await page.keyboard.press('Enter');
  await holdAt(page, 'claim', 'claim 7 usable units');
  await page.waitForFunction(() => document.activeElement.textContent.startsWith('Waiting for you'));
  await page.getByRole('button', { name: /^Dock/ }).first().click();
  const profile = page.getByRole('dialog');
  await profile.waitFor();
  assert.equal(await focused(page), 'Close', 'a second Enter must not stop the job');
  await profile.getByRole('button', { name: 'Stop', exact: true }).click();
  await until(() => desk.network.job.state === 'stopped', 'stopped');
  await page.keyboard.press('Escape');
  await profile.waitFor({ state: 'detached' });
});

test('every handover waits, Stop never moves, and Reset restores the defaults', async (t) => {
  const page = await fresh(t, { width: 390, height: 844 });
  await request(page).fill('Verify the INV-104 amount against the delivery');
  await page.getByLabel('Pause before each handover').check();
  await press(page, 'Start job');
  const places = new Set();
  const steps = [['assign', 'give the receiving check to Dock'], ['claim', 'claim 7 usable units'], ['review_request', 'wants Proof to review'], ['verdict', 'return its verdict']];
  for (const [message, words] of steps) {
    await holdAt(page, message, words);
    const { x, width } = await button(page, 'Stop').boundingBox();
    places.add(`${x} ${width}`);
    await press(page, 'Let it proceed');
  }
  await settled(page);
  await saying(page, 'eligible for payment');

  desk.pace = SLOW;
  await press(page, 'Reset demo');
  await saying(page, '₹8,000 billed. Is it right?');
  assert.equal(await page.getByLabel('Pause before each handover').isChecked(), false);
  assert.equal(await request(page).inputValue(), SAMPLE_REQUEST);

  await press(page, 'Start job');
  const { x, width } = await button(page, 'Stop').boundingBox(); // running, with no Proceed beside it
  places.add(`${x} ${width}`);
  await press(page, 'Stop');
  assert.equal(places.size, 1, 'a double tap on Proceed can never land on Stop');
});

test('a failed action is announced in sight, keeps the old result, and clears on the next success', async (t) => {
  const page = await fresh(t, { width: 390, height: 844 });
  await run(page);
  await page.locator('summary', { hasText: 'Edit the 4 records' }).click();
  await delivered(page).fill('9');
  await page.route('**/api/job', (route) => route.abort());
  await button(page, 'Check the changed case').click();
  const alert = page.getByRole('alert');
  await alert.waitFor();
  const { y, height } = await alert.boundingBox();
  assert.ok(y >= 0 && y + height <= 844, 'visible without scrolling');
  assert.match(await verdict(page), /₹5,600[^]*8 delivered[^]*have changed since JOB-1/);
  await page.unroute('**/api/job');
  await run(page, 'Check the changed case');
  assert.equal(await alert.count(), 0);

  await page.context().setOffline(true);
  await saying(page, 'The local server is not answering');
  await page.context().setOffline(false);
  await alert.waitFor({ state: 'detached' });
});

test('an inexact price is pointed out and never approved', async (t) => {
  const page = await fresh(t);
  await page.getByLabel('Unit price').first().fill('800.001');
  await saying(page, 'Up to two decimals');
  await run(page);
  assert.match(await verdict(page), /Needs review[^]*unit price[^]*No amount has been approved/);
});

test('very long text never pushes the page sideways', async (t) => {
  const page = await fresh(t);
  await request(page).fill('x'.repeat(300));
  await run(page);
  await saying(page, 'More detail needed');
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await noSideways(page), `${width}px`);
  }
});

test('events are grouped by job, newest first, and every one can be reached', async (t) => {
  const page = await fresh(t);
  await run(page);
  await delivered(page).fill('9');
  await run(page);
  const shown = () => page.locator('.events li:visible').count();
  assert.equal(await shown(), 8);
  await button(page, 'Show all 21 events').click();
  await page.locator('.events summary', { hasText: 'JOB-1' }).click();
  assert.equal(await shown(), desk.network.events.length);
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
