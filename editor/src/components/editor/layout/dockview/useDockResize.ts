import { useLayoutEffect, type RefObject } from 'react';
import type { DockviewApi } from 'dockview-react';
import { keptWidths, sideColumns } from '@/lib/dockResize';
import { isMapPanelId } from './types';

/**
 * Lays the dock out in the same frame its box changes size (Dockview waits one more frame, so its panels trailed the
 * window's edge), and keeps the width of the columns beside the canvas (lib/dockResize): only the canvas changes, so the
 * sidebars do not reflow on every step.
 */
export function useDockResize(boxRef: RefObject<HTMLElement | null>, apiRef: RefObject<DockviewApi | null>): void {
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    // The widths we set last and what the author wanted then: a width that is no longer ours was set by the author.
    let applied: [number, number] = [0, 0];
    let wanted: [number, number] = [0, 0];

    const observer = new ResizeObserver(() => {
      const api = apiRef.current;
      const width = Math.round(box.clientWidth);
      const height = Math.round(box.clientHeight);
      if (!api || width <= 0 || height <= 0 || (width === api.width && height === api.height)) return;
      const before = api.width;
      const groups = api.groups;
      const canvas = groups.find((g) => g.panels.some((p) => isMapPanelId(p.id) || p.id === 'empty_canvas'));
      // Read before the dock is laid out: the page's layout is still the old, clean one, so this costs nothing.
      const sides = canvas && width !== before ? sideColumns(canvas.element.getBoundingClientRect(), groups.map((g) => g.element.getBoundingClientRect())) : null;
      const now: [number, number] = [sides?.left != null ? groups[sides.left].api.width : 0, sides?.right != null ? groups[sides.right].api.width : 0];

      api.layout(width, height);

      if (!sides || before <= 0) return;
      if (Math.abs(now[0] - applied[0]) > 1 || Math.abs(now[1] - applied[1]) > 1) wanted = now;
      const next = keptWidths(wanted, width, (now[0] + now[1]) / before);
      if (sides.left !== null) groups[sides.left].api.setSize({ width: next[0] });
      if (sides.right !== null) groups[sides.right].api.setSize({ width: next[1] });
      applied = [sides.left !== null ? groups[sides.left].api.width : 0, sides.right !== null ? groups[sides.right].api.width : 0];
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [boxRef, apiRef]);
}
