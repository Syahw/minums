// Dragging a charm card from the collection onto the bottle. Pointer events
// (not HTML5 drag and drop, which webviews handle unevenly): the card starts
// the drag, the stage registers itself as the drop zone and says where the
// charm would snap, and a ghost follows the pointer.

import type { DropTarget } from "../../charms/editor";
import { equip, getCharms, preview, replaceWith, setCharms } from "./store";

interface DropZone {
  over(clientX: number, clientY: number): DropTarget | null;
  end(): void;
}

let zone: DropZone | null = null;

/** The stage registers here while charms mode is open. Returns an unregister. */
export function setDropZone(z: DropZone) {
  zone = z;
  return () => {
    if (zone === z) zone = null;
  };
}

const SLOP = 5;

/**
 * Pointer down on a card: a click previews (or replaces), a drag carries the
 * charm to the bottle and equips it where it's dropped.
 */
export function startCardDrag(e: React.PointerEvent, charmId: string, enabled: boolean) {
  if (e.button !== 0 || !enabled) return;
  const x0 = e.clientX;
  const y0 = e.clientY;
  let dragging = false;
  let target: DropTarget | null = null;

  const move = (ev: PointerEvent) => {
    if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < SLOP) return;
    dragging = true;
    target = zone?.over(ev.clientX, ev.clientY) ?? null;
    setCharms({ drag: { charmId, x: ev.clientX, y: ev.clientY, over: !!target } });
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key);
    zone?.end();
    setCharms({ drag: null });
    if (!dragging) {
      const s = getCharms();
      if (s.replacing) replaceWith(charmId);
      // A second click on the charm being tried on puts it on.
      else if (s.preview?.charmId === charmId) equip(charmId);
      else preview(charmId);
    } else if (target) equip(charmId, target);
  };
  const cancel = () => {
    dragging = true;
    target = null;
    up();
  };
  const key = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") cancel();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key);
}
