// The team on stage, with their words and names as ordinary text on top. The 3D part
// loads on its own. Until a character is ready, and always without WebGL, a still picture
// stands in the same place, so nothing a person needs to read depends on the graphics.
import { Component, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { signed } from '../network.js';
import { Labels } from './labels.js';
import { spotFor, standing, viewFor } from './places.js';
import { isPicture } from './quality.js';

const PICTURES = import.meta.glob('./portraits/*.webp', { query: '?url', import: 'default', eager: true });
export const portrait = (id) => PICTURES[`./portraits/${id}-head.webp`];
const figure = (id) => PICTURES[`./portraits/${id}.webp`];

const FIRST = ['disha', 'daksh', 'sakshi']; // the three who do a normal job, so the 3D part starts with them
const DEPTH = { bench: 0, behind: 0, guest: 1, left: 2, middle: 2, right: 2 }; // still pictures further back are drawn first
const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
const canDraw = () => Boolean(document.createElement('canvas').getContext('webgl2'));

/** A line in Hindi, in English or in both. The first one is the larger. */
export function Words({ line: { hi, en }, language }) {
  return <>{language !== 'en' && <span lang="hi">{hi}</span>}{language !== 'hi' && <span>{en}</span>}</>;
}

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

/** `theatre` is a ref that holds the 3D part while it runs. `soon` may be needed next. */
function Team({ scene, language, quality, theatre, soon, onSelect, children, flat }) {
  const box = useRef(null);
  const canvas = useRef(null);
  const labels = useRef(null);
  const [mode, setMode] = useState('pictures'); // 'live' once the 3D team is on
  const [view, setView] = useState(null);
  const [cast, setCast] = useState({ ids: [], level: null }); // who the 3D part can draw, and at which quality
  const { speech } = scene;
  const present = scene.captions.filter((c) => c.place);
  const pictured = present.filter(({ id, place }) => mode === 'pictures' || !cast.ids.includes(id) || isPicture(cast.level, place));

  useEffect(() => openStage({ box: box.current, canvas: canvas.current, labels: labels.current, theatre, quality, setMode, setView, setCast, flat }), [flat]);

  useEffect(() => {
    if (mode === 'live' && theatre.current.quality !== quality) theatre.current.choose(quality);
  }, [quality, mode]);

  // Tell the stage what is true now. It works out how to get there. Names and words are
  // put in place before anything is painted, so a new bubble never flashes in a corner.
  useLayoutEffect(() => {
    const live = theatre.current;
    if (live) {
      const waiting = Object.keys(scene.places).filter((id) => !isPicture(cast.level, scene.places[id].at));
      live.show(scene);
      live.expect([...scene.next, soon, ...waiting].filter(Boolean));
    }
    labels.current ??= new Labels(box.current);
    labels.current.measure();
    if (view && live) labels.current.place((id) => live.screenSpot(id), (id) => live.goalSpot(id), view);
    else if (view) labels.current.place(stillSpots(scene, view), stillSpots(scene, view), view);
  });

  return (
    <div className={`stage ${mode} ${view?.tight ? 'tight' : ''}`} ref={box} role="group" aria-label="The team">
      {children}
      {pictured.sort((a, b) => DEPTH[a.place] - DEPTH[b.place]).map(({ id }) => <img key={id} className="figure" data-figure={id} src={figure(id)} alt="" />)}
      <canvas ref={canvas} aria-hidden="true" />
      {present.map((c) => (
        <button type="button" key={c.id} className={`caption ${c.place} ${c.bad ? 'bad' : ''}`} data-who={c.id} onClick={() => onSelect(c.id)}>
          <strong>{c.name} <span lang="hi">{c.hindi}</span></strong>
          <span className="role">{c.role}</span>
          {c.score !== null && <span className="trust">Trust {c.score}{c.change !== 0 && <b className={c.change > 0 ? 'up' : 'down'}>{signed(c.change)}</b>}</span>}
          {c.note && <span className="note">{c.note}</span>}
        </button>
      ))}
      {speech && <p key={speech.key} className="bubble" data-says={speech.by}><Words line={speech} language={language} /></p>}
      {scene.stars && <Stars {...scene.stars} />}
    </div>
  );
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
function openStage({ box, canvas, labels, theatre, quality, setMode, setView, setCast, flat }) {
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
    const opened = new Theatre(canvas, {
      still: prefersStill.matches, quality,
      onMove: () => labels.place((id) => opened.screenSpot(id), (id) => opened.goalSpot(id), opened.view),
      onArrive: (id) => setCast((cast) => ({ ...cast, ids: [...cast.ids, id] })),
      onLevel: (level) => setCast((cast) => ({ ...cast, level })),
    });
    live = opened;
    canvas.addEventListener('webglcontextlost', usePictures);
    await opened.open(FIRST);
    if (live !== opened) return;
    opened.resize(size.width, size.height); // it must know its size before anybody is shown
    theatre.current = opened;
    seen.observe(box);
    setMode('live');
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
function stillSpots({ places, focus }, view) {
  const spots = Object.fromEntries(Object.entries(places).map(([id, place]) => [id, spotFor(place, view.spread)]));
  const eyeX = (spots[focus]?.x ?? 0) * (view.alone ? 1 : 0.05);
  return (id) => spots[id] && standing(spots[id], view, eyeX);
}
