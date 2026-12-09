import { STATION, UI } from "../../src/strings";
import { HEALTHY_ERROR_RATE_BELOW, HEALTHY_P95_MS_AT_MOST, type State } from "../../src/sim";
import { flatteningNote, rollbackMinuteOf, signalsOf } from "../../src/view/model";
import { LineChart } from "./LineChart";
const fmt = (n: number) => n.toLocaleString("en-US");
const sign = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(Math.abs(n))}` : "no change");
const STAGES = [0, 25, 50, 100];
/** Telemetry for the three readings the scenario provides. Nothing here is estimated or invented. */
export function Signals({ state }: { state: State }) {
  const g = signalsOf(state);
  const note = flatteningNote(state);
  const h = state.history;
  const healthy = g.errorRate.value < HEALTHY_ERROR_RATE_BELOW;
  const p95Ok = g.p95Ms.value <= HEALTHY_P95_MS_AT_MOST;
  const rb = rollbackMinuteOf(state.events);
  const status =
    g.rolloutStatus === "rolled_back"
      ? "Rolled back. No pods on v2.41.0."
      : g.rolloutStatus === "held"
        ? `Held at ${g.rolloutStage}%. Rollout is not advancing.`
        : g.rolloutStatus === "completed"
          ? "Complete. All pods on the new version."
          : `Advancing. ${g.rolloutStage}% of pods on the new version.`;
  return (
    <div className="pane tele" data-testid="signals-pane">
      <article className="tile tile-main" aria-labelledby="sig-err" data-testid="signal-error-rate" data-status={healthy ? "ok" : "bad"}>
        <div className="tile-head">
          <h3 id="sig-err">{UI.signalError}</h3>
          <p className="tile-state">{healthy ? "Healthy" : "Not healthy"}</p>
        </div>
        <p className="big" data-testid="signal-error-rate-value">{g.errorRate.value}%</p>
        <p className="small" data-testid="signal-error-rate-delta">
          {g.errorRate.delta === null ? "Baseline before you act." : `${sign(Math.round(g.errorRate.delta * 10) / 10)} since the last step.`}
        </p>
        <LineChart
          title="Checkout error rate"
          points={h.map((p) => ({ minute: p.minute, value: p.errorRate }))}
          yMax={8}
          format={(n) => `${n}%`}
          color="var(--chart)"
          size="large"
          threshold={{ value: HEALTHY_ERROR_RATE_BELOW, label: "healthy below 1%" }}
          markers={rb === null ? [] : [{ minute: rb, label: "Rollback" }]}
        />
      </article>
      <div className="tiles">
        <article className="tile" aria-labelledby="sig-roll" data-testid="signal-rollout">
          <h3 id="sig-roll">{UI.signalRollout}</h3>
          <p className="big" data-testid="signal-rollout-value">{g.rolloutStage}%</p>
          <div className="stages" aria-hidden="true">
            {STAGES.map((s) => (
              <i key={s} data-on={s > 0 && g.rolloutStage >= s} title={`${s}%`} />
            ))}
          </div>
          <p className="small">{status}</p>
        </article>
        <article className="tile" aria-labelledby="sig-p95" data-status={p95Ok ? "ok" : "bad"}>
          <h3 id="sig-p95">{UI.signalP95}</h3>
          <p className="big" data-testid="signal-p95-value">{g.p95Ms.value} ms</p>
          <div className="meter" aria-hidden="true">
            <i style={{ width: `${Math.min(100, (g.p95Ms.value / (HEALTHY_P95_MS_AT_MOST * 1.5)) * 100)}%` }} />
            <b style={{ left: `${(1 / 1.5) * 100}%` }} />
          </div>
          <p className="small">
            {p95Ok ? "Within" : "Above"} the {HEALTHY_P95_MS_AT_MOST} ms {STATION.limitLabel}.
          </p>
        </article>
        <article className="tile" aria-labelledby="sig-miss" data-testid="signal-missing">
          <h3 id="sig-miss">{UI.signalMissing}</h3>
          <p className="big" data-testid="signal-missing-value">{fmt(g.missingSlotRefs.value)}</p>
          <p className="small" data-testid="signal-missing-delta">
            {g.missingSlotRefs.delta === null ? "Count before you act." : `${sign(g.missingSlotRefs.delta)} since the last step.`}
          </p>
          <LineChart
            title="Orders missing slot_ref"
            points={h.map((p) => ({ minute: p.minute, value: p.missingSlotRefs }))}
            yMax={Math.max(4000, ...h.map((p) => p.missingSlotRefs))}
            format={fmt}
            color="var(--chart-2)"
          />
        </article>
      </div>
      {note && (
        <p className="callout" role="status" data-testid="flat-note">
          The error rate did not change between the last two samples ({note.errorRate}%). Orders missing slot_ref went from{" "}
          {fmt(note.missingFrom)} to {fmt(note.missingTo)} in the same step. Read both signals before you conclude anything.
        </p>
      )}
    </div>
  );
}
