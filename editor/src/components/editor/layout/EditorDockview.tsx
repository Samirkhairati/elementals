import React, { useCallback, useMemo } from 'react';
import { DockviewReact, DockviewDefaultTab } from 'dockview-react';
import { IDockviewPanelHeaderProps } from 'dockview';
import 'dockview/dist/styles/dockview.css';
import './DockviewTheme.css';

import { EditorExtensionProvider, useEditorSelector, type EditorContextValue } from './EditorContext';
import { dockviewComponents } from './dockview/PanelWrappers';
import { DefaultHeaderActions } from './dockview/HeaderActions';
import { useDockviewLayout } from './dockview/useDockviewLayout';
import { isMapPanelId, parseMapPanelId } from './dockview/types';
import { SCENE_DOC_FOLDER } from '@/lib/sceneDocument';
import { mapKey, mapSaveQueue } from '@/lib/saveQueue';
import { Package } from 'lucide-react';
import { sceneIndex } from '@/lib/sceneIndex';
import { useLookView } from '@/lib/look/lookView';
import { EditorTopToolbar } from './EditorTopToolbar';
import { usePicturePickerOpen } from '@/lib/picturePickerEvent';
import { useShortcuts } from '@/hooks/useShortcuts';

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
  if (!scene) return <DockviewDefaultTab {...props} hideClose={!isMap} />;
  // A scene opened in its own tab: its icon, its id, and a dot while its edits are not written yet.
  return (
    <div className="flex h-full items-center" data-testid="scene-tab" title={`Scene ${parsed?.fileName}`}>
      <Package className="ml-2.5 mr-1 size-3.5 shrink-0 text-primary/80" aria-hidden />
      <DockviewDefaultTab {...props} />
      {unsaved && <span className="mr-1 size-1.5 shrink-0 rounded-full bg-primary" data-testid="scene-tab-unsaved" aria-label="Unsaved changes" />}
    </div>
  );
};

const selectDockInputs = (c: EditorContextValue) => {
  const primary = c.selectionView.primaryId ? c.activeMap?.nodes && sceneIndex(c.activeMap.nodes).byId.get(c.selectionView.primaryId)?.node : undefined
  return {
    maps: c.documents,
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
  };
};

export function EditorDockview() {
  const parentCtx = useEditorSelector(selectDockInputs);
  const pickerOpen = usePicturePickerOpen();
  // The map's look is open (its Look row in the Scene panel) while no node is selected.
  const mapLookOpen = useLookView().pinned?.kind === 'map' && parentCtx.nothingSelected;
  const {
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
    onClearActiveMap: parentCtx.onClearActiveMap,
    entityFocus: parentCtx.entityFocus || mapLookOpen,
    imageFocus: parentCtx.imageFocus || pickerOpen,
    collisionFocus: parentCtx.collisionFocus,
  });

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
        <div className="flex-1 w-full h-full overflow-hidden min-h-0">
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


