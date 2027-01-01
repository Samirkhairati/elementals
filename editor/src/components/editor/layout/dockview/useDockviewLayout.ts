import { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import { DockviewApi, DockviewReadyEvent, type IDockviewPanel } from 'dockview-react';
import type { SerializedDockview } from 'dockview-core';
import { ALL_PANELS, PanelId, getMapPanelId, isMapPanelId, parseMapPanelId } from './types';
import { previewTab } from '@/lib/previewTab';
import { noteClosed, wasClosed } from '@/lib/closedPanels';
import { MapData } from '@/types/editor';
import { PANEL_PLACEMENT, panelPosition } from './panelPlacement';
import { useViewActiveRef } from '@/lib/viewActive';
import { withMapAreaBetweenColumns } from './mapArea';
import { SCENE_DOC_FOLDER } from '@/lib/sceneDocument';

// The layout survives leaving the Map view (the page unmounts) and a reload: it is kept in memory and in
// localStorage, written whenever dockview reports a layout change, and read back when the dock is ready.
const LAYOUT_KEY = 'elementals.editor.dockLayout.v1';
let memoryLayout: SerializedDockview | null = null;
/** How long the dock rests before its layout is written. */
const LAYOUT_SAVE_MS = 250;

export function readSavedLayout(): SerializedDockview | null {
  if (memoryLayout) return memoryLayout;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LAYOUT_KEY) : null;
    return raw ? (JSON.parse(raw) as SerializedDockview) : null;
  } catch {
    return null;
  }
}

export function writeSavedLayout(layout: SerializedDockview | null): void {
  memoryLayout = layout;
  try {
    if (typeof localStorage === 'undefined') return;
    if (layout) localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    else localStorage.removeItem(LAYOUT_KEY);
  } catch {
    // Storage full or blocked: the in-memory copy still covers switching views.
  }
}

interface UseDockviewLayoutOptions {
  maps?: MapData[];
  activeMap?: MapData | null;
  onSelectMap?: (m: MapData) => void;
  /**
   * A scene tab whose scene is not open (a tab restored from the saved layout after a reload) was brought to the front:
   * open the scene. Resolves to false when the scene is gone, and the tab closes.
   */
  onOpenScene?: (sceneId: string) => Promise<boolean>;
  /** The project's maps were read once: before that an empty `maps` says nothing, so restored tabs are left alone. */
  mapsLoaded?: boolean;
  onClearActiveMap?: () => void;
  /** A map or scene tab went away (closed): the editor drops what it kept for it (a scene document). */
  onTabClosed?: (folderPath: string | null, fileName: string) => void;
  /** A node without a panel of its own is selected (an entity, a Look...): the properties panel fills the right sidebar. */
  entityFocus?: boolean;
  /** A sprite is picked, placed or chosen (and no entity selected): the Graphics panel replaces the tileset panels instead. */
  imageFocus?: boolean;
  /** A collision layer is active (and no entity selected): the collision panel (its items) replaces them. */
  collisionFocus?: boolean;
  /** A painted layer (a TileMap...) is selected: the tileset panels. Nothing of these = the properties panel alone. */
  tileFocus?: boolean;
  /** ...and it paints terrains (lib/autotiles.ts `PaintSource`): the Terrains panel instead of the tileset panels. */
  terrainFocus?: boolean;
  /** ...or it paints patterns: the Patterns panel instead. */
  patternFocus?: boolean;
  /** The Properties panel stays above the paint panels (lib/paintSidebar.ts). */
  paintProperties?: boolean;
  /** The event editor panel's title while it is open (lib/eventPanel.ts); null = closed. */
  eventsTitle?: string | null;
  /** The event editor panel was closed from its tab. */
  onEventsClosed?: () => void;
}

/** What the right sidebar shows: the properties alone, the tileset panels, the Terrains panel, Graphics or Collision. */
type RightFocus = 'inspector' | 'tiles' | 'patterns' | 'terrains' | 'images' | 'collision';
/**
 * The panels each focus shows in the right column, top first, with the share of the column each gets the first time; every
 * other right panel is hidden. One pane per panel, never tabs: what you work with is all in view at once.
 */
const RIGHT_VIEWS: Record<RightFocus, readonly (readonly [string, number])[]> = {
  inspector: [['inspector', 1]],
  tiles: [['tilesets', 0.35], ['preview', 0.45], ['activeSelection', 0.2]],
  patterns: [['patterns', 1]],
  terrains: [['terrains', 1]],
  images: [['inspector', 0.38], ['images', 0.62]],
  collision: [['inspector', 0.38], ['collision', 0.62]],
};
/** The panels of the right column (each in its own group). */
const RIGHT_PANELS = ['inspector', 'images', 'collision', 'tilesets', 'preview', 'activeSelection', 'terrains', 'patterns'];

/** What a focus shows, with the Properties panel on top of the paint panels when it is kept there. */
export function rightView(focus: RightFocus, paintProperties: boolean): readonly (readonly [string, number])[] {
  const view = RIGHT_VIEWS[focus];
  if (!paintProperties || (focus !== 'tiles' && focus !== 'terrains' && focus !== 'patterns')) return view;
  return [['inspector', 0.3], ...view.map(([id, share]) => [id, share * 0.7] as const)];
}

/**
 * Panels of older layouts that no longer exist: the entity list is part of the Scene panel, the left Properties panel and
 * the Look column are the right sidebar's properties panel now.
 */
const RETIRED_PANELS = ['entities', 'properties', 'look'];
/** The event editor panel: opened under the canvas for the selected entity, never restored from a saved layout. */
const EVENTS_PANEL = 'events';
/** The share of the window the side columns get at first: the right one holds forms and previews, so it is wider. */
const LEFT_SHARE = 0.2;
const RIGHT_SHARE = 0.25;
/** Its height when it was closed last, so it comes back the size you left it. */
let eventsHeight: number | null = null;
/** Panels whose title changed: a saved layout keeps the old one. */
const RENAMED_PANELS: Record<string, string> = { maps: 'SCENES', layers: 'SCENE', inspector: 'PROPERTIES', images: 'GRAPHICS' };

/**
 * Gives every right panel a group of its own (a layout saved with them stacked as tabs, or one you dragged together), so
 * showing and hiding them by group never hides a neighbour: a panel sharing its group with another right panel moves to a
 * new group just below.
 */
function separateRightPanels(api: DockviewApi): void {
  for (let pass = 0; pass < RIGHT_PANELS.length; pass++) {
    const crowded = RIGHT_PANELS.map((id) => api.getPanel(id)).find(
      (panel) => !!panel && (panel.group.panels?.filter((p) => RIGHT_PANELS.includes(p.id)).length ?? 1) > 1 && panel.group.panels[0]?.id !== panel.id
    );
    if (!crowded || typeof crowded.api.moveTo !== 'function') return;
    crowded.api.moveTo({ group: crowded.group, position: 'bottom', skipSetActive: true });
  }
}

export function useDockviewLayout(options: UseDockviewLayoutOptions = {}) {
  const { maps = [], activeMap = null, onSelectMap, onOpenScene, mapsLoaded = maps.length > 0, onClearActiveMap, onTabClosed, entityFocus = false, imageFocus = false, collisionFocus = false, tileFocus = false, terrainFocus = false, patternFocus = false, paintProperties = false, eventsTitle = null, onEventsClosed } = options;
  const shownRef = useViewActiveRef();

  const rightFocus: RightFocus = entityFocus ? 'inspector' : imageFocus ? 'images' : collisionFocus ? 'collision' : tileFocus ? (terrainFocus ? 'terrains' : patternFocus ? 'patterns' : 'tiles') : 'inspector';
  const optionsRef = useRef({ maps, activeMap, onSelectMap, onOpenScene, onClearActiveMap, onTabClosed, rightFocus, paintProperties, onEventsClosed });
  useEffect(() => {
    optionsRef.current = { maps, activeMap, onSelectMap, onOpenScene, onClearActiveMap, onTabClosed, rightFocus, paintProperties, onEventsClosed };
  }, [maps, activeMap, onSelectMap, onOpenScene, onClearActiveMap, onTabClosed, rightFocus, paintProperties, onEventsClosed]);

  /**
   * Shows what a map tab holds: the open map or scene of that id, else (a scene tab restored after a reload, whose scene is
   * not open yet) the scene read again; a tab whose scene is gone closes.
   */
  const showTab = useCallback((panel: IDockviewPanel) => {
    const parsed = parseMapPanelId(panel.id);
    if (!parsed) return;
    const { maps: docs, onSelectMap: select, onOpenScene: openScene } = optionsRef.current;
    const map = docs?.find((m) => m.fileName === parsed.fileName && (m.folderPath || null) === parsed.folderPath);
    if (map) return select?.(map);
    if (parsed.folderPath !== SCENE_DOC_FOLDER || !openScene) return;
    void openScene(parsed.fileName).then((ok) => {
      if (!ok && apiRef.current?.getPanel(panel.id)) panel.api.close();
    });
  }, []);

  const apiRef = useRef<DockviewApi | null>(null);
  // What the right column showed last, and the heights its panels had in each view, so coming back to a view restores the
  // sizes you left instead of a fixed split.
  const lastView = useRef<string | null>(null);
  const viewHeights = useRef<Record<string, Record<string, number>>>({});
  const [openPanels, setOpenPanels] = useState<string[]>([
    'maps', 'layers', 'inspector', 'tilesets', 'preview', 'activeSelection', 'terrains', 'patterns'
  ]);

  const updateOpenPanels = useCallback(() => {
    if (!apiRef.current) return;
    const ids = apiRef.current.panels.map((p) => p.id);
    // Keep the same array when nothing changed so context consumers don't re-render needlessly.
    setOpenPanels((prev) =>
      prev.length === ids.length && prev.every((id, i) => id === ids[i]) ? prev : ids
    );
  }, []);

  // The right sidebar shows the panels of one view (RIGHT_VIEWS) and hides the others. Sizes only change on a real switch
  // (never when another panel opens), so the column does not jump around.
  const applyRightFocus = useCallback((api: DockviewApi, focus: RightFocus, paintProperties: boolean, freshLayout = false) => {
    if (!RIGHT_PANELS.some((id) => api.getPanel(id))) return;
    separateRightPanels(api);
    const view = rightView(focus, paintProperties).filter(([id]) => api.getPanel(id));
    const key = `${focus}${paintProperties ? '+props' : ''}`;
    const prev = freshLayout ? null : lastView.current;
    if (prev && prev !== key) {
      const heights: Record<string, number> = {};
      for (const id of RIGHT_PANELS) {
        const h = api.getPanel(id)?.group.api.height;
        if (typeof h === 'number' && h > 0 && api.getPanel(id)?.group.api.isVisible !== false) heights[id] = h;
      }
      if (Object.keys(heights).length > 0) viewHeights.current[prev] = heights;
    }
    const shown = new Set(view.map(([id]) => id));
    for (const id of RIGHT_PANELS) api.getPanel(id)?.group.api.setVisible(shown.has(id));
    lastView.current = key;
    if (prev === key || view.length < 2) return;
    // Showing groups again leaves them squeezed: give back the heights they had, or the view's split the first time.
    const saved = freshLayout ? null : viewHeights.current[key];
    const resize = () => {
      const total = api.height;
      if (!(total > 0)) return;
      for (const [id, share] of view) api.getPanel(id)?.api.setSize({ height: saved?.[id] ?? Math.round(total * share) });
    };
    resize();
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(resize);
  }, []);

  const buildDefaultLayout = useCallback((api: DockviewApi) => {
    const currentActiveMap = optionsRef.current.activeMap;
    let centerPanel: IDockviewPanel | null = null;

    if (currentActiveMap) {
      const mapPanelId = getMapPanelId(currentActiveMap.folderPath, currentActiveMap.fileName);
      centerPanel = api.addPanel({
        id: mapPanelId,
        component: 'canvas',
        title: currentActiveMap.name || currentActiveMap.fileName,
        params: {
          folderPath: currentActiveMap.folderPath,
          fileName: currentActiveMap.fileName,
        },
      });
    } else {
      centerPanel = api.addPanel({
        id: 'empty_canvas',
        component: 'emptyCanvas',
        title: 'MAP',
        params: {},
      });
    }

    // Add Left Sidebar panels (Column 1)
    const mapsPanel = api.addPanel({
      id: 'maps',
      component: 'maps',
      title: 'SCENES',
      position: { referencePanel: centerPanel, direction: 'left' },
    });

    const layersPanel = api.addPanel({
      id: 'layers',
      component: 'layers',
      title: 'SCENE',
      position: { referencePanel: mapsPanel, direction: 'below' },
    });

    // Add Right Sidebar panels (Column 3)
    const tilesetsPanel = api.addPanel({
      id: 'tilesets',
      component: 'tilesets',
      title: 'TILESET BROWSER',
      position: { referencePanel: centerPanel, direction: 'right' },
    });

    // Properties of the selected node: always at the top of the right column; the panels below follow the selection.
    const inspectorPanel = api.addPanel({
      id: 'inspector',
      component: 'inspector',
      title: 'PROPERTIES',
      position: { referencePanel: tilesetsPanel, direction: 'above' },
    });

    // Graphics panel: the same spot, shown while a sprite is picked, placed or chosen.
    const imagesPanel = api.addPanel({
      id: 'images',
      component: 'images',
      title: 'GRAPHICS',
      position: { referencePanel: tilesetsPanel, direction: 'above' },
    });

    // Collision panel: the same spot, shown while a collision layer is active.
    const collisionPanel = api.addPanel({
      id: 'collision',
      component: 'collision',
      title: 'COLLISION',
      position: { referencePanel: tilesetsPanel, direction: 'above' },
    });

    const previewPanel = api.addPanel({
      id: 'preview',
      component: 'preview',
      title: 'TILESET',
      position: { referencePanel: tilesetsPanel, direction: 'below' },
    });

    const selectionPanel = api.addPanel({
      id: 'activeSelection',
      component: 'activeSelection',
      title: 'ACTIVE SELECTION',
      position: { referencePanel: previewPanel, direction: 'below' },
    });

    // Terrains panel: shown instead of the three above while a TileMap paints terrains.
    const terrainsPanel = api.addPanel({
      id: 'terrains',
      component: 'terrains',
      title: 'TERRAINS',
      position: { referencePanel: selectionPanel, direction: 'below' },
    });

    // Patterns panel: shown instead of them while a TileMap paints patterns.
    const patternsPanel = api.addPanel({
      id: 'patterns',
      component: 'patterns',
      title: 'PATTERNS',
      position: { referencePanel: terrainsPanel, direction: 'below' },
    });

    // Default sizing: the side columns' shares, the canvas the rest
    const totalWidth = api.width > 0 ? api.width : (typeof window !== 'undefined' ? window.innerWidth : 1200);
    const leftWidth = Math.round(totalWidth * LEFT_SHARE);
    const rightWidth = Math.round(totalWidth * RIGHT_SHARE);
    const centerWidth = Math.max(100, totalWidth - leftWidth - rightWidth);

    mapsPanel.api.setSize({ width: leftWidth });
    layersPanel.api.setSize({ width: leftWidth });
    inspectorPanel.api.setSize({ width: rightWidth });
    imagesPanel.api.setSize({ width: rightWidth });
    collisionPanel.api.setSize({ width: rightWidth });
    tilesetsPanel.api.setSize({ width: rightWidth });
    previewPanel.api.setSize({ width: rightWidth });
    selectionPanel.api.setSize({ width: rightWidth });
    terrainsPanel.api.setSize({ width: rightWidth });
    patternsPanel.api.setSize({ width: rightWidth });
    centerPanel.api.setSize({ width: centerWidth });

    api.layout(api.width, api.height);
    applyRightFocus(api, optionsRef.current.rightFocus, optionsRef.current.paintProperties, true);
  }, [applyRightFocus]);

  const applyDefaultSizes = useCallback((api: DockviewApi) => {
    const totalWidth = api.width > 0 ? api.width : (typeof window !== 'undefined' ? window.innerWidth : 1200);
    if (totalWidth <= 0) return;

    const leftWidth = Math.round(totalWidth * LEFT_SHARE);
    const rightWidth = Math.round(totalWidth * RIGHT_SHARE);
    const centerWidth = Math.max(100, totalWidth - leftWidth - rightWidth);

    const maps = api.getPanel('maps');
    const layers = api.getPanel('layers');
    const inspector = api.getPanel('inspector');
    const tilesets = api.getPanel('tilesets');
    const preview = api.getPanel('preview');
    const selection = api.getPanel('activeSelection');
    const canvasPanels = api.panels.filter((p) => isMapPanelId(p.id) || p.id === 'empty_canvas');

    if (maps) maps.api.setSize({ width: leftWidth });
    if (layers) layers.api.setSize({ width: leftWidth });
    // The Scene panel gets most of the left column: the maps (and scenes) list is short and scrolls.
    const totalHeight = api.height > 0 ? api.height : (typeof window !== 'undefined' ? window.innerHeight : 800);
    if (maps && totalHeight > 0) maps.api.setSize({ height: Math.round(totalHeight * 0.32) });
    if (inspector) inspector.api.setSize({ width: rightWidth });
    api.getPanel('images')?.api.setSize({ width: rightWidth });
    api.getPanel('collision')?.api.setSize({ width: rightWidth });

    if (tilesets) tilesets.api.setSize({ width: rightWidth });
    if (preview) preview.api.setSize({ width: rightWidth });
    if (selection) selection.api.setSize({ width: rightWidth });
    api.getPanel('terrains')?.api.setSize({ width: rightWidth });
    api.getPanel('patterns')?.api.setSize({ width: rightWidth });

    if (canvasPanels.length > 0) {
      canvasPanels[0].api.setSize({ width: centerWidth });
    }

    api.layout(api.width, api.height);
  }, []);

  const openMapTab = useCallback((map: MapData) => {
    if (!apiRef.current) return;
    const api = apiRef.current;
    const mapPanelId = getMapPanelId(map.folderPath, map.fileName);
    const existing = api.getPanel(mapPanelId);
    if (existing) {
      existing.api.setActive();
      updateOpenPanels();
      return;
    }

    // The preview tab (lib/previewTab.ts) gives its place to the map opened next, unless it was kept meanwhile.
    const previewId = previewTab.get();
    const previewPanel = previewId && previewId !== mapPanelId ? api.getPanel(previewId) : undefined;
    if (previewPanel) {
      const panel = api.addPanel({
        id: mapPanelId,
        component: 'canvas',
        title: map.name || map.fileName,
        params: { folderPath: map.folderPath, fileName: map.fileName },
        position: { referencePanel: previewPanel, direction: 'within', index: previewPanel.group.panels.indexOf(previewPanel) + 1 },
      });
      previewTab.set(mapPanelId);
      previewPanel.api.close();
      panel.api.setActive();
      api.layout(api.width, api.height);
      updateOpenPanels();
      return;
    }
    previewTab.set(mapPanelId);

    const emptyPanel = api.getPanel('empty_canvas');
    if (emptyPanel) {
      const panel = api.addPanel({
        id: mapPanelId,
        component: 'canvas',
        title: map.name || map.fileName,
        params: {
          folderPath: map.folderPath,
          fileName: map.fileName,
        },
        position: { referencePanel: emptyPanel, direction: 'within' },
      });
      emptyPanel.api.close();
      panel.api.setActive();
      api.layout(api.width, api.height);
      updateOpenPanels();
      return;
    }

    let refPanel = api.panels.find((p) => p.api.isActive && isMapPanelId(p.id));
    let direction: 'within' | 'left' | 'right' | 'above' | 'below' = 'within';

    if (!refPanel) {
      refPanel = api.panels.find((p) => isMapPanelId(p.id));
    }

    if (!refPanel) {
      const rightRef =
        api.getPanel('tilesets') ||
        api.getPanel('preview') ||
        api.getPanel('activeSelection');
      const leftRef =
        api.getPanel('layers') ||
        api.getPanel('maps');

      if (rightRef) {
        refPanel = rightRef;
        direction = 'left';
      } else if (leftRef) {
        refPanel = leftRef;
        direction = 'right';
      }
    }

    const panel = api.addPanel({
      id: mapPanelId,
      component: 'canvas',
      title: map.name || map.fileName,
      params: {
        folderPath: map.folderPath,
        fileName: map.fileName,
      },
      position: refPanel ? { referencePanel: refPanel, direction } : undefined,
    });

    panel.api.setActive();
    api.layout(api.width, api.height);
    updateOpenPanels();
  }, [updateOpenPanels]);

  const closeMapTab = useCallback((folderPath: string | null, fileName: string) => {
    if (!apiRef.current) return;
    const mapPanelId = getMapPanelId(folderPath, fileName);
    const panel = apiRef.current.getPanel(mapPanelId);
    if (panel) {
      panel.api.close();
      updateOpenPanels();
    }
  }, [updateOpenPanels]);

  // A sash drag reports a change on every step: the layout is written once it rests (and when the page goes away).
  const layoutSave = useRef<(() => void) | null>(null);
  const layoutTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flushLayout = useCallback(() => {
    clearTimeout(layoutTimer.current);
    const save = layoutSave.current;
    layoutSave.current = null;
    save?.();
  }, []);
  useEffect(() => {
    window.addEventListener('pagehide', flushLayout);
    return () => {
      window.removeEventListener('pagehide', flushLayout);
      flushLayout();
    };
  }, [flushLayout]);

  const ensureEmptyCanvasRef = useRef<((api: DockviewApi) => void) | null>(null);
  /**
   * The "no map" placeholder tab, added when the last map tab goes away: in the group that tab leaves (`area`), so the map
   * area keeps its place and its size between the side columns.
   */
  const ensureEmptyCanvas = useCallback((api: DockviewApi, area?: IDockviewPanel['group']) => {
    if (api.getPanel('empty_canvas')) return;
    const rightRef =
      api.getPanel('tilesets') ||
      api.getPanel('preview') ||
      api.getPanel('activeSelection');
    const leftRef =
      api.getPanel('layers') ||
      api.getPanel('maps');

    api.addPanel({
      id: 'empty_canvas',
      component: 'emptyCanvas',
      title: 'MAP',
      params: {},
      position: area
        ? { referenceGroup: area, direction: 'within' }
        : rightRef
        ? { referencePanel: rightRef, direction: 'left' }
        : leftRef
        ? { referencePanel: leftRef, direction: 'right' }
        : undefined,
    });
  }, []);
  ensureEmptyCanvasRef.current = ensureEmptyCanvas;

  const onReady = useCallback((event: DockviewReadyEvent) => {
    const api = event.api;
    apiRef.current = api;

    // The layout you left (tabs, sizes, what is open), or the default one when there is none or it no longer loads.
    const saved = readSavedLayout();
    let restored = false;
    if (saved && typeof api.fromJSON === 'function') {
      try {
        api.fromJSON(withMapAreaBetweenColumns(saved));
        restored = !!api.getPanel('inspector') || api.panels.length > 0;
      } catch {
        restored = false;
      }
      if (!restored) {
        api.clear();
        writeSavedLayout(null);
      }
    }
    if (restored) {
      if (!api.panels.some((p) => isMapPanelId(p.id) || p.id === 'empty_canvas')) ensureEmptyCanvasRef.current?.(api);
      for (const id of [...RETIRED_PANELS, EVENTS_PANEL]) api.getPanel(id)?.api.close();
      // A layout saved before the properties panel moved to the right column gets it there.
      const right = api.getPanel('images') ?? api.getPanel('collision') ?? api.getPanel('tilesets');
      if (!api.getPanel('inspector') && !wasClosed('inspector') && right) api.addPanel({ id: 'inspector', component: 'inspector', title: 'PROPERTIES', position: { referencePanel: right, direction: 'above' } });
      // Panels renamed since the layout was saved show their current title.
      for (const [id, title] of Object.entries(RENAMED_PANELS)) api.getPanel(id)?.api.setTitle(title);
      // A layout saved before the collision panel existed gets it in the right column, like the images panel.
      const besideRight = api.getPanel('images') ?? api.getPanel('inspector') ?? api.getPanel('tilesets');
      if (!api.getPanel('collision') && !wasClosed('collision') && besideRight) {
        api.addPanel({ id: 'collision', component: 'collision', title: 'COLLISION', position: { referencePanel: besideRight, direction: 'below' } });
      }
      // ...and one saved before the Terrains panel existed gets it below the tileset panels.
      const belowTiles = api.getPanel('activeSelection') ?? api.getPanel('preview') ?? api.getPanel('tilesets') ?? api.getPanel('inspector');
      if (!api.getPanel('terrains') && !wasClosed('terrains') && belowTiles) {
        api.addPanel({ id: 'terrains', component: 'terrains', title: 'TERRAINS', position: { referencePanel: belowTiles, direction: 'below' } });
      }
      // ...and one saved before the Patterns panel, below the Terrains panel.
      const belowTerrains = api.getPanel('terrains') ?? belowTiles;
      if (!api.getPanel('patterns') && !wasClosed('patterns') && belowTerrains) {
        api.addPanel({ id: 'patterns', component: 'patterns', title: 'PATTERNS', position: { referencePanel: belowTerrains, direction: 'below' } });
      }
      lastView.current = null;
      applyRightFocus(api, optionsRef.current.rightFocus, optionsRef.current.paintProperties);
    } else {
      buildDefaultLayout(api);
      applyDefaultSizes(api);
      requestAnimationFrame(() => {
        applyDefaultSizes(api);
      });
    }

    if (typeof api.onDidLayoutChange === 'function' && typeof api.toJSON === 'function') {
      api.onDidLayoutChange(() => {
        layoutSave.current ??= () => {
          try {
            writeSavedLayout(api.toJSON());
          } catch {
            // a half-built layout during a reset: the next change saves it
          }
        };
        clearTimeout(layoutTimer.current);
        layoutTimer.current = setTimeout(flushLayout, LAYOUT_SAVE_MS);
      });
    }

    api.onDidAddPanel((panel) => {
      if (panel?.id && ALL_PANELS.some((p) => p.id === panel.id)) noteClosed(panel.id, false);
      updateOpenPanels();
    });

    api.onDidActivePanelChange((event) => {
      const panel = event?.panel;
      if (!panel) return;
      if (isMapPanelId(panel.id)) {
        const parsed = parseMapPanelId(panel.id);
        if (parsed) {
          const currentActive = optionsRef.current.activeMap;
          if (
            !currentActive ||
            currentActive.fileName !== parsed.fileName ||
            (currentActive.folderPath || null) !== parsed.folderPath
          ) {
            showTab(panel);
          }
        }
      }
    });

    api.onDidRemovePanel((panel) => {
      previewTab.closed(panel.id);
      if (panel.id === EVENTS_PANEL) optionsRef.current.onEventsClosed?.();
      updateOpenPanels();
      if (!isMapPanelId(panel.id)) return;
      const parsed = parseMapPanelId(panel.id);
      if (parsed) optionsRef.current.onTabClosed?.(parsed.folderPath, parsed.fileName);
      const currentActive = optionsRef.current.activeMap;
      const wasActive =
        !!parsed &&
        !!currentActive &&
        currentActive.fileName === parsed.fileName &&
        (currentActive.folderPath || null) === parsed.folderPath;
      const remainingMapPanels = api.panels.filter((p) => isMapPanelId(p.id));

      if (wasActive && remainingMapPanels.length > 0) {
        const nextPanel = remainingMapPanels[0];
        showTab(nextPanel);
        nextPanel.api.setActive();
        return;
      }

      if (remainingMapPanels.length === 0) {
        if (wasActive) optionsRef.current.onClearActiveMap?.();
        // The map may already have been deactivated (deleted) before its tab went away: still leave a placeholder.
        // Dockview tells this before it drops the emptied group, which stays because the placeholder is in it by then.
        ensureEmptyCanvas(api, panel.group);
      }
    });

    updateOpenPanels();
  }, [buildDefaultLayout, applyDefaultSizes, applyRightFocus, updateOpenPanels, ensureEmptyCanvas, showTab, flushLayout]);

  // Sync activeMap tab when the active map *identity* changes from outside
  // (content edits produce a new activeMap object on every stroke and must not re-run this).
  const activeMapFile = activeMap?.fileName;
  const activeMapFolder = activeMap?.folderPath;
  useEffect(() => {
    const current = optionsRef.current.activeMap;
    if (current && apiRef.current) {
      openMapTab(current);
    }
  }, [activeMapFile, activeMapFolder, openMapTab]);

  // A map that disappears from the project (deleted, or its folder was) closes its tab. Only maps that were
  // in the previous list count, so the empty list before the first load never closes anything.
  const knownMapIds = useRef<Set<string>>(new Set());
  const reconciled = useRef(false);
  useEffect(() => {
    const api = apiRef.current;
    const present = new Set(maps.map((m) => getMapPanelId(m.folderPath || null, m.fileName)));
    const gone = [...knownMapIds.current].filter((id) => !present.has(id));
    knownMapIds.current = present;
    if (!api) return;
    for (const id of gone) {
      const panel = api.getPanel(id);
      if (panel) panel.api.close();
    }
    if (reconciled.current || !mapsLoaded) return;
    reconciled.current = true;
    // A restored layout may hold tabs of maps that are gone since (scene tabs are checked when they are shown); and the
    // map or scene whose tab was in front opens again.
    const isSceneTab = (id: string) => parseMapPanelId(id)?.folderPath === SCENE_DOC_FOLDER;
    for (const panel of api.panels.filter((p) => isMapPanelId(p.id) && !present.has(p.id) && !isSceneTab(p.id))) panel.api.close();
    if (!optionsRef.current.activeMap) {
      const front = api.panels.find((p) => isMapPanelId(p.id) && p.api.isActive) ?? api.panels.find((p) => isMapPanelId(p.id) && p.api.isVisible);
      if (front) showTab(front);
    }
  }, [maps, mapsLoaded, openPanels, showTab]);

  // The right sidebar follows the selection: the tileset panels (or the Terrains panel) only for a painted layer, the Graphics
  // panel for a sprite, the Collision panel for a StaticBody or an Area; anything else (or nothing) shows the properties panel
  // alone. Also re-applied after a layout reset.
  useEffect(() => {
    if (apiRef.current) applyRightFocus(apiRef.current, rightFocus, paintProperties);
  }, [rightFocus, paintProperties, openPanels, applyRightFocus]);

  // The event editor: a panel under the map (the tab in front), opened while an entity's event is being edited.
  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    const panel = api.getPanel(EVENTS_PANEL);
    if (!eventsTitle) {
      if (panel) {
        const h = panel.group.api.height;
        if (h > 0) eventsHeight = h;
        panel.api.close();
      }
      return;
    }
    if (panel) {
      panel.api.setTitle(eventsTitle);
      return;
    }
    const isCanvas = (p: IDockviewPanel) => isMapPanelId(p.id) || p.id === 'empty_canvas';
    const reference = api.panels.find((p) => isCanvas(p) && p.api.isVisible) ?? api.panels.find(isCanvas);
    const added = api.addPanel({
      id: EVENTS_PANEL,
      component: EVENTS_PANEL,
      title: eventsTitle,
      ...(reference ? { position: { referencePanel: reference, direction: 'below' as const } } : {}),
    });
    const height = eventsHeight ?? Math.round(api.height * 0.5);
    added.api.setSize({ height });
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(() => added.api.setSize({ height }));
    updateOpenPanels();
  }, [eventsTitle, updateOpenPanels]);

  const openPanel = useCallback((id: PanelId | string) => {
    if (!apiRef.current) return;
    const api = apiRef.current;
    const existing = api.getPanel(id);
    if (existing) {
      existing.api.setActive();
      return;
    }

    const placement = PANEL_PLACEMENT[id];
    if (placement?.edge) {
      const panel = api.addPanel({ id, component: id, title: placement.title, position: { direction: placement.edge } });
      panel.api.setSize({ width: Math.max(280, Math.round(api.width * 0.18)) });
    } else if (placement) {
      const firstMapPanel = api.panels.find((p) => isMapPanelId(p.id))?.id ?? null;
      const position = panelPosition(placement, (other) => !!api.getPanel(other), firstMapPanel);
      const reference = position && api.getPanel(position.referencePanel);
      const panel = api.addPanel({ id, component: id, title: placement.title, ...(position && reference ? { position: { referencePanel: reference, direction: position.direction } } : {}) });
      // (below the Scene panel it takes a third of the column, not half)
      if (id === 'history' && api.height > 0) panel.api.setSize({ height: Math.round(api.height * 0.26) });
    } else if (id === 'canvas') {
      const { activeMap, maps } = optionsRef.current;
      const map = activeMap ?? maps?.[0];
      if (map) openMapTab(map);
    }

    api.layout(api.width, api.height);
    updateOpenPanels();
  }, [openMapTab, updateOpenPanels]);

  const closePanel = useCallback((id: string) => {
    if (!apiRef.current) return;
    const panel = apiRef.current.getPanel(id);
    if (panel) {
      noteClosed(id, true);
      panel.api.close();
      updateOpenPanels();
    }
  }, [updateOpenPanels]);

  const togglePanel = useCallback((id: string) => {
    if (!apiRef.current) return;
    const panel = apiRef.current.getPanel(id);
    if (panel) {
      noteClosed(id, true);
      panel.api.close();
      updateOpenPanels();
    } else {
      openPanel(id);
    }
  }, [openPanel, updateOpenPanels]);

  // The panels of the right column that fit what is selected: only these can be seen now (the View menu greys the others).
  const rightShown = useMemo(() => rightView(rightFocus, true).map(([id]) => id), [rightFocus]);

  const isPanelOpen = useCallback((id: string) => openPanels.includes(id), [openPanels]);

  const resetLayout = useCallback(() => {
    if (!apiRef.current) return;
    writeSavedLayout(null);
    apiRef.current.clear();
    buildDefaultLayout(apiRef.current);
    applyDefaultSizes(apiRef.current);
    requestAnimationFrame(() => {
      if (apiRef.current) applyDefaultSizes(apiRef.current);
    });
    updateOpenPanels();
  }, [buildDefaultLayout, applyDefaultSizes, updateOpenPanels]);

  // IPC and Custom Window Events
  useEffect(() => {
    const unsubToggle = window.electronAPI?.onTogglePanel?.((panelId: string) => {
      togglePanel(panelId);
    });
    const unsubReset = window.electronAPI?.onResetLayout?.(() => {
      resetLayout();
    });

    const handleCustomToggle = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) togglePanel(detail);
    };
    const handleCustomReset = () => {
      resetLayout();
    };

    // Alt+<letter> toggles the panel that lists that shortcut (see ALL_PANELS). Uses `code`, because Alt
    // changes `key` on macOS, and runs before the editor's single-key tool shortcuts.
    const handleShortcut = (e: KeyboardEvent) => {
      if (!shownRef.current || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      const info = ALL_PANELS.find(
        (p) => p.id !== 'canvas' && p.shortcut && e.code === `Key${p.shortcut.slice(-1).toUpperCase()}`
      );
      if (!info) return;
      e.preventDefault();
      e.stopPropagation();
      togglePanel(info.id);
    };

    window.addEventListener('editor:toggle-panel', handleCustomToggle);
    window.addEventListener('editor:reset-layout', handleCustomReset);
    window.addEventListener('keydown', handleShortcut, true);

    return () => {
      unsubToggle?.();
      unsubReset?.();
      window.removeEventListener('editor:toggle-panel', handleCustomToggle);
      window.removeEventListener('editor:reset-layout', handleCustomReset);
      window.removeEventListener('keydown', handleShortcut, true);
    };
  }, [togglePanel, resetLayout, shownRef]);

  return {
    apiRef,
    openPanels,
    onReady,
    openPanel,
    closePanel,
    togglePanel,
    resetLayout,
    openMapTab,
    closeMapTab,
    isPanelOpen,
    rightShown,
  };
}

