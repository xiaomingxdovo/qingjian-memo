import { useRef, type PointerEvent as ReactPointerEvent } from "react";

const INTERACTIVE_SELECTOR = [
  "button",
  "input",
  "textarea",
  "select",
  "a",
  "label",
  "[role='option']",
  ".selectable-note-text",
  ".modal-backdrop",
  "[data-window-drag='false']"
].join(",");

interface DragState {
  pointerId: number;
  dragging: boolean;
}

function isScrollbarPointer(event: ReactPointerEvent<HTMLElement>): boolean {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  const scrollable = target.closest<HTMLElement>(
    ".main-content, .floating-notes, .editor-scroll, .settings-scroll"
  );
  if (!scrollable || scrollable.scrollHeight <= scrollable.clientHeight) {
    return false;
  }
  const bounds = scrollable.getBoundingClientRect();
  return event.clientX >= bounds.right - 12;
}

export function useWindowDrag(handleSelector?: string) {
  const dragState = useRef<DragState | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!window.memoDesktop || event.button !== 0 || !event.isPrimary) return;
    if (
      handleSelector &&
      (!(event.target instanceof Element) ||
        !event.target.closest(handleSelector))
    ) {
      return;
    }
    if (
      (event.target instanceof Element &&
        event.target.closest(INTERACTIVE_SELECTOR)) ||
      isScrollbarPointer(event)
    ) {
      return;
    }
    dragState.current = {
      pointerId: event.pointerId,
      dragging: false
    };
    window.memoDesktop.beginWindowDrag(event.screenX, event.screenY);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = dragState.current;
    if (!current || current.pointerId !== event.pointerId || !(event.buttons & 1)) {
      return;
    }
    if (!current.dragging) {
      current.dragging = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    window.memoDesktop?.moveWindowToCursor(event.screenX, event.screenY);
  };

  const stop = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragState.current?.pointerId !== event.pointerId) return;
    dragState.current = null;
    window.memoDesktop?.endWindowDrag();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: stop,
    onPointerCancel: stop,
    onLostPointerCapture: () => {
      window.memoDesktop?.endWindowDrag();
      dragState.current = null;
    }
  };
}
