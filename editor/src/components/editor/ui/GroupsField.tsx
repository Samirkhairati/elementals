// The groups of a node (Godot's groups): chips that can be removed, and a field that adds one, suggesting the groups
// already used on the map. Event nodes ("Someone in a group") and, later, scripts find nodes by them.

import React, { useId, useState } from 'react'
import { Plus, X } from 'lucide-react'

export interface GroupsFieldProps {
  groups: readonly string[]
  onChange: (groups: string[]) => void
  /** Groups used elsewhere (offered while typing). */
  suggestions?: readonly string[]
  disabled?: boolean
}

export function GroupsField({ groups, onChange, suggestions = [], disabled }: GroupsFieldProps) {
  const [draft, setDraft] = useState('')
  const listId = useId()
  const add = () => {
    const name = draft.trim()
    setDraft('')
    if (!name || groups.includes(name)) return
    onChange([...groups, name])
  }
  const offered = suggestions.filter((g) => !groups.includes(g))
  return (
    <div className="flex flex-col gap-1" data-testid="groups-field">
      {groups.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label="Groups">
          {groups.map((g) => (
            <li key={g} className="inline-flex items-center gap-0.5 rounded border border-border bg-background/60 py-0.5 pl-1.5 pr-0.5 text-[11px]">
              {g}
              <button
                type="button"
                aria-label={`Remove from ${g}`}
                title={`Remove from ${g}`}
                disabled={disabled}
                onClick={() => onChange(groups.filter((x) => x !== g))}
                className="rounded p-0.5 text-muted-foreground hover:bg-red-500/15 hover:text-red-400 disabled:opacity-40"
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-1">
        <input
          value={draft}
          list={offered.length > 0 ? listId : undefined}
          aria-label="Add to a group"
          placeholder={groups.length === 0 ? 'e.g. npc, guards, pushable' : 'Add a group'}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          onBlur={add}
          className="h-7 min-w-0 flex-1 rounded border border-input bg-background px-2 text-xs outline-none focus:border-primary disabled:opacity-50"
        />
        <button
          type="button"
          aria-label="Add group"
          title="Add group"
          disabled={disabled || !draft.trim()}
          onClick={add}
          className="inline-flex h-7 w-7 items-center justify-center rounded border border-input text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        {offered.length > 0 && (
          <datalist id={listId}>
            {offered.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        )}
      </div>
    </div>
  )
}
