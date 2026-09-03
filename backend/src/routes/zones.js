import { Router } from "express";
import { listZones, listDevices } from "../db.js";

export const zonesRouter = Router();

zonesRouter.get("/", (req, res) => {
  const zones = listZones();
  const devices = listDevices();
  const now = Date.now();
  const withStatus = zones.map((zone) => ({
    ...zone,
    devices: devices
      .filter((d) => d.zoneName === zone.name)
      .map((d) => ({
        type: d.type,
        lastSeenAt: d.lastSeenAt,
        lastRssi: d.lastRssi,
        online: d.lastSeenAt ? now - new Date(d.lastSeenAt).getTime() < 90_000 : false,
      })),
  }));
  res.json(withStatus);
});
