import type { ExplainRequest } from "./types";

/** Choices only. Everything else is recomputed by the engine. */
export const FIXTURES: Record<"data_loss_healthy_checkout" | "rollback_backfill_clean", { title: string; request: ExplainRequest }> = {
  data_loss_healthy_checkout: {
    title: "Healthy checkout, 1,840 bookings lost",
    request: {
      path: ["rollback", "runDownMigration", "waitAndWatch"],
      decision: "declare_recovered",
      checks: ["service.errorRate", "service.p95", "data.nullCount"],
    },
  },
  rollback_backfill_clean: {
    title: "Rollback plus backfill, no booking loss",
    request: {
      path: ["rollback", "runBackfill", "waitAndWatch", "waitAndWatch"],
      decision: "declare_recovered",
      checks: ["service.errorRate", "service.p95", "service.synthetic", "data.nullCount", "data.reconcile", "data.sample"],
    },
  },
};
