export default function RfidLog({ events }) {
  const rfidEvents = events.filter((e) => e.eventType === "rfid");

  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>Employee</th>
          <th>UID</th>
          <th>Zone</th>
          <th>Timestamp</th>
        </tr>
      </thead>
      <tbody>
        {rfidEvents.length === 0 && (
          <tr>
            <td colSpan={4} className="muted">
              No RFID scans yet.
            </td>
          </tr>
        )}
        {rfidEvents.map((e) => {
          const denied = e.authorized === false || e.authorized === 0;
          return (
            <tr key={e.id} className={denied ? "row-denied" : ""}>
              <td>
                {e.employeeName ?? "unknown"}
                {denied && <span className="deny-tag">DENIED</span>}
              </td>
              <td>{e.uid}</td>
              <td>{e.zoneName}</td>
              <td>{new Date(e.timestamp).toLocaleString()}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
