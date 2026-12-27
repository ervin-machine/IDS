import { useState } from "react";
import { setArmed as apiSetArmed, setSchedule as apiSetSchedule } from "../api/client.js";

function pad(n) {
  return String(n).padStart(2, "0");
}

export default function SystemControl({ system, setSystem }) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sched, setSched] = useState(null);

  function startEditing() {
    setSched(system.schedule);
    setEditing(true);
  }

  async function toggleArmed() {
    setBusy(true);
    try {
      setSystem(await apiSetArmed(!system.armed));
    } finally {
      setBusy(false);
    }
  }

  async function saveSchedule(e) {
    e.preventDefault();
    setSystem(await apiSetSchedule(sched));
    setEditing(false);
  }

  const s = system.schedule;

  return (
    <div className="system-control">
      <button
        className={`arm-toggle ${system.armed ? "armed" : "disarmed"}`}
        onClick={toggleArmed}
        disabled={busy}
      >
        {system.armed ? "● ARMED" : "○ DISARMED"}
      </button>

      {s && !editing && (
        <span className="schedule-note">
          {s.enabled
            ? `auto: arm ${pad(s.armHour)}:${pad(s.armMinute)} · disarm ${pad(
                s.disarmHour
              )}:${pad(s.disarmMinute)}`
            : "schedule off"}
          <button className="link-btn" onClick={startEditing}>
            edit
          </button>
        </span>
      )}

      {editing && sched && (
        <form className="schedule-form" onSubmit={saveSchedule}>
          <label>
            <input
              type="checkbox"
              checked={sched.enabled}
              onChange={(e) => setSched({ ...sched, enabled: e.target.checked })}
            />
            auto
          </label>
          <span>
            arm
            <input
              type="time"
              value={`${pad(sched.armHour)}:${pad(sched.armMinute)}`}
              onChange={(e) => {
                const [h, m] = e.target.value.split(":").map(Number);
                setSched({ ...sched, armHour: h, armMinute: m });
              }}
            />
          </span>
          <span>
            disarm
            <input
              type="time"
              value={`${pad(sched.disarmHour)}:${pad(sched.disarmMinute)}`}
              onChange={(e) => {
                const [h, m] = e.target.value.split(":").map(Number);
                setSched({ ...sched, disarmHour: h, disarmMinute: m });
              }}
            />
          </span>
          <button type="submit">Save</button>
          <button type="button" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
