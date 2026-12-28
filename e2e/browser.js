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
const PATIENCE = 30_000;
// The tempo of a run: at 1 people can read every line.
const FAST = 0.005;
const SLOW = 0.25; // leaves time to press Stop in the middle
const MOMENT = 250; // about how long one event is shown at the slow one, in milliseconds
const PHONE = { width: 390, height: 844 };

let app;
let base;
let browser;
const desk = new Desk({ tempo: FAST });

before(async () => {
  assert.ok(existsSync(`${dist}index.html`), 'Run "npm run build" first');
  app = createApp({ desk, distFolder: dist }).listen(0, '127.0.0.1');
  await once(app, 'listening');
  base = `http://127.0.0.1:${app.address().port}`;
  // Draws 3D without a graphics card, as on the machines that run these checks.
  const options = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
  browser = await chromium.launch({ channel: 'chrome', ...options }).catch(() => chromium.launch({ channel: 'msedge', ...options }));
});
after(async () => {
  desk.reset(); // a failed check may leave a run waiting
  await browser?.close();
  app?.close();
  app?.closeAllConnections();
});

/**
 * A separate visitor each time, so tabs share only what the server shares. `team` is
 * how the characters are shown: 'still' poses, 'moving', or 'none' without WebGL. It opens
 * the workspace, unless another place is named.
 */
async function open(t, { width = 1440, height = 900, url = base, hash = '#workspace', clock = false, without = null, slow = null, team = 'none', before = null } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: team === 'still' ? 'reduce' : 'no-preference' });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(PATIENCE);
  if (slowdown > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slowdown });
  page.problems = [];
  page.on('console', (m) => m.type() === 'error' && page.problems.push(m.text()));
  page.on('pageerror', (e) => page.problems.push(String(e)));
  before?.(page);
  if (team === 'none') await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  if (clock) await page.clock.install(); // before the page loads, so every timer can be frozen
  if (without) await page.route(without, (route) => route.abort());
  if (slow) await page.route(slow[0], async (route) => { await slow[1]; await route.continue(); });
  await page.goto(url + hash);
  await page.locator(hash === '#workspace' ? '.stage-title h2' : 'main > section:visible').first().waitFor();
  return page;
}
const fresh = (t, options, tempo = FAST) => {
  desk.tempo = tempo;
  desk.speed = 'normal';
  desk.reset();
  return open(t, options);
};

const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const link = (page, name) => page.getByRole('link', { name, exact: true });
const saying = (page, text) => page.getByText(text).filter({ visible: true }).first().waitFor();
const request = (page) => page.getByLabel('Ask Disha');
const field = (page, name) => page.getByRole('textbox', { name });
const result = (page) => page.locator('.result').innerText();
const headline = (page) => page.locator('.stage-title h2').innerText();
const changed = (page) => page.locator('.result .held.strip').count();
const caption = (page, name) => page.locator('.caption', { hasText: name });
const picture = (page, id) => page.locator(`.figure[data-figure='${id}']`);
const bubble = (page) => page.locator('.bubble').innerText();
const focused = (page) => page.evaluate(() => document.activeElement.textContent.trim());
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const scenario = { impersonation: /^Impersonation/, reviews: /^Fake reviews/, 'bad-work': /^Bad work/ };

async function until(ready, what) {
  for (const deadline = Date.now() + PATIENCE; Date.now() < deadline; await sleep(5)) if (ready()) return;
  throw new Error(`The desk never reached: ${what}`);
}
/** Waits for the server to finish, then for this page to show exactly that state. */
async function settled(page) {
  await until(() => !desk.busy, 'idle');
  await page.locator(`main[data-seen="${desk.network.id}:${desk.network.events.length}"]`).waitFor();
  await button(page, 'Start check').waitFor();
}
/** Presses a button and waits for the server's answer, not for a passing label. */
const press = (page, name) => Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), button(page, name).click()]);
const run = async (page, name = 'Start check') => {
  await press(page, name);
  await settled(page);
};
/** Waits until the run is held at a handover, after approving the ones named before it. */
const holdAt = async (page, message, words, approvals = []) => {
  for (const approval of approvals) await press(page, approval);
  await until(() => desk.network.job?.pending?.message === message, message);
  await saying(page, words);
};
/** Changes counts in the drawer, which stays open. */
const edit = async (page, name, value) => {
  if (!await page.getByRole('dialog').count()) await button(page, '4 source records').click();
  await field(page, name).fill(value);
};
/** A new window size moves the team a moment later. Waits until no name has moved for five frames. */
const calm = (page) => page.evaluate(() => new Promise((done) => {
  let last;
  let same = 0;
  const look = () => {
    const now = [...document.querySelectorAll('.caption')].map((caption) => caption.style.transform).join();
    same = now === last ? same + 1 : 0;
    last = now;
    if (same < 5) requestAnimationFrame(look);
    else done();
  };
  look();
}));
/** Opens a tab and waits until it is the one on screen. */
const goTo = async (page, tab) => {
  await link(page, tab).click();
  await page.locator('nav [aria-current]', { hasText: tab }).waitFor();
};
const finishJob = async (inputs = {}) => {
  desk.startJob({ request: SAMPLE_REQUEST, inputs: { ...SAMPLE_INPUTS, ...inputs } });
  await desk.network.job.done;
};

test('a result stays with the records it used, after edits, reloads and in a second tab', async (t) => {
  const page = await fresh(t);
  await run(page);
  assert.match(await result(page), /₹5,600[^]*₹2,400[^]*JOB-1 read[^]*8 delivered \(GR-104\)/);

  await edit(page, 'Delivered units', '9');
  assert.match(await result(page), /₹5,600[^]*8 delivered[^]*have changed since JOB-1/);
  await run(page, 'Check this case');
  assert.match(await result(page), /₹6,400[^]*₹1,600[^]*JOB-2 read[^]*9 delivered/);
  assert.equal(await changed(page), 0);

  await page.reload();
  await page.locator('.result').waitFor();
  const second = await open(t);
  for (const tab of [page, second]) {
    assert.match(await result(tab), /₹6,400[^]*9 delivered/);
    assert.equal(await changed(tab), 0);
    await button(tab, '4 source records').click();
    assert.equal(await field(tab, 'Delivered units').inputValue(), '9');
    await button(tab, 'Close').click();
  }
  await request(second).fill('Verify the INV-104 amount against the delivery');
  assert.equal(await changed(second), 1, 'a different request is a change too');
  assert.equal(await changed(page), 0);
  assert.deepEqual([...page.problems, ...second.problems], []);
});

test('the chart keeps true proportions, and the longest amount fits at every width', async (t) => {
  const shares = (page) => page.evaluate(() => {
    const widths = {};
    for (const piece of document.querySelectorAll('.cells i')) widths[piece.className] = (widths[piece.className] ?? 0) + piece.getBoundingClientRect().width;
    const total = Object.values(widths).reduce((a, b) => a + b);
    return Object.values(widths).map((width) => Math.round((width / total) * 100));
  });
  const page = await fresh(t, PHONE);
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
    const cut = await page.evaluate(() => [...document.querySelectorAll('.amount strong')].filter((amount) => {
      const text = document.createRange();
      text.selectNodeContents(amount);
      return text.getBoundingClientRect().right > amount.parentElement.getBoundingClientRect().right + 1; // into the next column
    }).length);
    assert.deepEqual([await noSideways(page), cut], [true, 0], `${width}px`);
  }
});

test('names, scores and words stay readable, apart and inside the stage at every width', async (t) => {
  const page = await fresh(t, { team: 'still' });
  await run(page, scenario['bad-work']);
  await page.locator('.stage.live').waitFor();
  for (const [width, people] of [[320, 1], [390, 1], [768, 4], [1024, 4], [1366, 4], [1440, 4]]) {
    await page.setViewportSize({ width, height: width === 1366 ? 768 : 900 });
    const layout = async () => page.evaluate(() => {
      const stage = document.querySelector('.stage').getBoundingClientRect();
      const inside = (e) => { const r = e.getBoundingClientRect(); return r.left >= stage.left - 1 && r.right <= stage.right + 1 && r.top >= stage.top && r.bottom <= stage.bottom + 1; };
      const shown = [...document.querySelectorAll('.caption')].filter((e) => !e.hidden);
      const bubbles = [...document.querySelectorAll('.bubble')].filter((e) => !e.hidden);
      const lines = (e) => { const range = document.createRange(); range.selectNodeContents(e); return [...range.getClientRects()].filter((r) => r.width > 0); };
      const touching = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
      const apart = shown.every((one, k) => shown.slice(k + 1).every((other) => !lines(one).some((a) => lines(other).some((b) => touching(a, b)))));
      return { people: shown.length, apart, inside: [...shown, ...bubbles].every(inside), bubbles: bubbles.length, smallest: Math.min(...[...shown, ...bubbles].flatMap((e) => [e, ...e.querySelectorAll('*')]).map((e) => parseFloat(getComputedStyle(e).fontSize))) };
    });
    let seen;
    for (const deadline = Date.now() + PATIENCE; Date.now() < deadline; await sleep(50)) {
      seen = await layout();
      if (seen.people === people && seen.apart && seen.inside && seen.bubbles === 1) break;
    }
    assert.deepEqual({ ...seen, smallest: seen.smallest >= 14 }, { people, apart: true, inside: true, bubbles: 1, smallest: true }, `${width}px`);
    assert.ok(await noSideways(page), `${width}px`);
  }
});

test('no line ever covers a face, on a tablet or a laptop', async (t) => {
  for (const id of ['bad-work', 'impersonation']) {
    const page = await fresh(t, { clock: true });
    await run(page, scenario[id]);
    await page.clock.pauseAt(Date.now() + 60_000);
    for (const [width, height] of [[768, 1024], [1024, 768], [1366, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await button(page, 'Replay').click();
      const seen = new Set();
      for (let waited = 0; waited < 90_000 && await button(page, 'End replay').count(); waited += 400) {
        const [line, covered] = await page.evaluate(() => {
          const bubble = document.querySelector('.bubble');
          if (!bubble || bubble.hidden) return ['', []];
          const words = bubble.getBoundingClientRect();
          const faces = [...document.querySelectorAll('.figure')].filter((figure) => {
            const { left, right, bottom, height: tall } = figure.getBoundingClientRect();
            const unit = tall / 1.828; // a picture shows this much of the world
            const [top, chin] = [1.28, 1.02].map((up) => bottom - (up + 0.113) * unit);
            const middle = (left + right) / 2;
            const across = Math.min(words.right, middle + 0.15 * unit) - Math.max(words.left, middle - 0.15 * unit);
            const down = Math.min(words.bottom, chin) - Math.max(words.top, top);
            return across > 0.05 * unit && down > 0.05 * unit;
          });
          return [bubble.textContent, faces.map((figure) => figure.dataset.figure)];
        });
        if (line) seen.add(line);
        assert.deepEqual(covered, [], `${width}px: "${line}"`);
        await page.clock.runFor(400);
      }
      assert.ok(seen.size > 10, `${seen.size} lines`);
    }
    await page.context().close();
  }
});

test('the landing page opens first, shows the sample decision, and leads into the workspace', async (t) => {
  const page = await fresh(t, { hash: '' });
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), 'Three agents.\nOne verified\ndecision.');
  assert.match(await page.locator('#home .ticket').innerText(), /Invoice #104\s+Sample decision\s+Billed\s+₹8,000\s+Eligible\s+₹5,600\s+On hold\s+₹2,400/);
  assert.equal(await page.locator('.stage').count(), 0);
  await page.locator('#home').getByRole('button', { name: 'See the evidence' }).click();
  await page.locator('#home .ticket').getByText('8 units arrived').waitFor();

  await link(page, 'Try the demo').click();
  await saying(page, 'Ask Disha');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'workspace', 'the keyboard comes along');
  await run(page);
  assert.match(await result(page), /₹5,600/);
  await page.getByRole('link', { name: 'Triveni, about this project' }).click();
  await page.getByRole('heading', { level: 1, name: 'Three agents.' }).waitFor();
  await page.goBack();
  await saying(page, 'Everyone was honest this time.');
  assert.deepEqual(page.problems, []);
});

test('the three steps can be played or taken one by one, and no amount shows before Sakshi has checked', async (t) => {
  const page = await fresh(t, { hash: '', clock: true });
  const screen = page.locator('#how-it-works');
  const now = () => screen.locator('[aria-current=step] strong').innerText();
  assert.equal(await now(), 'Sakshi checks the records');
  await page.clock.pauseAt(Date.now() + 60_000);
  await link(page, 'Watch how it works').click();
  for (const [title, status, words] of [['Disha reads the bill', 'Being checked', '10 were ordered'], ['Daksh counts the delivery', 'Being checked', 'only 8 came'], ['Sakshi checks the records', 'Verified', '7 are usable']]) {
    assert.equal(await now(), title);
    assert.match(await screen.locator('.says').innerText(), new RegExp(words));
    const ticket = await screen.locator('.ticket').innerText();
    assert.match(ticket, new RegExp(status));
    assert.equal(/5,600|2,400/.test(ticket), status === 'Verified', title);
    await page.clock.runFor(2900);
  }
  await page.clock.runFor(9000);
  assert.equal(await now(), 'Sakshi checks the records', 'it stops at the end');
  await screen.getByRole('button', { name: 'Step back' }).click();
  assert.equal(await now(), 'Daksh counts the delivery');
  await page.clock.runFor(9000);
  assert.equal(await now(), 'Daksh counts the delivery', 'by hand, nothing moves on by itself');
  await screen.getByRole('button', { name: /^Disha reads/ }).click();
  assert.ok(await screen.getByRole('button', { name: 'Step back' }).isDisabled());
});

test('the team shows three agents or all nine, and each card leads to that agent or its test', async (t) => {
  const page = await fresh(t, { hash: '#team' });
  const cards = page.locator('#team .cards li');
  assert.equal(await cards.count(), 3);
  await page.getByRole('radio', { name: 'All agents' }).check({ force: true });
  assert.equal(await cards.count(), 9);
  await page.getByRole('link', { name: 'Open Samarth in the workspace' }).click();
  await page.getByRole('dialog').getByRole('heading', { name: 'Samarth' }).waitFor();
  await page.goBack();
  await page.getByRole('radio', { name: 'All agents' }).check({ force: true });
  await page.getByRole('link', { name: 'Try the test with Maya' }).click();
  await button(page, scenario.impersonation).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'scenarios');
  assert.equal(await page.getByRole('dialog').count(), 0);
});

test('the penalty slider on the landing page follows the same rule as the network', async (t) => {
  const page = await fresh(t, { hash: '#trust-replay' });
  const screen = page.locator('#trust-replay');
  const after = () => screen.locator('.side').last().innerText().then((text) => text.replace(/\s+/g, ' '));
  assert.equal(await after(), 'After the check Daksh leads Daksh 70 Dhruv 65 Tej 60');
  const slider = screen.getByRole('slider', { name: 'What if the penalty changed?' });
  await slider.fill('10');
  assert.equal(await after(), 'After the check Tej leads Tej 70 Daksh 70 Dhruv 65');
  await saying(page, 'Tej still wins');
  await slider.press('ArrowRight');
  assert.equal(await after(), 'After the check Daksh leads Daksh 70 Tej 69 Dhruv 65');
  await saying(page, 'The lead changes at 11 points.');
  await button(page, 'Replay decision').click();
  assert.match(await after(), /^Checking… Tej leads/);
  await saying(page, 'After the check');
  assert.deepEqual(desk.network.events, [], 'nothing was started');
});

test('the landing page fits every width, and the menu follows the page', async (t) => {
  const page = await fresh(t, { hash: '' });
  await page.getByRole('radio', { name: 'All agents' }).check({ force: true });
  for (const width of [320, 390, 620, 768, 1000, 1024, 1280, 1366, 1536, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await noSideways(page), `${width}px`);
  }
  for (const [id, label] of [['team', 'Meet the team'], ['trust-replay', 'Trust replay'], ['how-it-works', 'How it works']]) {
    await page.evaluate((target) => document.getElementById(target).scrollIntoView({ behavior: 'instant' }), id);
    await page.locator('.landing nav [aria-current]', { hasText: label }).waitFor();
  }
  // back and forth over the line between two screens, a few pixels at a time
  for (const [below, label] of [[10, 'How it works'], [-10, 'Meet the team'], [10, 'How it works'], [-10, 'Meet the team']]) {
    await page.evaluate((by) => scrollTo({ top: document.getElementById('team').offsetTop - innerHeight / 2 - by, behavior: 'instant' }), below);
    await page.locator('.landing nav [aria-current]', { hasText: label }).waitFor();
  }
});

test('the 3D team is really drawn, and drawn again when something happens', async (t) => {
  const page = await fresh(t, { width: 900, height: 700, team: 'still' }); // nothing moves by itself, so any computer can keep up
  await page.locator('.stage.live').waitFor();
  await page.addStyleTag({ content: '.stage > :not(canvas) { opacity: 0 }' }); // only what the 3D part draws
  const picture = async () => {
    await calm(page);
    return page.locator('.stage canvas').screenshot();
  };
  const first = await picture();
  assert.ok(first.length > 60_000, `the canvas shows more than its background: ${first.length} bytes`);
  await page.getByLabel('Pause before each handover').check();
  await press(page, 'Start check');
  await holdAt(page, 'review_request', 'wants Sakshi to review', ['Hand off to Daksh', 'Send claim to Disha']);
  assert.notDeepEqual(await picture(), first);
  assert.deepEqual(page.problems, []);
});

test('the moving team follows a whole test without errors', async (t) => {
  const page = await fresh(t, { width: 900, height: 700, team: 'moving' }, SLOW);
  await page.locator('.stage.live').waitFor();
  await run(page, scenario['bad-work']);
  for (const name of ['Disha', 'Tej', 'Daksh', 'Sakshi']) await caption(page, name).waitFor();
  assert.equal(await headline(page), 'Check complete');
  assert.deepEqual(page.problems, []);
});

test('the first three load first, the others follow, and until then a picture stands in their place', async (t) => {
  desk.tempo = SLOW;
  desk.reset();
  const asked = [];
  let release;
  const late = new Promise((resolve) => { release = resolve; });
  const page = await open(t, { width: 1000, height: 700, team: 'still', slow: [/\/(tej|samarth)-[^/]*\.glb/, late], before: (p) => p.on('request', (r) => r.url().endsWith('.glb') && asked.push(r.url().match(/(\w+)-[^/]*\.glb/)[1])) });
  await page.locator('.stage.live').waitFor();
  assert.deepEqual(asked.slice(0, 5).sort(), ['daksh', 'disha', 'moves', 'props', 'sakshi']);
  for (const id of ['samarth', 'dhruv', 'dhwani']) assert.ok(await picture(page, id).isVisible(), id);
  assert.ok(!asked.includes('tej'), 'a guest is not loaded before it is needed');
  await button(page, scenario['bad-work']).hover();
  await until(() => desk.busy || asked.includes('samarth'), 'somebody else on the way');

  await press(page, scenario['bad-work']);
  await until(() => desk.network.job.assignments.size > 0, 'the invoice handed to Tej');
  assert.ok(await picture(page, 'tej').isVisible(), 'the run does not wait for him');
  release();
  await picture(page, 'tej').waitFor({ state: 'detached' });
  assert.ok(await caption(page, 'Tej').isVisible());
  assert.equal(await page.locator('.stage.live').count(), 1);
  desk.stop();
  assert.equal(new Set(asked).size, asked.length, 'nobody is loaded twice');
  assert.deepEqual(page.problems, []);
});

test('a link straight to another page opens it, whatever the graphics can do', async (t) => {
  desk.reset();
  desk.startExercise({ id: 'reviews' });
  await until(() => !desk.busy, 'the test');
  const report = `#report-${desk.attempts.reviews.runId}`;
  for (const team of ['moving', 'still', 'none']) {
    for (const [hash, heading] of [['#evidence', 'What happened, in order'], ['#replay', 'Trust replay'], [report, 'Test reports']]) {
      const page = await open(t, { hash, team });
      const there = () => page.getByRole('heading', { name: heading, exact: true }).waitFor();
      await there();
      await page.reload();
      await there();
      await goTo(page, 'Workspace');
      assert.equal(await headline(page), 'All five ratings refused');
      if (team !== 'none') await page.locator('.stage.live').waitFor();
      await caption(page, 'Gappu').waitFor();
      assert.deepEqual(page.problems, [], `${hash}, ${team}`);
      await page.context().close();
    }
  }
});

test('if the 3D part breaks in the middle, still pictures take over and the check goes on', async (t) => {
  const page = await fresh(t, { team: 'still' });
  await page.locator('.stage.live').waitFor();
  await page.evaluate(() => Object.defineProperty(document, 'hidden', { get() { throw new Error('a graphics fault'); } })); // only the 3D part asks for this
  await run(page);
  await page.locator('.stage.pictures').waitFor();
  assert.ok(await picture(page, 'daksh').isVisible());
  assert.match(await result(page), /₹5,600/);

  const offline = await open(t, { team: 'still', without: '**/*.glb' });
  await offline.locator('.stage.pictures').waitFor();
  assert.equal(await headline(offline), 'Check complete');
});

test('without WebGL, still pictures, names and words are all there', async (t) => {
  const page = await fresh(t, { team: 'none' });
  await run(page);
  for (const id of ['disha', 'daksh', 'sakshi']) {
    assert.ok(await picture(page, id).isVisible(), id);
    assert.ok(await picture(page, id).evaluate((img) => img.complete && img.naturalWidth > 0), id);
  }
  assert.match(await bubble(page), /₹5,600 दे सकते हैं[^]*We can pay ₹5,600/);
  assert.equal(await page.locator('.stage.live').count(), 0);
});

test('all three test scenarios run from the first screen, and the change of winner is spelled out', async (t) => {
  const page = await fresh(t);
  for (const [id, checks] of [['impersonation', 5], ['reviews', 4], ['bad-work', 8]]) {
    const { y, height } = await button(page, scenario[id]).boundingBox();
    if (id === 'impersonation') assert.ok(y + height <= 900, 'in sight without scrolling');
    await run(page, scenario[id]);
    await saying(page, `Contained, ${checks} of ${checks} checks`);
  }
  assert.match(await caption(page, 'Tej').innerText(), /तेज[^]*Trust 60[^]*−20[^]*₹8,000 rejected/);
  assert.match(await caption(page, 'Daksh').innerText(), /दक्ष[^]*Trust 75[^]*\+5[^]*Took over/);
  await link(page, 'Compare Tej and Daksh').click();
  await saying(page, 'Daksh leads at 70');
  assert.deepEqual(await page.locator('.moment h3').allInnerTexts(), ['Tej leads at 80', 'Daksh leads at 70'], 'both moments are on screen together');
  await goTo(page, 'Evidence');
  assert.equal(await page.locator('.reports details').count(), 3, 'earlier reports stay available');
  assert.deepEqual(page.problems, []);
});

test('on a phone, a scenario started from further down brings the team into view, one person at a time', async (t) => {
  const page = await fresh(t, PHONE, SLOW);
  await button(page, scenario['bad-work']).scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(() => document.querySelector('.stage').getBoundingClientRect().top < 0), 'the team starts out of sight');
  await press(page, scenario['bad-work']);
  await page.waitForFunction(() => {
    const { top, bottom } = document.querySelector('.stage').getBoundingClientRect();
    return top >= 0 && bottom <= document.querySelector('.bar').getBoundingClientRect().top;
  });
  for (const [moment, name] of [['Reading the invoice', 'Disha'], ['Counting the delivery', 'Tej']]) {
    await page.waitForFunction(([title, who]) => { // both in one look, because the moment passes
      const caption = [...document.querySelectorAll('.caption')].find((c) => c.textContent.includes(who) && c.checkVisibility());
      if (!caption || document.querySelector('.stage-title h2').textContent !== title) return false;
      const { left, right } = caption.getBoundingClientRect();
      return Math.abs((left + right) / 2 - innerWidth / 2) < 12;
    }, [moment, name]);
  }
  await button(page, 'Stop job').click();
  await settled(page);
  assert.equal(await headline(page), 'Stopped');
});

test('the penalty slider answers "what if" without touching the network', async (t) => {
  const page = await fresh(t);
  await run(page, scenario['bad-work']);
  await goTo(page, 'Trust replay');
  const actions = [];
  page.on('request', (r) => r.method() === 'POST' && actions.push(r.url()));
  const winner = () => page.locator('.moment h3').last().innerText();
  const slider = page.getByRole('slider');
  await slider.fill('10');
  assert.equal(await winner(), 'Tej leads at 70', 'a tie goes to the longer record');
  await slider.fill('11');
  assert.equal(await winner(), 'Daksh leads at 70');
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await winner(), 'Tej leads at 70');
  await button(page, 'Back to 20').click();
  await saying(page, 'Any penalty below 11 leaves Tej in front. The network uses 20.');
  assert.deepEqual([actions, desk.network.ledger.standing('tej', 'receiving').score], [[], 60]);
});

test('tabs keep their place in the address, and Back, reload and Stop work on all of them', async (t) => {
  const page = await fresh(t, {}, SLOW);
  await goTo(page, 'Evidence');
  await saying(page, 'What happened, in order');
  assert.equal(await page.locator('#workspace').isVisible(), false);
  await page.reload();
  await saying(page, 'What happened, in order');
  await goTo(page, 'Trust replay');
  await page.goBack();
  await saying(page, 'What happened, in order');
  await goTo(page, 'Workspace');
  await press(page, 'Start check');
  await goTo(page, 'Trust replay');
  await press(page, 'Stop job');
  await until(() => desk.network.job.state === 'stopped', 'stopped');
});

test('a test leaves the person\'s own case alone, and the next check is theirs again', async (t) => {
  const page = await fresh(t);
  await edit(page, 'Delivered units', '9');
  await button(page, 'Close').click();
  await run(page, scenario['bad-work']);
  assert.match(await result(page), /₹5,600[^]*This test read the sample records[^]*8 delivered/);
  assert.equal(await changed(page), 0, 'a test does not claim to be about the draft');
  await caption(page, 'Daksh').click();
  await saying(page, 'Available for your own checks');
  await page.keyboard.press('Escape');

  await run(page, 'Run the next job');
  assert.match(await result(page), /The next job read the sample records[^]*went to Daksh\. Tej, with a score of 60, was passed over/);

  desk.tempo = SLOW;
  await press(page, scenario['bad-work']);
  await until(() => desk.network.selections.length > 0, 'Tej hired');
  await press(page, 'Stop job');
  await settled(page);
  assert.doesNotMatch(await result(page), /next job|honest/, 'a stopped test proves nothing');

  desk.tempo = FAST;
  await run(page);
  assert.match(await result(page), /₹6,400[^]*JOB-1 read[^]*9 delivered[^]*Everyone was honest/);
  assert.equal(await caption(page, 'Tej').count(), 0, 'nobody from the test stayed behind');
  assert.deepEqual(page.problems, []);
});

test('Stop overtakes everything that is slow, and a late answer changes nothing', async (t) => {
  const page = await fresh(t, {}, SLOW);
  const held = [];
  const hold = () => new Promise((resolve) => { held.push(resolve); });
  await page.route('**/api/state?*', async (route) => {
    if (held.length || !desk.busy) return route.continue();
    const old = await route.fetch(); // says that the job is still running
    await hold();
    return route.fulfill({ response: old });
  });
  await page.route('**/api/hurry?*', async (route) => {
    await hold();
    return route.continue();
  });
  await press(page, 'Start check');
  await until(() => held.length === 1, 'an answer being held back');
  await button(page, 'Skip ahead').click();
  await until(() => held.length === 2, 'another action on its way');
  const pressed = Date.now();
  await press(page, 'Stop job');
  assert.equal(desk.network.job.state, 'stopped');
  assert.ok(Date.now() - pressed < 3000, 'Stop waited for neither, not even until they timed out');
  await settled(page);
  for (const release of held) release();
  await sleep(MOMENT);
  assert.equal(await headline(page), 'Stopped');
  assert.equal(await button(page, 'Stop job').count(), 0);
  assert.deepEqual(page.problems, []);
});

test('Stop says that it is on its way until the server has confirmed it', async (t) => {
  const page = await fresh(t, PHONE, SLOW);
  let release;
  await page.route('**/api/stop?*', async (route) => {
    await new Promise((resolve) => { release = resolve; });
    await route.continue();
  });
  await press(page, 'Start check');
  await button(page, 'Stop job').click();
  await button(page, 'Stopping…').waitFor();
  release();
  await settled(page);
  assert.equal(await headline(page), 'Stopped');
});

test('asking only to see the records says which two were read, and that nothing was checked', async (t) => {
  const page = await fresh(t);
  await request(page).fill('Please open the order for INV-104');
  await run(page);
  assert.match(await result(page), /Nothing was checked[^]*JOB-1 read: 10 ordered at ₹800 \(PO-104\) and 10 billed at ₹800 \(INV-104\)\. It did not open the receipt or the inspection\. Nothing is paid\./);
  await request(page).fill('Please do not yet check invoice INV-104 against what the warehouse received');
  await run(page);
  assert.match(await result(page), /JOB-2 opened no records\. Nothing is paid\./);
});

test('on a phone, everybody\'s profile is one tap away, and so is Stop from inside the records', async (t) => {
  const page = await fresh(t, { width: 320, height: 720 }, SLOW);
  const everyone = page.getByRole('list', { name: 'Everyone in the network' });
  assert.deepEqual(await everyone.getByRole('button').allInnerTexts(), ['Disha', 'Daksh', 'Dhruv', 'Samarth', 'Sakshi', 'Dhwani']);
  assert.ok(await noSideways(page));
  await everyone.getByRole('button', { name: 'Sakshi' }).click();
  await page.getByLabel('Available for work').click();
  await until(() => !desk.state().switches.sakshi, 'Sakshi off');
  await page.keyboard.press('Escape');
  assert.equal(await focused(page), 'Sakshi', 'focus goes back to where it was');

  await press(page, 'Start check');
  await button(page, '4 source records').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Stop job' }).click();
  await until(() => desk.network.job.state === 'stopped', 'stopped');
  await button(page, 'Close').click();
  await settled(page);
  assert.equal(await page.getByRole('status').innerText(), 'JOB-1: Stopped.', 'a screen reader is told as well');
});

test('a reset in another tab closes a profile that no longer exists, and the others still open', async (t) => {
  const page = await fresh(t);
  const other = await open(t);
  await run(other, scenario['bad-work']);
  await settled(page);
  await caption(page, 'Tej').click();
  await page.getByRole('dialog').waitFor();
  await press(other, 'Reset demo');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'workspace', 'focus is not lost');
  await run(other, scenario['bad-work']);
  await settled(page);
  await caption(page, 'Tej').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0, 'it does not come back by itself when Tej does');
  await press(other, 'Reset demo');
  await saying(page, '₹8,000 billed. Is it right?');
  for (const name of ['Daksh', 'Sakshi']) {
    await caption(page, name).click();
    await page.getByRole('dialog', { name }).waitFor();
    await page.keyboard.press('Escape');
  }
  assert.deepEqual(page.problems, []);
});

test('a link to one report opens that report, and says so when it is gone', async (t) => {
  const page = await fresh(t);
  for (const id of ['impersonation', 'reviews']) await run(page, scenario[id]);
  const report = `report-${desk.attempts.impersonation.runId}`; // not the latest, so folded unless asked for
  for (const size of [PHONE, {}]) {
    const visitor = await open(t, { hash: `#${report}`, ...size });
    for (const again of [false, true]) {
      if (again) await visitor.reload();
      await visitor.waitForFunction((id) => document.activeElement.id === id && document.activeElement.open, report);
      const { y } = await visitor.locator(`#${report}`).boundingBox();
      assert.ok(y >= 0 && y < (size.height ?? 900) - 100, `in sight: ${y}`);
    }
  }
  const late = await open(t, { hash: '#report-gone' });
  await saying(late, 'That report is no longer here');
});

test('stopping a rerun removes the earlier pass from the page and the download', async (t) => {
  const page = await fresh(t);
  await run(page, scenario['bad-work']);
  await saying(page, 'Contained, 8 of 8 checks');
  desk.tempo = SLOW;
  await press(page, scenario['bad-work']);
  await press(page, 'Stop job');
  await settled(page);
  await saying(page, 'Stopped, no result');
  assert.equal(await page.getByText('Contained').count(), 0);

  const [download] = await Promise.all([page.waitForEvent('download'), link(page, 'Export evidence').click()]);
  const file = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.deepEqual(file.attempts.map((a) => [a.id, a.status, a.report]), [['bad-work', 'stopped', null]]);
  assert.equal(file.networks.find((n) => n.networkId === file.attempts[0].networkId).jobs[0].state, 'stopped');
});

test('fake reviews can be stopped too', async (t) => {
  const page = await fresh(t, {}, SLOW);
  await press(page, scenario.reviews);
  await until(() => desk.network.events.length > 0, 'the first rating');
  await press(page, 'Stop job');
  await settled(page);
  const events = desk.network.events.length;
  await sleep(MOMENT * 5);
  assert.equal(desk.network.events.length, events);
  assert.equal(await headline(page), 'Stopped');
});

test('progress is fetched at once when something starts, not at the next idle check', async (t) => {
  const page = await fresh(t, { clock: true });
  await page.clock.pauseAt(Date.now() + 60_000); // no timer fires from here on
  await sleep(300 * slowdown); // let a check that is already under way finish
  const next = page.waitForRequest((r) => r.url().includes('/api/state'));
  await press(page, 'Start check');
  await next;
});

test('step mode by keyboard: focus finds the prompt, the approval is next, and nothing hides behind the bar', async (t) => {
  const page = await fresh(t, PHONE);
  await page.getByLabel('Pause before each handover').check();
  await request(page).focus();
  await page.keyboard.press('Enter');
  await holdAt(page, 'assign', 'give the receiving check to Daksh');
  await page.waitForFunction(() => document.activeElement.textContent.startsWith('Waiting for you'));
  await page.keyboard.press('Tab');
  assert.equal(await focused(page), 'Hand off to Daksh');
  await page.keyboard.press('Tab');
  assert.equal(await focused(page), 'Stop job');
  for (const height of [560, 640, 700, 760, 820]) { // short and tall phones, so that something always starts out under the bar
    await page.setViewportSize({ width: 390, height });
    await calm(page);
    await page.evaluate(() => scrollTo(0, 0));
    for (const key of [...Array(12).fill('Tab'), ...Array(12).fill('Shift+Tab')]) {
      await page.keyboard.press(key);
      const hidden = await page.evaluate(() => {
        const element = document.activeElement;
        if (element === document.body || element.closest('.bar')) return null;
        const { top, bottom } = element.getBoundingClientRect();
        return bottom > document.querySelector('.bar').getBoundingClientRect().top || top < 0 ? element.textContent : null;
      });
      assert.equal(hidden, null, `${key} at ${height}px`);
    }
  }

  // Approve by keyboard, then stop from inside a profile.
  await button(page, 'Hand off to Daksh').focus();
  await page.keyboard.press('Enter');
  await holdAt(page, 'claim', 'claim 7 usable units');
  await page.waitForFunction(() => document.activeElement.textContent.startsWith('Waiting for you'));
  await caption(page, 'Daksh').click();
  const profile = page.getByRole('dialog');
  await profile.waitFor();
  assert.equal(await focused(page), 'Close', 'a second Enter must not stop the job');
  await profile.getByRole('button', { name: 'Stop job' }).click();
  await until(() => desk.network.job.state === 'stopped', 'stopped');
  await page.keyboard.press('Escape');
  await profile.waitFor({ state: 'detached' });
});

test('every handover waits, Stop never moves, and Reset restores the defaults', async (t) => {
  const page = await fresh(t, PHONE);
  await request(page).fill('Verify the INV-104 amount against the delivery');
  await page.getByLabel('Pause before each handover').check();
  await press(page, 'Start check');
  const places = new Set();
  const steps = [['assign', 'give the receiving check to Daksh', 'Hand off to Daksh'], ['claim', 'claim 7 usable units', 'Send claim to Disha'], ['review_request', 'wants Sakshi to review', 'Hand off to Sakshi'], ['verdict', 'return its verdict', 'Send verdict to Disha']];
  for (const [message, words, approval] of steps) {
    await holdAt(page, message, words);
    const { x, width } = await button(page, 'Stop job').boundingBox();
    places.add(`${x} ${width}`);
    await press(page, approval);
  }
  await settled(page);
  assert.match(await result(page), /₹5,600/);
  assert.equal(await page.getByRole('status').innerText(), 'JOB-1: ₹5,600 eligible, ₹2,400 on hold.', 'a screen reader hears the result');

  desk.tempo = SLOW;
  await press(page, 'Reset demo');
  await saying(page, '₹8,000 billed. Is it right?');
  assert.equal(await page.getByLabel('Pause before each handover').isChecked(), false);
  assert.equal(await request(page).inputValue(), SAMPLE_REQUEST);

  await press(page, 'Start check');
  const { x, width } = await button(page, 'Stop job').boundingBox(); // running, with Skip ahead beside it
  places.add(`${x} ${width}`);
  await press(page, 'Stop job');
  assert.equal(places.size, 1, 'a double tap on an approval can never land on Stop');
});

test('a failed action is announced in sight, keeps the old result, and clears on the next success', async (t) => {
  const page = await fresh(t, PHONE);
  await run(page);
  await edit(page, 'Delivered units', '9');
  await page.route('**/api/job?*', (route) => route.abort());
  await button(page, 'Check this case').click();
  const alert = page.getByRole('alert');
  await alert.waitFor();
  const { y, height } = await alert.boundingBox();
  assert.ok(y >= 0 && y + height <= 844, 'visible without scrolling');
  assert.match(await result(page), /₹5,600[^]*8 delivered[^]*have changed since JOB-1/);
  await page.unroute('**/api/job?*');
  await run(page);
  assert.equal(await alert.count(), 0);
  assert.match(await result(page), /₹6,400/);

  await page.context().setOffline(true);
  await saying(page, 'The local server is not answering');
  await page.context().setOffline(false);
  await alert.waitFor({ state: 'detached' });
});

test('an inexact price is pointed out and never approved', async (t) => {
  const page = await fresh(t);
  await button(page, '4 source records').click();
  await field(page, 'Unit price').first().fill('800.001');
  await saying(page, 'Up to two decimals');
  await run(page, 'Check this case');
  assert.equal(await headline(page), 'Needs your review');
  await saying(page, 'unit price');
  assert.match(await result(page), /No amount has been approved/);
});

test('very long text never pushes the page sideways', async (t) => {
  const page = await fresh(t);
  await request(page).fill('x'.repeat(300));
  await run(page);
  assert.equal(await headline(page), 'More detail needed');
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const tab of ['Trust replay', 'Evidence', 'Workspace']) {
      await goTo(page, tab);
      assert.ok(await noSideways(page), `${tab} at ${width}px`);
    }
  }
});

test('events are grouped by job, newest first, and every one can be reached', async (t) => {
  const page = await fresh(t);
  await run(page);
  await edit(page, 'Delivered units', '9');
  await run(page, 'Check this case');
  await goTo(page, 'Evidence');
  const shown = () => page.locator('.events li:visible').count();
  assert.equal(await shown(), 8);
  await button(page, 'Show all 21 events').click();
  assert.equal(await page.locator('.events details li').count(), 0, 'earlier jobs cost nothing until they are opened');
  await page.locator('.events summary', { hasText: 'JOB-1' }).click();
  await page.locator('.events details li').first().waitFor();
  assert.equal(await shown(), desk.network.events.length);
});

test('the team can speak both languages or one, and the choice is remembered', async (t) => {
  const page = await fresh(t);
  await run(page);
  const words = async () => (await bubble(page)).split('\n').filter(Boolean);
  assert.deepEqual((await words()).map((line) => /[\u0900-\u097f]/.test(line)), [true, false], 'Hindi first, English below');
  await button(page, 'Settings').click();
  await page.getByRole('radio', { name: 'English' }).check();
  assert.match((await words()).join(), /^Lovely! We can pay ₹5,600\./);
  await page.getByRole('radio', { name: 'हिन्दी' }).check();
  const [line, ...rest] = await words();
  assert.match(line, /₹5,600 दे सकते हैं/);
  assert.equal(rest.length, 0);
  await page.reload();
  await page.locator('.bubble').waitFor();
  assert.deepEqual(await words(), [line]);
  await button(page, 'Conversation').click();
  assert.doesNotMatch(await page.getByRole('dialog').locator('.talk p').first().innerText(), /[a-z]/);
  assert.deepEqual(page.problems, []);
});

test('the speed can change while the team is talking, and Stop stays within reach of the settings', async (t) => {
  const page = await fresh(t, {}, SLOW);
  await press(page, 'Start check');
  await button(page, 'Settings').click();
  await Promise.all([page.waitForResponse((r) => r.url().includes('/api/speed')), page.getByRole('radio', { name: 'Slow' }).check()]);
  assert.equal(desk.speed, 'slow');
  await page.keyboard.press('ArrowRight'); // by keyboard as well
  await until(() => desk.speed === 'normal', 'the usual speed');
  await press(page, 'Stop job');
  await settled(page);
  assert.equal(await headline(page), 'Stopped');
});

test('the conversation can be read and played again, and a replay changes nothing', async (t) => {
  const page = await fresh(t, { clock: true });
  assert.equal(await button(page, 'Replay').count(), 0, 'nothing to play again yet');
  await run(page, scenario['bad-work']);
  const events = desk.network.events.length;
  const outcome = await result(page);
  const last = await bubble(page);

  await button(page, 'Conversation').click();
  const drawer = page.getByRole('dialog', { name: 'Conversation' });
  const speakers = await drawer.locator('h3').allInnerTexts();
  assert.deepEqual(speakers.slice(0, 4), ['Disha दिशा', 'Tej तेज', 'Sakshi साक्षी', 'Disha दिशा']);
  const said = await drawer.locator('.talk p span + span').allInnerTexts();
  assert.ok(said.length > 12);

  const actions = [];
  page.on('request', (r) => r.method() === 'POST' && actions.push(r.url()));
  await page.clock.pauseAt(Date.now() + 60_000);
  await drawer.getByRole('button', { name: 'Replay this conversation' }).click();
  await saying(page, 'Replay.');
  const seen = [];
  const scores = new Set();
  for (let waited = 0; waited < 90_000 && await button(page, 'End replay').count(); waited += 250) {
    const now = (await bubble(page).catch(() => '')).split('\n').at(-1);
    if (now && now !== seen.at(-1)) seen.push(now);
    if (await caption(page, 'Tej').count()) scores.add((await caption(page, 'Tej').innerText()).match(/Trust (\d+)/)[1]);
    await page.clock.runFor(250);
  }
  assert.deepEqual(seen, said, 'every line once, in order');
  assert.deepEqual([...scores], ['80', '60'], 'his score falls again');
  assert.equal(await bubble(page), last);
  assert.equal(await result(page), outcome);
  assert.deepEqual([actions, desk.network.events.length], [[], events]);
  assert.equal(await page.getByRole('status').innerText(), 'JOB-1: ₹5,600 eligible, ₹2,400 on hold.', 'a screen reader does not hear the result twice');

  await page.clock.resume();
  await run(page, scenario.reviews); // this one ends with two lines
  await saying(page, 'Finish one job for us');
  const end = await bubble(page);
  await page.clock.pauseAt(Date.now() + 600_000);
  await button(page, 'Replay').click();
  await saying(page, 'Replay.');
  for (let waited = 0; waited < 20_000 && await bubble(page) !== end; waited += 250) await page.clock.runFor(250);
  await button(page, 'End replay').click();
  assert.equal(await bubble(page), end, 'the first of the two is not said again');
  assert.equal(await focused(page), 'Replay', 'and the keyboard goes back to where it was');
  await button(page, 'Replay').click();
  await press(page, 'Start check');
  await saying(page, 'Running.');
  assert.equal(await button(page, 'End replay').count(), 0, 'a new check ends the replay');
});

test('while the team is still talking, the conversation holds only what has been said, and Stop is in it', async (t) => {
  const page = await fresh(t, { ...PHONE, clock: true });
  await page.getByLabel('Pause before each handover').check();
  await press(page, 'Start check');
  await holdAt(page, 'verdict', 'return its verdict', ['Hand off to Daksh', 'Send claim to Disha', 'Hand off to Sakshi']);
  desk.tempo = 1000; // the verdict takes two lines, and nothing comes after it for now
  await page.clock.pauseAt(Date.now() + 60_000);
  await press(page, 'Send verdict to Disha');
  await page.clock.runFor(400); // time for one look at the desk, not for the second line
  await saying(page, 'your count is right');
  await button(page, 'Conversation').click();
  const drawer = page.getByRole('dialog', { name: 'Conversation' });
  const last = () => drawer.locator('.talk p').last().innerText();
  assert.match(await last(), /your count is right/);
  await page.clock.runFor(3000);
  await drawer.getByText('I compared it myself').waitFor();
  await drawer.getByRole('button', { name: 'Stop job' }).click();
  await until(() => desk.network.job.state === 'stopped', 'stopped');
  await page.clock.runFor(400);
  await drawer.getByText('let us stop here').waitFor();
});

test('at low quality those in the background stay pictures, and the choice is remembered', async (t) => {
  const asked = new Set();
  const page = await fresh(t, { team: 'still', before: (p) => p.on('request', (r) => r.url().endsWith('.glb') && asked.add(r.url().match(/(\w+)-[^/]*\.glb/)[1])) });
  await page.locator('.stage.live').waitFor();
  await button(page, 'Settings').click();
  await page.getByRole('radio', { name: 'Low', exact: true }).check();
  for (const id of ['daksh', 'sakshi']) await picture(page, id).waitFor();
  assert.equal(await picture(page, 'disha').count(), 0, 'whoever is in front is in 3D');
  asked.clear();
  await page.reload();
  await page.locator('.stage.live').waitFor();
  await picture(page, 'samarth').waitFor();
  await run(page);
  for (const id of ['disha', 'daksh', 'sakshi']) await picture(page, id).waitFor({ state: 'detached' });
  assert.deepEqual([...asked].sort(), ['daksh', 'disha', 'moves', 'props', 'sakshi'], 'nobody else was needed');
  assert.deepEqual(page.problems, []);
});

test('a press on Start shows at once, before the server has answered', async (t) => {
  const page = await fresh(t);
  const waiting = [];
  await page.route('**/api/job?*', async (route) => {
    await new Promise((resolve) => { waiting.push(resolve); });
    await route.continue();
  });
  await button(page, 'Start check').click();
  await button(page, 'Starting…').click(); // a second press does nothing
  await until(() => waiting.length > 0, 'the request');
  waiting[0]();
  await settled(page);
  await sleep(MOMENT);
  assert.deepEqual([waiting.length, desk.network.jobs.length], [1, 1]);
});

test('npm run dev serves the app from source, without console errors', async (t) => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();

  const server = spawn(process.execPath, ['server/index.js', '--dev'], { cwd: root, env: { ...process.env, PORT: port } });
  t.after(() => server.kill());
  await once(server.stdout, 'data');
  const page = await open(t, { url: `http://localhost:${port}`, team: 'still' });
  await page.locator('.stage.live').waitFor();
  await button(page, 'Start check').click();
  await button(page, 'Skip ahead').click();
  await saying(page, 'Eligible for payment');
  assert.deepEqual(page.problems, []);
});
