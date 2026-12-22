import type { SerializedDockview } from 'dockview-react';
import { isMapPanelId } from './types';

type GridNode = SerializedDockview['grid']['root'];

/** The panels of the left column; every other one that is not part of the map area belongs to the right column. */
const LEFT_PANELS = ['maps', 'layers'];
/** The share of the width a side column gets: its own width went when the map area did. */
const SIDE_SHARE = 0.2;

/** The panels of a saved layout's node. */
function panelsOf(node: GridNode): string[] {
  return Array.isArray(node.data) ? node.data.flatMap(panelsOf) : node.data.views;
}

/** What sits between the side columns: the map tabs or their placeholder, with the event editor under them. */
const inMapArea = (id: string) => isMapPanelId(id) || id === 'empty_canvas' || id === 'events';
const isMapArea = (node: GridNode) => {
  const panels = panelsOf(node);
  return panels.length > 0 && panels.every(inMapArea);
};

/**
 * A saved layout whose map area ended up inside a side column (closing the last map tab used to put it there, beside a
 * panel of that column) gets it back between the columns; any other layout is returned as it is.
 */
export function withMapAreaBetweenColumns(layout: SerializedDockview): SerializedDockview {
  const { root, orientation } = layout.grid;
  // Not a layout we know: Dockview says whether it loads.
  if (!Array.isArray(root?.data)) return layout;
  // Dockview wraps the columns in a row of their own once the layout was reset.
  const wrapped = orientation !== 'HORIZONTAL';
  const row = wrapped ? root.data[0] : root;
  if (!Array.isArray(row?.data) || (wrapped && root.data.length !== 1)) return layout;
  const columns = row.data;

  for (const [at, column] of columns.entries()) {
    if (!Array.isArray(column.data)) continue;
    for (const [cellAt, cell] of column.data.entries()) {
      if (!Array.isArray(cell.data)) continue;
      const area = cell.data.find(isMapArea);
      const beside = cell.data.filter((node) => node !== area);
      const rows = column.data.filter((node) => node !== cell);
      // A map area with panels above or below it that the author put there is left alone: only one that shares the column
      // with nothing but side panels, in a row beside one of them, is lost.
      if (!area || beside.length === 0 || rows.length === 0 || [...beside, ...rows].flatMap(panelsOf).some(inMapArea)) continue;

      const rest: GridNode = beside.length === 1 ? { ...beside[0], size: beside[0].visible === false ? beside[0].size : cell.size } : { ...cell, data: beside };
      const side: GridNode = { ...column, data: column.data.map((node, i) => (i === cellAt ? rest : node)) };
      const left = panelsOf(side).some((id) => LEFT_PANELS.includes(id));
      const next = columns.flatMap((node, i) => (i !== at ? [node] : left ? [side, area] : [area, side]));

      const width = Math.round(layout.grid.width * SIDE_SHARE);
      const sized = next.map((node) => ({ ...node, size: node === area ? layout.grid.width - width * (next.length - 1) : width }));
      const mended: GridNode = { ...row, data: sized };
      return { ...layout, grid: { ...layout.grid, root: wrapped ? { ...root, data: [mended] } : mended } };
    }
  }
  return layout;
}
