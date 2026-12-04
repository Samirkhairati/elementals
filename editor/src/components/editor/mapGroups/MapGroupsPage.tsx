// The Map Groups view (docs/maps.md "Map groups and connections"): lay maps out side by side so the game walks from one into
// the next without a warp. On the left the groups (project/map-groups.json) with their maps, and the levels in no group;
// on the right the shown group's layout (MapGroupCanvas). A map is in at most one group: its group and place are its own
// `level.group`, written through the scene library (lib/mapGroupsProject.ts). Ctrl/Cmd+Z undoes a move, add or remove.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { ExternalLink, FolderPlus, Grid2x2, Maximize, Pencil, Plus, Trash2 } from 'lucide-react'
import type { MapGroupRef, PlacedMap } from '../../../../../shared/mapGroups'
import type { TilesetData } from '@/types/editor'
import { Badge, EdButton, InfoTip } from '@/components/editor/ui/controls'
import { Tree, TreeFolder, TreeItem, TreeRowButton } from '@/components/editor/ui/tree'
import { RenameInput } from '@/components/editor/ui/RenameInput'
import { InlineConfirm } from '@/components/editor/ui/InlineConfirm'
import { useSceneLibrary } from '@/lib/sceneLibrary'
import { addMapGroup, adoptMapGroup, deleteMapGroup, renameMapGroup, setLevelGroups, useMapGroups } from '@/lib/mapGroupsProject'
import { freeSpot, groupsView, levelsOf, overlappingIds, placedOf, snapMove, type LevelBox } from '@/lib/mapGroupLayout'
import { requestOpenScene } from '@/lib/openSceneRequest'
import { useViewActive, useViewActiveRef } from '@/lib/viewActive'
import { useTilesetImages } from '@/hooks/editor/useTilesetImages'
import { useSpriteAssets } from '@/hooks/useSpriteAssets'
import { graphicAssets } from '@/lib/graphicAssets'
import { LEVEL_DRAG_TYPE, MapGroupCanvas } from './MapGroupCanvas'

/** One level's group before and after a change (undefined = in none). */
interface Change {
  id: string
  before?: MapGroupRef
  after?: MapGroupRef
}

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

export function MapGroupsPage() {
  const lib = useSceneLibrary()
  const project = useMapGroups()
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as { group?: string }
  const shown = useViewActive()
  const activeRef = useViewActiveRef()

  const levels = useMemo(() => levelsOf(lib.entries), [lib.entries])
  const placed = useMemo(() => placedOf(levels), [levels])
  const groups = useMemo(() => groupsView(project.file.groups, levels), [project.file.groups, levels])
  const ungrouped = useMemo(() => levels.filter((l) => !l.group), [levels])
  const groupId = groups.some((g) => g.id === search.group) ? search.group! : groups[0]?.id
  const group = groups.find((g) => g.id === groupId)

  const [selected, setSelected] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [fitCount, setFitCount] = useState(0)

  // Pictures: the tilesets (read when the view is shown) and the sprites, for the thumbnails.
  const [tilesets, setTilesets] = useState<TilesetData[]>([])
  useEffect(() => {
    if (!shown) return
    let live = true
    void window.electronAPI?.getTilesets?.().then((r) => live && r?.success && setTilesets(r.tilesets ?? []))
    return () => {
      live = false
    }
  }, [shown])
  const images = useTilesetImages(tilesets)
  const sprites = useSpriteAssets()
  const assets = useMemo(() => ({ ...sprites.assets, ...graphicAssets(sprites.graphics, sprites.images) }), [sprites.assets, sprites.graphics, sprites.images])

  const showGroup = useCallback((id: string) => void navigate({ to: '/map-groups', search: { group: id } as never, replace: true }), [navigate])

  // ── changes, with undo ──
  const undo = useRef<Change[][]>([])
  const redo = useRef<Change[][]>([])
  const commit = useCallback((changes: Change[]) => {
    if (changes.length === 0) return
    setLevelGroups(changes.map((c) => ({ id: c.id, group: c.after })))
    undo.current.push(changes)
    redo.current = []
  }, [])
  const step = useCallback((back: boolean) => {
    const changes = (back ? undo.current : redo.current).pop()
    if (!changes) return
    setLevelGroups(changes.map((c) => ({ id: c.id, group: back ? c.before : c.after })))
    ;(back ? redo.current : undo.current).push(changes)
  }, [])
  const levelOf = useCallback((id: string): LevelBox | undefined => levels.find((l) => l.id === id), [levels])
  const moveTo = useCallback(
    (id: string, gid: string, x: number, y: number) => {
      const l = levelOf(id)
      if (l) commit([{ id, before: l.group, after: { id: gid, x, y } }])
    },
    [levelOf, commit],
  )
  const removeFromGroup = useCallback(
    (id: string) => {
      const l = levelOf(id)
      if (l?.group) commit([{ id, before: l.group }])
      if (selected === id) setSelected(null)
    },
    [levelOf, commit, selected],
  )
  /** Puts a level into the shown group: at (x, y) snapped onto its neighbours, or right of what is there. */
  const addToGroup = (id: string, at?: { x: number; y: number }) => {
    const l = levelOf(id)
    if (!l || !groupId) return
    const others = placed.filter((m) => m.map !== id)
    const me: PlacedMap = { map: id, group: groupId, x: 0, y: 0, width: l.width, height: l.height }
    const spot = at ? snapMove(me, at.x, at.y, others) : freeSpot(others, groupId)
    moveTo(id, groupId, spot.x, spot.y)
    setSelected(id)
  }
  const openMap = (id: string) => {
    requestOpenScene(id)
    void navigate({ to: '/editor' })
  }

  // ── keys: undo / redo, Delete removes the picked map from its group, arrows nudge it ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!activeRef.current || isTyping(e.target)) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        step(!e.shiftKey)
        return
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        step(false)
        return
      }
      const l = selected ? levelOf(selected) : undefined
      if (!l?.group) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        removeFromGroup(l.id)
        return
      }
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (d) {
        e.preventDefault()
        moveTo(l.id, l.group.id, l.group.x + d[0], l.group.y + d[1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeRef, selected, levelOf, moveTo, removeFromGroup, step])

  const newGroup = () => {
    const taken = new Set(project.file.groups.map((g) => g.name))
    let name = 'New group'
    for (let n = 2; taken.has(name); n++) name = `New group ${n}`
    const id = addMapGroup(name)
    showGroup(id)
    setRenaming(id)
  }

  const overlaps = group ? overlappingIds(placed, group.id) : new Set<string>()
  const pickedLevel = selected ? levelOf(selected) : undefined
  const levelRow = (l: LevelBox, depth: number) => (
    <TreeItem
      key={l.id}
      name={l.name}
      depth={depth}
      sub={l.id}
      selected={selected === l.id}
      icon={<Grid2x2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
      trailing={<span className="ed-mono text-[10px] text-muted-foreground">{`${l.width}×${l.height}`}</span>}
      badges={l.group && overlaps.has(l.id) ? <Badge tone="warn" title="It overlaps another map of the group">overlap</Badge> : undefined}
      onClick={() => {
        if (l.group) showGroup(l.group.id)
        setSelected(l.id)
      }}
      onDoubleClick={() => openMap(l.id)}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(LEVEL_DRAG_TYPE, l.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      actions={
        <>
          {!l.group && groupId && (
            <TreeRowButton title={`Add to ${group?.name ?? groupId}`} onClick={() => addToGroup(l.id)}>
              <Plus />
            </TreeRowButton>
          )}
          <TreeRowButton title="Open map" onClick={() => openMap(l.id)}>
            <ExternalLink />
          </TreeRowButton>
        </>
      }
    />
  )

  return (
    <div className="flex h-full min-h-0" data-testid="map-groups-page">
      <div className="flex w-72 shrink-0 flex-col border-r border-sidebar-border" data-testid="list-pane">
        <div className="flex shrink-0 items-center gap-1 border-b border-border p-2">
          <EdButton size="sm" onClick={newGroup}>
            <FolderPlus />
            New group
          </EdButton>
          <InfoTip>
            A map group is a set of maps laid side by side: the game walks from one into the next where their edges touch, with no warp or fade. A map is in one
            group at most. Drag a map in from Not in a group (or use +), drag it into place on the right, right-click it to open it or take it out. Where two maps
            touch a green bar shows the way across; a red frame is a map lying over another. Ctrl/Cmd+Z undoes; Delete takes the picked map out; the arrow keys
            nudge it by a tile.
          </InfoTip>
        </div>
        {(project.error || lib.error) && (
          <p role="alert" className="px-2 pt-2 text-destructive">
            {project.error ?? lib.error}
          </p>
        )}
        {confirmDelete && (
          <div className="p-2">
            <InlineConfirm
              label={`Delete the group ${confirmDelete}?`}
              confirmLabel="Delete group"
              onConfirm={() => {
                deleteMapGroup(confirmDelete, groups.find((g) => g.id === confirmDelete)?.maps.map((m) => m.id) ?? [])
                setConfirmDelete(null)
              }}
              onCancel={() => setConfirmDelete(null)}
            >
              Delete the group <b>{groups.find((g) => g.id === confirmDelete)?.name}</b>? Its maps leave it (the maps themselves stay).
            </InlineConfirm>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {!lib.loaded && <p className="ed-hint p-1">Loading…</p>}
          {lib.loaded && groups.length === 0 && <p className="ed-hint p-1">No map groups yet.</p>}
          <Tree label="Map groups">
            {groups.map((g) => (
              <TreeFolder
                key={g.id}
                label={g.name}
                name={
                  renaming === g.id ? (
                    <RenameInput initial={g.name} label="Group name" onRename={(name) => renameMapGroup(g.id, name)} onClose={() => setRenaming(null)} />
                  ) : (
                    g.name
                  )
                }
                depth={0}
                open={!closed.has(g.id)}
                current={g.id === groupId}
                count={g.maps.length}
                icon={<Grid2x2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                onToggle={() => {
                  if (g.id !== groupId) return showGroup(g.id)
                  setClosed((s) => {
                    const next = new Set(s)
                    if (next.has(g.id)) next.delete(g.id)
                    else next.add(g.id)
                    return next
                  })
                }}
                badges={!g.known ? <Badge tone="warn" title="A map names this group, but project/map-groups.json does not list it">not listed</Badge> : undefined}
                actions={
                  g.known ? (
                    <>
                      <TreeRowButton title="Rename" onClick={() => setRenaming(g.id)}>
                        <Pencil />
                      </TreeRowButton>
                      <TreeRowButton title="Delete group" danger onClick={() => setConfirmDelete(g.id)}>
                        <Trash2 />
                      </TreeRowButton>
                    </>
                  ) : (
                    <TreeRowButton title="List it in map-groups.json" onClick={() => adoptMapGroup(g.id)}>
                      <Plus />
                    </TreeRowButton>
                  )
                }
                empty="No maps: drag one in."
              >
                {g.maps.map((l) => levelRow(l, 1))}
              </TreeFolder>
            ))}
            <TreeFolder
              label="Not in a group"
              name="Not in a group"
              depth={0}
              open={!closed.has('')}
              count={ungrouped.length}
              onToggle={() =>
                setClosed((s) => {
                  const next = new Set(s)
                  if (next.has('')) next.delete('')
                  else next.add('')
                  return next
                })
              }
              empty="Every level is in a group."
            >
              {ungrouped.map((l) => levelRow(l, 1))}
            </TreeFolder>
          </Tree>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
          <Grid2x2 className="h-4 w-4 text-amber-400" />
          <span className="font-medium">{group ? group.name : 'No group'}</span>
          {group && <span className="text-[11px] text-muted-foreground">{`${group.maps.length} map${group.maps.length === 1 ? '' : 's'}`}</span>}
          {overlaps.size > 0 && (
            <span role="alert" className="text-[11px] text-red-400">
              {`${overlaps.size} maps overlap`}
            </span>
          )}
          <div className="ml-auto flex items-center gap-1">
            {pickedLevel?.group && (
              <span className="ed-mono text-[10px] text-muted-foreground">{`${pickedLevel.name} at (${pickedLevel.group.x}, ${pickedLevel.group.y})`}</span>
            )}
            {pickedLevel && (
              <EdButton size="sm" onClick={() => openMap(pickedLevel.id)}>
                <ExternalLink />
                Open map
              </EdButton>
            )}
            <EdButton size="sm" onClick={() => setFitCount((n) => n + 1)} title="Show the whole group" disabled={!group}>
              <Maximize />
              Fit
            </EdButton>
          </div>
        </div>
        {group ? (
          <MapGroupCanvas
            group={group.id}
            placed={placed}
            entries={lib.entries}
            selected={selected}
            images={images}
            assets={assets}
            onSelect={setSelected}
            onMove={(id, x, y) => moveTo(id, group.id, x, y)}
            onDropLevel={(id, x, y) => addToGroup(id, { x, y })}
            onOpen={openMap}
            onRemove={removeFromGroup}
            fitKey={`${group.id}|${fitCount}|${lib.loaded}`}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <EdButton onClick={newGroup}>
              <FolderPlus />
              New group
            </EdButton>
          </div>
        )}
      </div>
    </div>
  )
}
