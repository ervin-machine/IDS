import { Router } from "express";
import { listAlerts, acknowledgeAlert, countUnacknowledgedAlerts } from "../db.js";
import { broadcast } from "../websocket.js";

export const alertsRouter = Router();

function withUrl(alert) {
  return {
    ...alert,
    snapshotUrl: alert.snapshotPath ? `/snapshots/${alert.snapshotPath}` : null,
  };
}

alertsRouter.get("/", async (req, res) => {
  const { limit, unacknowledged } = req.query;
  const alerts = await listAlerts({
    limit: limit ? Number(limit) : undefined,
    onlyUnacknowledged: unacknowledged === "true",
  });
  res.json(alerts.map(withUrl));
});

alertsRouter.get("/count", async (req, res) => {
  res.json({ unacknowledged: await countUnacknowledgedAlerts() });
});

alertsRouter.post("/:id/ack", async (req, res) => {
  const alert = await acknowledgeAlert(Number(req.params.id));
  if (!alert) return res.status(404).json({ error: "alert not found" });
  const withU = withUrl(alert);
  broadcast("alertAck", withU);
  res.json(withU);
});
