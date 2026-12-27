import sql from "mssql/msnodesqlv8.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, "..", "data");
const snapshotsDir = path.join(dataDir, "snapshots");
fs.mkdirSync(snapshotsDir, { recursive: true });

// Windows (trusted) auth against SQL Server / LocalDB via the msnodesqlv8
// ODBC driver — no username/password in config. Override any of these in .env.
const SQL_SERVER = process.env.SQL_SERVER || "(localdb)\\MSSQLLocalDB";
const SQL_DATABASE = process.env.SQL_DATABASE || "ids";
const SQL_ODBC_DRIVER = process.env.SQL_ODBC_DRIVER || "ODBC Driver 17 for SQL Server";

const connectionString =
  process.env.SQL_CONNECTION_STRING ||
  `Server=${SQL_SERVER};Database=${SQL_DATABASE};Trusted_Connection=Yes;` +
    `Driver={${SQL_ODBC_DRIVER}};TrustServerCertificate=Yes;`;

let pool = null;

// Connect and create the schema if it doesn't exist. Must be awaited once at
// startup before any other export is called. See docs/database-schema.md.
export async function initDb() {
  pool = await new sql.ConnectionPool({ connectionString, driver: "msnodesqlv8" }).connect();

  await pool.request().batch(`
    IF OBJECT_ID('dbo.zones', 'U') IS NULL
      CREATE TABLE zones (
        id INT IDENTITY(1,1) PRIMARY KEY,
        name NVARCHAR(100) NOT NULL UNIQUE,
        cameraHost NVARCHAR(255) NULL
      );

    IF OBJECT_ID('dbo.devices', 'U') IS NULL
      CREATE TABLE devices (
        id INT IDENTITY(1,1) PRIMARY KEY,
        zoneId INT NOT NULL REFERENCES zones(id),
        type NVARCHAR(50) NOT NULL,
        label NVARCHAR(100) NULL,
        lastSeenAt NVARCHAR(40) NULL,
        lastRssi INT NULL,
        CONSTRAINT UQ_devices_zone_type UNIQUE (zoneId, type)
      );

    IF OBJECT_ID('dbo.employees', 'U') IS NULL
      CREATE TABLE employees (
        id INT IDENTITY(1,1) PRIMARY KEY,
        uid NVARCHAR(50) NOT NULL UNIQUE,
        name NVARCHAR(200) NOT NULL,
        createdAt NVARCHAR(40) NOT NULL
      );

    IF OBJECT_ID('dbo.events', 'U') IS NULL
      CREATE TABLE events (
        id INT IDENTITY(1,1) PRIMARY KEY,
        zoneId INT NOT NULL REFERENCES zones(id),
        eventType NVARCHAR(50) NOT NULL,
        uid NVARCHAR(50) NULL,
        employeeName NVARCHAR(200) NULL,
        state NVARCHAR(50) NULL,
        authorized BIT NULL,
        timestamp NVARCHAR(40) NOT NULL,
        receivedAt NVARCHAR(40) NOT NULL
      );

    -- migration for databases created before the 'authorized' column existed
    IF COL_LENGTH('dbo.events', 'authorized') IS NULL
      ALTER TABLE events ADD authorized BIT NULL;

    IF OBJECT_ID('dbo.snapshots', 'U') IS NULL
      CREATE TABLE snapshots (
        id INT IDENTITY(1,1) PRIMARY KEY,
        eventId INT NULL REFERENCES events(id),
        zoneId INT NOT NULL REFERENCES zones(id),
        filePath NVARCHAR(260) NOT NULL,
        createdAt NVARCHAR(40) NOT NULL
      );

    IF OBJECT_ID('dbo.alerts', 'U') IS NULL
      CREATE TABLE alerts (
        id INT IDENTITY(1,1) PRIMARY KEY,
        zoneId INT NOT NULL REFERENCES zones(id),
        type NVARCHAR(50) NOT NULL,          -- 'unknown_card' | 'brute_force' | ...
        severity NVARCHAR(20) NOT NULL,      -- 'warning' | 'critical'
        message NVARCHAR(400) NOT NULL,
        uid NVARCHAR(50) NULL,
        eventId INT NULL REFERENCES events(id),
        snapshotId INT NULL REFERENCES snapshots(id),
        acknowledged BIT NOT NULL DEFAULT 0,
        createdAt NVARCHAR(40) NOT NULL
      );

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_events_zone_time')
      CREATE INDEX idx_events_zone_time ON events(zoneId, timestamp);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_events_type')
      CREATE INDEX idx_events_type ON events(eventType);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_snapshots_event')
      CREATE INDEX idx_snapshots_event ON snapshots(eventId);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_alerts_created')
      CREATE INDEX idx_alerts_created ON alerts(createdAt);

    IF OBJECT_ID('dbo.settings', 'U') IS NULL
      CREATE TABLE settings (
        [key] NVARCHAR(50) PRIMARY KEY,
        value NVARCHAR(MAX) NOT NULL
      );

    IF OBJECT_ID('dbo.users', 'U') IS NULL
      CREATE TABLE users (
        id INT IDENTITY(1,1) PRIMARY KEY,
        username NVARCHAR(100) NOT NULL UNIQUE,
        passwordHash NVARCHAR(255) NOT NULL,   -- bcrypt hash, never the plaintext
        role NVARCHAR(50) NOT NULL DEFAULT 'admin',
        createdAt NVARCHAR(40) NOT NULL
      );
  `);

  console.log(`[db] connected to SQL Server (${SQL_SERVER}, db=${SQL_DATABASE})`);
  return pool;
}

function request() {
  if (!pool) throw new Error("Database not initialised — call initDb() first");
  return pool.request();
}

export async function seedZones(zoneConfigs) {
  for (const z of zoneConfigs) {
    await request()
      .input("name", sql.NVarChar, z.name)
      .input("cameraHost", sql.NVarChar, z.cameraHost ?? null)
      .query(`
        MERGE zones AS target
        USING (SELECT @name AS name, @cameraHost AS cameraHost) AS src
          ON target.name = src.name
        WHEN MATCHED THEN UPDATE SET cameraHost = src.cameraHost
        WHEN NOT MATCHED THEN INSERT (name, cameraHost) VALUES (src.name, src.cameraHost);
      `);
  }
}

export async function listZones() {
  const r = await request().query("SELECT * FROM zones ORDER BY name");
  return r.recordset;
}

export async function getZoneByName(name) {
  const r = await request()
    .input("name", sql.NVarChar, name)
    .query("SELECT * FROM zones WHERE name = @name");
  return r.recordset[0];
}

export async function touchDevice({ zoneId, type, rssi }) {
  await request()
    .input("zoneId", sql.Int, zoneId)
    .input("type", sql.NVarChar, type)
    .input("lastSeenAt", sql.NVarChar, new Date().toISOString())
    .input("lastRssi", sql.Int, rssi ?? null)
    .query(`
      MERGE devices AS target
      USING (SELECT @zoneId AS zoneId, @type AS type) AS src
        ON target.zoneId = src.zoneId AND target.type = src.type
      WHEN MATCHED THEN UPDATE SET lastSeenAt = @lastSeenAt, lastRssi = @lastRssi
      WHEN NOT MATCHED THEN INSERT (zoneId, type, lastSeenAt, lastRssi)
        VALUES (@zoneId, @type, @lastSeenAt, @lastRssi);
    `);
}

export async function listDevices() {
  const r = await request().query(
    `SELECT devices.*, zones.name AS zoneName FROM devices JOIN zones ON zones.id = devices.zoneId`
  );
  return r.recordset;
}

export async function listEmployees() {
  const r = await request().query("SELECT * FROM employees ORDER BY name");
  return r.recordset;
}

export async function getEmployeeByUid(uid) {
  const r = await request()
    .input("uid", sql.NVarChar, uid)
    .query("SELECT * FROM employees WHERE uid = @uid");
  return r.recordset[0];
}

export async function createEmployee({ uid, name }) {
  const r = await request()
    .input("uid", sql.NVarChar, uid)
    .input("name", sql.NVarChar, name)
    .input("createdAt", sql.NVarChar, new Date().toISOString())
    .query(
      `INSERT INTO employees (uid, name, createdAt)
       OUTPUT INSERTED.* VALUES (@uid, @name, @createdAt)`
    );
  return r.recordset[0];
}

export async function updateEmployee(id, { uid, name }) {
  const r = await request()
    .input("id", sql.Int, id)
    .input("uid", sql.NVarChar, uid)
    .input("name", sql.NVarChar, name)
    .query(
      `UPDATE employees SET uid = @uid, name = @name
       OUTPUT INSERTED.* WHERE id = @id`
    );
  return r.recordset[0];
}

export async function deleteEmployee(id) {
  await request().input("id", sql.Int, id).query("DELETE FROM employees WHERE id = @id");
}

export async function insertEvent({
  zoneId,
  eventType,
  uid,
  employeeName,
  state,
  authorized,
  timestamp,
}) {
  const receivedAt = new Date().toISOString();
  const r = await request()
    .input("zoneId", sql.Int, zoneId)
    .input("eventType", sql.NVarChar, eventType)
    .input("uid", sql.NVarChar, uid ?? null)
    .input("employeeName", sql.NVarChar, employeeName ?? null)
    .input("state", sql.NVarChar, state ?? null)
    .input("authorized", sql.Bit, authorized ?? null)
    .input("timestamp", sql.NVarChar, timestamp ?? receivedAt)
    .input("receivedAt", sql.NVarChar, receivedAt)
    .query(
      `INSERT INTO events (zoneId, eventType, uid, employeeName, state, authorized, timestamp, receivedAt)
       OUTPUT INSERTED.id AS id
       VALUES (@zoneId, @eventType, @uid, @employeeName, @state, @authorized, @timestamp, @receivedAt)`
    );
  return getEventById(r.recordset[0].id);
}

export async function getEventById(id) {
  const r = await request()
    .input("id", sql.Int, id)
    .query(
      `SELECT events.*, zones.name AS zoneName FROM events
       JOIN zones ON zones.id = events.zoneId WHERE events.id = @id`
    );
  return r.recordset[0];
}

export async function listEvents({ zone, eventType, limit = 100 } = {}) {
  const req = request().input("limit", sql.Int, limit);
  const clauses = [];
  if (zone) {
    clauses.push("zones.name = @zone");
    req.input("zone", sql.NVarChar, zone);
  }
  if (eventType) {
    clauses.push("events.eventType = @eventType");
    req.input("eventType", sql.NVarChar, eventType);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const r = await req.query(
    `SELECT TOP (@limit) events.*, zones.name AS zoneName FROM events
     JOIN zones ON zones.id = events.zoneId
     ${where}
     ORDER BY events.id DESC`
  );
  return r.recordset;
}

export async function insertSnapshot({ eventId, zoneId, filePath }) {
  const r = await request()
    .input("eventId", sql.Int, eventId ?? null)
    .input("zoneId", sql.Int, zoneId)
    .input("filePath", sql.NVarChar, filePath)
    .input("createdAt", sql.NVarChar, new Date().toISOString())
    .query(
      `INSERT INTO snapshots (eventId, zoneId, filePath, createdAt)
       OUTPUT INSERTED.* VALUES (@eventId, @zoneId, @filePath, @createdAt)`
    );
  return r.recordset[0];
}

export async function listSnapshots({ zone, limit = 100 } = {}) {
  const req = request().input("limit", sql.Int, limit);
  let where = "";
  if (zone) {
    where = "WHERE zones.name = @zone";
    req.input("zone", sql.NVarChar, zone);
  }
  const r = await req.query(
    `SELECT TOP (@limit) snapshots.*, zones.name AS zoneName FROM snapshots
     JOIN zones ON zones.id = snapshots.zoneId
     ${where}
     ORDER BY snapshots.id DESC`
  );
  return r.recordset;
}

const ALERT_SELECT = `
  SELECT alerts.*, zones.name AS zoneName, snapshots.filePath AS snapshotPath
  FROM alerts
  JOIN zones ON zones.id = alerts.zoneId
  LEFT JOIN snapshots ON snapshots.id = alerts.snapshotId
`;

export async function createAlert({
  zoneId,
  type,
  severity,
  message,
  uid,
  eventId,
  snapshotId,
}) {
  const r = await request()
    .input("zoneId", sql.Int, zoneId)
    .input("type", sql.NVarChar, type)
    .input("severity", sql.NVarChar, severity)
    .input("message", sql.NVarChar, message)
    .input("uid", sql.NVarChar, uid ?? null)
    .input("eventId", sql.Int, eventId ?? null)
    .input("snapshotId", sql.Int, snapshotId ?? null)
    .input("createdAt", sql.NVarChar, new Date().toISOString())
    .query(
      `INSERT INTO alerts (zoneId, type, severity, message, uid, eventId, snapshotId, createdAt)
       OUTPUT INSERTED.id AS id
       VALUES (@zoneId, @type, @severity, @message, @uid, @eventId, @snapshotId, @createdAt)`
    );
  return getAlertById(r.recordset[0].id);
}

export async function getAlertById(id) {
  const r = await request()
    .input("id", sql.Int, id)
    .query(`${ALERT_SELECT} WHERE alerts.id = @id`);
  return r.recordset[0];
}

export async function listAlerts({ limit = 100, onlyUnacknowledged = false } = {}) {
  const req = request().input("limit", sql.Int, limit);
  const where = onlyUnacknowledged ? "WHERE alerts.acknowledged = 0" : "";
  const r = await req.query(
    `${ALERT_SELECT} ${where} ORDER BY alerts.id DESC OFFSET 0 ROWS FETCH NEXT @limit ROWS ONLY`
  );
  return r.recordset;
}

export async function updateAlertSnapshot(alertId, snapshotId) {
  await request()
    .input("id", sql.Int, alertId)
    .input("snapshotId", sql.Int, snapshotId)
    .query("UPDATE alerts SET snapshotId = @snapshotId WHERE id = @id");
  return getAlertById(alertId);
}

export async function acknowledgeAlert(id) {
  await request()
    .input("id", sql.Int, id)
    .query("UPDATE alerts SET acknowledged = 1 WHERE id = @id");
  return getAlertById(id);
}

export async function countUnacknowledgedAlerts() {
  const r = await request().query(
    "SELECT COUNT(*) AS n FROM alerts WHERE acknowledged = 0"
  );
  return r.recordset[0].n;
}

export async function getSetting(key) {
  const r = await request()
    .input("key", sql.NVarChar, key)
    .query("SELECT value FROM settings WHERE [key] = @key");
  return r.recordset[0]?.value;
}

export async function setSetting(key, value) {
  await request()
    .input("key", sql.NVarChar, key)
    .input("value", sql.NVarChar(sql.MAX), value)
    .query(`
      MERGE settings AS target
      USING (SELECT @key AS [key]) AS src ON target.[key] = src.[key]
      WHEN MATCHED THEN UPDATE SET value = @value
      WHEN NOT MATCHED THEN INSERT ([key], value) VALUES (@key, @value);
    `);
}

// --- Users (dashboard login) -------------------------------------------------

export async function countUsers() {
  const r = await request().query("SELECT COUNT(*) AS n FROM users");
  return r.recordset[0].n;
}

export async function getUserByUsername(username) {
  const r = await request()
    .input("username", sql.NVarChar, username)
    .query("SELECT * FROM users WHERE username = @username");
  return r.recordset[0];
}

export async function listUsers() {
  const r = await request().query(
    "SELECT id, username, role, createdAt FROM users ORDER BY username"
  );
  return r.recordset;
}

// Create the user, or reset the password/role if the username already exists.
export async function upsertUser({ username, passwordHash, role = "admin" }) {
  await request()
    .input("username", sql.NVarChar, username)
    .input("passwordHash", sql.NVarChar, passwordHash)
    .input("role", sql.NVarChar, role)
    .input("createdAt", sql.NVarChar, new Date().toISOString())
    .query(`
      MERGE users AS target
      USING (SELECT @username AS username) AS src ON target.username = src.username
      WHEN MATCHED THEN UPDATE SET passwordHash = @passwordHash, role = @role
      WHEN NOT MATCHED THEN INSERT (username, passwordHash, role, createdAt)
        VALUES (@username, @passwordHash, @role, @createdAt);
    `);
  return getUserByUsername(username);
}

export { snapshotsDir };
