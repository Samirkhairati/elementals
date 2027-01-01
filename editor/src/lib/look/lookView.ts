// What the canvas shows of looks and what the Look panel edits: the profile in view (the top toolbar's Time
// profile menu, also the profile the panels edit), looks and their shaders on / off, animation, the mask being edited and its overlay, the brush.
// A tiny external store like canvasView; the view switches are remembered per browser.

import { useSyncExternalStore } from 'react'

/** Whose look: the map's, a layer's or a picture's. */
export type LookSubjectRef = { kind: 'map' } | { kind: 'layer'; layerId: string } | { kind: 'picture'; layerId: string; imageId: string }

export const subjectKey = (s: LookSubjectRef): string => (s.kind === 'map' ? 'map' : s.kind === 'layer' ? `layer:${s.layerId}` : `picture:${s.layerId}:${s.imageId}`)

export interface BrushSettings {
  /** Radius in pixels of the mask's space. */
  size: number
  feather: number
  flow: number
  erase: boolean
}

export interface LookViewState {
  /** The profile shown on the canvas and edited in the Look panel (null = the default looks). */
  profile: string | null
  /** Looks are drawn at all. */
  enabled: boolean
  /** The shaders of looks are drawn; off = their colours alone. */
  shaders: boolean
  /** What moves by itself does (ANIMATED; the canvas redraws while on). */
  animate: boolean
  /**
   * The mask being edited (its handles show on the canvas), and the part of it. `draw`: the next drag on the canvas lays the part
   * out (one just added); after that only its handles change it.
   */
  mask: { subject: string; maskId: string; componentId: string | null; draw?: boolean } | null
  /** The mask's colours or shaders are being changed, not its shape: its overlay is put away so the result shows. */
  tuning: boolean
  /** How the edited mask is shown: not, as a red overlay, or black and white. */
  overlay: 'off' | 'overlay' | 'bw'
  brush: BrushSettings
  /** A brush part is being edited: the canvas paints into it, and the toolbar has its brush and eraser. */
  brushing: boolean
  /** The Look panel edits this subject instead of following the selection. */
  pinned: LookSubjectRef | null
}

/** What `animate` moves, in words. */
export const ANIMATED = 'plants in the wind, animated tiles, shaders, god rays, clouds, mist, dust and flickering lamps'

const STORAGE_KEY = 'elementals.lookView'

const DEFAULTS: LookViewState = {
  profile: null,
  enabled: true,
  shaders: true,
  animate: false,
  mask: null,
  tuning: false,
  overlay: 'overlay',
  brush: { size: 24, feather: 0.6, flow: 0.8, erase: false },
  brushing: false,
  pinned: null,
}

function load(): LookViewState {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (!raw) return DEFAULTS
    const p = JSON.parse(raw) as Partial<LookViewState>
    return {
      ...DEFAULTS,
      profile: typeof p.profile === 'string' ? p.profile : null,
      enabled: p.enabled !== false,
      shaders: p.shaders !== false,
      animate: p.animate === true,
      overlay: p.overlay === 'off' || p.overlay === 'bw' ? p.overlay : 'overlay',
      brush: { ...DEFAULTS.brush, ...(p.brush ?? {}) },
    }
  } catch {
    return DEFAULTS
  }
}

let state: LookViewState = load()
const listeners = new Set<() => void>()

export function getLookView(): LookViewState {
  return state
}

export function setLookView(patch: Partial<LookViewState> | ((s: LookViewState) => Partial<LookViewState>)): void {
  const p = typeof patch === 'function' ? patch(state) : patch
  const next = { ...state, ...p }
  if ((Object.keys(p) as (keyof LookViewState)[]).every((k) => next[k] === state[k])) return
  state = next
  try {
    const { profile, enabled, shaders, animate, overlay, brush } = state
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ profile, enabled, shaders, animate, overlay, brush }))
  } catch {
    /* storage unavailable: keep the in-memory value */
  }
  listeners.forEach((l) => l())
}

export function subscribeLookView(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useLookView(): LookViewState {
  return useSyncExternalStore(subscribeLookView, getLookView)
}

/** The brush of a brush mask, or its eraser. */
export const setMaskEraser = (erase: boolean): void => setLookView((s) => ({ brush: { ...s.brush, erase } }))

/** Tests: back to the defaults. */
export function resetLookView(patch: Partial<LookViewState> = {}): void {
  state = { ...DEFAULTS, ...patch }
  listeners.forEach((l) => l())
}

// The part of the map the canvas showed last (map pixels): where new masks of a layer or the map are placed.
let viewRect: { x: number; y: number; w: number; h: number } | null = null
export const setCanvasViewRect = (r: { x: number; y: number; w: number; h: number } | null): void => {
  viewRect = r
}
export const getCanvasViewRect = () => viewRect

/** The subject a key names (subjectKey's inverse). */
export function parseSubjectKey(key: string): LookSubjectRef | null {
  if (key === 'map') return { kind: 'map' }
  const [kind, layerId, ...rest] = key.split(':')
  if (kind === 'layer' && layerId) return { kind: 'layer', layerId }
  if (kind === 'picture' && layerId && rest.length) return { kind: 'picture', layerId, imageId: rest.join(':') }
  return null
}
