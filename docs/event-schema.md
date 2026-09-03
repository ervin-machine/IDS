# Event message schema

Every device event — over MQTT (sensor nodes) or HTTP (camera nodes) —
uses this envelope:

```json
{
  "zone": "hall",
  "deviceType": "sensor",
  "eventType": "motion",
  "timestamp": "2026-09-03T14:22:01.000Z",
  "payload": {}
}
```

| Field        | Type   | Notes                                                          |
|--------------|--------|-----------------------------------------------------------------|
| `zone`       | string | Matches a zone name in `backend/src/config/zones.json`          |
| `deviceType` | string | `"camera"` \| `"sensor"`                                        |
| `eventType`  | string | `"motion"` \| `"door"` \| `"rfid"` \| `"heartbeat"`              |
| `timestamp`  | string | ISO-8601 UTC. Devices should use NTP-synced time (see below).    |
| `payload`    | object | Shape depends on `eventType`, see below                         |

## `payload` by event type

- **`motion`** — `{}` (no extra fields; the event itself is the signal).
  The backend requests a snapshot from the zone's camera node after
  receiving this.
- **`door`** — `{ "state": "open" | "closed" }`, from a magnetic reed
  switch on a door/window. Published on every state transition (not
  periodically), so it doubles as an entry/exit log.
- **`rfid`** — `{ "uid": "04A3B2C1" }` (uppercase hex string of the card UID).
  The backend resolves `uid` → employee name and stores it on the event.
- **`heartbeat`** — `{ "uptimeSeconds": 12345, "rssi": -58 }`. Sent every
  30s by every device so the backend/dashboard can show online/offline
  status (a device is "offline" if no heartbeat for 90s).

## MQTT topics

Sensor nodes publish to `ids/<zone>/<eventType>`, e.g. `ids/hall/motion`,
`ids/hall/door`, `ids/hall/rfid`, `ids/hall/heartbeat`. The backend
subscribes to the wildcard `ids/+/+` and parses zone/eventType from the
topic (the JSON payload above is still the full message body — the topic
is just for routing/QoS, not a second source of truth).

QoS 1 is used for `motion`, `door`, and `rfid` (at-least-once, duplicates
are fine since the backend can debounce); QoS 0 for `heartbeat`.

## Timestamps

Devices don't have a reliable RTC on boot, so each ESP32 syncs time via
NTP after connecting to WiFi (see `firmware/*/src/main.cpp`). If NTP sync
fails, the device falls back to sending `timestamp: null` and the backend
stamps the event with its own receive time instead — this is logged so it
shows up as a known limitation in the report (Phase 8).

## Snapshot upload (HTTP, not MQTT)

`POST /api/snapshots` (backend) — multipart form upload, used either by the
backend itself (it calls the camera node's `/capture` and re-uploads to its
own endpoint) or directly by a camera node if it's ever changed to push
proactively. Body:

- `zone` (string)
- `eventId` (integer, optional — links snapshot to a `motion` event row)
- `image` (file, JPEG)
