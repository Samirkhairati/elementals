// The one look of every folder tree and list in the editor's pages (Scripts, the plugins' scripts, Database lists and
// libraries, plugin tables): rows of `ed-row`, a folder row = chevron + name + count (no folder icon), a leaf row = its icon +
// name, indented 14px a level with a guide line per level (leaves 20px more, their icon under their folder's name), small buttons that
// show on hover. Use these instead of hand-made rows so every list reads the same.

import { useDeferredValue } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Left padding of a row: the row's own 8px, 14px per level, and 20px more for a leaf in a tree that has folders (the
 * chevron and its gap), so a leaf's icon lines up under its folder's name. `--tree-depth` makes the row draw its indent
 * guides (`.ed-row::before` in index.css): one line per level, under the chevrons of the folders it is in.
 */
export const treeIndent = (depth: number, leaf: boolean, flat = false): React.CSSProperties =>
  ({ paddingLeft: 8 + depth * 14 + (leaf && !flat ? 20 : 0), '--tree-depth': depth }) as React.CSSProperties

/** The open / closed arrow of a folder row. */
export const TreeChevron = ({ open }: { open: boolean }) => (open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />)

/** How many things a folder holds, after its name. */
export const TreeCount = ({ count, title }: { count: number; title?: string }) => <span className="ed-mono text-[10px] text-muted-foreground" title={title}>{count}</span>

/** Room for the chevron in a leaf row of a hand-built list (rows that are not TreeLeafRow), so leaves line up under their folder's name. */
export const TreeLeafGap = () => <span aria-hidden className="w-3.5 shrink-0" />

/** The top list of a tree. */
export function Tree({ label, children, className, ...rest }: { label?: string; children: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLUListElement>) {
  return (
    <ul aria-label={label} role="tree" className={cn('flex flex-col gap-0.5', className)} {...rest}>
      {children}
    </ul>
  )
}

/** A small button on a row (shown while the row is hovered or holds focus); it does not select the row. */
export function TreeRowButton({ title, onClick, danger, children }: { title: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={cn('ed-iconbtn h-5 w-5 [&>svg]:h-3 [&>svg]:w-3', danger && 'hover:text-destructive')}
    >
      {children}
    </button>
  )
}

interface RowState {
  selected?: boolean
  /** The folder imports go into (libraries). */
  current?: boolean
  /** Being dragged. */
  dim?: boolean
}

const rowData = ({ selected, current, dim }: RowState) => ({
  'data-selected': selected ? 'true' : undefined,
  'data-current': current ? 'true' : undefined,
  'data-dim': dim ? 'true' : undefined,
})

const Actions = ({ children }: { children?: React.ReactNode }) =>
  children ? <span className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">{children}</span> : null

interface FolderRowFields extends RowState {
  name: React.ReactNode
  depth: number
  open: boolean
  onToggle: (e: React.MouseEvent) => void
  /** How many things it holds, shown after the name. */
  count?: number
  /** An icon after the chevron, for a folder that is a thing of its own (a plugin's puzzle piece...); plain folders have none. */
  icon?: React.ReactNode
  badges?: React.ReactNode
  /** Buttons shown on hover (TreeRowButton). */
  actions?: React.ReactNode
  title?: string
}

export type TreeFolderRowProps = FolderRowFields & Omit<React.HTMLAttributes<HTMLDivElement>, 'title' | 'onToggle'> & { ref?: React.Ref<HTMLDivElement> }

/**
 * The row of a folder alone, for lists that are not built of nested `<ul>`s (the Scenes list, menus of a dialog). Other props
 * go on the row (drag and drop, a right-click trigger with `asChild`).
 */
export function TreeFolderRow({ name, depth, open, onToggle, count, icon, badges, actions, title, selected, current, dim, className, style, ...rest }: TreeFolderRowProps) {
  return (
    <div className={cn('ed-row group', className)} style={{ ...style, ...treeIndent(depth, false) }} {...rowData({ selected, current, dim })} {...rest}>
      <button type="button" title={title} aria-expanded={open} aria-current={current ? 'true' : undefined} className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={onToggle}>
        <TreeChevron open={open} />
        {icon}
        <span className="truncate">{name}</span>
        {count !== undefined && <TreeCount count={count} />}
        {badges}
      </button>
      <Actions>{actions}</Actions>
    </div>
  )
}

interface LeafRowFields extends RowState {
  name: React.ReactNode
  depth: number
  /** A list without folders: no room is kept for a chevron. */
  flat?: boolean
  /** The icon or thumbnail on the left. */
  icon?: React.ReactNode
  /** A second line under the name (an id, a path), in the data font. */
  sub?: React.ReactNode
  /** Badges after the name. */
  badges?: React.ReactNode
  /** Readouts on the right (counts, sizes). */
  trailing?: React.ReactNode
  /** Buttons shown on hover (TreeRowButton). */
  actions?: React.ReactNode
  title?: string
  onClick: (e: React.MouseEvent) => void
}

export type TreeLeafRowProps = LeafRowFields & Omit<React.HTMLAttributes<HTMLDivElement>, 'title' | 'onClick'> & { 'data-item'?: string } & { ref?: React.Ref<HTMLDivElement> }

/** The row of a leaf alone (see TreeFolderRow); one line, two with `sub`. */
export function TreeLeafRow({ name, depth, flat, icon, sub, badges, trailing, actions, title, onClick, selected, current, dim, className, style, ...rest }: TreeLeafRowProps) {
  // a right-click trigger (`asChild`) hands its own style: keep it, but the indent wins
  return (
    <div className={cn('ed-row group', sub !== undefined && 'h-auto min-h-row py-1', className)} style={{ ...style, ...treeIndent(depth, true, flat) }} {...rowData({ selected, current, dim })} {...rest}>
      <button type="button" title={title} className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={onClick}>
        {icon}
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{name}</span>
          {sub !== undefined && <span className="ed-mono truncate text-[10px] leading-4 text-muted-foreground">{sub}</span>}
        </span>
        {badges}
        {trailing !== undefined && <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-1">{trailing}</span>}
      </button>
      <Actions>{actions}</Actions>
    </div>
  )
}

export interface TreeFolderProps extends FolderRowFields {
  /** The accessible name of the folder (its path); `name` when it is text. */
  label?: string
  /** Props of the row itself (drag and drop). */
  rowProps?: Omit<React.HTMLAttributes<HTMLDivElement>, 'onToggle' | 'title'>
  /** Props of the list item (drop targets, test ids). */
  itemProps?: React.LiHTMLAttributes<HTMLLIElement> & Record<`data-${string}`, string | undefined>
  /** What it holds (TreeFolder / TreeItem rows), drawn while it is open; `empty` when it holds nothing. */
  children?: React.ReactNode
  empty?: React.ReactNode
}

/**
 * A folder of a nested tree: its row, and while it is open what it holds. The chevron turns at once; a folder that is opened
 * draws what it holds right after, in a render React can interrupt, so a big folder never holds up the click.
 */
export function TreeFolder({ label, rowProps, itemProps, children, empty, ...row }: TreeFolderProps) {
  const has = Array.isArray(children) ? children.length > 0 : !!children
  const ready = useDeferredValue(row.open)
  return (
    <li role="treeitem" aria-expanded={row.open} aria-label={label ?? (typeof row.name === 'string' ? row.name : undefined)} {...itemProps}>
      <TreeFolderRow {...row} {...rowProps} />
      {row.open && ready && (has ? (
        <ul role="group" className="flex flex-col gap-0.5">
          {children}
        </ul>
      ) : empty ? (
        <p className="ed-hint ed-tree-guides py-1" style={treeIndent(row.depth + 1, true)}>{empty}</p>
      ) : null)}
    </li>
  )
}

export type TreeItemProps = TreeLeafRowProps & { label?: string }

/** A leaf of a nested tree. Other props go on the row, so it works as the child of a right-click menu trigger (`asChild`). */
export function TreeItem({ label, ...row }: TreeItemProps) {
  return (
    <li role="treeitem" aria-selected={!!row.selected} aria-label={label ?? (typeof row.name === 'string' ? row.name : undefined)}>
      <TreeLeafRow {...row} />
    </li>
  )
}

/** The line between the core things of a list and what the plugins add (the event palette, the Scripts page...). */
export function PluginsDivider({ info, className }: { info?: React.ReactNode; className?: string }) {
  return (
    <div role="separator" aria-label="Plugins" className={cn('mt-1.5 flex shrink-0 items-center gap-1.5 px-2 pb-0.5 pt-1 text-[9px] font-semibold uppercase tracking-wider text-lime-400', className)}>
      Plugins
      {info}
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}
