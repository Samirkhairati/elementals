// The Properties panel's cards of a Scatter node (docs/scatter.md "In the editor"): its recipe. Which plants grow in the
// area and how often, how they are laid out, how the wind moves them, what happens where somebody walks through, and the saved
// recipes of the project. The area itself is painted and drawn on the map. A slider shows its result while it is dragged
// (`done` false) and is one undo step when it is let go.

import { useEffect, useRef, useState } from 'react'
import { Crop, Dices, ImagePlus, Save, Sprout, Trash2 } from 'lucide-react'
import type { GraphicInfo } from '../../../../../shared/engine/graphics'
import {
  PLANTS_MAX,
  SPACING_MAX,
  SPACING_MIN,
  plantShares,
  recipeOf,
  type PlantShadow,
  type ScatterContact,
  type ScatterLayout,
  type ScatterPlant,
  type ScatterRecipe,
  type ScatterWind,
  type WindStyle,
} from '../../../../../shared/scatter/recipe'
import type { ScatterNode } from '../../../../../shared/sceneTree'
import type { TilesetData } from '@/types/editor'
import { fitZoom, prepareCanvas } from '@/lib/canvas2d'
import { stillGraphics } from '@/lib/characterEdit'
import { usePicture } from '@/lib/tilesetPictures'
import { updateTilesetSettings, useTilesetSettings } from '@/lib/tilesetSettings'
import { newPlantOf, plantName, presetNamed, tilePlantOf } from '@/lib/scatterRecipe'
import type { CellSize } from '../../../../../shared/cellKeys'
import { DEFAULT_ATLAS } from '../../../../../shared/tileset'
import { scaledSize } from '@/lib/imageScale'
import { CropImageDialog } from '../dialogs/CropImageDialog'
import { PicturePicker, type PictureImport } from '../dialogs/PicturePicker'
import { CellSizePicker } from '../ui/cellSize'
import { InlineConfirm } from '../ui/InlineConfirm'
import { ZoomPane } from '../ui/ZoomPane'
import { ScaleField } from './ScaleField'
import { Card, EdButton, Field, FieldRow, IconButton, NumberField, Segmented, Toggle } from '../ui/controls'
import { ColorField, Select, Slider, SuggestInput } from '../ui/fields'
import { RenameInput } from '../ui/RenameInput'
import { Tree, TreeItem, TreeRowButton } from '../ui/tree'

const LAYOUTS: { value: ScatterLayout; label: string; title: string }[] = [
  { value: 'aligned', label: 'Aligned', title: 'Straight rows and columns' },
  { value: 'shifted', label: 'Shifted', title: 'Every second row half a step to the side, like bricks' },
  { value: 'random', label: 'Random', title: 'Each plant somewhere near its spot' },
]
const WINDS: { value: WindStyle; label: string }[] = [
  { value: 'none', label: 'None, they stand still' },
  { value: 'sync', label: 'All in sync' },
  { value: 'rows', label: 'Row by row' },
  { value: 'wave', label: 'A wave across the field' },
  { value: 'random', label: 'Each on its own' },
]
const SHADOWS: { value: PlantShadow; label: string; title: string }[] = [
  { value: 'none', label: 'None', title: 'No shadow' },
  { value: 'spot', label: 'Spot', title: 'A soft spot under its foot' },
  { value: 'outline', label: 'Outline', title: 'Its own shape, thrown by the sun and the lamps: for trees' },
]

type Edit = (recipe: ScatterRecipe, done: boolean) => void

/** A slider that shows its result while dragged, with the number beside it. `percent`: the value is 0..1, the number 0..100. */
function Amount({ value, min, max, step, unit, percent, label, disabled, limit = max, onEdit }: { value: number; min: number; max: number; step: number; unit?: string; percent?: boolean; label: string; disabled?: boolean; limit?: number; onEdit: (value: number, done: boolean) => void }) {
  const k = percent ? 100 : 1
  return (
    <div className="flex w-full min-w-0 items-center gap-1.5">
      <Slider aria-label={`${label} slider`} className="min-w-8" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(v) => onEdit(v, false)} onRelease={(v) => onEdit(v, true)} />
      <NumberField size="sm" className="shrink-0" aria-label={label} value={value * k} min={min * k} max={limit * k} step={step * k} integer={false} unit={percent ? '%' : unit} disabled={disabled} onCommit={(v) => onEdit(v / k, true)} />
    </div>
  )
}

/** The part of its picture a plant is. */
function PlantThumb({ url, crop, size = 24 }: { url: string | undefined; crop: ScatterPlant['crop']; size?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const img = usePicture(url ?? '')
  useEffect(() => {
    const ctx = ref.current && prepareCanvas(ref.current, size, size)
    if (!ctx || !img) return
    ctx.imageSmoothingEnabled = false
    const { x, y, w, h } = crop ?? { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }
    const zoom = fitZoom(w, h, size, size)
    ctx.drawImage(img, x, y, w, h, (size - w * zoom) / 2, (size - h * zoom) / 2, w * zoom, h * zoom)
  }, [img, crop, size])
  return <canvas ref={ref} className="block shrink-0 rounded-sm border border-border/60" style={{ width: size, height: size, imageRendering: 'pixelated' }} />
}

export interface ScatterCardProps {
  node: ScatterNode
  tilesets: readonly TilesetData[]
  graphics: GraphicInfo[]
  /** data: URL of every graphic by id. */
  graphicImages: Record<string, string>
  /** Kinds of ground the map and its tilesets name already. */
  grounds: readonly string[]
  /** Adds new pictures (uploaded, dropped, pasted) to the library, into the folder `importTo`. */
  onImport?: PictureImport
  importTo?: string
  /** The cells the area is painted with, in pixels (the toolbar's Cell switch). */
  brush: CellSize
  onBrush: (size: CellSize) => void
  disabled?: boolean
  /** `done` false: a slider is still being dragged. */
  onEdit: Edit
}

export function ScatterCard({ node, tilesets, graphics, graphicImages, grounds, onImport, importTo, brush, onBrush, disabled, onEdit }: ScatterCardProps) {
  const recipe = recipeOf(node.recipe)
  const [adding, setAdding] = useState(false)
  /** A tileset was picked: which part of it is the plant. */
  const [partOf, setPartOf] = useState<TilesetData | null>(null)
  const set = (patch: Partial<ScatterRecipe>, done = true) => onEdit({ ...recipe, ...patch }, done)
  const wind = (patch: Partial<ScatterWind>, done = true) => set({ wind: { ...recipe.wind, ...patch } }, done)
  const contact = (patch: Partial<ScatterContact>, done = true) => set({ contact: { ...recipe.contact, ...patch } }, done)
  const setPlant = (id: string, patch: Partial<ScatterPlant>, done = true) => set({ plants: recipe.plants.map((p) => (p.id === id ? { ...p, ...patch } : p)) }, done)
  const add = (plant: ScatterPlant) => set({ plants: [...recipe.plants, plant] })
  const shares = plantShares(recipe.plants)
  const full = recipe.plants.length >= PLANTS_MAX
  const still = recipe.wind.style === 'none'
  const delayed = recipe.wind.style === 'rows' || recipe.wind.style === 'wave'

  return (
    <div className="flex flex-col gap-2" data-testid="scatter-card">
      <PresetsCard recipe={recipe} name={node.name} disabled={disabled} onApply={(r) => onEdit(r, true)} />
      <Card
        caps
        collapsible
        defaultOpen
        openKey="props.card.ScatterPlants"
        title="Plants"
        summary={recipe.plants.length > 0 ? `${recipe.plants.length} kind${recipe.plants.length === 1 ? '' : 's'}` : undefined}
        info="What grows here: pictures of the graphics library, or parts of a tileset. How often each is picked is its weight next to the others' (the percentage). The plants are not nodes: they are worked out from this recipe, the same ones every time. A tree with an event of its own is placed as a scene instead. Open one to see its picture, crop it, scale it and the rest."
      >
        <div className="flex flex-col gap-1.5">
          {recipe.plants.length === 0 && <div className="ed-empty">No plants yet.</div>}
          {recipe.plants.map((plant, i) => (
            <PlantCard
              key={plant.id}
              plant={plant}
              share={shares[i]}
              tileset={tilesets.find((t) => t.fileName === plant.tilesetId)}
              graphic={graphics.find((g) => g.id === plant.graphicId)}
              graphicUrl={plant.graphicId ? graphicImages[plant.graphicId] : undefined}
              disabled={disabled}
              onEdit={(patch, done) => setPlant(plant.id, patch, done)}
              onRemove={() => set({ plants: recipe.plants.filter((p) => p.id !== plant.id) })}
            />
          ))}
          <EdButton size="sm" variant="dashed" disabled={disabled || full} title="A picture, a part of a tileset, or a new picture from your computer" onClick={() => setAdding(true)}>
            <ImagePlus /> Add plant
          </EdButton>
        </div>
        <PicturePicker
          open={adding}
          onOpenChange={setAdding}
          tabs={['graphics', 'tilesets']}
          title="Choose a plant"
          graphics={stillGraphics(graphics)}
          gifsLeftOut={graphics.length - stillGraphics(graphics).length}
          images={graphicImages}
          tilesets={tilesets}
          onPickTileset={setPartOf}
          onPick={(pick) => pick.graphicId && add(newPlantOf(pick.graphicId, crypto.randomUUID()))}
          onImport={onImport}
          importTo={importTo}
        />
        {partOf && (
          <TilesetPart
            tileset={partOf}
            onPick={(crop) => add({ ...tilePlantOf(partOf, crypto.randomUUID()), crop })}
            onClose={() => setPartOf(null)}
          />
        )}
      </Card>

      <Card caps collapsible defaultOpen openKey="props.card.ScatterArea" title="Area" summary={`${brush} px brush`} info="Where the plants may stand: paint it with the brush, line, rectangle and bucket, or draw it with the Pen and Rectangle shape tools.">
        <Field label="Brush cells" info="How finely the area is painted: 32 px is a whole map tile, 16 half and 8 a quarter of one. The plants keep their size; only where they may stand gets finer. One node takes all three: paint the field with 32 and its edge with 8.">
          <CellSizePicker aria-label="Brush cells" value={brush} disabled={disabled} onChange={onBrush} />
        </Field>
      </Card>

      <Card caps collapsible defaultOpen openKey="props.card.ScatterLayout" title="Layout" summary={LAYOUTS.find((l) => l.value === recipe.layout)?.label}>
        <Field label="Pattern">
          <Segmented aria-label="Layout" value={recipe.layout} options={LAYOUTS} onChange={(layout) => !disabled && set({ layout })} />
        </Field>
        <Field label="Across" info="Pixels from one plant to the next in a row. A map tile is 32.">
          <Amount label="Spacing across" value={recipe.spacingX} min={SPACING_MIN} max={128} limit={SPACING_MAX} step={1} unit="px" disabled={disabled} onEdit={(spacingX, done) => set({ spacingX }, done)} />
        </Field>
        <Field label="Down" info="Pixels from one row to the next.">
          <Amount label="Spacing down" value={recipe.spacingY} min={SPACING_MIN} max={128} limit={SPACING_MAX} step={1} unit="px" disabled={disabled} onEdit={(spacingY, done) => set({ spacingY }, done)} />
        </Field>
        {recipe.layout === 'random' && (
          <Field label="Spread" info="How far a plant may stand from its spot: at 100 % up to half the way to the next one.">
            <Amount label="Spread" value={recipe.jitter} min={0} max={1} step={0.05} percent disabled={disabled} onEdit={(jitter, done) => set({ jitter }, done)} />
          </Field>
        )}
        <Field label="Density" info="How many of the spots have a plant.">
          <Amount label="Density" value={recipe.density} min={0} max={1} step={0.01} percent disabled={disabled} onEdit={(density, done) => set({ density }, done)} />
        </Field>
        <Field label="Turn half" info="Mirrors every second plant or so, so the same picture repeats less.">
          <Toggle aria-label="Turn half of them" checked={recipe.flip} disabled={disabled} onChange={(flip) => set({ flip })} />
        </Field>
        <Field label="Seed" info="Another number is another arrangement of the same recipe.">
          <div className="flex items-center gap-1">
            <NumberField size="sm" integer min={0} max={999999} aria-label="Seed" value={recipe.seed} disabled={disabled} onCommit={(seed) => set({ seed })} />
            <IconButton title="Another arrangement" aria-label="Another arrangement" disabled={disabled} onClick={() => set({ seed: Math.floor(Math.random() * 1000000) })}>
              <Dices />
            </IconButton>
          </div>
        </Field>
      </Card>

      <Card caps collapsible defaultOpen openKey="props.card.ScatterWind" title="Wind" summary={WINDS.find((w) => w.value === recipe.wind.style)?.label}>
        <Field label="Sway">
          <Select aria-label="Wind" value={recipe.wind.style} options={WINDS} disabled={disabled} onChange={(style) => wind({ style })} />
        </Field>
        {!still && (
          <>
            <Field label="Strength" info="How far the top moves, as a part of the plant's height. The foot stays where it is.">
              <Amount label="Wind strength" value={recipe.wind.strength} min={0} max={0.5} limit={1} step={0.01} percent disabled={disabled} onEdit={(strength, done) => wind({ strength }, done)} />
            </Field>
            <Field label="Speed" info="Swings per second.">
              <Amount label="Wind speed" value={recipe.wind.speed} min={0} max={2} limit={5} step={0.05} unit="/s" disabled={disabled} onEdit={(speed, done) => wind({ speed }, done)} />
            </Field>
            {delayed && (
              <Field label="Delay" info="How much later the next tile swings, as a part of one swing: small is a long slow wave, big a short one.">
                <Amount label="Wind delay" value={recipe.wind.delay} min={0} max={0.5} limit={1} step={0.01} percent disabled={disabled} onEdit={(delay, done) => wind({ delay }, done)} />
              </Field>
            )}
            <Field label="Whole pixels" info="Moves by whole pixels of the picture, so pixel art stays sharp. Off is smoother.">
              <Toggle aria-label="Whole pixels" checked={recipe.wind.pixels} disabled={disabled} onChange={(pixels) => wind({ pixels })} />
            </Field>
          </>
        )}
      </Card>

      <Card
        caps
        collapsible
        defaultOpen
        openKey="props.card.ScatterContact"
        title="Walking through"
        info="What happens around whoever walks through, the player and everybody else. It shows in the game (Play), not on this canvas."
      >
        <Field label="Among them" info="Characters stand between the plants, sorted by their feet: what is in front of them hides them, what is behind is hidden. Off draws every plant at the node's z, like a TileMap.">
          <Toggle aria-label="Characters stand among them" checked={recipe.contact.among} disabled={disabled} onChange={(among) => contact({ among })} />
        </Field>
        {recipe.contact.among && (
          <Field label="Hide legs" info="How much more of what grows on a character's own tile is drawn in front of its legs.">
            <Amount label="Hide legs" value={recipe.contact.cover} min={0} max={1} step={0.05} percent disabled={disabled} onEdit={(cover, done) => contact({ cover }, done)} />
          </Field>
        )}
        <Field label="Bend" info="How far plants lean away from the feet; they swing back a moment later.">
          <Amount label="Bend" value={recipe.contact.bend} min={0} max={1} step={0.05} percent disabled={disabled} onEdit={(bend, done) => contact({ bend }, done)} />
        </Field>
        {recipe.contact.bend > 0 && (
          <Field label="Reach" info="How far around the feet they lean.">
            <Amount label="Bend reach" value={recipe.contact.reach} min={4} max={64} limit={128} step={1} unit="px" disabled={disabled} onEdit={(reach, done) => contact({ reach }, done)} />
          </Field>
        )}
        <Field label="Leaves" info="The colour of the bits that fly up at each step; none = no bits.">
          <ColorField aria-label="Leaves colour" allowEmpty value={recipe.contact.leaves} disabled={disabled} onChange={(leaves) => contact({ leaves })} />
        </Field>
        <Field label="Ground" info={'The kind of ground the area is, for example "tall grass". On Terrain event nodes and the encounter tables of the plugins listen for it by name. Empty = whatever is under it.'}>
          <GroundField key={`${node.id}:${recipe.ground}`} value={recipe.ground} suggestions={grounds} disabled={disabled} onCommit={(ground) => set({ ground })} />
        </Field>
      </Card>
    </div>
  )
}

/** Commits when it is left, on Enter, or when a suggestion is picked: one undo step. */
function GroundField({ value, suggestions, disabled, onCommit }: { value: string; suggestions: readonly string[]; disabled?: boolean; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  const commit = (text: string) => {
    if (text.trim() !== value) onCommit(text.trim())
  }
  return (
    <SuggestInput
      aria-label="Ground kind"
      className="ed-input w-full"
      placeholder="tall grass"
      value={draft}
      suggestions={suggestions}
      disabled={disabled}
      onValueChange={setDraft}
      onPick={(v) => {
        setDraft(v)
        commit(v)
      }}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => e.key === 'Enter' && commit(draft)}
    />
  )
}

function PlantCard({ plant, share, tileset, graphic, graphicUrl, disabled, onEdit, onRemove }: { plant: ScatterPlant; share: number; tileset: TilesetData | undefined; graphic: GraphicInfo | undefined; graphicUrl: string | undefined; disabled?: boolean; onEdit: (patch: Partial<ScatterPlant>, done?: boolean) => void; onRemove: () => void }) {
  const [cropping, setCropping] = useState(false)
  const url = plant.tilesetId ? tileset?.dataUrl : graphicUrl
  const img = usePicture(url ?? '')
  const name = plantName(plant, tileset?.name)
  const missing = plant.tilesetId ? !tileset : !graphic
  const size = img ? { width: img.naturalWidth, height: img.naturalHeight } : null
  // The scale being typed shows in the preview before Enter applies it, as for a Sprite.
  const [draft, setDraft] = useState<number | null>(null)
  const scale = draft ?? plant.scaleMax
  const whole = size && scaledSize({ w: size.width, h: size.height }, scale)
  const part = plant.crop ?? (size && { x: 0, y: 0, w: size.width, h: size.height })
  const smaller = 1 - plant.scaleMin / plant.scaleMax
  return (
    <>
      <Card
        collapsible
        openKey={`props.scatter.plant.${plant.id}`}
        icon={<PlantThumb url={url} crop={plant.crop} />}
        title={name}
        summary={`${Math.round(share * 100)} %${missing ? ' · missing' : ''}`}
        data-testid="scatter-plant"
        actions={
          <>
            <IconButton title="Crop: which part of the picture" aria-label={`Crop ${name}`} disabled={disabled || !img} onClick={() => setCropping(true)}>
              <Crop />
            </IconButton>
            <IconButton tone="danger" title={`Remove ${name}`} aria-label={`Remove ${name}`} disabled={disabled} onClick={onRemove}>
              <Trash2 />
            </IconButton>
          </>
        }
      >
        {url && whole && part && (
          <div className="flex h-52 min-h-0 flex-col" data-testid="plant-preview">
            <ZoomPane key={plant.id} width={whole.w} height={whole.h} maxFit={8} hint={false} compact focus={plant.crop ? { x: part.x * scale, y: part.y * scale, w: part.w * scale, h: part.h * scale } : null}>
              {(zoom) => (
                <div className="relative" style={{ width: whole.w * zoom, height: whole.h * zoom }}>
                  <img src={url} alt="" draggable={false} className="ed-pixelated block h-full w-full" />
                  {plant.crop && (
                    <div
                      data-testid="plant-crop-outline"
                      title={`The part that grows: ${part.w}×${part.h} px from ${part.x}, ${part.y}`}
                      className="pointer-events-none absolute border border-dashed border-yellow-400"
                      style={{ left: part.x * scale * zoom, top: part.y * scale * zoom, width: part.w * scale * zoom, height: part.h * scale * zoom, boxShadow: '0 0 0 1px rgba(0,0,0,0.6)' }}
                    />
                  )}
                </div>
              )}
            </ZoomPane>
          </div>
        )}
        <FieldRow>
          <EdButton size="sm" disabled={disabled || !img} title="Choose which part of the picture grows" onClick={() => setCropping(true)}>
            <Crop /> Crop…
          </EdButton>
          {plant.crop && !plant.tilesetId && (
            <EdButton size="sm" disabled={disabled} title="Take the crop away" onClick={() => onEdit({ crop: undefined })}>
              Whole picture
            </EdButton>
          )}
        </FieldRow>
        <Field label="Scale" stack info="How big it grows on the map: 1 = the picture's own pixels.">
          <ScaleField scale={plant.scaleMax} source={part && { w: part.w, h: part.h }} disabled={disabled} onApply={(v) => onEdit({ scaleMax: v, scaleMin: Math.round(Math.max(0.1, v * (1 - smaller)) * 1000) / 1000 })} onDraft={setDraft} />
        </Field>
        <Field label="Vary" info="Makes some of them smaller, by up to this much, at random.">
          <Amount label={`${name} vary`} value={Math.round(smaller * 100) / 100} min={0} max={0.9} step={0.05} percent disabled={disabled} onEdit={(v, done) => onEdit({ scaleMin: Math.round(Math.max(0.1, plant.scaleMax * (1 - v)) * 1000) / 1000 }, done)} />
        </Field>
        <Field label="Weight" info="How often it is picked next to the others: 20 grows twice as often as 10.">
          <Amount label={`${name} weight`} value={plant.weight} min={0} max={100} limit={1000} step={1} disabled={disabled} onEdit={(weight, done) => onEdit({ weight }, done)} />
        </Field>
        <Field label="Still part" info="The part of its height, from the foot, that neither the wind nor a walker moves: a trunk.">
          <Amount label={`${name} still part`} value={plant.still} min={0} max={0.95} step={0.05} percent disabled={disabled} onEdit={(v, done) => onEdit({ still: v }, done)} />
        </Field>
        <Field label="Blocks" info="A box on its foot nobody walks through, for trees.">
          <FieldRow>
            <Toggle aria-label={`${name} blocks`} checked={!!plant.solid} disabled={disabled} onChange={(on) => onEdit({ solid: on ? { width: 16, height: 8 } : undefined })} />
            {plant.solid && (
              <>
                <NumberField size="sm" integer min={1} max={512} unit="w" disabled={disabled} aria-label={`${name} box width`} value={plant.solid.width} onCommit={(width) => onEdit({ solid: { ...plant.solid!, width } })} />
                <NumberField size="sm" integer min={1} max={512} unit="h" disabled={disabled} aria-label={`${name} box height`} value={plant.solid.height} onCommit={(height) => onEdit({ solid: { ...plant.solid!, height } })} />
              </>
            )}
          </FieldRow>
        </Field>
        <Field label="Shadow">
          <Segmented aria-label={`${name} shadow`} value={plant.shadow} options={SHADOWS} onChange={(shadow) => !disabled && onEdit({ shadow })} />
        </Field>
      </Card>
      {/* beside the card, not in it: a closed card does not draw what it holds */}
      {img && (
        <CropImageDialog
          open={cropping}
          graphicId={name}
          url={url}
          size={{ width: img.naturalWidth, height: img.naturalHeight }}
          crop={plant.crop}
          tiles={plant.tilesetId ? (tileset?.atlas ?? DEFAULT_ATLAS) : undefined}
          onApply={(crop) => onEdit({ crop })}
          onClose={() => setCropping(false)}
        />
      )}
    </>
  )
}

/** Which part of a picked tileset is the new plant. */
function TilesetPart({ tileset, onPick, onClose }: { tileset: TilesetData; onPick: (crop: ScatterPlant['crop']) => void; onClose: () => void }) {
  const img = usePicture(tileset.dataUrl)
  if (!img) return null
  return (
    <CropImageDialog
      open
      graphicId={tileset.name}
      title="Choose the part that grows"
      confirmLabel="Add plant"
      url={tileset.dataUrl}
      size={{ width: img.naturalWidth, height: img.naturalHeight }}
      crop={tilePlantOf(tileset, '').crop}
      tiles={tileset.atlas ?? DEFAULT_ATLAS}
      onApply={onPick}
      onClose={onClose}
    />
  )
}

/** The project's saved recipes: a click copies one into the node. */
function PresetsCard({ recipe, name, disabled, onApply }: { recipe: ScatterRecipe; name: string; disabled?: boolean; onApply: (recipe: ScatterRecipe) => void }) {
  const presets = useTilesetSettings().scatter ?? []
  const [renaming, setRenaming] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const doomed = presets.find((p) => p.id === deleting)
  const change = (fn: (list: typeof presets) => typeof presets) => updateTilesetSettings((s) => ({ ...s, scatter: fn(s.scatter ?? []) }))
  const save = () => {
    const id = crypto.randomUUID()
    change((list) => [...list, { id, name: presetNamed(list, name), recipe }])
    setRenaming(id)
  }
  return (
    <Card
      caps
      collapsible
      defaultOpen
      openKey="props.card.ScatterPresets"
      title="Presets"
      summary={presets.length > 0 ? String(presets.length) : undefined}
      info="Recipes saved for the whole project. A click copies one into this node; the node keeps its own copy, so changing the preset later does not change maps that used it. Double-click renames."
      data-testid="scatter-presets"
    >
      <EdButton size="sm" disabled={recipe.plants.length === 0} onClick={save}>
        <Save /> Save as preset
      </EdButton>
      {presets.length === 0 ? (
        <div className="ed-empty">No presets yet.</div>
      ) : (
        <Tree label="Scatter presets">
          {presets.map((p) => (
            <TreeItem
              key={p.id}
              depth={0}
              label={p.name}
              name={renaming === p.id ? <RenameInput initial={p.name} label="Preset name" onRename={(n) => change((list) => list.map((q) => (q.id === p.id ? { ...q, name: n } : q)))} onClose={() => setRenaming(null)} /> : p.name}
              sub={`${p.recipe.plants.length} plant${p.recipe.plants.length === 1 ? '' : 's'}`}
              title={`Use ${p.name} here (double-click to rename)`}
              icon={<Sprout className="ed-icon" />}
              onClick={() => !disabled && renaming !== p.id && onApply(p.recipe)}
              onDoubleClick={() => setRenaming(p.id)}
              actions={
                <>
                  <TreeRowButton title={`Save this recipe as ${p.name}`} onClick={() => change((list) => list.map((q) => (q.id === p.id ? { ...q, recipe } : q)))}><Save /></TreeRowButton>
                  <TreeRowButton title={`Delete ${p.name}`} danger onClick={() => setDeleting(p.id)}><Trash2 /></TreeRowButton>
                </>
              }
            />
          ))}
        </Tree>
      )}
      {doomed && (
        <InlineConfirm
          label={`Delete ${doomed.name}?`}
          confirmLabel="Delete"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            setDeleting(null)
            change((list) => list.filter((q) => q.id !== doomed.id))
          }}
        >
          Delete the preset <strong>{doomed.name}</strong>? Scatter nodes that used it keep what they have: each has its own copy.
        </InlineConfirm>
      )}
    </Card>
  )
}
