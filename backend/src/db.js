import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, "..", "data");
const snapshotsDir = path.join(dataDir, "snapshots");
fs.mkdirSync(snapshotsDir, { recursive: true });

export const db = new Database(path.join(dataDir, "ids.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS zones (
    id INTEGER PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    cameraHost TEXT
  );

  CREATE TABLE IF NOT EXISTS devices (
    id INTEGER PRIMARY KEY,
    zoneId INTEGER NOT NULL REFERENCES zones(id),
    type TEXT NOT NULL,
    label TEXT,
    lastSeenAt TEXT,
    lastRssi INTEGER,
    UNIQUE(zoneId, type)
  );

  CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY,
    uid TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    zoneId INTEGER NOT NULL REFERENCES zones(id),
    eventType TEXT NOT NULL,
    uid TEXT,
    employeeName TEXT,
    state TEXT,
    timestamp TEXT NOT NULL,
    receivedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS snapshots (
    id INTEGER PRIMARY KEY,
    eventId INTEGER REFERENCES events(id),
    zoneId INTEGER NOT NULL REFERENCES zones(id),
    filePath TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_events_zone_time ON events(zoneId, timestamp);
  CREATE INDEX IF NOT EXISTS idx_events_type ON events(eventType);
  CREATE INDEX IF NOT EXISTS idx_snapshots_event ON snapshots(eventId);
`);

export function seedZones(zoneConfigs) {
  const upsert = db.prepare(
    `INSERT INTO zones (name, cameraHost) VALUES (@name, @cameraHost)
     ON CONFLICT(name) DO UPDATE SET cameraHost = excluded.cameraHost`
  );
  const tx = db.transaction((zones) => {
    for (const z of zones) upsert.run(z);
  });
  tx(zoneConfigs);
}

export function listZones() {
  return db.prepare("SELECT * FROM zones ORDER BY name").all();
}

export function getZoneByName(name) {
  return db.prepare("SELECT * FROM zones WHERE name = ?").get(name);
}

export function touchDevice({ zoneId, type, rssi }) {
  db.prepare(
    `INSERT INTO devices (zoneId, type, lastSeenAt, lastRssi) VALUES (?, ?, ?, ?)
     ON CONFLICT(zoneId, type) DO UPDATE SET lastSeenAt = excluded.lastSeenAt, lastRssi = excluded.lastRssi`
  ).run(zoneId, type, new Date().toISOString(), rssi ?? null);
}

export function listDevices() {
  return db
    .prepare(
      `SELECT devices.*, zones.name AS zoneName FROM devices JOIN zones ON zones.id = devices.zoneId`
    )
    .all();
}

export function listEmployees() {
  return db.prepare("SELECT * FROM employees ORDER BY name").all();
}

export function getEmployeeByUid(uid) {
  return db.prepare("SELECT * FROM employees WHERE uid = ?").get(uid);
}

export function createEmployee({ uid, name }) {
  const info = db
    .prepare("INSERT INTO employees (uid, name, createdAt) VALUES (?, ?, ?)")
    .run(uid, name, new Date().toISOString());
  return db.prepare("SELECT * FROM employees WHERE id = ?").get(info.lastInsertRowid);
}

export function updateEmployee(id, { uid, name }) {
  db.prepare("UPDATE employees SET uid = ?, name = ? WHERE id = ?").run(uid, name, id);
  return db.prepare("SELECT * FROM employees WHERE id = ?").get(id);
}

export function deleteEmployee(id) {
  db.prepare("DELETE FROM employees WHERE id = ?").run(id);
}

export function insertEvent({ zoneId, eventType, uid, employeeName, state, timestamp }) {
  const receivedAt = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO events (zoneId, eventType, uid, employeeName, state, timestamp, receivedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      zoneId,
      eventType,
      uid ?? null,
      employeeName ?? null,
      state ?? null,
      timestamp ?? receivedAt,
      receivedAt
    );
  return getEventById(info.lastInsertRowid);
}

export function getEventById(id) {
  return db
    .prepare(
      `SELECT events.*, zones.name AS zoneName FROM events JOIN zones ON zones.id = events.zoneId WHERE events.id = ?`
    )
    .get(id);
}

export function listEvents({ zone, eventType, limit = 100 } = {}) {
  const clauses = [];
  const params = {};
  if (zone) {
    clauses.push("zones.name = @zone");
    params.zone = zone;
  }
  if (eventType) {
    clauses.push("events.eventType = @eventType");
    params.eventType = eventType;
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  params.limit = limit;
  return db
    .prepare(
      `SELECT events.*, zones.name AS zoneName FROM events
       JOIN zones ON zones.id = events.zoneId
       ${where}
       ORDER BY events.id DESC
       LIMIT @limit`
    )
    .all(params);
}

export function insertSnapshot({ eventId, zoneId, filePath }) {
  const info = db
    .prepare(
      `INSERT INTO snapshots (eventId, zoneId, filePath, createdAt) VALUES (?, ?, ?, ?)`
    )
    .run(eventId ?? null, zoneId, filePath, new Date().toISOString());
  return db.prepare("SELECT * FROM snapshots WHERE id = ?").get(info.lastInsertRowid);
}

export function listSnapshots({ zone, limit = 100 } = {}) {
  const clauses = [];
  const params = { limit };
  if (zone) {
    clauses.push("zones.name = @zone");
    params.zone = zone;
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return db
    .prepare(
      `SELECT snapshots.*, zones.name AS zoneName FROM snapshots
       JOIN zones ON zones.id = snapshots.zoneId
       ${where}
       ORDER BY snapshots.id DESC
       LIMIT @limit`
    )
    .all(params);
}

export { snapshotsDir };
