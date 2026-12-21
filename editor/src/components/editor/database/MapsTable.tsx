import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import { Map as MapIcon } from 'lucide-react'
import { summarizeMap } from '@/lib/databaseModel'
import { requestOpenScene } from '@/lib/openSceneRequest'
import type { DatabaseData } from './useDatabaseData'
import type { TableProps } from './shared'
import { ChipList, DetailHeader, DetailPage, DetailSection, EmptyDetail } from './parts'
import { Tree, TreeItem } from '../ui/tree'

export function MapsBrowser({ data, query, selected, onSelect }: TableProps) {
  const q = query.trim().toLowerCase()
  const list = data.maps.filter((m) => !q || m.name.toLowerCase().includes(q))
  if (data.maps.length === 0) return <p className="ed-hint p-3">No maps yet.</p>
  if (list.length === 0) return <p className="ed-hint p-3">No maps match “{query}”.</p>
  return (
    <Tree label="Maps">
      {list.map((m) => (
        <TreeItem
          key={m.fileName}
          flat
          depth={0}
          selected={selected === m.fileName}
          icon={<MapIcon className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
          name={m.name || m.fileName}
          trailing={<span className="ed-mono text-ed-label text-muted-foreground">{m.width}×{m.height}</span>}
          onClick={() => onSelect(m.fileName)}
        />
      ))}
    </Tree>
  )
}

export function MapDetail({ data, id }: { data: DatabaseData; id: string }) {
  const map = data.maps.find((m) => m.fileName === id)
  const summary = useMemo(() => (map ? summarizeMap(map) : null), [map])
  if (!map || !summary) return <EmptyDetail>Pick a map on the left.</EmptyDetail>
  return (
    <DetailPage data-testid="map-detail">
      <DetailHeader
        title={summary.name}
        meta={
          <>
            <span>{summary.width}×{summary.height} tiles · {summary.layers} layers · {summary.entities} entities</span>
            <code>{map.fileName}</code>
          </>
        }
        actions={<Link to="/editor" className="ed-btn" data-size="sm" onClick={() => { if (map.scene) requestOpenScene(map.scene.id) }}>Open in Map Editor</Link>}
      />
      <DetailSection title="Tilesets" count={summary.tilesets.length}>
        <ChipList label="Tilesets" items={summary.tilesets} empty="No tiles painted yet." />
      </DetailSection>
      <DetailSection title="Sprites" count={summary.characters.length}>
        <ChipList label="Sprites" items={summary.characters} empty="No entity shows a sprite yet." />
      </DetailSection>
    </DetailPage>
  )
}
