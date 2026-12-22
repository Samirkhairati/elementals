import React, { useCallback, useMemo, useRef } from 'react';
import { DockviewReact, DockviewDefaultTab } from 'dockview-react';
import { IDockviewPanelHeaderProps } from 'dockview';
import 'dockview/dist/styles/dockview.css';
import './DockviewTheme.css';

import { EditorExtensionProvider, useEditorSelector, type EditorContextValue } from './EditorContext';
import { dockviewComponents } from './dockview/PanelWrappers';
import { DefaultHeaderActions } from './dockview/HeaderActions';
import { useDockviewLayout } from './dockview/useDockviewLayout';
import { useDockResize } from './dockview/useDockResize';
import { isMapPanelId, parseMapPanelId } from './dockview/types';
import { SCENE_DOC_FOLDER } from '@/lib/sceneDocument';
import { mapKey, mapSaveQueue } from '@/lib/saveQueue';
import { Package } from 'lucide-react';
import { previewTab, useIsPreviewTab } from '@/lib/previewTab';
import { cn } from '@/lib/utils';
import { sceneIndex } from '@/lib/sceneIndex';
import { isCellLayer } from '../../../../../shared/sceneTree';
import { useLookView } from '@/lib/look/lookView';
import { EditorTopToolbar } from './EditorTopToolbar';
import { usePicturePickerOpen } from '@/lib/picturePickerEvent';
import { useShortcuts } from '@/hooks/useShortcuts';
import { eventPanel, useEventPanel } from '@/lib/eventPanel';
import { usePaintProperties } from '@/lib/paintSidebar';

/** True while a scene tab has edits waiting to be written (they are, shortly after each change). */
function useUnsaved(key: string | null): boolean {
  const [unsaved, setUnsaved] = React.useState(false);
  React.useEffect(() => {
    if (!key) return;
    const poll = () => setUnsaved(mapSaveQueue.hasPending(key));
    poll();
    const timer = setInterval(poll, 150);
    return () => clearInterval(timer);
  }, [key]);
  return !!key && unsaved;
}

const TabHeaderComponent = (props: IDockviewPanelHeaderProps) => {
  const isMap = isMapPanelId(props.api.id);
  const parsed = isMap ? parseMapPanelId(props.api.id) : null;
  const scene = parsed?.folderPath === SCENE_DOC_FOLDER;
  const unsaved = useUnsaved(scene && parsed ? mapKey(parsed) : null);
  // The preview tab (lib/previewTab.ts): its title in italics until it is kept (a double-click on it keeps it).
  const preview = useIsPreviewTab(props.api.id);
  if (!isMap) return <DockviewDefaultTab {...props} hideClose />;
  return (
    <div
      className={cn('flex h-full items-center', preview && 'italic')}
      data-testid={scene ? 'scene-tab' : 'map-tab'}
      data-preview={preview ? 'true' : undefined}
      title={scene ? `Scene ${parsed?.fileName}${preview ? ' (preview: edit it or double-click to keep the tab)' : ''}` : preview ? 'Preview: edit it or double-click to keep the tab' : undefined}
      onDoubleClick={() => previewTab.keep(props.api.id)}
    >
      {/* A scene opened in its own tab: its icon, its id, and a dot while its edits are not written yet. */}
      {scene && <Package className="ml-2.5 mr-1 size-3.5 shrink-0 text-primary/80" aria-hidden />}
      <DockviewDefaultTab {...props} />
      {unsaved && <span className="mr-1 size-1.5 shrink-0 rounded-full bg-primary" data-testid="scene-tab-unsaved" aria-label="Unsaved changes" />}
    </div>
  );
};

const selectDockInputs = (c: EditorContextValue) => {
  const primary = c.selectionView.primaryId ? c.activeMap?.nodes && sceneIndex(c.activeMap.nodes).byId.get(c.selectionView.primaryId)?.node : undefined
  return {
    maps: c.documents,
    mapsLoaded: c.mapsLoaded,
    onOpenScene: c.restoreScene,
    activeMap: c.activeMap,
    onTabClosed: c.onTabClosed,
    onSelectMap: c.onSelectMap,
    onClearActiveMap: c.onClearActiveMap,
    openLook: c.openLook,
    // The Properties panel alone: an entity (its components) or a Look (the look editor).
    entityFocus: !!c.selectedEntityId || primary?.type === 'look',
    nothingSelected: !primary,
    // The Graphics panel: only while a sprite is picked or one is being placed (or chosen, below).
    imageFocus: primary?.type === 'picture' || !!c.pendingImage,
    // The Collision panel: a StaticBody or an entity's Area is the active layer.
    collisionFocus: c.activeLayerType === 'collision' || c.activeLayerType === 'area' || c.activeLayerType === 'body',
    // The tileset panels (browser, tileset, active selection): only while a painted layer (a TileMap, the terrain...) is selected.
    tileFocus: c.toolContext === 'tiles' && !!primary && isCellLayer(primary),
    // ...painting terrains: the Terrains panel instead.
    terrainFocus: c.paintSource === 'terrains',
    patternFocus: c.paintSource === 'patterns',
  };
};

export function EditorDockview() {
  const parentCtx = useEditorSelector(selectDockInputs);
  const pickerOpen = usePicturePickerOpen();
  const paintProperties = usePaintProperties();
  const events = useEventPanel();
  const closeEvents = useCallback(() => eventPanel.close(), []);
  // The map's look is open (its Look row in the Scene panel) while no node is selected.
  const mapLookOpen = useLookView().pinned?.kind === 'map' && parentCtx.nothingSelected;
  const {
    apiRef,
    onReady,
    openPanels,
    openPanel,
    closePanel,
    togglePanel,
    resetLayout,
    openMapTab,
    closeMapTab,
    isPanelOpen,
  } = useDockviewLayout({
    maps: parentCtx.maps,
    onTabClosed: parentCtx.onTabClosed,
    activeMap: parentCtx.activeMap,
    onSelectMap: parentCtx.onSelectMap,
    onOpenScene: parentCtx.onOpenScene,
    mapsLoaded: parentCtx.mapsLoaded,
    onClearActiveMap: parentCtx.onClearActiveMap,
    entityFocus: parentCtx.entityFocus || mapLookOpen,
    imageFocus: parentCtx.imageFocus || pickerOpen,
    collisionFocus: parentCtx.collisionFocus,
    tileFocus: parentCtx.tileFocus,
    terrainFocus: parentCtx.terrainFocus,
    patternFocus: parentCtx.patternFocus,
    paintProperties,
    eventsTitle: events.owner ? events.title : null,
    onEventsClosed: closeEvents,
  });

  const dockBox = useRef<HTMLDivElement>(null);
  useDockResize(dockBox, apiRef);

  // Ctrl / Cmd+W closes the map (or scene) tab being edited, like a code editor's tab.
  const openMap = parentCtx.activeMap;
  useShortcuts({
    'tab.close': (e) => {
      e.preventDefault();
      if (openMap) closeMapTab(openMap.folderPath, openMap.fileName);
    },
  });

  const { openLook } = parentCtx;
  // The Look panel is the Properties panel showing a Look node: "open the Look panel" selects the selection's Look.
  const openPanelOrLook = useCallback((id: string) => (id === 'look' ? openLook() : openPanel(id)), [openLook, openPanel]);
  const layoutValue = useMemo(
    () => ({
      openPanels,
      openPanel: openPanelOrLook,
      closePanel,
      togglePanel,
      resetLayout,
      openMapTab,
      closeMapTab,
      isPanelOpen,
    }),
    [openPanels, openPanelOrLook, closePanel, togglePanel, resetLayout, openMapTab, closeMapTab, isPanelOpen]
  );

  return (
    <EditorExtensionProvider extension={layoutValue}>
      <div className="flex flex-col flex-1 w-full h-full overflow-hidden">
        <EditorTopToolbar mode="map" />
        <div ref={dockBox} className="flex-1 w-full h-full overflow-hidden min-h-0">
          <DockviewReact
            components={dockviewComponents}
            onReady={onReady}
            className="dockview-theme-elementals"
            defaultTabComponent={TabHeaderComponent}
            rightHeaderActionsComponent={DefaultHeaderActions}
          />
        </div>
      </div>
    </EditorExtensionProvider>
  );
}


