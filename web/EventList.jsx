const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour12: false });

export function EventList({ events }) {
  return (
    <section className="events" aria-labelledby="events-title">
      <h2 id="events-title">What happened, in order</h2>
      {events.length === 0 ? <p className="empty">No events yet. Every decision, message and score change will be listed here.</p> : (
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
      )}
    </section>
  );
}
