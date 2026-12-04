import { StrictMode, type ReactNode } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { CopiedTile, DebugInfo, TileSelection } from '@/types/editor'
import type { DataLayerNode } from '../../../shared/sceneTree'
import type { AutotileSet } from '../../../shared/autotile'
import type { AutotileJoin } from '@/lib/autotiles'
import { makeLayer, makeMap } from '@/test/helpers'
import { useSceneHarness } from '@/test/sceneHarness'
import { usePaintTools } from './usePaintTools'

const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>

// A Sides set of the tileset 'auto': mask n=1, e=2, s=4, w=8 at (m % 4, m / 4); (0, 4) is a plain variant of no road.
const SIDES = ['n', 'e', 's', 'w'] as const
const set: AutotileSet = {
  id: 'road',
  name: 'Road',
  mode: 'sides',
  terrains: [{ id: 'road', name: 'Road', color: '#c8a165' }],
  tiles: Array.from({ length: 16 }, (_, m) => ({ x: m % 4, y: Math.floor(m / 4), center: 'road', bits: Object.fromEntries(SIDES.filter((_, i) => m & (1 << i)).map((b) => [b, 'road'])) })),
}
const road = (m: number): CopiedTile => ({ tilesetId: 'auto', x: m % 4, y: Math.floor(m / 4) })
const idx = (x: number, y: number) => y * 4 + x

interface Opts {
  tool?: 'brush' | 'eraser'
  join?: AutotileJoin
  terrain?: boolean
  layer?: Record<string, unknown>
  selection?: TileSelection | null
  paintMode?: 'discontinuous' | 'random'
  density?: number
}

function setup(opts: Opts = {}) {
  const commitHistory = vi.fn()
  return renderHook(
    () => {
      const scene = useSceneHarness(makeMap({ width: 4, height: 4, nodes: [makeLayer('L1', opts.layer)] }), commitHistory)
      const tools = usePaintTools({
        activeMap: scene.activeMap,
        activeLayerId: 'L1',
        tileSelection: opts.selection === undefined ? null : opts.selection,
        activeTool: opts.tool ?? 'brush',
        paintMode: opts.paintMode ?? 'discontinuous',
        paintStartPos: null,
        getIndex: scene.tree.getIndex,
        commit: scene.tree.commit,
        commitView: scene.tree.commitView,
        setDebugInfo: vi.fn() as (i: DebugInfo) => void,
        autotile: opts.terrain === false ? null : { brush: { tilesetId: 'auto', setId: 'road', terrain: 'road' }, set, join: opts.join ?? 'connect' },
        scatterDensity: opts.density,
      })
      return { tools, layer: scene.activeMap!.nodes[0] as DataLayerNode }
    },
    { wrapper }
  )
}

describe('usePaintTools with a terrain picked', () => {
  it('the brush paints the terrain with no tile selected, every cell of a fast stroke joined', () => {
    const { result } = setup()
    act(() => result.current.tools.handlePaint(0, 1))
    act(() => result.current.tools.handlePaint(3, 1, { x: 0, y: 1 }))
    expect(result.current.layer.data).toEqual({ [idx(0, 1)]: road(2), [idx(1, 1)]: road(10), [idx(2, 1)]: road(10), [idx(3, 1)]: road(8) })
  })

  it('Path joins a new stroke only to the cell it came from; Connect joins what it touches', () => {
    const path = setup({ join: 'path' })
    act(() => path.result.current.tools.handlePaint(0, 0))
    act(() => path.result.current.tools.handlePaint(1, 0, { x: 0, y: 0 }))
    act(() => path.result.current.tools.handlePaint(0, 1))
    act(() => path.result.current.tools.handlePaint(1, 1, { x: 0, y: 1 }))
    expect(path.result.current.layer.data![idx(0, 0)]).toEqual(road(2))
    expect(path.result.current.layer.data![idx(0, 1)]).toEqual(road(2))

    const connect = setup()
    act(() => connect.result.current.tools.handlePaint(0, 0))
    act(() => connect.result.current.tools.handlePaint(0, 1))
    expect(connect.result.current.layer.data![idx(0, 0)]).toEqual(road(4))
  })

  it('the eraser mends the cells around what it clears', () => {
    const { result } = setup({ tool: 'eraser', layer: { data: { [idx(0, 0)]: road(2), [idx(1, 0)]: road(10), [idx(2, 0)]: road(8) } } })
    act(() => result.current.tools.handlePaint(1, 0))
    expect(result.current.layer.data).toEqual({ [idx(0, 0)]: road(0), [idx(2, 0)]: road(0) })
  })

  it('the rectangle and the bucket paint the terrain', () => {
    const rect = setup()
    act(() => rect.result.current.tools.handleRectangleFill({ x: 1, y: 1 }, { x: 2, y: 2 }))
    expect(rect.result.current.layer.data).toEqual({ [idx(1, 1)]: road(6), [idx(2, 1)]: road(12), [idx(1, 2)]: road(3), [idx(2, 2)]: road(9) })

    // the bucket fills the empty region around a road cell and joins it
    const bucket = setup({ layer: { data: { [idx(0, 0)]: road(0) } } })
    act(() => bucket.result.current.tools.handlePaintBucket(3, 3))
    expect(Object.keys(bucket.result.current.layer.data!)).toHaveLength(16)
    expect(bucket.result.current.layer.data![idx(0, 0)]).toEqual(road(2 | 4))
  })

  it('with no terrain, Random mode with a density scatters the tile selection over part of the stamp', () => {
    const tiles: TileSelection = { width: 4, height: 1, tiles: [{ tilesetId: 'ts', x: 0, y: 0 }, null, null, null] }
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.1).mockReturnValueOnce(0).mockReturnValue(0.9)
    const { result } = setup({ terrain: false, selection: tiles, paintMode: 'random', density: 0.5 })
    act(() => result.current.tools.handlePaint(0, 0))
    expect(result.current.layer.data).toEqual({ [idx(0, 0)]: { tilesetId: 'ts', x: 0, y: 0 } })
    vi.restoreAllMocks()
  })
})
