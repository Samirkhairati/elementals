import React from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { DropShadowDropdownItem } from '../look/DropShadowMenuItem'
import { Plus, Sparkles, Copy, CopyPlus, Trash2, Pipette, CircleDot } from 'lucide-react'
import { useSceneLibrary } from '@/lib/sceneLibrary'
import { PrefabMenuItems, type PrefabMenuParts } from '../ui/PrefabMenuItems'
import { instanceOf } from '../../../../../shared/scenes'
import type { SceneNode } from '../../../../../shared/sceneTree'
import { EntityData, ComponentType, type PropBag } from '@/types/editor'

const DROPDOWN_PARTS: PrefabMenuParts = { Item: DropdownMenuItem, Sub: DropdownMenuSub, SubTrigger: DropdownMenuSubTrigger, SubContent: DropdownMenuSubContent, Separator: DropdownMenuSeparator }

export interface CanvasContextMenuTarget {
  type: 'tile' | 'entity'
  tileX?: number
  tileY?: number
  /** The same place in the active layer's own cells (finer than a tile on a TileMap of 16 px cells). */
  cellX?: number
  cellY?: number
  /** The map pixel that was right-clicked (where a new entity goes while the magnet is off). */
  worldX?: number
  worldY?: number
  entity?: EntityData
  /** A tile menu opened over a picture of the active image layer. */
  pictureId?: string
}

export interface CanvasContextMenuState {
  isOpen: boolean
  x: number
  y: number
  target: CanvasContextMenuTarget | null
}

interface CanvasContextMenuProps {
  menuState: CanvasContextMenuState
  onClose: () => void
  /** Puts a new node on the map (a plain Node or a placed prefab, made with fresh ids). */
  onPlaceNode?: (make: (newId: () => string) => SceneNode) => void
  onCreateEntity: (
    name: string,
    x: number,
    y: number,
    components?: Partial<Record<ComponentType, PropBag>>
  ) => void
  /** The top toolbar's magnet: a new entity lands on the clicked tile instead of the exact pixel. */
  snapToGrid?: boolean
  onDuplicateEntity?: (id: string) => void
  onDeleteEntity?: (id: string) => void
  /** Sets the tint of an entity's area outline ('' = white). */
  onSampleTile?: (tileX: number, tileY: number) => void
  /** "Place multiple" on the picture that was right-clicked. */
  onPlaceMultiple?: (imageId: string) => void
  /** The drop shadow of the picture that was right-clicked: whether it has one, and adding it (null: not a picture). */
  pictureShadow?: (imageId: string) => { has: boolean; add: () => void } | null
  /** Shown next to the entry (the shortcut, if any). */
  placeMultipleKeys?: string
}

export function CanvasContextMenu({
  menuState,
  onClose,
  onCreateEntity,
  onPlaceNode,
  onDuplicateEntity,
  onDeleteEntity,
  onSampleTile,
  onPlaceMultiple,
  pictureShadow,
  placeMultipleKeys,
  snapToGrid = true,
}: CanvasContextMenuProps) {
  const prefabs = useSceneLibrary().prefabs
  const { isOpen, x, y, target } = menuState
  const tileX = target?.tileX ?? 0
  const tileY = target?.tileY ?? 0

  // Mounted only while open: MapCanvas re-renders often (hover, selection) and the closed menu built every entry.
  if (!isOpen) return null

  return (
    <DropdownMenu
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DropdownMenuTrigger asChild>
        <div
          style={{
            position: 'fixed',
            left: `${x}px`,
            top: `${y}px`,
            width: 1,
            height: 1,
            pointerEvents: 'none',
            opacity: 0,
          }}
        />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="start"
        side="bottom"
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          document.body.style.pointerEvents = ''
        }}
      >
        {target?.type === 'entity' && target.entity ? (
          <>
            <DropdownMenuLabel className="truncate text-foreground">
              {target.entity.name}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                onDuplicateEntity?.(target.entity!.id)
                onClose()
              }}
            >
              <Copy />
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                onDeleteEntity?.(target.entity!.id)
                onClose()
              }}
              destructive
            >
              <Trash2 />
              Delete Entity
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuLabel className="font-normal">
              Tile ({tileX}, {tileY})
            </DropdownMenuLabel>
            {target?.pictureId && onPlaceMultiple && (
              <>
                <DropdownMenuItem
                  onClick={() => {
                    onPlaceMultiple(target.pictureId!)
                    onClose()
                  }}
                >
                  <CopyPlus className="text-primary" />
                  Place multiple
                  {placeMultipleKeys && <DropdownMenuShortcut>{placeMultipleKeys}</DropdownMenuShortcut>}
                </DropdownMenuItem>
                {pictureShadow?.(target.pictureId) && (
                  <DropShadowDropdownItem
                    has={pictureShadow(target.pictureId!)!.has}
                    onClick={() => {
                      pictureShadow(target.pictureId!)!.add()
                      onClose()
                    }}
                  />
                )}
                <DropdownMenuSeparator />
              </>
            )}
            {(() => {
              // Where the entity goes: with the magnet on, the anchor of the clicked tile (a one-tile entity fills the
              // tile); off, the exact pixel that was right-clicked.
              const at = snapToGrid
                ? { x: tileX * 32 + 16, y: tileY * 32 + 32 }
                : { x: Math.round(target?.worldX ?? tileX * 32 + 16), y: Math.round(target?.worldY ?? tileY * 32 + 32) }
              return (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <CircleDot className="text-sky-400" />
                    Node
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuItem
                      title="An empty Node with its anchor here: add an AnimatedSprite, an Area or a StaticBody with a CollisionShape, an Event..."
                      onClick={() => {
                        if (onPlaceNode) onPlaceNode((newId) => ({ id: newId(), type: 'group', name: 'Node', x: at.x, y: at.y, children: [] }))
                        else onCreateEntity('New Entity', at.x, at.y, undefined)
                        onClose()
                      }}
                    >
                      <Plus className="text-primary" />
                      New Node
                    </DropdownMenuItem>
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <Sparkles className="text-amber-400" />
                        Instance Scene
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-60">
                        <PrefabMenuItems
                          prefabs={prefabs}
                          parts={DROPDOWN_PARTS}
                          onPick={(prefab) => {
                            if (onPlaceNode) onPlaceNode((newId) => instanceOf(prefab.id, newId(), prefab.name, at.x, at.y))
                            onClose()
                          }}
                        />
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )
            })()}

            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                onSampleTile?.(target?.cellX ?? tileX, target?.cellY ?? tileY)
                onClose()
              }}
            >
              <Pipette className="text-muted-foreground" />
              Sample Tile Here
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
