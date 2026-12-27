export default function EventFeed({ events }) {
  return (
    <div className="event-feed">
      {events.length === 0 && <p className="muted">No events yet.</p>}
      {events.map((event) => {
        const denied = event.eventType === "rfid" && (event.authorized === false || event.authorized === 0);
        return (
          <div className={`event-row ${denied ? "row-denied" : ""}`} key={event.id}>
            <span className={`badge ${event.eventType}`}>{event.eventType}</span>
            <span className="zone-name">{event.zoneName}</span>
            {event.eventType === "rfid" && (
              <span className="employee-name">
                {event.employeeName ?? "unknown"}
                {denied && <span className="deny-tag">DENIED</span>}
              </span>
            )}
            {event.eventType === "door" && <span className="door-state">{event.state}</span>}
            <span className="timestamp">{new Date(event.timestamp).toLocaleString()}</span>
          </div>
        );
      })}
    </div>
  );
}
