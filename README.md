# IDS — Intrusion Detection System

ESP32-CAM camera nodes + ESP32/PIR/RC522 sensor nodes → MQTT → Node/Express
backend (SQLite + WebSocket) → React dashboard.

See `ids-project-todos.md` for the full phased checklist, and `docs/` for
architecture, event schema, database schema, and wiring reference.

## Repo layout

```
firmware/camera-node/   PlatformIO project — ESP32-CAM MJPEG stream + snapshot
firmware/sensor-node/   PlatformIO project — PIR + RFID -> MQTT
backend/                Node/Express API, MQTT subscriber, WebSocket, SQLite
dashboard/              React (Vite) dashboard
docs/                   architecture, event schema, DB schema, wiring
```

## Quickstart (software side — no hardware needed to develop against it)

1. **MQTT broker** — install Mosquitto and run it on the default port 1883
   (`mosquitto` or `mosquitto -v` for verbose logs).

2. **Backend**
   ```
   cd backend
   cp .env.example .env
   npm install
   npm run dev
   ```
   Runs on http://localhost:4000. Edit `backend/src/config/zones.json` to
   match your real zones/camera IPs before demoing.

3. **Dashboard**
   ```
   cd dashboard
   cp .env.example .env
   npm install
   npm run dev
   ```
   Runs on http://localhost:5173.

4. **Try it without hardware** — publish a fake event with `mosquitto_pub`
   to see it flow through to the dashboard's live feed:
   ```
   mosquitto_pub -t ids/hall/rfid -m "{\"zone\":\"hall\",\"deviceType\":\"sensor\",\"eventType\":\"rfid\",\"timestamp\":\"2026-09-03T12:00:00Z\",\"payload\":{\"uid\":\"04A3B2C1\"}}"
   ```

## Firmware

Requires [PlatformIO](https://platformio.org/) (VSCode extension or
`pip install platformio`). Each firmware project has its own
`platformio.ini` and an `include/config.h` you must edit per device
(WiFi credentials, zone name, MQTT broker address). See
`docs/wiring.md` for pin connections.

```
cd firmware/camera-node   # or firmware/sensor-node
pio run                   # compile
pio run -t upload         # flash (board in flashing mode)
pio device monitor        # serial output
```
