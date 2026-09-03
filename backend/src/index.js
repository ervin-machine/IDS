import "dotenv/config";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

import { seedZones, snapshotsDir } from "./db.js";
import { initWebSocket } from "./websocket.js";
import { startMqttSubscriber } from "./mqttSubscriber.js";
import { zonesRouter } from "./routes/zones.js";
import { eventsRouter } from "./routes/events.js";
import { employeesRouter } from "./routes/employees.js";
import { snapshotsRouter } from "./routes/snapshots.js";

const PORT = process.env.PORT || 4000;
const MQTT_URL = process.env.MQTT_URL || "mqtt://localhost:1883";
const DASHBOARD_ORIGIN = process.env.DASHBOARD_ORIGIN || "http://localhost:5173";

const zoneConfigPath = path.join(import.meta.dirname, "config", "zones.json");
seedZones(JSON.parse(fs.readFileSync(zoneConfigPath, "utf-8")));

const app = express();
app.use(cors({ origin: DASHBOARD_ORIGIN }));
app.use(morgan("dev"));
app.use(express.json());
app.use("/snapshots", express.static(snapshotsDir));

app.use("/api/zones", zonesRouter);
app.use("/api/events", eventsRouter);
app.use("/api/employees", employeesRouter);
app.use("/api/snapshots", snapshotsRouter);

app.get("/api/health", (req, res) => res.json({ ok: true }));

const server = http.createServer(app);
initWebSocket(server);
startMqttSubscriber(MQTT_URL);

server.listen(PORT, () => {
  console.log(`[backend] listening on http://localhost:${PORT}`);
});
