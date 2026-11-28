// The prefab list of a menu (Scene panel › Add Child Node › Prefab, the canvas' Node › Prefab): a search field on top,
// then the prefab folders as sub-menus and the top-level prefabs; while searching, the matching prefabs of every folder in
// one list with their folder beside them. Works with the context-menu and the dropdown-menu parts alike.

import { useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { Folder, Search } from 'lucide-react'
import { prefabTree, searchPrefabs, type NodePrefab, type PrefabFolder } from '../../../../../shared/prefabs'
import { usePluginProject } from '@/plugins/pluginProject'
import { NamedIcon } from './icons'

interface ItemProps {
  children?: ReactNode
  className?: string
  title?: string
  disabled?: boolean
  onClick?: () => void
  'data-testid'?: string
}

/** The menu parts to build with (ContextMenu* or DropdownMenu*). */
export interface PrefabMenuParts {
  Item: ComponentType<ItemProps>
  Sub: ComponentType<{ children?: ReactNode }>
  SubTrigger: ComponentType<{ children?: ReactNode; 'data-testid'?: string }>
  SubContent: ComponentType<{ children?: ReactNode; className?: string }>
  Separator: ComponentType<object>
}

const countIn = (f: PrefabFolder): number => f.prefabs.length + f.folders.reduce((n, sub) => n + countIn(sub), 0)

function FolderItems({ folder, parts, onPick }: { folder: PrefabFolder; parts: PrefabMenuParts; onPick: (p: NodePrefab) => void }) {
  const { Item, Sub, SubTrigger, SubContent } = parts
  return (
    <>
      {folder.folders.map((sub) => (
        <Sub key={sub.path}>
          <SubTrigger data-testid={`prefab-folder-${sub.path}`}>
            <Folder className="text-amber-300/80" />
            <span className="flex-1">{sub.name}</span>
            <span className="ml-3 text-[10px] text-muted-foreground">{countIn(sub)}</span>
          </SubTrigger>
          <SubContent className="max-h-[60vh] overflow-y-auto">
            <FolderItems folder={sub} parts={parts} onPick={onPick} />
          </SubContent>
        </Sub>
      ))}
      {folder.prefabs.map((prefab) => (
        <Item key={prefab.id} onClick={() => onPick(prefab)} title={prefab.description ?? 'Click the map where its anchor goes'} data-testid={`prefab-${prefab.id}`}>
          <NamedIcon name={prefab.icon ?? 'package'} className="text-muted-foreground" />
          {prefab.name}
        </Item>
      ))}
    </>
  )
}

export function PrefabMenuItems({ prefabs: all, parts, onPick, footer }: { prefabs: readonly NodePrefab[]; parts: PrefabMenuParts; onPick: (p: NodePrefab) => void; footer?: ReactNode }) {
  const { Item, Separator } = parts
  const [query, setQuery] = useState('')
  // A plugin's built-in scenes (the Trainer of Creatures) are offered while the plugin is on.
  const enabled = usePluginProject().project.enabled
  const prefabs = useMemo(() => all.filter((p) => !p.plugin || enabled.includes(p.plugin)), [all, enabled])
  const tree = useMemo(() => prefabTree(prefabs), [prefabs])
  const hits = query.trim() ? searchPrefabs(prefabs, query) : null
  return (
    <>
      {prefabs.length > 0 && (
        <div className="flex items-center gap-1.5 px-2 pb-1 pt-0.5">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            type="search"
            className="ed-input h-6 min-w-0 flex-1"
            placeholder="Search scenes…"
            aria-label="Search scenes"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
            // Typing is for the field, not the menu's type-to-select; arrows and Esc still move in or close the menu.
            onKeyDown={(e) => {
              if (!['ArrowDown', 'ArrowUp', 'Escape', 'Tab'].includes(e.key)) e.stopPropagation()
            }}
          />
        </div>
      )}
      {hits ? (
        <div className="max-h-[50vh] overflow-y-auto">
          {hits.map((prefab) => (
            <Item key={prefab.id} onClick={() => onPick(prefab)} title={prefab.description ?? 'Click the map where its anchor goes'} data-testid={`prefab-${prefab.id}`}>
              <NamedIcon name={prefab.icon ?? 'package'} className="text-muted-foreground" />
              <span className="flex-1">{prefab.name}</span>
              {prefab.folder && <span className="ml-3 text-[10px] text-muted-foreground">{prefab.folder}</span>}
            </Item>
          ))}
          {hits.length === 0 && <Item disabled>No prefab matches</Item>}
        </div>
      ) : (
        <FolderItems folder={tree} parts={parts} onPick={onPick} />
      )}
      {prefabs.length === 0 && <Item disabled>No scenes yet</Item>}
      {footer && (
        <>
          <Separator />
          {footer}
        </>
      )}
    </>
  )
}
