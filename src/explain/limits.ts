import type { ExplainResponse } from "./types";

export const MAX_BODY_BYTES = 1024;
export const MODEL_TIMEOUT_MS = 10_000;

export interface LimitConfig {
  perClientPerHour: number;
  globalPerDay: number;
}

export const DEFAULT_LIMITS: LimitConfig = { perClientPerHour: 5, globalPerDay: 200 };

const HOUR = 3_600_000;
const DAY = 86_400_000;
const MAX_TRACKED_CLIENTS = 1_000;

/**
 * Best-effort, in-memory limiter. Each server instance keeps its own counts, so this bounds one
 * instance only. It is a second line behind access control and a WAF rate rule, not a replacement.
 */
export class Limiter {
  private clients = new Map<string, number[]>();
  private global: number[] = [];

  constructor(
    private config: LimitConfig,
    private now: () => number,
  ) {}

  /** Records a model call if allowed. Call only when a model call is about to be made. */
  tryAcquire(clientId: string): boolean {
    const t = this.now();
    this.global = this.global.filter((x) => t - x < DAY);
    if (this.global.length >= this.config.globalPerDay) return false;

    const mine = (this.clients.get(clientId) ?? []).filter((x) => t - x < HOUR);
    if (mine.length >= this.config.perClientPerHour) {
      this.clients.set(clientId, mine);
      return false;
    }
    if (!this.clients.has(clientId) && this.clients.size >= MAX_TRACKED_CLIENTS) {
      // Refuse new clients rather than grow without bound.
      return false;
    }
    mine.push(t);
    this.clients.set(clientId, mine);
    this.global.push(t);
    return true;
  }
}

/** Small TTL cache keyed by the validated request. Same choices give the same facts, so no new model call. */
export class ResponseCache {
  private map = new Map<string, { at: number; value: ExplainResponse }>();

  constructor(
    private ttlMs: number,
    private max: number,
    private now: () => number,
  ) {}

  get(key: string): ExplainResponse | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (this.now() - hit.at > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: ExplainResponse): void {
    if (this.map.size >= this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    this.map.set(key, { at: this.now(), value });
  }
}
