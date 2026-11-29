import React from 'react'
import { CableCar, Gamepad2, Pause, Plus, Route, Shuffle, Trash2, UserRound } from 'lucide-react'
import type { Controller } from '../../../../../shared/engine/types'
import { CONTROLLERS } from '../../../../../shared/engine/constants'
import { controllerValues, isPluginController, pluginControllerType, pluginControllerTypes, type PluginControllerInfo } from '../../../../../shared/plugins/controllers'
import { enabledManifests, usePluginProject } from '@/plugins/pluginProject'
import { SchemaFields } from '@/plugins/SchemaFields'
import { NamedIcon } from '../ui/icons'
import { EdButton, Field, IconButton, InfoTip, NumberField, Segmented, TextField, Toggle } from '../ui/controls'
import type { CustomEditorProps } from './customEditors'

export const CONTROLLER_INFO: Record<Controller, { label: string; icon: React.ReactNode; description: string }> = {
  none: { label: 'None', icon: <Pause />, description: 'Stays put. Events can still move it with a move route.' },
  player: { label: 'Player', icon: <Gamepad2 />, description: 'Driven by the keyboard / touch input. Use one per map.' },
  wander: { label: 'Wander', icon: <Shuffle />, description: 'Roams randomly around where it was placed.' },
  patrol: { label: 'Patrol', icon: <Route />, description: 'Walks its path of points (round and round, or there and back), waiting at each.' },
  follow: { label: 'Follow', icon: <UserRound />, description: 'Walks after the player or another node, keeping a distance.' },
  platform: { label: 'Platform', icon: <CableCar />, description: 'Moves along its path (or when an event moves it) and carries whoever stands on its Area: a bridge, an elevator.' },
}

/** Preview of the roaming area: the tile the entity starts on and every tile within `radius` tiles. */
export function WanderPreview({ radius }: { radius: number }) {
  const r = Math.max(1, Math.min(20, Math.round(radius) || 1))
  const cells = r * 2 + 1
  const size = 132
  const cell = Math.max(3, Math.floor(size / cells))
  const side = cell * cells
  const c = side / 2
  return (
    <svg width={side} height={side} viewBox={`0 0 ${side} ${side}`} role="img" aria-label={`Wander area: ${r} tiles around the start tile`} data-testid="wander-preview" shapeRendering="crispEdges">
      <rect width={side} height={side} fill="hsl(0 0% 100% / 0.04)" />
      {cell >= 6 &&
        Array.from({ length: cells + 1 }, (_, i) => (
          <g key={i} stroke="hsl(0 0% 100% / 0.1)">
            <line x1={i * cell + 0.5} x2={i * cell + 0.5} y1={0} y2={side} />
            <line y1={i * cell + 0.5} y2={i * cell + 0.5} x1={0} x2={side} />
          </g>
        ))}
      <circle cx={c} cy={c} r={r * cell + cell / 2} fill="hsl(var(--accent-emerald) / 0.14)" stroke="hsl(var(--accent-emerald))" strokeDasharray="4 3" strokeWidth={1.5} />
      <rect x={r * cell} y={r * cell} width={cell} height={cell} fill="hsl(var(--accent-emerald))" />
    </svg>
  )
}

type Point = { x: number; y: number }

/** The points of a Patrol path (tiles from the start tile), read leniently from the props. */
export function pathOf(raw: unknown): Point[] {
  return Array.isArray(raw) ? raw.filter((p): p is Point => !!p && typeof p.x === 'number' && typeof p.y === 'number') : []
}

/** Preview of a Patrol path: the start tile (white) and each point, joined in walking order. */
export function PathPreview({ path, loop }: { path: readonly Point[]; loop: boolean }) {
  const pts = [{ x: 0, y: 0 }, ...path]
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const minX = Math.min(...xs) - 1
  const minY = Math.min(...ys) - 1
  const cols = Math.max(...xs) - minX + 2
  const rows = Math.max(...ys) - minY + 2
  const cell = Math.max(4, Math.min(16, Math.floor(132 / Math.max(cols, rows))))
  const at = (p: Point) => ({ x: (p.x - minX) * cell + cell / 2, y: (p.y - minY) * cell + cell / 2 })
  const line = pts.map(at).map((p) => `${p.x},${p.y}`).join(' ')
  return (
    <svg width={cols * cell} height={rows * cell} role="img" aria-label={`Patrol path of ${path.length} points`} data-testid="path-preview">
      <rect width={cols * cell} height={rows * cell} fill="hsl(0 0% 100% / 0.04)" />
      {loop && pts.length > 2 ? (
        <polygon points={line} fill="none" stroke="hsl(var(--accent-emerald))" strokeDasharray="4 3" strokeWidth={1.5} />
      ) : (
        <polyline points={line} fill="none" stroke="hsl(var(--accent-emerald))" strokeDasharray="4 3" strokeWidth={1.5} />
      )}
      {pts.map((p, i) => {
        const c = at(p)
        return <circle key={i} cx={c.x} cy={c.y} r={i === 0 ? 2.5 : 3.5} fill={i === 0 ? 'white' : 'hsl(var(--accent-emerald))'} />
      })}
    </svg>
  )
}

/** The points of a Patrol path: one row per point (x, y in tiles from the start tile), add and remove. */
export function PathEditor({ path, onChange }: { path: readonly Point[]; onChange: (path: Point[]) => void }) {
  const last = path[path.length - 1] ?? { x: 0, y: 0 }
  const set = (i: number, p: Partial<Point>) => onChange(path.map((q, j) => (j === i ? { ...q, ...p } : q)))
  return (
    <div className="flex flex-col gap-1" data-testid="path-editor">
      {path.length === 0 && <p className="text-ed-label text-muted-foreground">No points yet: it stays on its start tile.</p>}
      {path.map((p, i) => (
        <div key={i} className="flex items-center gap-1" data-testid="path-point">
          <span className="w-6 shrink-0 text-ed-label text-muted-foreground">{i + 1}</span>
          <NumberField size="sm" value={p.x} min={-64} max={64} integer unit="x" onCommit={(x) => set(i, { x })} aria-label={`Point ${i + 1} x`} />
          <NumberField size="sm" value={p.y} min={-64} max={64} integer unit="y" onCommit={(y) => set(i, { y })} aria-label={`Point ${i + 1} y`} />
          <IconButton aria-label={`Remove point ${i + 1}`} onClick={() => onChange(path.filter((_, j) => j !== i))}>
            <Trash2 />
          </IconButton>
        </div>
      ))}
      {path.length < 64 && (
        <EdButton className="self-start" onClick={() => onChange([...path, { x: last.x + 1, y: last.y }])}>
          <Plus /> Point
        </EdButton>
      )}
    </div>
  )
}

/** The Controller choices: the core ones, the enabled plugins' and (flagged) the stored plugin one when it is not among them. */
export function controllerOptions(enabled: readonly PluginControllerInfo[], stored: unknown): { value: string; label: string; icon: React.ReactNode; title: string }[] {
  const plugin = [...enabled]
  const own = isPluginController(stored) ? pluginControllerType(stored) : undefined
  if (own && !plugin.some((p) => p.id === own.id)) plugin.push(own)
  return [
    ...CONTROLLERS.map((c) => ({ value: c, label: CONTROLLER_INFO[c].label, icon: CONTROLLER_INFO[c].icon, title: CONTROLLER_INFO[c].description })),
    ...plugin.map((p) => ({ value: p.id, label: p.label, icon: <NamedIcon name={p.icon} />, title: `${p.description} (the ${p.plugin} plugin)` })),
  ]
}

export function MovementComponentEditor({ value, onChange }: CustomEditorProps) {
  const plugins = usePluginProject()
  const enabled = React.useMemo(() => pluginControllerTypes(enabledManifests(plugins.project)), [plugins.project])
  const pluginId = isPluginController(value.controller) ? value.controller : null
  const pluginDef = pluginId ? pluginControllerType(pluginId) : undefined
  const pluginOn = !!pluginDef && enabled.some((p) => p.id === pluginDef.id)
  const controller: Controller = CONTROLLERS.includes(value.controller) ? value.controller : 'none'
  const info = pluginDef ? { description: [pluginDef.description, pluginDef.help].filter(Boolean).join('. ') } : CONTROLLER_INFO[controller]
  const speed = Number(value.speed) || 100
  const radius = Number(value.wanderRadius) || 3
  const interval = Number(value.wanderInterval) || 4000
  const options = controllerOptions(enabled, value.controller)

  return (
    <div className="flex flex-col gap-3" data-testid="movement-editor">
      <Field label="Controller" info={<span data-testid="controller-description">{info.description}</span>}>
        <Segmented
          aria-label="Controller"
          value={pluginDef ? pluginDef.id : controller}
          onChange={(c) => onChange('controller', c)}
          options={options}
        />
      </Field>
      {pluginId && !pluginDef && (
        <p role="alert" className="text-ed-label text-amber-400" data-testid="unknown-controller">
          No installed plugin has the controller &quot;{pluginId}&quot; (unknown-controller): it stands still.
        </p>
      )}
      {pluginDef && !pluginOn && (
        <p role="alert" className="text-ed-label text-amber-400" data-testid="controller-plugin-off">
          The {pluginDef.plugin} plugin is off in this project (plugin-off): it stands still.
        </p>
      )}
      {pluginDef && (
        <SchemaFields
          fields={pluginDef.props}
          values={controllerValues(pluginDef.id, value.controllerProps)}
          defaults={pluginDef.defaults}
          idPrefix={`controller-${pluginDef.id}`}
          onPatch={(patch) => onChange('controllerProps', { ...controllerValues(pluginDef.id, value.controllerProps), ...patch })}
        />
      )}

      {(controller !== 'none' || pluginDef) && (
        <Field label="Speed" info="Walking speed in pixels per second. Whether the world moves tile by tile or freely is a setting of the game, not of this entity.">
          <NumberField value={speed} min={10} max={500} step={10} unit="px/s" onCommit={(v) => onChange('speed', v)} aria-label="Speed" />
        </Field>
      )}
      {controller === 'none' && !pluginDef && (
        <Field label="Speed" hint="Used when an event moves this entity">
          <NumberField value={speed} min={10} max={500} step={10} unit="px/s" onCommit={(v) => onChange('speed', v)} aria-label="Speed" />
        </Field>
      )}

      {controller === 'player' && (
        <Field label="Can run" hint="Allow running with the run key">
          <Toggle checked={value.canRun !== false} onChange={(v) => onChange('canRun', v)} aria-label="Can run" />
        </Field>
      )}

      {controller === 'wander' && (
        <>
          <Field label="Radius" hint="How far (in tiles) it may roam from the tile it was placed on">
            <NumberField value={radius} min={1} max={20} unit="tiles" onCommit={(v) => onChange('wanderRadius', v)} aria-label="Wander radius" />
          </Field>
          <Field label="Interval" hint="Pause between wander decisions">
            <NumberField value={interval} min={500} max={30000} step={500} unit="ms" onCommit={(v) => onChange('wanderInterval', v)} aria-label="Wander interval" />
          </Field>
          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/20 p-2">
            <div className="flex items-center gap-1">
              <span className="ed-section-title">Roaming area</span>
              <InfoTip>
                The ring is the roaming area: {radius * 2 + 1}×{radius * 2 + 1} tiles around its start tile. It also shows on the map while the entity is selected.
              </InfoTip>
            </div>
            <div className="shrink-0">
              <WanderPreview radius={radius} />
            </div>
          </div>
        </>
      )}

      {controller === 'platform' && (
        <>
          <Field label="Moves by itself" info="On: it moves along its path on its own. Off: it stays until a Move Route moves it (an elevator an event calls).">
            <Toggle checked={value.platformAuto !== false} onChange={(v) => onChange('platformAuto', v)} aria-label="Moves by itself" />
          </Field>
          <Field label="Opens its tiles" info="While it stands still, the tiles of its Area can be walked on even where the map blocks them: a bridge over water, an elevator floor over a shaft. It carries whoever stands on its Area when it moves, and waits for anyone stepping on or off.">
            <Toggle checked={value.opensTiles !== false} onChange={(v) => onChange('opensTiles', v)} aria-label="Opens its tiles" />
          </Field>
        </>
      )}

      {(controller === 'patrol' || (controller === 'platform' && value.platformAuto !== false)) && (
        <>
          <Field label="Path" info={controller === 'platform' ? 'The tiles it moves to in turn, counted from the tile it was placed on (x right, y down). It goes straight through anything (water, walls); give it an Area for the tiles it carries. The path shows on the map while the node is selected.' : 'The tiles it walks to in turn, counted from the tile it was placed on (x right, y down). It walks around what blocks it, and waits when the way is taken. The path shows on the map while the node is selected.'}>
            <PathEditor path={pathOf(value.path)} onChange={(path) => onChange('path', path)} />
          </Field>
          <Field label="Mode">
            <Segmented
              aria-label="Path mode"
              value={value.pathMode === 'pingpong' ? 'pingpong' : 'loop'}
              onChange={(m) => onChange('pathMode', m)}
              options={[
                { value: 'loop', label: 'Loop', title: 'After the last point it walks back to the start and goes round again' },
                { value: 'pingpong', label: 'There and back', title: 'After the last point it walks the path backwards' },
              ]}
            />
          </Field>
          <Field label="Wait" info="Pause at each point">
            <NumberField value={Number(value.pathWait) || 0} min={0} max={30000} step={250} unit="ms" onCommit={(v) => onChange('pathWait', v)} aria-label="Wait at each point" />
          </Field>
          {pathOf(value.path).length > 0 && (
            <div className="flex justify-end rounded-md border border-border bg-muted/20 p-2">
              <PathPreview path={pathOf(value.path)} loop={value.pathMode !== 'pingpong'} />
            </div>
          )}
        </>
      )}

      {controller === 'follow' && (
        <>
          <Field label="Target" info="Who it follows: empty = the player, else the name of a node on the map.">
            <TextField value={typeof value.followTarget === 'string' ? value.followTarget : ''} placeholder="the player" onCommit={(v) => onChange('followTarget', v.trim())} aria-label="Follow target" />
          </Field>
          <Field label="Distance" info="How many tiles it keeps between itself and the target">
            <NumberField value={Number(value.followDistance) || 1} min={1} max={10} unit="tiles" onCommit={(v) => onChange('followDistance', v)} aria-label="Follow distance" />
          </Field>
        </>
      )}
    </div>
  )
}
