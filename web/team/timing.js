// How long people get to read a line. The desk paces a live run with this, and the
// page paces a replay with it, so both take the same time.

export const SPEEDS = { slow: 1.5, normal: 1, fast: 0.6 };

// The shortest and longest time for each kind of line, in milliseconds.
const LIMITS = {
  short: [1500, 2000], // a quick reply
  normal: [2000, 3000],
  finding: [3000, 4000], // something people must not miss
};

/** By length: time to notice the line, then about 18 letters a second in the longer language. */
export function readingTime(hi, en, kind) {
  const [least, most] = LIMITS[kind];
  return Math.min(most, Math.max(least, 700 + 55 * Math.max(hi.length, en.length)));
}

export const SUSPENSE = 600; // a silence before something is said that somebody will not like
export const HANDOVER = 2200; // walking over and passing the paper on

/** An event without words is still something to see. */
export function silentTime({ kind, tool, message, refused }, { counting }) {
  if (kind === 'score') return 0;
  if (message && ['assign', 'review_request'].includes(message.type)) return HANDOVER;
  if (refused) return 500;
  if (tool) return counting ? 1100 : 450;
  return 250;
}
