// Sensor node firmware — plain ESP32 + IR obstacle sensor (motion) + reed
// switch (door) + RC522 RFID reader, with a local active-buzzer alarm.
// Publishes motion/door/rfid/heartbeat events over MQTT. See
// docs/event-schema.md for the exact message shape and topics.

#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ArduinoJson.h>
#include <time.h>
#include "config.h"

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
MFRC522 rfid(RFID_SS_PIN, RFID_RST_PIN);

unsigned long lastHeartbeat = 0;
unsigned long lastMotionPublish = 0;
unsigned long lastRfidPublish = 0;
int lastMotionState = LOW;

unsigned long alarmOffAt = 0;

static void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("[wifi] connecting to %s", WIFI_SSID);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\n[wifi] connected, IP: %s\n", WiFi.localIP().toString().c_str());

  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  Serial.print("[time] syncing via NTP");
  time_t now = time(nullptr);
  int attempts = 0;
  while (now < 8 * 3600 * 2 && attempts < 20) { // wait for a plausible epoch time
    delay(500);
    Serial.print(".");
    now = time(nullptr);
    attempts++;
  }
  Serial.println(now < 8 * 3600 * 2 ? " failed (will send null timestamps)" : " done");
}

static void ensureWifi() {
  static unsigned long lastAttempt = 0;
  if (WiFi.status() == WL_CONNECTED) return;
  unsigned long now = millis();
  if (now - lastAttempt < 5000) return;
  lastAttempt = now;
  Serial.println("[wifi] reconnecting...");
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

static bool nowIso8601(char *buf, size_t len) {
  time_t now = time(nullptr);
  if (now < 8 * 3600 * 2) return false; // not synced yet
  struct tm timeinfo;
  gmtime_r(&now, &timeinfo);
  strftime(buf, len, "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
  return true;
}

static void ensureMqtt() {
  static unsigned long lastAttempt = 0;
  if (mqtt.connected()) return;
  unsigned long now = millis();
  if (now - lastAttempt < 5000) return;
  lastAttempt = now;

  Serial.print("[mqtt] connecting...");
  String clientId = String("sensor-") + ZONE_NAME;
  if (mqtt.connect(clientId.c_str())) {
    Serial.println(" connected");
  } else {
    Serial.printf(" failed, rc=%d\n", mqtt.state());
  }
}

static void publishEvent(const char *eventType, JsonObject payload) {
  char timestamp[25];
  bool haveTime = nowIso8601(timestamp, sizeof(timestamp));

  JsonDocument doc;
  doc["zone"] = ZONE_NAME;
  doc["deviceType"] = "sensor";
  doc["eventType"] = eventType;
  if (haveTime) doc["timestamp"] = timestamp;
  else doc["timestamp"] = nullptr;
  doc["payload"] = payload;

  char out[256];
  size_t n = serializeJson(doc, out, sizeof(out));

  char topic[48];
  snprintf(topic, sizeof(topic), "ids/%s/%s", ZONE_NAME, eventType);

  uint8_t qos = strcmp(eventType, "heartbeat") == 0 ? 0 : 1;
  mqtt.publish(topic, (const uint8_t *)out, n, qos > 0);
  Serial.printf("[mqtt] published %s: %s\n", topic, out);
}

// Non-blocking: sounds the buzzer now, silences it automatically once
// updateAlarm() (called every loop) sees durationMs has elapsed.
static void triggerAlarm(unsigned long durationMs) {
  digitalWrite(BUZZER_PIN, HIGH);
  alarmOffAt = millis() + durationMs;
}

static void updateAlarm() {
  if (alarmOffAt != 0 && millis() >= alarmOffAt) {
    digitalWrite(BUZZER_PIN, LOW);
    alarmOffAt = 0;
  }
}

static void checkMotion() {
  int state = digitalRead(MOTION_PIN);
  unsigned long now = millis();
  if (state == HIGH && lastMotionState == LOW && now - lastMotionPublish > MOTION_DEBOUNCE_MS) {
    JsonDocument payloadDoc;
    publishEvent("motion", payloadDoc.to<JsonObject>());
    triggerAlarm(ALARM_DURATION_MS);
    lastMotionPublish = now;
  }
  lastMotionState = state;
}

static void checkDoor() {
  static int lastStableState = -1;
  static int lastRawState = -1;
  static unsigned long lastChangeMs = 0;

  int raw = digitalRead(REED_PIN); // module's own comparator drives this pin
  unsigned long now = millis();
  if (raw != lastRawState) {
    lastChangeMs = now;
    lastRawState = raw;
  }
  if (now - lastChangeMs < DOOR_DEBOUNCE_MS || raw == lastStableState) return;

  lastStableState = raw;
  bool isOpen = raw == DOOR_OPEN_LEVEL;
  const char *state = isOpen ? "open" : "closed";

  JsonDocument payloadDoc;
  JsonObject payload = payloadDoc.to<JsonObject>();
  payload["state"] = state;
  publishEvent("door", payload);

  if (isOpen) triggerAlarm(ALARM_DURATION_MS);
}

static void checkRfid() {
  unsigned long now = millis();
  if (now - lastRfidPublish < RFID_DEBOUNCE_MS) return;
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;

  char uid[21] = {0};
  for (byte i = 0; i < rfid.uid.size && i * 2 < (int)sizeof(uid) - 1; i++) {
    snprintf(uid + i * 2, 3, "%02X", rfid.uid.uidByte[i]);
  }

  JsonDocument payloadDoc;
  JsonObject payload = payloadDoc.to<JsonObject>();
  payload["uid"] = uid;
  publishEvent("rfid", payload);
  // Sensor node doesn't know the employee DB — that lookup happens in the
  // backend (see docs/architecture.md). This is just a "card read" beep,
  // not a valid/invalid indicator.
  triggerAlarm(ALARM_DURATION_MS);

  lastRfidPublish = now;
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}

static void sendHeartbeatIfDue() {
  unsigned long now = millis();
  if (now - lastHeartbeat < HEARTBEAT_INTERVAL_MS) return;
  lastHeartbeat = now;

  JsonDocument payloadDoc;
  JsonObject payload = payloadDoc.to<JsonObject>();
  payload["uptimeSeconds"] = now / 1000;
  payload["rssi"] = WiFi.RSSI();
  publishEvent("heartbeat", payload);
}

void setup() {
  Serial.begin(115200);
  Serial.printf("\n[sensor-node] zone=%s booting...\n", ZONE_NAME);

  pinMode(MOTION_PIN, INPUT);
  pinMode(REED_PIN, INPUT); // module drives this pin itself, no internal pull-up needed
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  SPI.begin();
  rfid.PCD_Init();

  connectWifi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
}

void loop() {
  ensureWifi();
  ensureMqtt();
  mqtt.loop();

  checkMotion();
  checkDoor();
  checkRfid();
  updateAlarm();
  sendHeartbeatIfDue();
}
