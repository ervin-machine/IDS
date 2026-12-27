# IDS — IoT Intrusion Detection System

> A multi-zone intrusion detection & access-control system built on ESP32
> hardware, MQTT, a Node/Express backend and a live React dashboard.

![Platform](https://img.shields.io/badge/platform-ESP32-000000?logo=espressif)
![Backend](https://img.shields.io/badge/backend-Node.js%20%2B%20Express-339933?logo=nodedotjs&logoColor=white)
![Frontend](https://img.shields.io/badge/frontend-React%20%2B%20Vite-61DAFB?logo=react&logoColor=black)
![Database](https://img.shields.io/badge/db-SQL%20Server-CC2927?logo=microsoftsqlserver&logoColor=white)
![Messaging](https://img.shields.io/badge/messaging-MQTT%20(Mosquitto)-660066?logo=eclipsemosquitto&logoColor=white)
![Status](https://img.shields.io/badge/status-working%20prototype-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

> **College project.** Built as a hands-on IoT / full-stack coursework project
> to demonstrate an end-to-end system: embedded firmware → messaging → backend →
> database → real-time web UI. See [About this project](#about-this-project).

The system watches physical **zones** (e.g. a hall) with cheap ESP32 hardware:
an **ESP32 sensor node** (motion, door reed switch, RFID reader, buzzer) and an
**ESP32-CAM** (live video + snapshots). Events flow over **MQTT** to a
**Node/Express** backend that stores them in **SQL Server**, raises security
alerts, captures camera snapshots, and streams everything to a **React**
dashboard in real time over WebSocket.

---

## Features

- **Real-time event feed** — motion, door open/close, and RFID scans appear on
  the dashboard instantly over WebSocket.
- **RFID access control** — an authorised card logs a `door open` event and an
  automatic `door closed` 10 s later; an unknown card raises a security alert.
- **Live camera + snapshots** — ESP32-CAM serves an MJPEG stream; the backend
  grabs a JPEG snapshot on motion and on unknown-card alerts and links it to the
  event.
- **Arm / disarm** — when armed, motion and door-open events trigger alerts and
  sound the buzzer; unknown RFID cards always do.
- **Brute-force detection** — several unknown cards in a short window escalates
  to a single critical alert.
- **Authentication** — the dashboard, REST API and WebSocket require a JWT;
  users live in SQL Server with **bcrypt-hashed** passwords.
- **Device-offline detection** — a stopped heartbeat (or MQTT last-will) raises a
  `device_offline` alert.
- **Notifications (optional)** — Telegram and/or email on alerts.
- **Dual-toolchain firmware** — each node builds in **both** the Arduino IDE and
  PlatformIO from the same flat sketch folder.

## Architecture

```
 ┌────────────────┐     MJPEG/HTTP      ┌──────────────────┐
 │  ESP32-CAM     │◄────────────────────┤ Dashboard (React) │
 │  (per zone)    │   /stream /capture  │                   │
 └────────┬───────┘                     └─────────▲─────────┘
          │ /capture (snapshot on event)          │ WebSocket (live events)
          ▼                                        │
 ┌─────────────────────────────────────────────────────────────┐
 │                   Backend (Node / Express)                   │
 │   MQTT subscriber · REST API · WebSocket · alert engine      │
 └────────▲──────────────────────────────────────────────┬─────┘
          │ MQTT (events)                                 │ stores
          │                                               ▼
 ┌────────┴─────────┐                            ┌──────────────────┐
 │  ESP32 sensor    │                            │   SQL Server DB   │
 │ (motion+door+RFID)│                            │ events · alerts · │
 │  + buzzer        │                            │ snapshots · users │
 └──────────────────┘                            └──────────────────┘

        MQTT Broker: Mosquitto  (nodes publish · backend subscribes)
```

Full write-up in [`docs/architecture.md`](docs/architecture.md).

## System behaviour (finite state machines)

**Supervisory states** — the system is `DISARMED`, `ARMED`, or in `ALARM`:

![System FSM](docs/images/fsm-system.png)

**Access control** — an authorised card opens the door for 10 seconds:

![Door FSM](docs/images/fsm-door.png)

Diagram sources (Mermaid) are in [`docs/fsm.md`](docs/fsm.md).

## Tech stack

| Layer      | Tech |
|------------|------|
| Firmware   | ESP32 / ESP32-CAM (Arduino framework), PlatformIO, MFRC522, PubSubClient, ArduinoJson |
| Messaging  | MQTT (Eclipse Mosquitto) |
| Backend    | Node.js, Express, `mssql`, WebSocket (`ws`), JWT, bcrypt |
| Database   | Microsoft SQL Server (LocalDB for dev) |
| Frontend   | React, Vite |

## Repo layout

```
firmware/camera-node/   PlatformIO/Arduino — ESP32-CAM MJPEG stream + snapshot
firmware/sensor-node/   PlatformIO/Arduino — motion + door + RFID -> MQTT
firmware/rc522-test/    standalone RC522 reader test sketch
backend/                Node/Express API, MQTT subscriber, WebSocket, SQL Server
dashboard/              React (Vite) dashboard
docs/                   architecture, event/DB schema, wiring, FSM, troubleshooting
```

## Quickstart (software — no hardware needed to develop against it)

1. **MQTT broker** — install Mosquitto and run it on port 1883
   (`mosquitto` or `mosquitto -v` for verbose logs).

2. **SQL Server** — the backend uses SQL Server via Windows (trusted) auth. The
   defaults target **SQL Server LocalDB** (`(localdb)\MSSQLLocalDB`). Start it and
   create the DB once:
   ```
   sqllocaldb start MSSQLLocalDB
   sqlcmd -S "(localdb)\MSSQLLocalDB" -E -Q "IF DB_ID('ids') IS NULL CREATE DATABASE ids;"
   ```
   Tables are created automatically on first backend startup. To use a full SQL
   Server, set `SQL_SERVER`/`SQL_DATABASE` (or `SQL_CONNECTION_STRING`) in
   `backend/.env`.

3. **Backend**
   ```
   cd backend
   cp .env.example .env     # then set a real JWT_SECRET
   npm install
   npm run dev              # http://localhost:4000
   ```
   Dashboard logins live in the SQL Server `users` table; on an empty DB the
   backend seeds one admin from `ADMIN_USERNAME`/`ADMIN_PASSWORD`. Create or reset
   an admin at any time:
   ```
   npm run seed-admin               # username "admin", random password (printed once)
   npm run seed-admin alice s3cret  # explicit username + password
   ```
   Then edit `backend/src/config/zones.json` with your real zones / camera IPs.

4. **Dashboard**
   ```
   cd dashboard
   cp .env.example .env
   npm install
   npm run dev              # http://localhost:5173
   ```

5. **Try it without hardware** — publish a fake event and watch it flow through:
   ```
   mosquitto_pub -t ids/hall/rfid -m "{\"zone\":\"hall\",\"deviceType\":\"sensor\",\"eventType\":\"rfid\",\"timestamp\":\"2026-09-03T12:00:00Z\",\"payload\":{\"uid\":\"04A3B2C1\"}}"
   ```
   An unregistered UID raises a security **alert** and tells the zone's sensor to
   sound the alarm. Enroll the UID under **Employees** to make it authorised.

## Security features

- **Login / auth** — dashboard sign-in required; REST API and WebSocket require a
  JWT. Users are stored in SQL Server with **bcrypt-hashed** passwords; manage
  them with `npm run seed-admin`. Tokens are signed with `JWT_SECRET`.
- **Arm / disarm** — toggle in the dashboard header (optional auto schedule).
- **Notifications** — Telegram and/or email on alerts (`TELEGRAM_*` / `SMTP_*` in
  `backend/.env`; off by default — logs only).
- **Device-offline alerts** — a stopped heartbeat or MQTT last-will raises a
  `device_offline` alert.
- **MQTT broker auth (optional)** — create a password file with
  `mosquitto_passwd`, add `password_file` + `allow_anonymous false` to
  `mosquitto.conf`, then set `MQTT_USERNAME`/`MQTT_PASSWORD` in `backend/.env` and
  each firmware `config.h`.

## Firmware (hardware)

Each node is a flat sketch folder — `<node>.ino` + `config.h` in one directory —
so it opens **either in the Arduino IDE or in PlatformIO**.

**First, create your per-device config** (credentials are gitignored):
```
cd firmware/sensor-node
cp config.h.example config.h    # then edit WiFi SSID/password, zone, MQTT host
```
Do the same in `firmware/camera-node`. See [`docs/wiring.md`](docs/wiring.md) for
pin connections and [`firmware/README.md`](firmware/README.md) for full Arduino
IDE setup.

**Arduino IDE (2.x)** — install the **ESP32 boards** and (sensor) libraries
**MFRC522**, **PubSubClient**, **ArduinoJson**; open the `.ino`; select the board
(**ESP32 Dev Module** / **AI Thinker ESP32-CAM**) + COM port; Upload; Serial
Monitor at 115200.

**PlatformIO**
```
cd firmware/sensor-node        # or firmware/camera-node
pio run                        # compile
pio run -t upload              # flash
pio device monitor             # serial at 115200
```

## Documentation

- [`docs/architecture.md`](docs/architecture.md) — components & data flow
- [`docs/event-schema.md`](docs/event-schema.md) — MQTT topics & message shapes
- [`docs/database-schema.md`](docs/database-schema.md) — SQL Server tables
- [`docs/wiring.md`](docs/wiring.md) — hardware pinout
- [`docs/fsm.md`](docs/fsm.md) — finite state machines
- [`docs/troubleshooting-mqtt.md`](docs/troubleshooting-mqtt.md) — connectivity fixes
- `ids-project-todos.md` — phased build checklist

## About this project

This is a **college / coursework project**. The goal was to design and build a
complete IoT system spanning every layer — embedded firmware, a messaging bus, a
backend service with a relational database, and a real-time web dashboard — and
to handle the realities of real hardware (flaky GPIO pins on a clone RFID reader,
ESP32-CAM brownouts, WiFi/hotspot band issues). It is a working prototype for
learning and demonstration, not a hardened production security product.

## License

Released under the [MIT License](LICENSE) — free to use, modify and distribute
with attribution.
