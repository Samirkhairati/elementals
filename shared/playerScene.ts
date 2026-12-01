// The player scene the project ships (docs/scripting-v2-plan.md S2, docs/game-runtime.md "The player scene"): Game Settings ›
// Player scene picks a scene of project/scenes whose root is the player (default `player`); this is what `project/scenes/player.json`
// starts as, the same as the game's built-in player (game/src/ecs/prefabs/PlayerPrefab.ts): the `characters/player` sprite and a
// 16x8 body at its feet, and a Camera (not current: a map's current Camera wins; Set Current Camera > Player makes it current). It
// has no Movement, so the game gives it the player's at Game Settings › Walking speed; add a Movement to
// the root for a speed or run setting of its own. Pure.

import { createDefaultComponent } from './engine/components.ts'
import { SCHEMA_VERSION } from './engine/types.ts'
import type { SceneFile } from './scenes.ts'
import { componentsOfEntity, entityNodeFrom, type ComponentBag } from './sceneEntity.ts'
import { walk, type SceneNode } from './sceneTree.ts'
import { isRecord } from './engine/util.ts'

/** The id of the scene the project ships for the player (Game Settings › Player scene's default). */
export const PLAYER_SCENE_ID = 'player'

/** The player scene as a new project gets it. */
export function builtInPlayerScene(): SceneFile {
  const root = entityNodeFrom(
    { id: 'player-scene-root', name: 'Player', x: 0, y: 0 },
    {
      Transform: createDefaultComponent('Transform', { x: 0, y: 0, depth: 20 }),
      Sprite: createDefaultComponent('Sprite', { asset: 'characters/player', facing: 'down' }),
      Collider: createDefaultComponent('Collider', { width: 16, height: 8 }),
      Camera: createDefaultComponent('Camera', { current: false }),
    } as unknown as ComponentBag,
  )
  return { schemaVersion: SCHEMA_VERSION, kind: 'node', root: { ...root, groups: ['player'] }, description: 'The player: what Game Settings › Player scene makes the player from on every map', icon: 'user' }
}

const componentKinds = (node: SceneNode): string[] => {
  if (node.type === 'entity') return Object.keys(componentsOfEntity(node))
  const own = (node as { components?: unknown }).components
  return isRecord(own) ? Object.keys(own) : []
}

/**
 * The component kinds of the player a scene makes (what `player` targets): its node with the player controller, else its root,
 * as the game picks it (game/src/world/playerScene.ts `playerIndexOf`). Set Current Camera offers the player when it has a Camera.
 */
export function playerComponentsOf(scene: SceneFile | undefined): string[] {
  if (!scene?.root) return []
  const controlled = walk([scene.root]).find(({ node }) => {
    if (node.type !== 'entity') return false
    const movement = componentsOfEntity(node).Movement
    return isRecord(movement) && movement.controller === 'player'
  })
  return componentKinds(controlled?.node ?? scene.root)
}
