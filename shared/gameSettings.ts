// Game settings: the values the author tunes in the editor (Game Settings page) and the game reads at boot.
// Stored in `project/game-settings.json`, copied to `game/public/data/settings.json` by the asset sync.
// The schema below is the single source: the editor builds its form from it, the game and the sync clamp
// whatever they read with `normalizeGameSettings`, so a hand-edited or old file can never break either side.
// Pure: no DOM or Node imports.

import { isRecord } from './engine/util.ts'
import { normalizeLanguages, type Language } from './text/languages.ts'
import { CLASSIC_THEME, DEFAULT_UI, normalizeThemes, type UiSettings, type UiTheme } from './uiTheme.ts'
import { defaultInputMap, normalizeInputMap, type InputAction } from './inputMap.ts'

export interface DisplaySettings {
  /** How many tiles fit across the screen; the height follows at 16:9. */
  visibleTilesX: number
  /** Scale the picture by whole numbers only (sharpest pixels, black bars around it). */
  integerScaling: boolean
  /** Snap what is drawn to screen pixels (hides seams between tiles). */
  pixelSnapping: boolean
  /** Frames drawn per second at most; 0 = as fast as the screen refreshes. */
  maxFps: number
}

export interface CameraSettings {
  /** Seconds the camera takes to catch up with the player; 0 = locked to the player. */
  followLag: number
}

export interface MovementSettings {
  /** Walk from tile to tile (otherwise free movement; the T key switches while playing). */
  tileBased: boolean
  /** Default walking speed in pixels per second. */
  playerSpeed: number
  /** Milliseconds a direction key is held before the player walks (a shorter tap only turns). */
  turnDelayMs: number
}

export interface SunSettings {
  /** Shadow Bodies throw shadows. */
  shadows: boolean
  /** The hour of the day the game starts at (scripts move it with `game.sun.hour`). */
  startHour: number
  /** How dark a shadow is at midday, 0..1. */
  darkness: number
  /** The moon's shadows next to the sun's, 0..1. */
  moon: number
  /** The longest a shadow gets, times the height of what throws it. */
  maxLength: number
  /** How far shadows fall toward the viewer per pixel of height; negative = away, behind things. */
  tilt: number
  /** How soft the edge of an outline's shadow gets away from its foot; 0 = sharp. */
  softness: number
  /** Characters (every entity with a sprite) throw the shadow of their outline too. */
  characters: boolean
}

export interface SoundSettings {
  /** 0..1: everything, then each group (shared/audio.ts). */
  master: number
  music: number
  sounds: number
  ambience: number
  voices: number
  /** How loud music and ambience stay during a dialogue. */
  duck: number
  menuMuffle: boolean
  /** How far to the side a sound at the edge of the screen is. */
  pan: number
  /** Volume of footsteps, and whether other characters' are heard. */
  steps: number
  othersSteps: boolean
  /** Sound ids; '' = none. */
  text: string
  bump: string
  menuMove: string
  menuPick: string
  menuClose: string
}

export interface PlayerSettings {
  /** What `{player}` is in texts, until the game variable `playerName` holds another. */
  name: string
  /** The scene the player is made from (its id in project/scenes); '' or one the game does not have = the built-in player. */
  scene: string
}

export interface ControlsSettings {
  /** The Input Map: named actions and their keys (shared/inputMap.ts). */
  actions: InputAction[]
}

export interface TextSettings {
  /** The languages of the game; the first is the one the author writes in (shared/text/languages.ts). */
  languages: Language[]
}

export interface GameSettings {
  display: DisplaySettings
  camera: CameraSettings
  movement: MovementSettings
  player: PlayerSettings
  sun: SunSettings
  sound: SoundSettings
  controls: ControlsSettings
  text: TextSettings
  /** How the windows look: the theme and the project's own ones (shared/uiTheme.ts). */
  ui: UiSettings
}

export type SettingCategoryId = keyof GameSettings

interface FieldBase {
  key: string
  label: string
  /** Shown in the (i) next to the label. */
  info: string
}

export interface NumberSetting extends FieldBase {
  kind: 'number'
  default: number
  min: number
  max: number
  step: number
  unit?: string
}

export interface ToggleSetting extends FieldBase {
  kind: 'toggle'
  default: boolean
}

/**
 * A name picked from what the project has: a scene (`pick: 'scene'`, its id), a script (`pick: 'script'`, its id; only those
 * implementing `hook` are offered when it is given), a time profile (`pick: 'lookProfile'`, project/looks.json), a UI theme
 * (`pick: 'uiTheme'`, the ones of these settings) or a sound (`pick: 'sound'`, project/audio). '' = none.
 */
export interface PickSetting extends FieldBase {
  kind: 'pick'
  default: string
  pick: 'scene' | 'script' | 'lookProfile' | 'uiTheme' | 'sound'
  /** With `pick: 'script'`: the hook (`<pluginId>.<name>`) the script implements. */
  hook?: string
  /** What '' is called in the list (default "None"). */
  none?: string
}

/** A short text typed in. */
export interface TextSetting extends FieldBase {
  kind: 'text'
  default: string
  maxLength: number
  placeholder?: string
}

export type SettingField = NumberSetting | ToggleSetting | PickSetting | TextSetting

/** A setting's value as stored. */
export type SettingValue = number | boolean | string

/** The Input Map (Game Settings only, plugins cannot declare one): the actions and their keys, cleaned by `normalizeInputMap`. */
export interface InputMapSetting extends FieldBase {
  kind: 'inputMap'
}

/** The game's languages (Game Settings only), cleaned by `normalizeLanguages`. */
export interface LanguagesSetting extends FieldBase {
  kind: 'languages'
}

/** The project's UI themes (Game Settings only), cleaned by `normalizeThemes`. */
export interface UiThemesSetting extends FieldBase {
  kind: 'uiThemes'
}

/** A row of the game settings: a plain setting, the Input Map, the languages or the UI themes. */
export type GameSettingField = SettingField | InputMapSetting | LanguagesSetting | UiThemesSetting

/** A game setting's value as stored. */
export type GameSettingValue = SettingValue | InputAction[] | Language[] | UiTheme[]

export interface SettingCategory {
  id: SettingCategoryId
  label: string
  description: string
  fields: GameSettingField[]
}

/** The view is always this shape: tiles across x this ratio = tiles down. */
export const VIEW_ASPECT = 16 / 9

export const GAME_SETTINGS_SCHEMA: SettingCategory[] = [
  {
    id: 'display',
    label: 'View',
    description: 'How much of the world is on screen and how it is scaled to the window.',
    fields: [
      {
        key: 'visibleTilesX',
        kind: 'number',
        label: 'Tiles across',
        info: 'How many 32 px tiles fit across the screen. The view is always 16:9, so 32 tiles across shows 18 down. Larger numbers show more of the world, smaller ones zoom in.',
        default: 32,
        min: 16,
        max: 64,
        step: 1,
        unit: 'tiles',
      },
      {
        key: 'integerScaling',
        kind: 'toggle',
        label: 'Whole-number scaling',
        info: 'Scale the picture by 1x, 2x, 3x... only. Pixels stay perfectly even, but the window usually has black bars. Off fills the window at any size.',
        default: false,
      },
      {
        key: 'pixelSnapping',
        kind: 'toggle',
        label: 'Snap to screen pixels',
        info: 'Rounds every position to whole pixels of the picture. Off lets things move in finer steps, which looks smoother (most noticeable when the window is bigger than the view); turn it on if thin lines show between tiles.',
        default: false,
      },
      {
        key: 'maxFps',
        kind: 'number',
        label: 'Frame rate limit',
        info: 'Frames drawn per second at most. Movement and the camera do not depend on it. On a 120-165 Hz screen the game otherwise draws two or three times as often, which keeps the graphics card busy for little visible gain. The game draws on the whole number of screen refreshes closest to the limit, so motion stays even (for 60: 72 fps on a 144 Hz screen, 55 on 165 Hz). 0 draws on every refresh.',
        default: 60,
        min: 0,
        max: 240,
        step: 1,
        unit: 'fps',
      },
    ],
  },
  {
    id: 'camera',
    label: 'Camera',
    description: 'How the view follows the player.',
    fields: [
      {
        key: 'followLag',
        kind: 'number',
        label: 'Follow lag',
        info: 'How long the camera takes to catch up with the player. 0 keeps the player exactly in the middle; around 0.1 softens starting and stopping.',
        default: 0.08,
        min: 0,
        max: 0.5,
        step: 0.01,
        unit: 's',
      },
    ],
  },
  {
    id: 'movement',
    label: 'Movement',
    description: 'How characters walk.',
    fields: [
      {
        key: 'tileBased',
        kind: 'toggle',
        label: 'Tile-based movement',
        info: 'Characters walk from one tile to the next. Off lets the player move freely in any direction (the T key switches this while playing).',
        default: true,
      },
      {
        key: 'playerSpeed',
        kind: 'number',
        label: 'Walking speed',
        info: 'Pixels per second for the player and for characters that have no speed of their own. A tile is 32 px, so 200 is about six tiles a second.',
        default: 200,
        min: 40,
        max: 600,
        step: 10,
        unit: 'px/s',
      },
      {
        key: 'turnDelayMs',
        kind: 'number',
        label: 'Turn delay',
        info: 'How long a direction key has to be held before the player walks. A shorter tap only turns to face that way. 0 walks immediately.',
        default: 50,
        min: 0,
        max: 300,
        step: 10,
        unit: 'ms',
      },
    ],
  },
  {
    id: 'player',
    label: 'Player',
    description: 'Who the player is.',
    fields: [
      {
        key: 'name',
        kind: 'text',
        label: 'Name',
        info: 'What {player} in a text shows. A game that asks for a name sets the game variable playerName (a text): once it holds something, {player} shows that.',
        default: 'Player',
        maxLength: 24,
      },
      {
        key: 'scene',
        kind: 'pick',
        pick: 'scene',
        label: 'Player scene',
        info: 'The scene the game makes the player from on every map: its root Node is the player (it gets the player controller and the "player" group); what the scene holds comes along. Edit the scene (Scenes list in the Maps panel) to change the player\'s sprite, collider, components or script. Built-in player (or a scene the game does not have): the classic one, characters/player with a 16x8 collider.',
        default: 'player',
        none: 'Built-in player',
      },
    ],
  },
  {
    id: 'sun',
    label: 'Sun and shadows',
    description: 'The shadows of nodes with a Shadow Body. They turn and stretch with the hour of the day.',
    fields: [
      {
        key: 'shadows',
        kind: 'toggle',
        label: 'Shadows',
        info: 'Nodes with a Shadow Body (Properties > Add component) throw shadows. Needs WebGL: with the canvas renderer there are none.',
        default: true,
      },
      {
        key: 'startHour',
        kind: 'number',
        label: 'Hour of the day',
        info: 'The hour the shadows are drawn for, in the editor and when the game starts. The sun is up from 6 to 18 (it rises on the right, so morning shadows fall to the left), the moon from 18 to 6. Scripts change it with game.sun.hour; the clock autoload does, so with it the shadows follow the clock.',
        default: 15,
        min: 0,
        max: 23.75,
        step: 0.25,
        unit: 'h',
      },
      {
        key: 'darkness',
        kind: 'number',
        label: 'Darkness',
        info: 'How dark a shadow is while the sun is well up. 0 is invisible, 1 is black. Shadows fade out at sunrise and sunset.',
        default: 0.4,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'moon',
        kind: 'number',
        label: 'Moon shadows',
        info: 'How strong the shadows are at night next to the day. 0: none at night.',
        default: 0.45,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'maxLength',
        kind: 'number',
        label: 'Longest shadow',
        info: 'Shadows get longer as the sun goes down. This is the longest they get, times the height of what throws them.',
        default: 1.6,
        min: 0.2,
        max: 4,
        step: 0.1,
        unit: 'x',
      },
      {
        key: 'tilt',
        kind: 'number',
        label: 'Fall',
        info: 'Which way shadows lean on top of left and right, per pixel of height. Negative: away from you, behind things, so front walls stay lit. Positive: toward you, in front of things; front walls are then in the shade.',
        default: -0.35,
        min: -1.5,
        max: 1.5,
        step: 0.05,
      },
      {
        key: 'softness',
        kind: 'number',
        label: 'Softness',
        info: 'How soft the shadows of sprite outlines are: sharp at the foot, softer the higher the part that throws them. 0: sharp everywhere. The shadows of blocks are always sharp.',
        default: 1,
        min: 0,
        max: 3,
        step: 0.1,
      },
      {
        key: 'characters',
        kind: 'toggle',
        label: 'Characters',
        info: 'The player and every other entity with a sprite throw their own shadow, without a Shadow Body. Off is right for maps that are indoors; a script can switch it on for one map (game.sun.use).',
        default: false,
      },
    ],
  },
  {
    id: 'sound',
    label: 'Sound',
    description: 'How loud the game is and the sounds that belong to no map. Import and set up sounds in Database > Audio.',
    fields: [
      {
        key: 'master',
        kind: 'number',
        label: 'Volume',
        info: 'Of everything. This and the four below are where the game starts; the player changes them in the menu (Settings), and their choice is kept in the browser.',
        default: 1,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'music',
        kind: 'number',
        label: 'Music',
        info: 'The volume of the group Music.',
        default: 0.8,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'sounds',
        kind: 'number',
        label: 'Sounds',
        info: 'The volume of the group Sounds: effects, footsteps, the menu.',
        default: 1,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'ambience',
        kind: 'number',
        label: 'Ambience',
        info: 'The volume of the group Ambience: wind, rain, a river.',
        default: 0.8,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'voices',
        kind: 'number',
        label: 'Voices',
        info: 'The volume of the group Voices: speech and cries.',
        default: 1,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'duck',
        kind: 'number',
        label: 'Music while talking',
        info: 'How loud music and ambience stay while a dialogue box is open. 1: as loud as always.',
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'menuMuffle',
        kind: 'toggle',
        label: 'Muffled in the menu',
        info: 'While the menu is open the game sounds as if through a wall.',
        default: true,
      },
      {
        key: 'pan',
        kind: 'number',
        label: 'Left and right',
        info: 'How far to one side a sound at the edge of the screen is. 0: always in the middle; 1: in one ear only, which is unpleasant with headphones.',
        default: 0.6,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'steps',
        kind: 'number',
        label: 'Footsteps',
        info: 'How loud footsteps are. Which sound a step makes on which ground is set in Database > Audio > Footsteps. 0: none.',
        default: 0.6,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'othersSteps',
        kind: 'toggle',
        label: 'Footsteps of others',
        info: 'Characters that walk near the player are heard too, from where they are.',
        default: true,
      },
      {
        key: 'text',
        kind: 'pick',
        pick: 'sound',
        label: 'Text',
        info: 'A short blip when a text, or its next page, appears in the dialogue box.',
        default: '',
      },
      {
        key: 'bump',
        kind: 'pick',
        pick: 'sound',
        label: 'Bump',
        info: 'When the player walks against something.',
        default: '',
      },
      {
        key: 'menuMove',
        kind: 'pick',
        pick: 'sound',
        label: 'Menu: move',
        info: 'When another row of the menu or a choice is selected.',
        default: '',
      },
      {
        key: 'menuPick',
        kind: 'pick',
        pick: 'sound',
        label: 'Menu: choose',
        info: 'When something is chosen, and when the menu opens.',
        default: '',
      },
      {
        key: 'menuClose',
        kind: 'pick',
        pick: 'sound',
        label: 'Menu: close',
        info: 'When the menu closes.',
        default: '',
      },
    ],
  },
  {
    id: 'controls',
    label: 'Controls',
    description: 'The Input Map: named actions and the keys that press them, as in Godot. The game walks with up / down / left / right, talks with action, closes with cancel, opens the menu with menu and runs while run is held. Add actions of your own (jump, inventory) for scripts (game.input.on(\'jump\')) and the On Input event node.',
    fields: [
      {
        key: 'actions',
        kind: 'inputMap',
        label: 'Input map',
        info: 'Each action is pressed by any of its keys; a key may press several actions. The built-in actions cannot be renamed or removed, only rebound. Click + on a row and press the key to add (any key, Escape too; a click anywhere stops); the x on a key removes it. Custom action names are lower case: letters, digits and _.',
      },
    ],
  },
  {
    id: 'text',
    label: 'Languages',
    description: 'The languages the player can pick in the game menu.',
    fields: [
      {
        key: 'languages',
        kind: 'languages',
        label: 'Languages',
        info: 'The first is the one you write in. Every other one gets a column in Database › Translations; a text without a translation shows as you wrote it. The game font has the letters of the European languages written in the Latin alphabet; others need another font.',
      },
    ],
  },
  {
    id: 'ui',
    label: 'Windows',
    description: 'How the dialogue box, choices, the game menu and the windows of plugins look.',
    fields: [
      {
        key: 'theme',
        kind: 'pick',
        pick: 'uiTheme',
        label: 'Theme',
        info: 'The colours, frames and layout of every window. Classic is drawn from colours; a theme can also use pictures cut in nine, whose corners keep their shape at any size.',
        default: DEFAULT_UI.theme,
        none: CLASSIC_THEME.name,
      },
      {
        key: 'playerPicks',
        kind: 'toggle',
        label: 'The player can change it',
        info: 'Lists the themes in the game menu under Settings. What the player picks is kept in the browser.',
        default: DEFAULT_UI.playerPicks,
      },
      {
        key: 'themes',
        kind: 'uiThemes',
        label: 'Themes',
        info: 'The themes of this project beside Classic.',
      },
    ],
  },
]

type Bag = Record<string, unknown>

/** A setting of any kind, cleaned; the whole category's bag comes along for the Input Map. */
function cleanField(f: GameSettingField, bag: Bag): GameSettingValue {
  // The Input Map reads the whole category: before it, `controls` held one key for action, menu and run.
  if (f.kind === 'inputMap') return normalizeInputMap(bag)
  if (f.kind === 'languages') return normalizeLanguages(bag[f.key])
  if (f.kind === 'uiThemes') return normalizeThemes(bag[f.key])
  return cleanSettingValue(bag[f.key], f)
}

/** The settings of a fresh project. */
export function defaultGameSettings(): GameSettings {
  const out: Record<string, Bag> = {}
  for (const cat of GAME_SETTINGS_SCHEMA) {
    out[cat.id] = {}
    for (const f of cat.fields) out[cat.id][f.key] = f.kind === 'inputMap' ? defaultInputMap() : cleanField(f, {})
  }
  return out as unknown as GameSettings
}

/** One setting value from anything: a number clamped and put on its step grid, a switch as is; anything else is the default. */
export function cleanSettingValue(value: unknown, f: SettingField): SettingValue {
  if (f.kind === 'number') return cleanNumber(value, f)
  if (f.kind === 'text') return typeof value === 'string' ? value.trim().slice(0, f.maxLength) : f.default
  if (f.kind === 'pick') return typeof value === 'string' ? value.trim() : f.default
  return typeof value === 'boolean' ? value : f.default
}

/** A flat bag of settings with exactly the given fields, each cleaned (plugin settings use it too). */
export function cleanSettingsBag(fields: readonly SettingField[], raw: unknown): Record<string, SettingValue> {
  const bag = isRecord(raw) ? raw : {}
  const out: Record<string, SettingValue> = {}
  for (const f of fields) out[f.key] = cleanSettingValue(bag[f.key], f)
  return out
}

function cleanNumber(value: unknown, f: NumberSetting): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return f.default
  const clamped = Math.min(f.max, Math.max(f.min, value))
  // snap to the step grid (and drop float noise such as 0.07999999)
  const steps = Math.round((clamped - f.min) / f.step)
  const snapped = f.min + steps * f.step
  return Math.min(f.max, Number(snapped.toFixed(6)))
}

/** A usable GameSettings from anything: unknown keys are dropped, bad or missing values fall back to the default, numbers are clamped. */
export function normalizeGameSettings(raw: unknown): GameSettings {
  const src = isRecord(raw) ? raw : {}
  const out: Record<string, Bag> = {}
  for (const cat of GAME_SETTINGS_SCHEMA) {
    const bag = isRecord(src[cat.id]) ? (src[cat.id] as Bag) : {}
    out[cat.id] = {}
    for (const f of cat.fields) out[cat.id][f.key] = cleanField(f, bag)
  }
  return out as unknown as GameSettings
}

/** The settings with one value replaced (and cleaned). */
export function withSetting(settings: GameSettings, category: SettingCategoryId, key: string, value: GameSettingValue): GameSettings {
  return normalizeGameSettings({ ...settings, [category]: { ...settings[category], [key]: value } })
}

/** Size of the view in world pixels for a tile count: 32 px tiles, 16:9. */
export function viewSizeForTiles(tilesX: number, tileSize = 32): { width: number; height: number } {
  const width = Math.round(tilesX * tileSize)
  return { width, height: Math.round(width / VIEW_ASPECT) }
}
