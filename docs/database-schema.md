# Database schema (SQLite)

See `backend/src/db.js` for the executable version of this — this file is
the human-readable reference for the report (Phase 8).

```
zones
  id            INTEGER PRIMARY KEY
  name          TEXT UNIQUE NOT NULL      -- 'hall', 'room1', ...
  cameraHost    TEXT                      -- e.g. 'http://192.168.1.50'

devices
  id            INTEGER PRIMARY KEY
  zoneId        INTEGER NOT NULL REFERENCES zones(id)
  type          TEXT NOT NULL             -- 'camera' | 'sensor'
  label         TEXT                      -- optional human label
  lastSeenAt    TEXT                      -- ISO timestamp of last heartbeat
  lastRssi      INTEGER

employees
  id            INTEGER PRIMARY KEY
  uid           TEXT UNIQUE NOT NULL      -- RFID card UID, uppercase hex
  name          TEXT NOT NULL
  createdAt     TEXT NOT NULL

events
  id            INTEGER PRIMARY KEY
  zoneId        INTEGER NOT NULL REFERENCES zones(id)
  eventType     TEXT NOT NULL             -- 'motion' | 'rfid' | 'heartbeat'
  uid           TEXT                      -- set for 'rfid' events
  employeeName  TEXT                      -- resolved name, or 'unknown'
  timestamp     TEXT NOT NULL             -- device timestamp, or receive time
  receivedAt    TEXT NOT NULL             -- backend receive time (always set)

snapshots
  id            INTEGER PRIMARY KEY
  eventId       INTEGER REFERENCES events(id)
  zoneId        INTEGER NOT NULL REFERENCES zones(id)
  filePath      TEXT NOT NULL             -- relative path under backend/data/snapshots
  createdAt     TEXT NOT NULL
```

Indexes worth adding as data grows: `events(zoneId, timestamp)`,
`events(eventType)`, `snapshots(eventId)`.

## Retention (Phase 7)

Snapshots are JPEGs on disk (not blobs in SQLite) so cleanup is a simple
file-age sweep — see the `retention` note in `backend/src/db.js`. A cron
job (not yet implemented) should delete snapshot files + rows older than
N days to keep disk usage bounded.
