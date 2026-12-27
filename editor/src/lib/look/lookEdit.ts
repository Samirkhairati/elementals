// Pure helpers behind the Look panel: which subject the panel edits, editing one profile's look of it (a profile
// without its own look starts from a copy of the default), and fresh masks / components with sensible geometry.

import { LIGHT_HEIGHT_MAX, lookId, MAX_COMPONENTS, MAX_MASKS } from '../../../../shared/look/schema'
import type { Look, LookAdjust, LookMask, LookSet, LookShadow, MaskComponent, MaskComponentType, MaskMode } from '../../../../shared/look/types'
import type { ImageItem } from '@/types/editor'
import { isBranch, type SceneNode } from '../../../../shared/sceneTree'
import { sceneIndex } from '../sceneIndex'
import { layerHasLook, ownLook, withProfileLook } from './lookSubjects'
import type { LookSubjectRef } from './lookView'

type Box = { x: number; y: number; w: number; h: number }

/**
 * The subject the selection points at: the picked sprite, else the active TileMap / Node, else the map. A
 * selected Look node stands for the node it grades.
 */
export function selectedSubject(nodes: readonly SceneNode[], activeLayerId: string | null, selectedImageId: string | null): LookSubjectRef {
  const index = sceneIndex(nodes)
  const active = activeLayerId ? index.byId.get(activeLayerId) : undefined
  const layer = active?.node.type === 'look' ? active.ancestors[active.ancestors.length - 1] : active?.node
  if (layer?.type === 'picture') {
    const host = index.byId.get(layer.id)?.ancestors.slice(-1)[0]
    return host ? { kind: 'picture', layerId: host.id, imageId: layer.id } : { kind: 'map' }
  }
  if (!layer || !layerHasLook(layer)) return { kind: 'map' }
  if (isBranch(layer) && selectedImageId && index.byId.get(selectedImageId)?.ancestors.some((a) => a.id === layer.id)) {
    const host = index.byId.get(selectedImageId)!.ancestors.slice(-1)[0]
    return { kind: 'picture', layerId: host.id, imageId: selectedImageId }
  }
  return { kind: 'layer', layerId: layer.id }
}

export function findPicture(nodes: readonly SceneNode[], ref: LookSubjectRef): ImageItem | undefined {
  if (ref.kind !== 'picture') return undefined
  const node = sceneIndex(nodes).byId.get(ref.imageId)?.node
  return node?.type === 'picture' ? node : undefined
}

/**
 * The look a profile edits, as the panel shows it: its own; else (a profile without one) the default's, which the
 * first edit copies into the profile.
 */
export function lookInView(set: LookSet | undefined, profile: string | null): { look: Look | undefined; inherited: boolean } {
  const own = ownLook(set, profile)
  if (own || profile === null) return { look: own, inherited: false }
  return { look: set?.default, inherited: !!set?.default }
}

/** True when a look holds nothing at all (removed rather than stored, for the default look). */
export function isEmptyLook(l: Look): boolean {
  return l.enabled !== false && !l.adjust && !l.masks?.length && !l.vignette && !l.grain && !l.shaders?.length && !l.preset && !l.shadow
}

/**
 * The look set after editing a profile's look. An emptied default look is removed; a profile's look is kept even
 * when empty (an empty profile look means "nothing", unlike no look, which means "same as the default").
 */
export function editLookSet(set: LookSet | undefined, profile: string | null, change: (look: Look) => Look | undefined): LookSet | undefined {
  const { look } = lookInView(set, profile)
  const next = change(look ?? {})
  const keep = next && (profile !== null || !isEmptyLook(next)) ? next : undefined
  return withProfileLook(set, profile, keep)
}

/** The look set casts a drop shadow in some profile. */
export const hasShadow = (set: LookSet | undefined): boolean => !!set?.default?.shadow || Object.values(set?.profiles ?? {}).some((l) => !!l.shadow)

/**
 * A look set with a drop shadow in every profile: the default look and each profile's own look that has none yet (a
 * profile with its own look does not see the default's, so it gets the shadow too).
 */
export function withShadowEverywhere(set: LookSet | undefined, shadow: LookShadow): LookSet {
  const add = (l: Look | undefined): Look => (l?.shadow ? l : { ...(l ?? {}), shadow: { ...shadow } })
  const profiles = set?.profiles ? Object.fromEntries(Object.entries(set.profiles).map(([id, l]) => [id, add(l)])) : undefined
  return { ...(set ?? {}), default: add(set?.default), ...(profiles ? { profiles } : {}) }
}

// ── adjustments ────────────────────────────────────────────────────────────────────────────────────

/** An adjustment set with some fields replaced; undefined values are removed, and an empty set becomes undefined. */
export function patchAdjust(a: LookAdjust | undefined, patch: Partial<LookAdjust>): LookAdjust | undefined {
  const next: Record<string, unknown> = { ...(a ?? {}) }
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === 0 || (typeof v === 'object' && v !== null && Object.keys(v).length === 0)) delete next[k]
    else next[k] = v
  }
  return Object.keys(next).length > 0 ? (next as LookAdjust) : undefined
}

/** A look with its global adjustments replaced. */
export const withAdjust = (look: Look, adjust: LookAdjust | undefined): Look => {
  const { adjust: _old, ...rest } = look
  return adjust ? { ...rest, adjust } : rest
}

// ── masks ──────────────────────────────────────────────────────────────────────────────────────────

export const COMPONENT_LABELS: Record<MaskComponentType, string> = {
  all: 'Everything',
  linear: 'Linear gradient',
  radial: 'Radial gradient',
  rect: 'Marquee',
  brush: 'Brush',
  color: 'Colour',
  luminance: 'Brightness',
  rays: 'God rays',
  shadow: 'Shadow',
  lamps: 'Lamp light',
  height: 'Height map',
}

/** A row of the add menus: a kind of mask part, maybe with settings it starts with. */
export interface MaskChoice {
  type: MaskComponentType
  label: string
  title?: string
  range?: MaskRange
}
type MaskRange = { low: number; high: number; featherLow: number; featherHigh: number }
const kinds = (...types: MaskComponentType[]): MaskChoice[] => types.map((type) => ({ type, label: COMPONENT_LABELS[type] }))
/** A range of heights in pixels as a mask keeps it. */
const heights = (low: number, high: number, below: number, above: number): MaskRange => ({ low: low / LIGHT_HEIGHT_MAX, high: high / LIGHT_HEIGHT_MAX, featherLow: below / LIGHT_HEIGHT_MAX, featherHigh: above / LIGHT_HEIGHT_MAX })

/** The kinds of mask part as the add menus list them. */
export const COMPONENT_GROUPS: readonly { label: string; items: readonly MaskChoice[] }[] = [
  { label: 'Shapes', items: kinds('brush', 'linear', 'radial', 'rect', 'all') },
  { label: 'Picture', items: kinds('color', 'luminance') },
  { label: 'Light', items: kinds('rays', 'shadow', 'lamps') },
  {
    label: 'Height map',
    items: [
      { type: 'height', label: 'High up', title: 'Treetops, roofs and what else is far above the ground', range: heights(64, LIGHT_HEIGHT_MAX, 48, 0) },
      { type: 'height', label: 'Low down', title: 'The feet of what stands: trunks, legs, the bottom of walls', range: heights(1, 16, 0, 40) },
      { type: 'height', label: 'Everything that stands', title: 'Trees, houses, characters, but not the ground', range: heights(1, LIGHT_HEIGHT_MAX, 0, 0) },
      { type: 'height', label: 'The ground', title: 'All that does not stand up', range: heights(0, 0, 0, 1) },
    ],
  },
]

export const MODE_LABELS: Record<MaskMode, string> = { add: 'Add', subtract: 'Subtract', intersect: 'Intersect' }

const r1 = (v: number) => Math.round(v * 10) / 10

/** A new component of a type, placed in `box` (the mask's space: a picture's own pixels or the visible part of the map). */
export function newComponent(type: MaskComponentType, mode: MaskMode, box: Box, range?: MaskRange): MaskComponent {
  const id = lookId('c')
  const cx = r1(box.x + box.w / 2)
  const cy = r1(box.y + box.h / 2)
  switch (type) {
    case 'linear':
      return { id, mode, type, x1: cx, y1: r1(box.y), x2: cx, y2: cy }
    case 'radial':
      return { id, mode, type, cx, cy, rx: r1(box.w / 4), ry: r1(box.h / 4), feather: 0.5 }
    case 'rect':
      return { id, mode, type, x: r1(box.x + box.w / 4), y: r1(box.y + box.h / 4), w: r1(box.w / 2), h: r1(box.h / 2), feather: 0, radius: 0 }
    case 'brush':
      return { id, mode, type, strokes: [] }
    case 'color':
      return { id, mode, type, color: '#808080', range: 30, softness: 50 }
    case 'luminance':
      return { id, mode, type, low: 0.5, high: 1, featherLow: 0.15, featherHigh: 0 }
    case 'rays':
      return { id, mode, type, low: 0.3, high: 1, featherLow: 0.25, featherHigh: 0 }
    case 'shadow':
    case 'lamps':
      return { id, mode, type, low: 0.5, high: 1, featherLow: 0.45, featherHigh: 0 }
    case 'height':
      return { id, mode, type, ...(range ?? heights(16, LIGHT_HEIGHT_MAX, 8, 0)) }
    case 'all':
      return { id, mode, type }
  }
}

export function newMask(masks: readonly LookMask[], type: MaskComponentType, box: Box, range?: MaskRange): LookMask {
  const taken = new Set(masks.map((m) => m.name))
  let n = masks.length + 1
  while (taken.has(`Mask ${n}`)) n++
  return { id: lookId('m'), name: `Mask ${n}`, components: [newComponent(type, 'add', box, range)], adjust: {} }
}

export const canAddMask = (look: Look | undefined): boolean => (look?.masks?.length ?? 0) < MAX_MASKS
export const canAddComponent = (look: Look | undefined): boolean => (look?.masks ?? []).reduce((n, m) => n + m.components.length, 0) < MAX_COMPONENTS

export function updateMask(look: Look, maskId: string, change: (m: LookMask) => LookMask | null): Look {
  const masks = (look.masks ?? []).flatMap((m) => {
    if (m.id !== maskId) return [m]
    const next = change(m)
    return next ? [next] : []
  })
  const { masks: _old, ...rest } = look
  return masks.length > 0 ? { ...rest, masks } : rest
}

export function updateComponent(mask: LookMask, componentId: string, change: (c: MaskComponent) => MaskComponent | null): LookMask {
  return { ...mask, components: mask.components.flatMap((c) => (c.id !== componentId ? [c] : (change(c) ?? []) as MaskComponent[])) }
}

/** A part of a mask moved in its space (a colour or luminance range has no place: the same part back). */
export function moveComponent(c: MaskComponent, dx: number, dy: number): MaskComponent {
  switch (c.type) {
    case 'linear':
      return { ...c, x1: r1(c.x1 + dx), y1: r1(c.y1 + dy), x2: r1(c.x2 + dx), y2: r1(c.y2 + dy) }
    case 'radial':
      return { ...c, cx: r1(c.cx + dx), cy: r1(c.cy + dy) }
    case 'rect':
      return { ...c, x: r1(c.x + dx), y: r1(c.y + dy) }
    case 'brush':
      return c.strokes.length === 0 ? c : { ...c, strokes: c.strokes.map((s) => ({ ...s, points: s.points.map((v, i) => r1(v + (i % 2 ? dy : dx))) })) }
    default:
      return c
  }
}

/** Moves an item of a list by one place up (-1) or down (1). */
export function moveBy<T extends { id: string }>(list: readonly T[], id: string, by: -1 | 1): T[] {
  const i = list.findIndex((x) => x.id === id)
  const j = i + by
  if (i < 0 || j < 0 || j >= list.length) return [...list]
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}
