// How much work the 3D stage takes on. Auto starts in the middle and moves up or down
// by what this computer shows it can do. No graphics in here, so all of it can be tested.

/**
 * `fps`: drawings a second. `pixels`: at most this many per CSS pixel, each way. `shadow`:
 * the size of the shadow picture, or null for soft patches under the feet only. `cloth`:
 * how surfaces take the light. `others`: how those in the background are shown.
 */
export const QUALITY = {
  low: { fps: 24, pixels: 1, shadow: null, cloth: 'plain', others: 'pictures' },
  balanced: { fps: 30, pixels: 1.25, shadow: [1024, 512], cloth: 'woven', others: 'calm' },
  high: { fps: 60, pixels: 2, shadow: [2048, 1024], cloth: 'soft', others: 'full' },
};
export const LEVELS = Object.keys(QUALITY);
export const IDLE_FPS = 20; // enough for breathing and blinking while nobody moves or speaks

/**
 * Where Auto begins. A computer that looks weak starts at the bottom, and moves up as soon
 * as it proves otherwise. Poses that never move are drawn once, so they can look better.
 */
export const firstLevel = ({ cores = 8, memory = 8, still }) => (!still && (cores <= 4 || memory <= 4) ? 'low' : 'balanced');

/** Whether somebody at this place is a still picture at this level. */
export const isPicture = (level, place) => QUALITY[level].others === 'pictures' && ['bench', 'behind'].includes(place);

// The time one drawing may usually take, in milliseconds, before Auto gives a level up.
const TOO_SLOW = { low: 120, balanced: 40, high: 24 };
const EASY = 20; // so quick that the next level is worth a try
const WINDOW = 40; // drawings to judge by

const middle = (numbers) => numbers.toSorted((a, b) => a - b)[numbers.length >> 1];

/**
 * Watches how long drawings take. The usual one counts, never the worst, so a single long
 * gap, such as a hidden tab, does not look like a slow computer.
 */
export class Governor {
  constructor(level = 'balanced') {
    this.level = level;
    this.highest = LEVELS.length - 1; // falls when a level turned out to be too much
    this.times = [];
  }

  /**
   * Takes the time of one drawing. Returns the level to change to, 'poses' if even the
   * lowest is too much, or null. It only moves up while nothing important is happening.
   */
  judge(time, { quiet = true } = {}) {
    this.times.push(time);
    if (this.times.length > WINDOW) this.times.shift();
    const usual = middle(this.times);
    const total = this.times.reduce((a, b) => a + b, 0);
    const now = LEVELS.indexOf(this.level);
    if (usual > TOO_SLOW[this.level] && this.times.length >= 5 && total >= 1200) {
      if (now === 0) return this.move('poses');
      this.highest = now - 1;
      return this.move(LEVELS[now - 1]);
    }
    if (quiet && usual <= EASY && this.times.length === WINDOW && now < this.highest) return this.move(LEVELS[now + 1]);
    return null;
  }

  move(level) {
    this.times = [];
    if (level !== 'poses') this.level = level;
    return level;
  }
}
