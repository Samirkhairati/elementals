// The event editor's panes (States, Graph, Node, Problems) as dockview panels, like the map editor's: drag a tab to another
// side or into another group, resize by the splitters. The arrangement is remembered per kind (a map event's states, or a
// common event) in localStorage. EventEditor builds the panes; this only lays them out.

import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react'
import { DockviewDefaultTab, DockviewReact, type DockviewApi, type DockviewReadyEvent, type IDockviewPanelHeaderProps, type IDockviewPanelProps } from 'dockview-react'
import 'dockview/dist/styles/dockview.css'
import '../layout/DockviewTheme.css'

export type EventPaneId = 'states' | 'graph' | 'node' | 'problems'
export type EventPanes = Partial<Record<EventPaneId, React.ReactNode>>

const PanesContext = createContext<EventPanes>({})

function Pane({ params }: IDockviewPanelProps<{ pane: EventPaneId }>) {
  const panes = useContext(PanesContext)
  return <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">{panes[params.pane] ?? null}</div>
}

const components = { pane: Pane }

/** The panes are moved and resized, never closed (there is nothing to bring one back with). */
const Tab = (props: IDockviewPanelHeaderProps) => <DockviewDefaultTab {...props} hideClose />

const TITLES: Record<EventPaneId, string> = { states: 'States', graph: 'Graph', node: 'Node', problems: 'Problems' }

const layoutKey = (common: boolean) => `elementals.eventEditorLayout.${common ? 'common' : 'states'}.v1`

function readLayout(common: boolean): unknown {
  try {
    const raw = localStorage.getItem(layoutKey(common))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeLayout(common: boolean, api: DockviewApi) {
  try {
    localStorage.setItem(layoutKey(common), JSON.stringify(api.toJSON()))
  } catch {
    // private window, storage full: the default layout next time
  }
}

/** The panes this kind of editor has (a common event has no states). */
const paneIds = (common: boolean): EventPaneId[] => (common ? ['graph', 'node', 'problems'] : ['states', 'graph', 'node', 'problems'])

function defaultLayout(api: DockviewApi, common: boolean) {
  api.clear()
  const add = (id: EventPaneId, extra: Record<string, unknown> = {}) =>
    api.addPanel({ id, component: 'pane', params: { pane: id }, title: TITLES[id], ...extra })
  add('graph')
  if (!common) add('states', { position: { referencePanel: 'graph', direction: 'left' }, initialWidth: 210 })
  add('node', { position: { referencePanel: 'graph', direction: 'right' }, initialWidth: 340 })
  add('problems', { position: { referencePanel: 'node', direction: 'within' }, inactive: true })
}

export interface EventDockProps {
  panes: EventPanes
  common: boolean
  /** The right-hand pane in front: the inspector of the picked node, or the problems. */
  inspector: 'node' | 'problems'
  onInspector: (pane: 'node' | 'problems') => void
  /** The Problems tab's title (with the counts). */
  problemsTitle: string
}

export function EventDock({ panes, common, inspector, onInspector, problemsTitle }: EventDockProps) {
  const apiRef = useRef<DockviewApi | null>(null)
  const latest = useRef({ onInspector })
  latest.current = { onInspector }

  const onReady = useCallback(
    (event: DockviewReadyEvent) => {
      const api = event.api
      apiRef.current = api
      const saved = readLayout(common)
      let restored = false
      if (saved) {
        try {
          api.fromJSON(saved as Parameters<DockviewApi['fromJSON']>[0])
          const ids = api.panels.map((p) => p.id).sort()
          restored = JSON.stringify(ids) === JSON.stringify([...paneIds(common)].sort())
        } catch {
          restored = false
        }
      }
      if (!restored) defaultLayout(api, common)
      api.onDidLayoutChange(() => writeLayout(common, api))
      api.onDidActivePanelChange(({ panel }) => {
        if (panel?.id === 'node' || panel?.id === 'problems') latest.current.onInspector(panel.id)
      })
    },
    [common],
  )

  // Picking a node shows the Node pane, a problem's jump too; the Problems button shows the problems.
  useEffect(() => {
    const panel = apiRef.current?.getPanel(inspector)
    if (panel && !panel.api.isVisible) panel.api.setActive()
  }, [inspector])

  useEffect(() => {
    apiRef.current?.getPanel('problems')?.api.setTitle(problemsTitle)
  }, [problemsTitle])

  return (
    <PanesContext.Provider value={panes}>
      <div className="min-h-0 min-w-0 flex-1" data-testid="event-dock">
        <DockviewReact components={components} defaultTabComponent={Tab} onReady={onReady} className="dockview-theme-elementals h-full w-full" />
      </div>
    </PanesContext.Provider>
  )
}
