import { CHECK_GROUP_NAME, CHECK_LABEL, UI } from "../../src/strings";
import { CHECKS, type CheckGroup, type CheckId, type RecoveryDecision } from "../../src/sim";
const GROUPS: CheckGroup[] = ["service", "data", "distractor"];
const DECISIONS: RecoveryDecision[] = ["declare_recovered", "keep_monitoring", "resume_rollout"];
interface Props {
  ready: boolean;
  checks: CheckId[];
  decision: RecoveryDecision;
  tried: boolean;
  onToggle: (id: CheckId) => void;
  onDecision: (d: RecoveryDecision) => void;
  onSubmit: () => void;
}
export function Verify({ ready, checks, decision, tried, onToggle, onDecision, onSubmit }: Props) {
  const groupOf = (id: CheckId) => CHECKS.find((c) => c.id === id)?.group;
  const hasService = checks.some((c) => groupOf(c) === "service");
  const hasData = checks.some((c) => groupOf(c) === "data");
  return (
    <div className="pane" data-testid="verify">
      <p className="muted">{UI.verifyIntro}</p>
      {!ready && (
        <p className="callout" data-testid="verify-locked">{UI.verifyLocked}</p>
      )}
      {GROUPS.map((g) => (
        <fieldset key={g} data-group={g}>
          <legend>{CHECK_GROUP_NAME[g]}</legend>
          {CHECKS.filter((c) => c.group === g).map((c) => (
            <label key={c.id} className="check">
              <input type="checkbox" checked={checks.includes(c.id)} onChange={() => onToggle(c.id)} data-testid={`check-${c.id}`} />{" "}
              {CHECK_LABEL[c.id]}
            </label>
          ))}
        </fieldset>
      ))}
      <fieldset>
        <legend>{UI.decisionLegend}</legend>
        {DECISIONS.map((d) => (
          <label key={d} className="check">
            <input type="radio" name="decision" checked={decision === d} onChange={() => onDecision(d)} data-testid={`decision-${d}`} />{" "}
            {UI.decisionLabels[d]}
          </label>
        ))}
      </fieldset>
      {tried && (!hasService || !hasData) && (
        <p role="alert" className="error" data-testid="verify-error">
          {!hasService && <span>{UI.needService} </span>}
          {!hasData && <span>{UI.needData}</span>}
        </p>
      )}
      <button className="btn primary" data-testid="submit-recovery" disabled={!ready} onClick={onSubmit}>
        {UI.submit}
      </button>
    </div>
  );
}
