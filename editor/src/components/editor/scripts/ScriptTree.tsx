// The scripts as a folder tree: folders closed until opened (the open ones are remembered), a dot on the scripts that are
// autoloads or fail to load, and a small menu per row (rename / move, delete; new script and new folder inside a folder).

import { isScriptTestId } from '../../../../../shared/script'
import { AlertTriangle, FileCode2, FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { Tree, TreeFolder, TreeItem, TreeRowButton } from '../ui/tree'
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
    <Tree label="Scripts">
      {props.root.children.map((n) => (
        <ScriptNode key={n.path} node={n} depth={0} {...props} />
      ))}
    </Tree>
  )
}

function ScriptNode({ node, depth, ...p }: ScriptTreeProps & { node: ScriptTreeNode; depth: number }) {
  if (node.kind === 'folder') {
    const pack = p.packs?.get(node.path)
    return (
      <TreeFolder
        name={node.name}
        depth={depth}
        open={p.forceOpen || p.open.has(node.path)}
        onToggle={() => p.onToggle(node.path)}
        count={node.children.length}
        badges={
          pack !== undefined && (
            <span className={cn('ed-badge', pack === false && 'opacity-60')} title={pack === false ? 'Script pack (off)' : 'Script pack'}>
              {pack === false ? 'pack off' : 'pack'}
            </span>
          )
        }
        actions={
          <>
            <TreeRowButton title={`New script in ${node.name}`} onClick={() => p.onNewScript(node.path)}><Plus /></TreeRowButton>
            <TreeRowButton title={`New folder in ${node.name}`} onClick={() => p.onNewFolder(node.path)}><FolderPlus /></TreeRowButton>
            <TreeRowButton title={`Rename or move ${node.name}`} onClick={() => p.onRename(node)}><Pencil /></TreeRowButton>
            <TreeRowButton title={`Delete ${node.name}`} danger onClick={() => p.onDelete(node)}><Trash2 /></TreeRowButton>
          </>
        }
      >
        {node.children.map((c) => (
          <ScriptNode key={c.path} node={c} depth={depth + 1} {...p} />
        ))}
      </TreeFolder>
    )
  }
  return (
    <TreeItem
      name={node.name}
      depth={depth}
      selected={p.selected === node.path}
      title={node.path}
      icon={<ScriptIcon />}
      onClick={() => p.onSelect(node.path)}
      badges={
        <>
          {p.dirty.has(node.path) && <span role="img" aria-label="Unsaved changes" title="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />}
          {p.autoloads.has(node.path) && <AutoBadge />}
          {isScriptTestId(node.path) && <span className="ed-badge" title="A test of the scripts (npm run scripts:test)">test</span>}
          {p.errors.has(node.path) && <AlertTriangle className="h-3 w-3 shrink-0 text-destructive" aria-label="This script does not load" />}
        </>
      }
      actions={
        <>
          <TreeRowButton title={`Rename or move ${node.name}`} onClick={() => p.onRename(node)}><Pencil /></TreeRowButton>
          <TreeRowButton title={`Delete ${node.name}`} danger onClick={() => p.onDelete(node)}><Trash2 /></TreeRowButton>
        </>
      }
    />
  )
}

/** The icon of a script row (the project's and the plugins'). */
export const ScriptIcon = () => <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />

/** The badge of a script that runs as an autoload. */
export const AutoBadge = ({ title = 'Autoload: lives for the whole game' }: { title?: string }) => <span className="ed-badge" title={title}>auto</span>
