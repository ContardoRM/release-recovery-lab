import { STATION } from "../../src/strings";
import type { State } from "../../src/sim";
import { logEntries } from "../../src/view/log";
import { useWide } from "./useWide";
const KIND_LABEL: Record<string, string> = {
  rollout: "ROLLOUT",
  migration: "MIGRATION",
  flag: "FLAG",
  alert: "ALERT",
  hotfix: "HOTFIX",
  backfill: "BACKFILL",
  operator: "OPERATOR",
  action: "ACTION",
  delta: "CHANGED",
};
/** Event log in simulated time, read from the engine's events, action path and metric history. */
export function EventLog({ state }: { state: State }) {
  const rows = logEntries(state);
  const wide = useWide();
  return (
    <section className="log" aria-labelledby="log-h" data-testid="log-panel">
      <header className="monitor-bar">
        <span className="monitor-n" aria-hidden="true">&middot;</span>
        <h2 id="log-h" className="monitor-title" tabIndex={-1}>{STATION.logHeading}</h2>
        <span className="monitor-role" data-role="log">LOG</span>
      </header>
      <div className="monitor-body" tabIndex={wide ? 0 : undefined}>
        <p className="small log-note">{STATION.logNote}</p>
        <div className="log-cols" aria-hidden="true">
          <span>{STATION.logCols.t}</span>
          <span>{STATION.logCols.kind}</span>
          <span>{STATION.logCols.what}</span>
        </div>
        <ol className="events" data-testid="events-list">
          {rows.map((r) => (
            <li key={r.id} data-kind={r.kind} data-latest={r.latest} data-testid="log-row">
              <span className="log-t">min {r.minute}</span>
              <span className="log-kind">{KIND_LABEL[r.kind] ?? r.kind}</span>
              <span className="log-what">
                {r.text}
                {r.latest && r.kind === "action" && <span className="log-new"> {STATION.logNew}</span>}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
