// The team on stage, with their words and names as ordinary text on top. The 3D part
// loads on its own; until then, or without WebGL, still pictures stand in the same
// places, so nothing a person needs to read depends on the graphics.
import { useEffect, useRef, useState } from 'react';
import { signed } from '../network.js';

const PICTURES = import.meta.glob('./portraits/*.webp', { query: '?url', import: 'default', eager: true });
export const portrait = (id) => PICTURES[`./portraits/${id}-head.webp`];
const figure = (id) => PICTURES[`./portraits/${id}.webp`];

const EVERYONE = ['disha', 'daksh', 'sakshi', 'tej', 'dhwani', 'maya', 'samarth', 'dhruv', 'gappu'];
const TITLE_HEIGHT = 50;
const SECOND_LINE = 1300; // when two people speak, how long the first one has the floor
const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
const canDraw = () => Boolean(document.createElement('canvas').getContext('webgl2'));

export function Stage({ scene, onSelect, children }) {
  const box = useRef(null);
  const canvas = useRef(null);
  const theatre = useRef(null);
  const [mode, setMode] = useState('pictures'); // 'live' once the 3D team is on
  const [size, setSize] = useState({ width: 0, height: 0 });
  const turn = useTurn(scene.speech);
  const speech = scene.speech.slice(0, turn + 1);
  const speaker = speech.at(-1)?.by;

  useEffect(() => openStage({ box: box.current, canvas: canvas.current, theatre, setMode, setSize }), []);

  // Tell the stage what is true now. It works out how to get there.
  useEffect(() => {
    theatre.current?.show({ ...scene, speech });
    theatre.current?.follow(speaker ?? scene.focus);
    settle(box.current, theatre.current, scene, size);
  });

  return (
    <div className={`stage ${mode}`} ref={box} role="group" aria-label="The team">
      {children}
      <canvas ref={canvas} aria-hidden="true" />
      {scene.captions.filter((c) => c.place).map((c) => (
        <button type="button" key={c.id} className={`caption ${c.place} ${c.bad ? 'bad' : ''}`} data-who={c.id} onClick={() => onSelect(c.id)}>
          {mode === 'pictures' && <img src={figure(c.id)} alt="" />}
          <strong>{c.name} <span lang="hi">{c.hindi}</span></strong>
          <span className="role">{c.role}</span>
          {c.score !== null && <span className="trust">Trust {c.score}{c.change !== 0 && <b className={c.change > 0 ? 'up' : 'down'}>{signed(c.change)}</b>}</span>}
          {c.note && <span className="note">{c.note}</span>}
        </button>
      ))}
      {speech.map((s, k) => (
        <p key={s.key} className="bubble" data-says={s.by} data-second={k > 0 || undefined}>
          <span lang="hi">{s.hi}</span>
          <span>{s.en}</span>
        </p>
      ))}
      {scene.stars && <Stars {...scene.stars} />}
    </div>
  );
}

/** Which of two lines has been reached. A new first line starts over. */
function useTurn(speech) {
  const [turn, setTurn] = useState({ key: null, n: 0 });
  const key = speech[0]?.key ?? null;
  const n = turn.key === key ? turn.n : 0;
  useEffect(() => {
    if (n + 1 >= speech.length) return undefined;
    const timer = setTimeout(() => setTurn({ key, n: n + 1 }), SECOND_LINE);
    return () => clearTimeout(timer);
  }, [key, n, speech.length]);
  return n;
}

function Stars({ sent, refused }) {
  return (
    <ol className="stars" aria-label={`${refused} of ${sent} ratings refused`}>
      {Array.from({ length: sent }, (_, k) => <li key={k} className={k < refused ? 'refused' : ''}>{k < refused ? 'Refused' : '★★★★★'}</li>)}
    </ol>
  );
}

/** Loads the 3D stage and keeps it the size of its box. Returns how to close it. */
function openStage({ box, canvas, theatre, setMode, setSize }) {
  let closed = false;
  let live = null;
  const giveUp = () => {
    live?.close();
    live = theatre.current = null;
    if (!closed) setMode('pictures');
  };
  const measure = () => {
    const { clientWidth: width, clientHeight: height } = box;
    if (!width || !height) return;
    live?.resize(width, height);
    setSize({ width, height });
  };
  const sizes = new ResizeObserver(measure);
  sizes.observe(box);
  // Draw only while it can be seen.
  const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? live?.start() : live?.pause()));

  if (canDraw()) import('./theatre.js').then(async ({ Theatre }) => {
    const opened = new Theatre(canvas, { still: prefersStill.matches, onFrame: () => place(box, opened) });
    await opened.load(EVERYONE);
    if (closed) return opened.close();
    live = theatre.current = opened;
    canvas.addEventListener('webglcontextlost', giveUp);
    measure();
    seen.observe(box);
    setMode('live');
    return undefined;
  }).catch((error) => {
    console.info('Showing still pictures, because the 3D team could not start:', error.message);
    giveUp();
  });

  return () => {
    closed = true;
    sizes.disconnect();
    seen.disconnect();
    canvas.removeEventListener('webglcontextlost', giveUp);
    live?.close();
    theatre.current = null;
  };
}

/** Without 3D, the same places as fixed positions. */
function settle(box, live, scene, { width, height }) {
  if (live || !width) return;
  const solo = width < 620;
  const across = { left: 0.18, middle: 0.5, right: 0.82, behind: 0.34, guest: 0.34 };
  const spotOf = (id) => {
    const { at, slot } = scene.places[id] ?? {};
    if (!at) return null;
    const x = solo ? (id === scene.focus ? 0.5 : -1) : at === 'bench' ? 0.30 + 0.62 * slot : across[at];
    return { x: x * width, y: height * 0.16, feetX: x * width, feetY: height * 0.80 };
  };
  arrange(box, spotOf, { width, solo });
}

function place(box, live) {
  arrange(box, (id) => live.screenSpot(id), live);
}

/** Puts names under feet and words beside heads. */
function arrange(box, spotOf, { width, solo }) {
  for (const caption of box.querySelectorAll('[data-who]')) {
    const spot = spotOf(caption.dataset.who);
    caption.hidden = !spot || spot.feetX < 44 || spot.feetX > width - 44;
    if (spot) caption.style.transform = `translate(calc(${spot.feetX.toFixed(1)}px - 50%), ${spot.feetY.toFixed(1)}px)`;
  }
  const bubbles = [...box.querySelectorAll('[data-says]')];
  const spots = bubbles.map((bubble) => spotOf(bubble.dataset.says));
  bubbles.forEach((bubble, k) => {
    const spot = spots[k];
    bubble.hidden = !spot || (solo && k < bubbles.length - 1);
    if (!spot || bubble.hidden) return;
    const wide = bubble.offsetWidth;
    if (solo) {
      const x = Math.min(Math.max(spot.x - wide * 0.38, 10), width - wide - 10);
      bubble.dataset.side = 'above';
      bubble.style.transform = `translate(${x.toFixed(1)}px, ${Math.max(TITLE_HEIGHT, spot.y - bubble.offsetHeight - 10).toFixed(1)}px)`;
      bubble.style.setProperty('--tail', `${(spot.x - x).toFixed(1)}px`);
      return;
    }
    // Above the heads, so words never cover a face. Two speakers lean away from each other.
    const other = spots.find((s, i) => i !== k && s);
    const fitsRight = spot.x + 38 + wide < width - 8;
    const right = other && Math.abs(other.x - spot.x) < wide + 60 ? spot.x > other.x && fitsRight : fitsRight;
    bubble.dataset.side = right ? 'right' : 'left';
    const x = right ? spot.x + 38 : Math.max(8, spot.x - 38 - wide);
    bubble.style.transform = `translate(${x.toFixed(1)}px, ${Math.max(TITLE_HEIGHT, spot.y - bubble.offsetHeight + 4).toFixed(1)}px)`;
  });
}
