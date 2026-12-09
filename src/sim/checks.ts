import { CHECK_LABEL } from "../strings";
import { ACTIVE_ORDER_WINDOW, HEALTHY_ERROR_RATE_BELOW, HEALTHY_P95_MS_AT_MOST } from "./scenario";
import { isCreatingNewAffectedRows, isStable } from "./engine";
import type { CheckDef, CheckId, CheckResult, Issue, IssueId, State } from "./types";

export const CHECKS: CheckDef[] = [
  { id: "service.errorRate", group: "service" },
  { id: "service.p95", group: "service" },
  { id: "service.synthetic", group: "service" },
  { id: "data.nullCount", group: "data" },
  { id: "data.reconcile", group: "data" },
  { id: "data.sample", group: "data" },
  { id: "ops.cpu", group: "distractor" },
  { id: "ops.restartPods", group: "distractor" },
];

const n = (x: number) => x.toLocaleString("en-US");

export function isCheckId(id: string): id is CheckId {
  return CHECKS.some((c) => c.id === id);
}

export function runCheck(s: State, id: CheckId): CheckResult {
  const def = CHECKS.find((c) => c.id === id);
  if (!def) throw new Error(`Unknown check "${id}"`);
  const base = { id, group: def.group };
  const creating = isCreatingNewAffectedRows(s);

  switch (id) {
    case "service.errorRate": {
      const last = s.history.slice(-2);
      const okNow = s.errorRate < HEALTHY_ERROR_RATE_BELOW;
      const okTwo = last.length === 2 && last.every((p) => p.errorRate < HEALTHY_ERROR_RATE_BELOW);
      if (okTwo) return { ...base, status: "pass", detail: `Error rate ${s.errorRate}% and under 1% for the last 10 minutes.` };
      if (okNow) return { ...base, status: "warn", detail: `Error rate ${s.errorRate}%, but under 1% for only 5 minutes.` };
      return { ...base, status: "fail", detail: `Error rate ${s.errorRate}%, above the 1% target.` };
    }
    case "service.p95":
      return s.p95Ms <= HEALTHY_P95_MS_AT_MOST
        ? { ...base, status: "pass", detail: `p95 ${s.p95Ms} ms, within 10% of the 240 ms baseline.` }
        : { ...base, status: "fail", detail: `p95 ${s.p95Ms} ms, above ${HEALTHY_P95_MS_AT_MOST} ms.` };
    case "service.synthetic":
      return creating || s.missingSlotRefs > 0
        ? { ...base, status: "fail", detail: "Checkout for an order created by v2.41.x fails when read through slot_ref." }
        : { ...base, status: "pass", detail: "Synthetic checkout succeeds on every read path." };
    case "data.nullCount":
      if (creating) {
        return { ...base, status: "fail", detail: `${n(s.missingSlotRefs)} orders have slot_ref null and the count is still rising.` };
      }
      return s.missingSlotRefs > 0
        ? { ...base, status: "fail", detail: `${n(s.missingSlotRefs)} orders have slot_ref null. No new ones are appearing.` }
        : { ...base, status: "pass", detail: "0 orders have slot_ref null." };
    case "data.reconcile":
      return s.bookingsLost > 0
        ? { ...base, status: "fail", detail: `${n(s.bookingsLost)} orders have no matching booking.` }
        : { ...base, status: "pass", detail: "Every order has a matching booking." };
    case "data.sample": {
      if (s.bookingsLost > 0) {
        return { ...base, status: "fail", detail: "Sampled affected orders have no booking to read." };
      }
      const unreadable = s.missingSlotRefs > 0 ? Math.max(1, Math.round(50 * Math.min(1, s.missingSlotRefs / ACTIVE_ORDER_WINDOW))) : 0;
      return unreadable > 0
        ? { ...base, status: "fail", detail: `${unreadable} of 50 sampled orders cannot be read by the legacy path.` }
        : { ...base, status: "pass", detail: "All 50 sampled orders are readable." };
    }
    case "ops.cpu":
      return { ...base, status: "pass", detail: `CPU 41%. This does not show whether orders are intact.` };
    case "ops.restartPods":
      return { ...base, status: "warn", detail: "Pods restarted. The restart does not change what is stored in orders." };
  }
}

export function checkLabel(id: CheckId): string {
  return CHECK_LABEL[id];
}

// ---------- issues present in the simulated world, and which checks would reveal them ----------

export const ISSUE_REVEALED_BY: Record<IssueId, CheckId[]> = {
  service_degraded: ["service.errorRate", "service.p95"],
  new_rows_still_created: ["data.nullCount", "service.synthetic"],
  rows_missing_slot_ref: ["data.nullCount", "data.sample", "service.synthetic"],
  booking_loss: ["data.reconcile", "data.sample"],
};

export function presentIssues(s: State): IssueId[] {
  const out: IssueId[] = [];
  if (!isStable(s)) out.push("service_degraded");
  if (isCreatingNewAffectedRows(s)) out.push("new_rows_still_created");
  if (s.missingSlotRefs > 0) out.push("rows_missing_slot_ref");
  if (s.bookingsLost > 0) out.push("booking_loss");
  return out;
}

export function assessIssues(s: State, selected: CheckId[]): Issue[] {
  return presentIssues(s).map((id) => ({
    id,
    detected: ISSUE_REVEALED_BY[id].some((c) => selected.includes(c)),
  }));
}
