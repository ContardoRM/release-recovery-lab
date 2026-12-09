import type { ReactNode } from "react";
import { STATION } from "../../src/strings";
export type Tone = "ok" | "bad" | "unknown" | "done";
interface Props {
  /** The product name (an h1 in the room) or a plain label. */
  title: ReactNode;
  state: string;
  tone: Tone;
  minute: number;
  /** Extra readings that the room shows on a wide screen. */
  extra?: ReactNode;
  /** The command palette button. */
  palette: ReactNode;
}
/** One status bar for both views: service, operating state, SIMULATION and the simulated minute. */
export function StatusBar({ title, state, tone, minute, extra, palette }: Props) {
  return (
    <header className="statusbar" data-testid="statusbar">
      <div className="sb-left">
        {title}
        <span className="sb-org" data-testid="sb-org">{STATION.org}</span>
      </div>
      <div className="sb-mid" data-tone={tone} data-testid="incident-status">
        <p className="sb-state" role="status" data-testid="incident-state">{state}</p>
        <span className="sb-sim" data-testid="sb-sim">{STATION.sim}</span>
        <p className="sb-min">
          min <strong data-testid="minute">{minute}</strong>
        </p>
        {extra}
      </div>
      <div className="sb-right">{palette}</div>
    </header>
  );
}
