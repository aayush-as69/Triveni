// Puts names under feet, words beside heads and still pictures where their people stand.
// Sizes are measured once for each new text, and an element is only touched when it
// really has to move.
const TITLE_HEIGHT = { alone: 46, together: 50 };
const HEAD = 0.095; // half the width of a head, as a part of the height of the stage
const NARROW = 236; // a bubble this wide fits between two people
const WIDE = 480; // and this wide it is flat enough to pass above them
const PICTURE = { tall: 1.828, below: 0.113 }; // how much of the world a still picture shows, and how much of that is below the feet

export class Labels {
  constructor(box) {
    this.box = box;
    this.names = [];
    this.figures = [];
    this.bubble = null;
  }

  /** After the page or the size of the stage has changed. */
  measure() {
    const all = (kind) => [...this.box.querySelectorAll(`[data-${kind}]`)].map((element) => ({ element, id: element.dataset[kind], moved: null }));
    this.names = all('who');
    this.figures = all('figure');
    const element = this.box.querySelector('[data-says]');
    const text = `${element?.textContent} ${this.box.clientWidth}`;
    if (this.bubble?.element === element && this.bubble?.text === text) return; // still the same words
    this.bubble = element && { element, text, id: element.dataset.says, sizes: new Map(), side: null, moved: null };
  }

  /** How large the words are when they may be this wide. Each width is measured only once. */
  sizeWithin(room) {
    const { element, sizes } = this.bubble;
    if (!sizes.has(room)) {
      element.style.maxWidth = room ? `${room}px` : '';
      sizes.set(room, { wide: element.offsetWidth, tall: element.offsetHeight });
    }
    return sizes.get(room);
  }

  /** `spotOf` tells where somebody's head and feet are, in pixels, and `goalOf` where they will be once all walking is done. */
  place(spotOf, goalOf, view) {
    for (const name of this.names) {
      const feet = spotOf(name.id)?.feet;
      const hidden = !feet || feet.x < 44 || feet.x > view.width - 44;
      if (name.element.hidden !== hidden) name.element.hidden = hidden;
      if (feet) move(name, feet.x, feet.y);
    }
    for (const figure of this.figures) {
      const feet = spotOf(figure.id)?.feet;
      figure.element.hidden = !feet;
      if (feet && move(figure, feet.x, feet.y + PICTURE.below * feet.scale)) figure.element.style.height = `${(PICTURE.tall * feet.scale).toFixed(1)}px`;
    }
    if (this.bubble) this.placeBubble(spotOf(this.bubble.id)?.head, goalOf, view);
  }

  placeBubble(spot, goalOf, view) {
    const { bubble } = this;
    const { element } = bubble;
    if (element.hidden === Boolean(spot)) element.hidden = !spot;
    if (!spot) return;
    if (!view.alone && !bubble.side) this.chooseSide(goalOf, view); // once for each line, so that it stays put while people walk
    const { side, x, y, room } = view.alone ? this.above(spot, view) : this.onSide(bubble.side, bubble.room, spot, view);
    if (!move(bubble, x, y)) return;
    element.style.maxWidth = room ? `${room}px` : '';
    element.dataset.side = side;
    element.style.setProperty('--tail', `${(spot.x - x).toFixed(1)}px`);
  }

  above(spot, { width }) {
    const { wide, tall } = this.sizeWithin(null);
    return { side: 'above', x: between(10, spot.x - wide * 0.38, width - wide - 10), y: Math.max(TITLE_HEIGHT.alone, spot.y - tall - 10), room: null };
  }

  /** The side and the width that hide least of anybody. */
  chooseSide(goalOf, view) {
    const { id } = this.bubble;
    const spot = goalOf(id).head;
    const heads = this.names.map((name) => goalOf(name.id)?.head).filter(Boolean);
    const half = view.height * HEAD;
    const usual = this.sizeWithin(null).wide;
    const longer = this.sizeWithin(WIDE).wide > usual;
    const places = ['right', 'left'].flatMap((side) => {
      const space = Math.floor((side === 'right' ? view.width - spot.x : spot.x) - 8 - half * 1.15);
      const rooms = [usual > space ? Math.max(space, 170) : null];
      if (longer && space > usual) rooms.push(Math.min(space, WIDE));
      if (Math.min(usual, space) > NARROW) rooms.push(NARROW);
      return rooms.map((room) => this.onSide(side, room, spot, view));
    });
    const cost = ({ x, y, wide, tall, fits, room }) => heads.reduce((sum, head) => {
      const down = (from, to) => shared(y, y + tall, head.y + half * from, head.y + half * to);
      return sum + shared(x, x + wide, head.x - half, head.x + half) * (down(-0.4, 2) + 9 * down(0.6, 2)); // a face matters more than a hat
    }, (fits ? 0 : 1e6) + (room === NARROW ? 400 : 0)); // wide is easier to read, so narrow has to be worth it
    const { side, room } = places.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    Object.assign(this.bubble, { side, room });
  }

  onSide(side, room, spot, { width, height }) {
    const { wide, tall } = this.sizeWithin(room);
    const wish = spot.y - tall + 4;
    const y = Math.max(TITLE_HEIGHT.together, wish);
    const away = Math.min(38 + y - wish, height * HEAD * 1.15); // a tall one keeps clear of the speaker's own face
    const x = side === 'right' ? spot.x + away : spot.x - away - wide;
    return { side, room, wide, tall, y, x: between(8, x, width - 8 - wide), fits: x > 7 && x + wide < width - 7 };
  }
}

/** Moves an element, unless it is already there to within half a pixel. */
function move(item, x, y) {
  if (item.moved && Math.abs(item.moved.x - x) < 0.5 && Math.abs(item.moved.y - y) < 0.5) return false;
  item.moved = { x, y };
  item.element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  return true;
}

const between = (low, n, high) => Math.min(Math.max(n, low), high);
const shared = (from, to, start, end) => Math.max(0, Math.min(to, end) - Math.max(from, start));
