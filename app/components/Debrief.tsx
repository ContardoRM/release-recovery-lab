import { useEffect, useRef } from "react";
import { ACTION_LABEL, CHECK_LABEL, ISSUE_TEXT, UI, verdictTitle } from "../../src/strings";
import { HEALTHY_ERROR_RATE_BELOW, HEALTHY_P95_MS_AT_MOST, type Debrief as DebriefData } from "../../src/sim";
import type { ExplainResponse } from "../../src/explain/types";
import { sourceLabel } from "../../src/view/model";
import type { ExplainState } from "./Game";

const fmt = (n: number) => n.toLocaleString("en-US");
const STATUS_WORD = { pass: "Pass", warn: "Warning", fail: "Fail" } as const;
const STATUS_MARK = { pass: "\u2713", warn: "!", fail: "\u2717" } as const;

interface Props {
  debrief: DebriefData;
  explain: ExplainState;
  onExplain: () => void;
  onRestart: () => void;
}

export function Debrief({ debrief: d, explain, onExplain, onRestart }: Props) {
  const o = d.outcomes;
  const healthy = o.errorRate < HEALTHY_ERROR_RATE_BELOW && o.p95Ms <= HEALTHY_P95_MS_AT_MOST;
  const verdictRef = useRef<HTMLDivElement>(null);
  // Submitting the checks mounts this view. The verdict is the first thing read.
  useEffect(() => {
    verdictRef.current?.focus();
  }, []);
  const rec = d.checksRun.find((c) => c.id === "data.reconcile");
  const recText = rec ? STATUS_WORD[rec.status] : UI.sumNotRun;
  const recTone = rec ? (rec.status === "pass" ? "ok" : "bad") : "unknown";
  return (
    <section aria-labelledby="deb-h" className="pane" data-testid="debrief">
      <h3 id="deb-h">{UI.debriefHeading}</h3>
      <div
        ref={verdictRef}
        tabIndex={-1}
        className={`verdict ${d.verdict === "recovered_verified" ? "good" : "bad"}`}
        data-testid="verdict-block"
      >
        <p className="small">{UI.verdictLabel}</p>
        <p className="big" data-testid="verdict" data-verdict={d.verdict}>{verdictTitle(d.verdict)}</p>
        <p data-testid="verdict-text">{d.verdictText}</p>
      </div>
      <ul className="sum" data-testid="debrief-summary" aria-label="Result at a glance">
        <li data-status={healthy ? "ok" : "bad"} data-testid="sum-checkout">
          <span className="k">{UI.sumCheckout}</span> <span className="v">{o.errorRate}% &middot; {healthy ? "Healthy" : "Not healthy"}</span>
        </li>
        <li data-status={recTone} data-testid="sum-reconcile">
          <span className="k">{UI.sumReconcile}</span> <span className="v">{recText}</span>
        </li>
        <li data-status={o.bookingsLost > 0 ? "bad" : "ok"} data-testid="sum-lost">
          <span className="v">{UI.sumLost(fmt(o.bookingsLost))}</span>
        </li>
      </ul>
      <div className="explain">
        <button className="btn primary" onClick={onExplain} disabled={explain.status === "loading"} data-testid="explain-button">
          {explain.status === "loading" ? UI.explaining : UI.explainButton}
        </button>
        <div aria-live="polite" data-testid="explain-region">
          {explain.status === "error" && <p role="alert">{UI.explainError}</p>}
          {explain.status === "done" && <ExplainResult res={explain.res} />}
        </div>
      </div>
      <details className="fold">
        <summary>{UI.detailsOutcomes}</summary>
        <dl className="outcomes" data-testid="outcomes">
          <div>
            <dt>{UI.outError}</dt>
            <dd data-testid="outcome-error-rate">
              {o.errorRate}% ({healthy ? UI.healthy : UI.notHealthy})
            </dd>
          </div>
          <div>
            <dt>{UI.outP95}</dt>
            <dd data-testid="outcome-p95">{o.p95Ms} ms</dd>
          </div>
          <div>
            <dt>{UI.outRollout}</dt>
            <dd data-testid="outcome-rollout">
              {o.rolloutStatus === "rolled_back"
                ? "Rolled back to v2.40.3. No pods on v2.41.x."
                : `${o.rolloutStatus}, ${o.rolloutStage}% of pods on ${o.newPodsVersion}`}
            </dd>
          </div>
          <div>
            <dt>{UI.outNewRows}</dt>
            <dd data-testid="outcome-new-rows">{o.creatingNewAffectedRows ? UI.yes : UI.no}</dd>
          </div>
          <div>
            <dt>{UI.outMissing}</dt>
            <dd data-testid="outcome-missing">{fmt(o.missingSlotRefs)}</dd>
          </div>
          <div>
            <dt>{UI.outEver}</dt>
            <dd data-testid="outcome-ever">{fmt(o.affectedOrdersEver)}</dd>
          </div>
          <div className={o.bookingsLost > 0 ? "lost" : ""}>
            <dt>{UI.outLost}</dt>
            <dd data-testid="outcome-bookings-lost">{fmt(o.bookingsLost)}</dd>
          </div>
        </dl>
      </details>
      <details className="fold">
        <summary>{UI.detailsChecks}</summary>
        <h4>{UI.checksHeading}</h4>
        <ul className="results" data-testid="check-results">
          {d.checksRun.map((c) => (
            <li key={c.id} data-testid={`result-${c.id}`}>
              <strong>
                <span aria-hidden="true">{STATUS_MARK[c.status]}</span> {STATUS_WORD[c.status]}
              </strong>{" "}
              {CHECK_LABEL[c.id]}. {c.detail}
            </li>
          ))}
        </ul>
        {d.checksNotRun.length > 0 && (
          <p className="small" data-testid="not-run">
            {UI.notRunHeading}: {d.checksNotRun.map((id) => CHECK_LABEL[id]).join("; ")}.
          </p>
        )}
        <h4>{UI.issuesHeading}</h4>
        {d.issues.length === 0 ? (
          <p data-testid="issues">{UI.noIssues}</p>
        ) : (
          <ul data-testid="issues">
            {d.issues.map((i) => (
              <li key={i.id}>
                {ISSUE_TEXT[i.id]} <span className="chip">{i.detected ? UI.detected : UI.missed}</span>
              </li>
            ))}
          </ul>
        )}
      </details>
      <details className="fold">
        <summary>{UI.detailsHistory}</summary>
        <h4>{UI.timelineHeading}</h4>
        <ol data-testid="path">
          {d.path.map((a, i) => (
            <li key={i}>{ACTION_LABEL[a]}</li>
          ))}
        </ol>
        <h4>{UI.strongestHeading}</h4>
        <p>{d.strongestPathText}</p>
      </details>
      <p>
        <button className="btn" onClick={onRestart} data-testid="play-again">
          {UI.playAgain}
        </button>
      </p>
    </section>
  );
}
function ExplainResult({ res }: { res: ExplainResponse }) {
  const label = sourceLabel(res);
  const e = res.explanation;
  return (
    <section aria-labelledby="exp-h" className="explain-result" data-testid="explain-result" data-source={res.source}>
      <h4 id="exp-h" data-testid="explain-source">{label.heading}</h4>
      <p className="small" data-testid="explain-note">{label.note}</p>
      <p className="small">The verdict above is computed by the simulation. This text does not change it.</p>
      <h4>{UI.explainSummary}</h4>
      <p>{e.summary}</p>
      <h4>{UI.explainLoss}</h4>
      <p>{e.dataLossDecision}</p>
      <h4>{UI.explainCheck}</h4>
      <p>{e.catchingCheck}</p>
      <h4>{UI.explainSequence}</h4>
      <ol>
        {e.betterSequence.map((s, i) => (
          <li key={i}>
            <strong>{ACTION_LABEL[s.action]}</strong>: {s.why}
          </li>
        ))}
      </ol>
    </section>
  );
}
