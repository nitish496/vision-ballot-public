import os from "os";
import { createApp } from "./app";
import { env, isLocalPasswordPreview } from "./config/env";

const app = createApp();

// Bind explicitly to 0.0.0.0 (every network interface), not just loopback.
// Node's default already does this, but stating it makes the intent
// unmissable: the physical ESP32 EVM reaches this server over WiFi by the
// Mac's LAN IP, so a loopback-only bind would make the hardware vote path
// silently impossible while everything in the browser kept working.
const bindHost = isLocalPasswordPreview ? "127.0.0.1" : "0.0.0.0";
app.listen(env.PORT, bindHost, () => {
  /* eslint-disable no-console */
  console.log(`Vision Ballot backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  console.log(`  local:  http://localhost:${env.PORT}`);
  if (isLocalPasswordPreview) {
    console.log("  LOCAL READ-ONLY PREVIEW: password-only sessions can view pages; voting, enrollment and results still require face verification.");
    return;
  }

  // Print every LAN address this machine answers on. The ESP32 firmware has
  // the backend host baked in at flash time, and on a phone hotspot that
  // address is re-assigned by DHCP on every reconnect — so the number to
  // flash is printed here on every boot instead of having to be hunted down
  // in System Settings.
  const lanAddresses: string[] = [];
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const addr of addrs ?? []) {
      if (addr.family === "IPv4" && !addr.internal) lanAddresses.push(addr.address);
    }
  }

  if (lanAddresses.length === 0) {
    console.log("  LAN:    (no external network interface — the ESP32 cannot reach this server)");
  } else {
    for (const address of lanAddresses) {
      console.log(`  LAN:    http://${address}:${env.PORT}   <- flash this into the ESP32`);
    }
  }
  /* eslint-enable no-console */
});
