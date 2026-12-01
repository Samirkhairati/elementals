// The map editor's event editor: rendered by an entity's Event card into the dock panel `events` (under the canvas, see
// lib/eventPanel.ts), so it shows beside the map instead of over it and closes when the entity is deselected.

import React from 'react'
import { createPortal } from 'react-dom'
import { Workflow, X } from 'lucide-react'
import type { EventState } from '../../../../../shared/engine/types'
import { EventEditor } from './EventEditor'
import { IconButton } from './primitives'
import { InfoTip } from '../ui/controls'
import { eventPanel, useEventPanel } from '@/lib/eventPanel'

interface EventEditorPanelProps {
  entityId: string
  states: EventState[]
  onChange: (states: EventState[]) => void
}

/** The editor, in the `events` dock panel while `entityId` owns it; nothing otherwise. */
export function EventEditorPanel({ entityId, states, onChange }: EventEditorPanelProps) {
  const panel = useEventPanel()
  if (panel.owner !== entityId || !panel.host) return null
  return createPortal(
    <div
      className="flex h-full min-h-0 flex-col bg-background text-foreground"
      data-testid="event-editor-panel"
      // Typing in the editor must not trigger the map editor's shortcuts (tool keys, delete entity ...).
      onKeyDown={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
      }}
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-border bg-muted/20 px-3 py-1.5">
        <Workflow className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
        <h2 className="min-w-0 truncate text-xs font-semibold">Event editor</h2>
        <InfoTip label="About the event editor">
          States decide <em>when</em> it runs, the graph decides <em>what</em> happens. The last state whose conditions hold is the active
          one. Selecting something else on the map closes this panel.
        </InfoTip>
        <span className="ml-auto">
          <IconButton title="Close the event editor" onClick={() => eventPanel.close(entityId)}>
            <X className="h-3.5 w-3.5" />
          </IconButton>
        </span>
      </header>
      <EventEditor states={states} onChange={onChange} />
    </div>,
    panel.host,
  )
}
