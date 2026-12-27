import { useMemo, useRef } from 'react'
import { drawPlan, sceneIndex, withoutTypes, type DrawSegment, type SceneIndex } from '@/lib/sceneIndex'
import { useSceneLibrary } from '@/lib/sceneLibrary'
import type { EntityData } from '@/types/editor'
import type { SceneNode, SceneNodeType } from '../../../../../shared/sceneTree'

const NO_NODES: SceneNode[] = []
const NONE: ReadonlySet<SceneNodeType> = new Set()

const sameItems = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => x === b[i])

const sameSegment = (a: DrawSegment, b: DrawSegment) =>
  a.kind === b.kind && a.bare === b.bare && (a.kind === 'layers' ? sameItems(a.layers, (b as typeof a).layers) : sameItems(a.entities, (b as typeof a).entities))

export interface CanvasScene {
  index: SceneIndex
  /** What the canvas draws bottom to top (see `drawPlan`); a segment keeps its identity while its layers / entities are the same nodes. */
  segments: DrawSegment[]
  /** Every shown entity (the picking handles and the overlays work on all of them). Same array while the entities are the same nodes. */
  entities: readonly EntityData[]
}

/**
 * The scene tree of a map as the canvas needs it: the index and the draw plan, both computed once per tree, with segments
 * and the entity list handed out as the same objects while nothing in them changed, so memoised Konva layers skip redrawing
 * when something else in the tree (another layer, a picture elsewhere) was edited.
 * `hidden`: node types the View menu leaves out, but for the nodes of `keep` (null = not given): what is being worked on.
 */
export function useDrawPlan(nodes: SceneNode[] | undefined, hidden: ReadonlySet<SceneNodeType> = NONE, keep: readonly (string | null | undefined)[] = []): CanvasScene {
  const tree = nodes ?? NO_NODES
  // The scene library changing (a scene saved in another tab) re-expands the instances of this tree.
  const libraryVersion = useSceneLibrary().version
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const whole = useMemo(() => sceneIndex(tree), [tree, libraryVersion])
  const kept = keep.filter((id) => !!id).join('\n')
  const index = useMemo(() => withoutTypes(whole, hidden, new Set(kept.split('\n'))), [whole, hidden, kept])
  const plan = drawPlan(index)
  const last = useRef<{ segments: Map<string, DrawSegment>; entities: readonly EntityData[] }>({ segments: new Map(), entities: [] })

  const segments = plan.segments.map((seg) => {
    const old = last.current.segments.get(seg.key)
    return old && sameSegment(old, seg) ? old : seg
  })
  const entities = sameItems(last.current.entities, plan.entities) ? last.current.entities : (plan.entities as unknown as EntityData[])
  last.current = { segments: new Map(segments.map((s) => [s.key, s])), entities }
  return { index, segments, entities }
}
