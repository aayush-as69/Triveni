// The team on stage, with their words and names as ordinary text on top. The 3D part
// loads on its own; until then, or without WebGL, still pictures stand in the same
// places, so nothing a person needs to read depends on the graphics.
import { Component, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { signed } from '../network.js';
import { PERSON, spotFor, toScreen, viewFor } from './places.js';

const PICTURES = import.meta.glob('./portraits/*.webp', { query: '?url', import: 'default', eager: true });
export const portrait = (id) => PICTURES[`./portraits/${id}-head.webp`];
const figure = (id) => PICTURES[`./portraits/${id}.webp`];

const TEAM = ['disha', 'daksh', 'sakshi', 'samarth', 'dhruv', 'dhwani']; // always in the network
const GUESTS = ['tej', 'maya', 'gappu']; // arrive with a test scenario
const TITLE_HEIGHT = 50;
const SECOND_LINE = 1300; // when two people speak, how long the first one has the floor
const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
const canDraw = () => Boolean(document.createElement('canvas').getContext('webgl2'));

/** If the 3D part ever breaks, still pictures take over and the rest of the page carries on. */
export class Stage extends Component {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    return <Team {...this.props} flat={this.state.broken} />;
  }
}

function Team({ scene, onSelect, children, flat }) {
  const box = useRef(null);
  const canvas = useRef(null);
  const theatre = useRef(null);
  const [mode, setMode] = useState('pictures'); // 'live' once the 3D team is on
  const [view, setView] = useState(null);
  const turn = useTurn(scene.speech);
  const speech = scene.speech.slice(0, turn + 1);
  const speaker = speech.at(-1)?.by;

  useEffect(() => openStage({ box: box.current, canvas: canvas.current, theatre, setMode, setView, flat }), [flat]);

  // Tell the stage what is true now. It works out how to get there. Names and words are
  // put in place before anything is painted, so a new bubble never flashes in a corner.
  useLayoutEffect(() => {
    const focus = speaker ?? scene.focus;
    const live = theatre.current;
    live?.show({ ...scene, speech });
    live?.follow(focus);
    if (view) arrange(box.current, view, live ? (id) => live.screenSpot(id) : stillSpots(scene, focus, view));
  });

  return (
    <div className={`stage ${mode} ${view?.tight ? 'tight' : ''}`} ref={box} role="group" aria-label="The team">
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
        <p key={s.key} className="bubble" data-says={s.by} data-beside={scene.speech[1 - k]?.by}>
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

/**
 * Measures the box, and loads the 3D stage as soon as there is a box to fill: on
 * another tab it has no size, so nothing is loaded there. Returns how to close it.
 */
function openStage({ box, canvas, theatre, setMode, setView, flat }) {
  let size = null;
  let live = null; // from the moment it exists, so a failure at any point can dispose of it
  // Draw only while it can be seen.
  const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? live?.start() : live?.pause()));
  const close = () => {
    canvas.removeEventListener('webglcontextlost', usePictures);
    seen.disconnect();
    live?.close();
    live = theatre.current = null;
  };
  const usePictures = () => {
    close();
    setMode('pictures');
  };

  const load = async () => {
    const { Theatre } = await import('./theatre.js');
    if (!size) return; // closed in the meantime
    const opened = new Theatre(canvas, { still: prefersStill.matches, onFrame: () => arrange(box, opened.view, (id) => opened.screenSpot(id)) });
    live = opened;
    canvas.addEventListener('webglcontextlost', usePictures);
    await opened.load(TEAM);
    if (live !== opened) return;
    opened.resize(size.width, size.height); // it must know its size before anybody is shown
    theatre.current = opened;
    seen.observe(box);
    setMode('live');
    await opened.load(GUESTS);
  };

  const sizes = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = box;
    if (!width || !height) return;
    const first = !size;
    size = { width, height };
    theatre.current?.resize(width, height);
    setView(viewFor(width, height));
    if (!first || flat || !canDraw()) return;
    load().catch((error) => {
      console.info('Showing still pictures, because the 3D team could not start:', error.message);
      usePictures();
    });
  });
  sizes.observe(box);

  return () => {
    size = null;
    sizes.disconnect();
    close();
  };
}

/** Without 3D, where the still picture of each person goes: the same places. */
function stillSpots(scene, focus, view) {
  const spots = Object.fromEntries(Object.entries(scene.places).map(([id, place]) => [id, spotFor(place, view.spread)]));
  const eyeX = (spots[focus]?.x ?? 0) * (view.alone ? 1 : 0.05);
  return (id) => {
    if (!spots[id]) return null;
    const { x, z } = spots[id];
    return { head: toScreen({ x, y: PERSON, z }, view, eyeX), feet: toScreen({ x, y: 0, z }, view, eyeX) };
  };
}

const shared = (from, to, start, end) => Math.max(0, Math.min(to, end) - Math.max(from, start));

/** Puts names under feet and words above heads. */
function arrange(box, { width, height, alone }, spotOf) {
  const heads = [];
  for (const caption of box.querySelectorAll('[data-who]')) {
    const spot = spotOf(caption.dataset.who);
    caption.hidden = !spot || spot.feet.x < 44 || spot.feet.x > width - 44;
    if (!spot) continue;
    caption.style.transform = `translate(calc(${spot.feet.x.toFixed(1)}px - 50%), ${spot.feet.y.toFixed(1)}px)`;
    caption.style.setProperty('--scale', spot.feet.scale.toFixed(1));
    heads.push(spot.head);
  }
  const bubbles = [...box.querySelectorAll('[data-says]')];
  const spots = bubbles.map((bubble) => spotOf(bubble.dataset.says)?.head);
  bubbles.forEach((bubble, k) => {
    const spot = spots[k];
    bubble.hidden = !spot || (alone && k < bubbles.length - 1);
    if (!spot || bubble.hidden) return;
    const { offsetWidth: wide, offsetHeight: tall } = bubble;
    const other = spotOf(bubble.dataset.beside)?.head; // who else speaks, now or in a moment
    const { side, x } = alone
      ? { side: 'above', x: Math.min(Math.max(spot.x - wide * 0.38, 10), width - wide - 10) }
      : bestSide({ spot, other, wide, tall, width, height, heads });
    bubble.dataset.side = side;
    bubble.style.setProperty('--tail', `${(spot.x - x).toFixed(1)}px`);
    bubble.style.transform = `translate(${x.toFixed(1)}px, ${bubbleTop(spot, tall, side).toFixed(1)}px)`;
  });
}

const bubbleTop = (spot, tall, side) => Math.max(TITLE_HEIGHT, spot.y - tall + (side === 'above' ? -10 : 4));

/** To the side that hides less of anybody. Two speakers lean away from each other. */
function bestSide({ spot, other, wide, tall, width, height, heads }) {
  const right = { side: 'right', x: spot.x + 38 };
  const left = spot.x - 38 - wide > 8 ? { side: 'left', x: spot.x - 38 - wide } : { side: 'above', x: 8 };
  if (right.x + wide > width - 8) return left;
  if (other && Math.abs(other.x - spot.x) < wide + 60) return spot.x > other.x ? right : left;
  const half = height * 0.095; // of a head
  const hides = ({ side, x }) => heads.reduce((sum, head) => {
    const top = bubbleTop(spot, tall, side);
    const down = (from, to) => shared(top, top + tall, head.y + half * from, head.y + half * to);
    return sum + shared(x, x + wide, head.x - half, head.x + half) * (down(-0.4, 2) + 9 * down(0.6, 2)); // a face matters more than a hat
  }, 0);
  return hides(right) <= hides(left) ? right : left;
}
