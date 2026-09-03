# Wiring reference

This is the text reference; draw the actual Fritzing/schematic diagram once
the hardware is on the bench (Phase 8 checklist item).

## Sensor node — ESP32 dev board + PIR (HC-SR501) + RC522

| RC522 pin | ESP32 pin | Notes |
|-----------|-----------|-------|
| SDA/SS    | GPIO5     | chip select, configurable in `config.h` (`RFID_SS_PIN`) |
| SCK       | GPIO18    | VSPI default |
| MOSI      | GPIO23    | VSPI default |
| MISO      | GPIO19    | VSPI default |
| RST       | GPIO22    | configurable (`RFID_RST_PIN`) |
| 3.3V      | 3V3       | **RC522 is 3.3V only — do not power from 5V** |
| GND       | GND       | |

| PIR (HC-SR501) pin | ESP32 pin | Notes |
|---------------------|-----------|-------|
| OUT                 | GPIO13    | configurable (`PIR_PIN`); digital HIGH on motion |
| VCC                 | 5V        | |
| GND                 | GND       | |

Give the PIR ~30-60s after power-up to calibrate before trusting readings
(known HC-SR501 quirk — worth a line in the report).

## Camera node — ESP32-CAM (AI-Thinker)

Pin mapping is fixed by the module (see `firmware/camera-node/src/main.cpp`
for the exact GPIO map) — nothing to wire beyond power and the FTDI
programmer for flashing:

- FTDI TX -> ESP32-CAM U0R (RX)
- FTDI RX -> ESP32-CAM U0T (TX)
- FTDI GND -> GND
- 5V external supply -> 5V, GND (the FTDI adapter's 3.3V/5V line usually
  can't supply enough current for the camera + WiFi — use a separate 5V
  supply and share only GND with the FTDI adapter)
- GPIO0 -> GND only while flashing (remove/float for normal boot)
