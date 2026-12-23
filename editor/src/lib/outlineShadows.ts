// The shadows of sprite outlines on the map (docs/lighting.md "Outlines"): the pictures of nodes whose Shadow Body has the shape
// Sprite outline, sheared along the ground the way the sun throws them. On flat ground only, like the shadows of blocks: where a
// picture itself stands nothing is darkened (the game shades it by its height).
import type { EntityData } from '@/types/editor'
import type { ShadowBodyProps } from '../../../shared/engine/types'
import type { SunLight } from '../../../shared/sun'
import type { SceneNode, PictureNode } from '../../../shared/sceneTree'
import { resolveImageItem } from './imageItems'
import type { SceneIndex } from './sceneIndex'
import type { SpriteAssetInfo } from '../../../shared/engine/types'

export interface OutlinePicture {
  entityId: string
  /** The node's anchor and, from it, the row it stands on. */
  x: number
  y: number
  footOffset: number
  casts: boolean
  picture: Pick<PictureNode, 'assetId' | 'graphicId' | 'crop' | 'x' | 'y' | 'scale' | 'flipX' | 'flipY' | 'originX' | 'originY'>
}

/** The shown pictures that travel with an entity: its own sprite and the ones below it, not those of an entity inside it. */
export function outlinePictures(index: SceneIndex, entity: EntityData, props: ShadowBodyProps): OutlinePicture[] {
  const base = { entityId: entity.id, x: entity.x, y: entity.y, footOffset: props.offsetY, casts: props.casts }
  const out: OutlinePicture[] = []
  const walk = (nodes: readonly SceneNode[]) => {
    for (const n of nodes) {
      if (n.visible === false) continue
      if (n.type === 'picture') out.push({ ...base, picture: n })
      else if (n.type === 'group') walk(n.children)
    }
  }
  const node = index.byId.get(entity.id)?.node
  if (node && 'children' in node) walk(node.children ?? [])
  const sprite = entity.components.Sprite
  if (sprite && typeof sprite.asset === 'string' && sprite.asset) {
    out.push({ ...base, picture: { assetId: sprite.asset, x: entity.x + Number(sprite.offsetX ?? 0), y: entity.y + Number(sprite.offsetY ?? 0), scale: Number(sprite.scale ?? 1), flipX: sprite.flipX === true } })
  }
  return out
}

/** The canvas transform that lays an upright picture down as its shadow: (x, y) -> (x + sun.x * h, foot + sun.y * h), h = foot - y. */
export const shadowTransform = (foot: number, sun: Pick<SunLight, 'x' | 'y'>): [number, number, number, number, number, number] => [1, 0, -sun.x, -sun.y, sun.x * foot, foot + sun.y * foot]

const SHADE = '10,13,31'
/** Below this the art is its own soft spot under the foot, not the thing. */
const SOLID = 191
const outlines = new WeakMap<object, Map<string, HTMLCanvasElement | null>>()

/** The solid part of a picture in one dark colour; null when its pixels cannot be read. */
function darkOutline(img: CanvasImageSource & object, src: { x: number; y: number; w: number; h: number }): HTMLCanvasElement | null {
  let byPart = outlines.get(img)
  if (!byPart) outlines.set(img, (byPart = new Map()))
  const key = `${src.x},${src.y},${src.w},${src.h}`
  const hit = byPart.get(key)
  if (hit !== undefined) return hit
  let made: HTMLCanvasElement | null = null
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(src.w))
  canvas.height = Math.max(1, Math.round(src.h))
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.drawImage(img, src.x, src.y, src.w, src.h, 0, 0, canvas.width, canvas.height)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const [r, g, b] = SHADE.split(',').map(Number)
    for (let i = 0; i < pixels.data.length; i += 4) pixels.data.set([r, g, b, pixels.data[i + 3] >= SOLID ? 255 : 0], i)
    ctx.putImageData(pixels, 0, 0)
    made = canvas
  }
  byPart.set(key, made)
  return made
}

let scratch: HTMLCanvasElement | null = null

/** Draws the shadows as one dark area (they do not add up where they overlap), left out where a picture stands. `at`: where a node is drawn now. */
export function drawOutlineShadows(
  ctx: CanvasRenderingContext2D,
  list: readonly OutlinePicture[],
  assets: Record<string, SpriteAssetInfo>,
  at: (o: OutlinePicture) => { x: number; y: number },
  sun: SunLight,
  map: { width: number; height: number },
): void {
  if (list.length === 0 || sun.strength <= 0) return
  scratch ??= document.createElement('canvas')
  const { width, height } = ctx.canvas
  if (scratch.width !== width || scratch.height !== height) {
    scratch.width = width
    scratch.height = height
  }
  const pad = scratch.getContext('2d')
  if (!pad) return
  const view = ctx.getTransform()
  pad.setTransform(1, 0, 0, 1, 0, 0)
  pad.globalCompositeOperation = 'source-over'
  pad.clearRect(0, 0, width, height)
  pad.setTransform(view)
  pad.imageSmoothingEnabled = false
  // the part of the map in sight
  const back = view.inverse()
  const a = back.transformPoint({ x: 0, y: 0 })
  const b = back.transformPoint({ x: width, y: height })
  pad.save()
  pad.beginPath()
  pad.rect(0, 0, map.width, map.height)
  pad.clip()
  const drawn = list.flatMap((o) => {
    const resolved = resolveImageItem(o.picture, assets)
    if (!resolved) return []
    const now = at(o)
    const left = o.picture.x + now.x - o.x + resolved.dest.x
    const top = o.picture.y + now.y - o.y + resolved.dest.y
    const foot = now.y + o.footOffset
    const { w, h } = resolved.dest
    const tall = Math.max(0, foot - top)
    const x0 = Math.min(left, left + sun.x * tall)
    const x1 = Math.max(left + w, left + w + sun.x * tall)
    if (x1 < a.x || x0 > b.x || Math.max(top + h, foot + sun.y * tall) < a.y || Math.min(top, foot + sun.y * tall) > b.y) return []
    const outline = darkOutline(resolved.img as CanvasImageSource & object, resolved.src)
    return outline ? [{ o, outline, left, top, w, h, foot, tall, flipX: !!o.picture.flipX !== !!resolved.flipX, flipY: !!o.picture.flipY }] : []
  })
  const put = (d: (typeof drawn)[number]) => {
    pad.translate(d.left + d.w / 2, d.top + d.h / 2)
    pad.scale(d.flipX ? -1 : 1, d.flipY ? -1 : 1)
    pad.drawImage(d.outline, -d.w / 2, -d.h / 2, d.w, d.h)
  }
  for (const d of drawn) {
    if (!d.o.casts) continue
    pad.save()
    pad.transform(...shadowTransform(d.foot, sun))
    pad.beginPath()
    pad.rect(d.left, d.top, d.w, d.tall)
    pad.clip()
    put(d)
    pad.restore()
  }
  pad.globalCompositeOperation = 'destination-out'
  for (const d of drawn) {
    pad.save()
    put(d)
    pad.restore()
  }
  pad.restore()
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha *= sun.strength
  ctx.drawImage(scratch, 0, 0)
  ctx.restore()
}
