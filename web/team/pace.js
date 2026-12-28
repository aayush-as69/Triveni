/**
 * How long a picture usually takes while drawing is too slow, or 0 while it is not.
 * `late` holds the latest pictures in a row that took too long, in seconds. The middle
 * one counts, so a single long gap, such as a hidden tab, does not look like a slow computer.
 */
export function steadilySlow(late) {
  const usual = late.toSorted((a, b) => a - b)[late.length >> 1];
  return late.length >= 4 && usual * late.length >= 1.2 ? usual : 0;
}
