import type { ActionId, CheckId, IssueId, RecoveryDecision, Verdict } from "../sim/types";

/** What the client may send. Everything else in a debrief is recomputed on the server. */
export interface ExplainRequest {
  path: ActionId[];
  decision: RecoveryDecision;
  checks: CheckId[];
}

export interface TimelineEntry {
  step: number;
  minute: number;
  action: ActionId;
  actionLabel: string;
  rolloutStatus: string;
  rolloutStage: number;
  creatingNewAffectedRows: boolean;
  missingSlotRefs: number;
  bookingsLost: number;
  errorRate: number;
  p95Ms: number;
}

/** Engine-computed facts. This is the only data the model sees. */
export interface ExplainFacts {
  verdict: Verdict;
  decision: RecoveryDecision;
  timeline: TimelineEntry[];
  final: {
    minute: number;
    errorRate: number;
    p95Ms: number;
    missingSlotRefs: number;
    affectedOrdersEver: number;
    bookingsLost: number;
    creatingNewAffectedRows: boolean;
  };
  checksRun: Array<{ id: CheckId; label: string; status: string; detail: string }>;
  issues: Array<{ id: IssueId; text: string; detected: boolean }>;
  /** Present only when bookings were lost. Computed by the engine, not inferred by the model. */
  dataLoss: null | {
    causedByAction: ActionId;
    causedByLabel: string;
    atStep: number;
    atMinute: number;
    bookingsLost: number;
  };
  /** Checks that would have exposed each present issue that no selected check exposed. */
  checksThatWouldHaveCaught: Array<{ issue: IssueId; checks: Array<{ id: CheckId; label: string }> }>;
  /** Engine-verified sequence that ends with no open issues. */
  recommendedSequence: ActionId[];
  allowedActions: ActionId[];
}

export interface Explanation {
  summary: string;
  dataLossDecision: string;
  catchingCheck: string;
  betterSequence: Array<{ action: ActionId; why: string }>;
}

export type ExplainSource = "model" | "fallback";
export type FallbackReason =
  | "disabled"
  | "rate_limited"
  | "timeout"
  | "model_error"
  | "invalid_output";

export interface ExplainResponse {
  /** Always engine-computed. The model cannot change it. */
  verdict: Verdict;
  verdictText: string;
  source: ExplainSource;
  fallbackReason?: FallbackReason;
  explanation: Explanation;
  usage?: { inputTokens?: number; outputTokens?: number };
  cached?: boolean;
}
