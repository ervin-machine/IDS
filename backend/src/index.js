import "dotenv/config";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

import { initDb, seedZones, snapshotsDir } from "./db.js";
import { initWebSocket } from "./websocket.js";
import { startMqttSubscriber } from "./mqttSubscriber.js";
import { requireAuth, requireAuthFlexible, ensureAdminSeeded } from "./auth.js";
import { loadSystemState, startScheduler } from "./systemState.js";
import { startOfflineMonitor } from "./offlineMonitor.js";
import { notificationsSummary } from "./notifier.js";
import { authRouter } from "./routes/auth.js";
import { systemRouter } from "./routes/system.js";
import { zonesRouter } from "./routes/zones.js";
import { eventsRouter } from "./routes/events.js";
import { employeesRouter } from "./routes/employees.js";
import { snapshotsRouter } from "./routes/snapshots.js";
import { alertsRouter } from "./routes/alerts.js";

const PORT = process.env.PORT || 4000;
const MQTT_URL = process.env.MQTT_URL || "mqtt://localhost:1883";
const DASHBOARD_ORIGIN = process.env.DASHBOARD_ORIGIN || "http://localhost:5173";

const zoneConfigPath = path.join(import.meta.dirname, "config", "zones.json");

const app = express();
app.use(cors({ origin: DASHBOARD_ORIGIN }));
app.use(morgan("dev"));
app.use(express.json());

// Public endpoints
app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use("/api/auth", authRouter);

// Snapshot images: <img> can't send an Authorization header, so accept a token
// via ?token= as well. Still protected — the photos can show an intruder.
app.use("/snapshots", requireAuthFlexible, express.static(snapshotsDir));

// Everything below requires a valid JWT.
app.use("/api", requireAuth);
app.use("/api/system", systemRouter);
app.use("/api/zones", zonesRouter);
app.use("/api/events", eventsRouter);
app.use("/api/employees", employeesRouter);
app.use("/api/snapshots", snapshotsRouter);
app.use("/api/alerts", alertsRouter);

async function start() {
  await initDb();
  await ensureAdminSeeded();
  await seedZones(JSON.parse(fs.readFileSync(zoneConfigPath, "utf-8")));
  await loadSystemState();

  const server = http.createServer(app);
  initWebSocket(server);
  startMqttSubscriber(MQTT_URL);
  startScheduler();
  startOfflineMonitor();

  server.listen(PORT, () => {
    console.log(`[backend] listening on http://localhost:${PORT}`);
    console.log(`[notify] channels: ${notificationsSummary()}`);
  });
}

start().catch((err) => {
  console.error("[backend] failed to start:", err);
  process.exit(1);
});
