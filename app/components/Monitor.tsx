import type { ReactNode } from "react";
import { useWide } from "./useWide";
export type MonitorId = "signals" | "control" | "verify";
interface Props {
  id: MonitorId;
  index: number;
  role: string;
  title: string;
  /** Mobile shows one monitor at a time. Wide screens decide visibility with CSS from the room's data attributes. */
  expanded: boolean;
  children: ReactNode;
}
/** One tiled pane of the incident room. Its content stays mounted so nothing resets when the player switches panes. */
export function Monitor({ id, index, role, title, expanded, children }: Props) {
  // A pane that scrolls inside itself must be reachable by keyboard. On phones the page scrolls instead.
  const wide = useWide();
  return (
    <section className="monitor" aria-labelledby={`mon-${id}-h`} data-monitor={id} data-expanded={expanded} data-testid={`monitor-${id}`}>
      <header className="monitor-bar">
        <span className="monitor-n" aria-hidden="true">{index}</span>
        <h2 id={`mon-${id}-h`} className="monitor-title" tabIndex={-1}>{title}</h2>
        <span className="monitor-role" data-role={id}>{role}</span>
      </header>
      <div className="monitor-body" tabIndex={wide ? 0 : undefined}>{children}</div>
    </section>
  );
}
