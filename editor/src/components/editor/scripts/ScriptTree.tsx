// The scripts as a folder tree: folders closed until opened (the open ones are remembered), a dot on the scripts that are
// autoloads or fail to load, and a small menu per row (rename / move, delete; new script and new folder inside a folder).

import { useState } from 'react'
import { isScriptTestId } from '../../../../../shared/script'
import { AlertTriangle, ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen, FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ScriptTreeNode } from '@/lib/scriptEdit'

const STORAGE_KEY = 'elementals.scripts.openFolders'

export function readOpenFolders(): Set<string> {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

export function writeOpenFolders(open: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...open]))
  } catch {
    /* storage unavailable: the folders just start closed next time */
  }
}

export interface ScriptTreeProps {
  root: ScriptTreeNode
  selected: string
  /** Folders that are open (a search opens every folder that holds a match). */
  open: ReadonlySet<string>
  forceOpen: boolean
  autoloads: ReadonlySet<string>
  /** Folders that are script packs (they hold a pack.ts), and whether each is enabled. */
  packs?: ReadonlyMap<string, boolean>
  errors: ReadonlySet<string>
  dirty: ReadonlySet<string>
  onToggle: (folder: string) => void
  onSelect: (id: string) => void
  onNewScript: (folder: string) => void
  onNewFolder: (folder: string) => void
  onRename: (node: ScriptTreeNode) => void
  onDelete: (node: ScriptTreeNode) => void
}

export function ScriptTree(props: ScriptTreeProps) {
  if (props.root.children.length === 0) return null
  return (
    <ul aria-label="Scripts" className="flex flex-col gap-0.5" role="tree">
      {props.root.children.map((n) => (
        <TreeNode key={n.path} node={n} depth={0} {...props} />
      ))}
    </ul>
  )
}

function RowButton({ title, onClick, danger, children }: { title: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={cn('ed-iconbtn h-5 w-5', danger && 'hover:text-destructive')}
    >
      {children}
    </button>
  )
}

function TreeNode({ node, depth, ...p }: ScriptTreeProps & { node: ScriptTreeNode; depth: number }) {
  const [hover, setHover] = useState(false)
  const indent = { paddingLeft: 4 + depth * 14 }
  if (node.kind === 'folder') {
    const isOpen = p.forceOpen || p.open.has(node.path)
    return (
      <li role="treeitem" aria-expanded={isOpen} aria-label={node.name}>
        <div className="ed-row group" style={indent} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
          <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => p.onToggle(node.path)}>
            {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
            {isOpen ? <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-400" /> : <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
            <span className="truncate">{node.name}</span>
            <span className="ed-mono text-[10px] text-muted-foreground">{node.children.length}</span>
            {p.packs?.has(node.path) && (
              <span className={cn('ed-badge', p.packs.get(node.path) === false && 'opacity-60')} title={p.packs.get(node.path) === false ? 'Script pack (off)' : 'Script pack'}>
                {p.packs.get(node.path) === false ? 'pack off' : 'pack'}
              </span>
            )}
          </button>
          <span className={cn('flex shrink-0 items-center gap-0.5', !hover && 'opacity-0 group-focus-within:opacity-100')}>
            <RowButton title={`New script in ${node.name}`} onClick={() => p.onNewScript(node.path)}><Plus className="h-3 w-3" /></RowButton>
            <RowButton title={`New folder in ${node.name}`} onClick={() => p.onNewFolder(node.path)}><FolderPlus className="h-3 w-3" /></RowButton>
            <RowButton title={`Rename or move ${node.name}`} onClick={() => p.onRename(node)}><Pencil className="h-3 w-3" /></RowButton>
            <RowButton title={`Delete ${node.name}`} danger onClick={() => p.onDelete(node)}><Trash2 className="h-3 w-3" /></RowButton>
          </span>
        </div>
        {isOpen && node.children.length > 0 && (
          <ul role="group" className="flex flex-col gap-0.5">
            {node.children.map((c) => (
              <TreeNode key={c.path} node={c} depth={depth + 1} {...p} />
            ))}
          </ul>
        )}
      </li>
    )
  }
  const bad = p.errors.has(node.path)
  return (
    <li role="treeitem" aria-selected={p.selected === node.path} aria-label={node.name}>
      <div className="ed-row group" data-selected={p.selected === node.path ? 'true' : undefined} style={{ paddingLeft: 4 + depth * 14 + 18 }} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        <button type="button" title={node.path} className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => p.onSelect(node.path)}>
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="truncate">{node.name}</span>
          {p.dirty.has(node.path) && <span role="img" aria-label="Unsaved changes" title="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />}
          {p.autoloads.has(node.path) && <span className="ed-badge" title="Autoload: lives for the whole game">auto</span>}
          {isScriptTestId(node.path) && <span className="ed-badge" title="A test of the scripts (npm run scripts:test)">test</span>}
          {bad && <AlertTriangle className="h-3 w-3 shrink-0 text-destructive" aria-label="This script does not load" />}
        </button>
        <span className={cn('flex shrink-0 items-center gap-0.5', !hover && 'opacity-0 group-focus-within:opacity-100')}>
          <RowButton title={`Rename or move ${node.name}`} onClick={() => p.onRename(node)}><Pencil className="h-3 w-3" /></RowButton>
          <RowButton title={`Delete ${node.name}`} danger onClick={() => p.onDelete(node)}><Trash2 className="h-3 w-3" /></RowButton>
        </span>
      </div>
    </li>
  )
}
