#pragma once

// Per-device settings. Every sensor node needs a unique zone name matching
// an entry in backend/src/config/zones.json.
#define ZONE_NAME "hall"

#define WIFI_SSID "your-wifi-ssid"
#define WIFI_PASSWORD "your-wifi-password"

#define MQTT_HOST "192.168.1.10" // machine running Mosquitto
#define MQTT_PORT 1883

// Wiring (plain ESP32 dev board, VSPI default pins for RC522):
//   RC522   SDA/SS -> GPIO5   SCK  -> GPIO18
//           MOSI    -> GPIO23  MISO -> GPIO19
//           RST     -> GPIO22  3.3V/GND
//   Motion  OUT     -> GPIO13  (IR obstacle-avoidance module, digital HIGH on
//                      detect — swap in an HC-SR501 PIR here later with no
//                      code changes, same digital-HIGH-on-motion contract)
//   Reed    D0 -> GPIO14, VCC -> 3.3V/5V (per module), GND -> GND, A0 unused
//           (module has its own comparator/pull-up — plain INPUT, not
//           INPUT_PULLUP. Which digitalRead() level means "open" depends on
//           the module's onboard threshold pot — see DOOR_OPEN_LEVEL below.)
//   Buzzer  + -> GPIO25 (active buzzer, digitalWrite HIGH to sound)
//   RGB LED R -> GPIO26, G -> GPIO27, B -> GPIO33 (assumes common cathode —
//           if yours is common anode, invert the HIGH/LOW in setAlarmColor())
#define RFID_SS_PIN 5
#define RFID_RST_PIN 22
#define MOTION_PIN 13
#define REED_PIN 14
#define BUZZER_PIN 25
#define LED_RED_PIN 26
#define LED_GREEN_PIN 27
#define LED_BLUE_PIN 33

// Flip to LOW if testing shows your reed module's D0 reads the opposite way
// (bring the magnet close/away while watching the serial monitor to check).
#define DOOR_OPEN_LEVEL HIGH

#define HEARTBEAT_INTERVAL_MS 30000
#define MOTION_DEBOUNCE_MS 3000
#define RFID_DEBOUNCE_MS 2000
#define DOOR_DEBOUNCE_MS 300
#define ALARM_DURATION_MS 1500
