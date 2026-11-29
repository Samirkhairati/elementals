// The graph debugger's bar over the event canvas (docs/phase5-plan.md E3): whether the game is in reach, how many runs it has,
// where a run is held, and Continue / Step for it. The connection and the breakpoints are `lib/graphDebug.ts`.

import { Bug, CircleDot, Play, StepForward, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { gameDebugStore, type GameDebugState } from '@/lib/graphDebug'
import { InfoTip } from '../ui/controls'

export interface DebugBarProps {
  state: GameDebugState
  /** The held node's label when it is in this graph. */
  pausedHere?: string
  /** Breakpoints set in this graph. */
  breakpointsHere: number
  onClearHere: () => void
}

export function DebugBar({ state, pausedHere, breakpointsHere, onClearHere }: DebugBarProps) {
  const { status, snapshot } = state
  const paused = snapshot?.paused ?? null
  const live = status === 'connected' && !!snapshot
  const runs = snapshot?.runs.length ?? 0
  const where = paused ? (pausedHere ? `Paused at ${pausedHere}` : `Paused in ${paused.owner ? `${paused.owner.map} · ${paused.owner.entity}` : 'another graph'}${paused.common ? ` (common event ${paused.common})` : ''}`) : null
  return (
    <div
      className="absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-lg border border-border bg-background/90 px-2 py-1 text-[11px] shadow-md backdrop-blur"
      role="toolbar"
      aria-label="Graph debugger"
      data-testid="debug-bar"
      data-status={live ? 'live' : status}
    >
      <Bug className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
      <span className={cn('h-2 w-2 rounded-full', live ? 'bg-emerald-400' : status === 'unavailable' ? 'bg-muted-foreground/40' : 'bg-amber-400/70')} aria-hidden />
      <span className={cn(where ? 'font-semibold text-amber-400' : 'text-muted-foreground')}>
        {where ?? (live ? `Game: ${runs} run${runs === 1 ? '' : 's'}` : status === 'unavailable' ? 'Debugger off' : 'Game not running')}
      </span>
      {paused && (
        <>
          <button type="button" className="ed-btn inline-flex h-6 items-center gap-1 px-1.5" title="Continue (until the next breakpoint)" onClick={() => gameDebugStore.continue()}>
            <Play className="h-3 w-3" /> Continue
          </button>
          <button type="button" className="ed-btn inline-flex h-6 items-center gap-1 px-1.5" title="Step (run this node, stop at the next)" onClick={() => gameDebugStore.step()}>
            <StepForward className="h-3 w-3" /> Step
          </button>
        </>
      )}
      {breakpointsHere > 0 && (
        <span className="flex items-center gap-0.5 text-red-400" title={`${breakpointsHere} breakpoint${breakpointsHere === 1 ? '' : 's'} in this graph`}>
          <CircleDot className="h-3 w-3" aria-hidden />
          {breakpointsHere}
          <button type="button" className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Clear the breakpoints of this graph" onClick={onClearHere}>
            <X className="h-3 w-3" />
          </button>
        </span>
      )}
      <InfoTip label="About the debugger">
        Run the game from its dev server (npm run dev) and this canvas follows it: the node a run is on glows green, nodes that just ran stay lit for a moment. Select nodes
        and press F9 (or right-click › Add breakpoint) to stop a run before that node; Continue lets it go on, Step runs one node. Breakpoints are kept in this editor, not
        in the map.
      </InfoTip>
    </div>
  )
}
