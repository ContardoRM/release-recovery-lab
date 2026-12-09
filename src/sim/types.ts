export type ActionId =
  | "pause"
  | "resumeRollout"
  | "rollback"
  | "fixForward"
  | "runBackfill"
  | "runDownMigration"
  | "waitAndWatch";

export type RolloutStatus = "progressing" | "held" | "rolled_back" | "completed";
export type Stage = 0 | 25 | 50 | 100;
export type EvidenceId = "metrics" | "events" | "migration_notes";
export type EventKind = "rollout" | "migration" | "flag" | "alert" | "hotfix" | "backfill" | "operator";
export type HotfixStatus = "none" | "building" | "landed";
export type NewPodsVersion = "v2.41.0" | "v2.41.1";

export interface IncidentEvent {
  minute: number;
  kind: EventKind;
  text: string;
}

export interface Sample {
  minute: number;
  errorRate: number;
  p95Ms: number;
  missingSlotRefs: number;
}

export interface BackfillState {
  status: "idle" | "running";
  stepsLeft: number;
  /** Rows that existed when the job started. Rows created later are not covered. */
  snapshotRemaining: number;
  runsCompleted: number;
}

/**
 * The four outcomes the player must keep apart:
 *  1. rollout state          -> rollout, newPodsVersion, hotfixStatus
 *  2. new affected rows      -> dualWrite + rollout.stage (see isCreatingNewAffectedRows)
 *  3. existing rows to repair -> missingSlotRefs
 *  4. booking loss           -> bookingsLost
 * errorRate and p95Ms are service-health readings and are derived from missingSlotRefs only.
 */
export interface State {
  minute: number;
  rollout: { status: RolloutStatus; stage: Stage };
  newPodsVersion: NewPodsVersion;
  dualWrite: boolean;
  hotfixStatus: HotfixStatus;
  hotfixStepsLeft: number;
  backfill: BackfillState;
  downMigrationRun: boolean;
  missingSlotRefs: number;
  /** Orders that have ever lacked slot_ref. Never decreases. */
  affectedOrdersEver: number;
  bookingsLost: number;
  errorRate: number;
  p95Ms: number;
  decisionsLeft: number;
  history: Sample[];
  events: IncidentEvent[];
  opened: EvidenceId[];
  log: ActionId[];
  lastOutcome: string[];
}

export interface Outcomes {
  rolloutStatus: RolloutStatus;
  rolloutStage: Stage;
  newPodsVersion: NewPodsVersion;
  hotfixStatus: HotfixStatus;
  creatingNewAffectedRows: boolean;
  newAffectedRowsPerStep: number;
  missingSlotRefs: number;
  affectedOrdersEver: number;
  bookingsLost: number;
  errorRate: number;
  p95Ms: number;
  minute: number;
}

export type CheckGroup = "service" | "data" | "distractor";
export type CheckId =
  | "service.errorRate"
  | "service.p95"
  | "service.synthetic"
  | "data.nullCount"
  | "data.reconcile"
  | "data.sample"
  | "ops.cpu"
  | "ops.restartPods";

export interface CheckDef {
  id: CheckId;
  group: CheckGroup;
}

export interface CheckResult {
  id: CheckId;
  group: CheckGroup;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export type RecoveryDecision = "declare_recovered" | "keep_monitoring" | "resume_rollout";

export type IssueId =
  | "service_degraded"
  | "new_rows_still_created"
  | "rows_missing_slot_ref"
  | "booking_loss";

export interface Issue {
  id: IssueId;
  detected: boolean;
}

export type Verdict =
  | "recovered_verified"
  | "premature_recovery"
  | "data_loss"
  | "monitoring_with_open_issues"
  | "monitoring_after_recovery"
  | "resume_safe"
  | "resume_unsafe";

export interface Debrief {
  verdict: Verdict;
  decision: RecoveryDecision;
  path: ActionId[];
  outcomes: Outcomes;
  checksRun: CheckResult[];
  checksNotRun: CheckId[];
  issues: Issue[];
  missedIssues: IssueId[];
  timeline: IncidentEvent[];
  verdictText: string;
  strongestPathText: string;
}

export type SubmitResult =
  | { ok: true; debrief: Debrief }
  | { ok: false; reason: "no_service_check" | "no_data_check" | "unknown_check" | "not_ready" };
