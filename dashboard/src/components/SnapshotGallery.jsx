import { useMemo, useState } from "react";
import { snapshotUrl } from "../api/client.js";

export default function SnapshotGallery({ snapshots, zones }) {
  const [zoneFilter, setZoneFilter] = useState("all");

  const filtered = useMemo(
    () =>
      zoneFilter === "all" ? snapshots : snapshots.filter((s) => s.zoneName === zoneFilter),
    [snapshots, zoneFilter]
  );

  return (
    <div>
      <div className="filter-bar">
        <label>
          Zone:{" "}
          <select value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)}>
            <option value="all">All zones</option>
            {zones.map((z) => (
              <option key={z.id} value={z.name}>
                {z.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="snapshot-grid">
        {filtered.length === 0 && <p className="muted">No snapshots yet.</p>}
        {filtered.map((s) => (
          <figure className="snapshot-card" key={s.id}>
            <img src={snapshotUrl(s.url)} alt={`Motion snapshot in ${s.zoneName}`} />
            <figcaption>
              {s.zoneName} — {new Date(s.createdAt).toLocaleString()}
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
