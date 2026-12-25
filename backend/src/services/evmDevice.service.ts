// A successful authenticated heartbeat proves the device can reach THIS
// backend and is configured for an existing booth. It does not arm a vote.
const devices = new Map<string, number>();
const DEVICE_TTL_MS = 45_000;

export const evmDeviceService = {
  seen(boothId: string) {
    const now = Date.now();
    for (const [id, lastSeen] of devices) {
      if (now - lastSeen >= DEVICE_TTL_MS) devices.delete(id);
    }
    devices.set(boothId, now);
  },
  status(boothId: string) {
    const lastSeen = devices.get(boothId);
    const connected = lastSeen !== undefined && Date.now() - lastSeen < DEVICE_TTL_MS;
    if (!connected) devices.delete(boothId);
    return { connected, lastSeen: connected ? lastSeen : null };
  },
};
