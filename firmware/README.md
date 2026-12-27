# Firmware — Arduino IDE setup

Two nodes, each a self-contained sketch folder (`<node>.ino` + `config.h`):

- `sensor-node/` — plain ESP32 + IR motion sensor + reed switch + RC522 RFID + buzzer
- `camera-node/` — ESP32-CAM (AI-Thinker), MJPEG stream + snapshot endpoint

The same folders also build under PlatformIO (`pio run`); nothing here stops
that. See `../docs/wiring.md` for pin connections.

## 1. Install the ESP32 core (once)

Arduino IDE → **File ▸ Preferences ▸ Additional boards manager URLs**, add:

```
https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
```

Then **Tools ▸ Board ▸ Boards Manager**, search **esp32** (by Espressif
Systems) and install it.

## 2. Install libraries (sensor node only — once)

**Tools ▸ Manage Libraries**, install:

| Library | Author | Used for |
|---|---|---|
| **MFRC522** | GithubCommunity / miguelbalboa | RC522 RFID reader |
| **PubSubClient** | Nick O'Leary | MQTT publishing |
| **ArduinoJson** | Benoit Blanchon (v7.x) | building the event JSON |

The camera node needs no extra libraries — `esp_camera.h` and
`esp_http_server.h` ship with the ESP32 core.

## 3. Edit `config.h` for each device

Open the sketch and edit its `config.h` **before** uploading:

- `ZONE_NAME` — must match a zone in `backend/src/config/zones.json`
- `WIFI_SSID` / `WIFI_PASSWORD`
- `MQTT_HOST` — the IP of the PC running Mosquitto (sensor node only)
- Pin numbers — only if your wiring differs from `docs/wiring.md`

Give each physical device a unique `ZONE_NAME` (or extend the scheme if you run
more than one device per zone).

## 4. Board settings & upload

Open the `.ino` (double-clicking it opens the whole sketch folder), pick the
board and port under **Tools**, then **Upload** (→). Serial Monitor at **115200**.

### Sensor node
- **Board:** ESP32 Dev Module
- **Port:** the board's COM port (COM8 in this kit)
- Defaults for the rest are fine.

### Camera node (ESP32-CAM)
- **Board:** AI Thinker ESP32-CAM
- **PSRAM:** Enabled
- **Partition Scheme:** Huge APP (3MB No OTA) — the sketch won't fit otherwise
- **Port:** COM9 in this kit

The ESP32-CAM has no USB. Flash it via an **ESP32-CAM-MB** base (plug-and-play)
or an FTDI adapter. With a bare FTDI: wire **GPIO0 → GND** to enter flash mode,
press reset, Upload, then remove the GPIO0→GND jumper and reset to run. See
`../docs/wiring.md`.

## 5. Check it works

- **Sensor node** serial shows WiFi + MQTT connecting, then `[mqtt] published ...`
  lines on motion / door / RFID. Subscribe on the PC to watch them arrive:
  `mosquitto_sub -t "ids/#" -v`
- **Camera node** serial prints its IP. Open `http://<that-ip>/stream` in a
  browser for live video, `http://<that-ip>/capture` for a single JPEG. Put
  that IP into the zone's `cameraHost` in `backend/src/config/zones.json`.

## Troubleshooting

- **`A device attached to the system is not functioning` / can't open COM port** —
  usually a power/cable issue: the board browns out and drops its USB. Try a
  known-good data cable straight into the PC, unplug sensors and retry, and make
  sure the RC522 is on **3.3V**, not 5V. Also close any other Serial Monitor
  holding the port.
- **RC522 not reading** — it is a 3.3V device; check SPI wiring against
  `docs/wiring.md`. The sketch prints the reader's firmware version at boot.
- **Camera `init failed` / brownout** — the ESP32-CAM needs a solid 5V supply;
  a weak USB port causes reboot loops.
