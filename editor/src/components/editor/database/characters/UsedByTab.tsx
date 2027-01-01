import { Select } from '../../ui/fields'
import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Image } from 'lucide-react'
import { Tree, TreeItem } from '../../ui/tree'
import { DetailSection } from '../parts'
import { ReferencesSection } from '../ReferencesSection'
import type { DatabaseData } from '../useDatabaseData'
import type { Reference } from '../../../../../../shared/engine/references'

/** Every map, entity, event and prefab that refers to a character (grouped), with a filter by animation and the graphics it uses. */
export function UsedByTab({ data, id }: { data: DatabaseData; id: string }) {
  const [clip, setClip] = useState('')
  const def = data.sprites.characters[id]?.def
  const refs = useMemo<Reference[]>(() => data.refs.of(clip ? { table: 'character', id, clip } : { table: 'character', id }).filter((r) => r.where !== 'binding'), [data.refs, id, clip])
  const clipCounts = data.refs.clipCounts(id)
  const navigate = useNavigate()
  const sheets = Object.entries(def?.sheets ?? {})
  return (
    <div className="flex max-w-2xl flex-col gap-5" data-testid="used-by-tab">
      <ReferencesSection
        refs={refs}
        empty={clip ? `No map or event plays “${clip}”.` : 'Nothing uses this sprite yet.'}
        actions={
          <label className="ed-hint flex items-center gap-2">
            Animation
            <Select aria-label="Filter by animation" className="w-auto min-w-[120px]" value={clip} options={[{ value: '', label: 'all' }, ...Object.keys(def?.clips ?? {}).map((c) => ({ value: c, label: `${c} · ${clipCounts[c] ?? 0}` }))]} onChange={setClip} />
          </label>
        }
      />
      <DetailSection title="Uses" count={sheets.length}>
        <Tree label="Uses">
          {sheets.map(([key, sheet]) => (
            <TreeItem
              key={key}
              flat
              depth={0}
              icon={<Image className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
              name={sheet.image}
              trailing={<span className="text-ed-label text-muted-foreground">sheet {key}</span>}
              title={`${sheet.image}: open the picture`}
              onClick={() => void navigate({ to: '/database', search: { table: 'graphics', id: sheet.image } as never })}
            />
          ))}
        </Tree>
      </DetailSection>
    </div>
  )
}
