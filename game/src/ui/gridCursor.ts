// Moving in lists and grids, and what a bar shows. Pure.

export type UiDirection = "up" | "down" | "left" | "right";

/**
 * The place `direction` of `at` among `count` things in rows of `columns`. A list goes round at its ends and has no left or right;
 * a grid goes round within the row or the column.
 */
export function moveInGrid(at: number, direction: UiDirection, count: number, columns = 1): number {
  if (count <= 0) return 0;
  const step = direction === "up" || direction === "left" ? -1 : 1;
  const [row, column] = [Math.floor(at / columns), at % columns];
  if (direction === "left" || direction === "right") {
    const inRow = Math.min(columns, count - row * columns);
    return row * columns + ((column + step + inRow) % inRow);
  }
  const inColumn = Math.floor((count - 1 - column) / columns) + 1;
  return ((row + step + inColumn) % inColumn) * columns + column;
}

export type GaugeLevel = "high" | "half" | "low";

export function gaugeState(value: number, max: number): { fraction: number; state: GaugeLevel } {
  const fraction = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return { fraction, state: fraction > 0.5 ? "high" : fraction > 0.2 ? "half" : "low" };
}
