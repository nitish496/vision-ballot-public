#pragma once
// Copy to config.local.h and fill in your settings. That file is gitignored.
// The original ESP32 uses 2.4 GHz WiFi; use a 2.4 GHz hotspot for testing.
const char* WIFI_SSID = "REPLACE_LOCALLY";
const char* WIFI_PASSWORD = "REPLACE_LOCALLY";
// Use a LAN address printed by `cd backend && npm run dev`.
// The browser must use that SAME backend (open http://localhost:3000).
const char* BACKEND_HOST = "192.168.1.100"; // Replace with the LAN IP printed by the Windows launcher.
const int BACKEND_PORT = 5000;
// Demo-only key; must match backend/.env. Change both together for private use.
const char* DEVICE_KEY = "dev-evm-key-change-me";
// Copy the boothId shown on vote-ballot.html after logging into this backend.
const char* BOOTH_ID = "YOUR_BOOTH_UUID";
// Supplied TFT/SD/RTC build button map. Each normally-open button joins its
// GPIO to GND; internal pull-ups are enabled. GPIO 27 is reserved for RTC_SCL.
#define BUTTON_1_PIN 13
#define BUTTON_2_PIN 14
#define BUTTON_3_PIN 25
#define BUTTON_4_PIN 26
// Active buzzer module signal pin. GPIO 33 is unused by TFT, SD, RTC, buttons.
#define BUZZER_PIN 33
#define BUZZER_ACTIVE_HIGH 1
