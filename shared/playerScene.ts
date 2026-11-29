// The player scene the project ships (docs/scripting-v2-plan.md S2, docs/game-runtime.md "The player scene"): Game Settings ›
// Player scene picks a scene of project/scenes whose root is the player (default `player`); this is what `project/scenes/player.json`
// starts as, the same as the game's built-in player (game/src/ecs/prefabs/PlayerPrefab.ts): the `characters/player` sprite and a
// 16x8 body at its feet. It has no Movement, so the game gives it the player's at Game Settings › Walking speed; add a Movement to
// the root for a speed or run setting of its own. Pure.

import { createDefaultComponent } from './engine/components.ts'
import { SCHEMA_VERSION } from './engine/types.ts'
import type { SceneFile } from './scenes.ts'
import { entityNodeFrom, type ComponentBag } from './sceneEntity.ts'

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
    } as unknown as ComponentBag,
  )
  return { schemaVersion: SCHEMA_VERSION, kind: 'node', root: { ...root, groups: ['player'] }, description: 'The player: what Game Settings › Player scene makes the player from on every map', icon: 'user' }
}
