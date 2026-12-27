import { Router } from "express";
import { listEvents, listSnapshots } from "../db.js";

export const eventsRouter = Router();

eventsRouter.get("/", async (req, res) => {
  const { zone, eventType, limit } = req.query;
  const events = await listEvents({
    zone,
    eventType,
    limit: limit ? Number(limit) : undefined,
  });
  res.json(events);
});

eventsRouter.get("/snapshots", async (req, res) => {
  const { zone, limit } = req.query;
  const rows = await listSnapshots({ zone, limit: limit ? Number(limit) : undefined });
  const snapshots = rows.map((s) => ({ ...s, url: `/snapshots/${s.filePath}` }));
  res.json(snapshots);
});
