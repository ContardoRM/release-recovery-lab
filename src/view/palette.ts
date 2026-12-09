import { ACTION_HINT, ACTION_LABEL, STATION, UI } from "../strings";
import { availableActions, canDecideRecovery, type State } from "../sim";
export type PaletteGroup = "Navigate" | "Simulator" | "Debrief";
export interface PaletteItem {
  id: string;
  label: string;
  group: PaletteGroup;
  hint?: string;
}
export interface RoomPaletteContext {
  state: State;
  /** True once the checks were submitted and the debrief is showing. */
  submitted: boolean;
}
/**
 * The commands the room palette offers for the current state. Actions come from the same
 * `availableActions` and `canDecideRecovery` the buttons use, so the palette cannot offer a move the buttons refuse.
 */
export function roomPaletteItems({ state, submitted }: RoomPaletteContext): PaletteItem[] {
  const items: PaletteItem[] = [
    { id: "nav:signals", label: STATION.openSignals, group: "Navigate" },
    { id: "nav:log", label: STATION.openLog, group: "Navigate" },
    { id: "nav:control", label: STATION.openControl, group: "Navigate" },
    { id: "nav:verify", label: STATION.openVerify, group: "Navigate" },
    { id: "go:quick", label: STATION.goQuick, group: "Navigate" },
  ];
  if (!submitted) {
    if (canDecideRecovery(state)) items.push({ id: "open-verification", label: UI.toVerify, group: "Simulator", hint: "No simulated time passes" });
    for (const a of availableActions(state)) {
      items.push({ id: `act:${a}`, label: ACTION_LABEL[a], group: "Simulator", hint: `${ACTION_HINT[a]} Simulated, +5 min.` });
    }
  } else {
    items.push({ id: "explain", label: UI.explainButton, group: "Debrief" });
    items.push({ id: "restart", label: UI.playAgain, group: "Debrief" });
  }
  return items;
}
/** Case-insensitive match on the label. An empty query keeps every item. */
export function filterItems(items: PaletteItem[], query: string): PaletteItem[] {
  const q = query.trim().toLowerCase();
  return q ? items.filter((i) => i.label.toLowerCase().includes(q)) : items;
}
