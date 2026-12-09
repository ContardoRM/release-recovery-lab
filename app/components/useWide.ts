import { useSyncExternalStore } from "react";
const QUERY = "(min-width: 900px)";
function subscribe(cb: () => void) {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
/** True on the tiled layout, where each pane scrolls inside itself. False on the server and on phones. */
export function useWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
