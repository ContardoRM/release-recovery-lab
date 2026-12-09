import { BACKFILL_STEPS, STEP_MINUTES, isCreatingNewAffectedRows, type State } from "../sim";
import { PENDING } from "../strings";
import { rollbackMinuteOf } from "./model";
export interface PendingNote {
  kind: "repair_needed" | "backfill_pass";
  text: string;
}
const fmt = (n: number) => n.toLocaleString("en-US");
/**
 * What still needs doing, read from the engine state and its events. Returns null when nothing is pending,
 * so a finished backfill, a repaired table or a run with new bad writes still running never gets the wrong note.
 */
export function pendingNote(s: State): PendingNote | null {
  // Backfill in progress: some passes are done, at least one is still to run.
  if (s.backfill.status === "running" && s.backfill.stepsLeft > 0 && s.backfill.stepsLeft < BACKFILL_STEPS) {
    const done = BACKFILL_STEPS - s.backfill.stepsLeft;
    const rows = s.backfill.snapshotRemaining;
    let text = `Backfill pass ${done} of ${BACKFILL_STEPS} complete. ${fmt(rows)} row${rows === 1 ? "" : "s"} remain. `;
    text += s.decisionsLeft > 0 ? PENDING.nextPass(STEP_MINUTES) : PENDING.noDecisionsLeft;
    if (isCreatingNewAffectedRows(s)) text += ` ${PENDING.stillWriting}`;
    return { kind: "backfill_pass", text };
  }
  // After the rollback: no new bad writes, existing rows not yet repaired.
  if (
    rollbackMinuteOf(s.events) !== null &&
    s.rollout.status === "rolled_back" &&
    !isCreatingNewAffectedRows(s) &&
    s.backfill.status === "idle" &&
    s.backfill.runsCompleted === 0 &&
    !s.downMigrationRun &&
    s.missingSlotRefs > 0
  ) {
    return { kind: "repair_needed", text: PENDING.repairNeeded(fmt(s.missingSlotRefs)) };
  }
  return null;
}
