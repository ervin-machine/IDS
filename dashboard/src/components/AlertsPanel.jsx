import { snapshotUrl, ackAlert } from "../api/client.js";

const TYPE_LABELS = {
  unknown_card: "Unauthorised card",
  brute_force: "Repeated attempts",
};

export default function AlertsPanel({ alerts, setAlerts }) {
  async function handleAck(id) {
    try {
      const updated = await ackAlert(id);
      setAlerts((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch {
      /* ignore — WebSocket alertAck will reconcile if it goes through */
    }
  }

  if (alerts.length === 0) {
    return <p className="muted">No security alerts. All clear.</p>;
  }

  return (
    <div className="alerts-list">
      {alerts.map((a) => (
        <div
          key={a.id}
          className={`alert-card ${a.severity} ${a.acknowledged ? "acked" : ""}`}
        >
          {a.snapshotUrl ? (
            <img className="alert-thumb" src={snapshotUrl(a.snapshotUrl)} alt="Snapshot" />
          ) : (
            <div className="alert-thumb placeholder">no photo</div>
          )}
          <div className="alert-body">
            <div className="alert-head">
              <span className={`badge sev-${a.severity}`}>{a.severity}</span>
              <span className="alert-type">{TYPE_LABELS[a.type] ?? a.type}</span>
              <span className="zone-name">{a.zoneName}</span>
              <span className="timestamp">{new Date(a.createdAt).toLocaleString()}</span>
            </div>
            <p className="alert-message">{a.message}</p>
            {a.uid && <code className="alert-uid">UID {a.uid}</code>}
          </div>
          <div className="alert-actions">
            {a.acknowledged ? (
              <span className="acked-label">✓ acknowledged</span>
            ) : (
              <button onClick={() => handleAck(a.id)}>Acknowledge</button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
