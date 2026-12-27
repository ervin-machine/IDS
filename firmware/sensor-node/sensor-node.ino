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

static void connectWifi() {
  WiFi.mode(WIFI_STA);
  // Phone hotspots drop "sleepy" clients, which shows up as endless reconnect
  // dots and MQTT rc=-2. Keep the radio awake and let the core auto-reconnect.
  WiFi.persistent(false);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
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

  // Last-will: if this node drops off the network, the broker publishes this
  // retained "offline" status for us, so the backend notices immediately.
  char statusTopic[48];
  snprintf(statusTopic, sizeof(statusTopic), "ids/%s/status", ZONE_NAME);
  const char *willMsg = "{\"deviceType\":\"sensor\",\"status\":\"offline\"}";
  const char *user = strlen(MQTT_USERNAME) ? MQTT_USERNAME : nullptr;
  const char *pass = strlen(MQTT_PASSWORD) ? MQTT_PASSWORD : nullptr;

  if (mqtt.connect(clientId.c_str(), user, pass, statusTopic, 1, true, willMsg)) {
    Serial.println(" connected");
    // Announce we're online (retained, clears the will's offline state).
    mqtt.publish(statusTopic, "{\"deviceType\":\"sensor\",\"status\":\"online\"}", true);
    char cmdTopic[48];
    snprintf(cmdTopic, sizeof(cmdTopic), "ids/%s/cmd", ZONE_NAME);
    mqtt.subscribe(cmdTopic, 1); // backend -> this node commands (e.g. intruder alarm)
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

// --- Non-blocking buzzer engine -------------------------------------------
// Plays a sequence of durations (ms) alternating ON, OFF, ON, OFF... starting
// with ON. updateAlarm() advances it from loop(), so nothing ever blocks.
static const uint16_t *alarmPattern = nullptr;
static uint8_t alarmPatternLen = 0;
static uint8_t alarmStep = 0;
static unsigned long alarmStepUntil = 0;

static void startAlarmPattern(const uint16_t *pattern, uint8_t len) {
  if (len == 0) return;
  alarmPattern = pattern;
  alarmPatternLen = len;
  alarmStep = 0;
  digitalWrite(BUZZER_PIN, HIGH); // step 0 is always ON
  alarmStepUntil = millis() + pattern[0];
}

// A single short beep — the local "card read / motion / door" chirp.
static void triggerAlarm(unsigned long durationMs) {
  static uint16_t single;
  single = (uint16_t)durationMs;
  startAlarmPattern(&single, 1);
}

// Loud, obviously-different pattern for an unauthorised card. Triggered by the
// backend over MQTT (ids/<zone>/cmd) once it finds the UID isn't enrolled.
static const uint16_t INTRUDER_PATTERN[] = {400, 150, 400, 150, 400, 150, 400, 150, 900};

static void updateAlarm() {
  if (!alarmPattern) return;
  if (millis() < alarmStepUntil) return;
  alarmStep++;
  if (alarmStep >= alarmPatternLen) { // pattern finished
    digitalWrite(BUZZER_PIN, LOW);
    alarmPattern = nullptr;
    return;
  }
  digitalWrite(BUZZER_PIN, (alarmStep % 2 == 0) ? HIGH : LOW); // even step = ON
  alarmStepUntil = millis() + alarmPattern[alarmStep];
}

// Handles commands the backend publishes to ids/<zone>/cmd.
static void onMqttMessage(char *topic, byte *payload, unsigned int length) {
  JsonDocument doc;
  if (deserializeJson(doc, payload, length)) return; // ignore malformed
  const char *cmd = doc["cmd"] | "";
  if (strcmp(cmd, "alarm") == 0) {
    const char *pattern = doc["pattern"] | "";
    if (strcmp(pattern, "intruder") == 0) {
      startAlarmPattern(INTRUDER_PATTERN, sizeof(INTRUDER_PATTERN) / sizeof(INTRUDER_PATTERN[0]));
      Serial.println("[cmd] intruder alarm");
    }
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

  SPI.begin(RFID_SCK_PIN, RFID_MISO_PIN, RFID_MOSI_PIN, RFID_SS_PIN);
  rfid.PCD_Init();
  rfid.PCD_DumpVersionToSerial(); // sanity check (some clones report a bogus
                                  // version like 0x82 but still read cards fine)
  rfid.PCD_Init();

  connectWifi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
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
