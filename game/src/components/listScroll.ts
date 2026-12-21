// Scrolling a list menu that holds more rows than the screen shows (the map switcher): which rows are in view.

/** How many rows fit in `height` pixels of `rowHeight` each (at least one). */
export function rowsThatFit(height: number, rowHeight: number): number {
    return Math.max(1, Math.floor(height / rowHeight));
}

/** The first row in view kept inside the list: never past the last full page, never below 0. */
export function clampTop(top: number, visible: number, total: number): number {
    return Math.max(0, Math.min(top, total - visible));
}

/** The first row in view after the selection moved: scrolls just enough to keep the selected row in view. */
export function scrollToShow(selected: number, top: number, visible: number, total: number): number {
    if (selected < top) return clampTop(selected, visible, total);
    if (selected >= top + visible) return clampTop(selected - visible + 1, visible, total);
    return clampTop(top, visible, total);
}
