"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { QUICK, SIMULATION_BANNER } from "../../src/strings";
import { quickChallengeFacts } from "../../src/view/quick";
import type { PaletteItem } from "../../src/view/palette";
import { LineChart } from "./LineChart";
import { Palette } from "./Palette";
import { StatusBar } from "./StatusBar";
type Phase = "ask" | "checked" | "closed";
export type QuickTheme = "terminal" | "console";
/** 60-second challenge. Pure client logic over the engine fixture. It makes no network requests. */
export function Quick({ theme = "terminal" }: { theme?: QuickTheme }) {
  const facts = useMemo(() => quickChallengeFacts(), []);
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("ask");
  const resultRef = useRef<HTMLHeadingElement>(null);
  const loss = facts.bookingsLost.toLocaleString("en-US");
  const checkout = `${facts.errorRate}% \u00b7 ${facts.healthy ? QUICK.statusHealthy : "Not healthy"}`;
  useEffect(() => {
    if (phase !== "ask") resultRef.current?.focus();
  }, [phase]);
  const markers = facts.rollbackMinute === null ? [] : [{ minute: facts.rollbackMinute, label: QUICK.rollbackMarker }];
  const chart = (
    <section className="quick-chart" aria-label={QUICK.chartTitle} data-testid="quick-chart">
      <p className="chart-head">
        <span className="chart-title">{QUICK.chartTitle}</span>
        <span className="chart-now" data-testid="quick-chart-now">{facts.errorRate}%</span>
      </p>
      <LineChart
        title={QUICK.chartTitle}
        points={facts.errorSeries}
        yMax={8}
        format={(n) => `${n}%`}
        color="var(--chart)"
        size="large"
        threshold={{ value: 1, label: QUICK.chartLimit }}
        markers={markers}
      />
    </section>
  );
  const items: PaletteItem[] =
    phase === "ask"
      ? [
          { id: "close", label: QUICK.close, group: "Simulator" },
          { id: "check", label: QUICK.check, group: "Simulator" },
          { id: "play", label: QUICK.fullLink, group: "Navigate" },
        ]
      : [
          { id: "replay", label: QUICK.replay, group: "Navigate" },
          { id: "retry", label: QUICK.tryAgain, group: "Simulator" },
        ];
  // The palette calls the same handlers as the buttons.
  const doClose = () => setPhase("closed");
  const doCheck = () => setPhase("checked");
  const doRetry = () => setPhase("ask");
  function runPalette(id: string) {
    if (id === "close") doClose();
    else if (id === "check") doCheck();
    else if (id === "retry") doRetry();
    else if (id === "replay") router.push("/play");
    else if (id === "play") router.push("/play");
  }
  return (
    <main className={`quick station theme-${theme}`} data-theme={theme}>
      <StatusBar
        title={<p className="sb-title">Release Recovery Lab</p>}
        state={phase === "ask" ? "Checkout healthy, bookings not verified" : "Reconciliation failed"}
        tone={phase === "ask" ? "unknown" : "bad"}
        minute={facts.minute}
        palette={<Palette items={items} onRun={runPalette} />}
      />
      {phase === "ask" && (
        <section aria-labelledby="q-h" data-testid="quick-ask" className="quick-grid">
          <div className="quick-copy">
            <p className="quick-kicker">{QUICK.shiftKicker}</p>
            <h1 id="q-h" className="quick-h">{QUICK.headline}</h1>
            <p className="quick-context">{QUICK.context}</p>
            <ul className="quick-signals" aria-label="Signals">
              <li data-testid="quick-signal-error" data-status={facts.healthy ? "ok" : "bad"}>
                <span className="k">{QUICK.signalCheckout}</span> <span className="v">{checkout}</span>
              </li>
              <li data-testid="quick-signal-bookings" data-status="unknown">
                <span className="k">{QUICK.bookingsLabel}</span> <span className="sep">&middot;</span> <span className="v">{QUICK.statusNotVerified}</span>
              </li>
            </ul>
            <div className="quick-actions">
              <button className="btn quick-btn" onClick={doClose} data-testid="quick-close">
                {QUICK.close}
              </button>
              <button className="btn quick-btn" onClick={doCheck} data-testid="quick-check">
                {QUICK.check}
              </button>
            </div>
            <p className="quick-links">
              <Link href="/play" className="quick-link" data-testid="play-full">
                {QUICK.fullLink}
              </Link>
              <span className="quick-sim">{SIMULATION_BANNER}</span>
            </p>
          </div>
          {chart}
        </section>
      )}
      {phase !== "ask" && (
        <section
          aria-labelledby="r-h"
          className="quick-grid quick-result"
          data-testid={phase === "checked" ? "quick-checked" : "quick-closed"}
          aria-live="polite"
        >
          <div className="quick-copy">
            <p className="quick-kicker">{phase === "checked" ? QUICK.kickerChecked : QUICK.kickerClosed}</p>
            <h1 id="r-h" ref={resultRef} tabIndex={-1} className="quick-reveal" data-testid="quick-reveal">
              {QUICK.revealHeadline(loss)}
            </h1>
            <ul className="quick-signals quick-both" aria-label="Status, side by side" data-testid="quick-both">
              <li data-status={facts.healthy ? "ok" : "bad"} data-testid="quick-both-checkout">
                <span className="k">{QUICK.signalCheckout}</span> <span className="v">{checkout}</span>
              </li>
              <li data-status="bad" data-testid="quick-both-bookings">
                <span className="k">{QUICK.reconcileLabel}</span> <span className="v">{QUICK.reconcileFail}</span>
              </li>
            </ul>
            {facts.lossCause && (
              <p className="quick-cause" data-testid="quick-cause">{QUICK.cause(facts.lossCause)}</p>
            )}
            <p className="quick-keep" data-testid="quick-outcome">
              {phase === "checked" ? QUICK.checkedOutcome : QUICK.closedOutcome}
            </p>
            <div className="quick-actions quick-end" data-testid="quick-end">
              <Link href="/play" className="btn quick-btn quick-anchor primary" data-testid="play-full">
                {QUICK.replay}
              </Link>
              <button className="btn quick-btn" onClick={doRetry} data-testid="quick-retry">
                {QUICK.tryAgain}
              </button>
            </div>
            <p className="quick-sim">{QUICK.replayNote} {SIMULATION_BANNER}</p>
          </div>
          {chart}
        </section>
      )}
    </main>
  );
}
