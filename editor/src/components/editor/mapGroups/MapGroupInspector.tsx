// The right side of the Map Groups view: what is picked on the canvas. A map: where it is (Column / Row, typed), its group,
// its game id and the maps it connects to (a click picks one); several maps: move them to another group or out; nothing:
// the shown group (its name, size, how many connections, maps that connect to nothing).

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ExternalLink, Grid2x2, Map as MapIcon, Minus, Play } from 'lucide-react'
import { connectionsOf, type MapSide, type PlacedMap } from '../../../../../shared/mapGroups'
import { mapSceneMapId } from '../../../../../shared/mapScene'
import { Badge, Card, EdButton, Field, NumberField, ReadoutField, TextField } from '@/components/editor/ui/controls'
import { Select } from '@/components/editor/ui/fields'
import { connectionBars, groupBounds, groupParts, isolatedIds, type GroupView, type LevelBox } from '@/lib/mapGroupLayout'
import { KeepScroll } from '../ui/KeepScroll'

const SIDE_ICON: Record<MapSide, React.ComponentType<{ className?: string }>> = { up: ArrowUp, down: ArrowDown, left: ArrowLeft, right: ArrowRight }
const SIDE_LABEL: Record<MapSide, string> = { up: 'top', down: 'bottom', left: 'left', right: 'right' }

export interface MapGroupInspectorProps {
  group: GroupView | undefined
  groups: readonly GroupView[]
  placed: readonly PlacedMap[]
  /** The picked levels (the canvas's pick, in list order). */
  picked: readonly LevelBox[]
  nameOf: (id: string) => string
  onRenameGroup: (name: string) => void
  onPlace: (id: string, x: number, y: number) => void
  /** Into another group ('' = out of every group). */
  onMoveToGroup: (ids: string[], group: string) => void
  onPick: (id: string) => void
  onOpen: (id: string) => void
  onPlay: (id: string) => void
  onRemove: (ids: string[]) => void
}

export function MapGroupInspector(props: MapGroupInspectorProps) {
  const { picked } = props
  return (
    <div className="flex w-64 shrink-0 flex-col gap-2 overflow-y-auto overscroll-contain border-l border-sidebar-border p-2" data-testid="map-group-inspector">
      <KeepScroll />
      {picked.length === 1 ? <MapCard {...props} level={picked[0]} /> : picked.length > 1 ? <ManyCard {...props} /> : <GroupCard {...props} />}
    </div>
  )
}

function groupOptions(groups: readonly GroupView[]) {
  return [{ value: '', label: 'None' }, ...groups.map((g) => ({ value: g.id, label: g.known ? g.name : `${g.id} (not listed)` }))]
}

function MapCard({ level, groups, placed, nameOf, onPlace, onMoveToGroup, onPick, onOpen, onPlay, onRemove }: MapGroupInspectorProps & { level: LevelBox }) {
  const at = level.group
  const links = at ? connectionsOf(placed.filter((m) => m.group === at.id), level.id) : []
  return (
    <>
      <Card
        title={level.name}
        icon={<MapIcon className="text-emerald-400" />}
        actions={
          <EdButton size="sm" aria-label="Open map" title="Open the map in the Map Editor" onClick={() => onOpen(level.id)}>
            <ExternalLink className="ed-icon" />
          </EdButton>
        }
        data-testid="picked-map-card"
      >
        <ReadoutField label="Scene">{level.id}</ReadoutField>
        <ReadoutField label="Game map" info="The id the game loads it by (?map=…), the last part of its scene id made file-safe.">
          {mapSceneMapId(level.id)}
        </ReadoutField>
        <ReadoutField label="Size">{`${level.width} × ${level.height} tiles`}</ReadoutField>
        <Field label="Group" info="A map is in one group at most. Moved into another group it goes right of that group's maps.">
          <Select aria-label="Map group" value={at?.id ?? ''} options={groupOptions(groups)} onChange={(v) => onMoveToGroup([level.id], v)} />
        </Field>
        {at && (
          <Field label="Position" info="Where its top-left tile is in the group, in tiles. The arrow keys move a picked map by a tile, Shift + arrows by ten.">
            <div className="grid grid-cols-2 gap-1.5">
              <NumberField aria-label="Column" unit="x" value={at.x} onCommit={(x) => onPlace(level.id, x, at.y)} />
              <NumberField aria-label="Row" unit="y" value={at.y} onCommit={(y) => onPlace(level.id, at.x, y)} />
            </div>
          </Field>
        )}
        <div className="flex gap-1.5 pt-1">
          <EdButton size="sm" className="flex-1" onClick={() => onPlay(level.id)} title="Export the group's maps to the game and play from this one">
            <Play className="ed-icon" />
            Play from here
          </EdButton>
          {at && (
            <EdButton size="sm" onClick={() => onRemove([level.id])} title="Take it out of the group (Delete)">
              <Minus className="ed-icon" />
              Remove
            </EdButton>
          )}
        </div>
      </Card>
      {at && (
        <Card
          title="Connections"
          summary={`${links.length}`}
          info="Where this map's edges touch another map of the group: the player walks across there. Tiles are this map's columns (top, bottom) or rows (left, right)."
          data-testid="connections-card"
        >
          {links.length === 0 ? (
            <p className="text-ed-label text-amber-400">Connects to no other map: move it until an edge touches another map&apos;s edge.</p>
          ) : (
            <ul className="flex flex-col gap-0.5" aria-label="Connections">
              {links.map((c) => {
                const Icon = SIDE_ICON[c.side]
                return (
                  <li key={`${c.to}|${c.side}|${c.start}`}>
                    <button type="button" className="ed-row w-full gap-1.5 px-1.5 text-left" title={`Pick ${nameOf(c.to)}`} onClick={() => onPick(c.to)}>
                      <Icon className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span className="min-w-0 flex-1 truncate">{nameOf(c.to)}</span>
                      <span className="ed-mono shrink-0 text-[10px] text-muted-foreground">{`${SIDE_LABEL[c.side]} ${c.start}–${c.end - 1}`}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      )}
    </>
  )
}

function ManyCard({ picked, groups, onMoveToGroup, onRemove }: MapGroupInspectorProps) {
  const ids = picked.map((l) => l.id)
  const shared = picked.every((l) => l.group?.id === picked[0].group?.id) ? (picked[0].group?.id ?? '') : null
  return (
    <Card title={`${picked.length} maps`} icon={<MapIcon className="text-emerald-400" />} data-testid="picked-maps-card">
      <ul className="flex flex-col gap-0.5 pb-1 text-ed-body">
        {picked.map((l) => (
          <li key={l.id} className="flex items-center gap-1.5 truncate">
            <Grid2x2 className="h-3 w-3 shrink-0 text-emerald-400" />
            <span className="truncate">{l.name}</span>
          </li>
        ))}
      </ul>
      <Field label="Group">
        <Select
          aria-label="Map group"
          value={shared ?? '\0mixed'}
          options={[...(shared === null ? [{ value: '\0mixed', label: 'Several' }] : []), ...groupOptions(groups)]}
          onChange={(v) => v !== '\0mixed' && onMoveToGroup(ids, v)}
        />
      </Field>
      <div className="pt-1">
        <EdButton size="sm" className="w-full" onClick={() => onRemove(ids)} disabled={picked.every((l) => !l.group)} title="Take them out of their group (Delete)">
          <Minus className="ed-icon" />
          Remove from group
        </EdButton>
      </div>
    </Card>
  )
}

function GroupCard({ group, placed, nameOf, onRenameGroup, onPick, onPlay }: MapGroupInspectorProps) {
  if (!group) return <p className="p-1 text-ed-label text-muted-foreground">No group yet.</p>
  const bounds = groupBounds(placed, group.id)
  const bars = connectionBars(placed, group.id)
  const parts = groupParts(placed, group.id)
  const alone = [...isolatedIds(placed, group.id)]
  // the map nearest the group's origin (tile 0, 0), where a group usually starts
  const first = [...group.maps].sort((a, b) => Math.hypot(a.group?.x ?? 0, a.group?.y ?? 0) - Math.hypot(b.group?.x ?? 0, b.group?.y ?? 0))[0]
  return (
    <Card title="Group" icon={<Grid2x2 className="text-amber-400" />} data-testid="group-card">
      <Field label="Name">
        {group.known ? (
          <TextField aria-label="Group name" value={group.name} onCommit={(name) => name.trim() && onRenameGroup(name.trim())} />
        ) : (
          <span className="flex items-center gap-1.5 text-ed-body">
            {group.id}
            <Badge tone="warn" title="A map names this group, but project/map-groups.json does not list it">not listed</Badge>
          </span>
        )}
      </Field>
      <ReadoutField label="Id" info="What a level's group names (level.group.id) and the game's data/map-groups.json uses.">
        {group.id}
      </ReadoutField>
      <ReadoutField label="Maps">{group.maps.length}</ReadoutField>
      <ReadoutField label="Connections">{bars.length}</ReadoutField>
      {bounds && <ReadoutField label="Size">{`${bounds.width} × ${bounds.height} tiles`}</ReadoutField>}
      {parts > 1 && (
        <p className="pt-1 text-ed-label text-amber-400" role="status">
          {`The group falls into ${parts} parts: the player cannot walk from one to another.`}
        </p>
      )}
      {alone.length > 0 && (
        <div className="pt-1">
          <p className="text-ed-label text-amber-400">Connect to no other map:</p>
          <ul className="flex flex-col gap-0.5 pt-0.5">
            {alone.map((id) => (
              <li key={id}>
                <button type="button" className="ed-row w-full gap-1.5 px-1.5 text-left" onClick={() => onPick(id)}>
                  <Grid2x2 className="h-3 w-3 shrink-0 text-amber-400" />
                  <span className="truncate">{nameOf(id)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="pt-1">
        <EdButton size="sm" className="w-full" disabled={!first} onClick={() => first && onPlay(first.id)} title={first ? `Export the group's maps to the game and play from ${first.name}` : undefined}>
          <Play className="ed-icon" />
          Play the group
        </EdButton>
      </div>
    </Card>
  )
}
