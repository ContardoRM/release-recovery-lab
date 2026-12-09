import { EVENT_TEXT } from "../strings";
import type { IncidentEvent, Sample, State } from "./types";

export const STEP_MINUTES = 5;
export const MAX_DECISIONS = 6;

/** Rows created per step when 100% of traffic is on a pod that does not write slot_ref. Scales with stage. */
export const NEW_ROWS_PER_STEP_AT_FULL = 1680;
/** Orders that live requests actually touch. Error rate saturates once this many rows are affected. */
export const ACTIVE_ORDER_WINDOW = 2000;

export const BASELINE_ERROR_RATE = 0.4;
export const BASELINE_P95_MS = 240;
export const ERROR_RATE_AT_FULL_EXPOSURE = 6.2; // added on top of baseline
export const P95_MS_AT_FULL_EXPOSURE = 76; // added on top of baseline

export const HEALTHY_ERROR_RATE_BELOW = 1;
export const HEALTHY_P95_MS_AT_MOST = 264; // baseline + 10%

export const HOTFIX_STEPS = 2;
export const BACKFILL_STEPS = 2;

export const START_MINUTE = 15;
export const START_MISSING_SLOT_REFS = 1840;

const seedEvents: IncidentEvent[] = [
  { minute: 0, kind: "rollout", text: EVENT_TEXT.rolloutStarted },
  { minute: 2, kind: "migration", text: EVENT_TEXT.migrationApplied },
  { minute: 6, kind: "flag", text: EVENT_TEXT.flagOn },
  { minute: 10, kind: "alert", text: EVENT_TEXT.alertWarn },
  { minute: 14, kind: "alert", text: EVENT_TEXT.alertPage },
];

// Seed samples are narrative history. Later samples are produced by the engine.
const seedHistory: Sample[] = [
  { minute: 0, errorRate: 0.4, p95Ms: 240, missingSlotRefs: 0 },
  { minute: 5, errorRate: 0.4, p95Ms: 240, missingSlotRefs: 0 },
  { minute: 10, errorRate: 4.8, p95Ms: 294, missingSlotRefs: 1420 },
  { minute: 15, errorRate: 6.1, p95Ms: 310, missingSlotRefs: START_MISSING_SLOT_REFS },
];

export function createInitialState(): State {
  return {
    minute: START_MINUTE,
    rollout: { status: "progressing", stage: 25 },
    newPodsVersion: "v2.41.0",
    dualWrite: false,
    hotfixStatus: "none",
    hotfixStepsLeft: 0,
    backfill: { status: "idle", stepsLeft: 0, snapshotRemaining: 0, runsCompleted: 0 },
    downMigrationRun: false,
    missingSlotRefs: START_MISSING_SLOT_REFS,
    affectedOrdersEver: START_MISSING_SLOT_REFS,
    bookingsLost: 0,
    errorRate: 6.1,
    p95Ms: 310,
    decisionsLeft: MAX_DECISIONS,
    history: seedHistory.map((s) => ({ ...s })),
    events: seedEvents.map((e) => ({ ...e })),
    opened: [],
    log: [],
    lastOutcome: [],
  };
}
