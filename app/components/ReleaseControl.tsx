import { ACTION_HINT, ACTION_LABEL, UI } from "../../src/strings";
import { pendingNote } from "../../src/view/pending";
import { availableActions, canDecideRecovery, isStable, type ActionId, type State } from "../../src/sim";
export const ENVIRONMENT = "production";
export function versionLine(s: State): string {
  if (s.rollout.status === "rolled_back") return "v2.40.3 on all pods";
  if (s.rollout.stage === 100) return `${s.newPodsVersion} on all pods`;
  return `v2.40.3 + ${s.newPodsVersion} on ${s.rollout.stage}% of pods`;
}
export function migrationLines(s: State): string[] {
  return [
    "0147_split_delivery_slots: applied",
    s.dualWrite ? "Writes: slot_ref and delivery_slots (hotfix)" : "Writes: delivery_slots only (flag slot_v2)",
    s.downMigrationRun
      ? "delivery_slots: dropped by 0147_down"
      : s.backfill.status === "running"
        ? "Backfill 0147b: running"
        : s.backfill.runsCompleted > 0
          ? "Backfill 0147b: finished"
          : "Backfill 0147b: not scheduled",
  ];
}
interface Props {
  state: State;
  locked: boolean;
  onAct: (a: ActionId) => void;
  onVerify: () => void;
}
export function ReleaseControl({ state, locked, onAct, onVerify }: Props) {
  const actions = locked ? [] : availableActions(state);
  const ready = canDecideRecovery(state);
  const pending = pendingNote(state);
  return (
    <div className="pane">
      {ready && !locked && (
        <div className="callout" role="status" data-testid="ready-banner">
          <p>{isStable(state) ? UI.stableBanner : UI.limitBanner}</p>
          <button className="btn primary" onClick={onVerify} data-testid="to-verify">
            {UI.toVerify}
          </button>
        </div>
      )}
      <dl className="facts" data-testid="release-facts">
        <div>
          <dt>{UI.envLabel}</dt>
          <dd data-testid="env">{ENVIRONMENT}</dd>
        </div>
        <div>
          <dt>{UI.versionLabel}</dt>
          <dd data-testid="active-version">{versionLine(state)}</dd>
        </div>
        <div className="wide">
          <dt>{UI.migrationLabel}</dt>
          <dd data-testid="migration-state">
            {migrationLines(state).map((l) => (
              <span key={l} className="line">{l}</span>
            ))}
          </dd>
        </div>
      </dl>
      <div aria-live="polite" className="outcome" data-testid="outcome" id="outcome-region" tabIndex={-1}>
        <h3>{UI.outcomeHeading}</h3>
        {pending && (
          <p className="pending" data-testid="pending-note" data-kind={pending.kind}>
            <strong>{pending.text}</strong>
          </p>
        )}
        {state.lastOutcome.length === 0 ? (
          <p className="muted">{UI.noOutcomeYet}</p>
        ) : (
          <ul>
            {state.lastOutcome.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
      </div>
      <h3>{UI.actionsHeading}</h3>
      <p className="muted">
        {UI.actionsNote} <strong data-testid="decisions-left">{UI.decisionsLeft(state.decisionsLeft)}.</strong>
      </p>
      {actions.length > 0 && (
        <ul className="actions">
          {actions.map((a) => (
            <li key={a}>
              <button className="btn" onClick={() => onAct(a)} data-testid={`action-${a}`}>
                {ACTION_LABEL[a]} <span className="chip">{UI.simulatedTag}</span>
              </button>
              <span className="small">{ACTION_HINT[a]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
