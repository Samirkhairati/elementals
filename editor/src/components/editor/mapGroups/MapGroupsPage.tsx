// The Map Groups view (docs/maps.md "Map groups and connections"): lay maps out side by side so the game walks from one into
// the next without a warp. On the left the groups (project/map-groups.json) with their maps, and the levels in no group; in
// the middle the shown group's layout (MapGroupCanvas); on the right what is picked (MapGroupInspector). A map is in at most
// one group: its group and place are its own `level.group`, written through the scene library (lib/mapGroupsProject.ts).
// Ctrl/Cmd+Z undoes a move, add or remove.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useViewSearch } from '@/hooks/useViewSearch'
import { ExternalLink, FolderPlus, Grid2x2, Pencil, Plus, Redo2, Search, Trash2, Undo2, X } from 'lucide-react'
import type { MapGroupRef, PlacedMap } from '../../../../../shared/mapGroups'
import { mapSceneMapId } from '../../../../../shared/mapScene'
import type { TilesetData } from '@/types/editor'
import { Badge, EdButton, IconButton, InfoTip } from '@/components/editor/ui/controls'
import { Tree, TreeFolder, TreeItem, TreeRowButton } from '@/components/editor/ui/tree'
import { RenameInput } from '@/components/editor/ui/RenameInput'
import { InlineConfirm } from '@/components/editor/ui/InlineConfirm'
import { flushSceneLibrary, sceneEntry, useSceneLibrary } from '@/lib/sceneLibrary'
import { addMapGroup, adoptMapGroup, deleteMapGroup, flushMapGroups, renameMapGroup, setLevelGroups, useMapGroups } from '@/lib/mapGroupsProject'
import { freeSpot, groupsView, isolatedIds, levelsOf, overlappingIds, placedOf, snapMove, type LevelBox } from '@/lib/mapGroupLayout'
import { requestOpenScene } from '@/lib/openSceneRequest'
import { sceneAsMap } from '@/lib/sceneDocument'
import { exportMapToGame } from '@/hooks/useExportMap'
import { gameUrl } from '@/lib/playGame'
import { useViewActive, useViewActiveRef } from '@/lib/viewActive'
import { useTilesetImages } from '@/hooks/editor/useTilesetImages'
import { useSpriteAssets } from '@/hooks/useSpriteAssets'
import { graphicAssets } from '@/lib/graphicAssets'
import { cn } from '@/lib/utils'
import { LEVEL_DRAG_TYPE, MapGroupCanvas, setDraggedLevel, type PickMode } from './MapGroupCanvas'
import { MapGroupInspector } from './MapGroupInspector'
import { readTilesets } from '@/lib/autotiles'

/** One level's group before and after a change (undefined = in none). */
interface Change {
  id: string
  before?: MapGroupRef
  after?: MapGroupRef
}

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
const matches = (l: LevelBox, q: string) => !q || l.name.toLowerCase().includes(q) || l.id.toLowerCase().includes(q)

export function MapGroupsPage() {
  const lib = useSceneLibrary()
  const project = useMapGroups()
  const navigate = useNavigate()
  const search = useViewSearch<{ group?: string }>('/map-groups')
  const shown = useViewActive()
  const activeRef = useViewActiveRef()

  const levels = useMemo(() => levelsOf(lib.entries), [lib.entries])
  const placed = useMemo(() => placedOf(levels), [levels])
  const groups = useMemo(() => groupsView(project.file.groups, levels), [project.file.groups, levels])
  const ungrouped = useMemo(() => levels.filter((l) => !l.group), [levels])
  const groupId = groups.some((g) => g.id === search.group) ? search.group! : groups[0]?.id
  const group = groups.find((g) => g.id === groupId)

  const [selected, setSelected] = useState<readonly string[]>([])
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const [hovered, setHovered] = useState<string | null>(null)
  const [reveal, setReveal] = useState<{ id: string; n: number } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [query, setQuery] = useState('')
  const [dropOn, setDropOn] = useState<string | null>(null)
  const [fitCount, setFitCount] = useState(0)
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null)

  // Pictures: the tilesets (read when the view is shown) and the sprites, for the thumbnails.
  const [tilesets, setTilesets] = useState<TilesetData[]>([])
  useEffect(() => {
    if (!shown) return
    let live = true
    void window.electronAPI?.getTilesets?.().then((r) => live && r?.success && setTilesets(readTilesets(r.tilesets ?? [])))
    return () => {
      live = false
    }
  }, [shown])
  const images = useTilesetImages(tilesets)
  const sprites = useSpriteAssets()
  const assets = useMemo(() => ({ ...sprites.assets, ...graphicAssets(sprites.graphics, sprites.images) }), [sprites.assets, sprites.graphics, sprites.images])

  const showGroup = useCallback((id: string) => void navigate({ to: '/map-groups', search: { group: id } as never, replace: true }), [navigate])
  const levelOf = useCallback((id: string): LevelBox | undefined => levels.find((l) => l.id === id), [levels])
  const nameOf = useCallback((id: string) => levelOf(id)?.name ?? id, [levelOf])

  // ── changes, with undo ──
  const undo = useRef<Change[][]>([])
  const redo = useRef<Change[][]>([])
  const [history, setHistory] = useState({ undo: 0, redo: 0 })
  const syncHistory = () => setHistory({ undo: undo.current.length, redo: redo.current.length })
  const commit = useCallback((changes: Change[]) => {
    if (changes.length === 0) return
    setLevelGroups(changes.map((c) => ({ id: c.id, group: c.after })))
    undo.current.push(changes)
    redo.current = []
    syncHistory()
  }, [])
  const step = useCallback((back: boolean) => {
    const changes = (back ? undo.current : redo.current).pop()
    if (!changes) return
    setLevelGroups(changes.map((c) => ({ id: c.id, group: back ? c.before : c.after })))
    ;(back ? redo.current : undo.current).push(changes)
    syncHistory()
  }, [])

  const place = useCallback(
    (id: string, gid: string, x: number, y: number) => {
      const l = levelOf(id)
      if (l && (l.group?.id !== gid || l.group.x !== x || l.group.y !== y)) commit([{ id, before: l.group, after: { id: gid, x, y } }])
    },
    [levelOf, commit],
  )
  /** Moves the grouped ones of `ids` by (dx, dy) tiles, one undo step. */
  const moveBy = useCallback(
    (ids: readonly string[], dx: number, dy: number) => {
      commit(
        ids.flatMap((id) => {
          const l = levelOf(id)
          return l?.group ? [{ id, before: l.group, after: { ...l.group, x: l.group.x + dx, y: l.group.y + dy } }] : []
        }),
      )
    },
    [levelOf, commit],
  )
  const removeFromGroup = useCallback(
    (ids: readonly string[]) => {
      commit(
        ids.flatMap((id) => {
          const l = levelOf(id)
          return l?.group ? [{ id, before: l.group }] : []
        }),
      )
    },
    [levelOf, commit],
  )
  /** Into group `gid` ('' = out of every group), each right of what is there; the ones in it already stay. */
  const moveToGroup = useCallback(
    (ids: readonly string[], gid: string) => {
      if (!gid) return removeFromGroup(ids)
      let others: PlacedMap[] = placed.filter((m) => !ids.includes(m.map))
      const changes: Change[] = []
      for (const id of ids) {
        const l = levelOf(id)
        if (!l || l.group?.id === gid) continue
        const spot = freeSpot(others, gid)
        changes.push({ id, before: l.group, after: { id: gid, ...spot } })
        others = [...others, { map: id, group: gid, ...spot, width: l.width, height: l.height }]
      }
      commit(changes)
      if (changes.length > 0 && gid !== groupId) showGroup(gid)
    },
    [placed, levelOf, commit, removeFromGroup, groupId, showGroup],
  )
  /** Puts a level into the shown group: at (x, y), or right of what is there. */
  const addToGroup = (id: string, at?: { x: number; y: number }) => {
    const l = levelOf(id)
    if (!l || !groupId) return
    const others = placed.filter((m) => m.map !== id)
    const me: PlacedMap = { map: id, group: groupId, x: 0, y: 0, width: l.width, height: l.height }
    const spot = at ? snapMove(me, at.x, at.y, others) : freeSpot(others, groupId)
    place(id, groupId, spot.x, spot.y)
    setSelected([id])
  }
  const openMap = (id: string) => {
    requestOpenScene(id)
    void navigate({ to: '/editor' })
  }
  /** Exports the map's group (or the map alone) to the game and opens the game on the map. */
  const play = async (id: string) => {
    const gid = levelOf(id)?.group?.id
    const ids = gid ? placed.filter((m) => m.group === gid).map((m) => m.map) : [id]
    setNotice({ kind: 'info', text: `Exporting ${ids.length} map${ids.length === 1 ? '' : 's'} to the game…` })
    await flushSceneLibrary()
    await flushMapGroups()
    for (const mid of ids) {
      const entry = sceneEntry(mid)
      if (!entry || entry.source !== 'file') continue
      const res = await exportMapToGame(sceneAsMap(mid, entry.file), tilesets, null)
      if (!res.ok) return setNotice({ kind: 'error', text: `Play: ${nameOf(mid)} could not be exported. ${res.error}` })
    }
    setNotice(null)
    window.open(gameUrl({ map: mapSceneMapId(id) }), '_blank')
  }

  const pick = useCallback((ids: readonly string[], mode: PickMode) => {
    setSelected((old) => {
      if (mode === 'set') return [...ids]
      if (mode === 'add') return [...old, ...ids.filter((id) => !old.includes(id))]
      return [...old.filter((id) => !ids.includes(id)), ...ids.filter((id) => !old.includes(id))]
    })
  }, [])
  /** Picks a map (from the list or the inspector): shows its group and brings it into view. */
  const pickAndShow = (id: string, mode: PickMode = 'set') => {
    const l = levelOf(id)
    if (l?.group && l.group.id !== groupId) {
      showGroup(l.group.id)
      mode = 'set'
    }
    pick([id], mode)
    if (l?.group) setReveal((r) => ({ id, n: (r?.n ?? 0) + 1 }))
  }

  // ── keys: undo / redo, Delete takes the picked maps out of their group, arrows move them (Shift: ten tiles) ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!activeRef.current || isTyping(e.target)) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (mod && key === 'z') {
        e.preventDefault()
        step(!e.shiftKey)
        return
      }
      if (mod && key === 'y') {
        e.preventDefault()
        step(false)
        return
      }
      if (mod && key === 'a' && group) {
        e.preventDefault()
        setSelected(group.maps.map((l) => l.id))
        return
      }
      if (e.key === 'Escape' && selected.length > 0) {
        setSelected([])
        return
      }
      if (!mod && key === 'f' && !e.altKey) {
        setFitCount((n) => n + 1)
        return
      }
      const grouped = selected.filter((id) => levelOf(id)?.group)
      if (grouped.length === 0) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        removeFromGroup(grouped)
        return
      }
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (d) {
        e.preventDefault()
        const n = e.shiftKey ? 10 : 1
        moveBy(grouped, d[0] * n, d[1] * n)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeRef, selected, group, levelOf, moveBy, removeFromGroup, step])

  const newGroup = () => {
    const taken = new Set(project.file.groups.map((g) => g.name))
    let name = 'New group'
    for (let n = 2; taken.has(name); n++) name = `New group ${n}`
    const id = addMapGroup(name)
    showGroup(id)
    setRenaming(id)
  }
  const toggleFolder = (id: string) =>
    setClosed((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  /** A group row (or Not in a group, '') takes a level dragged from the list. */
  const dropTarget = (gid: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(LEVEL_DRAG_TYPE)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setDropOn(gid)
    },
    onDragLeave: () => setDropOn((d) => (d === gid ? null : d)),
    onDrop: (e: React.DragEvent) => {
      const id = e.dataTransfer.getData(LEVEL_DRAG_TYPE)
      setDropOn(null)
      if (!id) return
      e.preventDefault()
      const ids = selectedSet.has(id) ? selected : [id]
      moveToGroup(ids, gid)
    },
  })

  const q = query.trim().toLowerCase()
  const overlaps = useMemo(() => (group ? overlappingIds(placed, group.id) : new Set<string>()), [placed, group])
  const isolated = useMemo(() => new Set(groups.flatMap((g) => [...isolatedIds(placed, g.id)])), [groups, placed])
  const picked = useMemo(() => levels.filter((l) => selectedSet.has(l.id)), [levels, selectedSet])

  const levelRow = (l: LevelBox, depth: number) => (
    <TreeItem
      key={l.id}
      name={l.name}
      depth={depth}
      sub={l.id}
      selected={selectedSet.has(l.id)}
      icon={<Grid2x2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
      trailing={<span className="ed-mono text-[10px] text-muted-foreground">{`${l.width}×${l.height}`}</span>}
      badges={
        l.group && overlaps.has(l.id) ? (
          <Badge tone="warn" title="It overlaps another map of the group">
            overlap
          </Badge>
        ) : isolated.has(l.id) ? (
          <Badge tone="warn" title="It connects to no other map of the group: the player cannot walk into it">
            alone
          </Badge>
        ) : undefined
      }
      className={cn(hovered === l.id && !selectedSet.has(l.id) && 'bg-accent/40')}
      onClick={(e) => pickAndShow(l.id, e.shiftKey || e.ctrlKey || e.metaKey ? 'toggle' : 'set')}
      onDoubleClick={() => openMap(l.id)}
      onMouseEnter={() => setHovered(l.id)}
      onMouseLeave={() => setHovered((h) => (h === l.id ? null : h))}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(LEVEL_DRAG_TYPE, l.id)
        e.dataTransfer.effectAllowed = 'move'
        setDraggedLevel({ id: l.id, width: l.width, height: l.height })
      }}
      onDragEnd={() => {
        setDraggedLevel(null)
        setDropOn(null)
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

  const dropRing = (gid: string) => (dropOn === gid ? 'ring-1 ring-inset ring-primary' : undefined)
  const shownGroups = groups.map((g) => ({ ...g, maps: g.maps.filter((l) => matches(l, q)) })).filter((g) => !q || g.maps.length > 0 || g.name.toLowerCase().includes(q))
  const shownUngrouped = ungrouped.filter((l) => matches(l, q))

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
            group at most. Drag a map from Not in a group onto the layout (or onto a group in this list, or use +), then drag it into place: it snaps onto its
            neighbours&apos; edges. A green bar shows the way across, a red frame a map lying over another, an amber one a map that connects to nothing. Click picks a
            map, Shift / Ctrl / Cmd + click adds to the pick, dragging the background picks every map in the box, Ctrl/Cmd+A picks the whole group. The arrow keys
            move the pick by a tile (Shift: ten), Delete takes it out, Ctrl/Cmd+Z undoes, F fits the view, Space + drag pans.
          </InfoTip>
        </div>
        <div className="relative shrink-0 border-b border-border p-2">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input className="ed-input w-full pl-7" aria-label="Search maps" placeholder="Search maps…" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && (
            <button type="button" className="ed-iconbtn absolute right-4 top-1/2 -translate-y-1/2" title="Clear the search" aria-label="Clear search" onClick={() => setQuery('')}>
              <X />
            </button>
          )}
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
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          {!lib.loaded && <p className="ed-hint p-1">Loading…</p>}
          {lib.loaded && groups.length === 0 && !q && <p className="ed-hint p-1">No map groups yet.</p>}
          {lib.loaded && q && shownGroups.length === 0 && shownUngrouped.length === 0 && <p className="ed-hint p-1">No map matches.</p>}
          <Tree label="Map groups">
            {shownGroups.map((g) => (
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
                open={!!q || !closed.has(g.id)}
                current={g.id === groupId}
                count={g.maps.length}
                icon={<Grid2x2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                onToggle={() => (g.id !== groupId ? showGroup(g.id) : toggleFolder(g.id))}
                rowProps={{ ...dropTarget(g.id), className: dropRing(g.id) }}
                itemProps={{ 'data-testid': `group-row-${g.id}` }}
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
              open={!!q || !closed.has('')}
              count={shownUngrouped.length}
              onToggle={() => toggleFolder('')}
              rowProps={{ ...dropTarget(''), className: dropRing('') }}
              itemProps={{ 'data-testid': 'group-row-none' }}
              empty={q ? undefined : 'Every level is in a group.'}
            >
              {shownUngrouped.map((l) => levelRow(l, 1))}
            </TreeFolder>
          </Tree>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
          <Grid2x2 className="h-4 w-4 shrink-0 text-amber-400" />
          <span className="truncate font-medium">{group ? group.name : 'No group'}</span>
          {group && <span className="shrink-0 text-[11px] text-muted-foreground">{`${group.maps.length} map${group.maps.length === 1 ? '' : 's'}`}</span>}
          {overlaps.size > 0 && (
            <span role="alert" className="shrink-0 text-[11px] text-red-400">
              {`${overlaps.size} maps overlap`}
            </span>
          )}
          {notice && (
            <span role={notice.kind === 'error' ? 'alert' : 'status'} className={cn('min-w-0 truncate text-[11px]', notice.kind === 'error' ? 'text-destructive' : 'text-muted-foreground')} title={notice.text}>
              {notice.text}
            </span>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <IconButton title="Undo (Ctrl/Cmd+Z)" aria-label="Undo" disabled={history.undo === 0} onClick={() => step(true)}>
              <Undo2 />
            </IconButton>
            <IconButton title="Redo (Ctrl/Cmd+Shift+Z)" aria-label="Redo" disabled={history.redo === 0} onClick={() => step(false)}>
              <Redo2 />
            </IconButton>
          </div>
        </div>
        {group ? (
          <MapGroupCanvas
            group={group.id}
            placed={placed}
            entries={lib.entries}
            selected={selectedSet}
            hovered={hovered}
            images={images}
            assets={assets}
            groups={groups.filter((g) => g.known)}
            onSelect={pick}
            onHover={setHovered}
            onMove={moveBy}
            onDropLevel={(id, x, y) => addToGroup(id, { x, y })}
            onOpen={openMap}
            onPlay={(id) => void play(id)}
            onRemove={removeFromGroup}
            onMoveToGroup={moveToGroup}
            fitKey={`${group.id}|${fitCount}|${lib.loaded}`}
            reveal={reveal}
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
      <MapGroupInspector
        group={group}
        groups={groups}
        placed={placed}
        picked={picked}
        nameOf={nameOf}
        onRenameGroup={(name) => group && renameMapGroup(group.id, name)}
        onPlace={(id, x, y) => {
          const l = levelOf(id)
          if (l?.group) place(id, l.group.id, x, y)
        }}
        onMoveToGroup={moveToGroup}
        onPick={(id) => pickAndShow(id)}
        onOpen={openMap}
        onPlay={(id) => void play(id)}
        onRemove={removeFromGroup}
      />
    </div>
  )
}
