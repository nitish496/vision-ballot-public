# Hardware EVM — the ESP32 wire contract

This is the "real EVM" feature: a physical ESP32 with 4 buttons (one per
candidate slot) casts votes over WiFi, instead of the officer picking a
candidate on screen. **Not included in the demo deploy** — it needs real
hardware to exercise end-to-end, and stays local-only until that hardware
exists. See `EVMAdapter.ts` for the original "hardware boundary" design
this fulfils.

## How it works

1. The booth officer verifies the voter as usual, then presses **Enable
   Vote** on `vote-ballot.html`. That calls `POST /api/evm/arm`, which
   re-checks every eligibility rule (election in progress, voter registered,
   right booth, not already voted, face-verified officer) and — only if all
   of that passes — "arms" the booth's EVM for **2 minutes**, remembering
   which candidate is wired to which button (1–4, in the order
   `/api/candidates` returns them).
2. The voter presses the physical button for their choice. The ESP32 sends
   that button press straight to the backend over WiFi — **not** through the
   officer's browser at all.
3. The backend resolves that button to a candidate and records the vote
   through the exact same `voteService.cast` path a normal on-screen vote
   uses (see `VoteEventHandler.handleHardwareVote`) — there is no separate,
   less-checked "hardware" code path.
4. The officer's browser, which has been polling `GET /api/evm/status` the
   whole time, picks up the result on its own and shows "Vote Recorded" —
   it never learns which candidate was chosen from the arm step, only from
   this after-the-fact result, matching how the on-screen flow worked.

## What the ESP32 firmware needs to do

The ESP32 sketch is in `esp32-firmware/evm_connectivity_test/`. Copy
`config.example.h` to `config.local.h` and fill in your network, backend,
device key, and booth. `config.local.h` is ignored by Git. The sketch reads
four physical buttons and also accepts 1–4 in Serial Monitor at 115200 baud
for bench testing.

**Wiring for the supplied TFT/SD/RTC assembly:** the ILI9341 uses HSPI (CS 2,
DC 4, MOSI 16, SCK 17, backlight 5); the SD card uses VSPI (CS 22, MOSI 23,
MISO 19, SCK 18); and the DS3231 uses I2C SDA 21 and SCL 27. The four
normally-open momentary pushbuttons use GPIO 13, 14, 25, and 26 respectively;
wire the other side of each button to GND. The firmware enables
`INPUT_PULLUP`, debounces for 35 ms, and submits only once per press. Do not
connect these button inputs to 3.3 V. The GPIO numbers can be changed in
`config.local.h` with `BUTTON_1_PIN` through `BUTTON_4_PIN`, but use pins that
support input pull-ups and do not conflict with the display, SD, or RTC. Older
local configs should be updated to use the reference map if they contain the
previous sample button pins.

An active buzzer module uses GPIO 33 for its signal and shares ESP32 GND. Its
ready tone is one short beep; an accepted vote gets two short beeps; a rejected
or unconfirmed request gets one longer beep. Use a transistor/MOSFET driver for
a bare or higher-current buzzer instead of powering it directly from GPIO.
`BUZZER_ACTIVE_HIGH` can be set to `0` in `config.local.h` for active-low modules.

While the officer has armed a voter, the ESP32 fetches the button order,
candidate names, and symbol labels through the device-key-protected
`GET /api/evm/display-ballot?boothId=...` endpoint. The response contains no
voter identifier and is available only for the short-lived armed session.
The current display firmware sends the active display token with its button
request. A token from a cancelled or replaced session is rejected without
consuming the newly armed session. Older tokenless clients remain supported
for compatibility and do not have this safeguard; update the device firmware.

**Config baked into each unit at flash time:**
- Its booth's `boothId` (a UUID — ask whoever runs the election for it, per
  physical booth; one ESP32 per booth).
- The shared secret `EVM_DEVICE_KEY` from the backend's environment (see
  `.env.example`) — the same value on both sides.
- The backend's base URL (e.g. `https://your-backend.example.com/api`).

**On every button press (buttons wired to 4 GPIO pins, numbered 1–4):**

```
POST {backend}/evm/vote
Content-Type: application/json
X-EVM-Device-Key: <the shared secret>

{ "boothId": "<this unit's booth UUID>", "buttonIndex": 1 }
```

Responses to handle:

| Status | Meaning | What the firmware should do |
|---|---|---|
| `201` | Vote recorded | Success beep / green LED. |
| `401` | Wrong or missing device key | Config error — this never happens with correct firmware; alert loudly (e.g. red LED blink pattern) since it means the secret was flashed wrong. |
| `409` | Not currently armed (no officer has pressed "Enable Vote", or the 2 minute window expired) | Reject the press; do **not** retry the vote automatically, since retrying blind after the officer re-arms for a *different* voter would record the wrong person's vote. |
| `400` | Button not wired to a candidate in this election (only buttons 1..N are, where N ≤ 4 is this election's candidate count) | Should not happen if buttons beyond the wired count are physically disabled/ignored by the firmware; treat as a reject beep. |

The device also sends `POST /api/evm/heartbeat` with the same key header and
`{ "boothId": "<UUID>" }` on startup and every 15 seconds. A 200 confirms the
key and booth without arming a voter; 401 means wrong key, 400 invalid UUID,
and 404 a booth not present in this database. Officer status includes
`device.connected`; it expires after 45 seconds without a heartbeat or press.
Connectivity retries are safe; **vote requests are never retried automatically**.

## Why a shared secret instead of a login

The ESP32 can't run the officer's login flow (no keyboard, no camera check).
Instead every hardware request carries one static secret
(`X-EVM-Device-Key`), checked in `middleware/deviceAuth.middleware.ts`. This
is intentionally weaker than the officer's JWT — no expiry, one value for
every unit — which is exactly why it can only ever *press a button inside a
session an authenticated, face-verified officer already armed*. The device
key alone can never choose a voter or a candidate; it can only fire whatever
button the officer's own "Enable Vote" click already set up.

## Limits (by design, for this hardware)

- **Exactly 4 buttons.** An election with more than 4 candidates cannot use
  this feature — `/api/evm/arm` refuses with a clear message, and the
  ballot page checks this up front too. Use the on-screen ballot for those,
  or extend the hardware later.
- **One booth, one armed voter, at a time.** Arming a second voter before
  the first press is rejected; explicitly cancel the existing session first.
- **2 minute window**, then the officer has to press "Enable Vote" again.
- **Single-use.** A session is consumed the moment a valid button press
  lands, even if the vote itself somehow failed — a second press on an
  already-consumed session gets `409`, never a second vote.

## Local connection checklist and root cause fixed on 2026-10-13

The original browser config always targeted Render while the sketch targeted
the Mac's LAN IP on port 5050. Those are separate databases and separate
in-memory armed sessions: a browser arming Render cannot arm the Mac.
The local frontend now reads the backend's actual port rather than targeting
Render or guessing port 5000. Hosted pages continue to use Render.

1. Start `cd backend && npm run dev` and note its LAN address and port.
2. Start `cd frontend && node server.js`; open `http://localhost:3000`.
3. Sign in locally. The ballot displays the backend URL and current booth UUID.
   Put that UUID in `config.local.h`; a reseed can change it.
4. Put the printed LAN IP and port in the firmware, along with the same
   `EVM_DEVICE_KEY` as `backend/.env`. Keep the ESP32 and Mac on the same
   2.4 GHz-capable network; use personal WPA2 WiFi/hotspot for this sketch.
5. Flash the sketch and open Serial Monitor at 115200. Type `status`.
   It checks WiFi, identifies Vision Ballot via `/health`, then checks the
   device key and booth separately. It retries failed connections automatically.
6. Press Enable Vote, then press the physical button matching the candidate
   order shown in the officer page (or type 1–4 in Serial Monitor). The browser
   should report Vote Recorded; Serial Monitor should print `VOTE RECORDED.`

Discovery scans only /24 networks; other masks require the explicit Mac IP.
Hotspot client isolation, firewall rules, incorrect WiFi credentials, and
5 GHz-only access points cannot be repaired by the webapp. Do not use the
hosted frontend with this local HTTP sketch. Remote HTTPS firmware support
needs a trusted TLS certificate configuration and is outside this sketch.

Vote results remain readable for 2 minutes (or until the next arm), so a
lost poll response cannot consume the sole success notification. The UI
matches the result's voter ID before showing success and resumes polling
after a reload while a session is still armed.

Verified using 160 backend tests, 9 frontend regressions, and Chrome against
an isolated real backend with a protocol-level ESP32 simulator. It checks
the health identity, authenticated heartbeat, rejected key/booth settings,
lost arm responses, button requests and duplicate rejection. It does not
emulate the chip, WiFi radio, Arduino runtime or physical GPIO wiring.
No connected board or Arduino toolchain was available during this pass;
firmware compilation and physical WiFi/button behavior still need validation.

## Testing it before the ESP32 exists

`backend/tests/evmVote.test.ts` exercises the whole thing with a plain HTTP
client standing in for the ESP32 — arm, press, wrong key, no session,
single-use, cancel. That's the reference for exactly what bytes a real unit
needs to send. There is deliberately no fake serial/WiFi simulation beyond
that plain HTTP call — see `EVMAdapter.ts`'s own warning against faking a
physical connection that doesn't exist yet.

`frontend/tests/esp32-simulator.js` models the supplied sketch's HTTP contract
for the real-browser test. Run `npm run build` in backend, then
`CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run test:browser`
in frontend. Tests create isolated databases, never reset the local dev database.

Strict face mode requires successful camera check-in before the ballot. A
two-minute server-side proof carries that check into arming, scoped to the
officer, constituency, booth, voter and current enrollment. Reloading or
restarting the backend after proof expiry requires another camera check.

The confirmation receipt and EVM result omit candidate choice. The existing
prototype database still associates voter and candidate; this is not an
anonymous or election-grade secret-ballot system. Do not use real voter data.
Keep `.env`, databases and `config.local.h` out of Git. An older commit contains
literal WiFi credentials: rotate affected credentials before sharing, and obtain
explicit approval before rewriting existing Git history. Replace sample JWT
secrets/device keys before any non-demo deployment.
