import mqtt from "mqtt";
import fs from "node:fs";
import path from "node:path";
import {
  getZoneByName,
  listZones,
  insertEvent,
  insertSnapshot,
  getEmployeeByUid,
  touchDevice,
  updateAlertSnapshot,
  listDevices,
  snapshotsDir,
} from "./db.js";
import { broadcast } from "./websocket.js";
import { raiseAlert, broadcastAlertUpdate } from "./alertService.js";
import { isArmed } from "./systemState.js";
import { markDeviceStatus } from "./offlineMonitor.js";

const TOPIC_RE = /^ids\/([^/]+)\/([^/]+)$/;

// Brute-force detection: several unknown cards tried in one zone within a short
// window escalates from a per-scan "warning" to a single "critical" alert.
const BRUTE_WINDOW_MS = 60_000;
const BRUTE_THRESHOLD = 3;
const unknownScanTimes = new Map(); // zoneName -> [timestamps]
const lastBruteAlertAt = new Map(); // zoneName -> timestamp

// How long an authorised scan holds the door "open" before it auto-closes.
const DOOR_OPEN_MS = 10_000;

let mqttClient = null;

export function startMqttSubscriber(mqttUrl) {
  const options = {};
  if (process.env.MQTT_USERNAME) {
    options.username = process.env.MQTT_USERNAME;
    options.password = process.env.MQTT_PASSWORD;
  }
  const client = mqtt.connect(mqttUrl, options);
  mqttClient = client;

  client.on("connect", () => {
    console.log(`[mqtt] connected to ${mqttUrl}`);
    client.subscribe("ids/+/+");
  });

  client.on("reconnect", () => console.log("[mqtt] reconnecting..."));
  client.on("error", (err) => console.error("[mqtt] error:", err.message));

  client.on("message", async (topic, payloadBuf) => {
    const match = topic.match(TOPIC_RE);
    if (!match) return;
    const [, zoneName, topicEventType] = match;

    // Don't react to commands the backend itself publishes to the sensors.
    if (topicEventType === "cmd") return;

    let message;
    try {
      message = JSON.parse(payloadBuf.toString());
    } catch {
      console.warn(`[mqtt] ignoring non-JSON payload on ${topic}`);
      return;
    }

    const zone = await getZoneByName(zoneName);
    if (!zone) {
      console.warn(`[mqtt] unknown zone "${zoneName}", ignoring event`);
      return;
    }

    const eventType = message.eventType ?? topicEventType;

    try {
      if (eventType === "heartbeat") return handleHeartbeat(zone, message);
      if (eventType === "status") return handleStatus(zone, message);
      if (eventType === "motion") return handleMotion(client, zone, message);
      if (eventType === "door") return handleDoor(client, zone, message);
      if (eventType === "rfid") return handleRfid(client, zone, message);
      //if (eventType === "buzzer")
    } catch (err) {
      console.error(`[mqtt] handler error on ${topic}:`, err.message);
      return;
    }

    console.warn(`[mqtt] unhandled eventType "${eventType}" on ${topic}`);
  });

  return client;
}

async function handleHeartbeat(zone, message) {
  const type = message.deviceType ?? "sensor";
  await touchDevice({ zoneId: zone.id, type, rssi: message.payload?.rssi });
  // A heartbeat also means the device is online — clear any offline flag.
  markDeviceStatus(await listDevices(), zone.id, type, true);
}

// Explicit online/offline (MQTT last-will on drop, or on (re)connect).
async function handleStatus(zone, message) {
  const type = message.deviceType ?? "sensor";
  const online = (message.status ?? message.payload?.status) === "online";
  if (online) await touchDevice({ zoneId: zone.id, type }); // ensure the row exists
  await markDeviceStatus(await listDevices(), zone.id, type, online);
}

async function handleMotion(client, zone, message) {
  const event = await insertEvent({
    zoneId: zone.id,
    eventType: "motion",
    timestamp: message.timestamp,
  });
  broadcast("event", event);

  if (isArmed()) {
    const alert = await raiseAlert({
      zoneId: zone.id,
      type: "motion",
      severity: "critical",
      message: `Motion detected in ${zone.name} while armed`,
      eventId: event.id,
    });
    publishCommand(client, zone.name, { cmd: "alarm", pattern: "intruder" });
    attachSnapshot(zone, event, alert.id);
  } else {
    captureSnapshot(zone, event).catch((err) =>
      console.error(`[mqtt] snapshot capture failed for zone ${zone.name}:`, err.message)
    );
  }
}

async function handleDoor(client, zone, message) {
  const state = message.payload?.state;
  const event = await insertEvent({
    zoneId: zone.id,
    eventType: "door",
    state,
    timestamp: message.timestamp,
  });
  broadcast("event", event);

  if (isArmed() && state === "open") {
    await raiseAlert({
      zoneId: zone.id,
      type: "door",
      severity: "critical",
      message: `Door opened in ${zone.name} while armed`,
      eventId: event.id,
    });
    publishCommand(client, zone.name, { cmd: "alarm", pattern: "intruder" });
  }
}

async function handleRfid(client, zone, message) {
  const uid = message.payload?.uid;
  const employee = uid ? await getEmployeeByUid(uid) : null;
  const authorized = Boolean(employee);

  const event = await insertEvent({
    zoneId: zone.id,
    eventType: "rfid",
    uid,
    employeeName: employee ? employee.name : "unknown",
    authorized,
    timestamp: message.timestamp,
  });
  broadcast("event", event);

  if (authorized) {
    // Known card — grant access: log the door opening, then auto-close it
    // after the unlock window so the feed shows "<zone> door open" then closed.
    await openDoorForAccess(zone, employee, message.timestamp);
    return;
  }

  // --- Unauthorised card: always a security event, armed or not --------------
  const alert = await raiseAlert({
    zoneId: zone.id,
    type: "unknown_card",
    severity: "warning",
    message: `Unauthorised card ${uid ?? "(no UID)"} scanned in ${zone.name}`,
    uid,
    eventId: event.id,
  });
  publishCommand(client, zone.name, { cmd: "alarm", pattern: "intruder" });

  await maybeBruteForceAlert(zone, uid);
  attachSnapshot(zone, event, alert.id);
}

// An authorised card unlocks the door: log a "door open" event immediately,
// then a "door closed" event once the unlock window elapses. These are logged
// directly (not routed through handleDoor) so a granted entry never trips the
// armed-door intruder alert.
async function openDoorForAccess(zone, employee, timestamp) {
  const openEvent = await insertEvent({
    zoneId: zone.id,
    eventType: "door",
    state: "open",
    employeeName: employee?.name,
    timestamp,
  });
  broadcast("event", openEvent);

  setTimeout(async () => {
    try {
      const closeEvent = await insertEvent({
        zoneId: zone.id,
        eventType: "door",
        state: "closed",
        employeeName: employee?.name,
        timestamp: new Date().toISOString(),
      });
      broadcast("event", closeEvent);
    } catch (err) {
      console.error(`[mqtt] door auto-close failed for zone ${zone.name}:`, err.message);
    }
  }, DOOR_OPEN_MS);
}

// Records this unknown scan and, if too many happened in the zone within the
// window, raises one escalated "critical" alert (rate-limited to the window).
export async function maybeBruteForceAlert(zone, uid) {
  const now = Date.now();
  const recent = (unknownScanTimes.get(zone.name) ?? []).filter(
    (t) => now - t < BRUTE_WINDOW_MS
  );
  recent.push(now);
  unknownScanTimes.set(zone.name, recent);

  if (recent.length < BRUTE_THRESHOLD) return;
  const lastAlert = lastBruteAlertAt.get(zone.name) ?? 0;
  if (now - lastAlert < BRUTE_WINDOW_MS) return; // already alerted this window
  lastBruteAlertAt.set(zone.name, now);

  await raiseAlert({
    zoneId: zone.id,
    type: "brute_force",
    severity: "critical",
    message: `${recent.length} unauthorised cards tried in ${zone.name} within ${
      BRUTE_WINDOW_MS / 1000
    }s — possible break-in attempt`,
    uid,
  });
}

export async function soundSos() {
  const zones = await listZones();
  if (!mqttClient?.connected) return null;
  for (const zone of zones) {
    publishCommand(mqttClient, zone.name, { cmd: "alarm", pattern: "intruder" });
  }
  return zones.map((zone) => zone.name);
}

function publishCommand(client, zoneName, payload) {
  client.publish(`ids/${zoneName}/cmd`, JSON.stringify(payload), { qos: 1 });
}

// Captures a snapshot in the background and attaches it to an existing alert,
// so an offline/slow camera never delays the alert or the alarm.
function attachSnapshot(zone, event, alertId) {
  captureSnapshot(zone, event)
    .then(async (snapshot) => {
      if (!snapshot) return;
      const updated = await updateAlertSnapshot(alertId, snapshot.id);
      if (updated) broadcastAlertUpdate(updated);
    })
    .catch((err) =>
      console.error(`[mqtt] alert snapshot failed for zone ${zone.name}:`, err.message)
    );
}

// Fetches a JPEG from the zone's camera, stores it, links it to the event, and
// broadcasts it. Returns the snapshot row (or null if the zone has no camera).
async function captureSnapshot(zone, event) {
  if (!zone.cameraHost) return null;
  // Fail fast if the camera is slow/offline so nothing downstream stalls.
  const res = await fetch(`${zone.cameraHost}/capture`, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`camera returned ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());

  const fileName = `${zone.name}-${event.id}-${Date.now()}.jpg`;
  fs.writeFileSync(path.join(snapshotsDir, fileName), buffer);

  const snapshot = await insertSnapshot({
    eventId: event.id,
    zoneId: zone.id,
    filePath: fileName,
  });
  broadcast("snapshot", { ...snapshot, url: `/snapshots/${snapshot.filePath}` });
  return snapshot;
}
