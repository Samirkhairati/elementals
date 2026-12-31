// The player scene the project ships (shared/playerScene.ts, docs/scripting-v2-plan.md S2) and its setting.
import { describe, expect, it } from 'vitest'
import { PLAYER_SCENE_ID, builtInPlayerScene, playerComponentsOf } from '../../../shared/playerScene'
import { exportSceneEntities } from '../../../shared/mapExport'
import { GAME_SETTINGS_SCHEMA, defaultGameSettings, normalizeGameSettings } from '../../../shared/gameSettings'
import { cleanSceneFile } from '../../../shared/scenes'
import { pickSettingOptions } from './pickSettingOptions'

describe('the player scene', () => {
  it('is the built-in player: its sprite, a 16x8 body at the feet, a Camera that is not current, the player group, no Movement of its own', () => {
    const file = builtInPlayerScene()
    expect(cleanSceneFile(file)).not.toBeNull()
    const entities = exportSceneEntities(PLAYER_SCENE_ID, (id) => (id === PLAYER_SCENE_ID ? file : undefined), {})
    expect(entities).toHaveLength(1)
    const [player] = entities as unknown as Array<{ groups?: string[]; components: Record<string, Record<string, unknown>> }>
    expect(player.groups).toEqual(['player'])
    expect(player.components.Sprite).toMatchObject({ asset: 'characters/player', facing: 'down' })
    expect(player.components.Collider).toMatchObject({ width: 16, height: 8, isSolid: true })
    expect(player.components.Movement).toBeUndefined()
    expect(player.components.Camera).toMatchObject({ current: false, offsetY: -24, ownLag: false, limit: 'map' })
  })

  it("knows the player's components: the node with the player controller, else the root", () => {
    expect(playerComponentsOf(builtInPlayerScene())).toContain('Camera')
    expect(playerComponentsOf(undefined)).toEqual([])
    const file = builtInPlayerScene()
    const rider = { id: 'rider', name: 'Rider', type: 'entity', x: 0, y: 0, components: { Movement: { controller: 'player' } } }
    const horse = { ...file, root: { ...file.root, children: [...(('children' in file.root && file.root.children) || []), rider] } } as typeof file
    expect(playerComponentsOf(horse)).toEqual(['Movement'])
  })

  it('Game Settings › Player scene picks a scene, the shipped one by default; "" is the built-in player', () => {
    expect(defaultGameSettings().player).toEqual({ scene: PLAYER_SCENE_ID, name: 'Player' })
    expect(normalizeGameSettings({ player: { scene: ' hero ' } }).player.scene).toBe('hero')
    expect(normalizeGameSettings({ movement: {} }).player.scene).toBe(PLAYER_SCENE_ID)
    const field = GAME_SETTINGS_SCHEMA.find((c) => c.id === 'player')!.fields.find((f) => f.key === 'scene')!
    expect(field).toMatchObject({ kind: 'pick', pick: 'scene' })
    if (field.kind !== 'pick') throw new Error('not a pick')
    expect(pickSettingOptions(field, '', { scenes: [{ id: 'player', name: 'Player' }], scripts: {} }).map((o) => o.label)).toEqual(['Built-in player', 'Player (player)'])
  })
})
