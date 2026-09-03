export default function ZoneOverview({ zones }) {
  if (!zones.length) return <p>No zones configured yet.</p>;

  return (
    <div className="zone-grid">
      {zones.map((zone) => (
        <div className="zone-card" key={zone.id}>
          <h3>{zone.name}</h3>
          <div className="zone-stream">
            {zone.cameraHost ? (
              <img src={`${zone.cameraHost}/stream`} alt={`${zone.name} live stream`} />
            ) : (
              <div className="zone-stream-placeholder">No camera configured</div>
            )}
          </div>
          <ul className="device-status">
            {zone.devices.length === 0 && <li className="muted">No device heartbeats yet</li>}
            {zone.devices.map((d) => (
              <li key={d.type}>
                <span className={`dot ${d.online ? "online" : "offline"}`} />
                {d.type} {d.online ? "online" : "offline"}
                {d.lastRssi != null && ` (RSSI ${d.lastRssi})`}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
