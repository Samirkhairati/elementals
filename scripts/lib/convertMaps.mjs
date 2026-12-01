// Convert maps to scenes, the command-line side (docs/scenes-and-maps-plan.md phase 4; the plan itself is shared/levelConvert.ts):
// every map of project/maps becomes a level scene `project/scenes/maps/<path>.json` and its old file goes. A dry run unless `--write`.
// The game ids stay, so the game is not touched; `npm run maps:check` after it shows each map as before.

import fs from 'node:fs'
import path from 'node:path'
import { describeConversion, planLevelConversion } from '../../shared/levelConvert.ts'
import { atomicWriteFile } from './atomicWrite.mjs'
import { listFiles } from './maps.mjs'

/** What converting the maps of `projectDir` would write ([] when it has no maps folder). Reads only. */
export function planProject(projectDir) {
  const mapsDir = path.join(projectDir, 'maps')
  const scenesDir = path.join(projectDir, 'scenes')
  if (!fs.existsSync(mapsDir)) return []
  const maps = listFiles(mapsDir, '.json').map((file) => {
    let map = null
    try {
      map = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      map = null
    }
    return { path: path.relative(mapsDir, file).split(path.sep).join('/'), map }
  })
  const taken = fs.existsSync(scenesDir) ? listFiles(scenesDir, '.json').map((f) => path.relative(scenesDir, f).split(path.sep).join('/').replace(/\.json$/i, '')) : []
  return planLevelConversion(maps, taken)
}

/** Writes the planned level scenes and removes the maps they come from (and the folders of project/maps they leave empty). */
export function applyPlan(projectDir, plan) {
  const mapsDir = path.join(projectDir, 'maps')
  const scenesDir = path.join(projectDir, 'scenes')
  const done = []
  for (const item of plan) {
    if (!item.file) continue
    const target = path.join(scenesDir, `${item.sceneId}.json`)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    // like the editor's scene store (atomicWriteJsonSync): two-space JSON, no trailing newline
    atomicWriteFile(target, JSON.stringify(item.file, null, 2))
    const source = path.join(mapsDir, item.from)
    fs.rmSync(source)
    for (let dir = path.dirname(source); dir.startsWith(mapsDir + path.sep) && fs.readdirSync(dir).length === 0; dir = path.dirname(dir)) fs.rmdirSync(dir)
    done.push(item)
  }
  return done
}

export function runCli(argv, { projectDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../project'), log = console.log } = {}) {
  const at = argv.indexOf('--project')
  const dir = at >= 0 && argv[at + 1] ? path.resolve(argv[at + 1]) : projectDir
  const only = argv.indexOf('--only')
  const pick = only >= 0 ? argv[only + 1] : undefined
  const plan = planProject(dir).filter((p) => !pick || p.gameId === pick || p.from === pick)
  if (plan.length === 0) {
    log(pick ? `No map "${pick}" in ${path.join(dir, 'maps')}.` : `No maps to convert in ${path.join(dir, 'maps')}.`)
    return 0
  }
  for (const p of plan) log(`${p.file ? 'convert' : 'skip   '}  maps/${p.from}  ->  scenes/${p.sceneId}.json  (game id ${p.gameId})${p.problem ? `: ${p.problem}` : ''}`)
  log(describeConversion(plan) + '.')
  if (!argv.includes('--write')) {
    log('Dry run: nothing written. Run with --write to convert (close the editor first).')
    return 0
  }
  const done = applyPlan(dir, plan)
  log(`Wrote ${done.length} level ${done.length === 1 ? 'scene' : 'scenes'} and removed the maps. Run npm run maps:check: each map keeps its status (the game ids stay).`)
  return 0
}
