import React, { useCallback, useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { PIN_TYPES, PIN_TYPE_LABELS, type CommonEvent, type FunctionParam } from '../../../../../shared/engine/common'
import type { EventGraph, EventState, PinType } from '../../../../../shared/engine/types'
import { Select } from '../ui/fields'
import { InfoTip } from '../ui/controls'
import { createDefaultEventState } from '../../../../../shared/engine/components'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { EventEnvProvider, EditorEventEnvProvider, useEventEnv } from './eventEnv'
import { EventEditor } from './EventEditor'
import { DraftText, IconButton, PortalContainerProvider } from './primitives'

type SignatureChange = (id: string, params: FunctionParam[], returns: PinType | undefined) => void

interface CommonEventDialogProps {
  event: CommonEvent | undefined
  onClose: () => void
  onGraphChange: (id: string, graph: EventGraph) => void
  /** Edits the parameters and the return type (a function); without it they are not shown. */
  onSignatureChange?: SignatureChange
}

/** Edits a common event on the same node canvas as an entity event, without states. */
export function CommonEventDialog({ event, onClose, onGraphChange, onSignatureChange }: CommonEventDialogProps) {
  return (
    <Dialog open={!!event} onOpenChange={(open) => !open && onClose()}>
      {event && (
        <EditorEventEnvProvider entityId="">
          <CommonEventBody event={event} onGraphChange={onGraphChange} onSignatureChange={onSignatureChange} />
        </EditorEventEnvProvider>
      )}
    </Dialog>
  )
}

/** A name not used yet: `base`, else base2, base3... */
function freeName(base: string, taken: readonly string[]): string {
  if (!taken.includes(base)) return base
  for (let i = 2; ; i++) if (!taken.includes(`${base}${i}`)) return `${base}${i}`
}

const TYPE_OPTIONS = PIN_TYPES.map((t) => ({ value: t, label: PIN_TYPE_LABELS[t] }))

/** The function part of a common event: its parameters (each a pin of On Called) and what Return gives back. */
export function FunctionSignature({ event, onChange }: { event: CommonEvent; onChange: (params: FunctionParam[], returns: PinType | undefined) => void }) {
  const params = event.params ?? []
  const set = (next: FunctionParam[]) => onChange(next, event.returns)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-muted/10 px-4 py-1.5 text-xs" data-testid="function-signature">
      <span className="flex items-center gap-1 font-semibold">
        Parameters
        <InfoTip label="About parameters">
          A common event with parameters is a function: Call Common Event gives a value for each one, the On Called node has a pin per parameter (or use a Function Input
          node), and a Return node gives a value back to the caller&apos;s Result pin.
        </InfoTip>
      </span>
      {params.length === 0 && <span className="text-muted-foreground">none</span>}
      {params.map((p, i) => (
        <span key={i} className="flex items-center gap-1 rounded border border-border/70 bg-background/50 py-0.5 pl-1 pr-0.5">
          <DraftText aria-label={`Parameter ${i + 1} name`} value={p.name} onCommit={(name) => set(params.map((q, j) => (j === i ? { ...q, name } : q)))} className="h-6 w-24" />
          <Select aria-label={`Parameter ${i + 1} type`} value={p.type} options={TYPE_OPTIONS} onChange={(type) => set(params.map((q, j) => (j === i ? { ...q, type: type as PinType } : q)))} className="h-6 w-24" />
          <IconButton title={`Remove ${p.name}`} danger onClick={() => set(params.filter((_, j) => j !== i))}>
            <Trash2 className="h-3 w-3" />
          </IconButton>
        </span>
      ))}
      <IconButton title="Add a parameter" onClick={() => set([...params, { name: freeName('value', params.map((p) => p.name)), type: 'number' }])}>
        <Plus className="h-3.5 w-3.5" />
      </IconButton>
      <span className="ml-auto flex items-center gap-1">
        <span className="font-semibold">Returns</span>
        <Select
          aria-label="Returns"
          value={event.returns ?? ''}
          options={[{ value: '', label: 'Nothing' }, ...TYPE_OPTIONS]}
          onChange={(v) => onChange(params, v === '' ? undefined : (v as PinType))}
          className="h-6 w-28"
        />
      </span>
    </div>
  )
}

function CommonEventBody({ event, onGraphChange, onSignatureChange }: { event: CommonEvent; onGraphChange: (id: string, graph: EventGraph) => void; onSignatureChange?: SignatureChange }) {
  const outer = useEventEnv()
  // The editor-wide undo history belongs to the map, not to common events.
  const env = useMemo(() => ({ ...outer, undo: undefined, redo: undefined, canUndo: false, canRedo: false, entityName: undefined }), [outer])
  const [content, setContent] = useState<HTMLDivElement | null>(null)
  // One state that only carries the graph; its id stays stable so the canvas keeps its selection.
  const states = useMemo<EventState[]>(() => [{ ...createDefaultEventState(), id: event.id, name: event.name, graph: event.graph }], [event.id, event.name, event.graph])
  const onChange = useCallback((next: EventState[]) => onGraphChange(event.id, next[0].graph), [event.id, onGraphChange])
  return (
    <EventEnvProvider value={env}>
      <DialogContent
        ref={setContent}
        onEscapeKeyDown={(e) => {
          if (document.querySelector('[data-ev-popover]')) e.preventDefault()
        }}
        className="flex h-[85vh] w-[90vw] max-w-none flex-col gap-0 overflow-hidden p-0 outline-none focus:outline-none focus-visible:outline-none sm:rounded-lg"
      >
        <div
          className="flex min-h-0 flex-1 flex-col"
          onKeyDown={(e) => {
            if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
          }}
        >
          <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2.5 pr-12">
            <DialogTitle className="text-sm font-semibold">Common event · {event.name}</DialogTitle>
            <DialogDescription className="text-xs">Runs for whoever calls it: “this event” and local flags are the caller’s. End or Return goes back to the caller.</DialogDescription>
          </header>
          {onSignatureChange && <FunctionSignature event={event} onChange={(params, returns) => onSignatureChange(event.id, params, returns)} />}
          <PortalContainerProvider value={content}>
            <EventEditor common docked functionParams={event.params ?? []} states={states} onChange={onChange} />
          </PortalContainerProvider>
        </div>
      </DialogContent>
    </EventEnvProvider>
  )
}
