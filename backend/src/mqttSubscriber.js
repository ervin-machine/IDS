import mqtt from "mqtt";
import fs from "node:fs";
import path from "node:path";
import {
  getZoneByName,
  insertEvent,
  insertSnapshot,
  getEmployeeByUid,
  touchDevice,
  snapshotsDir,
} from "./db.js";
import { broadcast } from "./websocket.js";

const TOPIC_RE = /^ids\/([^/]+)\/([^/]+)$/;

export function startMqttSubscriber(mqttUrl) {
  const client = mqtt.connect(mqttUrl);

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

    let message;
    try {
      message = JSON.parse(payloadBuf.toString());
    } catch {
      console.warn(`[mqtt] ignoring non-JSON payload on ${topic}`);
      return;
    }

    const zone = getZoneByName(zoneName);
    if (!zone) {
      console.warn(`[mqtt] unknown zone "${zoneName}", ignoring event`);
      return;
    }

    const eventType = message.eventType ?? topicEventType;

    if (eventType === "heartbeat") {
      touchDevice({
        zoneId: zone.id,
        type: message.deviceType ?? "sensor",
        rssi: message.payload?.rssi,
      });
      return;
    }

    if (eventType === "motion") {
      const event = insertEvent({
        zoneId: zone.id,
        eventType: "motion",
        timestamp: message.timestamp,
      });
      broadcast("event", event);
      captureSnapshot(zone, event).catch((err) =>
        console.error(`[mqtt] snapshot capture failed for zone ${zoneName}:`, err.message)
      );
      return;
    }

    if (eventType === "door") {
      const event = insertEvent({
        zoneId: zone.id,
        eventType: "door",
        state: message.payload?.state,
        timestamp: message.timestamp,
      });
      broadcast("event", event);
      return;
    }

    if (eventType === "rfid") {
      const uid = message.payload?.uid;
      const employee = uid ? getEmployeeByUid(uid) : null;
      const event = insertEvent({
        zoneId: zone.id,
        eventType: "rfid",
        uid,
        employeeName: employee ? employee.name : "unknown",
        timestamp: message.timestamp,
      });
      broadcast("event", event);
      return;
    }

    console.warn(`[mqtt] unhandled eventType "${eventType}" on ${topic}`);
  });

  return client;
}

async function captureSnapshot(zone, event) {
  if (!zone.cameraHost) return;
  const res = await fetch(`${zone.cameraHost}/capture`);
  if (!res.ok) throw new Error(`camera returned ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());

  const fileName = `${zone.name}-${event.id}-${Date.now()}.jpg`;
  fs.writeFileSync(path.join(snapshotsDir, fileName), buffer);

  const snapshot = insertSnapshot({
    eventId: event.id,
    zoneId: zone.id,
    filePath: fileName,
  });
  broadcast("snapshot", { ...snapshot, url: `/snapshots/${snapshot.filePath}` });
}
