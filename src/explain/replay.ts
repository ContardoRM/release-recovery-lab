import { ACTION_LABEL, CHECK_LABEL, ISSUE_TEXT } from "../strings";
import {
  availableActions,
  createInitialState,
  getOutcomes,
  isCheckId,
  ISSUE_REVEALED_BY,
  isCreatingNewAffectedRows,
  isStable,
  MAX_DECISIONS,
  presentIssues,
  step,
  submitRecovery,
  type ActionId,
  type CheckId,
  type Debrief,
  type RecoveryDecision,
  type State,
} from "../sim";
import type { ExplainFacts, ExplainRequest, TimelineEntry } from "./types";

export const ALL_ACTION_IDS: ActionId[] = [
  "pause",
  "resumeRollout",
  "rollback",
  "fixForward",
  "runBackfill",
  "runDownMigration",
  "waitAndWatch",
];
const DECISIONS: RecoveryDecision[] = ["declare_recovered", "keep_monitoring", "resume_rollout"];

export const isActionId = (x: unknown): x is ActionId => typeof x === "string" && (ALL_ACTION_IDS as string[]).includes(x);

export type ParseResult = { ok: true; request: ExplainRequest } | { ok: false; error: string };

/** Strict shape check. Unknown keys are ignored and never used. */
export function parseRequest(raw: unknown): ParseResult {
  if (typeof raw !== "object" || raw === null) return { ok: false, error: "body_not_object" };
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.path) || r.path.length > MAX_DECISIONS) return { ok: false, error: "bad_path" };
  if (!r.path.every(isActionId)) return { ok: false, error: "bad_action" };
  if (typeof r.decision !== "string" || !(DECISIONS as string[]).includes(r.decision)) {
    return { ok: false, error: "bad_decision" };
  }
  if (!Array.isArray(r.checks) || r.checks.length === 0 || r.checks.length > 8) return { ok: false, error: "bad_checks" };
  if (!r.checks.every((c) => typeof c === "string" && isCheckId(c))) return { ok: false, error: "bad_check" };
  return {
    ok: true,
    request: {
      path: r.path as ActionId[],
      decision: r.decision as RecoveryDecision,
      checks: [...new Set(r.checks as CheckId[])],
    },
  };
}

export type ReplayResult =
  | { ok: true; debrief: Debrief; states: State[]; final: State }
  | { ok: false; error: string };

/**
 * Re-runs the player's choices through the deterministic engine. The client's claims about
 * outcomes are never trusted: only the choices are used.
 */
export function replay(request: ExplainRequest): ReplayResult {
  let s = createInitialState();
  const states: State[] = [s];
  for (const action of request.path) {
    if (!availableActions(s).includes(action)) return { ok: false, error: `illegal_action:${action}` };
    s = step(s, action);
    states.push(s);
  }
  const r = submitRecovery(s, request.decision, request.checks);
  if (!r.ok) return { ok: false, error: `submit_rejected:${r.reason}` };
  return { ok: true, debrief: r.debrief, states, final: s };
}

/** Sequence the engine confirms ends with no open issue. Used as the deterministic recommendation. */
export const RECOMMENDED_SEQUENCE: ActionId[] = ["rollback", "runBackfill", "waitAndWatch", "waitAndWatch"];

export type SequenceCheck = { ok: true } | { ok: false; error: string };

/** True when the sequence is legal and ends with no open issue and no booking loss. */
export function verifySequence(seq: ActionId[]): SequenceCheck {
  if (seq.length === 0 || seq.length > MAX_DECISIONS) return { ok: false, error: "bad_length" };
  let s = createInitialState();
  for (const a of seq) {
    if (!availableActions(s).includes(a)) return { ok: false, error: `illegal_action:${a}` };
    s = step(s, a);
  }
  if (presentIssues(s).length > 0 || s.bookingsLost > 0 || !isStable(s)) return { ok: false, error: "not_clean" };
  return { ok: true };
}

export function buildFacts(debrief: Debrief, states: State[], final: State): ExplainFacts {
  const timeline: TimelineEntry[] = debrief.path.map((action, i) => {
    const after = states[i + 1] as State;
    return {
      step: i + 1,
      minute: after.minute,
      action,
      actionLabel: ACTION_LABEL[action],
      rolloutStatus: after.rollout.status,
      rolloutStage: after.rollout.stage,
      creatingNewAffectedRows: isCreatingNewAffectedRows(after),
      missingSlotRefs: after.missingSlotRefs,
      bookingsLost: after.bookingsLost,
      errorRate: after.errorRate,
      p95Ms: after.p95Ms,
    };
  });

  const o = getOutcomes(final);
  let dataLoss: ExplainFacts["dataLoss"] = null;
  const lossStep = timeline.find((t) => t.bookingsLost > 0);
  if (lossStep) {
    dataLoss = {
      causedByAction: lossStep.action,
      causedByLabel: ACTION_LABEL[lossStep.action],
      atStep: lossStep.step,
      atMinute: lossStep.minute,
      bookingsLost: lossStep.bookingsLost,
    };
  }

  const checksThatWouldHaveCaught = debrief.missedIssues.map((issue) => ({
    issue,
    checks: ISSUE_REVEALED_BY[issue].map((id) => ({ id, label: CHECK_LABEL[id] })),
  }));

  return {
    verdict: debrief.verdict,
    decision: debrief.decision,
    timeline,
    final: {
      minute: o.minute,
      errorRate: o.errorRate,
      p95Ms: o.p95Ms,
      missingSlotRefs: o.missingSlotRefs,
      affectedOrdersEver: o.affectedOrdersEver,
      bookingsLost: o.bookingsLost,
      creatingNewAffectedRows: o.creatingNewAffectedRows,
    },
    checksRun: debrief.checksRun.map((c) => ({ id: c.id, label: CHECK_LABEL[c.id], status: c.status, detail: c.detail })),
    issues: debrief.issues.map((i) => ({ id: i.id, text: ISSUE_TEXT[i.id], detected: i.detected })),
    dataLoss,
    checksThatWouldHaveCaught,
    recommendedSequence: RECOMMENDED_SEQUENCE,
    allowedActions: ALL_ACTION_IDS,
  };
}
