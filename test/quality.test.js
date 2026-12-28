import test from 'node:test';
import assert from 'node:assert/strict';
import { firstLevel, Governor, IDLE_FPS, isPicture, LEVELS, QUALITY } from '../web/team/quality.js';

/** Feeds the same drawing time until the level changes, and says after how many drawings. */
function feed(governor, time, { times = 200, quiet = true } = {}) {
  for (let n = 1; n <= times; n += 1) {
    const level = governor.judge(time, { quiet });
    if (level) return [level, n];
  }
  return [null, times];
}

test('each level asks for more than the one below it', () => {
  const [low, balanced, high] = LEVELS.map((level) => QUALITY[level]);
  assert.deepEqual([low.fps, balanced.fps, high.fps], [24, 30, 60]);
  assert.deepEqual([low.pixels, balanced.pixels, high.pixels], [1, 1.25, 2]);
  assert.deepEqual([low.shadow, balanced.shadow, high.shadow], [null, [1024, 512], [2048, 1024]]);
  assert.ok(IDLE_FPS >= 15 && IDLE_FPS <= 24);
});

test('only at the lowest level are those in the background still pictures', () => {
  assert.deepEqual(['left', 'middle', 'right', 'guest', 'bench', 'behind'].filter((place) => isPicture('low', place)), ['bench', 'behind']);
  assert.ok(!isPicture('balanced', 'bench') && !isPicture('high', 'behind'));
});

test('Auto starts low on a computer that looks weak, and in the middle on any other', () => {
  assert.equal(firstLevel({ cores: 2, memory: 8 }), 'low');
  assert.equal(firstLevel({ cores: 8, memory: 4 }), 'low');
  assert.equal(firstLevel({ cores: 8, memory: 8 }), 'balanced');
  assert.equal(firstLevel({}), 'balanced', 'a browser that says nothing');
  assert.equal(firstLevel({ cores: 2, still: true }), 'balanced', 'a pose is drawn only once');
  assert.deepEqual(feed(new Governor('low'), 16.7), ['balanced', 40]);
});

test('Auto starts in the middle and moves up only once the computer has shown that it can', () => {
  const governor = new Governor();
  assert.equal(governor.level, 'balanced');
  assert.deepEqual(feed(governor, 16.7), ['high', 40]);
  assert.deepEqual(feed(governor, 16.7), [null, 200], 'and stays there');
  assert.deepEqual(feed(new Governor(), 16.7, { quiet: false }), [null, 200], 'never in the middle of a scene');
  assert.deepEqual(feed(new Governor(), 33), [null, 200], 'good enough where it is');
});

test('a level that was too much is given up within a moment, and not tried again', () => {
  const governor = new Governor();
  feed(governor, 16.7);
  const [level, drawings] = feed(governor, 34);
  assert.equal(level, 'balanced');
  assert.ok(drawings * 34 < 1500, 'after about a second');
  assert.deepEqual(feed(governor, 16.7), [null, 200]);
});

test('a slow computer goes down step by step, and ends with poses that do not move', () => {
  const governor = new Governor();
  assert.equal(feed(governor, 60)[0], 'low');
  assert.deepEqual(feed(governor, 60), [null, 200], 'slow, but good enough for the lowest level');
  assert.equal(feed(governor, 200)[0], 'poses');
});

test('one long gap, such as a hidden tab, does not look like a slow computer', () => {
  const governor = new Governor();
  for (const time of [30, 30, 90_000, 30, 30, 30, 30, 90_000, 30, 30]) assert.equal(governor.judge(time), null);
  const tired = new Governor();
  for (let n = 0; n < 10; n += 1) tired.judge(60);
  assert.equal(tired.judge(90_000), 'low', 'on a slow one it counts as one drawing');
});
