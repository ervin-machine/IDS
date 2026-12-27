import { getSetting, setSetting } from "./db.js";
import { broadcast } from "./websocket.js";

// Global arm state. When ARMED, motion and door events become intrusion
// alerts; when DISARMED they are only logged. (Unauthorised RFID cards always
// alert regardless of arm state — an unknown card is suspicious either way.)

const DEFAULT_SCHEDULE = {
  enabled: false,
  armHour: 18, // auto-arm at 18:00 local
  armMinute: 0,
  disarmHour: 8, // auto-disarm at 08:00 local
  disarmMinute: 0,
};

let armed = false;
let schedule = { ...DEFAULT_SCHEDULE };

export async function loadSystemState() {
  armed = (await getSetting("armed")) === "true";
  const raw = await getSetting("armSchedule");
  if (raw) {
    try {
      schedule = { ...DEFAULT_SCHEDULE, ...JSON.parse(raw) };
    } catch {
      /* keep defaults */
    }
  }
}

export function isArmed() {
  return armed;
}

export function getState() {
  return { armed, schedule };
}

export async function setArmed(next, source = "manual") {
  const value = Boolean(next);
  if (value === armed) return getState();
  armed = value;
  await setSetting("armed", String(armed));
  broadcast("system", getState());
  console.log(`[system] ${armed ? "ARMED" : "DISARMED"} (${source})`);
  return getState();
}

export async function setSchedule(next) {
  schedule = { ...DEFAULT_SCHEDULE, ...next };
  await setSetting("armSchedule", JSON.stringify(schedule));
  broadcast("system", getState());
  return getState();
}

// Checked once a minute; flips arm state when the clock crosses a scheduled
// time. Compares on hour+minute so a single tick per minute is enough.
export function startScheduler() {
  setInterval(async () => {
    if (!schedule.enabled) return;
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    if (h === schedule.armHour && m === schedule.armMinute && !armed) {
      await setArmed(true, "schedule");
    } else if (h === schedule.disarmHour && m === schedule.disarmMinute && armed) {
      await setArmed(false, "schedule");
    }
  }, 60_000);
}
