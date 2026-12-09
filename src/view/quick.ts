import { buildFacts, FIXTURES, replay } from "../explain";
import { rollbackMinuteOf } from "./model";
import { HEALTHY_ERROR_RATE_BELOW, HEALTHY_P95_MS_AT_MOST, runCheck } from "../sim";
import { CHECK_LABEL } from "../strings";

export interface QuickFacts {
  errorRate: number;
  p95Ms: number;
  healthy: boolean;
  verdict: string;
  bookingsLost: number;
  /** Engine text for the failed reconciliation, for example "1,840 orders have no matching booking." */
  reconcileDetail: string;
  reconcileFailed: boolean;
  missedCheckLabel: string;
  causeLabel: string;
  /** Error rate samples from the fixture run, oldest first. */
  errorHistory: number[];
  /** The same samples with their simulated minute. */
  errorSeries: Array<{ minute: number; value: number }>;
  /** Minute of the rollback event in the fixture run, or null when the run has none. */
  rollbackMinute: number | null;
  /**
   * What destroyed the bookings, when the run's history shows it: the first step where bookings were lost
   * must be the down-migration, and its migration event supplies the id and the table. Null otherwise.
   */
  lossCause: { minute: number; migrationId: string | null; table: string | null } | null;
  /** Simulated minute at the end of the fixture run. */
  minute: number;
}

/**
 * Metrics and outcomes for the Quick Challenge come from the existing engine fixture
 * (rollback, down-migration, wait). No network. Nothing here is typed by hand.
 */
export function quickChallengeFacts(): QuickFacts {
  const r = replay(FIXTURES.data_loss_healthy_checkout.request);
  if (!r.ok) throw new Error(`fixture failed: ${r.error}`);
  const facts = buildFacts(r.debrief, r.states, r.final);
  const reconcile = runCheck(r.final, "data.reconcile");
  const loss = facts.dataLoss;
  const cause =
    loss && loss.causedByAction === "runDownMigration"
      ? (() => {
          const ev = r.final.events.find((e) => e.kind === "migration" && e.minute === loss.atMinute);
          return {
            minute: loss.atMinute,
            migrationId: ev?.text.match(/\b(\d{4}\w*_down)\b/)?.[1] ?? null,
            table: ev?.text.match(/Table (\w+) dropped/)?.[1] ?? null,
          };
        })()
      : null;
  return {
    errorRate: facts.final.errorRate,
    p95Ms: facts.final.p95Ms,
    healthy: facts.final.errorRate < HEALTHY_ERROR_RATE_BELOW && facts.final.p95Ms <= HEALTHY_P95_MS_AT_MOST,
    verdict: facts.verdict,
    bookingsLost: facts.final.bookingsLost,
    reconcileDetail: reconcile.detail,
    reconcileFailed: reconcile.status === "fail",
    missedCheckLabel: CHECK_LABEL["data.reconcile"],
    causeLabel: facts.dataLoss?.causedByLabel ?? "",
    errorHistory: r.final.history.map((h) => h.errorRate),
    errorSeries: r.final.history.map((h) => ({ minute: h.minute, value: h.errorRate })),
    rollbackMinute: rollbackMinuteOf(r.final.events),
    lossCause: cause,
    minute: r.final.minute,
  };
}
