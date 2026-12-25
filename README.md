# Vision Ballot demo

This ZIP contains the frontend, backend, demo database migrations and seed data, face-camera assets, and ESP32 firmware.

## Run the website and local backend

Requirements: Node.js 20 or newer and npm.

On Windows, double-click `start-windows.bat`. On first run it installs backend dependencies (internet required), creates a local `.env` with a random JWT secret, initializes demo data, starts the backend, waits for its health check, then starts the website. Keep the launcher window open. Later launches reuse the local database and settings. The website is at `http://localhost:3000/home.html`; the API is at `http://localhost:5000` by default. The launcher prints the computer's Wi-Fi LAN address for the ESP32.

The launcher handles dependency installation, local configuration, database migration and demo seeding. For this local friend-test build, use the fictional demo accounts shown in the launcher window. The backend must remain running while the website and ESP32 are in use.

## ESP32 EVM

Open `esp32-firmware/evm_connectivity_test/evm_connectivity_test.ino` in Arduino IDE. Install ESP32 board support plus Adafruit GFX, Adafruit ILI9341, and RTClib. (SD, SPI, and Wire are included with the ESP32 Arduino core.) Copy `config.example.h` to `config.local.h` in the same folder, then set:

- `WIFI_SSID` and `WIFI_PASSWORD` to the 2.4 GHz Wi-Fi network used by the Windows computer.
- `BACKEND_HOST` to the LAN address printed by the Windows launcher (not `localhost`).
- `BACKEND_PORT` to `5000` unless the local `backend/.env` uses a different `PORT`.
- `BOOTH_ID` to the booth ID shown in the browser's ballot page after signing in.
- `DEVICE_KEY` to the same value as `EVM_DEVICE_KEY` in `backend/.env`. The bundled key is for this demo only.

This firmware preserves the supplied TFT, SD, and RTC wiring: ILI9341 on HSPI
(CS 2, DC 4, MOSI 16, SCK 17, backlight 5); SD on VSPI (CS 22, MOSI 23,
MISO 19, SCK 18); DS3231 (SDA 21, SCL 27); and an active buzzer signal on GPIO
33. Buttons 1–4 use GPIO 13, 14, 25, and 26. Connect one side of each
normally-open momentary button to its GPIO
and the other side to ESP32 GND. Internal pull-ups are enabled; do not connect
buttons to 3.3 V. If an existing `config.local.h` has the earlier sample
button pins, change its `BUTTON_1_PIN` through `BUTTON_4_PIN` values to
`13, 14, 25, 26` to match this hardware.

Use an active buzzer module rated for its supply voltage. Connect its signal
input to GPIO 33 and its ground to ESP32 GND; connect module power as labeled.
For a bare or higher-current buzzer, drive it through a transistor/MOSFET and
do not power it directly from an ESP32 GPIO. A short beep means ready, two
short beeps mean the backend recorded the vote, and a longer beep means the
request was rejected or not confirmed. Set `BUZZER_ACTIVE_HIGH` to `0` in
`config.local.h` for an active-low module.

In the officer ballot page, press **Enable Vote**, then press the button
matching the candidate order shown there. The firmware debounces each input
and sends one vote per press. Serial Monitor input `1`–`4` remains available
for testing without physical buttons. The display shows generic device and
request status; SD stores diagnostics without the button number or candidate
choice, to protect ballot secrecy.

When the officer enables a vote, the ESP32 fetches the active ballot through
an authenticated device endpoint and shows each backend candidate symbol and
name beside its matching button number. The list clears after the vote is
recorded or the arm expires; the screen never shows the voter ID.

On Windows, run `setup-esp32-windows.bat` once to edit and save the ESP32
settings. The settings remain private on that computer under Local AppData.
`start-windows.bat` restores them into a new project folder when needed; an
existing `config.local.h` is never overwritten. Run setup again to change them.
Keep the backend database and `.env` too: a new database can have a different
booth ID, and the device key must match the backend's key.

The firmware starts with a sample LAN host. It retries the configured host and can scan for the backend on a standard `/24` home network. After flashing, open Arduino Serial Monitor at 115200 baud. It should print `READY. Backend: http://<LAN-IP>:5000`. If the backend is still not found, confirm both devices are on the same non-guest Wi-Fi, Windows allows Node.js on the **Private network**, and `http://<LAN-IP>:5000/health` shows `{"status":"ok","service":"vision-ballot"}` from the Windows computer. Do not open port 5000 to the public internet.

The backend must be reachable from the ESP32 over the network. For a LAN backend, set `BACKEND_HOST` to the computer's Wi-Fi LAN address and allow inbound connections to port 5000; do not use `localhost` on the ESP32. The booth operator must sign in, verify the voter, and arm the vote in the website before a hardware button press. A 201 response means the backend recorded the vote. An HTTP timeout has an unknown outcome: check the website before retrying. SD logs contain device diagnostics only; they do not store a button number, candidate choice, voter ID, or authoritative election record.

The ESP32 uses plain HTTP; use it only on a trusted local network. Do not use this academic demo for real elections or real voter data.
