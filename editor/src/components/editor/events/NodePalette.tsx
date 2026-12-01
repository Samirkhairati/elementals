// "Add a node" search: the event nodes ("When ..."), every catalog command in small sections by what it does, plus End and Reroute,
// then each plugin's nodes in a section of its own below a Plugins divider (paletteSections.ts). Opened with Tab, the right-click
// menu or the toolbar button, and by dropping a wire on empty canvas. The sections stand in a column on the left (it scrolls): a
// click scrolls the one list on the right to that section, and the section in view is highlighted.

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { COMMAND_CATALOG } from '../../../../../shared/engine/commands'
import { cn } from '@/lib/utils'
import { CommandIcon, PlannedBadge } from './commandStyle'
import { STRUCTURAL_PALETTE } from './graphModel'
import { offered, paletteSections } from './paletteSections'
import { usePluginProject } from '@/plugins/pluginProject'

export interface PaletteEntry {
  type: string
  label: string
  description: string
  icon?: string
  category?: string
  /** The section it is listed in (paletteSections.ts). */
  group: string
  /** Set on what a plugin adds: its section comes after the engine's, below the Plugins divider. */
  plugin?: string
  planned: boolean
}

/**
 * Everything the palette can add, in display order: the engine's sections, then one per plugin (paletteSections.ts). What a
 * plugin adds is offered only while it is in `enabledPlugins` (all of them when that is not given).
 */
export function paletteEntries(enabledPlugins?: readonly string[], eventNodes = true, dataOnly = false): PaletteEntry[] {
  const structural = new Map<string, (typeof STRUCTURAL_PALETTE)[number]>(STRUCTURAL_PALETTE.map((s) => [s.type, s]))
  const defs = Object.values(COMMAND_CATALOG).filter(
    (d) => offered(d) && (!dataOnly || d.data) && (eventNodes || !d.entry) && (!d.plugin || !enabledPlugins || enabledPlugins.includes(d.plugin)),
  )
  const out: PaletteEntry[] = []
  for (const section of paletteSections(defs)) {
    for (const type of section.types) {
      const s = structural.get(type)
      if (s) {
        if (!dataOnly) out.push({ type: s.type, label: s.label, description: s.description, group: section.label, planned: false })
        continue
      }
      const d = COMMAND_CATALOG[type]
      out.push({ type, label: d.label, description: d.description, icon: d.icon, category: d.category, group: section.label, plugin: section.plugin, planned: d.status === 'planned' })
    }
  }
  return out
}

function matches(entry: PaletteEntry, q: string): boolean {
  const hay = `${entry.label} ${entry.type} ${entry.group} ${entry.description}`.toLowerCase()
  return q.split(/\s+/).every((word) => hay.includes(word))
}

/** The palette's size on screen (px): where it opens is kept inside the canvas by these. */
export const PALETTE_WIDTH = 480
export const PALETTE_HEIGHT = 420
/** The section column and the list are as tall as this, less when the canvas has no room. */
const LIST_HEIGHT = 384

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
  /** The room below `y` (px): a short canvas gets a shorter list. */
  maxHeight?: number
}

export function NodePalette({ x, y, onPick, onClose, title = 'Add a node', eventNodes = true, dataOnly = false, maxHeight }: NodePaletteProps) {
  const listHeight = Math.max(160, Math.min(LIST_HEIGHT, (maxHeight || Infinity) - (PALETTE_HEIGHT - LIST_HEIGHT)))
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
  // The plugins' sections follow the engine's, below a divider.
  const firstPluginGroup = shown.find((e) => e.plugin)?.group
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
      className="absolute z-50 rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
      style={{ left: x, top: y, width: PALETTE_WIDTH }}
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
        <nav aria-label="Categories" style={{ height: listHeight }} className="flex w-[152px] shrink-0 flex-col gap-px overflow-y-scroll border-r border-border p-1 [scrollbar-gutter:stable]">
          {groups.map((group) => (
            <React.Fragment key={group}>
              {group === firstPluginGroup && <PluginsDivider />}
              <button
                type="button"
                tabIndex={-1}
                title={group}
                aria-current={group === inView ? 'true' : undefined}
                onClick={() => jumpTo(group)}
                className={cn('shrink-0 truncate rounded px-2 py-1 text-left text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground', group === inView && 'bg-accent font-medium text-foreground')}
              >
                {group}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <ul ref={listRef} role="listbox" aria-label="Nodes" onScroll={updateInView} style={{ height: listHeight }} className="relative min-w-0 flex-1 overflow-y-auto py-1">
          {shown.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">Nothing matches “{query}”.</li>}
          {shown.map((entry, i) => (
            <React.Fragment key={entry.type}>
              {entry.group === firstPluginGroup && (i === 0 || shown[i - 1].group !== entry.group) && (
                <li role="presentation" className="mx-3 mt-2 flex items-center gap-2 border-t border-border pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-lime-400">
                  Plugins
                </li>
              )}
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

/** The line between the engine's sections and the plugins' in the section column. */
function PluginsDivider() {
  return (
    <div role="separator" aria-label="Plugins" className="mt-1.5 flex shrink-0 items-center gap-1.5 px-2 pb-0.5 pt-1 text-[9px] font-semibold uppercase tracking-wider text-lime-400">
      Plugins
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}
