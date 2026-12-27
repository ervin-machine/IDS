import { createAlert } from "./db.js";
import { broadcast } from "./websocket.js";
import { notifyAlert } from "./notifier.js";

function withUrl(alert) {
  return {
    ...alert,
    snapshotUrl: alert.snapshotPath ? `/snapshots/${alert.snapshotPath}` : null,
  };
}

// Single entry point for raising an alert: persist it, push it to dashboards,
// and fire off notifications. Returns the stored alert (with snapshotUrl).
export async function raiseAlert(data) {
  const alert = withUrl(await createAlert(data));
  broadcast("alert", alert);
  notifyAlert(alert); // fire-and-forget
  console.warn(`[alert] ${alert.type}: ${alert.message}`);
  return alert;
}

// Re-broadcast an already-raised alert (e.g. after a snapshot is attached).
export function broadcastAlertUpdate(alert) {
  broadcast("alert", withUrl(alert));
}
