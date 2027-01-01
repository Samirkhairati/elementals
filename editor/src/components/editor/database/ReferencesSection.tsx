// The one "Used by" list of the Database (tilesets, graphics, sprites, sounds, speakers, dialogues): a tree with the maps and scenes as folders and the
// layers and entities in them as rows; a click opens the map in the Map Editor, or the sprite.

import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { CircleCheck, ExternalLink, MessageSquareText, PersonStanding, Settings, UserRound, Zap } from 'lucide-react'
import type { Reference } from '../../../../../shared/engine/references'
import { requestOpenScene } from '@/lib/openSceneRequest'
import { referenceRows, referenceSummary, searchReferenceRows, textUseRows, type ReferenceRow, type ReferenceRows } from '@/lib/referenceRows'
import { sceneEntry } from '@/lib/sceneLibrary'
import type { TextUse } from '@/lib/textUses'
import { Badge } from '../ui/controls'
import { NamedIcon } from '../ui/icons'
import { SearchField } from '../ui/SearchField'
import { Tree, TreeFolder, TreeItem, TreeRowButton } from '../ui/tree'
import { NodeTypeIcon } from '../panels/SceneTree'
import { DetailSection } from './parts'

interface Props {
  title?: string
  /** What to say when there are none. */
  empty: string
  /** Beside the title (a filter). */
  actions?: React.ReactNode
}

/** More rows than this get a search field. */
const SEARCH_FROM = 12

const ICON = 'h-3.5 w-3.5 shrink-0'
const ROW_ICONS: Record<ReferenceRow['kind'], React.ReactNode> = {
  tiles: <NodeTypeIcon type="tile" className={ICON} />,
  pictures: <NodeTypeIcon type="picture" className={ICON} />,
  entity: <NodeTypeIcon type="entity" className={ICON} />,
  sprite: <PersonStanding className={`${ICON} text-muted-foreground`} />,
  speaker: <UserRound className={`${ICON} text-muted-foreground`} />,
  dialogue: <MessageSquareText className={`${ICON} text-muted-foreground`} />,
  settings: <Settings className={`${ICON} text-muted-foreground`} />,
  commonEvent: <Zap className={`${ICON} text-amber-400`} />,
  builtin: <NamedIcon name="package" className={`${ICON} text-violet-400`} />,
}

export function ReferencesSection({ refs, ...rest }: Props & { refs: readonly Reference[] }) {
  return <UsedBy {...rest} all={useMemo(() => referenceRows(refs), [refs])} count={refs.length} />
}

/** The same list for a dialogue or a speaker: the events and the dialogues it is in. */
export function TextUsesSection({ uses, ...rest }: Props & { uses: readonly TextUse[] }) {
  return <UsedBy {...rest} all={useMemo(() => textUseRows(uses, (id) => sceneEntry(id)?.file.level !== undefined), [uses])} count={uses.length} />
}

function UsedBy({ title = 'Used by', all, count, empty, actions }: Props & { all: ReferenceRows; count: number }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const shown = useMemo(() => searchReferenceRows(all, query), [all, query])
  const rows = all.groups.reduce((n, g) => n + g.rows.length, 0) + all.others.length

  const openMap = (file: string) => {
    if (sceneEntry(file)) requestOpenScene(file)
    void navigate({ to: '/editor' })
  }
  const openRecord = (table: string, id?: string) => void navigate({ to: '/database', search: { table, id } as never })
  const toggle = (file: string) =>
    setClosed((cur) => {
      const next = new Set(cur)
      if (!next.delete(file)) next.add(file)
      return next
    })

  const row = (r: ReferenceRow, depth: number, flat: boolean) => {
    const [open, where] =
      r.id === undefined ? [] :
      r.kind === 'sprite' ? [() => openRecord('characters', r.id), 'the sprite'] :
      r.kind === 'speaker' ? [() => openRecord('speakers', r.id), 'the speaker'] :
      r.kind === 'dialogue' ? [() => openRecord('dialogues', r.id), 'the dialogue'] :
      r.kind === 'settings' ? [() => void navigate({ to: '/game-settings' }), 'the game settings'] :
      r.kind === 'commonEvent' ? [() => openRecord('flags'), 'the common events'] :
      [() => openMap(r.id!), 'in the Map Editor']
    return (
      <TreeItem
        key={r.key}
        depth={depth}
        flat={flat}
        icon={ROW_ICONS[r.kind]}
        name={r.name}
        badges={
          <>
            {r.count > 1 && <Badge title={`${r.count} times`}>×{r.count}</Badge>}
            {r.kind === 'builtin' && <Badge title="A scene that comes with the editor, defined in code">built in</Badge>}
          </>
        }
        trailing={r.detail ? <span className="max-w-64 truncate text-ed-label text-muted-foreground">{r.detail}</span> : undefined}
        title={r.kind === 'builtin' ? `${r.name}: comes with the editor` : `${r.name}${r.detail ? ` › ${r.detail}` : ''}${where ? `: open ${where}` : ''}`}
        onClick={() => open?.()}
      />
    )
  }

  return (
    <DetailSection title={title} count={count} actions={actions} data-testid="references">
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
