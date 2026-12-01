// The full event editor: state tabs | state settings + node canvas | node inspector or problems.
// It is a pure function of `states`; every edit calls `onChange(newStates)` exactly once.

import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useRememberedOpen } from '@/lib/openState'
import { AlertCircle, AlertTriangle, ChevronDown, ChevronRight, MousePointerClick, Redo2, Undo2 } from 'lucide-react'
import type { EventGraph, EventState } from '../../../../../shared/engine/types'
import type { FunctionParam } from '../../../../../shared/engine/common'
import { calledScriptId, getCommandDef } from '../../../../../shared/engine/commands'
import { createDefaultEventState } from '../../../../../shared/engine/components'
import { GRAPH_END, GRAPH_JUNCTION, GRAPH_START, describeEntries, getNode, updateNodeParams } from '../../../../../shared/engine/graph'
import { cn } from '@/lib/utils'
import { InfoTip } from '../ui/controls'
import { useEventEnv } from './eventEnv'
import {
  EVENT_TEMPLATES,
  addState,
  applyTemplate,
  buildSummaryContext,
  buildValidationContext,
  collectProblems,
  countBySeverity,
  defaultActiveStateIndex,
  deleteState,
  duplicateState,
  groupIssuesByNode,
  isEmptyGraph,
  moveState,
  updateState,
  validateState,
  type EventTemplate,
  type Problem,
} from './eventModel'
import { GraphCanvas } from './GraphCanvas'
import { StateTabs } from './StateTabs'
import { StateSettings } from './StateSettings'
import { ParamForm } from './ParamForm'
import { DebugBar } from './DebugBar'
import { gameDebugStore, useGameDebug, viewForGraph } from '@/lib/graphDebug'
import { GraphWireProvider, type GraphWireInfo } from './ParamSource'
import { ProblemsList } from './ProblemsList'
import { EventDock } from './EventDock'
import { ScriptQuickView } from './ScriptQuickView'
import { useScriptProject } from '@/scripts/scriptProject'
import { CommandIcon, PlannedBadge, iconFor } from './commandStyle'
import { IconButton, SmallButton } from './primitives'

export interface EventEditorProps {
  states: EventState[]
  /** Called once per user edit with the complete new state list. */
  onChange: (states: EventState[]) => void
  className?: string
  /** Editing a common event: one graph, no state tabs and no state settings. */
  common?: boolean
  /** Lay the panes out as dockview panels (the dialogs); off = fixed columns (tests, small hosts). */
  docked?: boolean
  /** A common event's parameters (the pins of its On Called node). */
  functionParams?: readonly FunctionParam[]
}

const STRUCTURAL_INFO: Record<string, { label: string; description: string }> = {
  [GRAPH_START]: { label: 'On Called', description: 'The common event begins here when something calls it. Wire it to the first node; its pins give the parameters the caller passed.' },
  [GRAPH_END]: { label: 'End', description: 'The event stops here. A wire that leads nowhere also ends it; this just makes it visible.' },
  [GRAPH_JUNCTION]: { label: 'Reroute', description: 'A point to bend a wire around. Wire a later node back to one to make a loop (the loop must wait somewhere).' },
}

export function EventEditor({ states: statesProp, onChange, className, common = false, docked = false, functionParams }: EventEditorProps) {
  const env = useEventEnv()
  const states = useMemo(() => (statesProp.length > 0 ? statesProp : [createDefaultEventState()]), [statesProp])
  const statesRef = useRef(states)
  useLayoutEffect(() => {
    statesRef.current = states
  })

  const commit = useCallback(
    (next: EventState[]) => {
      if (next === statesRef.current) return
      statesRef.current = next
      onChange(next)
    },
    [onChange],
  )

  const [selectedStateId, setSelectedStateId] = useState<string>(states[0].id)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [rightTab, setRightTab] = useState<'node' | 'problems'>('node')
  const [settingsOpen, setSettingsOpen] = useRememberedOpen('event.stateSettings')
  const formRef = useRef<HTMLDivElement>(null)

  const state = states.find((p) => p.id === selectedStateId) ?? states[0]
  const stateIndex = states.indexOf(state)
  const selected = selectedNodeId ? getNode(state.graph, selectedNodeId) : undefined

  const vctx = useMemo(() => ({ ...buildValidationContext(env, states), ...(common ? { functionParams: [...(functionParams ?? [])] } : {}) }), [env, states, common, functionParams])
  const summaryContext = useMemo(() => buildSummaryContext(env), [env])
  const ownParams = common ? functionParams : undefined
  const wireInfo = useMemo<GraphWireInfo | null>(() => (selected ? { graph: state.graph, nodeId: selected.id, functionParams: ownParams } : null), [selected, state.graph, ownParams])
  // The game's debugger: what its runs are doing in this graph, and the breakpoints.
  const debugState = useGameDebug()
  const nodeIds = useMemo(() => new Set(state.graph.nodes.map((n) => n.id)), [state.graph])
  const debugView = useMemo(() => viewForGraph(debugState.snapshot, nodeIds, debugState.recentAt), [debugState.snapshot, debugState.recentAt, nodeIds])
  const breakpoints = useMemo(() => new Set(debugState.breakpoints), [debugState.breakpoints])
  const breakpointsHere = useMemo(() => [...nodeIds].filter((id) => breakpoints.has(id)), [nodeIds, breakpoints])
  const pausedNode = debugView.paused ? getNode(state.graph, debugView.paused) : undefined
  const pausedHere = pausedNode ? (pausedNode.type === GRAPH_START ? 'On Called' : (getCommandDef(pausedNode.type)?.label ?? pausedNode.type)) : undefined
  // The parameters of every common event, for the argument pins of Call Common Event.
  const commonParams = useMemo(() => Object.fromEntries((env.commonEvents ?? []).map((e) => [e.id, e.params ?? []])), [env.commonEvents])
  const kind = common ? 'common' : 'state'
  const problems = useMemo(() => collectProblems(states, vctx, kind), [states, vctx, kind])
  const counts = countBySeverity(problems)
  const stateValidation = useMemo(() => validateState(state, vctx, kind), [state, vctx, kind])
  const issuesByNode = useMemo(() => groupIssuesByNode(stateValidation.nodeIssues), [stateValidation])
  const startIndex = defaultActiveStateIndex(states, env.variables, env.stages)

  const onGraphChange = useCallback(
    (graph: EventGraph, select?: string | null) => {
      commit(updateState(statesRef.current, state.id, { graph }))
      if (select !== undefined) setSelectedNodeId(select)
      if (select) setRightTab('node')
    },
    [commit, state.id],
  )

  const onApplyTemplate = useCallback(
    (template: EventTemplate) => {
      const result = applyTemplate(statesRef.current, state.id, template)
      commit(result.states)
      if (result.selectId) {
        setSelectedNodeId(result.selectId)
        setRightTab('node')
      }
    },
    [commit, state.id],
  )

  const selectState = (id: string) => {
    setSelectedStateId(id)
    setSelectedNodeId(null)
  }

  const jumpToProblem = (p: Problem) => {
    setSelectedStateId(p.stateId)
    setSelectedNodeId(p.nodeId ?? null)
    setRightTab('node')
    if (p.scope !== 'node') setSettingsOpen(true)
  }

  const def = selected ? getCommandDef(selected.type) : undefined
  const structural = selected ? STRUCTURAL_INFO[selected.type] : undefined
  const selectedIssues = selected ? (issuesByNode.get(selected.id) ?? []) : []
  // The script the picked node runs: Call Script's (its autoload or target's), or a script's own command (script.<id>.<name>).
  const scriptProject = useScriptProject()
  const viewScript = !selected
    ? null
    : selected.type === 'callScript'
      ? calledScriptId(selected.params, env.entityId, env.entityScripts, scriptProject.autoloads)
      : selected.type.startsWith('script.')
        ? selected.type.slice('script.'.length, selected.type.lastIndexOf('.'))
        : null
  const viewMethod = !selected ? undefined : selected.type === 'callScript' ? String(selected.params.method ?? '') : selected.type.slice(selected.type.lastIndexOf('.') + 1)

  const statesPane = (
    <StateTabs
      states={states}
      selectedId={state.id}
      startIndex={startIndex}
      problems={problems}
      onSelect={selectState}
      onRename={(id, name) => commit(updateState(statesRef.current, id, { name }))}
      onAdd={() => {
        const r = addState(statesRef.current)
        commit(r.states)
        selectState(r.id)
      }}
      onDuplicate={(id) => {
        const r = duplicateState(statesRef.current, id)
        commit(r.states)
        if (r.id) selectState(r.id)
      }}
      onDelete={(id) => {
        const remaining = deleteState(statesRef.current, id)
        commit(remaining)
        if (id === state.id) {
          const idx = Math.min(stateIndex, remaining.length - 1)
          selectState(remaining[idx].id)
        }
      }}
      onMove={(id, delta) => commit(moveState(statesRef.current, id, delta))}
    />
  )

  const graphPane = (
    <>
      {!common && (
      <div className="shrink-0 border-b border-border bg-muted/10">
        <button
          type="button"
          onClick={() => setSettingsOpen(!settingsOpen)}
          aria-expanded={settingsOpen}
          className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent/40"
        >
          {settingsOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
          <span className="shrink-0 text-xs font-semibold">State {stateIndex + 1}</span>
          {state.name.trim() && <span className="min-w-0 truncate text-xs text-foreground/80">“{state.name.trim()}”</span>}
          <span className="ml-auto flex shrink-0 items-center gap-1.5">
            <span className="rounded border border-border bg-background/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">{common ? 'Common event' : describeEntries(state.graph) || 'No event node'}</span>
            <span
              className={cn(
                'rounded border px-1.5 py-0.5 text-[10px]',
                state.conditions.length > 0 ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-background/60 text-muted-foreground',
              )}
            >
              {state.conditions.length > 0 ? `${state.conditions.length} condition${state.conditions.length > 1 ? 's' : ''}` : 'Always eligible'}
            </span>
          </span>
        </button>
        {settingsOpen && (
          <div className="max-h-[36vh] overflow-y-auto border-t border-border/60">
            <StateSettings
              state={state}
              summaryContext={summaryContext}
              onChange={(patch) => commit(updateState(statesRef.current, state.id, patch))}
              onSelectNode={(id) => {
                setSelectedNodeId(id)
                setRightTab('node')
              }}
            />
          </div>
        )}
      </div>
      )}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <GraphCanvas
          key={state.id}
          graph={state.graph}
          onChange={onGraphChange}
          selectedId={selected ? selected.id : null}
          onSelect={(id) => {
            setSelectedNodeId(id)
            if (id) setRightTab('node')
          }}
          issues={issuesByNode}
          summaryContext={summaryContext}
          functionParams={ownParams}
          commonParams={commonParams}
          debug={debugView}
          breakpoints={breakpoints}
          onToggleBreakpoint={(ids) => gameDebugStore.toggleBreakpoints(ids)}
          toolbarEnd={
            <DebugBar
              state={debugState}
              pausedHere={pausedHere}
              breakpointsHere={breakpointsHere.length}
              onClearHere={() => gameDebugStore.setBreakpoints(debugState.breakpoints.filter((id) => !nodeIds.has(id)))}
            />
          }
        />
        {isEmptyGraph(state) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-4" data-testid="template-start">
            <div className="pointer-events-auto max-w-md rounded-md border border-border bg-background/95 p-3 shadow-md">
              <p className="mb-2 text-xs text-muted-foreground">Nothing happens yet. Add a node (Tab, right-click or “Add node”), or start from a template:</p>
              <div className="flex flex-wrap gap-1.5">
                {EVENT_TEMPLATES.map((t) => {
                  const Icon = iconFor(t.icon)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      title={t.description}
                      onClick={() => onApplyTemplate(t)}
                      className="inline-flex h-7 items-center gap-1.5 rounded border border-border px-2 text-xs hover:bg-accent"
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden />
                      {t.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )

  // Docked, the dialog's header shows them (EventUndoRedo).
  const undoRedo = (
    <span className="ml-auto flex items-center gap-0.5 pr-1.5">
      <IconButton title="Undo" disabled={!env.undo || env.canUndo === false} onClick={() => env.undo?.()}>
        <Undo2 className="h-3.5 w-3.5" />
      </IconButton>
      <IconButton title="Redo" disabled={!env.redo || env.canRedo === false} onClick={() => env.redo?.()}>
        <Redo2 className="h-3.5 w-3.5" />
      </IconButton>
    </span>
  )

  const nodePane = (
    selected ? (
      <div className="p-3" data-testid="node-inspector">
        <div className="mb-3 flex items-start gap-2.5 rounded-md border border-border/70 bg-card/40 p-2.5">
          <CommandIcon icon={def?.icon} category={def?.category} className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold">{structural?.label ?? def?.label ?? 'Unknown command'}</h3>
              {def?.status === 'planned' && <PlannedBadge />}
              <InfoTip label={`About ${structural?.label ?? def?.label ?? 'this command'}`}>
                <p>{structural?.description ?? def?.description ?? `“${selected.type}” is not in the command catalog.`}</p>
                {def?.status === 'planned' && <p className="mt-1 text-muted-foreground">Planned: you can place it now; the game skips it until that system exists.</p>}
              </InfoTip>
            </div>
            {viewScript && (
              <div className="mt-1.5">
                <ScriptQuickView scriptId={viewScript} method={viewMethod} />
              </div>
            )}
          </div>
        </div>
        {selectedIssues.length > 0 && (
          <ul className="mb-2 space-y-0.5" data-testid="node-issues">
            {selectedIssues.map((i, n) => (
              <li key={n} className={cn('flex items-start gap-1 text-[11px]', i.severity === 'error' ? 'text-red-400' : 'text-amber-400')}>
                {i.severity === 'error' ? <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" /> : <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />}
                <span className="min-w-0 flex-1">
                  {i.message}
                  {i.code === 'needs-area' && env.addArea && (
                    <SmallButton className="mt-1" onClick={() => env.addArea?.()} title="Adds an Area child node with the shape of its StaticBody (or one tile)">
                      Add an Area
                    </SmallButton>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {!structural && (
          <GraphWireProvider value={wireInfo}>
            <ParamForm
              key={selected.id}
              command={selected}
              onPatch={(patch) => {
                const cur = statesRef.current.find((p) => p.id === state.id)
                if (cur) commit(updateState(statesRef.current, state.id, { graph: updateNodeParams(cur.graph, selected.id, patch) }))
              }}
            />
          </GraphWireProvider>
        )}
      </div>
    ) : (
      <div className="flex h-full flex-col items-center px-5 pt-10 text-center text-muted-foreground" data-testid="no-selection">
        <MousePointerClick className="mb-3 h-6 w-6 opacity-60" aria-hidden />
        <p className="text-xs text-foreground/90">Select a node to edit its parameters.</p>
        <ul className="mt-4 w-full space-y-1.5 text-left text-[11px]">
          <li className="rounded border border-border/60 bg-card/30 px-2.5 py-1.5">Drag from a node’s right handle to connect it, or drop the wire on empty canvas to add a node.</li>
          <li className="rounded border border-border/60 bg-card/30 px-2.5 py-1.5">
            <kbd className="mr-1 rounded border border-border bg-background px-1 text-[10px]">Tab</kbd> or right-click adds a node.
          </li>
          <li className="rounded border border-border/60 bg-card/30 px-2.5 py-1.5">
            <kbd className="mr-1 rounded border border-border bg-background px-1 text-[10px]">Ctrl</kbd>
            <kbd className="mr-1 rounded border border-border bg-background px-1 text-[10px]">C</kbd>/<kbd className="mx-1 rounded border border-border bg-background px-1 text-[10px]">V</kbd> copy and paste nodes and groups.
          </li>
        </ul>
      </div>
    )
  )

  const problemsPane = <ProblemsList problems={problems} states={states} onJump={jumpToProblem} />

  if (docked) {
    const issues = counts.errors + counts.warnings
    return (
      <div className={cn('relative flex min-h-0 flex-1 text-foreground', className)} data-testid="event-editor">
        <EventDock
          common={common}
          inspector={rightTab}
          onInspector={setRightTab}
          problemsTitle={issues > 0 ? `Problems (${issues})` : 'Problems'}
          panes={{
            states: common ? null : <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20">{statesPane}</div>,
            graph: (
              <section className="relative flex min-h-0 min-w-0 flex-1 flex-col" aria-label={`State ${stateIndex + 1}`}>
                {graphPane}
              </section>
            ),
            node: (
              <div className="min-h-0 flex-1 overflow-y-auto bg-muted/10" ref={formRef}>
                {nodePane}
              </div>
            ),
            problems: <div className="min-h-0 flex-1 overflow-y-auto bg-muted/10">{problemsPane}</div>,
          }}
        />
      </div>
    )
  }

  return (
    <div className={cn('flex min-h-0 flex-1 text-foreground', className)} data-testid="event-editor">
      {/* states */}
      {!common && <aside className="w-[210px] shrink-0 border-r border-border bg-muted/20">{statesPane}</aside>}

      {/* state content */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={`State ${stateIndex + 1}`}>
        {graphPane}
      </section>

      {/* inspector / problems */}
      <aside className="flex w-[340px] shrink-0 flex-col border-l border-border bg-muted/10">
        <div role="tablist" aria-label="Inspector" className="flex shrink-0 items-center border-b border-border">
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'node'}
            onClick={() => setRightTab('node')}
            className={cn('-mb-px px-3.5 py-2 text-xs font-medium', rightTab === 'node' ? 'border-b-2 border-primary text-foreground' : 'border-b-2 border-transparent text-muted-foreground hover:text-foreground')}
          >
            Node
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'problems'}
            onClick={() => setRightTab('problems')}
            className={cn('-mb-px flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium', rightTab === 'problems' ? 'border-b-2 border-primary text-foreground' : 'border-b-2 border-transparent text-muted-foreground hover:text-foreground')}
          >
            Problems
            {counts.errors > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded bg-red-500/20 px-1 text-[10px] text-red-400">
                <AlertCircle className="h-3 w-3" />
                {counts.errors}
              </span>
            )}
            {counts.warnings > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 text-[10px] text-amber-400">
                <AlertTriangle className="h-3 w-3" />
                {counts.warnings}
              </span>
            )}
          </button>
          {undoRedo}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto" ref={formRef}>
          {rightTab === 'problems' ? problemsPane : nodePane}
        </div>
      </aside>
    </div>
  )
}

/** Undo / Redo of the editor's history, for a host's header (the docked event editor). */
export function EventUndoRedo() {
  const env = useEventEnv()
  if (!env.undo && !env.redo) return null
  return (
    <span className="flex items-center gap-0.5">
      <IconButton title="Undo" disabled={!env.undo || env.canUndo === false} onClick={() => env.undo?.()}>
        <Undo2 className="h-3.5 w-3.5" />
      </IconButton>
      <IconButton title="Redo" disabled={!env.redo || env.canRedo === false} onClick={() => env.redo?.()}>
        <Redo2 className="h-3.5 w-3.5" />
      </IconButton>
    </span>
  )
}
