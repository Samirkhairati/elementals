// The battle model of the Creatures plugin: stats from a species and a level, the moves a creature knows, damage with
// elements, turn order by speed and a seeded random, so a battle can be played (the battle scene), decided by a script
// (the `creatures.battle` hook) or simulated (tests, a game without the scene). Pure: it knows the database only through
// the records it is handed.

import type { PluginRecord } from '../types.ts';

/** What a battle says, by id (the manifest's `texts`: a row each on the Translations page). */
export const BATTLE_TEXTS = {
  wild: 'A wild {name} appeared!',
  sentOut: '{trainer} sent out {name}!',
  theTrainer: 'The trainer',
  theFoe: 'The foe',
  theTrainerBeaten: 'the trainer',
  used: '{name} used {move}!',
  missed: 'It missed!',
  strong: "It's super effective!",
  weak: "It's not very effective...",
  fainted: '{name} fainted!',
  go: 'Go, {name}!',
  won: 'You won!',
  beat: 'You beat {trainer}!',
  lost: 'You have no creatures left that can fight...',
} as const;

export type BattleTextId = keyof typeof BATTLE_TEXTS;
/** Gives a battle text with its values in it. */
export type BattleSay = (id: BattleTextId, values?: Record<string, string>) => string;

/** The texts as written (English). */
export const sayInEnglish: BattleSay = (id, values = {}) => BATTLE_TEXTS[id].replace(/\{([a-z]+)\}/g, (all, key: string) => values[key] ?? all);

/** HP at a level from the species' base HP (the classic formula, without individual values). */
export function maxHpFor(baseHp: number, level: number): number {
  return Math.floor((2 * baseHp * level) / 100) + level + 10;
}

/** Any other stat at a level from its base. */
export function statFor(base: number, level: number): number {
  return Math.floor((2 * base * level) / 100) + 5;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : []);

/** A move as a battle uses it. */
export interface BattleMove {
  id: string;
  name: string;
  element: string;
  power: number;
  /** 1..100. */
  accuracy: number;
}

/** When a creature knows no move of the database. */
export const STRUGGLE: BattleMove = { id: '', name: 'Tackle', element: '', power: 40, accuracy: 100 };

/** One creature in a battle. */
export interface Battler {
  /** The party member's uid for the player's side; '' for a foe. */
  uid: string;
  species: string;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  elements: string[];
  moves: BattleMove[];
}

/** What the model needs of the database. */
export interface BattleData {
  species(id: string): PluginRecord | undefined;
  move(id: string): PluginRecord | undefined;
  element(id: string): PluginRecord | undefined;
}

/** The moves a creature of `species` knows at `level`: the last four of its learnset it has reached (Tackle when none). */
export function movesAt(species: PluginRecord | undefined, level: number, data: BattleData): BattleMove[] {
  const learnset = Array.isArray(species?.learnset) ? species.learnset : [];
  const known = learnset
    .filter((e): e is Record<string, unknown> => typeof e === 'object' && e !== null)
    .filter((e) => typeof e.move === 'string' && num(e.level, 1) <= level)
    .sort((a, b) => num(a.level, 1) - num(b.level, 1))
    .flatMap((e) => {
      const m = data.move(e.move as string)
      if (!m || num(m.power, 0) <= 0) return []
      return [{ id: m.id, name: String(m.name ?? m.id), element: typeof m.element === 'string' ? m.element : '', power: num(m.power, 40), accuracy: Math.max(1, Math.min(100, num(m.accuracy, 100))) }]
    });
  const unique = known.filter((m, i) => known.findIndex((k) => k.id === m.id) === i);
  return unique.length > 0 ? unique.slice(-4) : [STRUGGLE];
}

/** A creature of `species` at `level`, at full HP unless `hp` is given. */
export function makeBattler(speciesId: string, level: number, data: BattleData, own?: { uid?: string; nickname?: string; hp?: number }): Battler {
  const species = data.species(speciesId);
  const lv = Math.max(1, Math.round(level));
  const maxHp = maxHpFor(num(species?.hp, 45), lv);
  return {
    uid: own?.uid ?? '',
    species: speciesId,
    name: own?.nickname || String(species?.name ?? speciesId),
    level: lv,
    hp: own?.hp === undefined ? maxHp : Math.max(0, Math.min(maxHp, Math.round(own.hp))),
    maxHp,
    attack: statFor(num(species?.attack, 45), lv),
    defense: statFor(num(species?.defense, 45), lv),
    speed: statFor(num(species?.speed, 45), lv),
    elements: strs(species?.elements),
    moves: movesAt(species, lv, data),
  };
}

/** How strong a move of `element` is against a creature of `targets`: x2 per element it is strong against, x0.5 per weak one. */
export function elementFactor(element: string, targets: readonly string[], data: BattleData): number {
  const record = element ? data.element(element) : undefined;
  if (!record) return 1;
  const strong = strs(record.strongAgainst);
  const weak = strs(record.weakAgainst);
  return targets.reduce((f, t) => f * (strong.includes(t) ? 2 : weak.includes(t) ? 0.5 : 1), 1);
}

/** The damage `move` does from `attacker` to `defender` (at least 1), with `roll` in 0..1 for the 85%-100% spread. */
export function damageOf(attacker: Battler, defender: Battler, move: BattleMove, data: BattleData, roll: number): number {
  const base = Math.floor((((2 * attacker.level) / 5 + 2) * move.power * (attacker.attack / Math.max(1, defender.defense))) / 50) + 2;
  const same = attacker.elements.includes(move.element) && move.element !== '' ? 1.5 : 1;
  return Math.max(1, Math.floor(base * same * elementFactor(move.element, defender.elements, data) * (0.85 + 0.15 * Math.max(0, Math.min(1, roll)))));
}

/** A small seeded random (mulberry32): the same seed plays the same battle. */
export function battleRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type BattleOutcome = 'won' | 'lost';

/** A battle: the player's creatures against the foe's, the first one of each side that can still fight is out. */
export interface BattleState {
  kind: 'trainer' | 'wild';
  /** The trainer's name for "… sent out …" ('' for a wild creature). */
  foeName: string;
  player: Battler[];
  foe: Battler[];
  turn: number;
  log: string[];
  /** Says it in the player's language. */
  say: BattleSay;
  outcome: BattleOutcome | null;
}

export function startBattle(kind: 'trainer' | 'wild', foeName: string, player: Battler[], foe: Battler[], say: BattleSay = sayInEnglish): BattleState {
  const state: BattleState = { kind, foeName, player, foe, turn: 0, log: [], say, outcome: null };
  const first = active(foe);
  if (first) state.log.push(kind === 'wild' ? say('wild', { name: first.name }) : say('sentOut', { trainer: foeName || say('theTrainer'), name: first.name }));
  settle(state);
  return state;
}

/** The creature that is out on a side (the first that can still fight). */
export const active = (side: readonly Battler[]): Battler | undefined => side.find((b) => b.hp > 0);

function settle(state: BattleState): void {
  if (!active(state.player)) state.outcome = 'lost';
  else if (!active(state.foe)) state.outcome = 'won';
}

/** The foe's choice: its strongest move against the player's creature. */
export function foeMove(foe: Battler, target: Battler, data: BattleData): number {
  let best = 0;
  let bestScore = -1;
  foe.moves.forEach((m, i) => {
    const score = m.power * elementFactor(m.element, target.elements, data) * (m.accuracy / 100);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}

function attack(state: BattleState, by: Battler, target: Battler, move: BattleMove, data: BattleData, random: () => number): void {
  state.log.push(state.say('used', { name: by.name, move: move.name }));
  if (random() * 100 >= move.accuracy) {
    state.log.push(state.say('missed'));
    return;
  }
  const factor = elementFactor(move.element, target.elements, data);
  const dmg = damageOf(by, target, move, data, random());
  target.hp = Math.max(0, target.hp - dmg);
  if (factor > 1) state.log.push(state.say('strong'));
  else if (factor < 1) state.log.push(state.say('weak'));
  if (target.hp === 0) {
    state.log.push(state.say('fainted', { name: target.name }));
    const sides = state.player.includes(target) ? state.player : state.foe;
    const next = active(sides);
    if (next) state.log.push(sides === state.player ? state.say('go', { name: next.name }) : state.say('sentOut', { trainer: state.foeName || state.say('theFoe'), name: next.name }));
  }
}

/**
 * One turn: the player's creature uses its move `moveIndex` and the foe its own pick, the faster first (the player on a
 * tie). Changes `state` in place; does nothing once the battle is over.
 */
export function playTurn(state: BattleState, moveIndex: number, data: BattleData, random: () => number): void {
  if (state.outcome) return;
  const mine = active(state.player)!;
  const theirs = active(state.foe)!;
  state.turn++;
  const myMove = mine.moves[Math.max(0, Math.min(mine.moves.length - 1, Math.floor(moveIndex)))] ?? STRUGGLE;
  const theirMove = theirs.moves[foeMove(theirs, mine, data)] ?? STRUGGLE;
  const order: Array<[Battler, Battler, BattleMove]> = mine.speed >= theirs.speed ? [[mine, theirs, myMove], [theirs, mine, theirMove]] : [[theirs, mine, theirMove], [mine, theirs, myMove]];
  for (const [by, target, move] of order) {
    if (by.hp <= 0 || target.hp <= 0) continue;
    attack(state, by, target, move, data, random);
  }
  settle(state);
  if (state.outcome === 'won') state.log.push(state.kind === 'wild' ? state.say('won') : state.say('beat', { trainer: state.foeName || state.say('theTrainerBeaten') }));
  if (state.outcome === 'lost') state.log.push(state.say('lost'));
}

/** Plays the battle to its end, the player always picking its strongest move (a game without the battle scene, tests). */
export function autoBattle(state: BattleState, data: BattleData, random: () => number, maxTurns = 200): BattleOutcome {
  while (!state.outcome && state.turn < maxTurns) {
    const mine = active(state.player)!;
    playTurn(state, foeMove(mine, active(state.foe)!, data), data, random);
  }
  return state.outcome ?? 'lost';
}
