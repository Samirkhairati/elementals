// The project's dialogues (project/dialogues/<id>.json), read for the asset sync and for checking maps: the outputs of a Show Dialogue
// node are the choices of its dialogue.

import fs from 'node:fs'
import path from 'node:path'
import { normalizeDialogue } from '../../shared/text/dialogues.ts'

export const DIALOGUES_SRC = 'dialogues'

function jsonFiles(dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? jsonFiles(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []))
}

/** Sorted by id. */
export function readDialogues(projectDir) {
  const errors = []
  const dialogues = []
  for (const full of jsonFiles(path.join(projectDir, DIALOGUES_SRC)).sort()) {
    const rel = path.relative(projectDir, full).split(path.sep).join('/')
    try {
      const dialogue = normalizeDialogue(JSON.parse(fs.readFileSync(full, 'utf8')))
      if (!dialogue || path.basename(full, '.json') !== dialogue.id) errors.push(`${rel}: its id does not match the file name`)
      else dialogues.push(dialogue)
    } catch (e) {
      errors.push(`${rel}: not valid JSON: ${e.message}`)
    }
  }
  return { dialogues: dialogues.sort((a, b) => (a.id < b.id ? -1 : 1)), errors }
}
