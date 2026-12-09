import { ACTION_LABEL } from "../strings";
import type { Explanation, ExplainFacts } from "./types";

const n = (x: number) => x.toLocaleString("en-US");

const WHY: Record<string, string> = {
  rollback: "Stops new orders from being written without slot_ref.",
  runBackfill: "Repairs the orders already missing slot_ref before anything is removed.",
  waitAndWatch: "Lets the error rate and the data checks settle before you decide.",
};

/** Template explanation built only from engine facts. Used whenever the model is unavailable or rejected. */
export function deterministicExplanation(f: ExplainFacts): Explanation {
  const path = f.timeline.map((t) => t.actionLabel).join(", then ");
  const o = f.final;
  const summary =
    `You chose: ${path || "no actions"}. At minute ${o.minute} the error rate was ${o.errorRate}% and p95 was ${o.p95Ms} ms. ` +
    `${n(o.missingSlotRefs)} orders were missing slot_ref. ` +
    (o.bookingsLost > 0 ? `${n(o.bookingsLost)} bookings were lost. ` : "No bookings were lost. ") +
    (o.creatingNewAffectedRows ? "New affected orders were still being created." : "No new affected orders were being created.");

  const dataLossDecision = f.dataLoss
    ? `${f.dataLoss.causedByLabel} at step ${f.dataLoss.atStep} caused the loss of ${n(f.dataLoss.bookingsLost)} bookings, because the rows were not repaired first.`
    : "No decision caused booking loss.";

  const first = f.checksThatWouldHaveCaught[0];
  const catchingCheck = first
    ? `${first.checks.map((c) => c.label).join(" or ")} would have caught it.`
    : "The checks you ran covered every open issue. No extra check was needed.";

  return {
    summary,
    dataLossDecision,
    catchingCheck,
    betterSequence: f.recommendedSequence.map((action) => ({
      action,
      why: WHY[action] ?? ACTION_LABEL[action],
    })),
  };
}
