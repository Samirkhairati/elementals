// The Level card (docs/scenes-and-maps-plan.md phase 4): what the Properties panel shows while the map's top row is selected. A map,
// or a level scene (a scene file with `level`, shared/mapScene.ts), is a level: its bounds (the frame on the canvas: what the game
// gets), its settings and variables, Resize, Export to Game, and the way between the two forms (Convert to scene for a map file,
// Remove level for a level scene). A plain scene can be made a level here (Add level), like adding a component.

import { Gamepad2, Grid2x2, Map as MapIcon, Minus, Plus, Scaling, Settings2, Shapes } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import type { MapData } from '@/types/editor'
import { mapSceneMapId } from '../../../../../shared/mapScene'
import { mapFileGameId } from '../../../../../shared/levelConvert'
import { Card, EdButton, Field, InfoTip, NumberField } from '../ui/controls'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'
import { DEFAULT_PLAYER_Z } from '../dialogs/MapSettingsDialog'
import { Select } from '../ui/fields'
import { LevelSoundCard } from './LevelSoundCard'
import { useMapGroups } from '@/lib/mapGroupsProject'

const selectLevel = (c: EditorContextValue) => ({
  map: c.activeMap,
  setMapBounds: c.setMapBounds,
  handleMapSettings: c.handleMapSettings,
  handleResizeMap: c.handleResizeMap,
  handleConvertMaps: c.handleConvertMaps,
  handleExportMapToGame: c.handleExportMapToGame,
  setSceneLevel: c.setSceneLevel,
  setLevelGroup: c.setLevelGroup,
  setLevelAudio: c.setLevelAudio,
})

/** The level's map group: pick one (it joins right of the group's maps) or none, and open the group's layout. */
function LevelGroupField({ group, onChange }: { group: MapData['group']; onChange: (id: string | null) => void }) {
  const { file } = useMapGroups()
  const navigate = useNavigate()
  const options = [
    { value: '', label: 'None' },
    ...file.groups.map((g) => ({ value: g.id, label: g.name })),
    ...(group && !file.groups.some((g) => g.id === group.id) ? [{ value: group.id, label: `${group.id} (not listed)` }] : []),
  ]
  return (
    <Field
      label="Group"
      info="The map group this level is in: maps of a group lie side by side, and the game walks from one into the next where their edges touch. Lay them out in the Map Groups view (the sidebar). A level is in one group at most."
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <Select aria-label="Map group" className="min-w-0 flex-1" value={group?.id ?? ''} options={options} onChange={(v) => onChange(v || null)} />
        <EdButton
          size="sm"
          aria-label="Open the group's layout"
          title={group ? `Open the group's layout in Map Groups (this map is at ${group.x}, ${group.y})` : 'Pick a group first'}
          disabled={!group}
          onClick={() => group && void navigate({ to: '/map-groups', search: { group: group.id } as never })}
          data-testid="level-group-layout"
        >
          <Grid2x2 className="ed-icon" />
        </EdButton>
      </div>
    </Field>
  )
}

/** Where the document lives and the game map it is (a plain scene has none). */
export function levelSource(map: Pick<MapData, 'scene' | 'fileName' | 'folderPath'>): { kind: 'map' | 'level' | 'scene'; file: string; gameId?: string } {
  if (map.scene) return map.scene.map ? { kind: 'level', file: `scenes/${map.scene.id}.json`, gameId: mapSceneMapId(map.scene.id) } : { kind: 'scene', file: `scenes/${map.scene.id}.json` }
  const path = [map.folderPath, map.fileName].filter(Boolean).join('/')
  return { kind: 'map', file: `maps/${path}`, gameId: mapFileGameId(path) }
}

export function LevelCard() {
  const ctx = useEditorSelector(selectLevel)
  const map = ctx.map
  if (!map) return null
  const source = levelSource(map)

  if (source.kind === 'scene') {
    return (
      <Card
        caps
        title="Level"
        icon={<MapIcon className="ed-icon text-emerald-400" />}
        summary="not a level"
        info="A level is a scene that is a whole map: the game loads it by its game id (the file name made file-safe), with a size (the bounds), settings and variables. Add level makes this scene one: its origin stands on the map's first tile and the bounds reach to the right and bottom of what it holds. Only a scene whose root is a Node can be a level."
        actions={
          <EdButton size="sm" onClick={() => ctx.setSceneLevel(true)} disabled={map.nodes[0]?.type !== 'group'} title={map.nodes[0]?.type !== 'group' ? 'Only a scene whose root is a Node can be a level' : undefined}>
            <Plus className="ed-icon" />
            Add level
          </EdButton>
        }
        data-testid="level-card"
      />
    )
  }

  return (
    <>
    <Card
      caps
      collapsible
      defaultOpen
      openKey="props.card.Level"
      title="Level"
      icon={<MapIcon className="ed-icon text-emerald-400" />}
      summary={`${map.width} × ${map.height} tiles`}
      info="What the game gets: the bounds (the frame on the canvas; with this row selected and Move, drag its handles), the settings and the variables. Tiles past the bounds are kept and drawn in the editor, not exported. The game id is the file name made file-safe; a level keeps it when it moves between project/maps and scenes/maps."
      data-testid="level-card"
    >
      <Field label="File" info={source.kind === 'map' ? 'A map file of project/maps. Convert to scene makes it a level scene in scenes/maps (the game id stays).' : 'A level scene: a scene file with a level. Remove level makes it a plain scene again (its game map goes at the next export).'}>
        <code className="min-w-0 truncate text-ed-label" title={source.file}>
          {source.file}
        </code>
      </Field>
      <Field label="Game id">
        <code className="min-w-0 truncate text-ed-label" data-testid="level-game-id">
          {source.gameId}
        </code>
      </Field>
      <Field label="Bounds" info="The map's size in tiles, from its top-left tile. Changing it moves the right / bottom edge and keeps every painted tile (past the bounds they stay, not exported). Drag the frame's handles on the canvas to move the left / top edge too.">
        <div className="flex gap-1.5">
          <NumberField aria-label="Level width" value={map.width} min={1} max={500} integer unit="w" onCommit={(v) => ctx.setMapBounds({ left: 0, top: 0, right: Math.max(1, Math.round(v)) - map.width, bottom: 0 })} />
          <NumberField aria-label="Level height" value={map.height} min={1} max={500} integer unit="h" onCommit={(v) => ctx.setMapBounds({ left: 0, top: 0, right: 0, bottom: Math.max(1, Math.round(v)) - map.height })} />
        </div>
      </Field>
      {source.kind === 'level' && <LevelGroupField group={map.group} onChange={ctx.setLevelGroup} />}
      <Field label="Player z">
        <span className="text-ed-label tabular-nums" data-testid="level-player-z">
          {map.settings?.playerZ ?? DEFAULT_PLAYER_Z}
          {map.vars?.length ? ` · ${map.vars.length} variable${map.vars.length === 1 ? '' : 's'}` : ''}
        </span>
      </Field>
      <div className="flex flex-wrap gap-1.5">
        <EdButton size="sm" onClick={() => ctx.handleMapSettings(map)}>
          <Settings2 className="ed-icon" />
          Settings…
        </EdButton>
        <EdButton size="sm" onClick={() => ctx.handleResizeMap(map)} title="Crop or grow each side, in tiles or pixels (what falls off is cropped)">
          <Scaling className="ed-icon" />
          Resize…
        </EdButton>
        <EdButton size="sm" onClick={() => ctx.handleExportMapToGame(map)}>
          <Gamepad2 className="ed-icon" />
          Export to Game
        </EdButton>
        {/* (the icon stays with its button when the row breaks) */}
        <span className="flex items-center gap-1">
          {source.kind === 'map' ? (
            <EdButton size="sm" onClick={() => ctx.handleConvertMaps(map)}>
              <Shapes className="ed-icon" />
              Convert to scene…
            </EdButton>
          ) : (
            <EdButton size="sm" onClick={() => ctx.setSceneLevel(false)}>
              <Minus className="ed-icon" />
              Remove level
            </EdButton>
          )}
          <InfoTip>
            Convert to scene writes this map as a level scene in scenes/maps and removes the map file, after showing what it writes. Remove level makes a level
            scene a plain scene (its size, settings, look and variables go; terrain or plugin layers must go first).
          </InfoTip>
        </span>
      </div>
    </Card>
    <LevelSoundCard audio={map.settings?.audio} onChange={ctx.setLevelAudio} />
    </>
  )
}
