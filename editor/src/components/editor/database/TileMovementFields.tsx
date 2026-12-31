// A tile's Movement (shared/tileMovement.ts, docs/tilesets.md "Movement") as fields: the card of the Select tab and the value of
// the Paint tab's Movement property; and its mark on the tileset's picture.

import {
  DEFAULT_TILE_MOVEMENT,
  GENTLE_RISE,
  MAX_RISE,
  MAX_TILE_SPEED,
  MIN_TILE_SPEED,
  STEEP_RISE,
  cleanTileMovement,
  type MoveDirection,
  type TileMovement,
  type TileMovementKind,
} from '../../../../../shared/tileMovement'
import { MOVEMENT_COLORS, movementMark, type MarkBox } from '@/lib/tileMovementMarks'
import { Field, NumberField, Segmented } from '../ui/controls'

type KindChoice = TileMovementKind | 'none'
const KINDS: { value: KindChoice; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'slope', label: 'Slope' },
  { value: 'ledge', label: 'Ledge' },
  { value: 'climb', label: 'Climb' },
]
const DIRECTIONS: { value: MoveDirection; label: string }[] = [
  { value: 'up', label: 'Up' },
  { value: 'down', label: 'Down' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
]

export const MOVEMENT_INFO = (
  <div className="flex flex-col gap-1.5">
    <span>How the tile moves who walks on it, wherever it is painted (unless its layer&apos;s Collision is off).</span>
    <span><b>Slope</b>: sideways stairs or a ramp. Walking sideways also goes up or down. Stairs that go straight up the screen need none.</span>
    <span><b>Ledge</b>: walking into it that way hops over it. From any other side it is solid; it needs no collision of its own.</span>
    <span><b>Climb</b>: a ladder or vines. The character faces up and plays its <code>climb.walk</code> and <code>climb.idle</code> bindings (Database › Characters).</span>
  </div>
)

export function TileMovementFields({ value, onChange, allowNone = true }: { value: TileMovement | undefined; onChange: (m: TileMovement | undefined) => void; allowNone?: boolean }) {
  const patch = (p: Record<string, unknown>) => onChange(cleanTileMovement({ ...value, ...p }))
  const steepness = value?.kind !== 'slope' ? '' : value.rise === GENTLE_RISE ? 'gentle' : value.rise === STEEP_RISE ? 'steep' : 'custom'
  return (
    <div className="flex flex-col gap-1.5" data-testid="tile-movement">
      <Segmented<KindChoice>
        aria-label="Movement kind"
        value={value?.kind ?? 'none'}
        options={allowNone ? KINDS : KINDS.slice(1)}
        onChange={(k) => onChange(k === 'none' ? undefined : DEFAULT_TILE_MOVEMENT[k])}
      />
      {value?.kind === 'slope' && (
        <>
          <Field label="Goes up to the">
            <Segmented<'left' | 'right'> aria-label="Goes up to the" value={value.up} options={[{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]} onChange={(up) => patch({ up })} />
          </Field>
          <Field label="Steepness" info="How far up it takes you for every tile walked sideways: Gentle half a tile (16 px), Steep a whole one (32 px, 45°). Match it to the drawn steps.">
            <Segmented<string>
              aria-label="Steepness"
              value={steepness}
              options={[{ value: 'gentle', label: 'Gentle' }, { value: 'steep', label: 'Steep' }, ...(steepness === 'custom' ? [{ value: 'custom', label: 'Custom' }] : [])]}
              onChange={(v) => v !== 'custom' && patch({ rise: v === 'gentle' ? GENTLE_RISE : STEEP_RISE })}
            />
          </Field>
          <Field label="Up per tile">
            <NumberField aria-label="Up per tile" size="xs" min={1} max={MAX_RISE} integer unit="px" value={value.rise} onCommit={(rise) => patch({ rise })} />
          </Field>
        </>
      )}
      {value?.kind === 'ledge' && (
        <Field label="Hop">
          <Segmented<MoveDirection> aria-label="Hop" value={value.hop} options={DIRECTIONS} onChange={(hop) => patch({ hop })} />
        </Field>
      )}
      {(value?.kind === 'slope' || value?.kind === 'climb') && (
        <Field label="Walking speed" info="Times the character's speed while on it: 0.8 = a little slower.">
          <NumberField aria-label="Walking speed" size="xs" min={MIN_TILE_SPEED} max={MAX_TILE_SPEED} step={0.1} unit="×" value={value.speed ?? 1} onCommit={(speed) => patch({ speed })} />
        </Field>
      )}
    </div>
  )
}

/** The mark of a tile's movement on the tileset's picture. */
export function MovementMark({ movement, box }: { movement: TileMovement; box: MarkBox }) {
  const d = movementMark(movement, box)
    .map((line) => line.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x},${y}`).join(''))
    .join('')
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round" data-testid={`movement-${movement.kind}`}>
      <path d={d} stroke="rgba(0,0,0,.75)" strokeWidth={4.5} />
      <path d={d} stroke={MOVEMENT_COLORS[movement.kind]} strokeWidth={2} />
    </g>
  )
}
