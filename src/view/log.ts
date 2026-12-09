import { ACTION_LABEL } from "../strings";
import type { EventKind, State } from "../sim";
export type LogKind = EventKind | "action" | "delta";
export interface LogEntry {
  id: string;
  minute: number;
  kind: LogKind;
  text: string;
  /** True for the rows written by the most recent action. */
  latest: boolean;
}
const SEED_SAMPLES = 4; // history entries that exist before the player acts
const fmt = (n: number) => n.toLocaleString("en-US");
const change = (a: number, b: number, f: (n: number) => string) => (a === b ? `${f(b)} (no change)` : `${f(a)} \u2192 ${f(b)}`);
/**
 * The event log, newest first. Every row is read from the engine: seed and step events from `events`,
 * the operator action from `log`, and the "what changed" row from two consecutive `history` samples.
 * Nothing is generated here, and no wall-clock time is used.
 */
export function logEntries(s: State): LogEntry[] {
  const seeds = s.events.filter((e) => e.minute < s.history[SEED_SAMPLES - 1]!.minute);
  const blocks: LogEntry[][] = [];
  const lastStep = s.log.length - 1;
  // Events of the seed window are single-row blocks, then one block per player action.
  s.events.forEach((e, i) => {
    if (seeds.includes(e)) blocks.push([{ id: `seed-${i}`, minute: e.minute, kind: e.kind, text: e.text, latest: false }]);
  });
  s.log.forEach((action, i) => {
    const cur = s.history[SEED_SAMPLES + i];
    const prev = s.history[SEED_SAMPLES + i - 1];
    if (!cur || !prev) return;
    const rows: LogEntry[] = [
      { id: `a-${i}`, minute: cur.minute, kind: "action", text: `${ACTION_LABEL[action]} (simulated, +5 min)`, latest: i === lastStep },
    ];
    s.events.forEach((e, j) => {
      if (!seeds.includes(e) && e.minute === cur.minute) rows.push({ id: `e-${i}-${j}`, minute: e.minute, kind: e.kind, text: e.text, latest: i === lastStep });
    });
    rows.push({
      id: `d-${i}`,
      minute: cur.minute,
      kind: "delta",
      text:
        `errors ${change(prev.errorRate, cur.errorRate, (n) => `${n}%`)} \u00b7 ` +
        `p95 ${change(prev.p95Ms, cur.p95Ms, (n) => `${n} ms`)} \u00b7 ` +
        `missing slot_ref ${change(prev.missingSlotRefs, cur.missingSlotRefs, fmt)}`,
      latest: i === lastStep,
    });
    blocks.push(rows);
  });
  return blocks.reverse().flat();
}
