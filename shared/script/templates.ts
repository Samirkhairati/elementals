// What a new script starts from (the Scripts page's New script, the Script card's New script for this node). Each template is a
// whole file that passes `npm run scripts:check` (scripts/lib/script-check.test.mjs checks them all).

export interface ScriptTemplate {
  id: string;
  label: string;
  /** One line about what it is for. */
  description: string;
  source: string;
  /** A test of the scripts: the file is saved as `<name>.test.ts`. */
  test?: boolean;
  /** A script pack: the name is the pack's folder, the file is its `pack.ts`. */
  pack?: boolean;
}

const BASIC = `// A script runs on a node (Properties > Add component > Script) or, listed as an autoload, for the whole game.
// Ctrl/Cmd+S saves it; the game reloads it while it runs.
import { defineScript, prop } from 'elementals'

export default defineScript({
  // Exported properties: fields in the Script component, read as this.props.<name>.
  props: {
    greeting: prop.text('Hello!', { info: 'What this node says when the game starts.' }),
  },

  // Variables of the node (this.vars.<name>): graphs read and set them too (Variable conditions, Set Variable).
  vars: {
    greeted: prop.number(0, { info: 'How many times it greeted.' }),
  },

  // Signals this script sends (this.node.emit('done')); events can listen to them.
  signals: ['done'],

  // The instance's own storage (this.state), kept when the script is hot-reloaded.
  state: () => ({ frames: 0 }),

  // Every node of the map exists. It may wait.
  async ready() {
    await this.node.say(this.props.greeting)
  },

  // Every frame while the game runs (dt in milliseconds).
  process(dt) {
    this.state.frames++
  },

  // Called from an event graph (the Call Script command) or from other scripts.
  methods: {
    // A method that uses \`this\` names its return type (TypeScript needs it to type the methods).
    async greet(times: number): Promise<void> {
      for (let i = 0; i < times; i++) await this.node.say(this.props.greeting)
      this.vars.greeted += times
      this.node.emit('done')
    },
  },
})
`;

const NPC = `// An NPC behaviour: paces back and forth and says its line when the player talks to it.
// Put it on a node with Movement (controller: none) and an Area, so the player can talk to it.
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    pace: prop.number(3, { info: 'Tiles it walks each way.', min: 1, step: 1 }),
    line: prop.text('Nice day for a walk.', { info: 'What it says when talked to.' }),
  },
  state: () => ({ talking: false }),

  async ready() {
    this.node.connect('interacted', async (s) => {
      this.state.talking = true
      if (s.cause) this.node.facing = s.cause.tile.col < this.node.tile.col ? 'left' : 'right'
      await this.node.say(this.props.line)
      this.state.talking = false
    })
    // Walk while the node lives; stand still while talking.
    while (this.node.alive) {
      if (this.state.talking) {
        await this.node.wait(200)
        continue
      }
      await this.node.move('right', this.props.pace)
      await this.node.move('left', this.props.pace)
      await this.node.wait(800)
    }
  },
})
`;

const PUZZLE = `// A puzzle piece: a pressure plate. While anything stands on its Area it is down: it turns a game switch on and sends
// \`pressed\` / \`released\` with who did it, so doors and other pieces can react (Signals card > Connect, or connect in a script).
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    switchName: prop.text('plate_down', { info: 'The game switch that is on while the plate is down.' }),
  },
  signals: { pressed: { by: 'node' }, released: { by: 'node' } },
  state: () => ({ on: 0 }),

  ready() {
    this.node.connect('body_entered', (s) => {
      this.state.on++
      if (this.state.on === 1) {
        this.game.vars[this.props.switchName] = true
        this.node.emit('pressed', { by: s.cause })
      }
    })
    this.node.connect('body_exited', (s) => {
      this.state.on = Math.max(0, this.state.on - 1)
      if (this.state.on === 0) {
        this.game.vars[this.props.switchName] = false
        this.node.emit('released', { by: s.cause })
      }
    })
  },
})
`;

const AUTOLOAD = `// An autoload: one instance for the whole game, with no node (Scripts page > Autoload). Other scripts reach it with
// this.game.autoload('<name>'), graphs with Call Script > Autoload. \`persist\` keeps its state in saved games.
import { defineScript } from 'elementals'

export default defineScript({
  persist: true,
  state: () => ({ coins: 0, visited: [] as string[] }),

  ready() {
    this.game.log('ready with', this.state.coins, 'coins')
  },

  methods: {
    // Declared params: Call Script shows a field for each, and the values arrive as one object.
    addCoins: {
      description: 'Adds coins and returns the new total.',
      params: [{ key: 'amount', label: 'Amount', kind: 'number', default: 1, min: 1 }],
      run({ amount }): number {
        this.state.coins += amount as number
        return this.state.coins
      },
    },
    visit(mapId: string): void {
      if (!this.state.visited.includes(mapId)) this.state.visited.push(mapId)
    },
  },
})
`;

const COMMANDS = `// A command pack: actions, conditions and event nodes for the event editor (they appear under Script in its menus).
// Put the script on the nodes whose events use them, or make it an autoload so every event can.
import { defineScript } from 'elementals'

export default defineScript({
  persist: true,
  state: () => ({ score: 0, announced: false }),

  commands: {
    addScore: {
      label: 'Score: add',
      description: 'Adds points to the score.',
      params: [{ key: 'points', label: 'Points', kind: 'number' }],
      run(params) {
        this.state.score += Number(params.points) || 0
        if (this.state.score >= 100 && !this.state.announced) {
          this.state.announced = true
          this.game.fire('reachedHundred')
        }
      },
    },
  },
  conditions: {
    scoreAtLeast: {
      label: 'Score is at least',
      params: [{ key: 'points', label: 'Points', kind: 'number' }],
      test(params) {
        return this.state.score >= (Number(params.points) || 0)
      },
    },
  },
  events: {
    reachedHundred: { label: 'When the score reaches 100', description: 'Starts once, when the score first reaches 100.' },
  },
})
`;

const HOOKS = `// Plugin hooks: a plugin asks the project's scripts questions and tells them what happened (Plugins page > a plugin's
// hooks). These are the Creatures plugin's. Make the script an autoload so it answers everywhere; pick it in Plugins >
// Creatures > Level rule to make it the only one asked about levels.
import { defineScript } from 'elementals'

export default defineScript({
  persist: true,
  state: () => ({ given: 0 }),

  hooks: {
    // Gets { species, level }: returns the level to give the creature at (nothing = keep the level). A hook that uses
    // \`this\` names its return type, as methods do.
    'creatures.giveLevel'({ level }): number | undefined {
      // Every third creature given comes one level higher.
      return this.state.given % 3 === 2 ? level + 1 : undefined
    },
    // Every script with this hook hears it: the creature and where it went (party or storage).
    'creatures.creatureGiven'({ creature, to }): void {
      this.state.given++
      if (to === 'storage') this.game.ui.toast(\`\${creature.nickname || creature.species} went to storage\`)
    },
  },

  methods: {
    // What the plugin gives scripts: null while the plugin is off.
    partySize(): number {
      return this.game.plugin('creatures')?.count() ?? 0
    },
  },
})
`;

const MODULE = `// A helper module: plain functions and constants other scripts import, e.g.
//   import { tileDistance } from '../lib/grid.ts'
// It has no default export, so it is not a script: it does not run on its own and is not offered on nodes.
import type { TileRef } from 'elementals'

/** Steps between two tiles walking only up, down, left and right. */
export function tileDistance(a: TileRef, b: TileRef): number {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row)
}

export const DIRECTIONS = ['up', 'down', 'left', 'right'] as const
`;

const TEST = `// A test of scripts: \`npm run scripts:test\` runs every project/scripts/**/*.test.ts (and \`npm run verify\` does too).
// The game never gets this file. \`scriptTest\` makes a small world with the project's scripts and autoloads in it (the
// game's movement, triggers, signals); the world runs frame by frame and is ended after each test.
import { defineScript, prop } from 'elementals'
import { describe, expect, it, scriptTest } from 'elementals/testing'

// A script made here for the example; test your own by its id: nodes: [{ id: 'door', script: 'demo/door' }].
const counter = defineScript({
  props: { step: prop.number(1) },
  state: () => ({ count: 0 }),
  methods: {
    add(): number {
      this.state.count += this.props.step
      return this.state.count
    },
  },
})

describe('counter', () => {
  it('counts by its step', async () => {
    const world = await scriptTest({
      scripts: { 'test/counter': counter },
      nodes: [{ id: 'c', col: 2, row: 3, script: { script: 'test/counter', props: { step: 2 } } }],
    })
    expect(await world.call('c', 'add')).toBe(2)
    expect(await world.call('c', 'add')).toBe(4)
    expect(world.stateOf('c')).toEqual({ count: 4 })
    expect(world.errors).toEqual([])
  })

  it('the player can walk and talk', async () => {
    const world = await scriptTest({ player: { col: 0, row: 0 }, walls: [{ col: 2, row: 0 }] })
    await world.hold('right', 40)
    // one step, then the wall
    expect(world.player?.tile).toEqual({ col: 1, row: 0 })
    // world.interact('door'), world.press('action'), world.texts, world.choose(0) ...
  })
})
`;

const PACK = `// A script pack: this folder's scripts as one piece. The Scripts page shows it with an Enabled switch and its settings (saved
// in project/packs.json); while it is enabled its autoloads run. Scripts read the settings with
// this.game.pack<typeof Pack>('<folder>')?.settings (import type Pack from './pack.ts' types them).
import { definePack, prop } from 'elementals'

export default definePack({
  name: 'My pack',
  description: 'What the pack adds to the game.',
  settings: {
    level: prop.number(1, { info: 'An example setting.', min: 0, step: 1 }),
    greeting: prop.text('Hello', { info: 'Another one.' }),
  },
  // Scripts of this folder that run for the whole game while the pack is on (ids relative to the folder):
  // autoloads: [{ name: 'myPack', script: 'main' }],
  autoloads: [],
})
`;

export const SCRIPT_TEMPLATES: readonly ScriptTemplate[] = [
  { id: 'basic', label: 'Basic script', description: 'A property, a node variable, a signal, ready, process and a method.', source: BASIC },
  { id: 'npc', label: 'NPC behaviour', description: 'Paces back and forth and talks when spoken to.', source: NPC },
  { id: 'puzzle', label: 'Puzzle piece', description: 'A pressure plate: a switch and pressed / released signals with data.', source: PUZZLE },
  { id: 'autoload', label: 'Autoload', description: 'Game-wide state kept in saved games, methods with declared params.', source: AUTOLOAD },
  { id: 'commands', label: 'Command pack', description: 'Actions, a condition and an event node for the event editor.', source: COMMANDS },
  { id: 'hooks', label: 'Plugin hooks', description: 'Answers the Creatures plugin\'s hooks and reads its party.', source: HOOKS },
  { id: 'module', label: 'Helper module', description: 'Functions other scripts import; not a script itself.', source: MODULE },
  { id: 'pack', label: 'Script pack', description: 'A folder of scripts with settings and autoloads, switched on and off as one; saved as <name>/pack.ts.', source: PACK, pack: true },
  { id: 'test', label: 'Script test', description: 'Tests scripts in a small world (npm run scripts:test); saved as <name>.test.ts.', source: TEST, test: true },
];

/** The id a new file of `template` gets for the typed `id` (a test's ends in `.test`, a pack is the folder's `pack`). */
export function templateFileId(template: ScriptTemplate, id: string): string {
  if (template.pack) return id.endsWith('/pack') ? id : `${id}/pack`;
  return template.test && !id.endsWith('.test') ? `${id}.test` : id;
}

/** The template with that id (the basic one when unknown). */
export function scriptTemplate(id: string): ScriptTemplate {
  return SCRIPT_TEMPLATES.find((t) => t.id === id) ?? SCRIPT_TEMPLATES[0];
}
