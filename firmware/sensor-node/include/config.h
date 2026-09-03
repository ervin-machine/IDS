#pragma once

// Per-device settings. Every sensor node needs a unique zone name matching
// an entry in backend/src/config/zones.json.
#define ZONE_NAME "hall"

#define WIFI_SSID "your-wifi-ssid"
#define WIFI_PASSWORD "your-wifi-password"

#define MQTT_HOST "192.168.1.10" // machine running Mosquitto
#define MQTT_PORT 1883

// Wiring (plain ESP32 dev board, VSPI default pins for RC522):
//   RC522  SDA/SS -> GPIO5   SCK  -> GPIO18
//          MOSI    -> GPIO23  MISO -> GPIO19
//          RST     -> GPIO22  3.3V/GND
//   PIR    OUT     -> GPIO13  5V/GND (HC-SR501 is 5V tolerant on OUT)
#define RFID_SS_PIN 5
#define RFID_RST_PIN 22
#define PIR_PIN 13

#define HEARTBEAT_INTERVAL_MS 30000
#define MOTION_DEBOUNCE_MS 3000
#define RFID_DEBOUNCE_MS 2000
