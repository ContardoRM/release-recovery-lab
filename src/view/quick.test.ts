import { describe, expect, it } from "vitest";
import { quickChallengeFacts } from "./quick";

describe("quick challenge facts come from the engine fixture", () => {
  it("shows a healthy checkout and 1,840 lost bookings that reconciliation detects", () => {
    const f = quickChallengeFacts();
    expect(f.errorRate).toBe(0.4);
    expect(f.healthy).toBe(true);
    expect(f.verdict).toBe("data_loss");
    expect(f.bookingsLost).toBe(1840);
    expect(f.reconcileFailed).toBe(true);
    expect(f.reconcileDetail).toBe("1,840 orders have no matching booking.");
    expect(f.missedCheckLabel).toBe("Orders match bookings in delivery_slots");
    expect(f.causeLabel).toBe("Run down-migration 0147_down");
    expect(f.errorHistory[f.errorHistory.length - 1]).toBe(0.4);
    expect(Math.max(...f.errorHistory)).toBe(6.1);
  });
});
