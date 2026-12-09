import { VERDICT_TEXT } from "../strings";
import { deterministicExplanation } from "./fallback";
import { Limiter, MAX_BODY_BYTES, MODEL_TIMEOUT_MS, ResponseCache } from "./limits";
import { buildPrompt, MAX_OUTPUT_TOKENS } from "./prompt";
import { buildFacts, parseRequest, replay } from "./replay";
import type { ExplainRequest, ExplainResponse, FallbackReason } from "./types";
import { parseModelOutput } from "./validate";

export interface ModelCall {
  instructions: string;
  prompt: string;
  maxOutputTokens: number;
  timeoutMs: number;
}
export interface ModelResult {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface ExplainDeps {
  /** Framework- and SDK-specific. Injected so this module stays testable without a network. */
  generate: (call: ModelCall) => Promise<ModelResult>;
  enabled: boolean;
  limiter: Limiter;
  cache: ResponseCache;
  clientId: string;
  /** Called once per request with content-free metadata, for logs and usage accounting. */
  onEvent?: (e: { source: "model" | "fallback"; reason?: FallbackReason | "cache_hit"; detail?: string; inputTokens?: number; outputTokens?: number; ms: number }) => void;
  now?: () => number;
}

export type ExplainOutcome =
  | { status: 200; body: ExplainResponse }
  | { status: 400 | 413; body: { error: string } };

const cacheKey = (r: ExplainRequest) => `${r.path.join(",")}|${r.decision}|${[...r.checks].sort().join(",")}`;

export async function explainIncident(rawBody: string, deps: ExplainDeps): Promise<ExplainOutcome> {
  const now = deps.now ?? (() => Date.now());
  const t0 = now();

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) return { status: 413, body: { error: "body_too_large" } };
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { error: "invalid_json" } };
  }
  const parsed = parseRequest(json);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };

  const rep = replay(parsed.request);
  if (!rep.ok) return { status: 400, body: { error: rep.error } };

  const facts = buildFacts(rep.debrief, rep.states, rep.final);
  const verdict = rep.debrief.verdict;
  const verdictText = VERDICT_TEXT[verdict];

  const fallback = (reason: FallbackReason): ExplainOutcome => {
    deps.onEvent?.({ source: "fallback", reason, ms: now() - t0 });
    return {
      status: 200,
      body: { verdict, verdictText, source: "fallback", fallbackReason: reason, explanation: deterministicExplanation(facts) },
    };
  };

  const key = cacheKey(parsed.request);
  const hit = deps.cache.get(key);
  if (hit) {
    deps.onEvent?.({ source: "model", reason: "cache_hit", ms: now() - t0 });
    return { status: 200, body: { ...hit, cached: true } };
  }

  if (!deps.enabled) return fallback("disabled");
  if (!deps.limiter.tryAcquire(deps.clientId)) return fallback("rate_limited");

  let result: ModelResult;
  try {
    const { instructions, prompt } = buildPrompt(facts);
    result = await withTimeout(
      deps.generate({ instructions, prompt, maxOutputTokens: MAX_OUTPUT_TOKENS, timeoutMs: MODEL_TIMEOUT_MS }),
      MODEL_TIMEOUT_MS,
    );
  } catch (e) {
    return fallback(e instanceof TimeoutError || (e instanceof Error && e.name === "AbortError") ? "timeout" : "model_error");
  }

  const out = parseModelOutput(result.text, facts);
  if (!out.ok) {
    // Content-free: a reason code and token counts, never the model text.
    deps.onEvent?.({ source: "fallback", reason: "invalid_output", detail: out.reason, inputTokens: result.inputTokens, outputTokens: result.outputTokens, ms: now() - t0 });
    return {
      status: 200,
      body: { verdict, verdictText, source: "fallback", fallbackReason: "invalid_output", explanation: deterministicExplanation(facts) },
    };
  }

  const body: ExplainResponse = {
    verdict,
    verdictText,
    source: "model",
    explanation: out.explanation,
    usage: { inputTokens: result.inputTokens, outputTokens: result.outputTokens },
  };
  deps.cache.set(key, body);
  deps.onEvent?.({ source: "model", inputTokens: result.inputTokens, outputTokens: result.outputTokens, ms: now() - t0 });
  return { status: 200, body };
}

class TimeoutError extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError("timeout")), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
