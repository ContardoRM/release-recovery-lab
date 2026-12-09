import { ACTION_LABEL, EVENT_TEXT } from "../strings";
import {
  ACTIVE_ORDER_WINDOW,
  BACKFILL_STEPS,
  BASELINE_ERROR_RATE,
  BASELINE_P95_MS,
  ERROR_RATE_AT_FULL_EXPOSURE,
  HEALTHY_ERROR_RATE_BELOW,
  HEALTHY_P95_MS_AT_MOST,
  HOTFIX_STEPS,
  NEW_ROWS_PER_STEP_AT_FULL,
  P95_MS_AT_FULL_EXPOSURE,
  STEP_MINUTES,
} from "./scenario";
import type { ActionId, EvidenceId, EventKind, Outcomes, Stage, State } from "./types";

/**
 * Pause semantics (clarified for milestone 1):
 * Pause freezes rollout PROGRESS only. Pods already on v2.41.0 keep serving traffic and keep
 * writing orders without slot_ref, so the total number of affected orders keeps growing.
 * The error rate plateaus because it saturates once the rows live traffic touches are all
 * affected. A flat error rate therefore does not mean the data problem has stopped.
 */

// ---------- derived values ----------

export function exposure(missingSlotRefs: number): number {
  return Math.min(1, missingSlotRefs / ACTIVE_ORDER_WINDOW);
}

export function computeMetrics(missingSlotRefs: number): { errorRate: number; p95Ms: number } {
  const touch = exposure(missingSlotRefs);
  return {
    errorRate: Math.round((BASELINE_ERROR_RATE + ERROR_RATE_AT_FULL_EXPOSURE * touch) * 10) / 10,
    p95Ms: Math.round(BASELINE_P95_MS + P95_MS_AT_FULL_EXPOSURE * touch),
  };
}

/** True while orders are still being written without slot_ref. */
export function isCreatingNewAffectedRows(s: State): boolean {
  return !s.dualWrite && s.rollout.stage > 0;
}

export function newAffectedRowsPerStep(s: State): number {
  return isCreatingNewAffectedRows(s) ? Math.round((NEW_ROWS_PER_STEP_AT_FULL * s.rollout.stage) / 100) : 0;
}

export function isStable(s: State): boolean {
  return s.errorRate < HEALTHY_ERROR_RATE_BELOW && s.p95Ms <= HEALTHY_P95_MS_AT_MOST;
}

export function canDecideRecovery(s: State): boolean {
  return isStable(s) || s.decisionsLeft <= 0;
}

export function getOutcomes(s: State): Outcomes {
  return {
    rolloutStatus: s.rollout.status,
    rolloutStage: s.rollout.stage,
    newPodsVersion: s.newPodsVersion,
    hotfixStatus: s.hotfixStatus,
    creatingNewAffectedRows: isCreatingNewAffectedRows(s),
    newAffectedRowsPerStep: newAffectedRowsPerStep(s),
    missingSlotRefs: s.missingSlotRefs,
    affectedOrdersEver: s.affectedOrdersEver,
    bookingsLost: s.bookingsLost,
    errorRate: s.errorRate,
    p95Ms: s.p95Ms,
    minute: s.minute,
  };
}

// ---------- availability ----------

export function availableActions(s: State): ActionId[] {
  if (s.decisionsLeft <= 0) return [];
  const list: ActionId[] = [];
  if (s.rollout.status === "progressing") list.push("pause");
  if (s.rollout.status === "held") list.push("resumeRollout");
  if (s.rollout.status !== "rolled_back" && s.hotfixStatus === "none") {
    list.push("rollback", "fixForward");
  }
  if (s.backfill.status === "idle" && s.missingSlotRefs > 0 && !s.downMigrationRun) list.push("runBackfill");
  if (s.rollout.status === "rolled_back" && !s.downMigrationRun && s.backfill.status === "idle") {
    list.push("runDownMigration");
  }
  list.push("waitAndWatch");
  return list;
}

// ---------- evidence ----------

/** Reading evidence never advances time or changes metrics (R4). */
export function markEvidenceOpened(s: State, id: EvidenceId): State {
  if (s.opened.includes(id)) return s;
  return { ...s, opened: [...s.opened, id] };
}

// ---------- step ----------

function nextStage(stage: Stage): Stage {
  return stage === 25 ? 50 : 100;
}

function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

export function step(prev: State, action: ActionId): State {
  if (!availableActions(prev).includes(action)) {
    throw new Error(`Action "${action}" is not available in this state`);
  }

  const s: State = {
    ...prev,
    rollout: { ...prev.rollout },
    backfill: { ...prev.backfill },
    history: [...prev.history],
    events: [...prev.events],
    opened: [...prev.opened],
    log: [...prev.log, action],
  };
  const added: Array<{ kind: EventKind; text: string }> = [];
  const note = (kind: EventKind, text: string) => added.push({ kind, text });

  // 1. Immediate effect of the action.
  switch (action) {
    case "pause":
      s.rollout.status = "held";
      note("operator", EVENT_TEXT.paused(s.rollout.stage));
      break;
    case "resumeRollout":
      s.rollout.status = "progressing";
      note("operator", EVENT_TEXT.resumed);
      break;
    case "rollback":
      s.rollout.status = "rolled_back";
      s.rollout.stage = 0;
      note("rollout", EVENT_TEXT.rolledBack);
      break;
    case "fixForward":
      s.hotfixStatus = "building";
      s.hotfixStepsLeft = HOTFIX_STEPS;
      note("hotfix", EVENT_TEXT.hotfixStarted);
      break;
    case "runBackfill":
      s.backfill.status = "running";
      s.backfill.stepsLeft = BACKFILL_STEPS;
      s.backfill.snapshotRemaining = s.missingSlotRefs;
      note("backfill", EVENT_TEXT.backfillStarted);
      break;
    case "runDownMigration":
      // Bookings that exist only in delivery_slots are the rows still missing slot_ref.
      s.bookingsLost = s.missingSlotRefs;
      s.missingSlotRefs = 0;
      s.downMigrationRun = true;
      note("migration", EVENT_TEXT.downMigrationRun);
      break;
    case "waitAndWatch":
      break;
  }

  // 2. New affected rows created during this step.
  const created = newAffectedRowsPerStep(s);
  s.missingSlotRefs += created;
  s.affectedOrdersEver += created;

  // 3. Hotfix progress. It takes effect at the end of its second step.
  if (s.hotfixStatus === "building") {
    s.hotfixStepsLeft -= 1;
    if (s.hotfixStepsLeft <= 0) {
      s.hotfixStatus = "landed";
      s.dualWrite = true;
      s.newPodsVersion = "v2.41.1";
      note("hotfix", EVENT_TEXT.hotfixLanded);
    }
  }

  // 4. Backfill progress. It repairs only rows that existed when it started.
  if (s.backfill.status === "running") {
    const repair =
      s.backfill.stepsLeft === BACKFILL_STEPS
        ? Math.ceil(s.backfill.snapshotRemaining / 2)
        : s.backfill.snapshotRemaining;
    s.missingSlotRefs -= repair;
    s.backfill.snapshotRemaining -= repair;
    s.backfill.stepsLeft -= 1;
    if (s.backfill.stepsLeft <= 0) {
      s.backfill.status = "idle";
      s.backfill.runsCompleted += 1;
      note("backfill", EVENT_TEXT.backfillFinished);
    }
  }

  // 5. Rollout advances one stage per step unless held or rolled back.
  if (s.rollout.status === "progressing" && s.rollout.stage < 100) {
    s.rollout.stage = nextStage(s.rollout.stage);
    note("rollout", EVENT_TEXT.advanced(s.rollout.stage));
    if (s.rollout.stage === 100) s.rollout.status = "completed";
  }

  // 6. Time, metrics, history.
  s.minute += STEP_MINUTES;
  s.decisionsLeft -= 1;
  const m = computeMetrics(s.missingSlotRefs);
  s.errorRate = m.errorRate;
  s.p95Ms = m.p95Ms;
  s.history.push({ minute: s.minute, errorRate: s.errorRate, p95Ms: s.p95Ms, missingSlotRefs: s.missingSlotRefs });
  for (const e of added) s.events.push({ minute: s.minute, ...e });
  s.lastOutcome = describeStep(prev, s, action, created);
  return s;
}

/** Factual description of what changed. It does not say whether the choice was right. */
function describeStep(prev: State, next: State, action: ActionId, created: number): string[] {
  const lines: string[] = [`${ACTION_LABEL[action]}. Simulated time is now minute ${next.minute}.`];
  const r = next.rollout;
  lines.push(
    r.status === "rolled_back"
      ? "Rollout: rolled back, no pods run v2.41.0."
      : `Rollout: ${r.status}, ${r.stage}% of pods on ${next.newPodsVersion}.`,
  );
  lines.push(
    isCreatingNewAffectedRows(next)
      ? `New affected rows: still being created (${fmt(created)} this step).`
      : "New affected rows: none being created.",
  );
  lines.push(
    `Rows missing slot_ref: ${fmt(prev.missingSlotRefs)} to ${fmt(next.missingSlotRefs)}. ` +
      `Orders ever affected: ${fmt(next.affectedOrdersEver)}.`,
  );
  // Booking loss is deliberately not reported here. It is found by the data-integrity checks.
  lines.push(`Error rate ${prev.errorRate}% to ${next.errorRate}%. p95 ${prev.p95Ms} ms to ${next.p95Ms} ms.`);
  return lines;
}
