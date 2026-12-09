import { describe, expect, it } from "vitest";
import { createInitialState, step, type ActionId } from "../sim";
import { pendingNote } from "./pending";
const run = (...a: ActionId[]) => a.reduce((s, x) => step(s, x), createInitialState());
describe("pending note is derived from engine state", () => {
  it("is empty before any action", () => {
    expect(pendingNote(createInitialState())).toBeNull();
  });
  it("demo route: rollback, backfill pass 1, then nothing once pass 2 finishes", () => {
    expect(pendingNote(run("rollback"))?.text).toBe("New bad writes stopped. 1,840 existing orders still need repair.");
    expect(pendingNote(run("rollback", "runBackfill"))?.text).toBe(
      "Backfill pass 1 of 2 complete. 920 rows remain. The next pass runs in 5 simulated minutes.",
    );
    expect(pendingNote(run("rollback", "runBackfill", "waitAndWatch"))).toBeNull();
  });
  it("does not announce repair or a pending pass on a route that skips them", () => {
    expect(pendingNote(run("pause"))).toBeNull(); // bad writes continue, rollback never happened
    expect(pendingNote(run("rollback", "runDownMigration"))).toBeNull(); // nothing left to repair
    expect(pendingNote(run("fixForward", "waitAndWatch"))).toBeNull();
  });
  it("backfill started while bad writes continue: figures come from the engine and the caveat is stated", () => {
    const t = pendingNote(run("runBackfill"))!.text;
    expect(t).toContain("Backfill pass 1 of 2 complete. 920 rows remain.");
    expect(t).toContain("New bad writes are still adding rows");
  });
  it("does not promise a next pass when no decisions are left", () => {
    let s = step({ ...createInitialState(), decisionsLeft: 2 }, "rollback");
    s = step(s, "runBackfill");
    expect(s.decisionsLeft).toBe(0);
    const t = pendingNote(s)!.text;
    expect(t).not.toContain("next pass runs");
    expect(t).toContain("will not run");
  });
});
