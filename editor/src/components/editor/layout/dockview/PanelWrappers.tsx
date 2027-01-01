import { describeBindings } from '@/lib/shortcuts';
import { useBindings } from '@/store/shortcutStore';
import React, { useMemo, useCallback } from 'react';
import { IDockviewPanelProps } from 'dockview-react';
import { useEditorSelector, type EditorContextValue } from '../EditorContext';
import type { MapData, TileSelection } from '@/types/editor';

import { MapsPanel } from '@/components/editor/panels/MapsPanel';
import { previewTab } from '@/lib/previewTab';
import { eventPanel } from '@/lib/eventPanel';
import { SCENE_DOC_FOLDER, sceneAsMap } from '@/lib/sceneDocument';
import { resolveScene } from '@/lib/sceneLibrary';
import { useSceneDocuments } from '@/lib/projectDocuments';
import { getMapPanelId } from './types';
import { SceneTree } from '@/components/editor/panels/SceneTree';
import { CollisionPanel } from '@/components/editor/panels/CollisionPanel';
import { HistoryPanel } from '@/components/editor/panels/HistoryPanel';
import { PropertiesPanel } from '@/components/editor/panels/PropertiesPanel';
import { ImagesPanel } from '@/components/editor/panels/ImagesPanel';
import { TilesetsPanel } from '@/components/editor/panels/TilesetsPanel';
import { TilesetPreview } from '@/components/editor/panels/TilesetPreview';
import { ActiveSelectionPanel } from '@/components/editor/panels/ActiveSelectionPanel';
import { TerrainsPanel } from '@/components/editor/panels/TerrainsPanel';
import { PatternsPanel } from '@/components/editor/panels/PatternsPanel';
import { useSceneLibrary } from '@/lib/sceneLibrary';
import { PaintSourceTabs } from '@/components/editor/panels/PaintSourceTabs';
import { CellSizeHint, LeftOutNote } from '@/components/editor/ui/cellSize';
import { offeredTilesets } from '@/lib/cellSizeLayers';
import { DatabasePanel } from '@/components/editor/panels/DatabasePanel';
import { useViewActive } from '@/lib/viewActive';
import { usePanelShown } from '@/hooks/editor/canvas/useStageShown';
import { MapCanvas } from '@/components/editor/canvas/MapCanvas';
import { KeepScroll } from '@/components/editor/ui/KeepScroll';

// Stable no-op used as a placeholder for callbacks on inactive canvases.
// Defined at module scope so it's the same reference every render — avoids
// creating new arrow functions inside CanvasWrapper on every tick.
const noop = () => {};

// Each wrapper subscribes only to the context fields it passes down. Selectors live at module
// scope (stable identity); results are compared shallowly, so unrelated context changes
// (e.g. entities while painting) do not re-render the panel.

const selectMaps = (c: EditorContextValue) => ({
  setFocusedDomain: c.setFocusedDomain,
  maps: c.maps,
  documents: c.documents,
  openScene: c.openScene,
  renameScene: c.renameScene,
  setConfirmDialog: c.setConfirmDialog,
  mapFolders: c.mapFolders,
  activeMap: c.activeMap,
  expandedMapFolders: c.expandedMapFolders,
  toggleMapFolder: c.toggleMapFolder,
  setCreateMapData: c.setCreateMapData,
  setCreateMapDialog: c.setCreateMapDialog,
  setCreateMapFolderName: c.setCreateMapFolderName,
  setCreateMapFolderDialog: c.setCreateMapFolderDialog,
  setRenameInput: c.setRenameInput,
  setRenameDialog: c.setRenameDialog,
  handleDeleteMapFolder: c.handleDeleteMapFolder,
  handleDeleteMap: c.handleDeleteMap,
  handleExportMap: c.handleExportMap,
  handleExportMapToGame: c.handleExportMapToGame,
  handleResizeMap: c.handleResizeMap,
  handleConvertMaps: c.handleConvertMaps,
  handleMapSettings: c.handleMapSettings,
  handleMapDrop: c.handleMapDrop,
  onSelectMap: c.onSelectMap,
});

export function MapsWrapper(_props: IDockviewPanelProps) {
  const ctx = useEditorSelector(selectMaps);
  const openIds = useMemo(() => new Set(ctx.documents.flatMap((d) => (d.scene ? [d.scene.id] : []))), [ctx.documents]);
  return (
    <div
      onClick={() => ctx.setFocusedDomain('maps')}
      className="ed-panel-body h-full"
    >
      <MapsPanel
        maps={ctx.maps}
        mapFolders={ctx.mapFolders}
        activeMap={ctx.activeMap}
        expandedMapFolders={ctx.expandedMapFolders}
        toggleMapFolder={ctx.toggleMapFolder}
        setCreateMapData={ctx.setCreateMapData}
        setCreateMapDialog={ctx.setCreateMapDialog}
        setCreateMapFolderName={ctx.setCreateMapFolderName}
        setCreateMapFolderDialog={ctx.setCreateMapFolderDialog}
        setRenameInput={ctx.setRenameInput}
        setRenameDialog={ctx.setRenameDialog}
        handleDeleteMapFolder={ctx.handleDeleteMapFolder}
        handleDeleteMap={ctx.handleDeleteMap}
        handleExportMap={ctx.handleExportMap}
        handleExportMapToGame={ctx.handleExportMapToGame}
        handleResizeMap={ctx.handleResizeMap}
        handleConvertMaps={ctx.handleConvertMaps}
        handleMapSettings={ctx.handleMapSettings}
        handleMapDrop={ctx.handleMapDrop}
        onSelectMap={ctx.onSelectMap}
        keepMap={(m) => previewTab.keep(getMapPanelId(m.folderPath, m.fileName))}
        scenes={{
          keepScene: (id) => previewTab.keep(getMapPanelId(SCENE_DOC_FOLDER, id)),
          openScene: ctx.openScene,
          documents: ctx.documents,
          openIds,
          activeId: ctx.activeMap?.scene?.id,
          renameScene: ctx.renameScene,
          setConfirmDialog: ctx.setConfirmDialog,
          exportLevel: (id) => {
            // the open tab (with its latest edits) when there is one, else the file
            const open = ctx.documents.find((d) => d.scene?.id === id)
            const file = open ? null : resolveScene(id)
            const doc = open ?? (file ? sceneAsMap(id, file) : null)
            if (doc) ctx.handleExportMapToGame(doc)
          },
        }}
      />
    </div>
  );
}

/** The Scene panel (dock panel `layers`, so saved layouts keep working): the map's scene tree. */
export function LayersWrapper(_props: IDockviewPanelProps) {
  return (
    <div
      className="ed-panel-body h-full"
      data-testid="scene-panel"
    >
      <SceneTree />
    </div>
  );
}

/** A panel that no longer exists (the entity list is part of the Layers panel): old saved layouts still name it, and it is closed once restored. */
function RetiredPanel(_props: IDockviewPanelProps) {
  return null;
}

/** The Properties panel: the top of the right sidebar, always shown (see useDockviewLayout). */
export function InspectorWrapper(_props: IDockviewPanelProps) {
  return (
    <div className="ed-side-body" data-testid="properties-scroll">
      <KeepScroll />
      <PropertiesPanel />
    </div>
  );
}

/** The steps that can be taken back (View menu › Panels › History). */
export function HistoryWrapper(_props: IDockviewPanelProps) {
  return (
    <div className="ed-panel-body h-full overflow-y-auto" data-testid="history-panel">
      <HistoryPanel />
    </div>
  );
}

/** The event editor (under the canvas): the selected entity's Event card renders it in here (lib/eventPanel.ts). */
export function EventsWrapper(_props: IDockviewPanelProps) {
  const setHost = React.useCallback((el: HTMLDivElement | null) => eventPanel.setHost(el), []);
  return <div ref={setHost} className="flex h-full min-h-0 flex-col overflow-hidden" data-testid="events-panel" />;
}

/** The right sidebar while a collision layer is active (see useDockviewLayout). */
export function CollisionWrapper(_props: IDockviewPanelProps) {
  return (
    <div className="ed-side-body" data-testid="collision-scroll">
      <KeepScroll />
      <CollisionPanel />
    </div>
  );
}

/** The right sidebar while an image layer is active (see useDockviewLayout). */
export function ImagesWrapper(_props: IDockviewPanelProps) {
  return (
    <div className="ed-side-body" data-testid="images-scroll">
      <KeepScroll />
      <ImagesPanel />
    </div>
  );
}

const selectCanvas = (c: EditorContextValue) => ({
  activeMap: c.activeMap,
  maps: c.documents,
  onSelectMap: c.onSelectMap,
  activeTool: c.activeTool,
  paintMode: c.paintMode,
  tilesets: c.tilesets,
  // Painting terrains paints one cell at a time: the canvas shows a one-cell brush (none until a terrain is picked).
  tileSelection: c.paintSource === 'terrains' ? (c.autotileSet ? TERRAIN_STAMP : null) : c.brushSelection,
  setTileSelection: c.setTileSelection,
  activeLayerId: c.activeLayerId,
  isPainting: c.isPainting,
  setIsPainting: c.setIsPainting,
  paintStartPos: c.paintStartPos,
  setPaintStartPos: c.setPaintStartPos,
  handlePaint: c.handlePaint,
  handlePaintBucket: c.handlePaintBucket,
  handleRectangleFill: c.handleRectangleFill,
  handleCommit: c.handleCommit,
  selectedEntityId: c.selectedEntityId,
  setSelectedEntityId: c.setSelectedEntityId,
  placeNodeAt: c.placeNodeAt,
  showGrid: c.showGrid,
  snapToGrid: c.snapToGrid,
  snapEntityPos: c.snapEntityPos,
  pendingPlacement: c.pendingPlacement,
  commitPlacement: c.commitPlacement,
  cancelPlacement: c.cancelPlacement,
  handleCreateEntity: c.handleCreateEntity,
  addPlacedNode: c.addPlacedNode,
  handleDuplicateEntity: c.handleDuplicateEntity,
  handleDeleteEntity: c.handleDeleteEntity,
  handleUpdateComponentProp: c.handleUpdateComponentProp,
  handleUpdateComponentProps: c.handleUpdateComponentProps,
  pinSelection: c.pinSelection,
  selectedLayerIds: c.selectedLayerIds,
  pendingImage: c.pendingImage,
  cancelImagePlacement: c.cancelImagePlacement,
  selectedImageId: c.selectedImageId,
  clearSelection: c.clearSelection,
  pickedImageIds: c.pickedImageIds,
  selectImage: c.selectImage,
  moveImages: c.moveImages,
  resizingImageId: c.resizingImageId,
  placeMultiple: c.placeMultiple,
  setActiveLayerId: c.setActiveLayerId,
  addImage: c.addImage,
  updateImage: c.updateImage,
  setCollisionShapes: c.setCollisionShapes,
  moveCollisionTiles: c.moveCollisionTiles,
  moveCollisionLayer: c.moveCollisionLayer,
  setMapBounds: c.setMapBounds,
  deleteNodes: c.deleteNodes,
});

export function CanvasWrapper(props: IDockviewPanelProps) {
  const ctx = useEditorSelector(selectCanvas);
  const folderPath = props.params?.folderPath ?? null;
  const fileName = props.params?.fileName ?? '';

  const isActive =
    ctx.activeMap !== null &&
    ctx.activeMap.fileName === fileName &&
    (ctx.activeMap.folderPath || null) === (folderPath || null);

  const panelShown = usePanelShown(props.api);
  const isShown = useViewActive() && panelShown;

  const targetMap = useMemo(() => {
    if (isActive) return ctx.activeMap;
    return (
      ctx.maps.find(
        (m: MapData) =>
          m.fileName === fileName && (m.folderPath || null) === (folderPath || null)
      ) || null
    );
  }, [isActive, ctx.activeMap, ctx.maps, fileName, folderPath]);

  const { addImage, updateImage, activeLayerId, pendingImage } = ctx;
  const placeKeys = describeBindings('image.placeMultiple', useBindings());
  // Placement keeps going (Esc or a right-click ends it) so a row of trees is a row of clicks.
  const commitImagePlacement = useCallback(
    (x: number, y: number) => {
      if (activeLayerId && pendingImage) addImage(activeLayerId, { ...pendingImage, x, y })
    },
    [addImage, activeLayerId, pendingImage]
  );
  const moveImage = useCallback(
    (layerId: string, imageId: string, x: number, y: number) => updateImage(layerId, imageId, { x, y }),
    [updateImage]
  );
  const resizeImage = useCallback(
    (layerId: string, imageId: string, change: { scale: number; x: number; y: number }) => updateImage(layerId, imageId, change),
    [updateImage]
  );

  const onSelectMap = ctx.onSelectMap;
  const handleActivate = useCallback(() => {
    if (!isActive && targetMap) {
      onSelectMap(targetMap);
      props.api.setActive();
    }
  }, [isActive, targetMap, onSelectMap, props.api]);

  return (
    <div
      className="h-full w-full flex flex-col"
      onPointerDownCapture={handleActivate}
    >
      <MapCanvas
        isActive={isActive}
        isShown={isShown}
        activeTool={ctx.activeTool}
        paintMode={ctx.paintMode}
        activeMap={targetMap}
        tilesets={ctx.tilesets}
        tileSelection={isActive ? ctx.tileSelection : null}
        setTileSelection={ctx.setTileSelection}
        activeLayerId={isActive ? ctx.activeLayerId : null}
        isPainting={isActive ? ctx.isPainting : false}
        setIsPainting={isActive ? ctx.setIsPainting : noop}
        paintStartPos={isActive ? ctx.paintStartPos : null}
        setPaintStartPos={isActive ? ctx.setPaintStartPos : noop}
        handlePaint={isActive ? ctx.handlePaint : noop}
        handlePaintBucket={isActive ? ctx.handlePaintBucket : noop}
        handleRectangleFill={isActive ? ctx.handleRectangleFill : noop}
        handleCommit={isActive ? ctx.handleCommit : noop}
        selectedEntityId={isActive ? ctx.selectedEntityId : null}
        setSelectedEntityId={isActive ? ctx.setSelectedEntityId : noop}
        moveEntity={isActive ? ctx.placeNodeAt : noop}
        showGrid={ctx.showGrid}
        snapToGrid={ctx.snapToGrid}
        snapEntityPos={ctx.snapEntityPos}
        pendingPlacement={ctx.pendingPlacement}
        commitPlacement={ctx.commitPlacement}
        cancelPlacement={ctx.cancelPlacement}
        createEntity={ctx.handleCreateEntity}
        placeNode={ctx.addPlacedNode}
        duplicateEntity={ctx.handleDuplicateEntity}
        deleteEntity={ctx.handleDeleteEntity}
        updateComponentProp={ctx.handleUpdateComponentProp}
        updateComponentProps={ctx.handleUpdateComponentProps}
        pinSelection={isActive ? ctx.pinSelection : false}
        selectedLayerIds={isActive ? ctx.selectedLayerIds : []}
        pendingImage={isActive ? ctx.pendingImage : null}
        commitImagePlacement={isActive ? commitImagePlacement : noop}
        cancelImagePlacement={isActive ? ctx.cancelImagePlacement : noop}
        selectedImageId={isActive ? ctx.selectedImageId : null}
        clearImageSelection={isActive ? () => ctx.setActiveLayerId(ctx.activeLayerId) : undefined}
        pickedImageIds={isActive ? ctx.pickedImageIds : undefined}
        selectImage={isActive ? ctx.selectImage : noop}
        moveImages={isActive ? ctx.moveImages : noop}
        onPlaceMultiple={isActive ? (imageId: string) => ctx.activeLayerId && ctx.placeMultiple(ctx.activeLayerId, imageId) : undefined}
        placeMultipleKeys={placeKeys}
        activateLayer={isActive ? ctx.setActiveLayerId : noop}
        moveImage={isActive ? moveImage : noop}
        resizingImageId={isActive ? ctx.resizingImageId : null}
        resizeImage={isActive ? resizeImage : noop}
        setCollisionShapes={isActive ? ctx.setCollisionShapes : undefined}
        moveCollisionTiles={isActive ? ctx.moveCollisionTiles : undefined}
        moveCollisionLayer={isActive ? ctx.moveCollisionLayer : undefined}
        setMapBounds={isActive ? ctx.setMapBounds : undefined}
        deleteCollisionItem={isActive ? (id: string) => ctx.deleteNodes([id]) : undefined}
      />
    </div>
  );
}

export function EmptyCanvasWrapper(_props: IDockviewPanelProps) {
  return (
    <div className="flex-1 h-full w-full flex flex-col items-center justify-center bg-[#1a1a1a] text-muted-foreground text-xs select-none p-8 text-center">
      <div className="p-5 rounded-xl bg-card/40 border border-border/40 shadow-sm max-w-sm flex flex-col items-center gap-2">
        <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center text-primary mb-1">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
            <line x1="8" y1="2" x2="8" y2="18" />
            <line x1="16" y1="6" x2="16" y2="22" />
          </svg>
        </div>
        <p className="font-semibold text-foreground text-sm">No Map Selected</p>
        <p className="text-muted-foreground/80 text-[11px] leading-relaxed">
          Select an existing map from the Maps panel on the left, or right-click to create a new map.
        </p>
      </div>
    </div>
  );
}

/** What the canvas brush shows while an autotile terrain is picked: one cell. */
const TERRAIN_STAMP: TileSelection = { width: 1, height: 1, tiles: [null] }

const selectPaintSource = (c: EditorContextValue) => ({
  paintSource: c.paintSource,
  setPaintSource: c.setPaintSource,
  cellSize: c.cellSize,
  setCellSize: c.setCellSize,
  tilesets: c.tilesets,
  // The tileset the brush paints from: the hint says when its tiles suit another cell size.
  brushTileset: c.paintSource === 'terrains' ? c.pickedTerrain?.tilesetId : c.tileSelection?.tiles.find((t) => t)?.tilesetId,
});
/** The TileMap panel's tabs (Tiles | Patterns | Terrains) on top of each paint panel. */
function PaintTabs() {
  const ctx = useEditorSelector(selectPaintSource);
  const tileset = ctx.tilesets?.find((t) => t.fileName === ctx.brushTileset);
  // What the panel below leaves out: the tilesets (with terrains, on that tab) not enabled for the active TileMap's cells.
  const listed = ctx.paintSource === 'patterns' ? [] : (ctx.tilesets ?? []).filter((t) => ctx.paintSource === 'tiles' || (t.autotiles?.length ?? 0) > 0);
  const left = listed.length - offeredTilesets(listed, [], ctx.cellSize).tilesets.length;
  return (
    <>
      <PaintSourceTabs value={ctx.paintSource} onChange={ctx.setPaintSource} />
      {tileset && ctx.cellSize != null && <CellSizeHint tileset={tileset} cellSize={ctx.cellSize} onUse={ctx.setCellSize} />}
      <div className="px-[var(--side-panel-pad)] pt-2 empty:hidden">
        <LeftOutNote count={left} what="tileset" size={ctx.cellSize} />
      </div>
    </>
  );
}

const selectTilesets = (c: EditorContextValue) => ({
  tilesets: c.tilesets,
  folders: c.folders,
  activeTileset: c.activeTileset,
  setActiveTileset: c.setActiveTileset,
  expandedFolders: c.expandedFolders,
  toggleFolder: c.toggleFolder,
  activeLayerType: c.activeLayerType,
  cellSize: c.cellSize,
});

export function TilesetsWrapper(_props: IDockviewPanelProps) {
  const ctx = useEditorSelector(selectTilesets);
  const offered = useMemo(() => offeredTilesets(ctx.tilesets, ctx.folders, ctx.cellSize), [ctx.tilesets, ctx.folders, ctx.cellSize]);
  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar-background">
      <PaintTabs />
      <div className="ed-side-body flex-1">
        <TilesetsPanel
          tilesets={offered.tilesets}
          folders={offered.folders}
          activeTileset={ctx.activeTileset}
          setActiveTileset={ctx.setActiveTileset}
          expandedFolders={ctx.expandedFolders}
          toggleFolder={ctx.toggleFolder}
          activeLayerType={ctx.activeLayerType}
        />
      </div>
    </div>
  );
}

const selectPreview = (c: EditorContextValue) => ({
  activeTileset: c.activeTileset,
  tilesetDimensions: c.tilesetDimensions,
  setTilesetDimensions: c.setTilesetDimensions,
  tileSelection: c.tileSelection,
  setTileSelection: c.setTileSelection,
  tilesetSelectionStart: c.tilesetSelectionStart,
  setTilesetSelectionStart: c.setTilesetSelectionStart,
  tilesetSelectionCurrent: c.tilesetSelectionCurrent,
  setTilesetSelectionCurrent: c.setTilesetSelectionCurrent,
  hoverTile: c.hoverTile,
  setHoverTile: c.setHoverTile,
  activeLayerType: c.activeLayerType,
});

export function PreviewWrapper(_props: IDockviewPanelProps) {
  const ctx = useEditorSelector(selectPreview);
  return (
    <div className="flex-1 overflow-hidden relative bg-muted/10 min-h-0 h-full">
      <TilesetPreview
        activeTileset={ctx.activeTileset}
        tilesetDimensions={ctx.tilesetDimensions}
        setTilesetDimensions={ctx.setTilesetDimensions}
        tileSelection={ctx.tileSelection}
        setTileSelection={ctx.setTileSelection}
        tilesetSelectionStart={ctx.tilesetSelectionStart}
        setTilesetSelectionStart={ctx.setTilesetSelectionStart}
        tilesetSelectionCurrent={ctx.tilesetSelectionCurrent}
        setTilesetSelectionCurrent={ctx.setTilesetSelectionCurrent}
        hoverTile={ctx.hoverTile}
        setHoverTile={ctx.setHoverTile}
        activeLayerType={ctx.activeLayerType}
      />
    </div>
  );
}

const selectActiveSelection = (c: EditorContextValue) => ({
  tileSelection: c.tileSelection,
  tilesets: c.tilesets,
  pinSelection: c.pinSelection,
  setPinSelection: c.setPinSelection,
});

export function ActiveSelectionWrapper(_props: IDockviewPanelProps) {
  const ctx = useEditorSelector(selectActiveSelection);
  return (
    <div className="flex-1 overflow-hidden flex flex-col bg-muted/10 min-h-0 h-full">
      <ActiveSelectionPanel
        tileSelection={ctx.tileSelection}
        tilesets={ctx.tilesets}
        pinned={ctx.pinSelection}
        onTogglePin={() => ctx.setPinSelection(!ctx.pinSelection)}
      />
    </div>
  );
}

const selectTerrains = (c: EditorContextValue) => ({
  tilesets: c.tilesets,
  activeTileset: c.activeTileset,
  pickedTerrain: c.pickedTerrain,
  setAutotileBrush: c.setAutotileBrush,
  cellSize: c.cellSize,
});

export function TerrainsWrapper(_props: IDockviewPanelProps) {
  const ctx = useEditorSelector(selectTerrains);
  const offered = useMemo(() => offeredTilesets(ctx.tilesets, [], ctx.cellSize).tilesets, [ctx.tilesets, ctx.cellSize]);
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-sidebar-background">
      <PaintTabs />
      <div className="min-h-0 flex-1">
        <TerrainsPanel tilesets={offered} activeTileset={ctx.activeTileset} picked={ctx.pickedTerrain} onPick={ctx.setAutotileBrush} />
      </div>
    </div>
  );
}

const selectPatterns = (c: EditorContextValue) => ({
  tilesets: c.tilesets,
  cellSize: c.cellSize,
  tileSelection: c.tileSelection,
  pickedPatternId: c.pickedPatternId,
  setPickedPattern: c.setPickedPattern,
  pendingPlacement: c.pendingPlacement,
  startPlacement: c.startPlacement,
  cancelPlacement: c.cancelPlacement,
});

export function PatternsWrapper(_props: IDockviewPanelProps) {
  const ctx = useEditorSelector(selectPatterns);
  const scenes = useSceneLibrary().prefabs.filter((s) => !s.file.level && !s.plugin);
  const placing = ctx.pendingPlacement?.repeat && ctx.pendingPlacement.prefab ? ctx.pendingPlacement.prefab.id : null;
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-sidebar-background">
      <PaintTabs />
      <div className="min-h-0 flex-1">
        <PatternsPanel
          tilesets={ctx.tilesets}
          cellSize={ctx.cellSize}
          brush={ctx.tileSelection}
          picked={ctx.pickedPatternId}
          onPick={ctx.setPickedPattern}
          scenes={scenes}
          placingScene={placing}
          onPlaceScene={(scene) => (scene ? ctx.startPlacement({ name: scene.name, prefab: scene, repeat: true }) : ctx.cancelPlacement())}
        />
      </div>
    </div>
  );
}

const selectDatabase = (c: EditorContextValue) => ({
  switches: c.switches,
  variables: c.variables,
  maps: c.maps,
  addSwitch: c.addSwitch,
  renameSwitch: c.renameSwitch,
  removeSwitch: c.removeSwitch,
  addVariable: c.addVariable,
  renameVariable: c.renameVariable,
  setVariableInitial: c.setVariableInitial,
  removeVariable: c.removeVariable,
  stages: c.stages,
  addStage: c.addStage,
  renameStage: c.renameStage,
  removeStage: c.removeStage,
  addStageValue: c.addStageValue,
  renameStageValue: c.renameStageValue,
  removeStageValue: c.removeStageValue,
  moveStageValue: c.moveStageValue,
  setStageInitial: c.setStageInitial,
  setFolder: c.setDatabaseFolder,
  commonEvents: c.commonEvents,
  addCommonEvent: c.addCommonEvent,
  renameCommonEvent: c.renameCommonEvent,
  removeCommonEvent: c.removeCommonEvent,
  setCommonEventGraph: c.setCommonEventGraph,
  setCommonEventSignature: c.setCommonEventSignature,
});

export function DatabaseWrapper(_props: IDockviewPanelProps) {
  const ctx = useEditorSelector(selectDatabase);
  const scenes = useSceneDocuments();
  const documents = useMemo(() => [...scenes, ...ctx.maps], [scenes, ctx.maps]);
  return (
    <div className="ed-panel-body h-full">
      <KeepScroll />
      <DatabasePanel
        switches={ctx.switches}
        variables={ctx.variables}
        maps={documents}
        addSwitch={ctx.addSwitch}
        renameSwitch={ctx.renameSwitch}
        removeSwitch={ctx.removeSwitch}
        addVariable={ctx.addVariable}
        renameVariable={ctx.renameVariable}
        setVariableInitial={ctx.setVariableInitial}
        removeVariable={ctx.removeVariable}
        stages={ctx.stages}
        addStage={ctx.addStage}
        renameStage={ctx.renameStage}
        removeStage={ctx.removeStage}
        addStageValue={ctx.addStageValue}
        renameStageValue={ctx.renameStageValue}
        removeStageValue={ctx.removeStageValue}
        moveStageValue={ctx.moveStageValue}
        setStageInitial={ctx.setStageInitial}
        setFolder={ctx.setFolder}
        commonEvents={ctx.commonEvents}
        addCommonEvent={ctx.addCommonEvent}
        renameCommonEvent={ctx.renameCommonEvent}
        removeCommonEvent={ctx.removeCommonEvent}
        setCommonEventGraph={ctx.setCommonEventGraph}
        setCommonEventSignature={ctx.setCommonEventSignature}
      />
    </div>
  );
}

export const dockviewComponents = {
  maps: MapsWrapper,
  layers: LayersWrapper,
  entities: RetiredPanel,
  properties: RetiredPanel,
  inspector: InspectorWrapper,
  images: ImagesWrapper,
  collision: CollisionWrapper,
  canvas: CanvasWrapper,
  emptyCanvas: EmptyCanvasWrapper,
  tilesets: TilesetsWrapper,
  preview: PreviewWrapper,
  activeSelection: ActiveSelectionWrapper,
  terrains: TerrainsWrapper,
  patterns: PatternsWrapper,
  database: DatabaseWrapper,
  history: HistoryWrapper,
  events: EventsWrapper,
  look: RetiredPanel,
};
