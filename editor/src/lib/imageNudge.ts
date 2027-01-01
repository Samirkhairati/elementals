// Moving the picked image with the arrow keys. A plain arrow is one pixel and Shift+arrow is 8 px, each press (or
// auto-repeat while the key is held) moving the same amount: a steady speed you can stop on.

export const NUDGE_FINE = 1
export const NUDGE_FAST = 8

/** Pixels moved by one key press (or one auto-repeat of a held key). */
export function nudgeStep(shift: boolean): number {
  return shift ? NUDGE_FAST : NUDGE_FINE
}

const HAS_ARROWS = 'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="slider"], [role="combobox"], [role="listbox"], [role="menu"], [role="radiogroup"], [data-testid="event-editor-panel"]'

/** Whether the arrow keys are for what has the focus (a field, an open list or menu, the event graph), not for the map. */
export const keepsArrows = (target: EventTarget | null): boolean => target instanceof Element && target.closest(HAS_ARROWS) !== null

export const ARROW_DELTAS: Record<string, { dx: number; dy: number }> = {
  ArrowLeft: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  ArrowUp: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
}
