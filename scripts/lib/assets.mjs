// Library behind scripts/sync-assets.mjs: turns the authored project (project/database/characters,
// project/graphics, project/database.json, project/tilesets, project/common) into what the game loads
// from game/public:
//
//   graphics/<graphicId>                copies of every graphic some character refers to (project/graphics/<graphicId>)
//   graphics/<graphicId>.png            for a GIF graphic ("sprites/boss/idle.gif"): the PNG sheet of its frames (shared/gifSheet.ts),
//                                       which is what the game loads; the game never decodes GIFs
//   graphics/<graphicId>                (also) every picture an image layer of a project map places, copied once
//   graphics/tilesets/<name>.png        project tilesets the game does not have yet (never overwritten, see --force)
//   data/characters.json                CharacterManifest (shared/engine/graphics.ts): every character + web-relative sheet URLs
//   data/database.json                  the global switches / variables
//   data/settings.json                  the game settings (project/game-settings.json, cleaned; the defaults without one)
//   data/common.json                    the common events (project/common/<id>.json), sorted by id
//   data/texts.json                     the dialogues (project/dialogues/<id>.json) and speakers (project/speakers.json), docs/dialogues.md
//   data/translations/<language>.json   the translations of each language of the settings (project/translations/<language>.json)
//   graphics/<graphicId>                (also) the portraits of the speakers and the pictures of the UI themes
//   data/tilesets.json                  every tileset PNG the game has (name = file stem)
//   data/looks.json                     the time profiles (project/looks.json, cleaned; the default profiles without one)
//   data/shaders.json + shaders/<id>.frag  the user shaders of looks (project/shaders/**/*.frag)
//   data/plugins.json                   the enabled plugins with their settings and records (project/plugins.json +
//                                       project/plugins/<pluginId>/<collectionId>.json, cleaned; see docs/plugins.md)
//   audio/<path> + data/audio.json      every sound (project/audio/**) and what project/audio.json says about it (see audio.mjs)
//   data/map-groups.json                the map groups (project/map-groups.json) with each grouped map's box by game id
//   data/autoloads.json                 the scripts that live for the whole game (project/autoloads.json, cleaned, then the
//                                       autoloads of the enabled script packs)
//   data/packs.json                     the script packs (folders with a pack.ts) with their settings (project/packs.json)
//   data/scenes.json + scenes/<id>.json what each scene spawns at runtime (game.spawn, Spawn Scene)
//   data/scene-maps/<id>.json           the map each scene is played on (?scene=<id>, the editor's Play button)
//   data/resources.json + resources/<id>.json  the records of the resource tables scripts declare (project/resources/<id>.json,
//                                       cleaned against the definitions the scripts' metadata gives, see docs/game-runtime.md "Scripts")
//   (outside game/public) game/src/project-scripts/**   copies of project/scripts/**/*.ts, which the game bundles; a
//                                       project/scripts/tsconfig.json is written once when missing
//
// Planning (planSync) is pure: it reads, validates and compares, and never writes. applyPlan writes.
// Output is deterministic (sorted, no timestamps) so `--check` can guard committed output against drift.
// Maps are never touched (see export-maps.mjs).

import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import { readPngSize } from '../../shared/png.ts'
import { gifSheetFile } from '../../shared/gifSheet.ts'
import { picturesOfMap } from '../../shared/sceneTreeMigrate.ts'
import { normalizeGameSettings } from '../../shared/gameSettings.ts'
import { themePictures } from '../../shared/uiTheme.ts'
import { cleanLooksFile } from '../../shared/look/schema.ts'
import { INSTALLED_PLUGINS } from '../../shared/plugins/installed.ts'
import { buildPluginBundle, checkPlugins, checkRecordReferences, collectionKey, normalizePluginProject, normalizeRecords } from '../../shared/plugins/registry.ts'
import {
  buildCharacterManifest,
  buildCommonManifest,
  buildDatabaseManifest,
  characterGraphics,
  findCommonCycles,
  graphicUrl,
  isGifGraphicId,
  isValidCharacterId,
  isValidGraphicId,
  validateCharacterSet,
  validateDatabaseStrict,
} from './assets-validate.mjs'
import { atomicWriteFile } from './atomicWrite.mjs'
import { AUDIO_OUT, loadAudio } from './audio.mjs'
import { readDialogues } from './dialogues.mjs'
import { listScriptFiles, readScriptMetadataSync, resourceDefsOf, scriptIdOf } from './script-meta.mjs'
import { loadSceneEntries, loadTilesets, slugify } from './maps.mjs'
import { convertEditorMapToTiled, exportSceneEntities } from '../../shared/mapExport.ts'
import { PLAY_START_PROPERTY, mapSceneMapId, playMapOfScene } from '../../shared/mapScene.ts'
import { cleanGroupRef, gameMapGroups, normalizeMapGroups, overlappingMaps } from '../../shared/mapGroups.ts'
import { resolverOf } from '../../shared/scenes.ts'
import { normalizeSpeakers, setLoadedDialogues } from '../../shared/text/dialogues.ts'
import { gameTranslations, normalizeTranslations } from '../../shared/text/languages.ts'
import { autoloadsWithPacks, cleanPacksFile, gamePacks, packIdOfScript } from '../../shared/script/packs.ts'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const STATUS = Object.freeze({
  UNCHANGED: 'unchanged',
  CREATE: 'create', // generated file missing
  UPDATE: 'update', // generated file differs from what the project produces
  STALE: 'stale', // generated file the project no longer produces
  DIFFERS: 'differs', // an existing game tileset that differs from the project copy: kept unless --force
})
const DRIFT = new Set([STATUS.CREATE, STATUS.UPDATE, STATUS.STALE])

export const GRAPHICS_OUT = 'graphics'
export const CHARACTERS_SRC = 'database/characters'
export const GRAPHICS_SRC = 'graphics'
export const TILESETS_OUT = 'graphics/tilesets'
export const SHADERS_DIR = 'shaders'
export const SCRIPTS_SRC = 'scripts'
export const AUTOLOADS_FILE = 'autoloads.json'
export const PACKS_FILE = 'packs.json'
export const MAP_GROUPS_FILE = 'map-groups.json'
export const SPEAKERS_FILE = 'speakers.json'
export const TRANSLATIONS_SRC = 'translations'
export const TRANSLATIONS_OUT = 'data/translations'
export const RESOURCES_SRC = 'resources'
export const RESOURCES_OUT = 'data/resources'
export const SCENES_SRC = 'scenes'
export const SCENES_OUT = 'data/scenes'
export const SCENE_MAPS_OUT = 'data/scene-maps'
export const SCRIPTS_OUT_NAME = 'project-scripts'
/** Written next to the copies so nobody edits them by hand. */
export const SCRIPTS_README = `# project-scripts (generated)

Copies of \`project/scripts/**/*.ts\`, written by \`npm run assets:sync\` (and by the editor when it saves a script).
The game bundles them with \`import.meta.glob\` (src/scripting/projectScripts.ts). Edit the scripts in \`project/scripts/\`,
never here: the next sync replaces these files and removes the ones the project no longer has.
`
/** What the author's IDE reads (\`project/scripts/tsconfig.json\`, written once): \`elementals\` is the SDK in shared/script. */
export const SCRIPTS_TSCONFIG = {
  compilerOptions: {
    target: 'ES2023',
    module: 'ESNext',
    moduleResolution: 'bundler',
    lib: ['ES2023'],
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    allowImportingTsExtensions: true,
    verbatimModuleSyntax: true,
    erasableSyntaxOnly: true,
    baseUrl: '.',
    paths: { elementals: ['../../shared/script/index.ts'], 'elementals/testing': ['../../shared/script/testing.ts'] },
  },
  include: ['./**/*.ts'],
}

export function defaultPaths() {
  const gameDir = path.join(REPO_ROOT, 'game')
  return { projectDir: path.join(REPO_ROOT, 'project'), gameDir, publicDir: path.join(gameDir, 'public'), scriptsOutDir: path.join(gameDir, 'src', SCRIPTS_OUT_NAME) }
}

/** Where the scripts are copied for a public dir: `<game>/src/project-scripts` when it sits in a game package, else nowhere (null). */
export function scriptsOutDirOf(publicDir) {
  const src = path.join(path.dirname(publicDir), 'src')
  return path.basename(publicDir) === 'public' && fs.existsSync(src) ? path.join(src, SCRIPTS_OUT_NAME) : null
}

const posix = (p) => p.split(path.sep).join('/')
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const toJson = (value) => JSON.stringify(value, null, 2) + '\n'

/** Where a graphic lands below graphics/: the file itself, or for a GIF the sheet generated from it. */
export const graphicOutputName = (id) => (isGifGraphicId(id) ? `${id}.png` : id)

/** Recursive sorted listing of files below `dir` (absolute paths); missing dir -> []. Dot entries are skipped. */
export function listFilesDeep(dir, filter = () => true) {
  const out = []
  const walk = (d) => {
    let entries
    try {
      entries = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries.sort((a, b) => byName(a.name, b.name))) {
      if (e.name.startsWith('.')) continue
      const full = path.join(d, e.name)
      if (e.isDirectory()) walk(full)
      else if (e.isFile() && filter(full)) out.push(full)
    }
  }
  walk(dir)
  return out
}

// ── pictures placed on image layers ────────────────────────────────────────

/**
 * Pictures that the project's maps and scenes place (`graphicId`, one file each however many crops use it):
 * { id: Buffer }. Ids that are invalid or missing are reported, not copied.
 */
export function loadMapPictures(projectDir) {
  const pictures = {}
  const warnings = []
  const graphicsDir = path.join(projectDir, GRAPHICS_SRC)
  // The maps, and the scenes (placed in maps as instances, spawned, played or exported as map scenes): a scene file is read as a map of its root.
  const files = [
    ...listFilesDeep(path.join(projectDir, 'maps'), (f) => f.endsWith('.json')).map((full) => ({ full, scene: false })),
    ...listFilesDeep(path.join(projectDir, SCENES_SRC), (f) => f.endsWith('.json')).map((full) => ({ full, scene: true })),
  ]
  for (const { full, scene } of files) {
    const rel = posix(path.relative(projectDir, full))
    let map
    try {
      const raw = JSON.parse(fs.readFileSync(full, 'utf8'))
      map = scene ? (raw && typeof raw === 'object' && raw.root ? { schemaVersion: raw.schemaVersion, nodes: [raw.root] } : null) : raw
    } catch {
      continue // maps:check reports unreadable maps
    }
    if (!map) continue
    // Pictures are nodes of the map's tree (schema 6); a schema 5 map's `images` are read through the same migration.
    for (const item of picturesOfMap(map)) {
      const id = item.graphicId
      if (typeof id !== 'string' || pictures[id] !== undefined) continue
      if (!isValidGraphicId(id)) {
        warnings.push(`${rel}: image "${id}" is not a valid graphic id`)
        continue
      }
      if (isGifGraphicId(id)) {
        warnings.push(`${rel}: picture "${id}" is a GIF animation; image layers place still pictures (an entity can play it through a sprite)`)
        continue
      }
      try {
        pictures[id] = fs.readFileSync(path.join(graphicsDir, id))
      } catch (e) {
        if (e.code === 'ENOENT') warnings.push(`${rel}: picture "${id}" is not in the graphics library`)
        else warnings.push(`${rel}: picture "${id}": ${e.message}`)
      }
    }
  }
  return { pictures, warnings }
}

// ── characters + graphics ──────────────────────────────────────────────────

/**
 * Reads and validates every character below `<projectDir>/database/characters` and the graphics they use.
 * Returns { characters: [{ id, def }], graphics: { id: Buffer }, errors, warnings } sorted by id.
 */
export function loadCharacters(projectDir) {
  const charsDir = path.join(projectDir, CHARACTERS_SRC)
  const graphicsDir = path.join(projectDir, GRAPHICS_SRC)
  const characters = []
  const errors = []
  const warnings = []
  for (const file of listFilesDeep(charsDir, (f) => f.endsWith('.json'))) {
    const id = posix(path.relative(charsDir, file)).replace(/\.json$/, '')
    let def
    try {
      def = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (e) {
      errors.push(`character "${id}": not valid JSON: ${e.message}`)
      continue
    }
    if (!isValidCharacterId(id)) {
      errors.push(`character "${id}": invalid id (use "/"-separated names of letters, digits, "_" and "-")`)
      continue
    }
    if (def?.version === 1 || def?.kind !== undefined) {
      errors.push(`character "${id}": this is a v1 sprite.json; run \`npm run assets:migrate\``)
      continue
    }
    characters.push({ id, def })
  }
  characters.sort((a, b) => byName(a.id, b.id))

  // graphics: only the ones characters name (and only valid ids ever touch the disk)
  const graphics = {}
  const sizes = {}
  for (const { def } of characters) {
    const sheets = def && typeof def === 'object' && def.sheets && typeof def.sheets === 'object' ? def.sheets : {}
    for (const sheet of Object.values(sheets)) {
      const image = sheet && typeof sheet === 'object' ? sheet.image : undefined
      if (typeof image !== 'string' || graphics[image] !== undefined || !isValidGraphicId(image)) continue
      try {
        let bytes = fs.readFileSync(path.join(graphicsDir, image))
        // A GIF reaches the game as the PNG sheet of its frames; sheets are checked against the size of that sheet.
        if (isGifGraphicId(image)) bytes = Buffer.from(gifSheetFile(bytes, deflateSync).png)
        sizes[image] = readPngSize(bytes)
        graphics[image] = bytes
      } catch (e) {
        if (e.code !== 'ENOENT') errors.push(`graphic "${image}": ${e.message}`)
      }
    }
  }
  for (const issue of validateCharacterSet(characters, sizes)) {
    if (issue.severity === 'error') errors.push(`character "${issue.id}": ${issue.message}`)
    else if (issue.severity === 'warning') warnings.push(`character "${issue.id}": ${issue.message}`)
  }
  return { characters, graphics, errors, warnings }
}

// ── tilesets ───────────────────────────────────────────────────────────────

/** Project tilesets: every .png below dir (the game folder is flat, so the file stem is the name). */
export function loadProjectTilesets(tilesetsDir) {
  return listFilesDeep(tilesetsDir, (f) => f.toLowerCase().endsWith('.png')).map((full) => ({
    name: path.basename(full, path.extname(full)),
    source: posix(path.relative(tilesetsDir, full)),
    full,
  }))
}

export const PLUGINS_FILE = 'plugins.json'
export const PLUGINS_DIR = 'plugins'

/**
 * The project's plugin data: `plugins.json` (null without one) and every collection file below `plugins/`, by
 * `<pluginId>.<collectionId>`. Files of plugins or collections that are not installed are reported and left alone.
 */
export function loadPluginData(projectDir, manifests = INSTALLED_PLUGINS) {
  const errors = []
  const warnings = []
  let project = null
  const bytes = readIfExists(path.join(projectDir, PLUGINS_FILE))
  if (bytes !== null) {
    try {
      project = JSON.parse(bytes.toString('utf8'))
    } catch (e) {
      errors.push(`${PLUGINS_FILE}: not valid JSON: ${e.message}`)
    }
  }
  const collections = {}
  const root = path.join(projectDir, PLUGINS_DIR)
  for (const full of listFilesDeep(root, (f) => f.endsWith('.json'))) {
    const rel = posix(path.relative(root, full))
    const parts = rel.replace(/\.json$/, '').split('/')
    const plugin = manifests.find((m) => m.id === parts[0])
    const collection = parts.length === 2 ? plugin?.collections?.find((c) => c.id === parts[1]) : undefined
    if (!collection) {
      warnings.push(`plugins/${rel}: no installed plugin has this collection (left as it is)`)
      continue
    }
    try {
      collections[collectionKey(plugin.id, collection.id)] = JSON.parse(fs.readFileSync(full, 'utf8'))
    } catch (e) {
      errors.push(`plugins/${rel}: not valid JSON: ${e.message}`)
    }
  }
  return { project, collections, errors, warnings }
}

/** The pictures the UI themes draw their windows with ({ graphic id: Buffer }). */
export function loadThemePictures(projectDir, themes) {
  const pictures = {}
  const warnings = []
  for (const theme of themes) {
    for (const id of themePictures(theme)) {
      if (pictures[id] !== undefined) continue
      const bytes = isValidGraphicId(id) && !isGifGraphicId(id) ? readIfExists(path.join(projectDir, GRAPHICS_SRC, id)) : null
      if (bytes) pictures[id] = bytes
      else warnings.push(`game-settings.json: the picture "${id}" of the theme "${theme.name}" is not a picture of the graphics library`)
    }
  }
  return { pictures, warnings }
}

/** The dialogues (sorted by id), the speakers and the pictures of their portraits ({ graphic id: Buffer }). */
export function loadTexts(projectDir) {
  const { dialogues, errors } = readDialogues(projectDir)
  const warnings = []
  let speakers = []
  const bytes = readIfExists(path.join(projectDir, SPEAKERS_FILE))
  if (bytes !== null) {
    try {
      speakers = normalizeSpeakers(JSON.parse(bytes.toString('utf8')))
    } catch (e) {
      errors.push(`${SPEAKERS_FILE}: not valid JSON: ${e.message}`)
    }
  }
  const portraits = {}
  for (const s of speakers) {
    const id = s.portrait
    if (!id || portraits[id] !== undefined) continue
    const picture = isValidGraphicId(id) && !isGifGraphicId(id) ? readIfExists(path.join(projectDir, GRAPHICS_SRC, id)) : null
    if (picture) portraits[id] = picture
    else warnings.push(`${SPEAKERS_FILE}: the portrait "${id}" of "${s.name}" is not a picture of the graphics library`)
  }
  // A portrait the game would not find is left out, so it draws the box without one.
  speakers = speakers.map(({ portrait, ...s }) => (portrait && portraits[portrait] ? { ...s, portrait } : s))
  return { dialogues, speakers, portraits, errors, warnings }
}

function readIfExists(file) {
  try {
    return fs.readFileSync(file)
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}

// ── planning ───────────────────────────────────────────────────────────────

/**
 * Computes every output file and compares it with what is on disk. Pure: nothing is written.
 * Returns { actions: [{ rel, kind, status, content }], errors, warnings }.
 */
export function planSync({ projectDir, publicDir, force = false, scriptsOutDir }) {
  // Scripts are copied below the game's src; without a game package beside the public dir they are left alone (null = off too).
  const scriptsOut = scriptsOutDir === undefined ? scriptsOutDirOf(publicDir) : scriptsOutDir
  const errors = []
  const warnings = []
  const actions = []
  const expected = new Set()

  const add = (rel, kind, content, { protectExisting = false, base = publicDir, track = true, display = rel } = {}) => {
    if (track) expected.add(rel)
    const target = path.join(base, rel)
    const existing = readIfExists(target)
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
    let status
    if (existing === null) status = STATUS.CREATE
    else if (existing.equals(buf)) status = STATUS.UNCHANGED
    else status = protectExisting && !force ? STATUS.DIFFERS : STATUS.UPDATE
    actions.push({ rel: display, kind, status, content: buf, target })
  }

  // characters and the graphics they use
  const chars = loadCharacters(projectDir)
  errors.push(...chars.errors)
  warnings.push(...chars.warnings)
  if (fs.existsSync(path.join(projectDir, 'sprites')) && listFilesDeep(path.join(projectDir, 'sprites'), (f) => f.endsWith('sprite.json')).length > 0) {
    errors.push('project/sprites still holds v1 sprite assets; run `npm run assets:migrate`')
  }
  for (const [id, bytes] of Object.entries(chars.graphics)) add(`${GRAPHICS_OUT}/${graphicOutputName(id)}`, 'graphic', bytes)
  // pictures on image layers (the game draws them from one copy each)
  const placed = loadMapPictures(projectDir)
  warnings.push(...placed.warnings)
  for (const [id, bytes] of Object.entries(placed.pictures)) if (chars.graphics[id] === undefined) add(`${GRAPHICS_OUT}/${id}`, 'graphic', bytes)

  // database
  let database = { version: 1, switches: [], variables: [] }
  const dbBytes = readIfExists(path.join(projectDir, 'database.json'))
  if (dbBytes !== null) {
    try {
      const parsed = JSON.parse(dbBytes.toString('utf8'))
      const problems = validateDatabaseStrict(parsed)
      if (problems.length > 0) problems.forEach((p) => errors.push(`database.json: ${p}`))
      else database = buildDatabaseManifest(parsed)
    } catch (e) {
      errors.push(`database.json: not valid JSON: ${e.message}`)
    }
  } else {
    warnings.push('database.json not found in the project: generating an empty database')
  }

  // game settings: project/game-settings.json cleaned by the shared schema (a project without one gets the defaults)
  let settingsRaw = null
  const settingsBytes = readIfExists(path.join(projectDir, 'game-settings.json'))
  if (settingsBytes !== null) {
    try {
      settingsRaw = JSON.parse(settingsBytes.toString('utf8'))
    } catch (e) {
      errors.push(`game-settings.json: not valid JSON: ${e.message}`)
    }
  }
  const settings = normalizeGameSettings(settingsRaw)

  // pictures of the UI themes (copied below, once the others are known); without one the game draws a plain frame
  const themePics = loadThemePictures(projectDir, settings.ui.themes)
  warnings.push(...themePics.warnings)

  // common events: one project/common/<id>.json each, bundled into data/common.json
  const commonRaw = []
  const commonDir = path.join(projectDir, 'common')
  for (const full of listFilesDeep(commonDir, (f) => f.endsWith('.json'))) {
    const rel = posix(path.relative(projectDir, full))
    try {
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8'))
      if (typeof parsed?.id !== 'string' || parsed.id === '') errors.push(`${rel}: missing "id"`)
      else if (path.basename(full, '.json') !== parsed.id) errors.push(`${rel}: id "${parsed.id}" does not match the file name`)
      else commonRaw.push(parsed)
    } catch (e) {
      errors.push(`${rel}: not valid JSON: ${e.message}`)
    }
  }
  const common = buildCommonManifest(commonRaw)
  for (const id of findCommonCycles(common.events)) errors.push(`common/${id}.json: common events call each other in a loop`)

  // texts: the dialogues and speakers in one file, a file per language of the settings
  const texts = loadTexts(projectDir)
  errors.push(...texts.errors)
  warnings.push(...texts.warnings)
  setLoadedDialogues(texts.dialogues)
  for (const [id, bytes] of Object.entries(texts.portraits)) {
    if (chars.graphics[id] === undefined && placed.pictures[id] === undefined) add(`${GRAPHICS_OUT}/${id}`, 'graphic', bytes)
  }
  for (const [id, bytes] of Object.entries(themePics.pictures)) {
    if (chars.graphics[id] === undefined && placed.pictures[id] === undefined && texts.portraits[id] === undefined) add(`${GRAPHICS_OUT}/${id}`, 'graphic', bytes)
  }
  for (const { id } of settings.text.languages) {
    let raw = null
    const bytes = readIfExists(path.join(projectDir, TRANSLATIONS_SRC, `${id}.json`))
    if (bytes !== null) {
      try {
        raw = JSON.parse(bytes.toString('utf8'))
      } catch (e) {
        errors.push(`${TRANSLATIONS_SRC}/${id}.json: not valid JSON: ${e.message}`)
      }
    }
    add(`${TRANSLATIONS_OUT}/${id}.json`, 'translation', toJson(gameTranslations(normalizeTranslations(raw))))
  }
  for (const full of listFilesDeep(path.join(publicDir, TRANSLATIONS_OUT), (f) => f.endsWith('.json'))) {
    const rel = posix(path.relative(publicDir, full))
    if (!expected.has(rel)) actions.push({ rel, kind: 'translation', status: STATUS.STALE, content: null, pruneRoot: path.join(publicDir, TRANSLATIONS_OUT) })
  }

  // tilesets: copy the ones the game lacks, then list everything the game has
  const gameTilesetsDir = path.join(publicDir, TILESETS_OUT)
  const gameStems = new Set(
    fs.existsSync(gameTilesetsDir)
      ? fs
          .readdirSync(gameTilesetsDir)
          .filter((f) => f.toLowerCase().endsWith('.png'))
          .map((f) => path.basename(f, path.extname(f)))
      : []
  )
  const sourceOf = new Map()
  for (const t of loadProjectTilesets(path.join(projectDir, 'tilesets'))) {
    if (sourceOf.has(t.name)) {
      errors.push(`tilesets: "${t.source}" and "${sourceOf.get(t.name)}" share the game name "${t.name}"`)
      continue
    }
    sourceOf.set(t.name, t.source)
    gameStems.add(t.name)
    add(`${TILESETS_OUT}/${t.name}.png`, 'tileset', fs.readFileSync(t.full), { protectExisting: true })
  }

  // looks: the profiles the game knows (the author's saved presets stay in the editor)
  let looksRaw = null
  const looksBytes = readIfExists(path.join(projectDir, 'looks.json'))
  if (looksBytes !== null) {
    try {
      looksRaw = JSON.parse(looksBytes.toString('utf8'))
    } catch (e) {
      errors.push(`looks.json: not valid JSON: ${e.message}`)
    }
  }
  const looks = cleanLooksFile(looksRaw)
  add('data/looks.json', 'manifest', toJson({ version: 1, profiles: looks.profiles, ...(looks.start ? { start: looks.start } : {}) }))

  // user shaders: every project/shaders/**/*.frag (small text files, all of them)
  const shaderEntries = []
  const shadersSrc = path.join(projectDir, SHADERS_DIR)
  for (const full of listFilesDeep(shadersSrc, (f) => f.endsWith('.frag'))) {
    const id = posix(path.relative(shadersSrc, full)).replace(/\.frag$/, '')
    shaderEntries.push({ id, file: `${SHADERS_DIR}/${id}.frag` })
    add(`${SHADERS_DIR}/${id}.frag`, 'shader', fs.readFileSync(full))
  }
  shaderEntries.sort((a, b) => byName(a.id, b.id))
  for (const full of listFilesDeep(path.join(publicDir, SHADERS_DIR), (f) => f.endsWith('.frag'))) {
    const rel = posix(path.relative(publicDir, full))
    if (!expected.has(rel)) actions.push({ rel, kind: 'shader', status: STATUS.STALE, content: null })
  }

  // sounds: every file below project/audio, and what the project says about each
  const audio = loadAudio(projectDir, listFilesDeep)
  errors.push(...audio.errors)
  warnings.push(...audio.warnings)
  for (const f of audio.files) add(`${AUDIO_OUT}/${f.rel}`, 'sound', f.bytes)
  add('data/audio.json', 'manifest', toJson(audio.manifest))
  for (const full of listFilesDeep(path.join(publicDir, AUDIO_OUT))) {
    const rel = posix(path.relative(publicDir, full))
    if (!expected.has(rel)) actions.push({ rel, kind: 'sound', status: STATUS.STALE, content: null, pruneRoot: path.join(publicDir, AUDIO_OUT) })
  }

  // plugins: the enabled ones, their settings and their records, cleaned against the installed manifests
  errors.push(...checkPlugins(INSTALLED_PLUGINS).map((p) => `installed plugins: ${p}`))
  const pluginData = loadPluginData(projectDir)
  errors.push(...pluginData.errors)
  warnings.push(...pluginData.warnings)
  const pluginProject = normalizePluginProject(pluginData.project, INSTALLED_PLUGINS)
  if (pluginData.project && Array.isArray(pluginData.project.enabled)) {
    for (const id of pluginData.project.enabled) if (!pluginProject.enabled.includes(id)) warnings.push(`${PLUGINS_FILE}: plugin "${id}" is not installed (left out)`)
  }
  const pluginBundle = buildPluginBundle(pluginData.project, pluginData.collections, INSTALLED_PLUGINS)
  const recordIds = {}
  for (const p of pluginBundle.plugins) for (const [id, records] of Object.entries(p.collections)) recordIds[collectionKey(p.id, id)] = records.map((r) => r.id)
  for (const p of pluginBundle.plugins) {
    const manifest = INSTALLED_PLUGINS.find((m) => m.id === p.id)
    for (const c of manifest?.collections ?? []) {
      for (const problem of checkRecordReferences(c, p.collections[c.id] ?? [], recordIds)) warnings.push(`plugins/${p.id}/${c.id}.json: ${problem}`)
    }
  }

  // scripts: project/scripts/**/*.ts are copied below the game's src (the game bundles them), autoloads and resources go to data/
  const scriptsSrc = path.join(projectDir, SCRIPTS_SRC)
  const scriptFiles = listScriptFiles(scriptsSrc)
  const scriptIds = new Set(scriptFiles.map((f) => scriptIdOf(scriptsSrc, f)))
  if (scriptsOut) {
    const display = (rel) => posix(path.join('src', SCRIPTS_OUT_NAME, rel))
    const expectedScripts = new Set(['README.md'])
    add('README.md', 'script', SCRIPTS_README, { base: scriptsOut, track: false, display: display('README.md') })
    for (const file of scriptFiles) {
      const rel = posix(path.relative(scriptsSrc, file))
      expectedScripts.add(rel)
      add(rel, 'script', fs.readFileSync(file), { base: scriptsOut, track: false, display: display(rel) })
    }
    for (const full of listFilesDeep(scriptsOut)) {
      const rel = posix(path.relative(scriptsOut, full))
      if (!expectedScripts.has(rel)) actions.push({ rel: display(rel), kind: 'script', status: STATUS.STALE, content: null, target: full, pruneRoot: scriptsOut })
    }
  }
  // The author's IDE: written once, never overwritten, not drift
  if (scriptFiles.length > 0 && !fs.existsSync(path.join(scriptsSrc, 'tsconfig.json'))) {
    const target = path.join(scriptsSrc, 'tsconfig.json')
    actions.push({ rel: 'project/scripts/tsconfig.json', kind: 'project-once', status: STATUS.CREATE, content: Buffer.from(toJson(SCRIPTS_TSCONFIG)), target })
  }

  // autoloads: { autoloads: [{ name, script }] }, cleaned like the game reads it
  let autoloadsRaw = null
  const autoloadsBytes = readIfExists(path.join(projectDir, AUTOLOADS_FILE))
  if (autoloadsBytes !== null) {
    try {
      autoloadsRaw = JSON.parse(autoloadsBytes.toString('utf8'))
    } catch (e) {
      errors.push(`${AUTOLOADS_FILE}: not valid JSON: ${e.message}`)
    }
  }
  const autoloads = []
  for (const e of Array.isArray(autoloadsRaw?.autoloads) ? autoloadsRaw.autoloads : []) {
    const name = typeof e?.name === 'string' ? e.name.trim() : ''
    const script = typeof e?.script === 'string' ? e.script.trim() : ''
    if (!name || !script) {
      warnings.push(`${AUTOLOADS_FILE}: an entry needs a name and a script (left out)`)
      continue
    }
    if (autoloads.some((a) => a.name === name)) {
      warnings.push(`${AUTOLOADS_FILE}: autoload "${name}" is listed twice (the first is used)`)
      continue
    }
    if (!scriptIds.has(script)) warnings.push(`${AUTOLOADS_FILE}: autoload "${name}": there is no script "${script}" in project/scripts`)
    autoloads.push({ name, script })
  }

  // What the scripts declare (read once, in a child Node: the scripts are TypeScript), for the packs and the resources.
  let scriptMeta = null
  const metaOfScripts = () => (scriptMeta ??= readScriptMetadataSync(projectDir))

  // packs: folders with a pack.ts (definePack); project/packs.json says which are enabled and holds their settings. The game
  // gets them in data/packs.json, and the autoloads of the enabled ones after the project's in data/autoloads.json.
  const packIds = [...scriptIds].map(packIdOfScript).filter((id) => id !== null)
  let packsRaw = null
  const packsBytes = readIfExists(path.join(projectDir, PACKS_FILE))
  if (packsBytes !== null) {
    try {
      packsRaw = JSON.parse(packsBytes.toString('utf8'))
    } catch (e) {
      errors.push(`${PACKS_FILE}: not valid JSON: ${e.message}`)
    }
  }
  const declaredPacks = []
  if (packIds.length > 0) {
    const meta = metaOfScripts()
    if (meta.data) {
      for (const s of meta.data.scripts) {
        const id = packIdOfScript(s.id)
        if (id === null) continue
        if (s.meta?.pack) declaredPacks.push({ id, meta: s.meta.pack })
        else if (!s.error) warnings.push(`scripts/${s.id}.ts: a pack.ts whose default export is not definePack({...}); the folder is no pack`)
      }
    } else warnings.push(`packs: the scripts could not be read (${meta.reason}); the packs are left out`)
  }
  const packs = gamePacks(declaredPacks, cleanPacksFile(packsRaw))
  for (const pack of packs) for (const a of pack.autoloads) if (!scriptIds.has(a.script)) warnings.push(`pack "${pack.id}": autoload "${a.name}": there is no script "${a.script}"`)
  const withPacks = autoloadsWithPacks(autoloads, packs)
  for (const problem of withPacks.problems) warnings.push(problem)
  add('data/autoloads.json', 'manifest', toJson({ version: 1, autoloads: withPacks.autoloads }))
  add('data/packs.json', 'manifest', toJson({ version: 1, packs }))

  // resources: project/resources/<id>.json cleaned against the definitions scripts declare; without them (or for a table nobody
  // declares) the records are copied as they are, with a note
  const resourceFiles = listFilesDeep(path.join(projectDir, RESOURCES_SRC), (f) => f.endsWith('.json'))
  const resourceIds = []
  if (resourceFiles.length > 0) {
    let defs = new Map()
    let note = ''
    if (scriptFiles.length > 0) {
      const meta = metaOfScripts()
      if (meta.data) {
        defs = resourceDefsOf(meta.data)
        for (const s of meta.data.scripts) if (s.error) warnings.push(`scripts/${s.id}.ts: ${s.error}`)
      } else note = `the scripts could not be read (${meta.reason})`
    } else note = 'there are no scripts that declare resources'
    for (const full of resourceFiles) {
      const rel = posix(path.relative(path.join(projectDir, RESOURCES_SRC), full))
      const id = rel.replace(/\.json$/, '')
      let raw
      try {
        raw = JSON.parse(fs.readFileSync(full, 'utf8'))
      } catch (e) {
        errors.push(`${RESOURCES_SRC}/${rel}: not valid JSON: ${e.message}`)
        continue
      }
      const def = defs.get(id)
      let records
      if (def) records = normalizeRecords(def, raw)
      else {
        records = (Array.isArray(raw) ? raw : Array.isArray(raw?.records) ? raw.records : []).filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id !== '')
        warnings.push(`${RESOURCES_SRC}/${rel}: ${note || `no script declares the resource "${id}"`}; the records are copied as they are`)
      }
      resourceIds.push(id)
      add(`${RESOURCES_OUT}/${id}.json`, 'resource', toJson({ version: 1, records }))
    }
  }
  resourceIds.sort(byName)
  add('data/resources.json', 'manifest', toJson({ version: 1, resources: resourceIds }))
  for (const full of listFilesDeep(path.join(publicDir, RESOURCES_OUT), (f) => f.endsWith('.json'))) {
    const rel = posix(path.relative(publicDir, full))
    if (!expected.has(rel)) actions.push({ rel, kind: 'resource', status: STATUS.STALE, content: null, pruneRoot: path.join(publicDir, RESOURCES_OUT) })
  }

  // scenes: what each one spawns at runtime (game.spawn, Spawn Scene), as entities relative to the spot it is spawned at
  const sceneEntries = loadSceneEntries(path.join(projectDir, SCENES_SRC), path.join(projectDir, 'prefabs.json'))
  const resolveScene = resolverOf(sceneEntries)
  const sceneIds = []
  for (const entry of sceneEntries) {
    const entities = exportSceneEntities(entry.id, resolveScene, { enabledPlugins: pluginProject.enabled })
    sceneIds.push(entry.id)
    add(`${SCENES_OUT}/${entry.id}.json`, 'scene', toJson({ version: 1, id: entry.id, name: entry.name, entities }))
  }
  sceneIds.sort(byName)
  add('data/scenes.json', 'manifest', toJson({ version: 1, scenes: sceneIds }))
  for (const full of listFilesDeep(path.join(publicDir, SCENES_OUT), (f) => f.endsWith('.json'))) {
    const rel = posix(path.relative(publicDir, full))
    if (!expected.has(rel)) actions.push({ rel, kind: 'scene', status: STATUS.STALE, content: null, pruneRoot: path.join(publicDir, SCENES_OUT) })
  }

  // play maps: the map each scene is played on (the game's ?scene=<id>, the editor's Play button; shared/mapScene.ts). A level is
  // a game map already (data/maps/<game id>.json, maps:export): it gets none, and Play opens it with ?map=<game id>.
  const tilesetInfos = loadTilesets(path.join(projectDir, 'tilesets'))
  for (const entry of sceneEntries) {
    if (entry.source === 'file' && entry.file.level) continue
    try {
      const { map, start } = playMapOfScene(entry.id, entry.file)
      const tiled = convertEditorMapToTiled(map, tilesetInfos, resolveScene, { enabledPlugins: pluginProject.enabled })
      if (start) tiled.properties = [...(tiled.properties ?? []), { name: PLAY_START_PROPERTY, type: 'string', value: `${start.col},${start.row}` }]
      add(`${SCENE_MAPS_OUT}/${entry.id}.json`, 'scene', toJson(tiled))
    } catch (e) {
      warnings.push(`scene "${entry.id}": no play map (${e.message})`)
    }
  }
  for (const full of listFilesDeep(path.join(publicDir, SCENE_MAPS_OUT), (f) => f.endsWith('.json'))) {
    const rel = posix(path.relative(publicDir, full))
    if (!expected.has(rel)) actions.push({ rel, kind: 'scene', status: STATUS.STALE, content: null, pruneRoot: path.join(publicDir, SCENE_MAPS_OUT) })
  }

  // map groups (docs/map-connections-plan.md): each grouped map by game id with its box in tiles; the groups' names from
  // project/map-groups.json. Levels carry their group in `level.group`, older project/maps files in `group`.
  let groupsRaw = null
  const groupsBytes = readIfExists(path.join(projectDir, MAP_GROUPS_FILE))
  if (groupsBytes !== null) {
    try {
      groupsRaw = JSON.parse(groupsBytes.toString('utf8'))
    } catch (e) {
      errors.push(`${MAP_GROUPS_FILE}: not valid JSON: ${e.message}`)
    }
  }
  const groupDefs = normalizeMapGroups(groupsRaw).groups
  const grouped = []
  const placeMap = (id, info, where) => {
    const group = cleanGroupRef(info?.group)
    if (!group) return
    if (grouped.some((p) => p.map === id)) {
      warnings.push(`${where}: another map already has the game id "${id}"; left out of its group`)
      return
    }
    if (!groupDefs.some((g) => g.id === group.id)) warnings.push(`${where}: its group "${group.id}" is not in ${MAP_GROUPS_FILE}`)
    grouped.push({ map: id, group: group.id, x: group.x, y: group.y, width: info.width, height: info.height })
  }
  for (const entry of sceneEntries) if (entry.source === 'file' && entry.file.level) placeMap(mapSceneMapId(entry.id), entry.file.level, `scenes/${entry.id}.json`)
  for (const file of listFilesDeep(path.join(projectDir, 'maps'), (f) => f.endsWith('.json'))) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (raw && raw.group) placeMap(slugify(file), raw, posix(path.relative(projectDir, file)))
    } catch {
      // an unreadable map is reported by maps:check
    }
  }
  for (const [a, b] of overlappingMaps(grouped)) warnings.push(`map group: the maps "${a}" and "${b}" overlap`)
  add('data/map-groups.json', 'manifest', toJson(gameMapGroups(grouped, groupDefs)))

  // manifests
  add('data/plugins.json', 'manifest', toJson(pluginBundle))
  add('data/shaders.json', 'manifest', toJson({ version: 1, shaders: shaderEntries }))
  add('data/characters.json', 'manifest', toJson(buildCharacterManifest(chars.characters)))
  add('data/database.json', 'manifest', toJson(database))
  add('data/settings.json', 'manifest', toJson(settings))
  add('data/common.json', 'manifest', toJson(common))
  add('data/texts.json', 'manifest', toJson({ version: 1, dialogues: texts.dialogues, speakers: texts.speakers }))
  add(
    'data/tilesets.json',
    'manifest',
    toJson({
      version: 1,
      tilesets: [...gameStems].sort(byName).map((name) => ({ name, file: `${TILESETS_OUT}/${name}.png` })),
    })
  )

  // generated graphics nobody produces any more: only below the library's top-level folders (and `sprites`),
  // so the game's own graphics/tilesets, graphics/meta, ... are never touched
  const roots = new Set(['sprites'])
  const graphicsSrc = path.join(projectDir, GRAPHICS_SRC)
  if (fs.existsSync(graphicsSrc)) for (const e of fs.readdirSync(graphicsSrc, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith('.')) roots.add(e.name)
  roots.delete('tilesets')
  for (const root of roots) {
    for (const full of listFilesDeep(path.join(publicDir, GRAPHICS_OUT, root))) {
      const rel = posix(path.relative(publicDir, full))
      if (!expected.has(rel)) actions.push({ rel, kind: 'graphic', status: STATUS.STALE, content: null })
    }
  }
  // the v1 manifest is retired
  if (fs.existsSync(path.join(publicDir, 'data/sprites.json'))) actions.push({ rel: 'data/sprites.json', kind: 'manifest', status: STATUS.STALE, content: null })

  return { actions, errors, warnings }
}

// ── applying ───────────────────────────────────────────────────────────────

function pruneEmptyDirs(root, start) {
  for (let d = start; d !== root && d.startsWith(root + path.sep); d = path.dirname(d)) {
    try {
      if (fs.readdirSync(d).length > 0) return
      fs.rmdirSync(d)
    } catch {
      return
    }
  }
}

/**
 * Performs the create / update / stale actions (never `differs` or `unchanged`). Refuses to write
 * anything when the plan has errors. Manifests are written after the files they reference.
 * Returns the actions that were applied.
 */
export function applyPlan(plan, { publicDir }) {
  if (plan.errors.length > 0) throw new Error('refusing to write: the project has errors')
  const applied = []
  const order = (a) => (a.kind === 'manifest' ? 1 : 0)
  for (const action of [...plan.actions].sort((a, b) => order(a) - order(b))) {
    const target = action.target ?? path.join(publicDir, action.rel)
    if (action.status === STATUS.CREATE || action.status === STATUS.UPDATE) {
      atomicWriteFile(target, action.content)
      applied.push(action)
    } else if (action.status === STATUS.STALE) {
      fs.rmSync(target, { force: true })
      pruneEmptyDirs(action.pruneRoot ?? path.join(publicDir, GRAPHICS_OUT), path.dirname(target))
      applied.push(action)
    }
  }
  return applied
}

/** Plan + (optionally) write. Used by the CLI and scripts/dev.mjs. */
export function syncAssets({ projectDir, publicDir, write = false, force = false, scriptsOutDir }) {
  const plan = planSync({ projectDir, publicDir, force, scriptsOutDir })
  const drift = plan.actions.filter((a) => DRIFT.has(a.status) && a.kind !== 'project-once')
  const differs = plan.actions.filter((a) => a.status === STATUS.DIFFERS)
  const applied = write && plan.errors.length === 0 ? applyPlan(plan, { publicDir }) : []
  return { plan, drift, differs, applied, ok: plan.errors.length === 0 && (write || drift.length === 0) }
}

// ── CLI ────────────────────────────────────────────────────────────────────

export const HELP = `Usage: node scripts/sync-assets.mjs [--check | --write] [options]

Generates what the game loads from the authored project data:
  game/public/graphics/<graphicId>          the graphics characters use (copies of project/graphics/<graphicId>)
  game/public/graphics/<gifId>.png          for a GIF graphic: the PNG sheet of its frames (the game plays sheets, not GIFs)
  game/public/graphics/tilesets/*.png       project tilesets the game lacks (existing files are kept)
  game/public/data/characters.json          character manifest (ids, definitions, sheet URLs)
  game/public/data/database.json            global switches and variables
  game/public/data/settings.json            game settings (project/game-settings.json)
  game/public/data/common.json              common events (project/common/<id>.json)
  game/public/data/texts.json               dialogues and speakers (project/dialogues/<id>.json, project/speakers.json)
  game/public/data/translations/<id>.json   the translations of each language (project/translations/<id>.json)
  game/public/data/tilesets.json            every tileset PNG the game has
  game/public/data/looks.json               time profiles (project/looks.json)
  game/public/data/shaders.json             user shaders of looks (project/shaders/**/*.frag -> game/public/shaders/)
  game/public/data/audio.json               every sound of project/audio (-> game/public/audio/) and its settings (project/audio.json)
  game/public/data/plugins.json             enabled plugins, settings and records (project/plugins.json, project/plugins/)
  game/public/data/map-groups.json          map groups and where each grouped map sits (project/map-groups.json, levels)
  game/public/data/autoloads.json           scripts that live for the whole game (project/autoloads.json)
  game/public/data/resources.json           the resource tables (+ data/resources/<id>.json: project/resources/<id>.json, cleaned)
  game/src/project-scripts/**               copies of project/scripts/**/*.ts (what the game bundles); a project/scripts/tsconfig.json
                                            is written once when missing

  --check            (default) report drift; exit 1 when generated output is missing or stale
  --write            write missing / changed output and remove stale generated graphics
  --force            with --write: also overwrite existing game tilesets that differ from the project
  --strict           with --check: exit 1 for game tilesets that differ from the project, too
  --project-dir <d>  authored project (default project/)
  --game-dir <d>     game package (default game/; output goes to <game-dir>/public)
  --out-dir <d>      write/compare in <d> instead of <game-dir>/public (tests, previews; scripts are not copied then)
  --scripts-out-dir <d>  where the scripts are copied (default <game-dir>/src/project-scripts)
  --verbose          list unchanged files and warnings
  -h, --help         this text

Exit codes: 0 ok, 1 errors / drift / (--strict) differing tilesets, 2 usage error.`

export function formatReport(result, { verbose = false, write = false } = {}) {
  const { plan } = result
  const lines = []
  for (const e of plan.errors) lines.push(`error: ${e}`)
  const wrote = new Set(result.applied)
  for (const a of plan.actions) {
    if (!verbose && a.status === STATUS.UNCHANGED) continue
    const label = write && wrote.has(a) ? (a.status === STATUS.STALE ? 'removed' : 'wrote') : a.status
    lines.push(`${label.padEnd(9)} ${a.rel}${a.status === STATUS.DIFFERS ? '  (differs from project; kept, use --force)' : ''}`)
  }
  if (verbose) for (const w of plan.warnings) lines.push(`warning: ${w}`)
  const count = (s) => plan.actions.filter((a) => a.status === s).length
  lines.push(
    `${plan.actions.length - count(STATUS.STALE)} file(s): ${count(STATUS.UNCHANGED)} up to date, ` +
      `${count(STATUS.CREATE)} missing, ${count(STATUS.UPDATE)} outdated, ${count(STATUS.STALE)} stale, ` +
      `${count(STATUS.DIFFERS)} differing tileset(s) kept`
  )
  return lines.join('\n')
}

/** Runs the CLI. Returns the process exit code; output goes through `io` (defaults to the console). */
export function runCli(argv, io = {}) {
  const out = io.stdout || ((s) => process.stdout.write(s))
  const err = io.stderr || ((s) => process.stderr.write(s))
  let values
  try {
    ;({ values } = parseArgs({
      args: argv,
      options: {
        check: { type: 'boolean' },
        write: { type: 'boolean' },
        force: { type: 'boolean' },
        strict: { type: 'boolean' },
        verbose: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        'project-dir': { type: 'string' },
        'game-dir': { type: 'string' },
        'out-dir': { type: 'string' },
        'scripts-out-dir': { type: 'string' },
      },
      allowPositionals: false,
    }))
  } catch (e) {
    err(`${e.message}\n\n${HELP}\n`)
    return 2
  }
  if (values.help) {
    out(HELP + '\n')
    return 0
  }
  if (values.check && values.write) {
    err('--check and --write are mutually exclusive\n')
    return 2
  }
  if (values.force && !values.write) {
    err('--force only makes sense with --write\n')
    return 2
  }
  if (values.strict && values.write) {
    err('--strict only makes sense with --check\n')
    return 2
  }

  const defaults = defaultPaths()
  const projectDir = path.resolve(values['project-dir'] || defaults.projectDir)
  const gameDir = path.resolve(values['game-dir'] || defaults.gameDir)
  const publicDir = path.resolve(values['out-dir'] || path.join(gameDir, 'public'))
  if (!fs.existsSync(projectDir) || !fs.statSync(projectDir).isDirectory()) {
    err(`project directory not found: ${projectDir}\n`)
    return 2
  }

  const write = Boolean(values.write)
  let result
  try {
    // Scripts go to <game>/src/project-scripts when the public dir sits in a game package (never with --out-dir) or where --scripts-out-dir says.
    const scriptsOutDir = values['scripts-out-dir'] ? path.resolve(values['scripts-out-dir']) : undefined
    result = syncAssets({ projectDir, publicDir, write, force: Boolean(values.force), scriptsOutDir })
  } catch (e) {
    err(`sync failed: ${e.message}\n`)
    return 1
  }
  out(formatReport(result, { verbose: values.verbose, write }) + '\n')

  if (result.plan.errors.length > 0) {
    err(`${result.plan.errors.length} error(s) in the project; nothing was written.\n`)
    return 1
  }
  if (!write && result.drift.length > 0) {
    err('Generated game assets are out of date. Run: npm run assets:sync\n')
    return 1
  }
  if (!write && values.strict && result.differs.length > 0) {
    err('--strict: some game tilesets differ from the project (use assets:sync -- --force to overwrite them)\n')
    return 1
  }
  return 0
}
