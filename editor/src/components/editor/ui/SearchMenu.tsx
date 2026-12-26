// A menu with a search field on top (the scenes of Add Child Node, a look's presets, the project's shaders). `MenuSearch` is the
// field alone; `SearchMenuItems` is a whole list: the items under the headings of their groups, or the ones that match, each with
// its group beside it. Works with the context-menu and the dropdown-menu parts alike.
import { useState, type ComponentType, type ReactNode } from 'react'
import { Check, Search } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuLabel } from '@/components/ui/dropdown-menu'

export function MenuSearch({ value, onChange, placeholder }: { value: string; onChange: (query: string) => void; placeholder: string }) {
  return (
    <div className="flex items-center gap-1.5 px-2 pb-1 pt-0.5">
      <Search className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        type="search"
        className="ed-input h-6 min-w-0 flex-1"
        placeholder={placeholder}
        aria-label={placeholder.replace(/…$/, '')}
        value={value}
        autoFocus
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // Enter takes the first one; typing is for the field, not the menu's type-to-select; arrows and Esc still move in or
          // close the menu.
          if (e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.closest('[role="menu"]')?.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])')?.click()
          }
          if (!['ArrowDown', 'ArrowUp', 'Escape', 'Tab'].includes(e.key)) e.stopPropagation()
        }}
      />
    </div>
  )
}

export interface SearchMenuItem {
  id: string
  label: string
  /** The heading it is listed under. */
  group?: string
  /** A second, smaller line. */
  description?: string
  icon?: ReactNode
  /** The one in use: has a tick. */
  picked?: boolean
}

interface Parts {
  Item: ComponentType<{ children?: ReactNode; className?: string; title?: string; disabled?: boolean; onSelect?: () => void }>
  Label: ComponentType<{ children?: ReactNode; className?: string }>
}

const words = (s: string) => s.toLowerCase().split(/\s+/).filter(Boolean)

/** The items every word of the query is in (their name, group or description), the ones whose name starts with it first. */
export function searchItems<T extends SearchMenuItem>(items: readonly T[], query: string): T[] {
  const wanted = words(query)
  const q = query.trim().toLowerCase()
  const hit = (i: T) => {
    const text = `${i.label} ${i.group ?? ''} ${i.description ?? ''}`.toLowerCase()
    return wanted.every((w) => text.includes(w))
  }
  const rank = (i: T) => (i.label.toLowerCase().startsWith(q) ? 0 : i.label.toLowerCase().includes(q) ? 1 : 2)
  return items.filter(hit).sort((a, b) => rank(a) - rank(b))
}

export function SearchMenuItems({
  items,
  onPick,
  placeholder,
  empty = 'Nothing here yet',
  footer,
  parts = { Item: DropdownMenuItem, Label: DropdownMenuLabel },
}: {
  items: readonly SearchMenuItem[]
  onPick: (id: string) => void
  placeholder: string
  empty?: string
  footer?: ReactNode
  parts?: Parts
}) {
  const [query, setQuery] = useState('')
  const { Item, Label } = parts
  const searching = query.trim() !== ''
  const shown = searching ? searchItems(items, query) : items
  const groups = searching ? [undefined] : [...new Set(items.map((i) => i.group))]
  const row = (i: SearchMenuItem) => (
    <Item key={i.id} onSelect={() => onPick(i.id)} title={i.description}>
      {i.icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{i.label}</span>
        {i.description ? <span className="max-w-60 truncate text-ed-label text-muted-foreground">{i.description}</span> : null}
      </span>
      {searching && i.group ? <span className="ml-3 text-[10px] text-muted-foreground">{i.group}</span> : null}
      {i.picked ? <Check className="ml-2 text-primary" /> : null}
    </Item>
  )
  return (
    <>
      {items.length > 0 ? <MenuSearch value={query} onChange={setQuery} placeholder={placeholder} /> : null}
      <div className="max-h-[50vh] overflow-y-auto">
        {groups.map((g) => (
          <div key={g ?? ''}>
            {g !== undefined ? <Label>{g}</Label> : null}
            {shown.filter((i) => searching || i.group === g).map(row)}
          </div>
        ))}
        {shown.length === 0 ? <Item disabled>{searching ? 'Nothing matches' : empty}</Item> : null}
      </div>
      {footer}
    </>
  )
}
