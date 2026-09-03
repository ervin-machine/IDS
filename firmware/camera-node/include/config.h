#pragma once

// Per-device settings. Copy this file's values before flashing each camera
// node — every camera in a zone needs a unique zone name here.
#define ZONE_NAME "hall"

#define WIFI_SSID "your-wifi-ssid"
#define WIFI_PASSWORD "your-wifi-password"

// Frame size / quality tuned for stability over WiFi on the AI-Thinker
// module. See docs/architecture.md for the throughput tradeoffs — bump
// FRAMESIZE up only after confirming the stream stays stable at this
// setting (Phase 2 checklist item: "note the limits for your report").
#define CAMERA_FRAMESIZE FRAMESIZE_VGA // 640x480
#define CAMERA_JPEG_QUALITY 12         // lower = higher quality, more bandwidth
