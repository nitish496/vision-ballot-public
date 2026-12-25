/*
  Vision Ballot ESP32 EVM: WiFi + ILI9341 TFT + SD + DS3231 RTC + 4 buttons + buzzer.

  Hardware pin map follows the supplied combined reference sketch. The four
  normally-open buttons are active-low and connect GPIO to GND. Button order
  maps to the candidate order returned when the officer arms the EVM.

  Serial Monitor (115200 baud) still accepts 1-4 for bench testing and
  "status" for diagnostics. Candidate/button choice is intentionally not
  written to SD or displayed after submission, to protect ballot secrecy.
  An active buzzer gives one short ready tone, two success tones, and a longer
  rejection tone.
*/
#if __has_include("config.local.h")
#include "config.local.h"
#else
#include "config.example.h"
#endif

#include <WiFi.h>
#include <HTTPClient.h>
#include <SPI.h>
#include <SD.h>
#include <Wire.h>
#include <RTClib.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>

// Supplied hardware reference pin map.
#define TFT_CS   2
#define TFT_DC   4
#define TFT_MOSI 16
#define TFT_SCK  17
#define TFT_LED  5
#define SD_CS    22
#define SD_MOSI  23
#define SD_MISO  19
#define SD_SCK   18
#define RTC_SDA  21
#define RTC_SCL  27

// Defaults match the supplied hardware reference. These can be overridden
// in config.local.h. In particular, GPIO 27 belongs to RTC_SCL, not a button.
#ifndef BUTTON_1_PIN
#define BUTTON_1_PIN 13
#endif
#ifndef BUTTON_2_PIN
#define BUTTON_2_PIN 14
#endif
#ifndef BUTTON_3_PIN
#define BUTTON_3_PIN 25
#endif
#ifndef BUTTON_4_PIN
#define BUTTON_4_PIN 26
#endif
#ifndef BUZZER_PIN
#define BUZZER_PIN 33
#endif
#ifndef BUZZER_ACTIVE_HIGH
#define BUZZER_ACTIVE_HIGH 1
#endif

SPIClass tftSPI(HSPI);
Adafruit_ILI9341 tft(&tftSPI, TFT_DC, TFT_CS, -1);
RTC_DS3231 rtc;

const int NUM_BUTTONS = 4;
const int buttonPins[NUM_BUTTONS] = {
  BUTTON_1_PIN, BUTTON_2_PIN, BUTTON_3_PIN, BUTTON_4_PIN
};
const unsigned long DEBOUNCE_MS = 35;
const unsigned long WIFI_TIMEOUT_MS = 20000;
const unsigned long SCAN_CONNECT_TIMEOUT_MS = 120;
const unsigned long RETRY_INTERVAL_MS = 15000;

bool lastReading[NUM_BUTTONS] = {HIGH, HIGH, HIGH, HIGH};
bool stableState[NUM_BUTTONS] = {HIGH, HIGH, HIGH, HIGH};
unsigned long lastChange[NUM_BUTTONS] = {0, 0, 0, 0};
bool sdOk = false;
bool rtcOk = false;
bool deviceReady = false;
unsigned long lastConnectionCheck = 0;
unsigned long lastClock = 0;
String backendHost = "";
String screenMessage = "Starting device...";
uint16_t screenMessageColor = ILI9341_YELLOW;
String displaySymbols[4];
String displayNames[4];
int displayCandidateCount = 0;
bool displayBallotArmed = false;
String displayToken = "";
unsigned long lastDisplayBallotPoll = 0;

void setBuzzer(bool enabled) {
  bool high = enabled ? (BUZZER_ACTIVE_HIGH != 0) : (BUZZER_ACTIVE_HIGH == 0);
  digitalWrite(BUZZER_PIN, high ? HIGH : LOW);
}

void beep(unsigned int onMs, unsigned int offMs = 0, unsigned int count = 1) {
  for (unsigned int i = 0; i < count; i++) {
    setBuzzer(true);
    delay(onMs);
    setBuzzer(false);
    if (offMs > 0 && i + 1 < count) delay(offMs);
  }
}

const char* wifiStatusName(wl_status_t status) {
  switch (status) {
    case WL_IDLE_STATUS: return "IDLE (still trying)";
    case WL_NO_SSID_AVAIL: return "WiFi network not found; ESP32 requires 2.4 GHz";
    case WL_CONNECTED: return "CONNECTED";
    case WL_CONNECT_FAILED: return "CONNECT_FAILED (check password)";
    case WL_CONNECTION_LOST: return "CONNECTION_LOST";
    case WL_DISCONNECTED: return "DISCONNECTED";
    default: return "unknown";
  }
}

void getTimestamp(char* buf, size_t len) {
  if (!rtcOk) {
    snprintf(buf, len, "no RTC");
    return;
  }
  DateTime now = rtc.now();
  snprintf(buf, len, "%04d-%02d-%02d %02d:%02d:%02d",
           now.year(), now.month(), now.day(),
           now.hour(), now.minute(), now.second());
}

void logDiagnostic(const char* event) {
  if (!sdOk) return;
  File file = SD.open("/device-log.txt", FILE_APPEND);
  if (!file) {
    sdOk = false;
    return;
  }
  char timestamp[24];
  getTimestamp(timestamp, sizeof(timestamp));
  file.printf("%s %s\n", timestamp, event);
  file.close();
}

void setScreenMessage(const String& message, uint16_t color) {
  screenMessage = message;
  screenMessageColor = color;
  tft.fillRect(0, 210, 320, 30, ILI9341_BLACK);
  tft.setCursor(6, 217);
  tft.setTextSize(2);
  tft.setTextColor(screenMessageColor, ILI9341_BLACK);
  tft.print(screenMessage);
}

String fitDisplayLine(const String& value) {
  // The built-in font is 6 px wide at size 1 (12 px at size 2). Keep
  // candidate labels inside the 290 px text area on the 320 px display.
  const int maxChars = 23;
  if (value.length() <= maxChars) return value;
  return value.substring(0, maxChars - 3) + "...";
}

void drawBallotRows() {
  tft.fillScreen(ILI9341_BLACK);
  tft.setTextColor(ILI9341_CYAN, ILI9341_BLACK);
  tft.setTextSize(2);
  tft.setCursor(6, 5);
  tft.print("BALLOT");
  tft.setTextColor(ILI9341_WHITE, ILI9341_BLACK);
  tft.setCursor(205, 5);
  char clockText[9] = "--:--:--";
  if (rtcOk) {
    DateTime now = rtc.now();
    snprintf(clockText, sizeof(clockText), "%02d:%02d:%02d", now.hour(), now.minute(), now.second());
  }
  tft.print(clockText);
  for (int i = 0; i < 4; i++) {
    const int y = 28 + i * 45;
    tft.drawRect(0, y, 320, 44, ILI9341_DARKGREY);
    tft.setTextColor(ILI9341_YELLOW, ILI9341_BLACK);
    tft.setTextSize(2);
    tft.setCursor(6, y + 13);
    tft.printf("%d", i + 1);
    if (displayBallotArmed && i < displayCandidateCount) {
      tft.setTextColor(ILI9341_WHITE, ILI9341_BLACK);
      tft.setCursor(30, y + 4);
      tft.print(fitDisplayLine(displaySymbols[i]));
      tft.setTextColor(ILI9341_CYAN, ILI9341_BLACK);
      tft.setCursor(30, y + 24);
      tft.print(fitDisplayLine(displayNames[i]));
    } else {
      tft.setTextColor(ILI9341_DARKGREY, ILI9341_BLACK);
      tft.setCursor(30, y + 13);
      tft.print(displayBallotArmed ? "No candidate" : "Waiting for officer");
    }
  }
  setScreenMessage(screenMessage, screenMessageColor);
}

bool fetchDisplayBallot() {
  if (!deviceReady || backendHost.length() == 0) return false;
  HTTPClient http;
  String url = String("http://") + backendHost + ":" + BACKEND_PORT +
               "/api/evm/display-ballot?boothId=" + BOOTH_ID;
  http.setConnectTimeout(2500);
  http.setTimeout(2500);
  if (!http.begin(url)) {
    displayBallotArmed = false;
    displayCandidateCount = 0;
    displayToken = "";
    setScreenMessage("Ballot unavailable", ILI9341_ORANGE);
    drawBallotRows();
    return false;
  }
  http.addHeader("X-EVM-Device-Key", DEVICE_KEY);
  int status = http.GET();
  String response = http.getString();
  http.end();
  if (status != 200) {
    bool changed = displayBallotArmed || displayCandidateCount > 0 || screenMessage != "Ballot unavailable";
    displayCandidateCount = 0;
    displayBallotArmed = false;
    displayToken = "";
    if (changed) {
      setScreenMessage("Ballot unavailable", ILI9341_ORANGE);
      drawBallotRows();
    }
    return false;
  }

  String previousSymbols[4];
  String previousNames[4];
  int previousCount = displayCandidateCount;
  bool wasArmed = displayBallotArmed;
  String previousToken = displayToken;
  for (int i = 0; i < previousCount; i++) {
    previousSymbols[i] = displaySymbols[i];
    previousNames[i] = displayNames[i];
  }
  displayCandidateCount = 0;
  displayToken = "";
  displayBallotArmed = response.startsWith("ARMED|");
  if (displayBallotArmed) {
    int firstLine = response.indexOf('\n');
    if (firstLine > 0) displayToken = response.substring(6, firstLine);
    int pos = firstLine + 1;
    bool valid = displayToken.length() == 36;
    while (pos > 0 && pos < response.length() && displayCandidateCount < 4) {
      int end = response.indexOf('\n', pos);
      if (end < 0) end = response.length();
      String row = response.substring(pos, end);
      int first = row.indexOf('|');
      int second = first < 0 ? -1 : row.indexOf('|', first + 1);
      if (first > 0 && second > first && row.substring(0, first).toInt() == displayCandidateCount + 1 && second + 1 < row.length()) {
        displaySymbols[displayCandidateCount] = row.substring(first + 1, second);
        displayNames[displayCandidateCount] = row.substring(second + 1);
        displayCandidateCount++;
      } else { valid = false; break; }
      if (end >= response.length()) break;
      pos = end + 1;
    }
    if (!valid || displayCandidateCount == 0 || (pos > 0 && pos < response.length() && displayCandidateCount == 4)) {
      displayBallotArmed = false;
      displayCandidateCount = 0;
      displayToken = "";
    }
  }
  const String nextMessage = displayBallotArmed ? "Ready to vote" : "Ready for officer";
  bool changed = wasArmed != displayBallotArmed || previousCount != displayCandidateCount || previousToken != displayToken || screenMessage != nextMessage;
  for (int i = 0; !changed && i < displayCandidateCount; i++) {
    changed = previousSymbols[i] != displaySymbols[i] || previousNames[i] != displayNames[i];
  }
  if (changed) {
    setScreenMessage(nextMessage, ILI9341_GREEN);
    drawBallotRows();
  }
  return true;
}

void showClock() {
  tft.fillRect(205, 0, 115, 26, ILI9341_BLACK);
  tft.setCursor(205, 5);
  tft.setTextSize(2);
  tft.setTextColor(ILI9341_WHITE, ILI9341_BLACK);
  if (!rtcOk) {
    tft.print("--:--:--");
    return;
  }
  DateTime now = rtc.now();
  char line[9];
  snprintf(line, sizeof(line), "%02d:%02d:%02d", now.hour(), now.minute(), now.second());
  tft.print(line);
}

void showHardwareStatus() {
  drawBallotRows();
}

void drawDisplay() {
  drawBallotRows();
}

void setupDisplayAndPeripherals() {
  pinMode(BUZZER_PIN, OUTPUT);
  setBuzzer(false);
  pinMode(TFT_LED, OUTPUT);
  digitalWrite(TFT_LED, HIGH);
  tftSPI.begin(TFT_SCK, -1, TFT_MOSI, TFT_CS);
  tft.begin();
  tft.setRotation(1);

  Wire.begin(RTC_SDA, RTC_SCL);
  rtcOk = rtc.begin();
  // If the DS3231 has lost power, uncomment this once to set it from the
  // compilation time, upload, then comment it again and upload a second time.
  // if (rtcOk) rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));

  SPI.begin(SD_SCK, SD_MISO, SD_MOSI, SD_CS);
  sdOk = SD.begin(SD_CS, SPI);
  drawDisplay();

  if (rtcOk && rtc.lostPower()) {
    Serial.println("RTC lost power. Set its time once with rtc.adjust(), then disable that line.");
  }
  Serial.printf("TFT: OK, SD: %s, RTC: %s\n",
                sdOk ? "OK" : "FAIL", rtcOk ? "OK" : "FAIL");
  logDiagnostic("BOOT");
}

bool connectWifi() {
  Serial.printf("Connecting to WiFi network %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.setSleep(false);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < WIFI_TIMEOUT_MS) {
    delay(400);
    Serial.print('.');
  }
  Serial.println();
  if (WiFi.status() != WL_CONNECTED) {
    Serial.printf("WiFi not connected: %s\n", wifiStatusName(WiFi.status()));
    deviceReady = false;
    return false;
  }
  Serial.printf("WiFi connected. ESP32 IP: %s, signal: %d dBm\n",
                WiFi.localIP().toString().c_str(), WiFi.RSSI());
  return true;
}

void scanForNetwork() {
  Serial.println("Scanning for 2.4 GHz WiFi networks...");
  int found = WiFi.scanNetworks();
  if (found <= 0) {
    Serial.println("No WiFi networks found. Check hotspot and 2.4 GHz band.");
    return;
  }
  bool sawTarget = false;
  for (int i = 0; i < found; i++) {
    bool target = WiFi.SSID(i) == WIFI_SSID;
    sawTarget = sawTarget || target;
    Serial.printf("  %s (%d dBm)%s\n", WiFi.SSID(i).c_str(), WiFi.RSSI(i),
                  target ? " <- configured network" : "");
  }
  if (!sawTarget) Serial.println("Configured WiFi name not found; check spelling and 2.4 GHz support.");
  WiFi.scanDelete();
}

bool backendReachable(const String& host) {
  HTTPClient http;
  String url = String("http://") + host + ":" + BACKEND_PORT + "/health";
  http.setConnectTimeout(3000);
  http.setTimeout(3000);
  if (!http.begin(url)) return false;
  int status = http.GET();
  String body = http.getString();
  http.end();
  bool valid = status == 200 && body.indexOf("\"service\":\"vision-ballot\"") >= 0;
  Serial.printf("Backend health %s -> HTTP %d\n", url.c_str(), status);
  return valid;
}

String findBackendOnSubnet() {
  IPAddress self = WiFi.localIP();
  if (WiFi.subnetMask() != IPAddress(255, 255, 255, 0)) {
    Serial.println("Automatic backend discovery needs a /24 network; set BACKEND_HOST manually.");
    return "";
  }
  Serial.printf("Scanning %d.%d.%d.1-254 for the backend on port %d...\n",
                self[0], self[1], self[2], BACKEND_PORT);
  for (int host = 1; host <= 254; host++) {
    if (host == self[3]) continue;
    IPAddress candidate(self[0], self[1], self[2], host);
    WiFiClient probe;
    probe.setTimeout(SCAN_CONNECT_TIMEOUT_MS);
    if (probe.connect(candidate, BACKEND_PORT, SCAN_CONNECT_TIMEOUT_MS)) {
      probe.stop();
      String found = candidate.toString();
      if (backendReachable(found)) {
        Serial.printf("Found Vision Ballot backend at %s:%d.\n", found.c_str(), BACKEND_PORT);
        Serial.printf("For future uploads set BACKEND_HOST to \"%s\".\n", found.c_str());
        return found;
      }
    }
    if (host % 32 == 0) Serial.print('.');
  }
  Serial.println("\nBackend not found on this WiFi subnet.");
  return "";
}

bool checkDevice() {
  bool wasReady = deviceReady;
  HTTPClient http;
  String url = String("http://") + backendHost + ":" + BACKEND_PORT + "/api/evm/heartbeat";
  http.setConnectTimeout(3000);
  http.setTimeout(3000);
  if (!http.begin(url)) return false;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-EVM-Device-Key", DEVICE_KEY);
  String body = String("{\"boothId\":\"") + BOOTH_ID + "\"}";
  int status = http.POST(body);
  String response = http.getString();
  http.end();
  if (status == 200) {
    Serial.println("Device key and booth accepted by backend.");
    deviceReady = true;
    showHardwareStatus();
    if (!wasReady) logDiagnostic("DEVICE_READY");
    return true;
  }
  Serial.printf("Device check failed: HTTP %d\n", status);
  Serial.println(response);
  if (status == 401) Serial.println("Check DEVICE_KEY against backend/.env.");
  if (status == 400 || status == 404) Serial.println("Check BOOTH_ID against this local installation.");
  deviceReady = false;
  showHardwareStatus();
  if (wasReady) logDiagnostic("DEVICE_CHECK_FAILED");
  return false;
}

void sendButtonPress(int buttonIndex) {
  if (WiFi.status() != WL_CONNECTED || !deviceReady || backendHost.length() == 0) {
    Serial.println("Device not ready; no vote request sent.");
    setScreenMessage("Device not ready", ILI9341_RED);
    beep(350);
    return;
  }
  if (!displayBallotArmed || displayToken.length() != 36 || buttonIndex > displayCandidateCount) {
    Serial.println("No current displayed ballot for this button; no vote sent.");
    setScreenMessage("Wait for ballot", ILI9341_ORANGE);
    beep(350);
    return;
  }

  HTTPClient http;
  String url = String("http://") + backendHost + ":" + BACKEND_PORT + "/api/evm/vote";
  http.setConnectTimeout(5000);
  http.setTimeout(5000);
  if (!http.begin(url)) {
    Serial.println("Could not open vote request connection.");
    setScreenMessage("Connection failed", ILI9341_RED);
    beep(350);
    return;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-EVM-Device-Key", DEVICE_KEY);
  String body = String("{\"boothId\":\"") + BOOTH_ID +
                "\",\"buttonIndex\":" + buttonIndex + ",\"displayToken\":\"" + displayToken + "\"}";
  int status = http.POST(body);
  String response = http.getString();
  http.end();

  Serial.printf("Vote request returned HTTP %d.\n", status);
  // The success payload includes voter-related identifiers. Do not print or
  // store it; only display the generic outcome to protect ballot secrecy.
  if (status == 201) {
    Serial.println("VOTE RECORDED.");
    setScreenMessage("Vote recorded", ILI9341_GREEN);
    beep(90, 90, 2);
    displayBallotArmed = false;
    displayToken = "";
    drawBallotRows();
  } else {
    if (status > 0) Serial.println(response);
    else Serial.println(HTTPClient::errorToString(status));
    if (status == 409) {
      Serial.println("Not armed or the 2-minute window expired. Ask the officer to enable vote again.");
      setScreenMessage("Not armed / expired", ILI9341_RED);
    } else if (status == 401) {
      Serial.println("Device key rejected; check DEVICE_KEY.");
      setScreenMessage("Device key rejected", ILI9341_RED);
    } else if (status == 400 || status == 404) {
      Serial.println("Check candidate count, firmware button map, and BOOTH_ID.");
      setScreenMessage("Vote not accepted", ILI9341_RED);
    } else {
      setScreenMessage("Vote not confirmed", ILI9341_RED);
    }
    beep(350);
    if (status <= 0) deviceReady = false;
  }
  showHardwareStatus();
}

void pollPhysicalButtons() {
  unsigned long now = millis();
  for (int i = 0; i < NUM_BUTTONS; i++) {
    bool reading = digitalRead(buttonPins[i]);
    if (reading != lastReading[i]) {
      lastChange[i] = now;
      lastReading[i] = reading;
    }
    if (now - lastChange[i] < DEBOUNCE_MS || reading == stableState[i]) continue;
    stableState[i] = reading;
    if (stableState[i] == LOW) {
      Serial.println("Physical button press detected.");
      sendButtonPress(i + 1);
      return; // One physical press can submit at most one request.
    }
  }
}

void checkConnectionAgain() {
  if (WiFi.status() != WL_CONNECTED) {
    deviceReady = false;
    displayBallotArmed = false;
    displayCandidateCount = 0;
    displayToken = "";
    setScreenMessage("WiFi unavailable", ILI9341_RED);
    drawBallotRows();
    backendHost = "";
    connectWifi();
  }
  if (WiFi.status() != WL_CONNECTED) return;

  if (backendHost.length() == 0) {
    if (backendReachable(BACKEND_HOST)) backendHost = BACKEND_HOST;
    else backendHost = findBackendOnSubnet();
  }
  if (backendHost.length() > 0) {
    if (!checkDevice()) {
      displayBallotArmed = false;
      displayCandidateCount = 0;
      displayToken = "";
      if (!backendReachable(backendHost)) backendHost = "";
      drawBallotRows();
    }
  }
  else {
    deviceReady = false;
    Serial.println("Backend not found. Check BACKEND_HOST and ensure ESP32 and computer share WiFi.");
  }
  showHardwareStatus();
}

void setup() {
  Serial.begin(115200);
  delay(400);
  Serial.println();
  Serial.println("Vision Ballot EVM: TFT + SD + RTC + physical buttons");
  for (int i = 0; i < NUM_BUTTONS; i++) {
    pinMode(buttonPins[i], INPUT_PULLUP);
    lastReading[i] = digitalRead(buttonPins[i]);
    stableState[i] = lastReading[i]; // A held key at boot does not cast.
    lastChange[i] = millis();
  }

  setupDisplayAndPeripherals();
  WiFi.mode(WIFI_STA);
  scanForNetwork();
  setScreenMessage("Connecting to WiFi", ILI9341_YELLOW);
  if (!connectWifi()) {
    setScreenMessage("WiFi unavailable", ILI9341_RED);
  } else if (backendReachable(BACKEND_HOST)) {
    backendHost = BACKEND_HOST;
  } else {
    Serial.println("Configured backend address did not respond; searching local WiFi.");
    backendHost = findBackendOnSubnet();
    if (backendHost.length() == 0) setScreenMessage("Backend not found", ILI9341_RED);
  }

  if (backendHost.length() > 0 && checkDevice()) {
    Serial.printf("READY. Backend: http://%s:%d\n", backendHost.c_str(), BACKEND_PORT);
    Serial.println("Press Enable Vote in the officer page, then press the matching physical button.");
    Serial.println("Serial Monitor accepts 1-4 for bench testing and 'status' for diagnostics.");
    setScreenMessage("Ready for officer", ILI9341_GREEN);
    beep(100);
  } else {
    lastConnectionCheck = millis();
    if (backendHost.length() > 0) setScreenMessage("Device setup rejected", ILI9341_RED);
  }
  showHardwareStatus();
}

void loop() {
  pollPhysicalButtons();

  if (millis() - lastDisplayBallotPoll >= 1500) {
    lastDisplayBallotPoll = millis();
    fetchDisplayBallot();
  }

  if (millis() - lastConnectionCheck >= RETRY_INTERVAL_MS) {
    lastConnectionCheck = millis();
    checkConnectionAgain();
  }

  if (millis() - lastClock >= 1000) {
    lastClock = millis();
    showClock();
  }

  if (Serial.available()) {
    String line = Serial.readStringUntil('\n');
    line.trim();
    if (line == "status") {
      Serial.printf("WiFi: %s\nBackend: %s:%d\nBooth configured: %s\nDevice: %s\n",
                    wifiStatusName(WiFi.status()), backendHost.c_str(), BACKEND_PORT,
                    BOOTH_ID, deviceReady ? "ready" : "not ready");
      if (WiFi.status() == WL_CONNECTED) checkConnectionAgain();
    } else if (line.length() == 1 && line[0] >= '1' && line[0] <= '4') {
      Serial.println("Serial test press submitted.");
      sendButtonPress(line[0] - '0');
    } else if (line.length() > 0) {
      Serial.println("Type 1, 2, 3, 4, or 'status'.");
    }
  }
  delay(5);
}
