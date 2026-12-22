import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import type { DockviewApi, DockviewReadyEvent } from 'dockview-react'

// Konva needs a real canvas; the dock registration does not care about the map canvas itself.
vi.mock('@/components/editor/canvas/MapCanvas', () => ({ MapCanvas: () => null }))

import { ALL_PANELS, DEFAULT_PANEL_IDS, getMapPanelId } from './types'
import { SCENE_DOC_FOLDER } from '@/lib/sceneDocument'
import { DatabaseWrapper, dockviewComponents } from './PanelWrappers'
import { useDockviewLayout, writeSavedLayout } from './useDockviewLayout'
import { EditorProvider, type EditorBaseContextValue } from '../EditorContext'
import type { IDockviewPanelProps } from 'dockview-react'
import { openByDefaultInTests } from '@/lib/openState'

// Cards, folders and groups start closed; these tests look inside them.
beforeEach(() => openByDefaultInTests())

interface FakePanel {
  id: string
  component: string
  api: { setSize: ReturnType<typeof vi.fn>; setActive: ReturnType<typeof vi.fn>; close: () => void; setTitle: ReturnType<typeof vi.fn>; isActive: boolean }
  group: { api: { setVisible: ReturnType<typeof vi.fn> } }
}

function createFakeApi() {
  const panels = new Map<string, FakePanel>()
  const addPanel = vi.fn((opts: { id: string; component: string }) => {
    const panel: FakePanel = {
      id: opts.id,
      component: opts.component,
      api: { setSize: vi.fn(), setActive: vi.fn(), close: () => void panels.delete(opts.id), setTitle: vi.fn(), isActive: false },
      group: { api: { setVisible: vi.fn() } },
    }
    panels.set(opts.id, panel)
    return panel
  })
  const api = {
    width: 1200,
    height: 800,
    get panels() {
      return [...panels.values()]
    },
    addPanel,
    getPanel: (id: string) => panels.get(id),
    clear: () => panels.clear(),
    layout: vi.fn(),
    onDidAddPanel: vi.fn(),
    onDidActivePanelChange: vi.fn(),
    onDidRemovePanel: vi.fn(),
  }
  return { api: api as unknown as DockviewApi, addPanel, panels }
}

type Focus = { entityFocus?: boolean; imageFocus?: boolean; tileFocus?: boolean; terrainFocus?: boolean; patternFocus?: boolean; paintProperties?: boolean }
function mountLayout(options: Focus = {}) {
  const fake = createFakeApi()
  const hook = renderHook((props: Focus) => useDockviewLayout(props), { initialProps: options })
  act(() => {
    hook.result.current.onReady({ api: fake.api } as unknown as DockviewReadyEvent)
  })
  return { ...fake, hook }
}

const DEFAULT_OPEN = ['empty_canvas', 'maps', 'layers', 'tilesets', 'inspector', 'images', 'collision', 'preview', 'activeSelection', 'terrains', 'patterns']

describe('panel registry', () => {
  it('lists the Database in the right column with its shortcut', () => {
    const database = ALL_PANELS.find((p) => p.id === 'database')
    expect(database).toEqual({ id: 'database', title: 'Database', column: 'right', shortcut: 'Alt+D' })
  })

  it('keeps the default layout unchanged: the new panels are on demand only', () => {
    expect(DEFAULT_PANEL_IDS).toEqual(['maps', 'layers', 'canvas', 'tilesets', 'preview', 'activeSelection', 'terrains', 'patterns'])
    expect(DEFAULT_PANEL_IDS).not.toContain('database')
  })

  it('has a dockview component for every panel and unique ids and shortcuts', () => {
    for (const p of ALL_PANELS) expect(Object.keys(dockviewComponents)).toContain(p.id === 'canvas' ? 'canvas' : p.id)
    expect(new Set(ALL_PANELS.map((p) => p.id)).size).toBe(ALL_PANELS.length)
    const shortcuts = ALL_PANELS.map((p) => p.shortcut).filter(Boolean)
    expect(new Set(shortcuts).size).toBe(shortcuts.length)
  })
})

describe('panel wrappers', () => {
  const props = {} as IDockviewPanelProps

  it('DatabaseWrapper feeds the panel from the editor context', () => {
    const value = {
      switches: [{ id: 'met', name: 'Met the guard' }],
      variables: [{ id: 'badges', name: 'Badges earned', initial: 0 }],
      stages: [],
      maps: [],
      addSwitch: vi.fn(),
      renameSwitch: vi.fn(),
      removeSwitch: vi.fn(),
      addVariable: vi.fn(),
      renameVariable: vi.fn(),
      setVariableInitial: vi.fn(),
      removeVariable: vi.fn(),
    } as unknown as EditorBaseContextValue
    render(
      <React.StrictMode>
        <EditorProvider value={value}>
          <DatabaseWrapper {...props} />
        </EditorProvider>
      </React.StrictMode>,
    )
    expect(screen.getByDisplayValue('Met the guard')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Badges earned')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Add switch/ }))
    expect((value as unknown as { addSwitch: ReturnType<typeof vi.fn> }).addSwitch).toHaveBeenCalledTimes(1)
  })

})

describe('entity focus', () => {
  const visible = (panels: Map<string, FakePanel>, id: string) => panels.get(id)!.group.api.setVisible.mock.calls.at(-1)?.[0]

  it('shows only what you work with: the properties for an entity, the three tileset panels while painting tiles', () => {
    const { hook, panels } = mountLayout({ tileFocus: true })
    for (const id of ['tilesets', 'preview', 'activeSelection']) expect(visible(panels, id)).toBe(true)
    for (const id of ['inspector', 'terrains', 'images', 'collision']) expect(visible(panels, id)).toBe(false)
    hook.rerender({ entityFocus: true, tileFocus: true })
    expect(visible(panels, 'inspector')).toBe(true)
    for (const id of ['tilesets', 'preview', 'activeSelection']) expect(visible(panels, id)).toBe(false)
    expect(visible(panels, 'maps')).toBeUndefined() // the left sidebar is untouched
    hook.rerender({ tileFocus: true })
    expect(visible(panels, 'inspector')).toBe(false)
    expect(visible(panels, 'tilesets')).toBe(true)
  })

  it('shows the Terrains panel alone while painting terrains, and the properties above the paint panels when kept there', () => {
    const { hook, panels } = mountLayout({ tileFocus: true, terrainFocus: true })
    expect(visible(panels, 'terrains')).toBe(true)
    for (const id of ['inspector', 'tilesets', 'preview', 'activeSelection']) expect(visible(panels, id)).toBe(false)
    hook.rerender({ tileFocus: true, terrainFocus: true, paintProperties: true })
    expect(visible(panels, 'inspector')).toBe(true)
    expect(visible(panels, 'terrains')).toBe(true)
    hook.rerender({ tileFocus: true, paintProperties: true })
    for (const id of ['inspector', 'tilesets', 'preview', 'activeSelection']) expect(visible(panels, id)).toBe(true)
    expect(visible(panels, 'terrains')).toBe(false)
    // painting terrains only matters on a painted layer
    hook.rerender({ terrainFocus: true })
    expect(visible(panels, 'inspector')).toBe(true)
    expect(visible(panels, 'terrains')).toBe(false)
  })

  it('shows the Patterns panel alone while painting patterns', () => {
    const { hook, panels } = mountLayout({ tileFocus: true, patternFocus: true })
    expect(visible(panels, 'patterns')).toBe(true)
    for (const id of ['inspector', 'tilesets', 'preview', 'activeSelection', 'terrains']) expect(visible(panels, id)).toBe(false)
    hook.rerender({ tileFocus: true })
    expect(visible(panels, 'patterns')).toBe(false)
    expect(visible(panels, 'tilesets')).toBe(true)
  })

  it('splits right panels stacked as tabs in one group into panes of their own', () => {
    const fake = createFakeApi()
    const shared = { api: { setVisible: vi.fn() }, panels: [] as FakePanel[] }
    const moveTo = vi.fn()
    const fromJSON = vi.fn(() => {
      for (const id of ['inspector', 'tilesets', 'preview']) {
        const panel = fake.addPanel({ id, component: id })
        panel.group = shared as unknown as FakePanel['group']
        shared.panels.push(panel)
        ;(panel.api as unknown as { moveTo: (opts: unknown) => void }).moveTo = (opts: unknown) => {
          moveTo(id, opts)
          shared.panels.splice(shared.panels.indexOf(panel), 1)
          panel.group = { api: { setVisible: vi.fn() } } as unknown as FakePanel['group']
        }
      }
    })
    writeSavedLayout({ grid: {}, panels: {} } as never)
    Object.assign(fake.api, { fromJSON, toJSON: () => ({}), onDidLayoutChange: () => {} })
    const hook = renderHook(() => useDockviewLayout({ tileFocus: true }))
    act(() => hook.result.current.onReady({ api: fake.api } as unknown as DockviewReadyEvent))
    expect(moveTo.mock.calls.map((c) => c[0])).toEqual(['tilesets', 'preview'])
    expect(moveTo.mock.calls[0][1]).toMatchObject({ position: 'bottom' })
    writeSavedLayout(null)
  })

  it('shows the tileset panels only while a painted layer is selected: nothing selected = the properties alone', () => {
    const { hook, panels } = mountLayout({})
    expect(visible(panels, 'inspector')).toBe(true)
    for (const id of ['tilesets', 'preview', 'activeSelection', 'images', 'collision']) expect(visible(panels, id)).toBe(false)
    hook.rerender({ tileFocus: true })
    for (const id of ['tilesets', 'preview', 'activeSelection']) expect(visible(panels, id)).toBe(true)
    hook.rerender({})
    for (const id of ['tilesets', 'preview', 'activeSelection']) expect(visible(panels, id)).toBe(false)
  })
})

describe('the event editor panel', () => {
  it('opens under the map while an event is edited, takes the new title, and closes when it is done', () => {
    const fake = createFakeApi()
    const hook = renderHook((props: { eventsTitle?: string | null }) => useDockviewLayout(props), { initialProps: { eventsTitle: null as string | null } })
    act(() => hook.result.current.onReady({ api: fake.api } as unknown as DockviewReadyEvent))
    expect(fake.panels.has('events')).toBe(false)
    hook.rerender({ eventsTitle: 'EVENT · Old man' })
    const call = fake.addPanel.mock.calls.find((c) => (c[0] as { id: string }).id === 'events')![0] as unknown as { title: string; position: { referencePanel: FakePanel; direction: string } }
    expect(call.title).toBe('EVENT · Old man')
    expect(call.position.direction).toBe('below')
    expect(call.position.referencePanel.id).toBe('empty_canvas')
    hook.rerender({ eventsTitle: 'EVENT · Guard' })
    expect(fake.panels.get('events')!.api.setTitle).toHaveBeenCalledWith('EVENT · Guard')
    hook.rerender({ eventsTitle: null })
    expect(fake.panels.has('events')).toBe(false)
  })
})

describe('image layer focus', () => {
  const visible = (panels: Map<string, FakePanel>, id: string) => panels.get(id)!.group.api.setVisible.mock.calls.at(-1)?.[0]

  it('shows the images panel instead of the tileset panels on an image layer, and back again', () => {
    const { hook, panels } = mountLayout({ tileFocus: true })
    expect(visible(panels, 'images')).toBe(false)
    hook.rerender({ imageFocus: true })
    expect(visible(panels, 'images')).toBe(true)
    expect(visible(panels, 'inspector')).toBe(true) // the properties are above it
    for (const id of ['tilesets', 'preview', 'activeSelection']) expect(visible(panels, id)).toBe(false)
    hook.rerender({ tileFocus: true })
    expect(visible(panels, 'images')).toBe(false)
    expect(visible(panels, 'tilesets')).toBe(true)
  })

  it('a selected entity wins: the inspector shows, not the images panel', () => {
    const { hook, panels } = mountLayout({ imageFocus: true })
    hook.rerender({ imageFocus: true, entityFocus: true })
    expect(visible(panels, 'inspector')).toBe(true)
    expect(visible(panels, 'images')).toBe(false)
  })
})

describe('useDockviewLayout with the new panels', () => {
  afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI
    vi.restoreAllMocks()
  })

  it('does not open them by default', () => {
    const { hook } = mountLayout()
    expect(hook.result.current.openPanels).toEqual(DEFAULT_OPEN)
    expect(hook.result.current.isPanelOpen('database')).toBe(false)
  })

  it('opens the Database as a tab next to the Tileset Browser', () => {
    const { hook, addPanel, panels } = mountLayout()
    act(() => hook.result.current.openPanel('database'))
    const calls = addPanel.mock.calls.map((c) => c[0] as { id: string; component: string; title: string; position?: { referencePanel: unknown; direction: string } })
    const db = calls.find((c) => c.id === 'database')!
    expect(db).toMatchObject({ component: 'database', title: 'DATABASE', position: { direction: 'within' } })
    expect(db.position?.referencePanel).toBe(panels.get('tilesets'))
    expect(hook.result.current.openPanels).toEqual(expect.arrayContaining(['database']))
  })

  it('activates an already open panel instead of adding it twice', () => {
    const { hook, addPanel, panels } = mountLayout()
    act(() => hook.result.current.openPanel('database'))
    const before = addPanel.mock.calls.length
    act(() => hook.result.current.openPanel('database'))
    expect(addPanel.mock.calls.length).toBe(before)
    expect(panels.get('database')!.api.setActive).toHaveBeenCalledTimes(1)
  })

  it('toggles and closes', () => {
    const { hook } = mountLayout()
    act(() => hook.result.current.togglePanel('database'))
    expect(hook.result.current.isPanelOpen('database')).toBe(true)
    act(() => hook.result.current.togglePanel('database'))
    expect(hook.result.current.isPanelOpen('database')).toBe(false)
  })

  it('still opens when the whole right column is gone', () => {
    const { hook, panels } = mountLayout()
    act(() => {
      hook.result.current.closePanel('tilesets')
      hook.result.current.closePanel('preview')
      hook.result.current.closePanel('activeSelection')
    })
    expect(panels.has('tilesets')).toBe(false)
    act(() => hook.result.current.openPanel('database'))
    expect(panels.has('database')).toBe(true)
  })

  it('reset layout restores the default layout (without the on-demand panels)', () => {
    const { hook } = mountLayout()
    act(() => hook.result.current.openPanel('database'))
    act(() => hook.result.current.closePanel('maps'))
    act(() => hook.result.current.resetLayout())
    expect(hook.result.current.openPanels).toEqual(DEFAULT_OPEN)
    // and they can be opened again afterwards
    act(() => hook.result.current.openPanel('database'))
    expect(hook.result.current.isPanelOpen('database')).toBe(true)
  })

  it('responds to the menu path (electron IPC) and to the editor:toggle-panel event', () => {
    let toggle: ((id: string) => void) | undefined
    ;(window as unknown as { electronAPI: unknown }).electronAPI = {
      onTogglePanel: (cb: (id: string) => void) => {
        toggle = cb
        return () => {}
      },
      onResetLayout: () => () => {},
    }
    const { hook } = mountLayout()
    act(() => toggle?.('database'))
    expect(hook.result.current.isPanelOpen('database')).toBe(true)
    act(() => {
      window.dispatchEvent(new CustomEvent('editor:toggle-panel', { detail: 'database' }))
    })
    expect(hook.result.current.isPanelOpen('database')).toBe(false) // toggled again
  })

  describe('keyboard shortcuts', () => {
    it('Alt+D toggles Database (by key code, so macOS Alt keys work)', () => {
      const { hook } = mountLayout()
      const event = new KeyboardEvent('keydown', { key: '∂', code: 'KeyD', altKey: true, cancelable: true, bubbles: true })
      act(() => {
        window.dispatchEvent(event)
      })
      expect(event.defaultPrevented).toBe(true)
      expect(hook.result.current.isPanelOpen('database')).toBe(true)
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '∂', code: 'KeyD', altKey: true, bubbles: true }))
      })
      expect(hook.result.current.isPanelOpen('database')).toBe(false)
    })

    it('ignores other combinations and typing in fields', () => {
      const { hook } = mountLayout()
      const input = document.createElement('input')
      document.body.appendChild(input)
      act(() => {
        input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', altKey: true, bubbles: true }))
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', bubbles: true }))
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', altKey: true, ctrlKey: true, bubbles: true }))
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', altKey: true, shiftKey: true, bubbles: true }))
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', altKey: true, bubbles: true }))
      })
      input.remove()
      expect(hook.result.current.isPanelOpen('database')).toBe(false)
    })

    it('stops listening after unmount', () => {
      const { hook } = mountLayout()
      hook.unmount()
      const event = new KeyboardEvent('keydown', { code: 'KeyD', altKey: true, cancelable: true, bubbles: true })
      window.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    })
  })

  describe('remembered layout', () => {
    afterEach(() => writeSavedLayout(null))

    it('has no separate Entities panel any more (the entities are part of the Layers panel)', () => {
      const { addPanel } = mountLayout()
      expect(addPanel.mock.calls.map((c) => (c[0] as { id: string }).id)).not.toContain('entities')
    })

    it('restores the saved layout instead of building the default one, and saves every change', () => {
      const saved = { grid: {}, panels: {} } as never
      writeSavedLayout(saved)
      const fake = createFakeApi()
      let onChange: (() => void) | undefined
      const fromJSON = vi.fn(() => {
        fake.addPanel({ id: 'layers', component: 'layers' })
        fake.addPanel({ id: 'inspector', component: 'inspector' })
      })
      const toJSON = vi.fn(() => ({ grid: { saved: true }, panels: {} }))
      Object.assign(fake.api, { fromJSON, toJSON, onDidLayoutChange: (cb: () => void) => { onChange = cb } })
      const hook = renderHook(() => useDockviewLayout({}))
      act(() => hook.result.current.onReady({ api: fake.api } as unknown as DockviewReadyEvent))
      expect(fromJSON).toHaveBeenCalledWith(saved)
      expect(fake.addPanel.mock.calls.some((c) => (c[0] as { id: string }).id === 'maps')).toBe(false)
      // A sash drag reports many changes: they are written once, when it rests (or when the page goes away).
      act(() => { onChange?.(); onChange?.() })
      expect(toJSON).not.toHaveBeenCalled()
      act(() => void window.dispatchEvent(new Event('pagehide')))
      expect(toJSON).toHaveBeenCalledTimes(1)
      expect(JSON.parse(localStorage.getItem('elementals.editor.dockLayout.v1') ?? 'null')).toEqual({ grid: { saved: true }, panels: {} })
    })

    it('reopens the scene of a restored tab once the maps are read, and closes tabs of maps that are gone', async () => {
      writeSavedLayout({ grid: {}, panels: {} } as never)
      const fake = createFakeApi()
      const sceneTab = getMapPanelId(SCENE_DOC_FOLDER, 'maps/meadow')
      const goneTab = getMapPanelId(null, 'old.json')
      const gone2 = getMapPanelId(SCENE_DOC_FOLDER, 'maps/deleted')
      Object.assign(fake.api, {
        fromJSON: () => {
          fake.addPanel({ id: goneTab, component: 'canvas' })
          fake.addPanel({ id: gone2, component: 'canvas' })
          fake.addPanel({ id: sceneTab, component: 'canvas' }).api.isActive = true
        },
        toJSON: () => ({}),
        onDidLayoutChange: () => {},
      })
      const onOpenScene = vi.fn(async (id: string) => id === 'maps/meadow')
      type P = { mapsLoaded: boolean }
      const hook = renderHook((props: P) => useDockviewLayout({ maps: [], onOpenScene, ...props }), { initialProps: { mapsLoaded: false } })
      act(() => hook.result.current.onReady({ api: fake.api } as unknown as DockviewReadyEvent))
      // Before the maps are read an empty list says nothing: every restored tab stays.
      expect(onOpenScene).not.toHaveBeenCalled()
      expect(fake.panels.has(goneTab)).toBe(true)
      await act(async () => hook.rerender({ mapsLoaded: true }))
      expect(onOpenScene).toHaveBeenCalledWith('maps/meadow')
      expect(fake.panels.has(goneTab)).toBe(false)
      expect(fake.panels.has(sceneTab)).toBe(true)
      // A scene tab is checked when it is shown: one whose scene is gone closes then.
      expect(fake.panels.has(gone2)).toBe(true)
    })

    it('falls back to the default layout when the saved one does not load', () => {
      writeSavedLayout({ grid: {}, panels: {} } as never)
      const fake = createFakeApi()
      Object.assign(fake.api, { fromJSON: () => { throw new Error('unknown component') }, toJSON: () => ({}), onDidLayoutChange: () => {} })
      const hook = renderHook(() => useDockviewLayout({}))
      act(() => hook.result.current.onReady({ api: fake.api } as unknown as DockviewReadyEvent))
      expect(fake.panels.has('maps')).toBe(true)
      expect(localStorage.getItem('elementals.editor.dockLayout.v1')).toBeNull()
    })

    it('only resizes the tileset column when coming back to it, to the heights it had', () => {
      const { panels, hook } = mountLayout({ tileFocus: true })
      const tilesets = panels.get('tilesets')!
      ;(tilesets.group.api as unknown as { height: number }).height = 123
      tilesets.api.setSize.mockClear()
      hook.rerender({ imageFocus: true })
      expect(tilesets.api.setSize).not.toHaveBeenCalled()
      hook.rerender({ tileFocus: true })
      expect(tilesets.api.setSize).toHaveBeenCalledWith({ height: 123 })
      tilesets.api.setSize.mockClear()
      act(() => hook.result.current.openPanel('database'))
      expect(tilesets.api.setSize).not.toHaveBeenCalled()
    })
  })

  beforeEach(() => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0)
  })
})
