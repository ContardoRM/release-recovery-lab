import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MIGRATION_NOTES, STRONGEST_PATH_TEXT } from "../strings";
import {
  availableActions,
  canDecideRecovery,
  createInitialState,
  getOutcomes,
  isCreatingNewAffectedRows,
  isStable,
  markEvidenceOpened,
  step,
  submitRecovery,
  runCheck,
  presentIssues,
  ISSUE_REVEALED_BY,
  CHECKS,
  type ActionId,
  type CheckId,
  type State,
} from "./index";

function run(...actions: ActionId[]): State {
  return actions.reduce<State>((s, a) => step(s, a), createInitialState());
}

const SERVICE_AND_DATA: CheckId[] = ["service.errorRate", "data.nullCount"];
const ALL_REAL_CHECKS = CHECKS.filter((c) => c.group !== "distractor").map((c) => c.id);

describe("initial state", () => {
  it("starts mid-incident with every outcome tracked separately", () => {
    const s = createInitialState();
    expect(s.rollout).toEqual({ status: "progressing", stage: 25 });
    expect(s.errorRate).toBe(6.1);
    expect(s.p95Ms).toBe(310);
    expect(s.missingSlotRefs).toBe(1840);
    expect(s.bookingsLost).toBe(0);
    expect(s.decisionsLeft).toBe(6);
    expect(isCreatingNewAffectedRows(s)).toBe(true);
    expect(isStable(s)).toBe(false);
    expect(canDecideRecovery(s)).toBe(false);
  });
});

describe("determinism and evidence (AC2, AC9)", () => {
  it("gives identical state for the same choices", () => {
    const path: ActionId[] = ["pause", "fixForward", "waitAndWatch", "runBackfill", "waitAndWatch"];
    expect(JSON.stringify(run(...path))).toBe(JSON.stringify(run(...path)));
  });

  it("does not mutate the previous state", () => {
    const before = createInitialState();
    const snapshot = JSON.stringify(before);
    step(before, "pause");
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it("opening evidence changes neither time nor metrics", () => {
    const s = createInitialState();
    const opened = markEvidenceOpened(markEvidenceOpened(s, "metrics"), "migration_notes");
    expect(opened.opened).toEqual(["metrics", "migration_notes"]);
    expect({ ...opened, opened: [] }).toEqual(s);
  });

  it("simulation code makes no network calls and uses no clock or randomness (AC8)", () => {
    const dir = import.meta.dirname;
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    for (const f of files) {
      const src = readFileSync(join(dir, f), "utf8");
      expect(src, f).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|Date\.now|new Date|Math\.random/);
    }
  });
});

describe("migration notes (AC3)", () => {
  it("contain the clues and never name an action", () => {
    expect(MIGRATION_NOTES).toContain("slot_v2");
    expect(MIGRATION_NOTES).toMatch(/stops populating orders\.slot_ref/);
    expect(MIGRATION_NOTES).toContain("0147b");
    expect(MIGRATION_NOTES).toMatch(/not scheduled/i);
    expect(MIGRATION_NOTES).not.toMatch(/roll ?back|fix forward|pause/i);
  });
});

describe("Pause (AC4): freezes rollout progress, does not stop affected rows", () => {
  it("holds the stage while v2.41.0 keeps creating affected rows", () => {
    const s1 = run("pause");
    expect(s1.rollout).toEqual({ status: "held", stage: 25 });
    expect(isCreatingNewAffectedRows(s1)).toBe(true);
    expect(getOutcomes(s1).newAffectedRowsPerStep).toBe(420);
    expect(s1.missingSlotRefs).toBe(1840 + 420);
    expect(s1.affectedOrdersEver).toBe(1840 + 420);
  });

  it("error rate plateaus while the number of affected orders keeps growing", () => {
    const s2 = run("pause", "waitAndWatch");
    const s3 = run("pause", "waitAndWatch", "waitAndWatch");
    expect(s3.errorRate).toBe(s2.errorRate); // plateau
    expect(s3.p95Ms).toBe(s2.p95Ms);
    expect(s3.missingSlotRefs).toBeGreaterThan(s2.missingSlotRefs); // growth
    expect(s3.affectedOrdersEver).toBeGreaterThan(s2.affectedOrdersEver);
    expect(s3.missingSlotRefs - s2.missingSlotRefs).toBe(420);
  });

  it("does not reach recovery", () => {
    const s = run("pause", "waitAndWatch", "waitAndWatch", "waitAndWatch", "waitAndWatch");
    expect(isStable(s)).toBe(false);
    expect(s.errorRate).toBeGreaterThan(1);
    expect(isCreatingNewAffectedRows(s)).toBe(true);
  });

  it("without pause, the rollout keeps advancing and rows grow faster", () => {
    const s1 = run("waitAndWatch");
    const s2 = run("waitAndWatch", "waitAndWatch");
    expect(s1.rollout.stage).toBe(50);
    expect(s2.rollout).toEqual({ status: "completed", stage: 100 });
    expect(s1.missingSlotRefs - 1840).toBe(420);
    expect(s2.missingSlotRefs - s1.missingSlotRefs).toBe(840);
  });

  it("can be resumed, and resume is only offered while held", () => {
    expect(availableActions(createInitialState())).not.toContain("resumeRollout");
    const held = run("pause");
    expect(availableActions(held)).toContain("resumeRollout");
    expect(availableActions(held)).not.toContain("pause");
    expect(step(held, "resumeRollout").rollout.status).toBe("progressing");
  });
});

describe("Rollback (AC5): stops new rows, leaves existing rows to repair", () => {
  it("creates no new affected rows once effective", () => {
    const s1 = run("rollback");
    expect(s1.rollout).toEqual({ status: "rolled_back", stage: 0 });
    expect(isCreatingNewAffectedRows(s1)).toBe(false);
    const s3 = run("rollback", "waitAndWatch", "waitAndWatch");
    expect(s3.missingSlotRefs).toBe(1840);
    expect(s3.affectedOrdersEver).toBe(1840);
  });

  it("leaves existing rows missing slot_ref, so errors stay above 1%", () => {
    const s = run("rollback", "waitAndWatch");
    expect(s.missingSlotRefs).toBeGreaterThan(0);
    expect(s.errorRate).toBeGreaterThan(1);
    expect(isStable(s)).toBe(false);
    expect(s.bookingsLost).toBe(0);
  });

  it("makes fix forward and a second rollback unavailable", () => {
    const actions = availableActions(run("rollback"));
    expect(actions).not.toContain("fixForward");
    expect(actions).not.toContain("rollback");
    expect(actions).not.toContain("pause");
  });
});

describe("Fix forward (AC6): delayed, then stops new rows, leaves existing rows to repair", () => {
  it("keeps creating affected rows until the hotfix lands at the end of its second step", () => {
    const s1 = run("fixForward");
    expect(s1.hotfixStatus).toBe("building");
    expect(isCreatingNewAffectedRows(s1)).toBe(true);
    expect(s1.missingSlotRefs).toBe(1840 + 420);

    const s2 = run("fixForward", "waitAndWatch");
    expect(s2.hotfixStatus).toBe("landed");
    expect(s2.newPodsVersion).toBe("v2.41.1");
    expect(s2.missingSlotRefs).toBe(1840 + 420 + 840); // rows from step 2 were still created
    expect(isCreatingNewAffectedRows(s2)).toBe(false);
  });

  it("creates no new rows after landing, and existing rows still need repair", () => {
    const s2 = run("fixForward", "waitAndWatch");
    const s4 = run("fixForward", "waitAndWatch", "waitAndWatch", "waitAndWatch");
    expect(s4.missingSlotRefs).toBe(s2.missingSlotRefs);
    expect(s4.affectedOrdersEver).toBe(s2.affectedOrdersEver);
    expect(s4.errorRate).toBeGreaterThan(1);
    expect(isStable(s4)).toBe(false);
  });

  it("keeps the rollout frozen while the hotfix builds, but rows are still created at the held rate", () => {
    const s = run("pause", "fixForward", "waitAndWatch");
    expect(s.rollout).toEqual({ status: "held", stage: 25 });
    expect(s.hotfixStatus).toBe("landed");
    expect(s.missingSlotRefs).toBe(1840 + 3 * 420); // 3 steps at the held 25% rate
    // Pausing first costs a decision step, so it does not reduce rows when the hotfix lands within two steps.
    expect(s.missingSlotRefs).toBe(run("fixForward", "waitAndWatch", "waitAndWatch").missingSlotRefs);
  });

  it("is unavailable after rollback and while a hotfix is already running", () => {
    expect(availableActions(run("fixForward"))).not.toContain("fixForward");
    expect(availableActions(run("fixForward"))).not.toContain("rollback");
  });
});

describe("Backfill 0147b", () => {
  it("does not resolve the incident while new affected rows are still being created", () => {
    const s = run("pause", "runBackfill", "waitAndWatch");
    expect(s.backfill.runsCompleted).toBe(1);
    expect(isCreatingNewAffectedRows(s)).toBe(true);
    expect(s.missingSlotRefs).toBe(840); // only rows created after the job started remain
    expect(s.errorRate).toBeGreaterThan(1);
    expect(isStable(s)).toBe(false);
    expect(canDecideRecovery(s)).toBe(false);
  });

  it("repairs the existing rows over two steps once no new rows are created", () => {
    const afterFirstPass = run("rollback", "runBackfill");
    expect(afterFirstPass.missingSlotRefs).toBe(920);
    const done = run("rollback", "runBackfill", "waitAndWatch");
    expect(done.missingSlotRefs).toBe(0);
    expect(isStable(done)).toBe(true);
    expect(done.bookingsLost).toBe(0);
    expect(done.affectedOrdersEver).toBe(1840); // history is kept
  });

  it("is offered only when rows are missing and no pass is running", () => {
    expect(availableActions(createInitialState())).toContain("runBackfill");
    expect(availableActions(run("rollback", "runBackfill"))).not.toContain("runBackfill");
    expect(availableActions(run("rollback", "runBackfill", "waitAndWatch"))).not.toContain("runBackfill");
  });
});

describe("Recovery paths reach a clean end state", () => {
  it("pause, fix forward, backfill: no new rows, nothing missing, nothing lost (AC12)", () => {
    const s = run("pause", "fixForward", "waitAndWatch", "runBackfill", "waitAndWatch", "waitAndWatch");
    expect(isCreatingNewAffectedRows(s)).toBe(false);
    expect(s.missingSlotRefs).toBe(0);
    expect(s.bookingsLost).toBe(0);
    expect(isStable(s)).toBe(true);
    expect(s.decisionsLeft).toBe(0);
  });

  it("rollback then backfill also recovers", () => {
    const s = run("rollback", "runBackfill", "waitAndWatch", "waitAndWatch");
    expect(s.missingSlotRefs).toBe(0);
    expect(isStable(s)).toBe(true);
  });
});

describe("Down-migration (AC7): a distinct data-loss outcome", () => {
  it("is available only after rollback", () => {
    expect(availableActions(createInitialState())).not.toContain("runDownMigration");
    expect(availableActions(run("fixForward"))).not.toContain("runDownMigration");
    expect(availableActions(run("rollback"))).toContain("runDownMigration");
  });

  it("loses the bookings that exist only in delivery_slots, while service metrics look healthy", () => {
    const s = run("rollback", "runDownMigration");
    expect(s.bookingsLost).toBe(1840);
    expect(s.missingSlotRefs).toBe(0); // nothing left to repair, because the data is gone
    expect(s.downMigrationRun).toBe(true);
    expect(isStable(s)).toBe(true);
    expect(isCreatingNewAffectedRows(s)).toBe(false);
    expect(availableActions(s)).not.toContain("runBackfill");
  });

  it("loses nothing when run after the backfill has finished", () => {
    const s = run("rollback", "runBackfill", "waitAndWatch", "runDownMigration");
    expect(s.bookingsLost).toBe(0);
  });

  it("is not offered while a backfill pass is running", () => {
    expect(availableActions(run("rollback", "runBackfill"))).not.toContain("runDownMigration");
  });
});

describe("decision limit", () => {
  it("allows 6 decisions, then offers none, and rejects further steps", () => {
    const s = run("pause", "waitAndWatch", "waitAndWatch", "waitAndWatch", "waitAndWatch", "waitAndWatch");
    expect(s.decisionsLeft).toBe(0);
    expect(availableActions(s)).toEqual([]);
    expect(canDecideRecovery(s)).toBe(true);
    expect(() => step(s, "waitAndWatch")).toThrow();
  });

  it("rejects unavailable actions", () => {
    expect(() => step(createInitialState(), "runDownMigration")).toThrow();
    expect(() => step(createInitialState(), "resumeRollout")).toThrow();
  });
});

describe("outcome notes (R8)", () => {
  it("state facts and carry no judgment", () => {
    const text = run("pause").lastOutcome.join("\n");
    expect(text).toContain("held");
    expect(text).toContain("still being created");
    expect(text).toMatch(/Rows missing slot_ref: 1,840 to 2,260/);
    expect(text).not.toMatch(/correct|wrong|good|bad|mistake|best/i);
  });
});

describe("booking loss is not announced in the step note", () => {
  it("the down-migration note reports the table drop and rows to repair, not lost bookings", () => {
    const text = run("rollback", "runDownMigration").lastOutcome.join("\n");
    expect(text).toMatch(/Rows missing slot_ref: 1,840 to 0/);
    expect(text).not.toMatch(/lost|loss/i);
  });
});

describe("checks", () => {
  it("every check that reveals an issue is not a pass when that issue is present", () => {
    const states = [
      createInitialState(),
      run("pause"),
      run("rollback"),
      run("fixForward", "waitAndWatch"),
      run("rollback", "runDownMigration"),
      run("pause", "runBackfill", "waitAndWatch"),
    ];
    for (const s of states) {
      for (const issue of presentIssues(s)) {
        for (const id of ISSUE_REVEALED_BY[issue]) {
          expect(runCheck(s, id).status, `${issue} via ${id}`).not.toBe("pass");
        }
      }
    }
  });

  it("all pass on a clean, settled end state", () => {
    const s = run("rollback", "runBackfill", "waitAndWatch", "waitAndWatch");
    for (const id of ALL_REAL_CHECKS) expect(runCheck(s, id).status, id).toBe("pass");
  });

  it("warns when error rate has been healthy for only one sample", () => {
    const s = run("rollback", "runBackfill", "waitAndWatch");
    expect(runCheck(s, "service.errorRate").status).toBe("warn");
  });

  it("distractor checks add no information", () => {
    const s = createInitialState();
    expect(runCheck(s, "ops.cpu").status).toBe("pass");
    expect(runCheck(s, "ops.restartPods").status).toBe("warn");
    expect(presentIssues(s).length).toBeGreaterThan(0);
  });

  it("down-migration passes the null count but fails reconciliation", () => {
    const s = run("rollback", "runDownMigration");
    expect(runCheck(s, "data.nullCount").status).toBe("pass");
    expect(runCheck(s, "data.reconcile").status).toBe("fail");
    expect(runCheck(s, "data.sample").status).toBe("fail");
  });
});

describe("recovery decision gate (AC10)", () => {
  const exhausted = () => run("pause", "waitAndWatch", "waitAndWatch", "waitAndWatch", "waitAndWatch", "waitAndWatch");

  it("is not ready while the incident is unresolved and decisions remain", () => {
    expect(submitRecovery(createInitialState(), "declare_recovered", SERVICE_AND_DATA)).toEqual({
      ok: false,
      reason: "not_ready",
    });
  });

  it("requires a service-health check", () => {
    expect(submitRecovery(exhausted(), "declare_recovered", ["data.nullCount"])).toEqual({
      ok: false,
      reason: "no_service_check",
    });
  });

  it("requires a data-integrity check", () => {
    expect(submitRecovery(exhausted(), "declare_recovered", ["service.errorRate"])).toEqual({
      ok: false,
      reason: "no_data_check",
    });
  });

  it("does not count distractor checks toward either group", () => {
    expect(submitRecovery(exhausted(), "declare_recovered", ["ops.cpu", "ops.restartPods"]).ok).toBe(false);
  });

  it("rejects unknown check ids", () => {
    expect(submitRecovery(exhausted(), "declare_recovered", ["service.errorRate", "nope"])).toEqual({
      ok: false,
      reason: "unknown_check",
    });
  });
});

describe("debrief", () => {
  const exhausted = () => run("pause", "waitAndWatch", "waitAndWatch", "waitAndWatch", "waitAndWatch", "waitAndWatch");

  it("reports a missed data issue when recovery is declared without the null-count check (AC11)", () => {
    const r = submitRecovery(exhausted(), "declare_recovered", ["service.errorRate", "data.reconcile"]);
    if (!r.ok) throw new Error("expected ok");
    expect(r.debrief.verdict).toBe("premature_recovery");
    expect(r.debrief.missedIssues).toContain("rows_missing_slot_ref");
    expect(r.debrief.missedIssues).toContain("new_rows_still_created");
    expect(r.debrief.issues.find((i) => i.id === "service_degraded")?.detected).toBe(true);
    expect(r.debrief.checksNotRun).toContain("data.nullCount");
  });

  it("marks the data issue as detected when the null-count check was run", () => {
    const r = submitRecovery(exhausted(), "declare_recovered", SERVICE_AND_DATA);
    if (!r.ok) throw new Error("expected ok");
    expect(r.debrief.verdict).toBe("premature_recovery");
    expect(r.debrief.missedIssues).not.toContain("rows_missing_slot_ref");
  });

  it("reports full recovery on the best path with both check groups (AC12)", () => {
    const s = run("pause", "fixForward", "waitAndWatch", "runBackfill", "waitAndWatch", "waitAndWatch");
    const r = submitRecovery(s, "declare_recovered", ALL_REAL_CHECKS);
    if (!r.ok) throw new Error("expected ok");
    expect(r.debrief.verdict).toBe("recovered_verified");
    expect(r.debrief.issues).toEqual([]);
    expect(r.debrief.outcomes.bookingsLost).toBe(0);
    expect(r.debrief.checksRun.every((c) => c.status === "pass")).toBe(true);
    expect(r.debrief.path).toEqual(["pause", "fixForward", "waitAndWatch", "runBackfill", "waitAndWatch", "waitAndWatch"]);
  });

  it("reports data loss even when the service looks healthy and recovery is declared (AC7)", () => {
    const s = run("rollback", "runDownMigration");
    const missed = submitRecovery(s, "declare_recovered", SERVICE_AND_DATA);
    if (!missed.ok) throw new Error("expected ok");
    expect(missed.debrief.verdict).toBe("data_loss");
    expect(missed.debrief.outcomes.bookingsLost).toBe(1840);
    expect(missed.debrief.missedIssues).toContain("booking_loss");

    const caught = submitRecovery(s, "declare_recovered", ["service.errorRate", "data.reconcile"]);
    if (!caught.ok) throw new Error("expected ok");
    expect(caught.debrief.verdict).toBe("data_loss");
    expect(caught.debrief.missedIssues).not.toContain("booking_loss");
  });

  it("keeps the four outcomes separate in the debrief", () => {
    const r = submitRecovery(exhausted(), "keep_monitoring", SERVICE_AND_DATA);
    if (!r.ok) throw new Error("expected ok");
    expect(r.debrief.verdict).toBe("monitoring_with_open_issues");
    const o = r.debrief.outcomes;
    expect(o.rolloutStatus).toBe("held");
    expect(o.creatingNewAffectedRows).toBe(true);
    expect(o.missingSlotRefs).toBeGreaterThan(0);
    expect(o.bookingsLost).toBe(0);
    expect(o.affectedOrdersEver).toBeGreaterThanOrEqual(o.missingSlotRefs);
  });

  it("judges resuming the rollout by whether the fix and repair are in place", () => {
    const unsafe = submitRecovery(exhausted(), "resume_rollout", SERVICE_AND_DATA);
    if (!unsafe.ok) throw new Error("expected ok");
    expect(unsafe.debrief.verdict).toBe("resume_unsafe");

    const s = run("pause", "fixForward", "waitAndWatch", "runBackfill", "waitAndWatch", "waitAndWatch");
    const safe = submitRecovery(s, "resume_rollout", SERVICE_AND_DATA);
    if (!safe.ok) throw new Error("expected ok");
    expect(safe.debrief.verdict).toBe("resume_safe");
  });

  it("keeps the strongest-path explanation under 150 words (R17)", () => {
    expect(STRONGEST_PATH_TEXT.split(/\s+/).length).toBeLessThan(150);
  });
});
