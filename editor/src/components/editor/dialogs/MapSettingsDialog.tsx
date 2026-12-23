import { useEffect, useState } from 'react'
import { sceneIndex } from '@/lib/sceneIndex'
import { Scaling } from 'lucide-react'
import type { MapData, MapSettings } from '@/types/editor'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, InfoTip, NumberField, SliderNumber, Toggle } from '../ui/controls'
import type { SunOverride } from '../../../../../shared/script/types'
import { hourLabel } from '../../../../../shared/sun'
import { mapPixelSize } from '../../../../../shared/mapSize'
import { allEntities } from '../../../../../shared/sceneTree'
import type { VarDecl } from '../../../../../shared/engine/variables'
import { VariablesCard } from '../panels/entity/VariablesCard'

/** The player's draw depth when a map does not set one (the game's character depth). */
export const DEFAULT_PLAYER_Z = 20

/** What Own light starts from: a low sun from the left. */
const OWN_LIGHT = { hour: 16.5, darkness: 0.55, maxLength: 1, tilt: 0.45, softness: 1.2, characters: true } satisfies SunOverride

const LIGHT_FIELDS = [
  { key: 'hour', label: 'Hour', min: 0, max: 23.75, step: 0.25, unit: 'h', info: 'The hour the sun stands at while this map is played; the clock goes on, but the shadows keep still. Before noon they fall to the left, after it to the right.' },
  { key: 'darkness', label: 'Darkness', min: 0, max: 1, step: 0.05, info: 'How dark a shadow is.' },
  { key: 'maxLength', label: 'Longest shadow', min: 0.2, max: 4, step: 0.1, unit: 'x', info: 'The longest a shadow gets, times the height of what throws it.' },
  { key: 'tilt', label: 'Fall', min: -1.5, max: 1.5, step: 0.05, info: 'Positive: shadows fall toward you, in front of things. Negative: away from you, behind them.' },
  { key: 'softness', label: 'Softness', min: 0, max: 3, step: 0.1, info: 'How soft the shadows of sprite outlines get away from the foot.' },
] as const

interface Props {
  /** The map whose settings are open; null keeps the dialog closed. */
  map: MapData | null
  onClose: () => void
  /** `vars`: the map's variables (undefined = none). */
  onSave: (settings: MapSettings, vars: VarDecl[] | undefined) => void
  /** Opens Resize… for this map. */
  onResize?: () => void
}

/** Right-click a map › Settings…: what the game should know about this map. */
export function MapSettingsDialog({ map, onClose, onSave, onResize }: Props) {
  const [playerZ, setPlayerZ] = useState(DEFAULT_PLAYER_Z)
  const [vars, setVars] = useState<VarDecl[] | undefined>(undefined)
  const [sun, setSun] = useState<SunOverride | undefined>(undefined)
  useEffect(() => {
    if (map) {
      setPlayerZ(map.settings?.playerZ ?? DEFAULT_PLAYER_Z)
      setVars(map.vars)
      setSun(map.settings?.sun)
    }
  }, [map])
  if (!map) return <Dialog open={false} />
  const px = mapPixelSize(map)
  // Layers drawn over the player (a higher z) and under it, so the number means something.
  const index = sceneIndex(map.nodes)
  const drawn: { z?: number }[] = [...index.layers.filter((l) => l.type === 'tile'), ...index.spriteHosts]
  const above = drawn.filter((l) => (l.z ?? 0) > playerZ).length
  const save = () => {
    const { playerZ: _old, sun: _oldSun, ...rest } = map.settings ?? {}
    onSave({ ...rest, ...(playerZ === DEFAULT_PLAYER_Z ? {} : { playerZ }), ...(sun ? { sun } : {}) }, vars)
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <form onSubmit={(e) => { e.preventDefault(); save() }}>
          <DialogHeader>
            <DialogTitle>Settings · {map.name}</DialogTitle>
            <DialogDescription className="sr-only">Settings the game uses for this map.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-3">
            <div className="flex flex-col gap-1">
              <span className="ed-label flex items-center gap-1">
                Player z-index
                <InfoTip>
                  The depth the player draws at in the game. TileMaps and the Nodes holding sprites with a higher z draw over the player, lower ones under it.
                  Sprites under a YSort sort among the characters at this depth. Default {DEFAULT_PLAYER_Z}.
                </InfoTip>
              </span>
              <NumberField aria-label="Player z-index" integer min={-999} max={999} value={playerZ} onCommit={setPlayerZ} />
              <span className="ed-hint" data-testid="player-z-layers">
                {above} of {drawn.length} TileMaps and sprite Nodes draw over the player
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="ed-label">Size</span>
              <span className="text-ed-body" data-testid="map-size">
                {px.width} × {px.height} px · {map.width} × {map.height} tiles
              </span>
              {onResize && (
                <button type="button" className="ed-btn ml-auto" data-size="sm" onClick={onResize}>
                  <Scaling />
                  Resize…
                </button>
              )}
            </div>
            <Field label="Own light" info="This map's shadows by its own sun instead of Game Settings > Sun and shadows and the clock: an evening forest, an indoor map. The map shows it at once after Save; scripts can still change it (game.sun.use).">
              <Toggle aria-label="Own light" checked={!!sun} onChange={(on) => setSun(on ? { ...OWN_LIGHT } : undefined)} />
            </Field>
            {sun && (
              <div className="flex flex-col gap-1" data-testid="own-light">
                {LIGHT_FIELDS.map(({ key, label, info, ...range }) => (
                  <Field key={key} label={key === 'hour' ? `${label} (${hourLabel(sun.hour ?? OWN_LIGHT.hour)})` : label} info={info}>
                    <SliderNumber label={label} value={sun[key] ?? OWN_LIGHT[key]} {...range} onCommit={(v) => setSun({ ...sun, [key]: v })} />
                  </Field>
                ))}
                <Field label="Characters" info="The player and every other entity with a sprite throw a shadow here.">
                  <Toggle aria-label="Characters throw shadows" checked={sun.characters ?? false} onChange={(characters) => setSun({ ...sun, characters })} />
                </Field>
              </div>
            )}
            <VariablesCard scope="map" vars={vars} onChange={setVars} entities={allEntities(map.nodes).map((e) => ({ id: e.id, name: e.name }))} />
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <button type="button" className="ed-btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="ed-btn" data-variant="primary" data-dialog-confirm>Save</button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
