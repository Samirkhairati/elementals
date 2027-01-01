import React, { useCallback, useRef, useState } from 'react'
import {
  Undo,
  Redo,
  Brush,
  Slash,
  Eraser,
  Square,
  PaintBucket,
  Grid,
  Grid3X3,
  Magnet,
  Shuffle,
  Stamp,
  Info,
  Map as MapIcon,
  CirclePlay,
  Pause,
  Lock,
  LockOpen,
  Move,
  LocateFixed,
  Hand,
  PenTool,
  MousePointer2,
  SquareDashed,
  Pipette,
  Scaling,
  Play,
  ChevronDown,
  Blend,
  Route,
} from 'lucide-react'
import { ANIMATED, setLookView, setMaskEraser, useLookView } from '@/lib/look/lookView'
import { cn } from '@/lib/utils'
import type { ActiveTool } from '@/types/editor'
import { CONTEXT_LABELS, CONTEXT_TOOLS, TOOL_INFO, usesPaintMode } from '@/lib/canvasTools'
import { describeBindings } from '@/lib/shortcuts'
import { useBindings } from '@/store/shortcutStore'
import { useEditorSelector, type EditorContextValue } from './EditorContext'
import { ShortcutsDialog } from '../dialogs/ShortcutsDialog'
import { usePick } from '@/hooks/usePick'
import { GridSettingsPanel } from './GridSettingsPanel'
import { CellSizePicker } from '../ui/cellSize'
import { toggleCanvasView, useCanvasView } from '@/hooks/editor/canvas/canvasView'
import { IconButton, InfoTip, NumberField } from '../ui/controls'
import { offersPath } from '@/lib/autotiles'
import { LookToolbarMenu } from '../look/LookToolbarMenu'
import { ViewMenu } from './ViewMenu'

export type EditorViewMode = 'map' | 'behaviour-graph' | 'lighting' | 'dialogue'

// Module-level so the selector identity is stable. Flattens activeMap to primitives:
// the map object itself changes on every paint stroke and the toolbar must not follow it.
const selectToolbar = (c: EditorContextValue) => ({
  hasActiveMap: !!c.activeMap,
  mapLabel: c.activeMap ? c.activeMap.name || c.activeMap.fileName : '',
  mapWidth: c.activeMap?.width ?? 0,
  mapHeight: c.activeMap?.height ?? 0,
  canUndo: c.canUndo,
  canRedo: c.canRedo,
  handleUndo: c.handleUndo,
  handleRedo: c.handleRedo,
  activeTool: c.activeTool,
  toolContext: c.toolContext ?? 'tiles',
  setActiveTool: c.setActiveTool,
  paintMode: c.paintMode,
  setPaintMode: c.setPaintMode,
  terrainName: c.autotileSet && c.autotileBrush ? c.autotileSet.terrains.find((t) => t.id === c.autotileBrush?.terrain)?.name ?? '' : '',
  paintSource: c.paintSource,
  terrainPath: offersPath(c.autotileSet),
  autotileJoin: c.autotileJoin,
  setAutotileJoin: c.setAutotileJoin,
  scatterDensity: c.scatterDensity,
  setScatterDensity: c.setScatterDensity,
  cellSize: c.cellSize,
  setCellSize: c.setCellSize,
  showGrid: c.showGrid,
  toggleShowGrid: c.toggleShowGrid,
  snapToGrid: c.snapToGrid,
  toggleSnapToGrid: c.toggleSnapToGrid,
  openPanel: c.openPanel,
  playActive: c.playActive,
  playsScene: !!c.activeMap?.scene,
})

/** A bordered group of icon buttons (28px high, 24px buttons, 14px icons). */
function ToolGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-0.5 rounded-md border border-sidebar-border bg-muted/40 p-0.5">
      {children}
    </div>
  )
}

function Divider() {
  return <div className="h-5 w-px bg-border/60" />
}

interface ToolButtonProps {
  title: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  onContextMenu?: (e: React.MouseEvent) => void
  children: React.ReactNode
  label?: string
  tone?: 'solid'
}

function ToolButton({ title, active, disabled, onClick, onContextMenu, children, label, tone }: ToolButtonProps) {
  return (
    <IconButton
      title={title}
      aria-label={label ?? title}
      aria-pressed={active}
      disabled={disabled}
      active={active}
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={active ? (tone === 'solid' ? '!bg-solid !text-white' : '!bg-primary !text-primary-foreground') : undefined}
    >
      {children}
    </IconButton>
  )
}

const TOOL_ICONS: Record<ActiveTool, React.ReactNode> = {
  move: <Move />,
  anchor: <LocateFixed />,
  hand: <Hand />,
  pen: <PenTool />,
  points: <MousePointer2 />,
  rectShape: <SquareDashed />,
  resize: <Scaling />,
  picker: <Pipette />,
  brush: <Brush />,
  line: <Slash />,
  eraser: <Eraser />,
  rectangle: <Square />,
  bucket: <PaintBucket />,
}

/** Tools that sit together in the toolbar (a thin line between the runs): picking, shapes, painting, the view. */
const TOOL_RUNS: readonly (readonly ActiveTool[])[] = [['move', 'anchor', 'resize'], ['points', 'pen', 'rectShape'], ['brush', 'line', 'eraser', 'rectangle', 'bucket', 'picker'], ['hand']]

/** Plays and stops everything that moves by itself on the map. */
function PreviewAnimationButton({ disabled }: { disabled: boolean }) {
  const { animate } = useLookView()
  return (
    <button
      type="button"
      aria-label="Preview animation"
      aria-pressed={animate}
      title={`Animation is ${animate ? 'on' : 'off'}: ${ANIMATED}. Off is lightest on the computer. Only here: the game always plays them.`}
      disabled={disabled}
      onClick={() => setLookView({ animate: !animate })}
      className={cn('flex h-6 items-center gap-1 rounded-sm px-1.5 text-ed-body text-foreground hover:bg-muted disabled:opacity-40', animate && 'bg-primary/20 text-primary')}
    >
      {animate ? <Pause className="h-3.5 w-3.5" /> : <CirclePlay className="h-3.5 w-3.5" />}
      <span>Animation</span>
    </button>
  )
}

/** The brush and the eraser of the look mask being painted, in place of the map's own tools. */
function MaskBrushTools() {
  const { brush } = useLookView()
  const bindings = useBindings()
  const button = (erase: boolean, label: string, action: string, hint: string) => {
    const keys = describeBindings(action, bindings)
    return (
      <ToolButton title={`${label}${keys ? ` (${keys})` : ''}: ${hint}`} label={label} active={brush.erase === erase} onClick={() => setMaskEraser(erase)}>
        {erase ? <Eraser /> : <Brush />}
      </ToolButton>
    )
  }
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-ed-label uppercase tracking-wide text-muted-foreground" data-testid="tool-context">
        Mask
      </span>
      <ToolGroup label="Mask brush tools">
        {button(false, 'Mask brush', 'tool.brush', 'paint what the mask selects')}
        {button(true, 'Mask eraser', 'tool.eraser', 'rub out what was painted (or hold Alt with the brush)')}
      </ToolGroup>
      <NumberField aria-label="Mask brush size" size="xs" min={1} max={400} unit="px" value={Math.round(brush.size)} onCommit={(size) => setLookView((s) => ({ brush: { ...s.brush, size } }))} />
    </div>
  )
}

function MapToolbar() {
  const { brushing } = useLookView()
  const ctx = useEditorSelector(selectToolbar)
  const view = useCanvasView()
  const bindings = useBindings()
  const [infoOpen, setInfoOpen] = useState(false)
  const closeInfo = useCallback(() => setInfoOpen(false), [])
  const [gridPanel, setGridPanel] = useState<{ left: number; top: number } | null>(null)
  const gridToggle = useRef<HTMLButtonElement>(null)
  // The picture grid's settings below the button that opened them (kept inside the window).
  const openGridPanel = (el: Element) => {
    const r = el.getBoundingClientRect()
    setGridPanel({ left: Math.min(r.left, window.innerWidth - 256), top: r.bottom + 6 })
  }

  const hasActiveMap = ctx.hasActiveMap

  // Only the tools that make sense for the selected node (lib/canvasTools), in runs.
  const offered = CONTEXT_TOOLS[ctx.toolContext]
  const runs = TOOL_RUNS.map((run) => run.filter((t) => offered.includes(t))).filter((run) => run.length > 0)
  // The clicked tool lights up at once; the canvas and the panels follow it.
  const { shown: shownTool, pick: pickTool } = usePick(ctx.activeTool)
  const tool = (t: ActiveTool) => {
    const info = TOOL_INFO[t]
    const keys = describeBindings(info.shortcut, bindings)
    return (
      <ToolButton key={t} title={`${info.label}${keys ? ` (${keys})` : ''}: ${info.hint}`} label={`${info.label} Tool`} disabled={!hasActiveMap} active={shownTool === t} onClick={() => pickTool(t, () => ctx.setActiveTool(t))}>
        {TOOL_ICONS[t]}
      </ToolButton>
    )
  }
  // A TileMap paints tiles or terrains (the right sidebar follows); terrains replace the paint modes with how the terrain
  // joins (Path: the brush only).
  const terrains = ctx.toolContext === 'tiles' && ctx.paintSource === 'terrains'
  const showTerrain = terrains && (usesPaintMode(ctx.activeTool) || ctx.activeTool === 'eraser')
  const showPaintModes = ctx.toolContext === 'tiles' && !terrains && usesPaintMode(ctx.activeTool)

  return (
    <div className="flex h-full w-full items-center justify-between gap-3 px-3">
      {/* Left: active map */}
      <div className="flex min-w-0 flex-1 items-center overflow-hidden">
        {hasActiveMap ? (
          <div className="flex h-control min-w-0 items-center gap-2 rounded-md border border-sidebar-border bg-muted/40 px-2 text-ed-body">
            <MapIcon className="ed-icon shrink-0 text-primary" />
            <span className="min-w-0 max-w-[140px] truncate font-medium text-foreground">{ctx.mapLabel}</span>
            <span className="hidden shrink-0 text-ed-label text-muted-foreground 2xl:inline">
              {ctx.mapWidth}×{ctx.mapHeight}
            </span>
          </div>
        ) : (
          <span className="px-2 text-ed-body italic text-muted-foreground/60">No map focused</span>
        )}
      </div>

      {/* Centre: history, tools, modes, view */}
      <div className="flex items-center gap-3">
        <ToolGroup label="History">
          <ToolButton title="Undo (Ctrl+Z)" disabled={!ctx.canUndo} onClick={ctx.handleUndo}>
            <Undo />
          </ToolButton>
          <ToolButton title="Redo (Ctrl+Y)" disabled={!ctx.canRedo} onClick={ctx.handleRedo}>
            <Redo />
          </ToolButton>
        </ToolGroup>

        <Divider />

        {brushing ? <MaskBrushTools /> : <div className="flex items-center gap-1.5">
          <span className="text-ed-label uppercase tracking-wide text-muted-foreground" data-testid="tool-context">
            {CONTEXT_LABELS[ctx.toolContext].replace(/ tools$/, '')}
          </span>
          <ToolGroup label={CONTEXT_LABELS[ctx.toolContext]}>
            {runs.map((run, i) => (
              <React.Fragment key={run[0]}>
                {i > 0 && <div className="mx-0.5 h-4 w-px bg-border/60" />}
                {run.map(tool)}
              </React.Fragment>
            ))}
          </ToolGroup>
        </div>}

        {showTerrain && <Divider />}

        {showTerrain && (
          <div className="flex items-center gap-1.5">
            <span className="max-w-[120px] truncate text-ed-label uppercase tracking-wide text-muted-foreground" data-testid="terrain-name" title="The picked terrain (Terrains panel)">
              {ctx.terrainName || 'Pick a terrain'}
            </span>
            <ToolGroup label="Terrain join">
              <ToolButton title="Connect: the terrain joins everything of its kind it touches" label="Connect" disabled={!hasActiveMap} active={!ctx.terrainPath || ctx.autotileJoin === 'connect' || ctx.activeTool !== 'brush'} onClick={() => ctx.setAutotileJoin('connect')}>
                <Blend />
              </ToolButton>
              {ctx.terrainPath && (
                <ToolButton
                  title="Path: the brush joins cells only along the stroke, so a road drawn beside another stays separate (brush only)"
                  label="Path"
                  disabled={!hasActiveMap || ctx.activeTool !== 'brush'}
                  active={ctx.autotileJoin === 'path' && ctx.activeTool === 'brush'}
                  onClick={() => ctx.setAutotileJoin('path')}
                >
                  <Route />
                </ToolButton>
              )}
            </ToolGroup>
          </div>
        )}

        {showPaintModes && <Divider />}

        {showPaintModes && <ToolGroup label="Paint mode">
          <ToolButton title="Discontinuous Mode (Single Stamp)" disabled={!hasActiveMap} active={ctx.paintMode === 'discontinuous'} onClick={() => ctx.setPaintMode('discontinuous')}>
            <Stamp />
          </ToolButton>
          <ToolButton title="Continuous Mode (Grid Align / Repeat)" disabled={!hasActiveMap} active={ctx.paintMode === 'continuous'} onClick={() => ctx.setPaintMode('continuous')}>
            <Grid />
          </ToolButton>
          <ToolButton title="Random Mode (Random Tile from Selection)" disabled={!hasActiveMap} active={ctx.paintMode === 'random'} onClick={() => ctx.setPaintMode('random')}>
            <Shuffle />
          </ToolButton>
        </ToolGroup>}

        {showPaintModes && ctx.paintMode === 'random' && ctx.activeTool === 'brush' && (
          <label className="flex items-center gap-1 text-ed-label text-muted-foreground" title="Density: the share of the stamp's cells the brush paints; the others stay as they are (scatter flowers or rocks)">
            Density
            <NumberField aria-label="Scatter density" size="xs" min={1} max={100} unit="%" value={Math.round(ctx.scatterDensity * 100)} onCommit={(v) => ctx.setScatterDensity(v / 100)} />
          </label>
        )}

        <Divider />

        <ToolGroup label="Grid">
          <ToolButton title={ctx.showGrid ? 'Hide Grid Lines' : 'Show Grid Lines'} label="Grid lines" active={ctx.showGrid} onClick={ctx.toggleShowGrid}>
            <Grid3X3 />
          </ToolButton>
          <ToolButton
            title={`${ctx.snapToGrid ? 'Disable Grid Snapping' : 'Enable Grid Snapping'} (right-click for the picture grid size and offset)`}
            label="Grid snapping"
            active={ctx.snapToGrid}
            onClick={ctx.toggleSnapToGrid}
            onContextMenu={(e) => {
              e.preventDefault()
              openGridPanel(e.currentTarget)
            }}
          >
            <Magnet />
          </ToolButton>
          <button
            ref={gridToggle}
            type="button"
            className="inline-flex h-7 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground [&_svg]:h-3 [&_svg]:w-3"
            title="Picture grid size and offset"
            aria-label="Grid snapping settings"
            aria-haspopup="dialog"
            aria-expanded={!!gridPanel}
            onClick={(e) => (gridPanel ? setGridPanel(null) : openGridPanel(e.currentTarget))}
          >
            <ChevronDown />
          </button>
        </ToolGroup>

        {(ctx.toolContext === 'tiles' || ctx.toolContext === 'scatter') && ctx.cellSize != null && (
          <div className="flex items-center gap-1 text-ed-label text-muted-foreground" data-testid="cell-size">
            Cell
            <CellSizePicker aria-label="Cell size" value={ctx.cellSize} onChange={ctx.setCellSize} />
            {ctx.toolContext === 'scatter' && (
              <InfoTip label="About the cell size">
                How finely the area is painted, in pixels: 32 is a whole map tile, 16 half and 8 a quarter of one. The plants keep their
                size; only where they may stand gets finer. One Scatter node takes all three: paint the field with 32 and its edge with 8.
              </InfoTip>
            )}
            {ctx.toolContext === 'tiles' && <InfoTip label="About the cell size">
              The grid the brush paints on, in pixels. A TileMap has one cell size, so picking another one while tiles are
              painted moves you to the TileMap beside it with that size, or makes a new one right above it: a 16 px path over
              32 px ground is two TileMaps. An empty TileMap just changes its size (also in Properties › TileMap). Terrains
              join the same way at every size.
            </InfoTip>}
          </div>
        )}

        <Divider />

        <ToolGroup label="View">
          <ViewMenu />
          <PreviewAnimationButton disabled={!hasActiveMap} />
        </ToolGroup>

        {ctx.toolContext === 'node' && <Divider />}

        {ctx.toolContext === 'node' && <ToolGroup label="Pictures">
          <ToolButton
            title={view.lockImages ? 'Pictures locked to their layer: a picture can only be picked while its own layer is selected. Click to allow picking any picture.' : 'Pictures unlocked: while no layer or a picture layer is selected, any picture can be picked. Click to lock them to their own layer.'}
            label="Lock pictures to their layer"
            active={view.lockImages}
            onClick={() => toggleCanvasView('lockImages')}
          >
            {view.lockImages ? <Lock /> : <LockOpen />}
          </ToolButton>
        </ToolGroup>}

        <Divider />

        <ToolGroup label="Time">
          <LookToolbarMenu disabled={!hasActiveMap} onOpenPanel={() => ctx.openPanel('look')} />
        </ToolGroup>
      </div>

      {/* Right: play, shortcuts */}
      <div className="flex flex-1 shrink-0 items-center justify-end gap-1">
        <IconButton
          title={
            ctx.playsScene
              ? 'Play this scene in the game: on a blank stage with the player below it (a map scene on itself). Saves and syncs it first; the game runs with npm run dev'
              : 'Play this map in the game: exports it first, then opens the game on it (the game runs with npm run dev)'
          }
          aria-label={ctx.playsScene ? 'Play scene' : 'Play map'}
          disabled={!hasActiveMap}
          onClick={() => ctx.playActive()}
          data-testid="play"
        >
          <Play />
        </IconButton>
        <IconButton title="Keyboard Shortcuts & Info" aria-label="Keyboard shortcuts" onClick={() => setInfoOpen(true)}>
          <Info />
        </IconButton>
        <ShortcutsDialog open={infoOpen} onClose={closeInfo} />
        {gridPanel && <GridSettingsPanel at={gridPanel} trigger={gridToggle} onClose={() => setGridPanel(null)} />}
      </div>
    </div>
  )
}

/**
 * Extensible Top Toolbar container.
 * In the future, other view modes (e.g. behaviour-graph, lighting, audio) can plug in their own toolbars here.
 */
export function EditorTopToolbar({ mode = 'map' }: { mode?: EditorViewMode }) {
  return (
    <header className="z-20 flex h-toolbar shrink-0 select-none items-center border-b border-sidebar-border bg-sidebar">
      {mode === 'map' && <MapToolbar />}
    </header>
  )
}
