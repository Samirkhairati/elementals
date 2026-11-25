import React, { useMemo } from 'react'
import { Maximize, PenLine, RotateCcw, Square } from 'lucide-react'
import { COMPONENT_SCHEMAS } from '../../../../../shared/engine/components'
import { FIT_TILE, colliderLocalRect, fitColliderToSprite, normalizeCollider, sameCollider, type ColliderPatch } from '@/lib/entityVisuals'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'
import { EdButton, Field, InfoTip, NumberField, Segmented, Toggle } from '../ui/controls'
import { polygonColliderBox, rectCorners } from '@/lib/polygonEdit'
import { polygonEditStore, usePolygonEdit } from '@/lib/polygonEditStore'
import { ShapeEditorHelp } from '../panels/ShapeEditorHelp'
import { EntityViewport } from './EntityViewport'
import type { CustomEditorProps } from './customEditors'

const selectSprites = (c: EditorContextValue) => ({ spriteAssets: c.spriteAssets })


export function ColliderComponentEditor({ entityId, value, components, onChange, onChangeMany }: CustomEditorProps) {
  const { spriteAssets } = useEditorSelector(selectSprites)
  const collider = useMemo(() => normalizeCollider(value), [value])
  const current: ColliderPatch = { width: collider.width, height: collider.height, offsetX: collider.offsetX, offsetY: collider.offsetY }

  const sprite = components.Sprite
  const asset = sprite?.asset ? spriteAssets[sprite.asset] : undefined
  // The sprite is a dimmed silhouette here: this diagram is about the collider.
  const silhouette = useMemo(
    () =>
      sprite && asset
        ? {
            facing: sprite.facing ?? 'down',
            animation: '',
            frame: Number(sprite.frame) || 0,
            offsetX: Number(sprite.offsetX) || 0,
            offsetY: Number(sprite.offsetY) || 0,
            scale: Number(sprite.scale) > 0 ? Number(sprite.scale) : 1,
            flipX: !!sprite.flipX,
            tint: '',
            opacity: 0.55,
          }
        : undefined,
    [sprite, asset],
  )

  const spriteFit = useMemo(() => (asset && sprite ? fitColliderToSprite(asset.meta, sprite) : null), [asset, sprite])
  /** One number changed: kept as typed (the map's magnet snaps when dragging, the numbers never do). */
  const commit = (key: keyof ColliderPatch, v: number) => onChange(key, v)
  const isTileFit = sameCollider(current, FIT_TILE)
  const isSpriteFit = !!spriteFit && sameCollider(current, spriteFit)
  const defaults = COMPONENT_SCHEMAS.Collider.defaultProps as { width: number; height: number; offsetX: number; offsetY: number; isSolid: boolean }
  const isDefault = isTileFit && collider.isSolid === defaults.isSolid
  const { colliderEntityId } = usePolygonEdit()
  const drawingOnMap = colliderEntityId === entityId
  const polygon = collider.shape === 'polygon' && collider.points ? { points: collider.points, closed: collider.closed !== false } : null

  // A trigger made of Areas (painted tiles, several shapes or several Areas): the Areas are what is edited, not a box.
  const areaCount = Array.isArray(value.areas) ? value.areas.length : 0
  if (areaCount > 0) {
    return (
      <div className="flex items-center gap-1.5 text-ed-label text-muted-foreground" data-testid="collider-areas">
        Made of {areaCount === 1 ? 'an Area' : `${areaCount} Areas`} of tiles and shapes
        <InfoTip label="Editing Areas">
          Select an Area (or one of its items) in the Scene panel: the Collision panel and the collision tools edit its painted tiles and
          shapes, drawn light blue on the map.
        </InfoTip>
      </div>
    )
  }

  const shapeField = (
    <Field label="Shape" info="Box: a rectangle on the anchor. Polygon: any shape, closed (a solid area) or open (a line that cannot be crossed), drawn on the map.">
      <Segmented<'box' | 'polygon'>
        aria-label="Collider shape"
        value={polygon ? 'polygon' : 'box'}
        options={[
          { value: 'box', label: 'Box' },
          { value: 'polygon', label: 'Polygon' },
        ]}
        onChange={(v) => {
          if (v === 'box') {
            if (drawingOnMap) polygonEditStore.set({ colliderEntityId: null })
            onChangeMany({ shape: undefined, points: undefined, closed: undefined })
            return
          }
          // Starts as the current box, ready to reshape on the map.
          const points = rectCorners(colliderLocalRect(collider))
          onChangeMany({ shape: 'polygon', points, closed: true, ...polygonColliderBox(points) })
          polygonEditStore.set({ colliderEntityId: entityId, selectedShapeId: null })
        }}
      />
    </Field>
  )

  if (polygon) {
    return (
      <div className="flex flex-col gap-3" data-testid="collider-editor">
        <Field label="Solid" info="Solid blocks the player and other entities. Off lets them walk through; the area still exists for events.">
          <Toggle checked={collider.isSolid} onChange={(v) => onChange('isSolid', v)} aria-label="Solid" />
        </Field>
        {shapeField}
        <Field label="Kind">
          <Segmented<'closed' | 'open'>
            aria-label="Polygon kind"
            value={polygon.closed ? 'closed' : 'open'}
            options={[
              { value: 'closed', label: 'Closed' },
              { value: 'open', label: 'Open line' },
            ]}
            onChange={(v) => (v === 'open' || polygon.points.length >= 3) && onChange('closed', v === 'closed')}
          />
        </Field>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span data-testid="collider-points">{polygon.points.length} points</span>
          <ShapeEditorHelp />
        </div>
        <EdButton
          variant={drawingOnMap ? 'primary' : 'default'}
          aria-pressed={drawingOnMap}
          onClick={() => polygonEditStore.set({ colliderEntityId: drawingOnMap ? null : entityId, selectedShapeId: null })}
          title={drawingOnMap ? 'Stop editing the collider on the map (Esc)' : 'Edit the polygon on the map: drag its points, or click elsewhere to draw a new one'}
        >
          <PenLine /> {drawingOnMap ? 'Done editing on map' : 'Edit on map'}
        </EdButton>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3" data-testid="collider-editor">
      <Field label="Solid" info="Solid blocks the player and other entities. Off lets them walk through; the area still exists for events.">
        <Toggle checked={collider.isSolid} onChange={(v) => onChange('isSolid', v)} aria-label="Solid" />
      </Field>
      {shapeField}

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1">
          <span className="ed-section-title">Area</span>
          <InfoTip>
            The box is the entity's area: drag it or its handles to any size and place (snaps to 4px; hold Shift for single pixels), or resize it on the map, where the magnet snaps it to the grid.             The dashed square is the entity&apos;s tile, the cross its anchor. Ctrl/⌘ + scroll or pinch zooms, middle-drag or Alt-drag pans, and the Fit button resets the view.
          </InfoTip>
        </div>
        <EntityViewport asset={asset} sprite={silhouette} collider={collider} onColliderChange={(patch) => onChangeMany(patch)} />
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        <Field label="W" className="[grid-template-columns:20px_minmax(0,1fr)]" hint="Width">
          <NumberField value={collider.width} min={1} max={4096} step={1} unit="px" onCommit={(v) => commit('width', v)} aria-label="Width" />
        </Field>
        <Field label="H" className="[grid-template-columns:20px_minmax(0,1fr)]" hint="Height">
          <NumberField value={collider.height} min={1} max={4096} step={1} unit="px" onCommit={(v) => commit('height', v)} aria-label="Height" />
        </Field>
        <Field label="X" className="[grid-template-columns:20px_minmax(0,1fr)]" hint="Offset X: the box is centred on the anchor, then shifted">
          <NumberField value={collider.offsetX} step={1} unit="px" onCommit={(v) => commit('offsetX', v)} aria-label="Offset X" />
        </Field>
        <Field label="Y" className="[grid-template-columns:20px_minmax(0,1fr)]" hint="Offset Y: the box sits on the anchor, then shifted (+ is down)">
          <NumberField value={collider.offsetY} step={1} unit="px" onCommit={(v) => commit('offsetY', v)} aria-label="Offset Y" />
        </Field>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <EdButton size="sm" disabled={isTileFit} onClick={() => onChangeMany({ ...FIT_TILE })} title="32×32 on the entity's tile">
          <Square />
          Fit to tile
        </EdButton>
        <EdButton
          size="sm"
          disabled={!spriteFit || isSpriteFit}
          onClick={() => spriteFit && onChangeMany({ ...spriteFit })}
          title={spriteFit ? `Wrap the sprite (${spriteFit.width}×${spriteFit.height})` : 'Needs a Sprite with an asset'}
        >
          <Maximize />
          Fit to sprite
        </EdButton>
        <EdButton size="sm" disabled={isDefault} onClick={() => onChangeMany({ ...defaults })} title="Back to one solid tile">
          <RotateCcw />
          Reset
        </EdButton>
      </div>
    </div>
  )
}
