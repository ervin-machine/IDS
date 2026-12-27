import { useEffect, useState } from "react";
import { getZones, getToken, logout, setUnauthorizedHandler } from "./api/client.js";
import { useLiveFeed } from "./hooks/useLiveFeed.js";
import ZoneOverview from "./components/ZoneOverview.jsx";
import EventFeed from "./components/EventFeed.jsx";
import SnapshotGallery from "./components/SnapshotGallery.jsx";
import RfidLog from "./components/RfidLog.jsx";
import EmployeeManager from "./components/EmployeeManager.jsx";
import AlertsPanel from "./components/AlertsPanel.jsx";
import SystemControl from "./components/SystemControl.jsx";
import SosButton from "./components/SosButton.jsx";
import Login from "./components/Login.jsx";
import "./App.css";

const TABS = ["Zones", "Alerts", "Live feed", "Snapshots", "RFID log", "Employees"];

export default function App() {
  const [authed, setAuthed] = useState(Boolean(getToken()));

  useEffect(() => {
    // When any request gets a 401, drop back to the login screen.
    setUnauthorizedHandler(() => setAuthed(false));
  }, []);

  if (!authed) return <Login onLogin={() => setAuthed(true)} />;
  return <Dashboard onLogout={() => setAuthed(false)} />;
}

function Dashboard({ onLogout }) {
  const [tab, setTab] = useState(TABS[0]);
  const [zones, setZones] = useState([]);
  const { events, snapshots, alerts, setAlerts, system, setSystem, connected } = useLiveFeed();

  const unackedCount = alerts.filter((a) => !a.acknowledged).length;

  useEffect(() => {
    getZones().then(setZones).catch(() => {});
  }, [events]);

  function handleLogout() {
    logout();
    onLogout();
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>IDS Dashboard</h1>
        <div className="header-right">
          <SosButton />
          <SystemControl system={system} setSystem={setSystem} />
          <span className={`ws-status ${connected ? "online" : "offline"}`}>
            {connected ? "live" : "disconnected"}
          </span>
          <button className="logout-btn" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t} className={t === tab ? "active" : ""} onClick={() => setTab(t)}>
            {t}
            {t === "Alerts" && unackedCount > 0 && (
              <span className="tab-badge">{unackedCount}</span>
            )}
          </button>
        ))}
      </nav>

      <main>
        {tab === "Zones" && <ZoneOverview zones={zones} />}
        {tab === "Alerts" && <AlertsPanel alerts={alerts} setAlerts={setAlerts} />}
        {tab === "Live feed" && <EventFeed events={events} />}
        {tab === "Snapshots" && <SnapshotGallery snapshots={snapshots} zones={zones} />}
        {tab === "RFID log" && <RfidLog events={events} />}
        {tab === "Employees" && <EmployeeManager />}
      </main>
    </div>
  );
}
