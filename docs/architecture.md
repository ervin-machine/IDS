# Architecture — Intrusion Detection System (IDS)

## Overview

```
 ┌────────────────┐     MJPEG/HTTP      ┌──────────────────┐
 │  ESP32-CAM      │◄────────────────────┤  Dashboard (React)│
 │  (per zone)     │   /stream /capture  │                   │
 └────────┬────────┘                     └─────────▲─────────┘
          │ HTTP POST /api/snapshots               │ WebSocket
          │ (on motion, uploads JPEG)               │ (live events)
          ▼                                          │
 ┌─────────────────────────────────────────────────────────────┐
 │                        Backend (Node/Express)                │
 │  - MQTT subscriber - REST API - WebSocket server - SQL Server │
 └────────▲──────────────────────────────────────────────────┬─┘
          │ MQTT (publish events)                              │ stores
          │                                                     ▼
 ┌────────┴────────┐                                    ┌───────────────┐
 │  ESP32 sensor    │                                    │  SQL Server DB │
 │  node (PIR+RFID) │                                    │  (events,      │
 │  (per zone)      │                                    │   snapshots,   │
 └──────────────────┘                                    │   employees)   │
                                                          └───────────────┘

 MQTT Broker: Mosquitto (all sensor nodes publish to it, backend subscribes)
```

## Components

- **Camera node** (`/firmware/camera-node`) — one ESP32-CAM per zone. Serves a live
  MJPEG stream (`/stream`) and a single-frame snapshot (`/capture`) directly over
  WiFi. The dashboard talks to it directly for the live view; the sensor node (or
  backend) triggers `/capture` on a motion event and the resulting JPEG is
  uploaded to the backend and linked to that event.
- **Sensor node** (`/firmware/sensor-node`) — one ESP32 per zone with a PIR
  (HC-SR501) and an RC522 RFID reader. Publishes `motion` and `rfid` events to
  MQTT, plus a periodic heartbeat. See `docs/event-schema.md` for the message
  format.
- **MQTT broker** — Mosquitto, running centrally (dev machine or a small
  server). All sensor nodes publish to it; the backend is the sole subscriber.
- **Backend** (`/backend`) — Node/Express service that:
  - subscribes to MQTT and writes incoming events to SQL Server
  - exposes a REST API (zones, events, employees, snapshot upload)
  - pushes new events to connected dashboards over WebSocket
  - resolves RFID UID → employee name on `rfid` events
- **Dashboard** (`/dashboard`) — React app. Zone overview with live camera
  feeds, a live event feed over WebSocket, a snapshot gallery, an RFID log,
  and employee management.

## Zones

Zones are the unit of physical location (`hall`, `room1`, `room2`, …). Every
device (camera node and sensor node) is hardcoded with a `zone` name at flash
time, and every event carries that zone. Zone definitions (which devices
belong to which zone, and each camera's IP/hostname for the dashboard to
connect to) live in `backend/src/config/zones.json`, which the dashboard reads
via `GET /api/zones`.

## Data flow — one full cycle

1. PIR trips on the sensor node → publishes `motion` event to MQTT.
2. Backend receives it, stores an `events` row, and asks the zone's camera
   node for a snapshot (`GET /capture` on the camera's IP), storing the JPEG
   and linking it via a `snapshots` row.
3. Backend broadcasts the new event (with snapshot URL once available) over
   WebSocket.
4. Dashboard's live event feed and snapshot gallery update immediately.
5. Employee badges in with RC522 → sensor node publishes `rfid` event with
   UID → backend looks up the UID in `employees`, stores the resolved name
   (or `unknown`) on the event, and broadcasts it.

## Why this split

- Camera nodes serve video directly to the dashboard (not proxied through the
  backend) because ESP32-CAM's WiFi + camera throughput is the tightest
  resource in the system — proxying would double the bandwidth cost per
  viewer. Documented as a known constraint in the report (Phase 8).
- MQTT (not HTTP) for sensor events because it tolerates brief WiFi drops
  better via QoS + retained/last-will messages, and keeps sensor nodes
  simple (fire-and-forget publish).
