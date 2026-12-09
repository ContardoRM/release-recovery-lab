import { ALL_ACTION_IDS, isActionId, verifySequence } from "./replay";
import type { Explanation, ExplainFacts } from "./types";

const LIMITS = { summary: 700, dataLossDecision: 400, catchingCheck: 400, why: 200, steps: 6 };
const KEYS = ["summary", "dataLossDecision", "catchingCheck", "betterSequence"];

export type ParseOutput = { ok: true; explanation: Explanation } | { ok: false; reason: string };

/** Removes identifiers whose digits are not metrics: versions, migration ids, flag names. */
function stripIdentifiers(text: string): string {
  return text
    .replace(/\bv?\d+\.\d+\.\d+\b/g, " ")
    .replace(/\b0147\w*/g, " ")
    .replace(/\bslot_v2\b/g, " ")
    .replace(/\bv\d+\b/g, " ");
}

function numbersIn(text: string): string[] {
  return (stripIdentifiers(text).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((t) => t.replace(/,/g, ""));
}

/** Numbers the model may repeat: every number present in the facts, plus step numbers 1 to 6. */
export function allowedNumbers(facts: ExplainFacts): Set<string> {
  const set = new Set(numbersIn(JSON.stringify(facts)));
  for (let i = 0; i <= 6; i++) set.add(String(i));
  return set;
}

function allText(e: Explanation): string {
  return [e.summary, e.dataLossDecision, e.catchingCheck, ...e.betterSequence.map((s) => s.why)].join("\n");
}

const DENIES_LOSS = /\b(no|zero|without any)\s+(data|booking)s?\s+(was\s+|were\s+)?loss|\bno bookings (were|was) lost|\bnothing was lost/i;
const CLAIMS_LOSS = /(?<!no |not |never |without )\b(bookings?|data)\s+(was|were)\s+lost|\bdata loss (occurred|happened)|\blost\s+[\d,]+\s+bookings/i;

export function parseModelOutput(text: string, facts: ExplainFacts): ParseOutput {
  const body = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return { ok: false, reason: "not_json" };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { ok: false, reason: "not_object" };
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).length !== KEYS.length || !KEYS.every((k) => k in r)) return { ok: false, reason: "wrong_keys" };

  const str = (v: unknown, max: number): string | null =>
    typeof v === "string" && v.trim().length > 0 && v.length <= max ? v.trim() : null;
  const summary = str(r.summary, LIMITS.summary);
  const dataLossDecision = str(r.dataLossDecision, LIMITS.dataLossDecision);
  const catchingCheck = str(r.catchingCheck, LIMITS.catchingCheck);
  if (!summary || !dataLossDecision || !catchingCheck) return { ok: false, reason: "bad_text_field" };

  if (!Array.isArray(r.betterSequence) || r.betterSequence.length < 1 || r.betterSequence.length > LIMITS.steps) {
    return { ok: false, reason: "bad_sequence_length" };
  }
  const betterSequence: Explanation["betterSequence"] = [];
  for (const item of r.betterSequence) {
    if (typeof item !== "object" || item === null) return { ok: false, reason: "bad_sequence_item" };
    const it = item as Record<string, unknown>;
    const why = str(it.why, LIMITS.why);
    if (!isActionId(it.action) || !why || Object.keys(it).length !== 2) return { ok: false, reason: "bad_sequence_item" };
    betterSequence.push({ action: it.action, why });
  }

  const explanation: Explanation = { summary, dataLossDecision, catchingCheck, betterSequence };

  // Guard 1: no invented metrics.
  const allowed = allowedNumbers(facts);
  const stray = numbersIn(allText(explanation)).filter((n) => !allowed.has(n));
  if (stray.length > 0) return { ok: false, reason: `invented_number:${stray[0]}` };

  // Guard 2: no contradiction of the engine's booking-loss outcome.
  const text2 = allText(explanation);
  if (facts.final.bookingsLost > 0 && DENIES_LOSS.test(text2)) return { ok: false, reason: "denies_booking_loss" };
  if (facts.final.bookingsLost === 0 && CLAIMS_LOSS.test(text2)) return { ok: false, reason: "claims_booking_loss" };
  if (facts.dataLoss) {
    // The engine's cause may be named by its label or its action id. Both are engine-provided.
    const d = explanation.dataLossDecision;
    const named = d.includes(facts.dataLoss.causedByLabel) || d.includes(facts.dataLoss.causedByAction);
    const otherActions = ALL_ACTION_IDS.filter((a) => a !== facts.dataLoss?.causedByAction && d.includes(a));
    if (!named || otherActions.length > 0) return { ok: false, reason: "wrong_loss_cause" };
  }

  // Guard 3: the proposed sequence must be legal and end clean when run through the engine.
  const seq = verifySequence(betterSequence.map((s) => s.action));
  if (!seq.ok) return { ok: false, reason: `sequence_${seq.error}` };

  return { ok: true, explanation };
}
