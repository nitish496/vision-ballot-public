import { evmSessionService } from "../src/services/evmSession.service";
import { evmDeviceService } from "../src/services/evmDevice.service";
import type { JwtPayload } from "../src/types/jwt.types";

describe("EVM expiry and reconnection", () => {
  const officer: JwtPayload = { userId: "test-officer", role: "BOOTH_OFFICER", constituencyId: "test-constituency", boothId: "test-booth" };
  afterEach(() => { jest.restoreAllMocks(); evmSessionService.disarm("test-booth"); });

  test("arming expires at the exact deadline and cannot cast afterwards", () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(1000);
    const session = evmSessionService.arm(officer, "election", "voter", ["candidate"]);
    expect(session.expiresAt).toBe(121000);
    now.mockReturnValue(session.expiresAt);
    expect(() => evmSessionService.consume("test-booth", 1)).toThrow(/not currently armed/);
    expect(evmSessionService.status("test-booth").armed).toBe(false);
  });

  test("a result remains available through a brief outage but expires after two minutes", () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(1000);
    const result = { voteId: "vote", voterId: "voter", timestamp: new Date(1000) };
    evmSessionService.setResult("test-booth", result);
    now.mockReturnValue(31000);
    expect(evmSessionService.popResult("test-booth")).toEqual(result);
    expect(evmSessionService.popResult("test-booth")).toEqual(result);
    now.mockReturnValue(121000);
    expect(evmSessionService.popResult("test-booth")).toBeNull();
  });

  test("device presence expires independently of the armed voting session", () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(1000);
    evmDeviceService.seen("test-booth");
    expect(evmDeviceService.status("test-booth").connected).toBe(true);
    now.mockReturnValue(46000);
    expect(evmDeviceService.status("test-booth")).toEqual({ connected: false, lastSeen: null });
    evmDeviceService.seen("test-booth");
    expect(evmDeviceService.status("test-booth").connected).toBe(true);
  });
});
