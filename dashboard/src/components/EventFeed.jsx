export default function EventFeed({ events }) {
  return (
    <div className="event-feed">
      {events.length === 0 && <p className="muted">No events yet.</p>}
      {events.map((event) => (
        <div className="event-row" key={event.id}>
          <span className={`badge ${event.eventType}`}>{event.eventType}</span>
          <span className="zone-name">{event.zoneName}</span>
          {event.eventType === "rfid" && (
            <span className="employee-name">{event.employeeName ?? "unknown"}</span>
          )}
          {event.eventType === "door" && <span className="door-state">{event.state}</span>}
          <span className="timestamp">{new Date(event.timestamp).toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}
