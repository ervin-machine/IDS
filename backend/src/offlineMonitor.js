import { listDevices } from "./db.js";
import { raiseAlert } from "./alertService.js";
import { broadcast } from "./websocket.js";

// A device is "offline" if no heartbeat (or an explicit offline status) within
// this window. The sensor firmware's MQTT last-will makes a hard drop instant;
// this periodic sweep is the backstop (and covers power loss, crashes, etc.).
const OFFLINE_AFTER_MS = Number(process.env.OFFLINE_AFTER_MS || 90_000);
const CHECK_INTERVAL_MS = 30_000;

const offline = new Set(); // device ids currently flagged offline

function key(d) {
  return d.id;
}

async function flagOffline(device, reason) {
  if (offline.has(key(device))) return;
  offline.add(key(device));
  broadcast("deviceStatus", { deviceId: device.id, zoneName: device.zoneName, online: false });
  await raiseAlert({
    zoneId: device.zoneId,
    type: "device_offline",
    severity: "warning",
    message: `${device.type} in ${device.zoneName} went offline (${reason})`,
  });
}

function flagOnline(device) {
  if (!offline.has(key(device))) return;
  offline.delete(key(device));
  broadcast("deviceStatus", { deviceId: device.id, zoneName: device.zoneName, online: true });
  console.log(`[offline] ${device.type} in ${device.zoneName} is back online`);
}

// Called by the MQTT subscriber when a device publishes an explicit offline/
// online status (last-will or on-connect), for instant detection.
export async function markDeviceStatus(devices, zoneId, type, online) {
  const device = devices.find((d) => d.zoneId === zoneId && d.type === type);
  if (!device) return;
  if (online) flagOnline(device);
  else await flagOffline(device, "last-will");
}

export function startOfflineMonitor() {
  setInterval(async () => {
    let devices;
    try {
      devices = await listDevices();
    } catch (err) {
      console.error("[offline] device check failed:", err.message);
      return;
    }
    const now = Date.now();
    for (const d of devices) {
      const last = d.lastSeenAt ? new Date(d.lastSeenAt).getTime() : 0;
      const stale = now - last > OFFLINE_AFTER_MS;
      if (stale) await flagOffline(d, "no heartbeat");
      else flagOnline(d);
    }
  }, CHECK_INTERVAL_MS);
}
