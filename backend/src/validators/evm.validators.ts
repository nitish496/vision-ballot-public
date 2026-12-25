import { z } from "zod";

export const armEvmSchema = z.object({
  voterId: z.string().trim().min(1, "voterId is required").max(100),
});

// What the ESP32 firmware sends over WiFi when a physical button is
// pressed. boothId identifies which booth's EVM this device is (the
// firmware is flashed/configured with a fixed boothId per unit); buttonIndex
// is the 1-based physical button number (1-4).
export const evmVoteSchema = z.object({
  boothId: z.string().trim().uuid("boothId must be a valid booth UUID"),
  buttonIndex: z.coerce.number().int().min(1).max(4),
  displayToken: z.string().uuid().optional(),
});

export const evmHeartbeatSchema = evmVoteSchema.pick({ boothId: true });
