import { afterEach, describe, expect, it } from 'vitest'
import { sceneIndex } from './sceneIndex'
import { CONTEXT_TOOLS, DEFAULT_TOOLS, canvasToolStore, isPaintTool, isShapeTool, toolContextOf, toolIn } from './canvasTools'
import type { SceneNode } from '../../../shared/sceneTree'

afterEach(() => canvasToolStore.reset())

const nodes = [
  { id: 'tiles', type: 'tile', name: 'Ground', data: {}, look: undefined },
  { id: 'walls', type: 'collision', name: 'Walls', data: {}, children: [{ id: 'g', type: 'collisionTiles', name: 'Tiles' }] },
  {
    id: 'node',
    type: 'group',
    name: 'Houses',
    children: [
      { id: 'pic', type: 'picture', name: 'House', graphicId: 'house.png', x: 0, y: 0, children: [] },
      { id: 'npc', type: 'entity', name: 'NPC', components: {}, children: [] },
      {
        id: 'door',
        type: 'entity',
        name: 'Door',
        x: 16,
        y: 32,
        components: {},
        children: [
          { id: 'body', type: 'body', name: 'StaticBody', children: [{ id: 'bshape', type: 'collisionShape', name: '', points: [], closed: true, box: { width: 32, height: 32, offsetX: 0, offsetY: 0 } }] },
          { id: 'area', type: 'area', name: 'Area', children: [] },
        ],
      },
    ],
  },
] as unknown as SceneNode[]
const index = sceneIndex(nodes)

describe('toolContextOf', () => {
  it('a tile layer gets the tile tools, a collision layer (or one of its items) the collision tools', () => {
    expect(toolContextOf(index, 'tiles', 'tiles', false)).toBe('tiles')
    expect(toolContextOf(index, 'walls', 'walls', false)).toBe('collision')
    expect(toolContextOf(index, 'g', 'walls', false)).toBe('collision')
  })

  it('a Node, a sprite, an entity or nothing selected gets the node tools, whatever layer was active before', () => {
    expect(toolContextOf(index, 'node', 'node', false)).toBe('node')
    expect(toolContextOf(index, 'pic', 'node', false)).toBe('node')
    // An entity keeps the last layer as the active one: its tools are still the node tools.
    expect(toolContextOf(index, 'npc', 'tiles', false)).toBe('node')
    expect(toolContextOf(index, null, null, false)).toBe('node')
  })

  it("an entity's StaticBody gets the StaticBody tools (with Resize, no painting), its Area the collision tools", () => {
    expect(toolContextOf(index, 'body', 'body', false)).toBe('body')
    expect(toolContextOf(index, 'bshape', 'body', false)).toBe('body')
    expect(toolContextOf(index, 'area', 'area', false)).toBe('collision')
    expect(CONTEXT_TOOLS.body).toContain('resize')
    expect(CONTEXT_TOOLS.body.some(isPaintTool)).toBe(false)
    expect(isShapeTool('resize')).toBe(true)
  })

  it('a polygon collider drawn on the map wins', () => {
    expect(toolContextOf(index, 'npc', 'tiles', true)).toBe('shape')
  })
})

describe('the tools', () => {
  it('each context starts on a tool it offers; a collision layer starts on Move, not a paint tool', () => {
    for (const [context, tool] of Object.entries(DEFAULT_TOOLS)) expect(CONTEXT_TOOLS[context as keyof typeof CONTEXT_TOOLS]).toContain(tool)
    expect(isPaintTool(DEFAULT_TOOLS.collision)).toBe(false)
    expect(isShapeTool(DEFAULT_TOOLS.collision)).toBe(true)
  })

  it('remembers the tool per context and ignores a tool the context does not offer', () => {
    canvasToolStore.set('collision', 'pen')
    canvasToolStore.set('node', 'brush')
    expect(toolIn(canvasToolStore.get(), 'collision')).toBe('pen')
    expect(toolIn(canvasToolStore.get(), 'node')).toBe('move')
    expect(toolIn(canvasToolStore.get(), 'tiles')).toBe('brush')
  })
})

it('a Vegetation starts with the brush and has the shape tools too', () => {
  const grass = sceneIndex([{ id: 'v', type: 'scatter', name: 'Meadow', data: {}, recipe: {}, children: [{ id: 's', type: 'collisionShape', name: '', points: [], closed: true }] }] as unknown as SceneNode[])
  expect(toolContextOf(grass, 'v', 'v', false)).toBe('scatter')
  expect(toolContextOf(grass, 's', 'v', false)).toBe('scatter')
  expect(DEFAULT_TOOLS.scatter).toBe('brush')
  expect(CONTEXT_TOOLS.scatter).toEqual(expect.arrayContaining(['eraser', 'bucket', 'pen', 'rectShape']))
})
