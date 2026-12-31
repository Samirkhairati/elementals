import { afterEach, beforeEach, expect, it } from 'vitest';
import { tileToAnchor } from '@shared/engine/index.ts';
import { DEFAULT_BRIDGE } from '@shared/engine/traversal.ts';
import { cmd, flush, makeRig, state, type Rig } from '@/test/rig';
import { BridgeComponent } from '@/ecs/components/BridgeComponent';
import { ParentComponent } from '@/ecs/components/ParentComponent';
import { TransformComponent } from '@/ecs/components/TransformComponent';
import { BridgeSystem } from '@/ecs/systems/BridgeSystem';
import type { Entity } from '@/ecs/Entity';
import { gameState } from '@/core/GameState';
import { settingsStore } from '@/core/SettingsStore';
import { TriggerSystem } from './TriggerSystem';

let rig: Rig;
let triggers: TriggerSystem;

async function to(entity: Entity, col: number, row: number) {
  Object.assign(rig.world.getComponent(entity, TransformComponent)!, tileToAnchor(col, row));
  rig.world.update(16);
  await flush();
}
const say = (text: string) => cmd('showText', { text });
const texts = () => rig.ui.texts.map((t) => t.text);

beforeEach(() => {
  rig = makeRig();
  triggers = new TriggerSystem(rig.runtime);
  rig.world.addSystem(new BridgeSystem()).addSystem(triggers);
  settingsStore.tileBasedMovement = true;
  // A bridge over the tiles (4..8, 5).
  const deck = rig.add({ id: 'bridge', col: 4, row: 5 });
  rig.world.addComponent(deck, new BridgeComponent({ ...DEFAULT_BRIDGE, width: 160, offsetX: 64 }));
});
afterEach(() => {
  triggers.detach();
  gameState.setInputLocked(false);
});

it('Areas trigger only for who is on their level', async () => {
  const enter = (id: string, text: string) => rig.add({ id, col: 6, row: 5, states: [state([say(text)], { trigger: 'playerTouch' })] });
  const above = enter('above', 'on the bridge');
  enter('below', 'under the bridge');
  rig.world.addComponent(above, new ParentComponent('bridge'));
  const player = rig.addPlayer(3, 5, 'right');
  triggers.resetTouchState(rig.world);
  for (const col of [3, 4, 5, 6]) await to(player, col, 5);
  expect(texts()).toEqual(['on the bridge']);
  rig.runtime.cancelAll();
  gameState.setInputLocked(false);
  for (const [col, row] of [[7, 5], [8, 5], [9, 5], [9, 4], [8, 4], [7, 4], [6, 4], [6, 5]]) await to(player, col, row);
  expect(texts()).toEqual(['on the bridge', 'under the bridge']);
});

it('the action key reaches only who is on the same level', async () => {
  rig.add({ id: 'below', col: 6, row: 5, states: [state([say('hello')])] });
  const player = rig.addPlayer(3, 5, 'right');
  triggers.resetTouchState(rig.world);
  const unused: Entity[] = [];
  triggers.onUnusedAction = (_w, p) => unused.push(p);
  for (const col of [3, 4, 5]) await to(player, col, 5);
  triggers.requestAction();
  await to(player, 5, 5);
  expect([texts(), unused]).toEqual([[], [player]]);
  for (const [col, row] of [[4, 5], [3, 5], [3, 6], [4, 6], [5, 6], [6, 6]]) await to(player, col, row);
  triggers.requestAction();
  await to(player, 6, 6);
  expect(texts()).toEqual(['hello']);
});
