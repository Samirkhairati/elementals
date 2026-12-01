// What a test of the project's scripts imports as 'elementals/testing' (docs/scripting-v2-plan.md D3, docs/game-runtime.md
// "Testing scripts"): `project/scripts/**/*.test.ts`, run by `npm run scripts:test` (part of `npm run verify`). A test builds a
// small world with `scriptTest({ nodes, player, ... })` (the project's scripts and autoloads in it, the game's real systems:
// movement, routes, triggers, signals, the script host) and drives it frame by frame.
//
// This file is the contract only: the types, and the functions declared. The game's test runner gives them their bodies
// (game/src/test/projectTesting.ts, which `elementals/testing` points at in game/vitest.scripts.config.ts); the type check
// (`scripts:check`, the editor) reads them here. Nothing in it runs in the game, and the game never bundles a test file.

import type { Facing } from '../engine/types.ts'
import type { GameApi, NodeRef, Point, ScriptDef, TileRef } from './types.ts'

/** A node of a test world. */
export interface TestNode {
  /** Its id (what `world.node(id)`, `game.find(id)` and Node variables name). */
  id: string
  name?: string
  /** Its tile (default column 0, row 0) ... */
  col?: number
  row?: number
  /** ... or its anchor in map pixels (where its feet stand). */
  at?: Point
  /** The script on it: its id (`'demo/door'`) or with props. */
  script?: string | { script: string; props?: Record<string, unknown> }
  /** Its groups. */
  groups?: string[]
  /** It blocks (a StaticBody of one tile). */
  solid?: boolean
  /** An Area of one tile: the player's interaction, enter and exit reach it. */
  area?: boolean
  /** It can walk (Movement with no controller: routes, `node.move`). */
  moves?: boolean
  facing?: Facing
  /** Node variables it declares, with their initial values. */
  vars?: Record<string, boolean | number | string>
}

export interface ScriptTestOptions {
  /** The nodes of the world. */
  nodes?: TestNode[]
  /** The tile the player stands on, or false for a world without one (default: column 0, row 0). */
  player?: TileRef | false
  /** Scripts by id, beside the project's (one with a project script's id replaces it). */
  scripts?: Record<string, ScriptDef>
  /** The autoloads (default: the project's, project/autoloads.json, then the enabled packs'); [] for none. */
  autoloads?: Array<{ name: string; script: string }>
  /** Script packs by id: on or off, settings (over what project/packs.json stores; `game.pack(id)`). */
  packs?: Record<string, { enabled?: boolean; settings?: Record<string, unknown> }>
  /** Tiles that block, like the map's collision. */
  walls?: TileRef[]
  /** The kind of ground of tiles, by `'col,row'`: `{ '3,4': 'water' }`. */
  terrain?: Record<string, string>
  /** Game switches and variables set before the scripts start. */
  switches?: Record<string, boolean>
  variables?: Record<string, number | string | boolean>
}

/** A world a test drives. Made by `scriptTest`; ended after each test by itself. */
export interface ScriptTestWorld {
  /** What a script's `this.game` is (one of no script: its listeners end with the world). */
  readonly game: GameApi
  /** A node as a script sees it (`world.node('door').vars.open`); throws for an id the world does not have. */
  node(id: string): NodeRef
  /** The player, or null in a world without one. */
  readonly player: NodeRef | null
  /** The `state` of the script on a node (the live object), or null when the node has no running script. */
  stateOf(id: string): Record<string, unknown> | null
  /** Runs game frames (16 ms each). */
  frames(n?: number): Promise<void>
  /** Runs frames for `ms` of game time. */
  wait(ms: number): Promise<void>
  /** Runs frames until `test()` holds; false when it did not within `maxFrames` (default 600, 10 s). */
  until(test: () => boolean, maxFrames?: number): Promise<boolean>
  /** Calls a method of the script on a node (or of an autoload) and runs frames until it settles; gives its result. */
  call(target: string | { autoload: string }, method: string, ...args: unknown[]): Promise<unknown>
  /** Presses a key for one frame: an action of the Input Map (`'action'`, `'cancel'`, a direction, `'jump'`: its first key) or any key name (`'Q'`, `'SPACE'`). */
  press(key: string): Promise<void>
  /** Holds a key down for `frames` frames (a direction walks the player). */
  hold(key: string, frames: number): Promise<void>
  /** Puts the player beside the node, facing it, and presses action (its On Interact, the `interacted` signal). */
  interact(id: string): Promise<void>
  /** The answers the next choice menus get (Show Choices, `node.ask`), in order; without one a menu is cancelled. */
  choose(...answers: number[]): void
  /** What was said (Show Text, `node.say`: `speaker: text`), each dismissed at once. */
  readonly texts: readonly string[]
  /** What the scripts ran into (`script: where: message`), the warnings of the game and what was logged (`game.log`). */
  readonly errors: readonly string[]
  readonly warnings: readonly string[]
  readonly logs: readonly string[]
  /** Ends the world now (it ends after each test anyway). */
  dispose(): void
}

/** The checks of `expect(value)`. */
export interface Assertion {
  toBe(expected: unknown): void
  toEqual(expected: unknown): void
  toStrictEqual(expected: unknown): void
  toMatchObject(expected: object): void
  toBeTruthy(): void
  toBeFalsy(): void
  toBeNull(): void
  toBeUndefined(): void
  toBeDefined(): void
  toBeGreaterThan(n: number): void
  toBeGreaterThanOrEqual(n: number): void
  toBeLessThan(n: number): void
  toBeLessThanOrEqual(n: number): void
  toBeCloseTo(n: number, digits?: number): void
  toContain(item: unknown): void
  toHaveLength(n: number): void
  toMatch(pattern: RegExp | string): void
  toThrow(message?: RegExp | string): void
  /** The opposite check: `expect(x).not.toBe(3)`. */
  readonly not: Assertion
  /** The checks of what a promise resolves with / rejects with: `await expect(p).resolves.toBe(3)`. */
  readonly resolves: AsyncAssertion
  readonly rejects: AsyncAssertion
}

export type AsyncAssertion = { [K in Exclude<keyof Assertion, 'not' | 'resolves' | 'rejects'>]: (...args: Parameters<Assertion[K]>) => Promise<void> } & {
  readonly not: AsyncAssertion
}

export type TestBody = () => void | Promise<void>

/** Makes a world with the project's scripts in it and runs its first frame (every script has started). */
export declare function scriptTest(options?: ScriptTestOptions): Promise<ScriptTestWorld>
/** A group of tests. */
export declare function describe(name: string, body: () => void): void
/** One test. */
export declare function it(name: string, body: TestBody, timeoutMs?: number): void
export declare function test(name: string, body: TestBody, timeoutMs?: number): void
export declare function beforeEach(body: TestBody): void
export declare function afterEach(body: TestBody): void
export declare function expect(value: unknown, message?: string): Assertion
