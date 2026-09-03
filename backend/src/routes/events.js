import { Router } from "express";
import { listEvents, listSnapshots } from "../db.js";

export const eventsRouter = Router();

eventsRouter.get("/", (req, res) => {
  const { zone, eventType, limit } = req.query;
  const events = listEvents({
    zone,
    eventType,
    limit: limit ? Number(limit) : undefined,
  });
  res.json(events);
});

eventsRouter.get("/snapshots", (req, res) => {
  const { zone, limit } = req.query;
  const snapshots = listSnapshots({ zone, limit: limit ? Number(limit) : undefined }).map(
    (s) => ({ ...s, url: `/snapshots/${s.filePath}` })
  );
  res.json(snapshots);
});
