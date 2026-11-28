/* eslint-disable @typescript-eslint/no-explicit-any -- loose fixtures on purpose */
import { afterEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { makeEntity, makeGroup, makeMap } from '@/test/helpers'
import { renderWithScene } from '@/test/sceneHarness'
import type { SceneNode } from '../../../../../shared/sceneTree'
import { getSceneTreeView, resetSceneTreeView, setSceneTreeView } from '@/lib/sceneTreeView'
import { expandAll, sceneOpenKey } from '@/lib/sceneOpen'
import { SceneTree } from './SceneTree'

afterEach(() => resetSceneTreeView())

const town = (): SceneNode[] => [
  makeGroup('town', [makeEntity('npc', { name: 'Elder', components: { Transform: { x: 0, y: 0 }, Sprite: { asset: 'characters/elder' }, Event: { states: [] } } })], { name: 'Town' }),
]

function setup(nodes: SceneNode[] = town()) {
  const map = makeMap({ nodes })
  expandAll(sceneOpenKey(map), nodes)
  return renderWithScene(<SceneTree />, map, { extra: { spriteAssets: { 'characters/elder': { id: 'characters/elder' } } } as any })
}

const typesShown = () => screen.getAllByTestId(/^scene-row-/).map((r) => r.dataset.nodeType)

describe('Scene panel view options', () => {
  it('hides a node type with what it holds, from the menu, and keeps the choice in this browser', async () => {
    setup()
    expect(typesShown()).toContain('animatedSprite')
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Scene view options' }), { button: 0, ctrlKey: false })
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'AnimatedSprite' }))
    expect(typesShown()).not.toContain('animatedSprite')
    expect(getSceneTreeView().hidden).toEqual(['animatedSprite'])
    expect(JSON.parse(localStorage.getItem('elementals.sceneTree.view')!).hidden).toEqual(['animatedSprite'])
    // Hiding the Node hides everything in it.
    act(() => setSceneTreeView({ hidden: ['group'] }))
    expect(screen.queryAllByTestId(/^scene-row-/)).toHaveLength(0)
  })

  it('the row icon follows the option: picture, type icon, or both', () => {
    setup()
    const npc = () => screen.getByTestId('scene-row-npc')
    expect(npc().querySelector('[data-testid="row-picture"] canvas')).toBeTruthy()
    expect(npc().querySelector('[data-testid="row-picture"] svg')).toBeNull()
    act(() => setSceneTreeView({ icon: 'type' }))
    expect(npc().querySelector('[data-testid="row-picture"]')).toBeNull()
    act(() => setSceneTreeView({ icon: 'both' }))
    expect(npc().querySelector('[data-testid="row-picture"] canvas')).toBeTruthy()
    expect(npc().querySelector('[data-testid="row-picture"] svg')).toBeTruthy()
  })
})
