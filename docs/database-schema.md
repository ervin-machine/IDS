# Database schema (SQL Server)

The backend uses **Microsoft SQL Server** via the `mssql` + `msnodesqlv8`
driver (Windows/trusted auth). By default it targets the local **SQL Server
LocalDB** instance (`(localdb)\MSSQLLocalDB`, database `ids`); override via the
`SQL_*` variables in `backend/.env` (see `.env.example`).

See `backend/src/db.js` for the executable version of this (tables are created
on startup if they don't exist) — this file is the human-readable reference for
the report (Phase 8).

```sql
zones
  id            INT IDENTITY(1,1) PRIMARY KEY
  name          NVARCHAR(100) NOT NULL UNIQUE   -- 'hall', 'room1', ...
  cameraHost    NVARCHAR(255) NULL              -- e.g. 'http://192.168.1.50'

devices
  id            INT IDENTITY(1,1) PRIMARY KEY
  zoneId        INT NOT NULL REFERENCES zones(id)
  type          NVARCHAR(50) NOT NULL           -- 'camera' | 'sensor'
  label         NVARCHAR(100) NULL              -- optional human label
  lastSeenAt    NVARCHAR(40) NULL               -- ISO timestamp of last heartbeat
  lastRssi      INT NULL
  UNIQUE (zoneId, type)                         -- one row per device per zone (upserted)

employees
  id            INT IDENTITY(1,1) PRIMARY KEY
  uid           NVARCHAR(50) NOT NULL UNIQUE    -- RFID card UID, uppercase hex
  name          NVARCHAR(200) NOT NULL
  createdAt     NVARCHAR(40) NOT NULL

events
  id            INT IDENTITY(1,1) PRIMARY KEY
  zoneId        INT NOT NULL REFERENCES zones(id)
  eventType     NVARCHAR(50) NOT NULL           -- 'motion' | 'door' | 'rfid' | 'heartbeat'
  uid           NVARCHAR(50) NULL               -- set for 'rfid' events
  employeeName  NVARCHAR(200) NULL              -- resolved name, or 'unknown'
  state         NVARCHAR(50) NULL               -- set for 'door' events: 'open' | 'closed'
  authorized    BIT NULL                        -- set for 'rfid' events: 1 = enrolled card, 0 = unknown
  timestamp     NVARCHAR(40) NOT NULL           -- device timestamp, or receive time
  receivedAt    NVARCHAR(40) NOT NULL           -- backend receive time (always set)

snapshots
  id            INT IDENTITY(1,1) PRIMARY KEY
  eventId       INT NULL REFERENCES events(id)
  zoneId        INT NOT NULL REFERENCES zones(id)
  filePath      NVARCHAR(260) NOT NULL          -- relative path under backend/data/snapshots
  createdAt     NVARCHAR(40) NOT NULL

alerts
  id            INT IDENTITY(1,1) PRIMARY KEY
  zoneId        INT NOT NULL REFERENCES zones(id)
  type          NVARCHAR(50) NOT NULL           -- 'unknown_card' | 'brute_force'
  severity      NVARCHAR(20) NOT NULL           -- 'warning' | 'critical'
  message       NVARCHAR(400) NOT NULL
  uid           NVARCHAR(50) NULL               -- the offending card UID
  eventId       INT NULL REFERENCES events(id)  -- the rfid event that triggered it
  snapshotId    INT NULL REFERENCES snapshots(id) -- photo of the attempt, attached async
  acknowledged  BIT NOT NULL DEFAULT 0          -- cleared by an operator from the dashboard
  createdAt     NVARCHAR(40) NOT NULL

settings
  key           NVARCHAR(50) PRIMARY KEY        -- 'armed' | 'armSchedule'
  value         NVARCHAR(MAX) NOT NULL          -- 'true'/'false', or JSON for the schedule

users
  id            INT IDENTITY(1,1) PRIMARY KEY
  username      NVARCHAR(100) NOT NULL UNIQUE   -- dashboard login name
  passwordHash  NVARCHAR(255) NOT NULL          -- bcrypt hash — plaintext is never stored
  role          NVARCHAR(50) NOT NULL DEFAULT 'admin'
  createdAt     NVARCHAR(40) NOT NULL
```

Indexes created alongside the tables: `events(zoneId, timestamp)`,
`events(eventType)`, `snapshots(eventId)`.

Notes:
- Timestamps are stored as ISO-8601 strings (`NVARCHAR`) rather than SQL
  `DATETIME2`, to keep the exact string the device sent (or `null` → backend
  receive time; see `docs/event-schema.md`).
- `heartbeat` events are not stored as rows — they only update the matching
  `devices` row (`lastSeenAt`/`lastRssi`) via an upsert (`MERGE`).
- `users` holds the dashboard login(s). On an empty database the backend seeds
  one admin from `ADMIN_USERNAME`/`ADMIN_PASSWORD` (`backend/.env`); use
  `npm run seed-admin` to create or reset a user with a strong password. Login
  verifies the bcrypt hash; the plaintext password is never stored.

## Retention (Phase 7)

Snapshots are JPEGs on disk (not stored in the database) so cleanup is a simple
file-age sweep. A cron job (not yet implemented) should delete snapshot files +
rows older than N days to keep disk usage bounded.
