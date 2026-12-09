interface Point {
  minute: number;
  value: number;
}
export interface ChartMarker {
  minute: number;
  label: string;
}
interface Props {
  title: string;
  points: Point[];
  yMax: number;
  format: (n: number) => string;
  color: string;
  /** Plot height in viewBox units. The width is 300 for the compact chart and 600 for the large one. */
  size?: "compact" | "large";
  /** A dashed reference line, for example the healthy limit. */
  threshold?: { value: number; label: string };
  /** Vertical marks at simulated minutes that exist in the scenario data. */
  markers?: ChartMarker[];
  /** Hide the data table when the same numbers are already on screen. */
  table?: boolean;
}
const PAD = { l: 4, r: 4, t: 8, b: 8 };
/**
 * Inline SVG line chart. The numbers are also available as a table, so color and shape are never the only signal.
 * Labels are HTML so they stay readable when the chart scales down on a phone.
 */
export function LineChart({ title, points, yMax, format, color, size = "compact", threshold, markers = [], table = true }: Props) {
  const W = size === "large" ? 600 : 300;
  const H = size === "large" ? 180 : 90;
  const minX = points[0]?.minute ?? 0;
  const maxX = points[points.length - 1]?.minute ?? 1;
  const fx = (m: number) => (m - minX) / Math.max(1, maxX - minX);
  const x = (m: number) => PAD.l + fx(m) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (Math.min(v, yMax) / yMax) * (H - PAD.t - PAD.b);
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.minute).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  const placed = markers.filter((m) => m.minute >= minX && m.minute <= maxX);
  const label =
    first && last
      ? `${title}: ${format(first.value)} at minute ${first.minute}, ${format(last.value)} at minute ${last.minute}.` +
        placed.map((m) => ` ${m.label} at minute ${m.minute}.`).join("") +
        (threshold ? ` ${threshold.label}.` : "")
      : title;
  return (
    <div className={`chart chart-${size}`}>
      <div className="chart-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} width="100%" preserveAspectRatio="none">
          <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="chart-axis" />
          {threshold && <line x1={PAD.l} x2={W - PAD.r} y1={y(threshold.value)} y2={y(threshold.value)} className="chart-limit" />}
          {placed.map((m) => (
            <line key={m.minute} x1={x(m.minute)} x2={x(m.minute)} y1={PAD.t - 4} y2={H - PAD.b} className="chart-mark" />
          ))}
          <path d={d} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* Dots are HTML so they stay round while the plot stretches. */}
        {points.map((p) => (
          <i
            key={p.minute}
            className="chart-dot"
            style={{ left: `${(x(p.minute) / W) * 100}%`, top: `${(y(p.value) / H) * 100}%`, background: color }}
            aria-hidden="true"
          />
        ))}
        {threshold && (
          <span className="chart-limit-label" style={{ top: `${(y(threshold.value) / H) * 100}%` }} aria-hidden="true">
            {threshold.label}
          </span>
        )}
        {placed.map((m) => (
          <span
            key={m.minute}
            className="chart-mark-label"
            data-testid="chart-marker"
            data-minute={m.minute}
            data-edge={fx(m.minute) > 0.75 ? "end" : "start"}
            style={{ left: `${(x(m.minute) / W) * 100}%` }}
            aria-hidden="true"
          >
            {m.label} &middot; min {m.minute}
          </span>
        ))}
      </div>
      <div className="chart-x" aria-hidden="true">
        <span>min {minX}</span>
        <span>min {maxX}</span>
      </div>
      {table && (
        <details>
          <summary>Data for {title.toLowerCase()}</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">Minute</th>
                <th scope="col">Value</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.minute}>
                  <td>{p.minute}</td>
                  <td>{format(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
