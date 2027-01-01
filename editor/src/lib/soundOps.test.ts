import { describe, expect, it, vi } from 'vitest'
import { cleanAudioFile } from '../../../shared/audio'
import { normalizeGameSettings } from '../../../shared/gameSettings'
import { applySoundPlan, planSoundChanges, soundDeleteGuard, soundReferences, type SoundIo, type SoundSources } from './soundOps'

const graph = (...nodes: { type: string; params: Record<string, unknown> }[]) => ({ nodes: nodes.map((n, i) => ({ id: `n${i}`, x: 0, y: 0, out: {}, ...n })), frames: [] })

function sources(): SoundSources {
  const map = {
    name: 'Town', fileName: 'maps/town', folderPath: null, width: 10, height: 10, schemaVersion: 13,
    settings: { playerZ: 20, audio: { music: 'music/town', profiles: { night: { music: 'music/night' } } } },
    nodes: [
      {
        id: 'door', type: 'entity', name: 'Door', x: 0, y: 0, children: [],
        components: {
          Sound: { sound: 'sfx/hum' },
          Script: { script: 'bell', props: { ring: 'sfx/door', title: 'sfx/door' } },
          Event: { states: [{ name: 'Open', graph: graph({ type: 'playSound', params: { sound: 'sfx/door' } }, { type: 'playMusic', params: { track: 'music/night' } }, { type: 'showText', params: { text: 'sfx/door' } }) }] },
        },
      },
      { id: 'inst', type: 'instance', name: 'Fountain', scene: 'fountain', x: 0, y: 0, overrides: { root: { 'components.Sound': { sound: 'sfx/hum' } } } },
    ],
  }
  const other = { name: 'Quiet', fileName: 'maps/quiet', folderPath: null, width: 1, height: 1, schemaVersion: 13, nodes: [{ id: 'a', type: 'group', name: 'A', children: [] }] }
  return {
    documents: [map, other] as never,
    characters: {
      hero: { id: 'hero', def: { name: 'Hero', clips: { swing: { sounds: [{ frame: 2, sound: 'sfx/door' }] }, idle: {} } } },
      rock: { id: 'rock', def: { name: 'Rock', clips: {} } },
    } as never,
    commonEvents: [{ version: 1, id: 'open', name: 'Open it', graph: graph({ type: 'playSound', params: { sound: 'sfx/door' } }) }, { version: 1, id: 'other', name: 'Other', graph: graph() }] as never,
    settings: normalizeGameSettings({ sound: { bump: 'sfx/door' } }),
    audio: cleanAudioFile({ sounds: { 'sfx/door': { volume: 0.5 } }, footsteps: { kinds: { grass: ['steps/a', 'sfx/door'] }, other: ['steps/a'] } }),
    isSoundProp: (script, prop) => (script === 'bell' ? prop === 'ring' : undefined),
  }
}
const all = new Set(['sfx/door', 'sfx/hum', 'music/town', 'music/night', 'steps/a'])
const json = (v: unknown) => JSON.stringify(v)

describe('soundReferences', () => {
  it('finds every kind of use, and no text that only looks like a sound', () => {
    const refs = soundReferences(sources())
    expect(refs['sfx/door'].map((r) => r.label)).toEqual([
      'Town › Door › Script',
      'Town › Door › Open › Play Sound node',
      'Hero › animation swing',
      'Common event Open it',
      expect.stringMatching(/^Game Settings › Sound › /),
      'Footsteps on grass',
    ])
    expect(refs['music/town'].map((r) => r.label)).toEqual(['Town › music and ambience'])
    expect(refs['music/night'].map((r) => r.label)).toEqual(['Town › music and ambience', 'Town › Door › Open › Play Music node'])
    expect(refs['sfx/hum'].map((r) => r.label)).toEqual(['Town › Door › Sound', 'Town › Fountain › changed on the instance'])
    expect(refs['steps/a'].map((r) => r.label)).toEqual(['Footsteps on grass', 'Footsteps on any other ground'])
  })

  it('guards a delete', () => {
    const refs = soundReferences(sources())
    expect(soundDeleteGuard(refs, ['sfx/none'])).toEqual({ allowed: true, references: [] })
    expect(soundDeleteGuard(refs, ['sfx/none', 'music/town']).allowed).toBe(false)
  })
})

describe('planSoundChanges', () => {
  it('rewrites everything that names the sound and nothing else', () => {
    const s = sources()
    const plan = planSoundChanges(s, soundReferences(s), all, [{ from: 'sfx/door', to: 'doors/open' }])
    expect(plan).toMatchObject({ ok: true, problem: '' })
    expect(plan.references).toHaveLength(6)
    expect(plan.maps.map((m) => m.name)).toEqual(['Town'])
    const nodes = plan.maps[0].nodes as unknown as { components: { Script: unknown; Event: { states: { graph: { nodes: { params: unknown }[] } }[] } } }[]
    expect(nodes[0].components.Script).toEqual({ script: 'bell', props: { ring: 'doors/open', title: 'sfx/door' } })
    expect(nodes[0].components.Event.states[0].graph.nodes.map((n) => n.params)).toEqual([{ sound: 'doors/open' }, { track: 'music/night' }, { text: 'sfx/door' }])
    expect(plan.characters).toHaveLength(1)
    expect(json(plan.characters[0].def)).toContain('doors/open')
    expect(plan.commonEvents.map((e) => e.id)).toEqual(['open'])
    expect(plan.settings?.sound.bump).toBe('doors/open')
    // the sources stay as they were
    expect(json(s)).toBe(json(sources()))
  })

  it('rewrites a level\'s music, by time profile too, and an instance\'s own values', () => {
    const s = sources()
    const plan = planSoundChanges(s, soundReferences(s), all, [{ from: 'music/night', to: 'music/dark' }, { from: 'sfx/hum', to: 'music/night' }])
    expect(plan.maps[0].settings).toEqual({ playerZ: 20, audio: { music: 'music/town', profiles: { night: { music: 'music/dark' } } } })
    expect(json(plan.maps[0].nodes[1])).toContain('"sound":"music/night"')
    expect(plan.settings).toBeNull()
  })

  it('refuses what is taken (also in another case), unusable or no change, and touches nothing for an unused sound', () => {
    const s = sources()
    const problem = (from: string, to: string) => planSoundChanges(s, soundReferences(s), all, [{ from, to }]).problem
    expect(problem('sfx/door', 'SFX/hum')).toMatch(/already exists/)
    expect(problem('sfx/door', '../door')).toMatch(/not a usable name/)
    expect(problem('sfx/door', 'sfx/door')).toMatch(/current name/)
    expect(problem('sfx/door', 'SFX/Door')).toBe('')
    const unused = planSoundChanges(s, {}, new Set(['x']), [{ from: 'x', to: 'y' }])
    expect(unused).toMatchObject({ ok: true, maps: [], characters: [], commonEvents: [], settings: null })
  })
})

describe('applySoundPlan', () => {
  const io = () => ({ follow: vi.fn(async () => ({ ok: true as const })), saveCharacter: vi.fn(async () => ({ ok: true as const })), saveMap: vi.fn(async () => ({ ok: true as const })), saveCommonEvent: vi.fn(async () => ({ ok: true as const })), saveSettings: vi.fn(async () => ({ ok: true as const })) })
  const plan = () => { const s = sources(); return planSoundChanges(s, soundReferences(s), all, [{ from: 'sfx/door', to: 'b' }]) }

  it('writes each file once, after the rename on disk', async () => {
    const out = io()
    expect(await applySoundPlan(plan(), async () => ({ ok: true }), out)).toEqual({ ok: true })
    for (const write of Object.values(out)) expect(write).toHaveBeenCalledTimes(1)
  })

  it('writes nothing when the rename failed, and names what could not be written', async () => {
    const out = io()
    expect(await applySoundPlan(plan(), async () => ({ ok: false, error: 'locked' }), out)).toEqual({ ok: false, error: 'locked' })
    for (const write of Object.values(out)) expect(write).not.toHaveBeenCalled()
    const failing: SoundIo = { ...io(), saveMap: async () => ({ ok: false, error: 'x' }) }
    expect(await applySoundPlan(plan(), async () => ({ ok: true }), failing)).toEqual({ ok: false, error: expect.stringContaining('could not be updated: Town') })
  })
})
