// Takes the still pictures of the team from the same 3D models the page uses:
// a head for buttons and lists, and a full figure for browsers without WebGL.
//   node art/portraits.mjs
// Needs Chrome, like the browser checks.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('../web/', import.meta.url));
const OUT = fileURLToPath(new URL('../web/team/portraits/', import.meta.url));
const POSES = { disha: 'idle', daksh: 'cheer', sakshi: 'idle', tej: 'boast', dhwani: 'talk', maya: 'doubt', samarth: 'boast', dhruv: 'idle', gappu: 'boast' };

const vite = await createServer({ root: ROOT, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto(vite.resolvedUrls.local[0]); // whichever port was free
await mkdir(OUT, { recursive: true });

const pictures = await page.evaluate(async (poses) => {
  const { Theatre } = await import('/team/theatre.js');
  const canvas = document.createElement('canvas');
  const theatre = new Theatre(canvas, { still: true });
  await theatre.load(Object.keys(poses));
  theatre.resize(420, 640);
  const shoot = (width, height, fov, aimY, quality) => {
    theatre.renderer.setPixelRatio(1);
    theatre.renderer.setSize(width, height, false);
    Object.assign(theatre.camera, { fov, aspect: width / height });
    theatre.camera.position.set(0, aimY + 0.1, 9);
    theatre.camera.lookAt(0, aimY, 0);
    theatre.camera.updateProjectionMatrix();
    theatre.renderer.render(theatre.scene, theatre.camera);
    return canvas.toDataURL('image/webp', quality);
  };
  const out = {};
  for (const [id, mood] of Object.entries(poses)) {
    theatre.show({ places: { [id]: { at: 'middle' } }, moods: { [id]: mood }, looks: { [id]: 'viewer' }, facing: { [id]: 10 }, step: {}, speech: [], paper: null, goods: null, focus: id, caught: true });
    for (let n = 0; n < 4; n += 1) theatre.update(0.05);
    const shadow = theatre.actors.get(id).root.children.at(-1);
    shadow.visible = false;
    out[`${id}-head`] = shoot(256, 256, 5.0, 1.19, 0.9);
    shadow.visible = true;
    out[id] = shoot(420, 640, 11.6, 0.80, 0.88);
  }
  return out;
}, POSES);
for (const [name, url] of Object.entries(pictures)) await writeFile(`${OUT}${name}.webp`, Buffer.from(url.split(',')[1], 'base64'));
console.log(`${Object.keys(pictures).length} pictures`);
await browser.close();
await vite.close();
