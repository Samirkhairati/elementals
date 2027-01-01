// What the canvas shows (the top toolbar's View menu); the map itself never changes by it. A tiny external store so the
// toolbar and the Konva canvas share it without touching the editor context; persisted per browser.

import { useSyncExternalStore } from 'react'
import type { SceneNodeType } from '../../../../../shared/sceneTree'

/** `r,g,b` of an entity's StaticBody footprint (red: it blocks) and of its Areas (light blue: they detect), as the game's debug view draws them. */
export const BODY_RGB = '248,113,113'
export const AREA_RGB = '56,189,248'

export interface CanvasViewSettings {
  /** TileMaps. */
  tiles: boolean
  /** The Scatter nodes: what grows on the map. */
  scatter: boolean
  /** Sprite nodes: the pictures. */
  pictures: boolean
  /** AnimatedSprites: what the entities look like (off = only their anchors and areas). */
  sprites: boolean
  /** Plugins' map layers and nodes, and the old terrain. */
  plugins: boolean
  /** StaticBodies: the painted collision, its shapes and the bodies of entities. */
  collision: boolean
  /** Areas: painted tiles and shapes. */
  areas: boolean
  /** A mark on every Node with a Light. */
  lightNodes: boolean
  /** Which way the painted slopes, ledges and climbs go (a tile's Movement). */
  movement: boolean
  /** A mark on every Node with a Sound or a Sound Zone. */
  soundNodes: boolean
  /** The anchor of every entity. */
  anchors: boolean
  /** Draw name labels for every entity at high zoom (hover and selection always show one). */
  labels: boolean
  /** Event (lightning) badges on entities that have an Event. */
  badges: boolean
  /** Shadows, lamps, god rays and the light level, as the game shows them. */
  light: boolean
  /** Hide whatever is drawn outside the map (pictures and sprites that run past its edge). Off by default: the edge shows what is there. */
  clip: boolean
  /** Pictures can only be picked while their own layer is the selected one. Off: any picture can be picked while no layer (or an image layer) is selected. */
  lockImages: boolean
}

export type CanvasViewToggle = keyof CanvasViewSettings

export const DEFAULT_CANVAS_VIEW: CanvasViewSettings = {
  tiles: true,
  scatter: true,
  pictures: true,
  sprites: true,
  plugins: true,
  collision: true,
  areas: true,
  lightNodes: true,
  movement: true,
  soundNodes: true,
  anchors: true,
  labels: true,
  badges: true,
  light: true,
  clip: false,
  lockImages: true,
}

/** The node types each switch stands for: one that is off hides them, as their eyes would. */
const TYPES_OF: Partial<Record<CanvasViewToggle, readonly SceneNodeType[]>> = {
  tiles: ['tile'],
  scatter: ['scatter'],
  pictures: ['picture'],
  sprites: ['animatedSprite'],
  plugins: ['pluginLayer', 'pluginNode', 'terrain', 'objects'],
  collision: ['collision'],
  areas: ['area'],
}

const typeSets = new Map<string, ReadonlySet<SceneNodeType>>()
/** The node types that are not shown (the same set for the same switches). */
export function hiddenNodeTypes(view: CanvasViewSettings): ReadonlySet<SceneNodeType> {
  const types = (Object.keys(TYPES_OF) as CanvasViewToggle[]).flatMap((k) => (view[k] ? [] : TYPES_OF[k]!))
  const key = types.join()
  let set = typeSets.get(key)
  if (!set) typeSets.set(key, (set = new Set(types)))
  return set
}

const STORAGE_KEY = 'elementals.canvasView'

function load(): CanvasViewSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (!raw) return DEFAULT_CANVAS_VIEW
    const stored = JSON.parse(raw) as Partial<Record<CanvasViewToggle, unknown>>
    const next = { ...DEFAULT_CANVAS_VIEW }
    for (const key of Object.keys(next) as CanvasViewToggle[]) if (typeof stored[key] === 'boolean') next[key] = stored[key]
    return next
  } catch {
    return DEFAULT_CANVAS_VIEW
  }
}

let state: CanvasViewSettings = load()
const listeners = new Set<() => void>()

export function getCanvasView(): CanvasViewSettings {
  return state
}

export function setCanvasView(patch: Partial<CanvasViewSettings>) {
  const next = { ...state, ...patch }
  if ((Object.keys(next) as CanvasViewToggle[]).every((key) => next[key] === state[key])) return
  state = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    /* storage unavailable: keep the in-memory value */
  }
  listeners.forEach((l) => l())
}

export function toggleCanvasView(key: CanvasViewToggle) {
  setCanvasView({ [key]: !state[key] })
}

/** Test helper. */
export function resetCanvasView() {
  state = DEFAULT_CANVAS_VIEW
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function useCanvasView(): CanvasViewSettings {
  return useSyncExternalStore(subscribe, getCanvasView, getCanvasView)
}
