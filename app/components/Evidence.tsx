import { useId } from "react";
import { MIGRATION_NOTES, UI } from "../../src/strings";
import type { EvidenceId, State } from "../../src/sim";

const TABS: Array<{ id: EvidenceId; label: string }> = [
  { id: "migration_notes", label: UI.tabNotes },
  { id: "metrics", label: UI.tabMetrics },
];

interface Props {
  state: State;
  active: EvidenceId;
  onSelect: (id: EvidenceId) => void;
}

export function Evidence({ state, active, onSelect }: Props) {
  const uid = useId();
  const seen = (id: EvidenceId) => active === id || state.opened.includes(id);

  return (
    <section aria-labelledby="ev-h" className="pane">
      <h3 id="ev-h">{UI.evidenceHeading}</h3>
      <p className="muted">{UI.evidenceHintRoom}</p>

      <div role="tablist" aria-label="Evidence" className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`${uid}-tab-${t.id}`}
            aria-selected={active === t.id}
            aria-controls={`${uid}-panel-${t.id}`}
            tabIndex={active === t.id ? 0 : -1}
            onClick={() => onSelect(t.id)}
            onKeyDown={(e) => {
              const i = TABS.findIndex((x) => x.id === t.id);
              const next = e.key === "ArrowRight" ? TABS[(i + 1) % TABS.length] : e.key === "ArrowLeft" ? TABS[(i + TABS.length - 1) % TABS.length] : null;
              if (next) {
                e.preventDefault();
                onSelect(next.id);
                document.getElementById(`${uid}-tab-${next.id}`)?.focus();
              }
            }}
            data-testid={`tab-${t.id}`}
          >
            {t.label}{" "}
            <span className="chip" data-testid={`seen-${t.id}`}>
              {seen(t.id) ? UI.opened : UI.notOpened}
            </span>
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`${uid}-panel-${active}`} aria-labelledby={`${uid}-tab-${active}`} tabIndex={0} className="tabpanel">
        {active === "migration_notes" && (
          <pre className="notes" data-testid="migration-notes">{MIGRATION_NOTES}</pre>
        )}
        {active === "metrics" && (
          <table data-testid="metrics-table">
            <thead>
              <tr>
                <th scope="col">Minute</th>
                <th scope="col">Error rate</th>
                <th scope="col">p95 (ms)</th>
                <th scope="col">Orders missing slot_ref</th>
              </tr>
            </thead>
            <tbody>
              {state.history.map((p) => (
                <tr key={p.minute}>
                  <td>{p.minute}</td>
                  <td>{p.errorRate}%</td>
                  <td>{p.p95Ms}</td>
                  <td>{p.missingSlotRefs.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
