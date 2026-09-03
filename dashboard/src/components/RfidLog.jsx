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
        {rfidEvents.map((e) => (
          <tr key={e.id}>
            <td>{e.employeeName ?? "unknown"}</td>
            <td>{e.uid}</td>
            <td>{e.zoneName}</td>
            <td>{new Date(e.timestamp).toLocaleString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
