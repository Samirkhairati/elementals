// The one "Used by" list of the Database (tilesets, graphics, sprites): a tree with the maps and scenes as folders and the
// layers and entities in them as rows; a click opens the map in the Map Editor, or the sprite.

import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { CircleCheck, ExternalLink, PersonStanding, Settings, Zap } from 'lucide-react'
import type { Reference } from '../../../../../shared/engine/references'
import { requestOpenScene } from '@/lib/openSceneRequest'
import { referenceRows, referenceSummary, searchReferenceRows, type ReferenceRow } from '@/lib/referenceRows'
import { sceneEntry } from '@/lib/sceneLibrary'
import { Badge } from '../ui/controls'
import { NamedIcon } from '../ui/icons'
import { SearchField } from '../ui/SearchField'
import { Tree, TreeFolder, TreeItem, TreeRowButton } from '../ui/tree'
import { NodeTypeIcon } from '../panels/SceneTree'
import { DetailSection } from './parts'

interface Props {
  title?: string
  refs: readonly Reference[]
  /** What to say when there are none. */
  empty: string
  /** Beside the title (a filter). */
  actions?: React.ReactNode
}

/** More rows than this get a search field. */
const SEARCH_FROM = 12

const ICON = 'h-3.5 w-3.5 shrink-0'
const rowIcon = (kind: ReferenceRow['kind']) =>
  kind === 'sprite' ? <PersonStanding className={`${ICON} text-muted-foreground`} /> : kind === 'settings' ? <Settings className={`${ICON} text-muted-foreground`} /> : kind === 'commonEvent' ? <Zap className={`${ICON} text-amber-400`} /> : kind === 'builtin' ? <NamedIcon name="package" className={`${ICON} text-violet-400`} /> : <NodeTypeIcon type={kind === 'tiles' ? 'tile' : kind === 'pictures' ? 'picture' : 'entity'} className={ICON} />

export function ReferencesSection({ title = 'Used by', refs, empty, actions }: Props) {
  const navigate = useNavigate()
  const all = useMemo(() => referenceRows(refs), [refs])
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const shown = useMemo(() => searchReferenceRows(all, query), [all, query])
  const rows = all.groups.reduce((n, g) => n + g.rows.length, 0) + all.others.length

  const openMap = (file: string) => {
    if (sceneEntry(file)) requestOpenScene(file)
    void navigate({ to: '/editor' })
  }
  const openSprite = (id: string) => void navigate({ to: '/database', search: { table: 'characters', id } as never })
  const toggle = (file: string) =>
    setClosed((cur) => {
      const next = new Set(cur)
      if (!next.delete(file)) next.add(file)
      return next
    })

  const row = (r: ReferenceRow, depth: number, flat: boolean) => {
    const [open, where] =
      r.id === undefined ? [] :
      r.kind === 'sprite' ? [() => openSprite(r.id!), 'the sprite'] :
      r.kind === 'settings' ? [() => void navigate({ to: '/game-settings' }), 'the game settings'] :
      r.kind === 'commonEvent' ? [() => void navigate({ to: '/database', search: { table: 'flags' } as never }), 'the common events'] :
      [() => openMap(r.id!), 'in the Map Editor']
    return (
      <TreeItem
        key={r.key}
        depth={depth}
        flat={flat}
        icon={rowIcon(r.kind)}
        name={r.name}
        badges={
          <>
            {r.count > 1 && <Badge title={`${r.count} times`}>×{r.count}</Badge>}
            {r.kind === 'builtin' && <Badge title="A scene that comes with the editor, defined in code">built in</Badge>}
          </>
        }
        trailing={r.detail ? <span className="max-w-64 truncate text-ed-label text-muted-foreground">{r.detail}</span> : undefined}
        title={r.kind === 'builtin' ? `${r.name}: comes with the editor` : `${r.name}${r.detail ? ` › ${r.detail}` : ''}: open ${where}`}
        onClick={() => open?.()}
      />
    )
  }

  return (
    <DetailSection title={title} count={refs.length} actions={actions} data-testid="references">
      {rows === 0 ? (
        <p className="ed-hint flex items-center gap-1.5"><CircleCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />{empty}</p>
      ) : (
        <>
          <span className="ed-hint" data-testid="references-summary">{referenceSummary(all)}</span>
          {rows > SEARCH_FROM && <SearchField label={`Search ${title.toLowerCase()}`} placeholder="Search maps and layers…" value={query} onChange={setQuery} />}
          <Tree label={title}>
            {shown.groups.map((g) => (
              <TreeFolder
                key={g.file}
                depth={0}
                name={g.name}
                title={g.file}
                count={g.rows.length}
                icon={<NamedIcon name={g.kind === 'map' ? 'map' : 'package'} className={`${ICON} ${g.kind === 'map' ? 'text-emerald-400' : 'text-violet-400'}`} />}
                open={!closed.has(g.file) || query.trim() !== ''}
                onToggle={() => toggle(g.file)}
                actions={<TreeRowButton title={`Open ${g.name} in the Map Editor`} onClick={() => openMap(g.file)}><ExternalLink /></TreeRowButton>}
              >
                {g.rows.map((r) => row(r, 1, false))}
              </TreeFolder>
            ))}
            {shown.others.map((r) => row(r, 0, all.groups.length === 0))}
          </Tree>
          {shown.groups.length + shown.others.length === 0 && <p className="ed-hint">Nothing matches.</p>}
        </>
      )}
    </DetailSection>
  )
}
