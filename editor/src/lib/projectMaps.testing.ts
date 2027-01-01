// The project's maps for the tests that check every real one: the levels (project/scenes/maps, read as the maps they are, the way
// the editor opens and the exporter reads them) and any map files left in project/maps (a project not converted yet).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanSceneFile } from '../../../shared/scenes'
import { mapOfScene } from '../../../shared/mapScene'
import { normalizeDialogues, setLoadedDialogues } from '../../../shared/text/dialogues'
import { LEVELS_FOLDER } from '../../../shared/levelConvert'

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../project')

const jsonFiles = (dir: string): string[] =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name))
        .flatMap((e) => (e.isDirectory() ? jsonFiles(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []))
    : []

const rel = (dir: string, file: string) => path.relative(dir, file).split(path.sep).join('/')

/** `label` is the file below project/ (`scenes/maps/city.json`); `map` the map as JSON (a map file as it is on disk). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function projectMaps(): { label: string; map: any }[] {
  // The choices of a dialogue are outputs of the nodes that show it.
  setLoadedDialogues(normalizeDialogues(jsonFiles(path.join(PROJECT, 'dialogues')).map((file) => JSON.parse(fs.readFileSync(file, 'utf8')))))
  const levelsDir = path.join(PROJECT, 'scenes', LEVELS_FOLDER)
  const levels = jsonFiles(levelsDir).flatMap((file) => {
    const scene = cleanSceneFile(JSON.parse(fs.readFileSync(file, 'utf8')))
    const map = scene && mapOfScene(`${LEVELS_FOLDER}/${rel(levelsDir, file).replace(/\.json$/, '')}`, scene)
    return map ? [{ label: rel(PROJECT, file), map: JSON.parse(JSON.stringify(map)) }] : []
  })
  const mapsDir = path.join(PROJECT, 'maps')
  const files = jsonFiles(mapsDir).map((file) => ({ label: rel(PROJECT, file), map: JSON.parse(fs.readFileSync(file, 'utf8')) }))
  return [...levels, ...files]
}
