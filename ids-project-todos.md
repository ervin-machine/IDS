# IDS Project — Full Task Checklist

An intrusion detection system using ESP32-CAM (camera), ESP32 + PIR + RC522 (sensors),
an MQTT broker, a backend server, and an Angular/React dashboard.

> Sequencing tip: get **one full zone working end-to-end** (Phase 2 → 3 → 4 → 5 for a single hall)
> before scaling to multiple zones. A single working vertical slice de-risks your demo early.

---

## Phase 0 — Planning & setup
- [x] Define zones and naming convention (`hall`, `room1`, `room2`…) and how many devices per zone — see `backend/src/config/zones.json`
- [x] Decide frontend framework (Angular or React) and backend stack (Node/Express or Python/FastAPI) — React + Node/Express
- [x] Set up a Git repo with folders: `/firmware`, `/backend`, `/dashboard`, `/docs`
- [x] Draw the final architecture and data flow — `docs/architecture.md`
- [x] Define the event message schema early — every device sends `{zone, deviceType, eventType, timestamp, payload}` — `docs/event-schema.md`

## Phase 1 — Hardware procurement & bench setup
- [ ] Order parts: ESP32-CAM + FTDI programmer, plain ESP32 dev boards, PIR (HC-SR501) sensors, RC522 RFID readers, RFID cards/tags, breadboards, jumper wires, 5V power supplies
- [ ] Flash a "hello world" sketch to each board to confirm they work
- [ ] Wire and test ONE PIR to an ESP32 in isolation (serial print on motion)
- [ ] Wire and test ONE RC522 to an ESP32 in isolation (serial print the UID on scan)
- [ ] Confirm ESP32-CAM captures a JPEG and serves it over WiFi

## Phase 2 — Camera node firmware
- [x] Configure ESP32-CAM with a hardcoded `zone` name — `firmware/camera-node/include/config.h`
- [x] Serve a live MJPEG stream on a known endpoint (`/stream`) — `firmware/camera-node/src/main.cpp`
- [x] Add a snapshot endpoint (`/capture`) that returns a single JPEG
- [x] Connect to WiFi with reconnect logic (devices must survive drops)
- [ ] Tune resolution/frame rate to a stable setting; note the limits for your report — defaulted to VGA/quality 12 in `config.h`, needs real-hardware tuning once flashed

## Phase 3 — Sensor node firmware (PIR + RFID)
- [ ] Combine PIR + RC522 on one ESP32 with correct SPI wiring — firmware code done (`firmware/sensor-node/src/main.cpp`), physical wiring/bench test still needed (see `docs/wiring.md`)
- [x] On motion: publish an MQTT `motion` event with zone + timestamp
- [x] On RFID scan: publish an MQTT `rfid` event with UID + zone + timestamp
- [ ] (Optional feature) Implement card *writing* for an "enroll employee" flow
- [x] Add WiFi + MQTT reconnect handling and a heartbeat/keepalive message

## Phase 4 — Backend (parallel with Phase 3)
- [ ] Install and run an MQTT broker (Mosquitto) — not yet installed/running locally, see `README.md` quickstart
- [x] Set up the database schema: `zones`, `devices`, `employees` (UID→name), `events`, `snapshots` — `backend/src/db.js`, `docs/database-schema.md`
- [x] Write the MQTT subscriber that saves incoming events to the DB — `backend/src/mqttSubscriber.js`
- [x] Build a photo-upload endpoint that stores images and links them to a motion event — `backend/src/routes/snapshots.js`
- [x] On RFID event, look up the UID → employee name and store the resolved name
- [x] Add a REST API: list zones, recent events, event history, employee CRUD
- [x] Add a WebSocket channel that pushes new events to connected dashboards in real time — `backend/src/websocket.js`
- [ ] (Optional) Run ffmpeg to record each camera's stream into timestamped clips

## Phase 5 — Dashboard (parallel with Phase 4)
- [x] Scaffold the Angular/React app and connect to the backend WebSocket
- [x] Zone overview page: one card per zone showing status + live camera stream
- [x] Live event feed that updates in real time (motion + RFID scans)
- [x] Motion snapshots gallery, filterable by zone and time
- [x] RFID log table: employee name, zone, timestamp
- [x] Employee management screen (add/edit/remove, map UID to name)
- [ ] (Optional) A simple floor-map view with zones highlighting on activity

## Phase 6 — Integration
- [ ] Run one full zone end-to-end: motion → snapshot → dashboard, scan → name → dashboard
- [ ] Add a second zone and confirm events are correctly tagged and separated
- [ ] Handle edge cases: unknown RFID UID, device offline, duplicate rapid triggers (debounce)
- [ ] Verify timestamps are consistent across devices and server

## Phase 7 — Testing & hardening
- [ ] Stress test: multiple simultaneous motion + scan events
- [ ] Test WiFi drop and recovery for each device type
- [ ] Confirm the database doesn't fill uncontrollably (retention/cleanup for video)
- [ ] Basic security pass: don't expose the broker/API openly, add simple auth to the dashboard

## Phase 8 — Documentation & presentation
- [ ] Write the report: problem, architecture, hardware choices, the ESP32-CAM constraint as a finding
- [ ] Document setup steps so a grader could reproduce it
- [ ] Prepare a wiring diagram and the schema diagram
- [ ] Record a demo video as backup in case live hardware fails during presentation
- [ ] Prepare slides walking through the flow
