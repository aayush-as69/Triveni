// Only used online, on Render. One server then serves many strangers, so each of them gets
// a desk of their own, found through a random cookie that only their browser holds. Nobody
// can see, stop or reset somebody else's.
import { randomUUID } from 'node:crypto';
import { Desk } from './desk.js';

const COOKIE = '__Host-triveni'; // this prefix makes the browser refuse it from any other address

export class Visitors {
  #desks = new Map(); // ticket → { desk, seen }, the one used longest ago first

  constructor({ host, most = 200, idle = 30 * 60_000, now = Date.now, openDesk = () => new Desk() }) {
    Object.assign(this, { host, most, idle, now, openDesk });
  }

  /** Only our own page, at its public address, may use a desk. */
  allows({ host, origin, 'sec-fetch-site': from = 'none' }) {
    return host === this.host && (!origin || origin === `https://${this.host}`) && ['same-origin', 'none'].includes(from);
  }

  /** The visitor's desk. A new visitor, or one whose desk is gone, gets a new desk and a new ticket. */
  deskFor(req, res) {
    let ticket = req.headers.cookie?.match(/(?:^|; )__Host-triveni=([\w-]+)/)?.[1];
    let desk = this.#desks.get(ticket)?.desk;
    if (!desk) {
      ticket = randomUUID(); // never one the browser made up
      desk = this.openDesk();
      res.setHeader('set-cookie', `${COOKIE}=${ticket}; Path=/; Secure; HttpOnly; SameSite=Strict`);
    }
    this.#desks.delete(ticket); // so that it moves to the end
    this.#desks.set(ticket, { desk, seen: this.now() });
    this.#makeRoom();
    return desk;
  }

  /** Memory is limited, so a desk nobody has used for a while goes, and its run stops. */
  #makeRoom() {
    for (const [ticket, { desk, seen }] of this.#desks) {
      if (this.#desks.size <= this.most && this.now() - seen < this.idle) return;
      desk.stop();
      this.#desks.delete(ticket);
    }
  }
}
