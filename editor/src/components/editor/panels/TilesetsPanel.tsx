import { LayoutGrid, XSquare } from 'lucide-react'
import { Tree, TreeFolder, TreeItem } from '../ui/tree'
import { TilesetData } from '@/types/editor'

interface TilesetsPanelProps {
  tilesets: TilesetData[]
  folders: string[]
  activeTileset: TilesetData | null
  setActiveTileset: (t: TilesetData) => void
  expandedFolders: Set<string>
  toggleFolder: (folder: string) => void
  activeLayerType?: string | null
}

/**
 * Browse and choose: the tileset tree of the project. Importing, renaming, moving
 * into folders and deleting all happen in Database › Tilesets, which also rewrites the maps.
 */
export function TilesetsPanel({
  tilesets,
  folders,
  activeTileset,
  setActiveTileset,
  expandedFolders,
  toggleFolder,
  activeLayerType,
}: TilesetsPanelProps) {
  // The one tree look (ui/tree.tsx): folders with their icon and count, tilesets under them.
  const renderTree = (currentPath: string | null, depth: number = 0): React.ReactNode[] => {
    const childrenFolders = folders.filter(f => {
      if (currentPath === null) return !f.includes('/')
      return f.startsWith(currentPath + '/') && f.substring(currentPath.length + 1).indexOf('/') === -1
    })
    const childrenTilesets = tilesets.filter(t => t.folderPath === currentPath)
    const flat = currentPath === null && folders.length === 0
    return [
      ...childrenFolders.map(folder => {
        const inside = renderTree(folder, depth + 1)
        return (
          <TreeFolder key={folder} name={folder.split('/').pop() || folder} label={folder} title={folder} depth={depth} open={expandedFolders.has(folder)} onToggle={() => toggleFolder(folder)} count={inside.length}>
            {inside}
          </TreeFolder>
        )
      }),
      ...childrenTilesets.map(t => (
        <TreeItem
          key={t.fileName}
          flat={flat}
          depth={depth}
          title={t.name}
          name={t.name}
          icon={<LayoutGrid className="h-3.5 w-3.5 shrink-0 text-sky-400" />}
          selected={activeTileset?.fileName === t.fileName}
          onClick={() => setActiveTileset(t)}
        />
      )),
    ]
  }

  if (activeLayerType === 'group') {
    return (
      <div className="ed-empty">
        <p>Node: no tiles to paint</p>
        <p>Add a TileMap child to paint, or a Sprite (Add Child Node › Sprite in the Scene panel).</p>
      </div>
    )
  }

  if (activeLayerType === 'collision') {
    return (
      <div className="ed-empty">
        <XSquare className="mb-1 h-6 w-6 text-red-500/50" />
        <p className="text-red-400">Collision Layer</p>
        <p className="ed-hint">Select a tile layer to view tilesets.</p>
      </div>
    )
  }

  if (folders.length === 0 && tilesets.length === 0) {
    return (
      <div className="ed-empty">
        <p>No tilesets yet.</p>
        <p className="ed-hint">Import your first tileset in Database › Tilesets.</p>
      </div>
    )
  }

  return <Tree label="Tilesets">{renderTree(null)}</Tree>
}
