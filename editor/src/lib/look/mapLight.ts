// The light of the open map on the canvas (docs/lighting.md): what throws shadows and what shines, read from the scene tree and handed
// to the renderer the game uses (shared/light/renderer.ts), so shadows, lamps and rays look here as they do in the game. The content
// layer is lit right after it draws, before the map's look (lookMapPass).

import type { EntityData } from '@/types/editor'
import type { BridgeProps, LightProps, ShadowBodyProps, SpriteAssetInfo } from '../../../../shared/engine/types'
import { normalizeProps } from '../../../../shared/engine/components'
import { lightIn } from '../../../../shared/engine/light'
import { shadowBox, shadowOval } from '../../../../shared/engine/shadowBody'
import { SIDES, traversalBox } from '../../../../shared/engine/traversal'
import { deckShadows } from '../../../../shared/light/bridgeShadow'
import { lampOf, lightAnimates, lightLevel, raysOf, skyOf, type LightFrame, type LightPicture, type NodePlace } from '../../../../shared/light/frame'
import { recipeOf } from '../../../../shared/scatter/recipe'
import { plantShadows } from '../../../../shared/scatter/shadows'
import { owningEntity, type PictureNode, type ScatterNode, type SceneNode } from '../../../../shared/sceneTree'
import { sunAt } from '../../../../shared/sun'
import type { SunPreview } from '../gameView'
import { resolveImageItem } from '../imageItems'
import { shown, type SceneIndex } from '../sceneIndex'
import { grownPlants } from '../scatter'
import { getCanvasViewRect } from './lookView'
import { resolveSprite, type ResolvedSprite } from '../spriteImages'

interface Standing {
  entity: EntityData
  place: NodePlace
}

/** What of a map matters for its light; worked out once per tree. */
export interface MapLights {
  sun: { id: string; props: LightProps } | null
  lamps: (Standing & { props: LightProps })[]
  blocks: (Standing & { props: ShadowBodyProps })[]
  ovals: (Standing & { props: ShadowBodyProps })[]
  /** Bridges with art of their own. */
  bridges: (Standing & { props: BridgeProps })[]
  /** Pictures that stand on their node's foot, with the Shadow Body that says so (an oval's throw none, they only stand on it). */
  outlines: (Standing & { props: ShadowBodyProps; picture: PictureNode | null })[]
  /** Entities with a sprite and no Shadow Body anywhere in them: they throw one when the light says so. */
  characters: Standing[]
  /** The shown Scatter nodes some of whose plants throw shadows. */
  plants: ScatterNode[]
}

/** The shown pictures that travel with an entity: the ones below it, not those of an entity inside it. */
function picturesOf(nodes: readonly SceneNode[]): PictureNode[] {
  return nodes.flatMap((n) => (n.visible === false ? [] : n.type === 'picture' ? [n] : n.type === 'group' ? picturesOf(n.children) : []))
}

/** The shown Scatter nodes with a plant that throws a shadow. */
const shadyPlants = (index: SceneIndex): ScatterNode[] =>
  index.layers.filter((l): l is ScatterNode => l.type === 'scatter' && shown(index, l.id) && recipeOf(l.recipe).plants.some((p) => p.shadow !== 'none'))

/** `entities`: the shown ones. */
export function collectLights(index: SceneIndex, entities: readonly EntityData[]): MapLights {
  const out: MapLights = { sun: null, lamps: [], blocks: [], ovals: [], bridges: [], outlines: [], characters: [], plants: shadyPlants(index) }
  const chain = new Map<string, string[]>()
  const bodies: string[] = []
  const standing: { s: Standing; body: ShadowBodyProps | null }[] = []
  for (const entity of entities) {
    const entry = index.byId.get(entity.id)
    const ancestors = entry?.ancestors ?? []
    chain.set(entity.id, ancestors.flatMap((a) => (a.type === 'entity' ? [a.id] : [])))
    const parent = owningEntity(ancestors)?.id
    const s: Standing = { entity, place: { id: entity.id, ...(parent ? { parent } : {}) } }
    const { Light, ShadowBody, Bridge } = entity.components
    if (Bridge && entry && 'children' in entry.node && hasArt(entry.node.children ?? [])) out.bridges.push({ ...s, props: normalizeProps('Bridge', Bridge) as BridgeProps })
    if (Light) {
      const props = normalizeProps('Light', Light) as LightProps
      if (props.type !== 'sun') out.lamps.push({ ...s, props })
      else out.sun ??= { id: entity.id, props }
    }
    const body = ShadowBody ? (normalizeProps('ShadowBody', ShadowBody) as ShadowBodyProps) : null
    if (body) bodies.push(entity.id)
    standing.push({ s, body })
    if (body?.shape === 'block' && entity.components.Sprite?.visible !== false) out.blocks.push({ ...s, props: body })
    if (body?.shape === 'oval') out.ovals.push({ ...s, props: body })
    if (body?.shape === 'outline' || body?.shape === 'oval') {
      const node = entry?.node
      if (node && 'children' in node) for (const picture of picturesOf(node.children ?? [])) out.outlines.push({ ...s, props: body, picture })
      if (hasSprite(entity)) out.outlines.push({ ...s, props: body, picture: null })
    }
  }
  // A body on a node counts for every node above and below it.
  const covered = new Set(bodies.flatMap((id) => [id, ...(chain.get(id) ?? [])]))
  for (const { s, body } of standing) {
    if (body || !hasSprite(s.entity) || covered.has(s.entity.id) || (chain.get(s.entity.id) ?? []).some((id) => bodies.includes(id))) continue
    out.characters.push(s)
  }
  return out
}

/** Whether a deck is drawn: tiles or pictures that are shown, not those of an entity on it. */
const hasArt = (nodes: readonly SceneNode[]): boolean =>
  nodes.some((n) => n.visible !== false && (n.type === 'tile' || n.type === 'picture' || (n.type === 'group' && hasArt(n.children))))

const hasSprite = (e: EntityData) => typeof e.components.Sprite?.asset === 'string' && e.components.Sprite.asset !== '' && e.components.Sprite.visible !== false

/** A change being dragged on the map, shown before it is one (the handles of a Shadow Body or a Light). */
export interface LightDraft {
  id: string
  patch: Partial<ShadowBodyProps> | Partial<LightProps>
}
let draft: LightDraft | null = null
const listeners = new Set<() => void>()
export function setLightDraft(next: LightDraft | null): void {
  if (draft === next) return
  draft = next
  for (const l of listeners) l()
}
export function onLightDraft(l: () => void): () => void {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
/** The props of a node with the change being dragged over them. */
export const draftOf = <T extends object>(id: string, props: T): T => (draft?.id === id ? { ...props, ...draft.patch } : props)

export interface LightView {
  lights: MapLights
  assets: Record<string, SpriteAssetInfo>
  /** Where a node is drawn now (it may be dragged). */
  at: (entity: EntityData) => { x: number; y: number }
  sun: SunPreview
  /** The time profile in view. */
  profile: string | null
  /** What the plants of the map are drawn from, and how many tiles wide it is. */
  tilesets?: Record<string, HTMLImageElement>
  mapWidth?: number
}

/** How far outside the view a plant's shadow may begin, and the steps the part of the map they are looked for in goes by: a pan does not change it each time. */
const SHADOW_REACH = 448
const SHADOW_STEP = 256
const down = (v: number) => Math.floor(v / SHADOW_STEP) * SHADOW_STEP

type TextureOf = (img: TexImageSource & object) => WebGLTexture | null

/** The frame to draw at a time (seconds; 0 = standing still), without the part of the map it is for. */
export function lightFrame({ lights, assets, at, sun: preview, profile, tilesets = {}, mapWidth = 0 }: LightView, time: number, textureOf: TextureOf): Omit<LightFrame, 'area'> {
  const { settings, hour } = preview
  const sun = sunAt(hour, settings)
  const node = lights.sun && draftOf(lights.sun.id, lightIn(lights.sun.props, profile))
  const pictures: LightPicture[] = []
  const add = (r: ResolvedSprite | null, x: number, y: number, foot: number, casts: boolean, place: NodePlace, flipX: boolean, flipY: boolean) => {
    const texture = r && textureOf(r.img)
    if (!r || !texture) return
    const w = r.img.naturalWidth || r.img.width
    const h = r.img.naturalHeight || r.img.height
    const [u0, u1] = [r.src.x / w, (r.src.x + r.src.w) / w]
    const [v0, v1] = [r.src.y / h, (r.src.y + r.src.h) / h]
    const left = x + r.dest.x
    const top = y + r.dest.y
    pictures.push({ left, right: left + r.dest.w, top, bottom: top + r.dest.h, foot, casts, node: place, texture, uv: [flipX ? u1 : u0, flipY ? v1 : v0, flipX ? u0 : u1, flipY ? v0 : v1] })
  }
  const sprite = (entity: EntityData, foot: number, casts: boolean, place: NodePlace) => {
    const s = entity.components.Sprite!
    const r = resolveSprite(assets[String(s.asset)], s)
    const p = at(entity)
    add(r, p.x, p.y, p.y + foot, casts, place, !!r?.flipX, false)
  }
  for (const { entity, place, props: saved, picture } of lights.outlines) {
    const body = draftOf(entity.id, saved)
    const props = body.shape === 'oval' ? { casts: false, offsetY: 0 } : body
    if (!picture) {
      sprite(entity, props.offsetY, props.casts, place)
      continue
    }
    const p = at(entity)
    const r = resolveImageItem(picture, assets)
    add(r, picture.x + p.x - entity.x, picture.y + p.y - entity.y, p.y + props.offsetY, props.casts, place, !!picture.flipX !== !!r?.flipX, !!picture.flipY)
  }
  if (settings.characters) for (const { entity, place } of lights.characters) sprite(entity, 0, true, place)
  // Plants near the view: what stands outside it may throw its shadow into it.
  const plants = lights.plants.flatMap((node) => {
    const grown = grownPlants(node, mapWidth, { tilesets, assets })
    const texture = grown && textureOf(grown.pictures.canvas)
    const view = getCanvasViewRect()
    if (!grown || !texture || !view) return []
    const [x, y] = [down(view.x - SHADOW_REACH), down(view.y - SHADOW_REACH)]
    const near = { x, y, width: down(view.x + view.w + SHADOW_REACH) + SHADOW_STEP - x, height: down(view.y + view.h + SHADOW_REACH) + SHADOW_STEP - y }
    return plantShadows(grown.field, { atlas: grown.pictures.atlas, texture }, near, { x: 0, y: 0 }, () => 0)
  })
  for (const p of plants) if (p.picture) pictures.push(p.picture)
  pictures.sort((a, b) => a.foot - b.foot)
  return {
    boxes: lights.blocks.map(({ entity, place, props }) => ({ ...shadowBox(draftOf(entity.id, props), at(entity).x, at(entity).y), node: place })),
    pictures,
    sun,
    softness: settings.softness,
    ovals: [...lights.ovals.map(({ entity, props }) => shadowOval(draftOf(entity.id, props), at(entity).x, at(entity).y)), ...plants.flatMap((p) => p.oval ?? [])],
    decks: deckShadows(
      lights.bridges.map(({ entity, props }) => {
        const b = traversalBox(props, at(entity))
        return { box: [b.left, b.top, b.right, b.bottom], level: props.level, ends: SIDES.filter((side) => props[side] === 'end') }
      }),
    ),
    sky: node && skyOf(node, sun, settings, time),
    rays: node && raysOf(node, sun, settings, time),
    lamps: lights.lamps.flatMap(({ entity, place, props }, i) => {
      const p = at(entity)
      const lamp = lampOf(draftOf(entity.id, lightIn(props, profile)), p.x, p.y, { time, seed: i, node: place })
      return lamp ? [lamp] : []
    }),
    level: node ? lightLevel(node) : [1, 1, 1],
  }
}

/** Whether the light of a map changes by itself with time. */
export const lightMoves = ({ lights, profile }: Pick<LightView, 'lights' | 'profile'>): boolean =>
  [...(lights.sun ? [lights.sun] : []), ...lights.lamps].some((l) => lightAnimates(lightIn(l.props, profile)))
