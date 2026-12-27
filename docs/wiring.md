# Wiring reference

This is the text reference; draw the actual Fritzing/schematic diagram once
the hardware is on the bench (Phase 8 checklist item).

## Sensor node — ESP32 dev board + IR obstacle sensor + reed switch + RC522 + buzzer

| RC522 pin | ESP32 pin | Notes |
|-----------|-----------|-------|
| SDA/SS    | GPIO5     | chip select, configurable in `config.h` (`RFID_SS_PIN`) |
| SCK       | GPIO18    | VSPI default |
| MOSI      | GPIO23    | VSPI default |
| MISO      | GPIO19    | VSPI default |
| RST       | GPIO22    | configurable (`RFID_RST_PIN`) |
| 3.3V      | 3V3       | **RC522 is 3.3V only — do not power from 5V** |
| GND       | GND       | |

| IR obstacle sensor pin | ESP32 pin | Notes |
|-------------------------|-----------|-------|
| OUT                     | GPIO13    | configurable (`MOTION_PIN`); digital HIGH on detect. Adjust the onboard potentiometer to set detection range. A PIR (HC-SR501) can drop in here later on the same pin with no code changes — same digital-HIGH-on-motion contract. |
| VCC                     | 5V or 3.3V (check your module's silkscreen) | |
| GND                     | GND       | |

| Reed switch module pin | ESP32 pin | Notes |
|--------------------------|-----------|-------|
| D0 (digital out)         | GPIO14    | configurable (`REED_PIN`); module has its own comparator, so the firmware uses plain `INPUT`, not `INPUT_PULLUP` |
| A0 (analog out)          | not connected | unused — we only need the digital threshold output |
| VCC                      | 3.3V or 5V — check silkscreen | |
| GND                      | GND       | |

This is the 4-pin comparator-module style reed switch (common in generic
sensor kits), not a bare 2-leg switch. Which `digitalRead()` level means
"open" vs "closed" depends on the module's onboard sensitivity
potentiometer — **test it**: watch the serial monitor while bringing a
magnet close/away, and set `DOOR_OPEN_LEVEL` in `config.h` to match
(defaults to `HIGH` = open). Mount one half (the module) on the
door/frame and the magnet on the door itself.

| Buzzer module pin | ESP32 pin | Notes |
|---------------------|-----------|-------|
| VCC                 | 5V (or 3.3V, check silkscreen) | |
| GND                 | GND       | |
| I/O / S / SIG       | GPIO25    | `digitalWrite(HIGH)` sounds it — this is an active buzzer module with its own oscillator, no PWM/`tone()` needed |

No LED is wired currently — the alarm is buzzer-only. If you get an LED
module later (the kit has a few: 3-color, RGB SMD, or bicolor), it's a
small firmware addition to bring back a visual indicator alongside the
beep.

Give the IR obstacle sensor a minute to settle after power-up, and if you
later swap in a PIR (HC-SR501), give that ~30-60s to calibrate before
trusting readings (known HC-SR501 quirk — worth a line in the report).

## Camera node — ESP32-CAM (AI-Thinker)

Pin mapping is fixed by the module (see `firmware/camera-node/camera-node.ino`
for the exact GPIO map) — nothing to wire, since this board plugs into an
**ESP32-CAM-MB** programmer base: the ESP32-CAM's pin header seats directly
into the MB's socket, and the MB's onboard USB-serial chip handles TX/RX,
power, and the GPIO0/reset bootloader sequencing automatically. No manual
jumpering (no GPIO0→GND, no separate programmer, no crossed TX/RX wiring)
and no separate 5V supply — the MB's USB connection supplies power too.

**Flashing sequence:**
1. Seat the ESP32-CAM into the ESP32-CAM-MB and plug the MB into USB.
2. `cd firmware/camera-node && pio run -t upload --upload-port COMx`
   (substitute the COM port the MB enumerates as).
3. If upload gets stuck at "Connecting...", some ESP32-CAM-MB revisions
   need the onboard boot button held during the upload attempt (or a
   power-cycle right as the upload starts) — check your board's silkscreen
   for a button labeled `IO0`/`BOOT` if auto-reset doesn't kick in.
4. Once flashed, `pio device monitor` to confirm it boots, connects to
   WiFi, and starts the HTTP server — no rewiring needed between flashing
   and normal operation, unlike the bare-module + external-programmer
   setup.
