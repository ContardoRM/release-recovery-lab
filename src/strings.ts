// All user-visible English text lives here (requirement N2).
// Scenario: Harborline, a grocery delivery company. Service: slot-api.

import type { ActionId, CheckId, IssueId, Verdict } from "./sim/types";

export const SIMULATION_BANNER = "Simulation: no real systems are touched.";

export const BRIEFING =
  "Harborline books customer delivery windows ('slots') through slot-api. Release v2.41.0 is " +
  "rolling out in stages with database migration 0147_split_delivery_slots. Checkout errors " +
  "have risen since the 25% stage. You are on call.";

export const MIGRATION_NOTES = [
  "0147_split_delivery_slots (applied at minute 2)",
  "- Adds table delivery_slots (order_id, window_id, reserved_at). New bookings go here.",
  "- Adds feature flag slot_v2. When on, v2.41.0 writes delivery_slots only and stops populating orders.slot_ref.",
  "- Existing orders were copied into delivery_slots at apply time. orders.slot_ref was not touched.",
  "- slot_ref is still read by v2.40.3 pods, the fulfillment worker, and the support console.",
  "- Down script 0147_down drops delivery_slots. It does not copy bookings back to orders.",
  "",
  "0147b_backfill_slot_ref (written, not scheduled)",
  "- Copies delivery_slots.window_id into orders.slot_ref for orders where slot_ref is null.",
  "- Repairs the rows that exist when it starts. It does not change what v2.41.0 writes.",
  "- Runs in about two 5-minute passes. Safe to re-run.",
  "- Not scheduled: no owner assigned in the release checklist.",
].join("\n");

export const METRICS_NOTE =
  "Error rate and p95 are service readings. 'Orders missing slot_ref' counts rows, and is shown separately.";

export const EVENT_TEXT = {
  rolloutStarted: "Rollout of slot-api v2.41.0 started at the 25% stage.",
  migrationApplied: "Migration 0147_split_delivery_slots applied.",
  flagOn: "Feature flag slot_v2 enabled by release automation.",
  alertWarn: "Alert: checkout error rate above 2%.",
  alertPage: "Page: checkout error rate above 5%. On-call engaged.",
  paused: (stage: number) => `Rollout held at ${stage}%. Pods already on v2.41.0 keep serving traffic.`,
  resumed: "Rollout resumed.",
  advanced: (stage: number) => `Rollout advanced to ${stage}%.`,
  rolledBack: "Rollback to v2.40.3 completed. No pods run v2.41.0.",
  hotfixStarted: "Hotfix v2.41.1 started: restores writes to orders.slot_ref alongside delivery_slots.",
  hotfixLanded: "Hotfix v2.41.1 deployed. New orders write both slot_ref and delivery_slots.",
  backfillStarted: "Backfill 0147b started for rows missing slot_ref.",
  backfillFinished: "Backfill 0147b finished its second pass.",
  downMigrationRun: "Down script 0147_down ran. Table delivery_slots dropped.",
} as const;

export const ACTION_LABEL: Record<ActionId, string> = {
  pause: "Pause rollout",
  resumeRollout: "Resume rollout",
  rollback: "Roll back to v2.40.3",
  fixForward: "Fix forward with v2.41.1",
  runBackfill: "Run backfill 0147b",
  runDownMigration: "Run down-migration 0147_down",
  waitAndWatch: "Wait 5 minutes and watch",
};

export const CHECK_LABEL: Record<CheckId, string> = {
  "service.errorRate": "Error rate stays under 1% for 10 minutes",
  "service.p95": "p95 latency is within 10% of baseline",
  "service.synthetic": "Synthetic checkout of an order created by v2.41.x succeeds",
  "data.nullCount": "Count orders with slot_ref null since the rollout began",
  "data.reconcile": "Orders match bookings in delivery_slots",
  "data.sample": "Sample 50 affected orders and read them with the running code",
  "ops.cpu": "Check CPU usage on slot-api pods",
  "ops.restartPods": "Restart all slot-api pods",
};

export const ISSUE_TEXT: Record<IssueId, string> = {
  service_degraded: "Checkout error rate or p95 latency is still outside the healthy range.",
  new_rows_still_created: "New orders are still being written without slot_ref.",
  rows_missing_slot_ref: "Existing orders still have no slot_ref.",
  booking_loss: "Bookings were deleted and cannot be recovered from the database.",
};

export const VERDICT_TEXT: Record<Verdict, string> = {
  recovered_verified:
    "Recovered, and verified. Service health is back in range, no new affected rows are created, no rows are missing slot_ref, and no bookings were lost.",
  premature_recovery:
    "Recovery was declared while problems remained. The issues listed below were present at the time of the decision.",
  data_loss:
    "Bookings were lost. Service metrics may look healthy, but orders now have no booking that can be restored from this database.",
  monitoring_with_open_issues:
    "You kept monitoring while problems remained. The issues listed below were still present.",
  monitoring_after_recovery:
    "You kept monitoring after the incident was already resolved. All issues were closed at the time of the decision.",
  resume_safe:
    "You resumed the rollout after the fix was in place and no rows were missing slot_ref.",
  resume_unsafe:
    "You resumed the rollout while the issues listed below were still present.",
};

/** Visible titles for two verdicts on /play. The technical ids stay in the engine and the API. */
export const VERDICT_TITLE: Partial<Record<Verdict, string>> = {
  data_loss: "Bookings lost",
  recovered_verified: "Recovery verified",
};
export const verdictTitle = (v: Verdict): string => VERDICT_TITLE[v] ?? v;
export const STRONGEST_PATH_TEXT =
  "Stop the spread, restore the missing data, then verify. Pausing holds the rollout, but pods already on " +
  "v2.41.0 keep creating affected rows, so a held rollout is not a fix. Rolling back or deploying the v2.41.1 " +
  "hotfix stops new affected rows once it takes effect. Neither repairs the rows already missing slot_ref. " +
  "Backfill 0147b repairs those, and it only finishes the job once no new affected rows are appearing. The " +
  "down-migration deletes bookings that exist only in delivery_slots, so it is safe only after the backfill " +
  "has finished. Before declaring recovery, confirm the error rate and p95 have stayed healthy, a synthetic " +
  "checkout works, no rows are missing slot_ref, and orders reconcile with bookings.";

// ---------- UI text ----------

/** Shared by the status bar and the command palette. */
export const STATION = {
  org: "Harborline / slot-api",
  sim: "SIMULATION",
  commands: "Commands",
  paletteTitle: "Simulator commands",
  paletteLabel: "Type to filter simulator actions",
  paletteNote: "Simulator actions only. Nothing here runs a shell or AWS command.",
  paletteEmpty: "No simulator action matches.",
  paletteClose: "Close",
  paletteHotkey: "Ctrl K / \u2318K",
  logHeading: "Event log",
  logNote: "Simulated time, newest first. Every row comes from the engine.",
  logCols: { t: "Time", kind: "Kind", what: "What happened" },
  logNew: "new",
  goQuick: "Back to Quick Challenge",
  openSignals: "Open Signals",
  openControl: "Open Release Control",
  openVerify: "Open Verify & Debrief",
  openLog: "Open event log",
  groupNavigate: "Navigate",
  groupSimulator: "Simulator",
  groupDebrief: "Debrief",
  telemetry: "Telemetry",
  limitLabel: "limit",
} as const;
export const UI = {
  title: "Release Recovery Lab",
  tagline: "Incident simulation for on-call engineers and release leads",
  briefingHeading: "Incident briefing",
  evidenceHeading: "Evidence",
  signalsHeading: "Signals",
  signalsNote:
    "Three separate signals. A change in one does not tell you about the others.",
  signalRollout: "Rollout",
  signalError: "Checkout error rate",
  signalMissing: "Orders missing slot_ref",
  signalP95: "p95 latency",
  tabEvents: "Deployment events",
  tabNotes: "Migration notes",
  tabMetrics: "Metrics table",
  notOpened: "not read yet",
  opened: "read",
  evidenceHint: "Read the deployment events and migration notes before you choose. Reading does not advance time.",
  actionsHeading: "Choose an action",
  actionsNote: "Each action advances simulated time by 5 minutes.",
  simulatedTag: "simulated",
  decisionsLeft: (n: number) => `${n} decision${n === 1 ? "" : "s"} left`,
  outcomeHeading: "What changed",
  noOutcomeYet: "No action taken yet.",
  stableBanner: "Error rate and p95 are inside the healthy range. Verification is available. You can also keep acting below.",
  limitBanner: "No decisions left. Open verification.",
  toVerify: "Open verification",
  verifyHeading: "Recovery decision",
  verifyIntro:
    "Choose the checks you will run before you decide. Pick at least one service-health check and one data-integrity check.",
  groupService: "Health checks",
  groupData: "Order-to-booking reconciliation",
  groupOther: "Other checks",
  decisionLegend: "Your decision",
  decisionLabels: {
    declare_recovered: "Declare recovered",
    keep_monitoring: "Keep monitoring",
    resume_rollout: "Resume rollout",
  },
  submit: "Run checks and decide",
  needService: "Select at least one service-health check.",
  needData: "Select at least one data-integrity check.",
  debriefHeading: "Debrief",
  verdictLabel: "Verdict (computed by the simulation)",
  outcomesHeading: "Final outcomes, kept separate",
  outRollout: "Rollout",
  outNewRows: "New orders written without slot_ref",
  outMissing: "Orders missing slot_ref",
  outEver: "Orders ever affected",
  outLost: "Bookings lost",
  outError: "Checkout error rate",
  outP95: "p95 latency",
  healthy: "healthy",
  notHealthy: "not healthy",
  checksHeading: "Verification results",
  issuesHeading: "Issues present at the time of the decision",
  noIssues: "None.",
  detected: "found by your checks",
  missed: "not found by your checks",
  notRunHeading: "Checks you did not run",
  timelineHeading: "Your decisions",
  strongestHeading: "A stronger path",
  explainButton: "Explain this incident",
  explaining: "Explaining...",
  explainHeading: "Explanation",
  explainSummary: "Summary",
  explainLoss: "Decision that caused data loss",
  explainCheck: "Check that would have caught it",
  explainSequence: "Better recovery sequence",
  explainError: "The explanation could not be loaded. The debrief above is unchanged.",
  playAgain: "Play again",
  yes: "yes",
  no: "no",
  evidenceHintRoom: "Reading does not advance time.",
  sumCheckout: "Checkout",
  sumReconcile: "Reconciliation",
  sumNotRun: "Not run",
  sumLost: (n: string) => `${n} bookings lost`,
  detailsOutcomes: "Technical details: final outcomes",
  detailsChecks: "Technical details: checks and issues",
  detailsHistory: "History: your decisions and a stronger path",
  roomTitle: "Incident room",
  monitorSignals: "Signals",
  monitorControl: "Release Control",
  monitorVerify: "Verify & Debrief",
  roleLook: "Look",
  roleAct: "Act",
  roleVerify: "Verify",
  expand: "Expand",
  nextLook: "Look: read Signals and the migration notes, then act in Release Control.",
  nextAct: "Act: pick a recovery action in Release Control. Each one advances simulated time.",
  nextVerify: "Verify: open Verify & Debrief and check orders against bookings before you close.",
  nextDebrief: "Read the verdict in Verify & Debrief.",
  statusDegraded: "Checkout degraded",
  statusHealthyUnverified: "Checkout healthy, bookings not verified",
  statusDebrief: "Debrief ready",
  verifyLocked: "Locked until checkout is healthy or you are out of decisions. Act in Release Control first.",
  envLabel: "Environment",
  versionLabel: "Active version",
  migrationLabel: "Migration state",
  timelineLabel: "Event timeline",
  switchMonitor: "Switch monitor",
} as const;

export const ACTION_HINT: Record<ActionId, string> = {
  pause: "Hold the rollout at its current percentage.",
  resumeRollout: "Let the rollout advance again.",
  rollback: "Return all pods to v2.40.3.",
  fixForward: "Build and deploy hotfix v2.41.1. Takes two steps to land.",
  runBackfill: "Run 0147b to fill orders.slot_ref where it is null. Takes two passes.",
  runDownMigration: "Run 0147_down, which drops delivery_slots.",
  waitAndWatch: "Advance 5 simulated minutes with no other change.",
};

export const PENDING = {
  repairNeeded: (n: string) => `New bad writes stopped. ${n} existing orders still need repair.`,
  nextPass: (min: number) => `The next pass runs in ${min} simulated minutes.`,
  noDecisionsLeft: "No decisions are left, so the next pass will not run.",
  stillWriting: "New bad writes are still adding rows this backfill does not cover.",
} as const;
export const CHECK_GROUP_NAME = { service: UI.groupService, data: UI.groupData, distractor: UI.groupOther } as const;

export const FALLBACK_NOTE: Record<string, string> = {
  disabled: "AI explanations are turned off. This text is generated by the simulation from its own facts.",
  rate_limited: "The AI explanation limit was reached. This text is generated by the simulation from its own facts.",
  timeout: "The AI model took too long. This text is generated by the simulation from its own facts.",
  model_error: "The AI model was unavailable. This text is generated by the simulation from its own facts.",
  invalid_output: "The AI model's answer failed validation against the simulation's facts. This text is generated by the simulation instead.",
};

// ---------- Quick Challenge ----------

export const QUICK = {
  headline: "Checkout is back. Can you close the incident?",
  context:
    "You\u2019re on call for a grocery delivery company. Checkout recovered after a rollback. Decide whether it\u2019s safe to close.",
  signalError: (rate: number, healthy: boolean) => `Checkout error rate: ${rate}% \u00b7 ${healthy ? "Healthy" : "Not healthy"}`,
  signalBookings: "Delivery bookings: Not verified",
  close: "Close incident",
  check: "Check bookings",
  fullLink: "Start the full simulation at minute 15",
  replay: "Replay from minute 15",
  replayNote: "Starts at minute 15 with the rollout at 25%.",
  shiftKicker: "End of shift",
  chartTitle: "Checkout error rate",
  chartLimit: "healthy below 1%",
  rollbackMarker: "Rollback",
  signalCheckout: "Checkout",
  bookingsLabel: "Delivery bookings",
  reconcileLabel: "Reconciliation",
  reconcileFail: "Fail",
  tryAgain: "Try again",
  checkedHeading: "Reconciliation failed.",
  checkedOutcome: "You found the loss. Keep the incident open.",
  closedOutcome: "The loss went undetected. Reconciliation would have caught it.",
  checkedKeepOpen: "Keep the incident open.",
  checkedWhy: (n: string) =>
    `Checkout was healthy when you checked. Reconciliation found ${n} lost bookings. Only the bookings check showed the problem.`,
  closedHeading: (rate: number, healthy: boolean) =>
    `Checkout was ${healthy ? "healthy" : "not healthy"} when you closed it (${rate}% error rate).`,
  closedLoss: (n: string) => `The debrief shows ${n} bookings were lost.`,
  /** Built only from the run's history: the migration id, the table and the minute come from its events. */
  cause: (c: { minute: number; migrationId: string | null; table: string | null }) =>
    `Cause: the down-migration${c.migrationId ? ` ${c.migrationId}` : ""} ran at minute ${c.minute}` +
    `${c.table ? ` and dropped ${c.table}` : ""}, which held the only copy of those bookings.`,
  closedMissed: (label: string) => `Missed check: reconciliation. \u201c${label}\u201d would have caught it.`,
  revealHeadline: (n: string) => `${n} bookings lost`,
  evidence: (detail: string) => `Reconciliation failed. ${detail}`,
  kickerChecked: "You checked bookings",
  kickerClosed: "You closed the incident",
  statusHealthy: "Healthy",
  statusMissing: "Missing",
  statusNotVerified: "Not verified",
  verdictLabel: "Simulation verdict",
  backToQuick: "Quick Challenge",
} as const;
