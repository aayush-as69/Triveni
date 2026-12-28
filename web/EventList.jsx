// The full record, newest job first. Inside a job, events stay in order.
import { useState } from 'react';
import { useWide } from './layout.jsx';

const RECENT = 8;
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour12: false });

export function EventList({ events }) {
  const groups = [];
  for (const event of events) {
    if (groups.at(-1)?.id !== event.jobId) groups.push({ id: event.jobId, events: [] });
    groups.at(-1).events.push(event);
  }
  const wide = useWide();
  const newestFirst = groups.toReversed();
  const current = wide ? newestFirst.shift() : null; // on a phone every job starts folded
  return (
    <section className="events" aria-labelledby="events-title">
      <h2 id="events-title">What happened, in order</h2>
      {groups.length === 0 && <p className="empty">No events yet. Every decision, message and score change will be listed here.</p>}
      {current && <Current key={current.events[0].seq} group={current} />}
      {newestFirst.map((group) => <Earlier key={group.events[0].seq} group={group} />)}
    </section>
  );
}

const nameGroup = ({ id }) => id ?? 'Without a job';

/** Its rows are only made when somebody opens it, so a long session stays quick. */
function Earlier({ group }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{nameGroup(group)} <span className="hint">{group.events.length} events. {group.events.findLast((e) => e.kind === 'final')?.action}</span></summary>
      {open && <Events events={group.events} />}
    </details>
  );
}

function Current({ group }) {
  const [all, setAll] = useState(false);
  const { events } = group;
  const hidden = all ? 0 : Math.max(0, events.length - RECENT);
  return (
    <>
      <div className="events-head"><h3>{nameGroup(group)}</h3>{events.length > RECENT && <button type="button" onClick={() => setAll(!all)}>{all ? `Show only the last ${RECENT}` : `Show all ${events.length} events`}</button>}</div>
      <Events events={events.slice(hidden)} />
    </>
  );
}

function Events({ events }) {
  return (
    <ol>
      {events.map((e) => (
        <li key={e.seq} className={e.tone}>
          <span className="seq">{e.seq}</span>
          <time dateTime={e.time}>{time(e.time)}</time>
          <strong>{e.actor}</strong>
          <span className="what">{e.action}</span>
          <span className="why">{e.reason}</span>
          <span className="delta">{e.delta && `${e.delta.before} → ${e.delta.after}`}</span>
        </li>
      ))}
    </ol>
  );
}
