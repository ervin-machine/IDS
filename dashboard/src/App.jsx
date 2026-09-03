import { useEffect, useState } from "react";
import { getZones } from "./api/client.js";
import { useLiveFeed } from "./hooks/useLiveFeed.js";
import ZoneOverview from "./components/ZoneOverview.jsx";
import EventFeed from "./components/EventFeed.jsx";
import SnapshotGallery from "./components/SnapshotGallery.jsx";
import RfidLog from "./components/RfidLog.jsx";
import EmployeeManager from "./components/EmployeeManager.jsx";
import "./App.css";

const TABS = ["Zones", "Live feed", "Snapshots", "RFID log", "Employees"];

export default function App() {
  const [tab, setTab] = useState(TABS[0]);
  const [zones, setZones] = useState([]);
  const { events, snapshots, connected } = useLiveFeed();

  useEffect(() => {
    getZones().then(setZones).catch(() => {});
  }, [events]);

  return (
    <div className="app">
      <header className="app-header">
        <h1>IDS Dashboard</h1>
        <span className={`ws-status ${connected ? "online" : "offline"}`}>
          {connected ? "live" : "disconnected"}
        </span>
      </header>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t} className={t === tab ? "active" : ""} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>

      <main>
        {tab === "Zones" && <ZoneOverview zones={zones} />}
        {tab === "Live feed" && <EventFeed events={events} />}
        {tab === "Snapshots" && <SnapshotGallery snapshots={snapshots} zones={zones} />}
        {tab === "RFID log" && <RfidLog events={events} />}
        {tab === "Employees" && <EmployeeManager />}
      </main>
    </div>
  );
}
