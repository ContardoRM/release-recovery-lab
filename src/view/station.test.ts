import { describe, expect, it } from "vitest";
import { availableActions, canDecideRecovery, createInitialState, step } from "../sim";
import { ACTION_LABEL } from "../strings";
import { logEntries } from "./log";
import { filterItems, roomPaletteItems } from "./palette";
import { quickChallengeFacts } from "./quick";
describe("event log", () => {
  it("starts with the engine's seed events, newest first, and no action rows", () => {
    const rows = logEntries(createInitialState());
    expect(rows.map((r) => r.minute)).toEqual([14, 10, 6, 2, 0]);
    expect(rows.every((r) => r.kind !== "action" && r.kind !== "delta" && !r.latest)).toBe(true);
  });
  it("adds the action, the engine events and what changed after a step, stamped with simulated time", () => {
    const s = step(createInitialState(), "rollback");
    const rows = logEntries(s);
    const latest = rows.filter((r) => r.latest);
    expect(latest.map((r) => r.kind).sort()).toEqual(["action", "delta", "rollout"]);
    expect(latest.every((r) => r.minute === 20)).toBe(true);
    expect(latest.find((r) => r.kind === "action")!.text).toContain(ACTION_LABEL.rollback);
    const delta = latest.find((r) => r.kind === "delta")!.text;
    expect(delta).toContain("errors 6.1% (no change)");
    expect(delta).toContain("missing slot_ref 1,840 (no change)");
    expect(rows.filter((r) => !r.latest).length).toBe(5);
  });
  it("records a wait step even when the engine emits no event for it", () => {
    const s = step(step(createInitialState(), "pause"), "waitAndWatch");
    const latest = logEntries(s).filter((r) => r.latest);
    expect(latest.map((r) => r.kind)).toEqual(["action", "delta"]);
    expect(latest[1]!.text).toContain("errors");
  });
  it("shows the change in the numbers the engine produced", () => {
    let s = step(createInitialState(), "rollback");
    s = step(s, "runDownMigration");
    const delta = logEntries(s).find((r) => r.latest && r.kind === "delta")!.text;
    expect(delta).toBe("errors 6.1% \u2192 0.4% \u00b7 p95 310 ms \u2192 240 ms \u00b7 missing slot_ref 1,840 \u2192 0");
  });
  it("uses no wall-clock times", () => {
    const s = step(createInitialState(), "pause");
    for (const r of logEntries(s)) expect(r.text).not.toMatch(/\d{1,2}:\d{2}/);
  });
});
describe("command palette items", () => {
  const ids = (s: ReturnType<typeof createInitialState>, submitted = false) => roomPaletteItems({ state: s, submitted }).map((i) => i.id);
  it("offers exactly the actions the buttons offer, and no verification before it is enabled", () => {
    const s = createInitialState();
    const acts = ids(s).filter((i) => i.startsWith("act:")).map((i) => i.slice(4));
    expect(acts.sort()).toEqual([...availableActions(s)].sort());
    expect(ids(s)).not.toContain("open-verification");
    expect(ids(s)).toContain("act:pause");
  });
  it("follows the state: rollback disappears after rolling back, and Open verification appears when enabled", () => {
    let s = step(createInitialState(), "rollback");
    expect(ids(s)).not.toContain("act:rollback");
    expect(ids(s)).toContain("act:runDownMigration");
    s = step(s, "runDownMigration");
    expect(canDecideRecovery(s)).toBe(true);
    expect(ids(s)).toContain("open-verification");
  });
  it("switches to debrief commands after the checks are submitted", () => {
    const s = createInitialState();
    const list = ids(s, true);
    expect(list.some((i) => i.startsWith("act:"))).toBe(false);
    expect(list).toEqual(expect.arrayContaining(["explain", "restart"]));
  });
  it("keeps the navigation commands and filters by label", () => {
    const items = roomPaletteItems({ state: createInitialState(), submitted: false });
    expect(items.map((i) => i.label)).toEqual(expect.arrayContaining(["Open Signals", "Open Release Control", "Open Verify & Debrief", "Pause rollout"]));
    expect(filterItems(items, "pause").map((i) => i.id)).toEqual(["act:pause"]);
    expect(filterItems(items, "zzz")).toEqual([]);
    expect(filterItems(items, "  ").length).toBe(items.length);
  });
});
describe("Quick Challenge chart data", () => {
  it("locates the rollback from the scenario events, at a minute that has a sample", () => {
    const f = quickChallengeFacts();
    expect(f.rollbackMinute).toBe(20);
    expect(f.errorSeries.some((p) => p.minute === f.rollbackMinute)).toBe(true);
    expect(f.minute).toBe(30);
    // The cause comes from the run's history: the first step that lost bookings, and its migration event.
    expect(f.lossCause).toEqual({ minute: 25, migrationId: "0147_down", table: "delivery_slots" });
    expect(f.errorSeries.map((p) => p.minute)).toEqual([0, 5, 10, 15, 20, 25, 30]);
  });
});
