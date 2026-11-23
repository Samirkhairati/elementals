// Building blocks every Database table shares: the rows of its list, and the header, sections and empty state of its detail.

import { cn } from '@/lib/utils'
import { Badge } from '../ui/controls'

interface ListRowProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'title' | 'name'> {
  selected: boolean
  /** The name shown. */
  name: React.ReactNode
  /** A second line under the name (an id, a path), in the data font. */
  sub?: React.ReactNode
  /** A picture on the left. */
  thumb?: React.ReactNode
  /** Readouts and badges on the right. */
  trailing?: React.ReactNode
  /** The native tooltip. */
  tooltip?: string
}

/** One row of a table's list: one line, or two with `sub` (the row grows to fit them). */
export function ListRow({ selected, name, sub, thumb, trailing, tooltip, className, ...rest }: ListRowProps) {
  const tall = sub !== undefined || thumb !== undefined
  return (
    <button type="button" title={tooltip} data-selected={selected ? 'true' : undefined} className={cn('ed-row text-left', tall && 'h-auto min-h-row py-1', className)} {...rest}>
      {thumb}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{name}</span>
        {sub !== undefined && <span className="ed-mono truncate text-[10px] leading-4 text-muted-foreground">{sub}</span>}
      </span>
      {trailing}
    </button>
  )
}

/** The list of a table: rows with the standard gap. */
export function ListRows({ label, children, className, ...rest }: { label?: string; children: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLUListElement>) {
  return (
    <ul aria-label={label} className={cn('flex flex-col gap-0.5', className)} {...rest}>
      {children}
    </ul>
  )
}

/** A detail page: scrolls, with the standard inset and gap. */
export function DetailPage({ children, className, ...rest }: { children: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-4', className)} {...rest}>
      {children}
    </div>
  )
}

/** The top of a detail page: the title with its badges, a line of facts under it, and the actions on the right. */
export function DetailHeader({ title, badges, meta, actions }: { title: React.ReactNode; badges?: React.ReactNode; meta?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-start gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-ed-title font-medium">{title}</h2>
          {badges}
        </div>
        {meta && <div className="ed-hint flex flex-wrap items-center gap-x-2">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}

/** A titled part of a detail page, with an optional count next to the title. */
export function DetailSection({ title, count, actions, children, ...rest }: { title: React.ReactNode; count?: number; actions?: React.ReactNode; children: React.ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className="flex flex-col gap-1.5" {...rest}>
      <div className="flex items-center gap-2">
        <h3 className="ed-section-title">{title}</h3>
        {count !== undefined && <Badge>{count}</Badge>}
        {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

/** Values (ids, file names) shown as chips that wrap; `empty` when there are none. */
export function ChipList({ items, empty, label }: { items: readonly string[]; empty: string; label?: string }) {
  if (items.length === 0) return <p className="ed-hint">{empty}</p>
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1">
      {items.map((item) => (
        <li key={item} className="ed-mono max-w-full truncate rounded-sm border border-border/70 bg-muted/40 px-1.5 py-0.5 text-[11px] text-foreground/90" title={item}>
          {item}
        </li>
      ))}
    </ul>
  )
}

/** What a detail area says while nothing is picked. */
export function EmptyDetail({ children }: { children: React.ReactNode }) {
  return <div className="ed-empty">{children}</div>
}
