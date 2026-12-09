import { STRONGEST_PATH_TEXT, VERDICT_TEXT } from "../strings";
import { assessIssues, CHECKS, isCheckId, runCheck } from "./checks";
import { canDecideRecovery, getOutcomes } from "./engine";
import type { CheckId, RecoveryDecision, State, SubmitResult, Verdict } from "./types";

/**
 * Gate for the recovery decision (R13, AC10). The decision is accepted only when the player has
 * chosen at least one service-health check and at least one data-integrity check.
 */
export function submitRecovery(s: State, decision: RecoveryDecision, selected: string[]): SubmitResult {
  if (!canDecideRecovery(s)) return { ok: false, reason: "not_ready" };
  if (!selected.every(isCheckId)) return { ok: false, reason: "unknown_check" };
  const ids = [...new Set(selected)] as CheckId[];
  const groupOf = (id: CheckId) => CHECKS.find((c) => c.id === id)?.group;
  if (!ids.some((id) => groupOf(id) === "service")) return { ok: false, reason: "no_service_check" };
  if (!ids.some((id) => groupOf(id) === "data")) return { ok: false, reason: "no_data_check" };

  const issues = assessIssues(s, ids);
  const verdict = pickVerdict(s, decision, issues.length);
  const required = CHECKS.filter((c) => c.group !== "distractor").map((c) => c.id);

  return {
    ok: true,
    debrief: {
      verdict,
      decision,
      path: [...s.log],
      outcomes: getOutcomes(s),
      checksRun: ids.map((id) => runCheck(s, id)),
      checksNotRun: required.filter((id) => !ids.includes(id)),
      issues,
      missedIssues: issues.filter((i) => !i.detected).map((i) => i.id),
      timeline: s.events.map((e) => ({ ...e })),
      verdictText: VERDICT_TEXT[verdict],
      strongestPathText: STRONGEST_PATH_TEXT,
    },
  };
}

function pickVerdict(s: State, decision: RecoveryDecision, issueCount: number): Verdict {
  if (s.bookingsLost > 0) return "data_loss";
  switch (decision) {
    case "declare_recovered":
      return issueCount === 0 ? "recovered_verified" : "premature_recovery";
    case "keep_monitoring":
      return issueCount === 0 ? "monitoring_after_recovery" : "monitoring_with_open_issues";
    case "resume_rollout":
      return issueCount === 0 && s.dualWrite ? "resume_safe" : "resume_unsafe";
  }
}
