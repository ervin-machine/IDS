// Camera node firmware — ESP32-CAM (AI-Thinker module).
// Serves a single JPEG on /capture and a health check on / (port 80), and a
// live MJPEG stream on /stream (port 81). The stream runs on its own server
// (own task) so a long-lived stream never blocks /capture — the backend must
// always be able to grab a snapshot while the dashboard is viewing the stream.
// See docs/architecture.md and docs/event-schema.md for how this fits
// into the rest of the system.

#include <Arduino.h>
#include <WiFi.h>
#include <esp_camera.h>
#include <esp_http_server.h>
#include "config.h"

// AI-Thinker ESP32-CAM pin map
#define PWDN_GPIO_NUM 32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM 0
#define SIOD_GPIO_NUM 26
#define SIOC_GPIO_NUM 27
#define Y9_GPIO_NUM 35
#define Y8_GPIO_NUM 34
#define Y7_GPIO_NUM 39
#define Y6_GPIO_NUM 36
#define Y5_GPIO_NUM 21
#define Y4_GPIO_NUM 19
#define Y3_GPIO_NUM 18
#define Y2_GPIO_NUM 5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM 23
#define PCLK_GPIO_NUM 22

static httpd_handle_t appServer = nullptr;    // port 80: health (/) + /capture
static httpd_handle_t streamServer = nullptr; // port 81: MJPEG /stream

static void connectWifi() {
  WiFi.mode(WIFI_STA);
  // Keep the radio awake — phone hotspots drop sleepy clients (reconnect loops).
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
}

// Reconnects in the background; call from loop().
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

static bool initCamera() {
  camera_config_t config = {};
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sscb_sda = SIOD_GPIO_NUM;
  config.pin_sscb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  config.frame_size = CAMERA_FRAMESIZE;
  config.jpeg_quality = CAMERA_JPEG_QUALITY;
  config.fb_count = psramFound() ? 2 : 1;
  config.fb_location = psramFound() ? CAMERA_FB_IN_PSRAM : CAMERA_FB_IN_DRAM;
  config.grab_mode = CAMERA_GRAB_WHEN_EMPTY;

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("[camera] init failed: 0x%x\n", err);
    return false;
  }
  return true;
}

static esp_err_t captureHandler(httpd_req_t *req) {
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) {
    httpd_resp_send_500(req);
    return ESP_FAIL;
  }
  httpd_resp_set_type(req, "image/jpeg");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  esp_err_t res = httpd_resp_send(req, (const char *)fb->buf, fb->len);
  esp_camera_fb_return(fb);
  return res;
}

static const char *STREAM_BOUNDARY = "\r\n--frame\r\n";
static const char *STREAM_PART = "Content-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n";

static esp_err_t streamHandler(httpd_req_t *req) {
  httpd_resp_set_type(req, "multipart/x-mixed-replace;boundary=frame");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");

  char partBuf[64];
  while (true) {
    camera_fb_t *fb = esp_camera_fb_get();
    if (!fb) {
      Serial.println("[stream] frame capture failed");
      break;
    }

    size_t partLen = snprintf(partBuf, sizeof(partBuf), STREAM_PART, fb->len);
    esp_err_t err = httpd_resp_send_chunk(req, STREAM_BOUNDARY, strlen(STREAM_BOUNDARY));
    if (err == ESP_OK) err = httpd_resp_send_chunk(req, partBuf, partLen);
    if (err == ESP_OK) err = httpd_resp_send_chunk(req, (const char *)fb->buf, fb->len);
    esp_camera_fb_return(fb);

    if (err != ESP_OK) break; // client disconnected
  }
  httpd_resp_send_chunk(req, nullptr, 0);
  return ESP_OK;
}

static esp_err_t healthHandler(httpd_req_t *req) {
  httpd_resp_set_type(req, "application/json");
  httpd_resp_sendstr(req, "{\"zone\":\"" ZONE_NAME "\",\"ok\":true}");
  return ESP_OK;
}

static void startHttpServer() {
  // App server on port 80: health + single-shot capture. Kept on its own
  // server/task from the stream so the backend can always fetch a snapshot
  // via /capture even while the dashboard holds the MJPEG /stream open.
  httpd_config_t appConfig = HTTPD_DEFAULT_CONFIG();
  appConfig.server_port = 80;
  appConfig.ctrl_port = 32080;
  appConfig.max_uri_handlers = 4;
  if (httpd_start(&appServer, &appConfig) == ESP_OK) {
    httpd_uri_t captureUri = {"/capture", HTTP_GET, captureHandler, nullptr};
    httpd_uri_t healthUri = {"/", HTTP_GET, healthHandler, nullptr};
    httpd_register_uri_handler(appServer, &captureUri);
    httpd_register_uri_handler(appServer, &healthUri);
  } else {
    Serial.println("[http] failed to start app server (:80)");
  }

  // Stream server on port 81 with its own ctrl_port so the two servers don't
  // clash. The blocking MJPEG loop lives here, isolated from /capture.
  httpd_config_t streamConfig = HTTPD_DEFAULT_CONFIG();
  streamConfig.server_port = 81;
  streamConfig.ctrl_port = 32081;
  if (httpd_start(&streamServer, &streamConfig) == ESP_OK) {
    httpd_uri_t streamUri = {"/stream", HTTP_GET, streamHandler, nullptr};
    httpd_register_uri_handler(streamServer, &streamUri);
  } else {
    Serial.println("[http] failed to start stream server (:81)");
  }

  Serial.println("[http] app server :80 (/ /capture), stream server :81 (/stream)");
}

void setup() {
  Serial.begin(115200);
  Serial.printf("\n[camera-node] zone=%s booting...\n", ZONE_NAME);

  if (!initCamera()) {
    Serial.println("[camera] halting — check wiring/PSRAM config");
    while (true) delay(1000);
  }

  connectWifi();
  startHttpServer();
}

void loop() {
  ensureWifi();
  delay(1000);
}
