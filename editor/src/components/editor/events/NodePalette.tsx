// "Add a node" search: the event nodes ("When ..."), every catalog command grouped by category, plus End and Reroute. Opened with Tab,
// the right-click menu or the toolbar button, and by dropping a wire on empty canvas. The categories stand in a column on the left:
// a click scrolls the one list on the right to that section, and the section in view is highlighted.

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { COMMAND_CATALOG, COMMAND_CATEGORIES } from '../../../../../shared/engine/commands'
import { TREE_ONLY_TYPES } from '../../../../../shared/engine/graph'
import { cn } from '@/lib/utils'
import { CommandIcon, PlannedBadge } from './commandStyle'
import { STRUCTURAL_PALETTE } from './graphModel'
import { usePluginProject } from '@/plugins/pluginProject'

export interface PaletteEntry {
  type: string
  label: string
  description: string
  icon?: string
  category?: string
  group: string
  planned: boolean
}

/**
 * Everything the palette can add, in display order (categories as in the catalog, then flow helpers). Commands of a
 * plugin are offered only while it is in `enabledPlugins` (all of them when that is not given).
 */
export function paletteEntries(enabledPlugins?: readonly string[], eventNodes = true, dataOnly = false): PaletteEntry[] {
  const out: PaletteEntry[] = []
  for (const cat of COMMAND_CATEGORIES) {
    for (const d of Object.values(COMMAND_CATALOG)) {
      if (d.category !== cat.id || TREE_ONLY_TYPES.includes(d.type) || d.hidden) continue
      if (dataOnly && !d.data) continue
      if (d.entry && !eventNodes) continue
      if (d.plugin && enabledPlugins && !enabledPlugins.includes(d.plugin)) continue
      out.push({ type: d.type, label: d.label, description: d.description, icon: d.icon, category: d.category, group: cat.label, planned: d.status === 'planned' })
    }
  }
  if (!dataOnly) for (const s of STRUCTURAL_PALETTE) out.push({ type: s.type, label: s.label, description: s.description, group: 'Flow', planned: false })
  return out
}

function matches(entry: PaletteEntry, q: string): boolean {
  const hay = `${entry.label} ${entry.type} ${entry.group} ${entry.description}`.toLowerCase()
  return q.split(/\s+/).every((word) => hay.includes(word))
}

export interface NodePaletteProps {
  /** Where the panel appears, in pixels inside the canvas. */
  x: number
  y: number
  onPick: (type: string) => void
  onClose: () => void
  /** Shown above the search ("Add after Show Text"). */
  title?: string
  /** Offer the event nodes ("When ..."): not in a common event, nor when the new node is wired after another one. */
  eventNodes?: boolean
  /** Only the data nodes (a value wire dropped from a param). */
  dataOnly?: boolean
}

export function NodePalette({ x, y, onPick, onClose, title = 'Add a node', eventNodes = true, dataOnly = false }: NodePaletteProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const { project } = usePluginProject()
  const entries = useMemo(() => paletteEntries(project.enabled, eventNodes, dataOnly), [project.enabled, eventNodes, dataOnly])
  const q = query.trim().toLowerCase()
  const shown = useMemo(() => (q ? entries.filter((e) => matches(e, q)) : entries), [entries, q])
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  // The categories of what is shown, in list order.
  const groups = useMemo(() => [...new Set(shown.map((e) => e.group))], [shown])
  const [inView, setInView] = useState<string | undefined>(undefined)
  // The category last clicked: a short section at the end never reaches the top, so it stays highlighted while the list is at its end.
  const jumped = useRef<string | undefined>(undefined)

  useEffect(() => inputRef.current?.focus({ preventScroll: true }), [])
  useEffect(() => setActive(0), [q])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  /** The section whose header is the last one at or above the top of the list (the first one before any scrolling). Header offsets are relative to the list (it is `relative`). */
  const updateInView = () => {
    const list = listRef.current
    if (!list) return
    let current: string | undefined = groups[0]
    if (list.scrollTop > 0) for (const header of list.querySelectorAll<HTMLElement>('[data-group-header]')) {
      if (header.offsetTop <= list.scrollTop + 4) current = header.dataset.groupHeader
    }
    const atEnd = list.scrollTop > 0 && list.scrollTop + list.clientHeight >= list.scrollHeight - 2
    if (atEnd && jumped.current && groups.includes(jumped.current)) current = jumped.current
    else if (!atEnd) jumped.current = undefined
    setInView(current)
  }
  // The list is read once it has rendered the new sections.
  useEffect(updateInView, [groups])

  /** Scrolls the list to a category's section and highlights its first node. */
  const jumpTo = (group: string) => {
    const list = listRef.current
    const header = list?.querySelector<HTMLElement>(`[data-group-header="${CSS.escape(group)}"]`)
    if (list && header) list.scrollTo?.({ top: header.offsetTop })
    const first = shown.findIndex((e) => e.group === group)
    if (first >= 0) setActive(first)
    jumped.current = group
    setInView(group)
    inputRef.current?.focus({ preventScroll: true })
  }

  const pick = (entry: PaletteEntry | undefined) => entry && onPick(entry.type)

  return (
    <div
      role="dialog"
      aria-label={title}
      data-ev-popover=""
      className="absolute z-50 w-[440px] rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
      style={{ left: x, top: y }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          setActive((a) => Math.min(shown.length - 1, a + 1))
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setActive((a) => Math.max(0, a - 1))
        } else if (e.key === 'Enter') {
          e.preventDefault()
          pick(shown[active])
        }
      }}
    >
      <div className="flex items-center gap-1.5 border-b border-border px-2 py-1.5">
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search nodes…"
          aria-label="Search nodes"
          className="h-6 w-full bg-transparent text-xs outline-none"
        />
      </div>
      <div className="flex">
        <nav aria-label="Categories" className="flex max-h-80 w-[124px] shrink-0 flex-col gap-px overflow-y-auto border-r border-border p-1">
          {groups.map((group) => (
            <button
              key={group}
              type="button"
              tabIndex={-1}
              aria-current={group === inView ? 'true' : undefined}
              onClick={() => jumpTo(group)}
              className={cn('truncate rounded px-2 py-1 text-left text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground', group === inView && 'bg-accent font-medium text-foreground')}
            >
              {group}
            </button>
          ))}
        </nav>
        <ul ref={listRef} role="listbox" aria-label="Nodes" onScroll={updateInView} className="relative max-h-80 min-w-0 flex-1 overflow-y-auto py-1">
          {shown.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">Nothing matches “{query}”.</li>}
          {shown.map((entry, i) => (
            <React.Fragment key={entry.type}>
              {(i === 0 || shown[i - 1].group !== entry.group) && (
                <li role="presentation" data-group-header={entry.group} className="px-3 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {entry.group}
                </li>
              )}
              <li
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(entry)}
                className={cn('flex cursor-pointer items-start gap-2 px-3 py-1', i === active && 'bg-accent')}
              >
                <CommandIcon icon={entry.icon} category={entry.category as never} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-xs">
                    {entry.label}
                    {entry.planned && <PlannedBadge />}
                  </span>
                  <span className="block truncate text-[10px] text-muted-foreground">{entry.description}</span>
                </span>
              </li>
            </React.Fragment>
          ))}
        </ul>
      </div>
    </div>
  )
}
