// Library behind scripts/starter-project.mjs (`npm run starter -- --out <dir>`): a clean copy of a project folder with the
// start map and every map reachable from it by warps (a Warp command anywhere in a map: its events, scenes placed in it),
// and the rest of the project data as it is (database, graphics, tilesets, scenes, scripts, plugins ...), without backups
// and editor leftovers. Map ids are the game's (`slugify` of the file name). Writes nothing until `writeStarter`.
import fs from 'node:fs'
import path from 'node:path'
import { slugify } from './maps.mjs'
import { mapSceneMapId } from '../../shared/mapScene.ts'

/** Files and folders never copied: backups, editor and OS leftovers. */
export function isLeftover(name) {
  return /\.(bak|orig|tmp|swp)$/i.test(name) || name.endsWith('~') || name === '.DS_Store' || name === 'Thumbs.db' || name === 'backups' || name === '.history' || name.startsWith('.~')
}

const isRecord = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The map ids a JSON value warps to: every `{ type: 'warp', params: { map } }` in it, at any depth. */
export function warpTargets(value, out = new Set()) {
  if (Array.isArray(value)) for (const v of value) warpTargets(v, out)
  else if (isRecord(value)) {
    if (value.type === 'warp' && isRecord(value.params) && typeof value.params.map === 'string' && value.params.map !== '') out.add(value.params.map)
    for (const v of Object.values(value)) warpTargets(v, out)
  }
  return out
}

/** Scene ids a map places (`instance` nodes, at any depth). */
export function placedScenes(value, out = new Set()) {
  if (Array.isArray(value)) for (const v of value) placedScenes(v, out)
  else if (isRecord(value)) {
    if (value.type === 'instance' && typeof value.scene === 'string') out.add(value.scene)
    for (const v of Object.values(value)) placedScenes(v, out)
  }
  return out
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

/** The project's maps: id -> file name (`project/maps/*.json`). */
export function projectMaps(projectDir) {
  const dir = path.join(projectDir, 'maps')
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !isLeftover(f)) : []
  return new Map(files.sort().map((f) => [slugify(f), f]))
}

/** The scenes of the project by id (`project/scenes/**.json`, ids are paths without .json). */
function projectScenes(projectDir) {
  const root = path.join(projectDir, 'scenes')
  const out = new Map()
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (isLeftover(e.name)) continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) walk(full)
      else if (e.name.endsWith('.json')) out.set(path.relative(root, full).split(path.sep).join('/').replace(/\.json$/, ''), full)
    }
  }
  walk(root)
  return out
}

/**
 * The maps reachable from `start` by warps (breadth first, `start` first). A warp inside a scene a map places counts for
 * that map. A map scene (a scene file with `map`, shared/mapScene.ts) is a game map too: it is followed and kept (scenes are
 * always copied), but listed in `scenes`, not `maps`. Unknown targets are reported, not followed.
 */
export function reachableMaps(projectDir, start) {
  const maps = projectMaps(projectDir)
  const scenes = projectScenes(projectDir)
  const mapScenes = new Map()
  for (const [id, file] of scenes) if (isRecord(readJson(file)?.level ?? readJson(file)?.map)) mapScenes.set(mapSceneMapId(id), file)
  const sceneTargets = (id, seen = new Set()) => {
    if (seen.has(id)) return new Set()
    seen.add(id)
    const file = scenes.get(id)
    const json = file ? readJson(file) : undefined
    const out = warpTargets(json)
    for (const inner of placedScenes(json)) for (const t of sceneTargets(inner, seen)) out.add(t)
    return out
  }
  const order = []
  const sceneMaps = []
  const missing = new Set()
  const queue = [start]
  const seen = new Set([start])
  while (queue.length > 0) {
    const id = queue.shift()
    const file = maps.get(id)
    const sceneFile = file ? undefined : mapScenes.get(id)
    if (!file && !sceneFile) {
      missing.add(id)
      continue
    }
    if (file) order.push(id)
    else sceneMaps.push(id)
    const json = readJson(file ? path.join(projectDir, 'maps', file) : sceneFile)
    const targets = warpTargets(json)
    for (const scene of placedScenes(json)) for (const t of sceneTargets(scene)) targets.add(t)
    for (const t of [...targets].sort()) {
      if (seen.has(t)) continue
      seen.add(t)
      queue.push(t)
    }
  }
  return { maps: order.map((id) => ({ id, file: maps.get(id) })), scenes: sceneMaps, missing: [...missing], left: [...maps.keys()].filter((id) => !order.includes(id)) }
}

/** The map the game starts on: the first map id in order (the game sorts them the same way), or `start` when given. */
export function startMapOf(projectDir, start) {
  if (start) return start
  const ids = [...projectMaps(projectDir).keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
  return ids[0] ?? ''
}

/** What `writeStarter` will copy: every file below `projectDir` but leftovers and the maps not reachable. */
export function planStarter(projectDir, options = {}) {
  const start = startMapOf(projectDir, options.start)
  const reach = reachableMaps(projectDir, start)
  const keepMaps = new Set(reach.maps.map((m) => m.file))
  const files = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (isLeftover(e.name)) continue
      const full = path.join(dir, e.name)
      const rel = path.relative(projectDir, full).split(path.sep).join('/')
      if (e.isDirectory()) walk(full)
      else if (e.isFile() && !(rel.startsWith('maps/') && !rel.slice(5).includes('/') && !keepMaps.has(rel.slice(5)))) files.push(rel)
    }
  }
  walk(projectDir)
  return { start, maps: reach.maps, scenes: reach.scenes, missing: reach.missing, left: reach.left, files: files.sort() }
}

/** The README written into the copy. */
export function starterReadme(plan) {
  return [
    '# Elementals starter project',
    '',
    `A clean copy of the Elementals project data: the start map \`${plan.start}\` and every map reachable from it by warps,`,
    'with the database, graphics, tilesets, scenes, scripts and plugins they use. Made by `npm run starter -- --out <dir>`.',
    '',
    '## Open it',
    '',
    'From the Elementals repository (Node 24, `npm install --prefix game` and `npm install --prefix editor` done):',
    '',
    '```bash',
    'ELEMENTALS_PROJECT_DIR=/path/to/this/folder npm run dev:editor',
    '```',
    '',
    'The editor then reads and writes this folder instead of `project/`. In the browser harness:',
    '`cd editor && ELEMENTALS_PROJECT_DIR=/path/to/this/folder npx vite`, then open `/#/editor`.',
    '',
    'To play it, write its maps and assets into the game (`game/public`) and start the game:',
    '',
    '```bash',
    `npm run maps:export -- --write --force ${plan.maps.map((m) => `--only ${m.id}`).join(' ')} --maps-dir /path/to/this/folder/maps --tilesets-dir /path/to/this/folder/tilesets`,
    'npm run assets:sync -- --project-dir /path/to/this/folder',
    'npm run dev:game',
    '```',
    '',
    'Or copy this folder over `project/` in a fresh checkout and work there as usual.',
    '',
    '## Maps',
    '',
    ...plan.maps.map((m) => `- \`${m.id}\` (maps/${m.file})`),
    ...(plan.scenes?.length ? ['', 'Map scenes (scenes that are whole maps; the exporter writes them as maps too):', '', ...plan.scenes.map((id) => `- \`${id}\``)] : []),
    '',
  ].join('\n')
}

/** Copies the plan into `outDir` (which must not exist or be empty) and writes its README. */
export function writeStarter(projectDir, outDir, plan) {
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length > 0) throw new Error(`${outDir} is not empty`)
  const project = path.resolve(projectDir)
  const out = path.resolve(outDir)
  if (out === project || out.startsWith(project + path.sep)) throw new Error('the copy cannot go inside the project it copies')
  for (const rel of plan.files) {
    const to = path.join(out, rel)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(path.join(project, rel), to)
  }
  fs.writeFileSync(path.join(out, 'README.md'), starterReadme(plan))
  return { written: plan.files.length + 1 }
}
