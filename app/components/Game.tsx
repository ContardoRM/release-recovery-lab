"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BRIEFING, QUICK, SIMULATION_BANNER, STATION, UI } from "../../src/strings";
import {
  availableActions,
  canDecideRecovery,
  createInitialState,
  isStable,
  markEvidenceOpened,
  step,
  submitRecovery,
  type ActionId,
  type CheckId,
  type Debrief as DebriefData,
  type EvidenceId,
  type RecoveryDecision,
  type State,
} from "../../src/sim";
import type { ExplainResponse } from "../../src/explain/types";
import { roomPaletteItems } from "../../src/view/palette";
import { Debrief } from "./Debrief";
import { Evidence } from "./Evidence";
import { EventLog } from "./EventLog";
import { Monitor, type MonitorId } from "./Monitor";
import { Palette } from "./Palette";
import { ReleaseControl } from "./ReleaseControl";
import { Signals } from "./Signals";
import { StatusBar, type Tone } from "./StatusBar";
import { Verify } from "./Verify";
export type ExplainState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; res: ExplainResponse }
  | { status: "error" };
interface Submission {
  decision: RecoveryDecision;
  checks: CheckId[];
  debrief: DebriefData;
}
const fmt = (n: number) => n.toLocaleString("en-US");
const MONITORS: Array<{ id: MonitorId; role: string; title: string }> = [
  { id: "signals", role: UI.roleLook, title: UI.monitorSignals },
  { id: "control", role: UI.roleAct, title: UI.monitorControl },
  { id: "verify", role: UI.roleVerify, title: UI.monitorVerify },
];
export function Game() {
  // All panes read this one state. Switching panes only changes `focus`.
  const router = useRouter();
  const [state, setState] = useState<State>(() => createInitialState());
  const [focus, setFocus] = useState<MonitorId>("signals");
  const [tab, setTab] = useState<EvidenceId>("metrics");
  const [checks, setChecks] = useState<CheckId[]>([]);
  const [decision, setDecision] = useState<RecoveryDecision>("declare_recovered");
  const [tried, setTried] = useState(false);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [explain, setExplain] = useState<ExplainState>({ status: "idle" });
  // Element that takes focus after the next render (set when the player opens a pane on purpose).
  const focusAfter = useRef<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const ready = canDecideRecovery(state);
  const stable = isStable(state);
  function show(id: MonitorId, moveFocus = false) {
    if (moveFocus) {
      focusAfter.current = `mon-${id}-h`;
      setFocusTick((t) => t + 1);
    }
    setFocus(id);
    if (id === "control") setState((s) => markEvidenceOpened(s, "events"));
  }
  function showLog() {
    focusAfter.current = "log-h";
    setFocusTick((t) => t + 1);
    setFocus("signals");
  }
  function selectTab(id: EvidenceId) {
    setTab(id);
    setState((s) => markEvidenceOpened(s, id));
  }
  function act(a: ActionId) {
    setState((s) => step(s, a));
  }
  function toggle(id: CheckId) {
    setChecks((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }
  function submit() {
    setTried(true);
    const r = submitRecovery(state, decision, checks);
    if (!r.ok) return;
    setSubmission({ decision, checks, debrief: r.debrief });
    setFocus("verify");
    setExplain({ status: "idle" });
  }
  async function requestExplain() {
    if (!submission) return;
    setExplain({ status: "loading" });
    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // Only the player's choices are sent. The server replays them and recomputes every fact.
        body: JSON.stringify({ path: submission.debrief.path, decision: submission.decision, checks: submission.checks }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setExplain({ status: "done", res: (await res.json()) as ExplainResponse });
    } catch {
      setExplain({ status: "error" });
    }
  }
  function restart() {
    setState(createInitialState());
    setFocus("signals");
    setTab("metrics");
    setChecks([]);
    setDecision("declare_recovered");
    setTried(false);
    setSubmission(null);
    setExplain({ status: "idle" });
  }
  useEffect(() => {
    const id = focusAfter.current;
    if (!id) return;
    focusAfter.current = null;
    document.getElementById(id)?.focus();
  }, [focus, focusTick]);
  // After an action the clicked button may disappear, so keyboard focus moves to the result.
  const acted = state.log.length;
  useEffect(() => {
    if (acted > 0) document.getElementById("outcome-region")?.focus();
  }, [acted]);
  // The palette runs these same handlers, and only offers what the buttons offer.
  function runPalette(id: string) {
    if (id === "nav:signals") show("signals", true);
    else if (id === "nav:control") show("control", true);
    else if (id === "nav:verify") show("verify", true);
    else if (id === "nav:log") showLog();
    else if (id === "go:quick") router.push("/");
    else if (id === "open-verification") {
      if (ready && !submission) show("verify", true);
    } else if (id === "explain") void requestExplain();
    else if (id === "restart") restart();
    else if (id.startsWith("act:")) {
      const a = id.slice(4) as ActionId;
      if (!submission && availableActions(state).includes(a)) act(a);
    }
  }
  const status = submission ? UI.statusDebrief : stable ? UI.statusHealthyUnverified : UI.statusDegraded;
  const tone: Tone = submission ? "done" : stable ? "unknown" : "bad";
  const next = submission ? UI.nextDebrief : ready ? UI.nextVerify : state.log.length === 0 ? UI.nextLook : UI.nextAct;
  const nextMonitor: MonitorId = submission ? "verify" : ready ? "verify" : state.log.length === 0 ? "signals" : "control";
  const badge: Record<MonitorId, string> = {
    signals: `${state.errorRate}% errors`,
    control: submission ? "closed" : `${state.decisionsLeft} left`,
    verify: submission ? "verdict" : ready ? "ready" : "locked",
  };
  // On a wide screen the side column holds Release Control, and Verify takes its place when opened.
  const side: "control" | "verify" = focus === "verify" ? "verify" : "control";
  return (
    <main className="room station" data-focus={focus} data-side={side}>
      <StatusBar
        title={<h1 className="sb-title">{UI.title}</h1>}
        state={status}
        tone={tone}
        minute={state.minute}
        extra={
          <p className="sb-extra">
            errors <strong data-testid="status-errors">{state.errorRate}%</strong>
            <span aria-hidden="true"> &middot; </span>missing <strong data-testid="status-missing">{fmt(state.missingSlotRefs)}</strong>
            <span aria-hidden="true"> &middot; </span>
            <span data-testid="status-decisions">{UI.decisionsLeft(state.decisionsLeft)}</span>
          </p>
        }
        palette={<Palette items={roomPaletteItems({ state, submitted: submission !== null })} onRun={runPalette} />}
      />
      <div className="room-meta">
        <p className="room-next" data-testid="next-step" data-next={nextMonitor}>{next}</p>
        <p className="banner" role="note">{SIMULATION_BANNER}</p>
        <details className="room-brief">
          <summary>{UI.briefingHeading}</summary>
          <p>{BRIEFING}</p>
        </details>
        <Link href="/" className="back-link" data-testid="back-to-quick">{QUICK.backToQuick}</Link>
      </div>
      <div className="stations">
        <Monitor id="signals" index={1} role={UI.roleLook} title={UI.monitorSignals} expanded={focus === "signals"}>
          <Signals state={state} />
          <Evidence state={state} active={tab} onSelect={selectTab} />
        </Monitor>
        <div className="log-slot" data-visible={focus === "signals"}>
          <EventLog state={state} />
        </div>
        <div className="side">
          <div className="side-tabs" data-testid="side-tabs">
            {MONITORS.filter((m) => m.id !== "signals").map((m, i) => (
              <button
                key={m.id}
                type="button"
                className="side-tab"
                aria-current={side === m.id ? "true" : undefined}
                onClick={() => show(m.id, true)}
                data-testid={`expand-${m.id}`}
              >
                <span className="monitor-n" aria-hidden="true">{i + 2}</span> {m.title} <span className="side-badge">{badge[m.id]}</span>
              </button>
            ))}
          </div>
          <Monitor id="control" index={2} role={UI.roleAct} title={UI.monitorControl} expanded={focus === "control"}>
            <ReleaseControl state={state} locked={submission !== null} onAct={act} onVerify={() => show("verify", true)} />
          </Monitor>
          <Monitor id="verify" index={3} role={UI.roleVerify} title={UI.monitorVerify} expanded={focus === "verify"}>
            {submission ? (
              <Debrief debrief={submission.debrief} explain={explain} onExplain={requestExplain} onRestart={restart} />
            ) : (
              <Verify ready={ready} checks={checks} decision={decision} tried={tried} onToggle={toggle} onDecision={setDecision} onSubmit={submit} />
            )}
          </Monitor>
        </div>
      </div>
      <nav className="taskbar" aria-label={UI.switchMonitor}>
        {MONITORS.map((m, i) => (
          <button
            key={m.id}
            className="task"
            aria-current={focus === m.id ? "true" : undefined}
            onClick={() => show(m.id)}
            data-testid={`nav-${m.id}`}
          >
            <span className="task-role">{i + 1}. {m.role}</span>
            <span className="task-name">{m.title}</span>
            <span className="task-badge">{badge[m.id]}</span>
          </button>
        ))}
      </nav>
      <p className="keyhints" aria-hidden="true">
        <kbd>{STATION.paletteHotkey}</kbd> {STATION.commands} <kbd>Esc</kbd> {STATION.paletteClose}
      </p>
    </main>
  );
}
