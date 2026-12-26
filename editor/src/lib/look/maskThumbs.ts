// The small black and white pictures of masks and their parts in the Look panel (like Lightroom's): what a mask selects of its
// subject, worked out by the shader that grades the map, over a small copy of the subject.

import type { MapData } from '@/types/editor'
import type { SpriteAssetInfo } from '../../../../shared/engine/types'
import type { LookSpace } from '../../../../shared/look/compile'
import { usesLightMap } from '../../../../shared/look/schema'
import { subjectToWorld, WORLD_SUBJECT, type LookPlacement } from '../../../../shared/look/shader'
import type { Look, LookMask, MaskComponent } from '../../../../shared/look/types'
import { mapPixelSize } from '../../../../shared/mapSize'
import type { SceneNode } from '../../../../shared/sceneTree'
import { resolveImageItem } from '../imageItems'
import { drawMapScenery } from '../mapScenery'
import { sceneIndex } from '../sceneIndex'
import { findPicture } from './lookEdit'
import { lookGL } from './lookGL'
import { mapLightNow } from './lookMapPass'
import { compileCached } from './lookSubjects'
import type { LookSubjectRef } from './lookView'
import { pictureBox } from './pictureBox'

/** The longest side of a picture, in its own pixels (twice what it is shown at). */
export const THUMB_PX = 88

type Size = { w: number; h: number }

export interface ThumbScene {
  /** The subject, small, on black. */
  canvas: HTMLCanvasElement
  uvToWorld: [number, number, number, number]
  subject: LookPlacement['subject']
  space: LookSpace
  subjectSize: Size
  mapSize: Size
}

/** The size of a thumbnail of something `w` x `h` big: never enlarged, never empty. */
export function thumbSize(w: number, h: number, side = THUMB_PX): Size & { k: number } {
  const k = Math.min(1, side / Math.max(1, w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), k }
}

/** A part of a mask alone, as if it were the whole mask. */
const partAsMask = (c: MaskComponent): LookMask => ({ id: c.id, name: '', components: [{ ...c, mode: 'add', visible: undefined }], adjust: {} })

const looks = new WeakMap<object, Look>()
/** A look of nothing but this mask (or part), the same object for the same one: compiled once. */
export function lookOf(thing: LookMask | MaskComponent): Look {
  let look = looks.get(thing)
  if (!look) {
    const mask = 'components' in thing ? thing : partAsMask(thing)
    look = { masks: [{ ...mask, visible: undefined, amount: undefined, shaders: undefined, adjust: { exposure: 0.01 } }] }
    looks.set(thing, look)
  }
  return look
}

const partsOf = (thing: LookMask | MaskComponent): readonly MaskComponent[] => ('components' in thing ? thing.components : [thing])
/** Whether the pixels of the subject count (else a blank one will do, which costs nothing). */
export const readsPicture = (things: readonly (LookMask | MaskComponent)[]): boolean => things.some((t) => partsOf(t).some((c) => c.type === 'color' || c.type === 'luminance'))

function blank(w: number, h: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) ctx.fillRect(0, 0, w, h)
  return ctx
}

/** The subject of a look, small. `draw` false = black (no part looks at its pixels). */
export function thumbScene(map: MapData, nodes: readonly SceneNode[], ref: LookSubjectRef, assets: Record<string, SpriteAssetInfo>, images: Record<string, HTMLImageElement>, draw: boolean): ThumbScene | null {
  const px = mapPixelSize(map)
  const mapSize = { w: px.width, h: px.height }
  const picture = findPicture(nodes, ref)
  if (picture) {
    const resolved = resolveImageItem(picture, assets)
    if (!resolved) return null
    const { subject } = pictureBox(picture, resolved, picture)
    const { w: sw, h: sh, x, y } = resolved.src
    const { w, h } = thumbSize(sw, sh)
    const ctx = blank(w, h)
    if (!ctx) return null
    if (draw) ctx.drawImage(resolved.img, x, y, sw, sh, 0, 0, w, h)
    const from = subjectToWorld(subject, 0, 0)
    const to = subjectToWorld(subject, sw, sh)
    return { canvas: ctx.canvas, uvToWorld: [from.x, from.y, to.x - from.x, to.y - from.y], subject, space: 'subject', subjectSize: { w: sw, h: sh }, mapSize }
  }
  const { w, h, k } = thumbSize(mapSize.w, mapSize.h)
  const ctx = blank(w, h)
  if (!ctx) return null
  if (draw) {
    const node = ref.kind === 'layer' ? sceneIndex(nodes).byId.get(ref.layerId)?.node : undefined
    ctx.scale(k, k)
    drawMapScenery(ctx, { width: map.width, height: map.height, nodes: node ? [node] : [...nodes] }, { tileImages: { get: (id) => images[id] }, assets, smooth: true, bleed: 0.5 / k })
  }
  return { canvas: ctx.canvas, uvToWorld: [0, 0, mapSize.w, mapSize.h], subject: WORLD_SUBJECT, space: 'world', subjectSize: mapSize, mapSize }
}

/** Draws masks and parts, each into its canvas. */
export function drawThumbs(scene: ThumbScene, things: readonly { target: HTMLCanvasElement; thing: LookMask | MaskComponent }[]): void {
  const gl = lookGL()
  if (!gl) return
  const { canvas, uvToWorld, subject, space, subjectSize, mapSize } = scene
  // the light of the whole map, coarse; what the canvas works with is put back after
  const was = gl.light
  gl.light = things.some(({ thing }) => usesLightMap(lookOf(thing))) ? mapLightNow(gl) : null
  for (const { target, thing } of things) {
    const compiled = compileCached([{ look: lookOf(thing), space }], { subjectSize, mapSize })
    const frame = { x: uvToWorld[0], y: uvToWorld[1], w: uvToWorld[2], h: uvToWorld[3] }
    const drawn = gl.render(canvas, canvas.width, canvas.height, { compiled, uvToWorld, snap: space === 'world', placement: { subject, frame, time: 0, preview: { mask: 0, mode: 'bw' } } })
    if (target.width !== canvas.width) target.width = canvas.width
    if (target.height !== canvas.height) target.height = canvas.height
    const ctx = target.getContext('2d')
    if (!ctx) continue
    ctx.clearRect(0, 0, target.width, target.height)
    if (drawn) ctx.drawImage(gl.canvas, 0, 0)
  }
  gl.light = was
}
