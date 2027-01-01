// The cards of a climbable wall and a bridge (shared/engine/traversal.ts, docs/engine-design.md). What a bridge's edges are is
// also set on the map, with the badges of the selected one (canvas/konva/KonvaTraversal.tsx).

import { MoveHorizontal, MoveVertical } from 'lucide-react'
import { COMPONENT_REGISTRY } from '@/lib/componentRegistry'
import { normalizeProps } from '../../../../../shared/engine/components'
import { BRIDGE_LEVEL_MAX, SIDES, bridgeRuns, edgesOfRuns, type Side } from '../../../../../shared/engine/traversal'
import type { BridgeEdge, BridgeProps, ClimbWallProps } from '../../../../../shared/engine/types'
import type { PropBag } from '@/types/editor'
import { useEditorSelector } from '../layout/EditorContext'
import { sceneIndex } from '@/lib/sceneIndex'
import { EditorEventEnvProvider } from '../events/eventEnv'
import { ClipPicker, SwitchPicker } from '../events/pickers'
import { ComponentFieldEditor } from '../panels/entity/ComponentFieldEditor'
import { Field, NumberField, Section, Segmented } from '../ui/controls'
import type { CustomEditorProps } from './customEditors'

/** Whose animations a climb is picked from: the player's, usually; another character without the clip keeps its `climb` bindings. */
const CLIMBER = 'characters/player'

const fieldsOf = (type: 'ClimbWall' | 'Bridge') => new Map(COMPONENT_REGISTRY[type].fields.map((f) => [f.key, f]))
const CLIMB = fieldsOf('ClimbWall')
const BRIDGE = fieldsOf('Bridge')
const BOX = ['width', 'height', 'offsetX', 'offsetY'] as const

/** The box as numbers, closed: it is dragged on the map. */
function BoxSection({ fields, props, onChange }: { fields: typeof CLIMB; props: BridgeProps | ClimbWallProps; onChange: (key: string, value: unknown) => void }) {
  return (
    <Section title="Box" summary={`${props.width} × ${props.height} px`} openKey="props.traversal.box" info="With the node selected, drag the handles of its box on the map.">
      {BOX.map((key) => (
        <ComponentFieldEditor key={key} field={{ ...fields.get(key)!, help: undefined }} value={props[key]} onChange={(v) => onChange(key, v)} />
      ))}
    </Section>
  )
}

export function ClimbWallCardBody({ entityId, value, onChange }: Pick<CustomEditorProps, 'entityId' | 'value' | 'onChange'>) {
  const p = normalizeProps('ClimbWall', value) as ClimbWallProps
  const field = (key: string) => CLIMB.get(key)!
  return (
    <div className="flex flex-col gap-1.5" data-testid="climb-wall-card">
      <Field label="Climb" info="Which ways it is climbed. The characters start at one edge of the box and get off past the other; from the sides it is a wall.">
        <Segmented<ClimbWallProps['way']> aria-label="Climb" value={p.way} options={[{ value: 'up', label: 'Up' }, { value: 'down', label: 'Down' }, { value: 'both', label: 'Both' }]} onChange={(way) => onChange('way', way)} />
      </Field>
      <Field label="Starts when" info={field('start').help}>
        <Segmented<ClimbWallProps['start']> aria-label="Starts when" value={p.start} options={[{ value: 'walk', label: 'Walk into it' }, { value: 'action', label: 'Press action' }]} onChange={(start) => onChange('start', start)} />
      </Field>
      <Field label="Animation" info={field('clip').help} htmlFor={`climb-clip-${entityId}`}>
        <div className="min-w-0 flex-1">
          <ClipPicker id={`climb-clip-${entityId}`} value={p.clip} onChange={(clip) => onChange('clip', clip)} characterId={CLIMBER} optional noneLabel="Automatic" />
        </div>
      </Field>
      <ComponentFieldEditor field={field('speed')} value={p.speed} onChange={(v) => onChange('speed', v)} />
      <Field label="Needs" info={field('needs').help} htmlFor={`climb-needs-${entityId}`}>
        <div className="min-w-0 flex-1">
          <SwitchPicker id={`climb-needs-${entityId}`} value={p.needs} onChange={(id) => onChange('needs', id)} noneLabel="Nothing" />
        </div>
      </Field>
      {p.needs !== '' && <ComponentFieldEditor field={field('otherwise')} value={p.otherwise} onChange={(v) => onChange('otherwise', v)} />}
      <BoxSection fields={CLIMB} props={p} onChange={onChange} />
    </div>
  )
}

/** Registered in `CUSTOM_EDITORS.ClimbWall`. */
export function ClimbWallEditor(props: CustomEditorProps) {
  return (
    <EditorEventEnvProvider entityId={props.entityId}>
      <ClimbWallCardBody {...props} />
    </EditorEventEnvProvider>
  )
}

const EDGES: { value: BridgeEdge; label: string; title: string }[] = [
  { value: 'end', label: 'End', title: 'One gets on and off here' },
  { value: 'rail', label: 'Rail', title: 'Stops who is on the bridge' },
  { value: 'drop', label: 'Drop', title: 'Who is on the bridge jumps down to the tile past it' },
]
const SIDE_LABEL: Record<Side, string> = { left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom' }

const BRIDGE_INFO = (
  <div className="flex flex-col gap-1.5">
    <span>Who comes in through an <b>End</b> is on the bridge: its deck carries them over whatever is below, until they leave through an End or jump off a Drop.</span>
    <span>Who comes in anywhere else walks <b>under</b> it: they are drawn below the deck and only what is on the ground stops them (and the Ends, where the deck comes down).</span>
    <span>Nobody sets this by hand. Put what is on the bridge (the art of the deck, people, StaticBodies) inside this node: only those on the same level meet, talk and see each other.</span>
  </div>
)

export function BridgeCardBody({ value, onChange, onChangeMany, empty }: Pick<CustomEditorProps, 'value' | 'onChange' | 'onChangeMany'> & { empty: boolean }) {
  const p = normalizeProps('Bridge', value) as BridgeProps
  return (
    <div className="flex flex-col gap-1.5" data-testid="bridge-card">
      <Field label="Runs" info={BRIDGE_INFO}>
        <Segmented<string>
          aria-label="Runs"
          value={bridgeRuns(p)}
          options={[{ value: 'across', icon: <MoveHorizontal />, label: 'Left–right', ariaLabel: 'Left to right' }, { value: 'upDown', icon: <MoveVertical />, label: 'Up–down', ariaLabel: 'Up and down' }]}
          onChange={(runs) => onChangeMany(edgesOfRuns(runs as 'across' | 'upDown') as unknown as PropBag)}
        />
      </Field>
      {SIDES.map((side) => (
        <Field key={side} label={SIDE_LABEL[side]} info={side === 'left' ? 'What each edge is. On the map, click the badge of an edge to change it.' : undefined}>
          <Segmented<BridgeEdge> aria-label={`${SIDE_LABEL[side]} edge`} value={p[side]} options={EDGES} onChange={(edge) => onChange(side, edge)} />
        </Field>
      ))}
      <Field label="Height" info={BRIDGE.get('level')!.help}>
        <NumberField aria-label="Height" size="xs" integer min={1} max={BRIDGE_LEVEL_MAX} value={p.level} onCommit={(level) => onChange('level', level)} />
      </Field>
      <BoxSection fields={BRIDGE} props={p} onChange={onChange} />
      {empty && <p className="ed-hint">No art inside yet: put the TileMap or Sprites of the deck in this node.</p>}
    </div>
  )
}

const ART = new Set(['tile', 'picture'])

/** Registered in `CUSTOM_EDITORS.Bridge`. */
export function BridgeEditor(props: CustomEditorProps) {
  const nodes = useEditorSelector((c) => c.activeMap?.nodes)
  const empty = !sceneIndex(nodes ?? []).entries.some(({ node, ancestors }) => ART.has(node.type) && ancestors.some((a) => a.id === props.entityId))
  return <BridgeCardBody {...props} empty={empty} />
}
