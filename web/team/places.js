// Where everybody stands and where that is on the screen. The 3D stage and the still
// pictures share this, so both show the same scene. Plain arithmetic, no graphics.

export const EYE = { height: 1.25, distance: 9 }; // the camera, in the same units as the people
export const PERSON = 1.56; // how tall they are

const between = (low, n, high) => Math.min(Math.max(n, low), high);

/** How a stage of this size, in pixels, shows the team. */
export function viewFor(width, height) {
  // `tall` is how much of the world fits from bottom to top, and `middle` the height in the centre.
  const tall = 2.62;
  const across = tall * (width / height);
  const alone = across < 3.3; // too narrow for three people, so follow whoever is active
  // On a phone the feet stay 84 pixels above the edge: room for a name below and for words above.
  const spread = alone ? 1.7 : between(1, (across - 1.2) / 2, height < 470 ? 2.2 : 1.95); // between neighbours
  return { width, height, tall, alone, spread, middle: alone ? tall / 2 - (84 * tall) / height : 0.74, tight: alone || spread * (height / tall) < 320 };
}

/** Where a place in the scene is on the floor, and which way somebody there faces, in degrees. */
export function spotFor({ at, x = 0, row = 0 }, spread) {
  return {
    left: { x: -spread, z: 0, facing: 26 },
    middle: { x: 0, z: 0, facing: 0 },
    right: { x: spread, z: 0, facing: -26 },
    behind: { x: -spread * 0.50, z: -0.95, facing: 14 },
    guest: { x: -spread * 0.45, z: -0.30, facing: -24 },
    bench: { x: spread * x, z: row ? -0.42 : -1.05, facing: spread * x * -9 },
  }[at];
}

/** Where a point in the world lands on the screen when the camera stands at `eyeX`. */
export function toScreen({ x, y, z }, { width, height, tall, middle }, eyeX = 0) {
  const drop = EYE.height - middle; // the camera looks slightly down
  const reach = Math.hypot(EYE.distance, drop);
  const ahead = EYE.distance - z;
  const depth = (ahead * EYE.distance - (y - EYE.height) * drop) / reach;
  const rise = ((y - EYE.height) * EYE.distance + ahead * drop) / reach;
  const scale = (height * EYE.distance) / tall / depth;
  return { x: width / 2 + (x - eyeX) * scale, y: height / 2 - rise * scale, scale };
}

/** Where the head and the feet of somebody standing at a spot are on the screen. */
export function standing({ x, z }, view, eyeX) {
  return { head: toScreen({ x, y: PERSON, z }, view, eyeX), feet: toScreen({ x, y: 0, z }, view, eyeX) };
}
