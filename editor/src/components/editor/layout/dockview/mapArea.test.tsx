import { act, renderHook } from '@testing-library/react'
import { createDockview, type DockviewApi, type DockviewReadyEvent, type SerializedDockview } from 'dockview-react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { MapData } from '@/types/editor'
import { withMapAreaBetweenColumns } from './mapArea'
import { getMapPanelId } from './types'
import { useDockviewLayout, writeSavedLayout } from './useDockviewLayout'

type GridNode = SerializedDockview['grid']['root']
const map = (fileName: string) => ({ fileName, folderPath: null, name: fileName }) as unknown as MapData
const CITY = getMapPanelId(null, 'city.json')
const CAVE = getMapPanelId(null, 'cave.json')

const panelsOf = (node: GridNode): string[] => (Array.isArray(node.data) ? node.data.flatMap(panelsOf) : node.data.views)
/** The columns of a layout: the root's, or those of the one row in it (what a reset leaves). */
const columnNodes = ({ grid }: SerializedDockview) => (grid.orientation === 'HORIZONTAL' ? grid.root : (grid.root.data as GridNode[])[0]).data as GridNode[]
const columnsOf = (layout: SerializedDockview) => columnNodes(layout).map(panelsOf)
const widthsOf = (layout: SerializedDockview) => columnNodes(layout).map((n) => n.size)

/** The editor's dock in a real Dockview: where a panel lands is Dockview's work, which a stand-in would not show. */
function mountDock(activeMap: MapData | null) {
  const box = document.createElement('div')
  document.body.append(box)
  const api: DockviewApi = createDockview(box, { createComponent: () => ({ element: document.createElement('div'), init: () => {} }) })
  api.layout(1500, 900)
  const maps = [map('city.json'), map('cave.json')]
  const hook = renderHook((props: { activeMap: MapData | null }) => useDockviewLayout({ maps, ...props }), { initialProps: { activeMap } })
  act(() => hook.result.current.onReady({ api } as unknown as DockviewReadyEvent))
  return { api, hook }
}

// Not after each: a dock writes its layout once more when it unmounts.
beforeEach(() => writeSavedLayout(null))

describe('closing the last map tab', () => {
  it('leaves the placeholder between the side columns, and the next map opens there', () => {
    const { api, hook } = mountDock(map('city.json'))
    const before = api.toJSON()
    expect(columnsOf(before)[1]).toEqual([CITY])

    act(() => api.getPanel(CITY)!.api.close())
    const empty = api.toJSON()
    expect(columnsOf(empty)).toEqual([columnsOf(before)[0], ['empty_canvas'], columnsOf(before)[2]])
    expect(widthsOf(empty)).toEqual(widthsOf(before))

    hook.rerender({ activeMap: map('cave.json') })
    expect(columnsOf(api.toJSON())).toEqual([columnsOf(before)[0], [CAVE], columnsOf(before)[2]])
    expect(widthsOf(api.toJSON())).toEqual(widthsOf(before))
  })

  it('a layout reset with a map open gives the default layout', () => {
    const { api, hook } = mountDock(map('city.json'))
    const before = columnsOf(api.toJSON())
    act(() => hook.result.current.resetLayout())
    expect(columnsOf(api.toJSON())).toEqual(before)
  })
})

/** What the editor saved once the map area was inside the right column. */
function lostLayout(area: string, afterReset = false): SerializedDockview {
  const { api, hook } = mountDock(null)
  if (afterReset) act(() => hook.result.current.resetLayout())
  const added = api.addPanel({ id: area, component: 'canvas', position: { referencePanel: 'tilesets', direction: 'left' } })
  api.getPanel('empty_canvas')!.api.close()
  added.api.setActive()
  const layout = api.toJSON()
  hook.unmount()
  return layout
}

describe('a saved layout', () => {
  it.each([false, true])('with the map area inside the right column gets it back between the columns (after a reset: %s)', (afterReset) => {
    const lost = lostLayout(CITY, afterReset)
    expect(lost.grid.orientation).toBe(afterReset ? 'VERTICAL' : 'HORIZONTAL')
    expect(columnsOf(lost)).toHaveLength(2)

    const fixed = withMapAreaBetweenColumns(lost)
    expect(columnsOf(fixed)[0]).toEqual(['maps', 'layers'])
    expect(columnsOf(fixed)[1]).toEqual([CITY])
    expect(columnsOf(fixed)[2]).toContain('tilesets')
    expect(widthsOf(fixed)).toEqual([300, 900, 300])
    expect(panelsOf(fixed.grid.root).sort()).toEqual(panelsOf(lost.grid.root).sort())
  })

  it('is repaired when the dock loads it', () => {
    writeSavedLayout(lostLayout(CITY))
    const { api } = mountDock(null)
    expect(columnsOf(api.toJSON())).toHaveLength(3)
    expect(columnsOf(api.toJSON())[1]).toEqual([CITY])
  })

  it('that is fine, or that the author arranged, is left alone', () => {
    const { api } = mountDock(map('city.json'))
    const fine = api.toJSON()
    expect(withMapAreaBetweenColumns(fine)).toBe(fine)
    // The tilesets moved under the map: a column of the map's own.
    api.getPanel('tilesets')!.api.moveTo({ group: api.getPanel(CITY)!.group, position: 'bottom' })
    const own = api.toJSON()
    expect(withMapAreaBetweenColumns(own)).toBe(own)
    // Two maps side by side.
    api.addPanel({ id: CAVE, component: 'canvas', position: { referencePanel: CITY, direction: 'right' } })
    const two = api.toJSON()
    expect(withMapAreaBetweenColumns(two)).toBe(two)
  })
})
