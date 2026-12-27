import { Router } from "express";
import multer from "multer";
import { getZoneByName, insertSnapshot, snapshotsDir } from "../db.js";
import { broadcast } from "../websocket.js";

const storage = multer.diskStorage({
  destination: snapshotsDir,
  filename: (req, file, cb) => {
    const zone = req.body.zone ?? "unknown";
    cb(null, `${zone}-${Date.now()}.jpg`);
  },
});
const upload = multer({ storage });

export const snapshotsRouter = Router();

snapshotsRouter.post("/", upload.single("image"), async (req, res) => {
  const { zone: zoneName, eventId } = req.body;
  const zone = await getZoneByName(zoneName);
  if (!zone) return res.status(400).json({ error: "unknown zone" });
  if (!req.file) return res.status(400).json({ error: "image file is required" });

  const snapshot = await insertSnapshot({
    eventId: eventId ? Number(eventId) : null,
    zoneId: zone.id,
    filePath: req.file.filename,
  });
  const withUrl = { ...snapshot, url: `/snapshots/${snapshot.filePath}` };
  broadcast("snapshot", withUrl);
  res.status(201).json(withUrl);
});
