// The look of a graph node on the canvas: a card with the command's icon and label, its summary line,
// one input handle on the left and one output handle per port on the right. Also the comment frame. Data (docs/phase5-plan.md
// B4): a node's value outputs are round handles `o:<pin>` on the right, coloured by type; the params that can take a wire are
// handles `p:<path>` on the left (a data node shows them all, a flow node the wired ones, and all of them while selected or
// while a value wire is being drawn). A data node is a smaller card without flow handles.

import React, { useEffect, useState } from 'react'
import { Handle, NodeResizer, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react'
import { AlertCircle, AlertTriangle, Flag, OctagonX } from 'lucide-react'
import type { GraphFrame, GraphIssue, GraphNode, PinDef, PinType, SummaryContext } from '../../../../../shared/engine/types'
import { getCommandDef, summarizeCommand } from '../../../../../shared/engine/commands'
import { isParamSource } from '../../../../../shared/engine/paramSources'
import { GRAPH_END, GRAPH_JUNCTION, GRAPH_START, getPortDefs } from '../../../../../shared/engine/graph'
import { loadedDialogue } from '../../../../../shared/text/dialogues'
import { cn } from '@/lib/utils'
import { categoryStyle, CommandIcon, PlannedBadge } from './commandStyle'
import { worstSeverity } from './eventModel'

export interface CommandNodeData extends Record<string, unknown> {
  node: GraphNode
  issues: GraphIssue[]
  summaryContext: SummaryContext
  /** Nothing leads here from Start: allowed (scratch space), shown dimmed because it never runs. */
  floating?: boolean
  /** Value outputs (`o:<id>` handles). */
  outputs?: PinDef[]
  /** Params that can take a wire, the ones shown as `p:<path>` handles. */
  inputs?: DataInputRow[]
  /** What the game's debugger says about this node: a run is on it, passed it a moment ago, or is held here. */
  debug?: 'running' | 'recent' | 'paused'
  breakpoint?: boolean
}

export interface DataInputRow {
  path: string
  label: string
  type: PinType
  wired: boolean
}

/** The colour of a value of each type: handles and wires. */
export const PIN_COLORS: Record<PinType, string> = {
  number: '#38bdf8',
  text: '#f59e0b',
  bool: '#f43f5e',
  position: '#34d399',
  node: '#a78bfa',
  list: '#fb923c',
  any: '#94a3b8',
}

const pinHandleClass = '!h-2.5 !w-2.5 !rounded-full !border-2 !border-background'

function DataRows({ nodeId, inputs, outputs }: { nodeId: string; inputs: DataInputRow[]; outputs: PinDef[] }) {
  // Handles that come and go must be measured again, or wires attach to where they used to be.
  const update = useUpdateNodeInternals()
  const key = `${inputs.map((i) => i.path).join(',')}|${outputs.map((o) => o.id).join(',')}`
  useEffect(() => update(nodeId), [update, nodeId, key])
  if (inputs.length === 0 && outputs.length === 0) return null
  const rows = Math.max(inputs.length, outputs.length)
  return (
    <ul className="border-t border-border/60 py-0.5" data-testid={`pins-${nodeId}`}>
      {Array.from({ length: rows }, (_, i) => {
        const a = inputs[i]
        const b = outputs[i]
        return (
          <li key={i} className="relative flex items-center gap-2 px-2 py-0.5 text-[10px] text-muted-foreground">
            {a && (
              <span className="flex min-w-0 items-center gap-1" data-pin-in={a.path}>
                <Handle type="target" position={Position.Left} id={`p:${a.path}`} className={pinHandleClass} style={{ background: a.wired ? PIN_COLORS[a.type] : 'hsl(var(--background))', borderColor: PIN_COLORS[a.type] }} title={`${a.label} (${a.type})`} />
                <span className={cn('truncate', a.wired && 'text-foreground/80')}>{a.label}</span>
              </span>
            )}
            {b && (
              <span className="ml-auto flex min-w-0 items-center gap-1" data-pin-out={b.id}>
                <span className="truncate" style={{ color: PIN_COLORS[b.type] }}>
                  {b.label}
                </span>
                <Handle type="source" position={Position.Right} id={`o:${b.id}`} className={pinHandleClass} style={{ background: PIN_COLORS[b.type] }} title={`${b.label} (${b.type})`} />
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** The ring of the debugger state (and the breakpoint dot). */
function debugClass(debug: CommandNodeData['debug']): string | false {
  return debug === 'paused' ? 'ring-2 ring-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.6)]' : debug === 'running' ? 'ring-2 ring-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.55)]' : debug === 'recent' && 'ring-1 ring-emerald-400/50'
}

function BreakpointDot({ on }: { on?: boolean }) {
  if (!on) return null
  return <span className="absolute -left-1.5 -top-1.5 z-10 h-3 w-3 rounded-full border-2 border-background bg-red-500" title="Breakpoint (F9 toggles)" data-breakpoint />
}

export type CommandFlowNode = Node<CommandNodeData, 'command'>

export interface FrameNodeData extends Record<string, unknown> {
  frame: GraphFrame
  onTitle: (id: string, title: string) => void
  onResize: (id: string, w: number, h: number, x: number, y: number) => void
}

export type FrameFlowNode = Node<FrameNodeData, 'frame'>

const handleClass = '!h-2.5 !w-2.5 !border-2 !border-background !bg-muted-foreground hover:!bg-primary'

/** What the node says about itself: the catalog summary, or the full text for dialogue. */
export function nodeSummary(node: GraphNode, ctx: SummaryContext): string {
  if (node.type === 'showText') {
    // A speaker or a text from a wire, a variable or the signal's data is not known before the game runs.
    const ref = typeof node.params.speaker === 'string' ? node.params.speaker.trim() : ''
    const speaker = ref ? (ctx.speakerName?.(ref) ?? ref) : isParamSource(node.params.speaker) ? '(wired)' : ''
    const text = typeof node.params.text === 'string' ? node.params.text.trim() : isParamSource(node.params.text) ? '(from a wire or a variable)' : ''
    if (!text) return speaker ? `${speaker}: (empty)` : '(empty text)'
    return speaker ? `${speaker}: ${text}` : text
  }
  if (node.type === 'showDialogue') {
    // the name, then what is said (as much as fits)
    const dialogue = loadedDialogue(node.params.dialogue)
    const said = dialogue?.lines.map((l) => l.text.trim()).filter(Boolean).join('\n')
    if (dialogue && said) return `${dialogue.name}\n${said}`
  }
  return summarizeCommand(node, ctx)
}

function StructuralNode({ node, selected, floating, outputs, debug, breakpoint }: { node: GraphNode; selected: boolean; floating?: boolean; outputs?: PinDef[]; debug?: CommandNodeData['debug']; breakpoint?: boolean }) {
  if (node.type === GRAPH_JUNCTION) {
    return (
      <div className={cn('flex h-4 w-4 items-center justify-center rounded-full border-2 border-muted-foreground bg-background', selected && 'ring-2 ring-primary', floating && 'opacity-60')} title="Reroute" data-node-type="junction">
        <Handle type="target" position={Position.Left} id="in" className={handleClass} />
        <Handle type="source" position={Position.Right} id="next" className={handleClass} />
      </div>
    )
  }
  const isStart = node.type === GRAPH_START
  const pins = isStart ? (outputs ?? []) : []
  return (
    <div className={cn('relative', pins.length > 0 && 'w-[160px] rounded-md border border-emerald-500/60 bg-card shadow-sm', pins.length > 0 && selected && 'ring-2 ring-primary', pins.length > 0 && debugClass(debug))} data-node-type={node.type}>
      <BreakpointDot on={breakpoint} />
      <div
        className={cn(
          'relative flex items-center gap-1.5 bg-card px-3 py-1 text-xs font-semibold',
          pins.length > 0 ? 'rounded-t-md text-emerald-400' : 'rounded-full border shadow-sm',
          pins.length === 0 && (isStart ? 'border-emerald-500/60 text-emerald-400' : 'border-red-500/50 text-red-400'),
          pins.length === 0 && selected && 'ring-2 ring-primary',
          pins.length === 0 && debugClass(debug),
          floating && 'opacity-60',
        )}
      >
        {isStart ? <Flag className="h-3 w-3" aria-hidden /> : <OctagonX className="h-3 w-3" aria-hidden />}
        {isStart ? (pins.length > 0 ? 'On Called' : 'Start') : 'End'}
        {!isStart && <Handle type="target" position={Position.Left} id="in" className={handleClass} />}
        {isStart && <Handle type="source" position={Position.Right} id="next" className={handleClass} />}
      </div>
      {pins.length > 0 && <DataRows nodeId={node.id} inputs={[]} outputs={pins} />}
    </div>
  )
}

export function CommandNodeView({ data, selected }: NodeProps<CommandFlowNode>) {
  const { node, issues, summaryContext, floating, outputs = [], inputs = [], debug, breakpoint } = data
  if (node.type === GRAPH_START || node.type === GRAPH_END || node.type === GRAPH_JUNCTION)
    return <StructuralNode node={node} selected={!!selected} floating={floating} outputs={outputs} debug={debug} breakpoint={breakpoint} />
  if (getCommandDef(node.type)?.data) return <DataNodeView data={data} selected={!!selected} />

  const def = getCommandDef(node.type)
  const style = def ? categoryStyle(def.category) : undefined
  const ports = getPortDefs(node)
  // An event node starts runs: nothing leads into it.
  const isEvent = def?.entry === true
  const worst = worstSeverity(issues)
  const labelled = ports.length > 1 || (ports.length === 1 && ports[0].label !== '')

  return (
    <div
      className={cn(
        'relative w-[220px] rounded-md border bg-card text-card-foreground shadow-sm',
        worst === 'error' ? 'border-red-500/70' : worst === 'warning' ? 'border-amber-500/60' : 'border-border',
        selected && 'ring-2 ring-primary',
        debugClass(debug),
        floating && 'opacity-60',
      )}
      data-debug={debug}
      data-node-type={node.type}
      data-event-node={isEvent || undefined}
      data-testid={`node-${node.id}`}
      title={floating ? 'Not connected to an event node, so this never runs' : undefined}
    >
      <BreakpointDot on={breakpoint} />
      {!isEvent && <Handle type="target" position={Position.Left} id="in" className={handleClass} />}
      <div className={cn('flex items-center gap-1.5 border-b border-border/60 px-2 py-1', isEvent && 'rounded-t-md bg-rose-500/10')}>
        {isEvent && <span className="shrink-0 rounded bg-rose-500/20 px-1 text-[9px] font-semibold uppercase tracking-wide text-rose-300">When</span>}
        <CommandIcon icon={def?.icon} category={def?.category} />
        <span className={cn('truncate text-xs font-semibold', style?.text)}>{def?.label ?? 'Unknown command'}</span>
        {def?.status === 'planned' && <PlannedBadge />}
        {worst && (
          <span className="ml-auto shrink-0" title={issues.map((i) => i.message).join('\n')} aria-label={worst === 'error' ? 'Has errors' : 'Has warnings'}>
            {worst === 'error' ? <AlertCircle className="h-3.5 w-3.5 text-red-400" /> : <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
          </span>
        )}
      </div>
      <p className="line-clamp-3 whitespace-pre-wrap break-words px-2 py-1.5 text-[11px] text-muted-foreground">{nodeSummary(node, summaryContext) || def?.description}</p>

      {labelled ? (
        <ul className="border-t border-border/60 py-0.5">
          {ports.map((p) => (
            <li key={p.id} className="relative px-2 py-0.5 text-right text-[10px] text-muted-foreground" data-port={p.id}>
              {p.label || 'Next'}
              <Handle type="source" position={Position.Right} id={p.id} className={handleClass} />
            </li>
          ))}
        </ul>
      ) : (
        ports.map((p) => <Handle key={p.id} type="source" position={Position.Right} id={p.id} className={handleClass} />)
      )}
      <DataRows nodeId={node.id} inputs={inputs} outputs={outputs} />
    </div>
  )
}

/** A data node: a small card with its inputs on the left and its values on the right, no flow handles (it runs when read). */
function DataNodeView({ data, selected }: { data: CommandNodeData; selected: boolean }) {
  const { node, issues, summaryContext, floating, outputs = [], inputs = [], debug, breakpoint } = data
  const def = getCommandDef(node.type)
  const worst = worstSeverity(issues)
  const summary = nodeSummary(node, summaryContext)
  return (
    <div
      className={cn(
        'relative w-[170px] rounded-md border border-dashed bg-card text-card-foreground shadow-sm',
        worst === 'error' ? 'border-red-500/70' : worst === 'warning' ? 'border-amber-500/60' : 'border-border',
        selected && 'ring-2 ring-primary',
        debugClass(debug),
        floating && 'opacity-60',
      )}
      data-node-type={node.type}
      data-data-node
      data-testid={`node-${node.id}`}
      title={floating ? 'Nothing that runs reads this value' : undefined}
    >
      <BreakpointDot on={breakpoint} />
      <div className="flex items-center gap-1.5 px-2 py-1">
        <CommandIcon icon={def?.icon} category={def?.category} />
        <span className="truncate text-[11px] font-semibold">{def?.label ?? node.type}</span>
        {worst && (
          <span className="ml-auto shrink-0" title={issues.map((i) => i.message).join('\n')} aria-label={worst === 'error' ? 'Has errors' : 'Has warnings'}>
            {worst === 'error' ? <AlertCircle className="h-3.5 w-3.5 text-red-400" /> : <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
          </span>
        )}
      </div>
      {summary && summary !== def?.label && <p className="truncate px-2 pb-1 text-[10px] text-muted-foreground">{summary}</p>}
      <DataRows nodeId={node.id} inputs={inputs} outputs={outputs} />
    </div>
  )
}

/** A titled, coloured box behind a group of nodes. Moving it moves the nodes inside; it can be resized. */
export function FrameNodeView({ data, selected }: NodeProps<FrameFlowNode>) {
  const { frame, onTitle, onResize } = data
  return (
    <>
      <NodeResizer
        isVisible={!!selected}
        minWidth={120}
        minHeight={80}
        onResizeEnd={(_event, params) => onResize(frame.id, params.width, params.height, params.x, params.y)}
      />
      <div
        className="h-full w-full rounded-lg border-2 border-dashed"
        style={{ borderColor: frame.color, backgroundColor: `${frame.color}14` }}
        data-testid={`frame-${frame.id}`}
      >
        <FrameTitle title={frame.title} color={frame.color} onCommit={(title) => onTitle(frame.id, title)} />
      </div>
    </>
  )
}

/**
 * The title is plain text until it is double-clicked. An always-present input took the focus on every
 * click on the frame, so Ctrl+C / Ctrl+V landed in the text field (pasting raw clipboard text into the
 * title) instead of copying and pasting the frame.
 */
function FrameTitle({ title, color, onCommit }: { title: string; color: string; onCommit: (title: string) => void }) {
  const [editing, setEditing] = useState(false)
  if (!editing) {
    return (
      <div className="m-1 cursor-grab select-none truncate px-1 text-xs font-semibold" style={{ color }} onDoubleClick={() => setEditing(true)} title="Double-click to rename" data-testid="frame-title">
        {title || 'Group'}
      </div>
    )
  }
  return (
    <input
      aria-label="Frame title"
      autoFocus
      defaultValue={title}
      onBlur={(e) => {
        if (e.target.value !== title) onCommit(e.target.value)
        setEditing(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        else if (e.key === 'Escape') setEditing(false)
      }}
      className="nodrag m-1 w-[calc(100%-0.5rem)] bg-transparent px-1 text-xs font-semibold outline-none"
      style={{ color }}
    />
  )
}
