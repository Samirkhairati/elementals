// The project's sounds for the asset sync (docs/audio.md): every file below project/audio is copied to
// game/public/audio, and data/audio.json lists each sound with its files (best format first) and what
// project/audio.json says about it (shared/audio.ts).
import fs from 'node:fs'
import path from 'node:path'
import { byFormat, cleanAudioFile, cleanSoundDef, isAudioFile, isValidSoundId, soundIdOf } from '../../shared/audio.ts'

export const AUDIO_SRC = 'audio'
export const AUDIO_OUT = 'audio'
export const AUDIO_FILE = 'audio.json'

/** `files`: [{ rel, bytes }] (rel below project/audio), sorted; `manifest`: data/audio.json. */
export function loadAudio(projectDir, listFilesDeep) {
  const errors = []
  const warnings = []
  let raw = null
  try {
    raw = JSON.parse(fs.readFileSync(path.join(projectDir, AUDIO_FILE), 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') errors.push(`${AUDIO_FILE}: not valid JSON: ${e.message}`)
  }
  const settings = cleanAudioFile(raw)
  const root = path.join(projectDir, AUDIO_SRC)
  const files = []
  const bySound = new Map()
  for (const full of listFilesDeep(root, isAudioFile)) {
    const rel = path.relative(root, full).split(path.sep).join('/')
    const id = soundIdOf(rel)
    if (!isValidSoundId(id)) {
      warnings.push(`${AUDIO_SRC}/${rel}: not a usable name for a sound (letters, digits, spaces, "_", "-" and "."); left out`)
      continue
    }
    const bytes = fs.readFileSync(full)
    files.push({ rel, bytes })
    bySound.set(id, [...(bySound.get(id) ?? []), { rel, size: bytes.length }])
  }
  const sounds = [...bySound].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, list]) => {
    const best = [...list].sort((a, b) => byFormat(a.rel, b.rel))
    return { id, files: best.map((f) => `${AUDIO_OUT}/${f.rel}`), bytes: best[0].size, ...cleanSoundDef(id, settings.sounds[id]) }
  })
  const steps = [...Object.values(settings.footsteps.kinds), settings.footsteps.other].flat()
  for (const id of [...new Set([...Object.keys(settings.sounds), ...steps])]) if (!bySound.has(id)) warnings.push(`${AUDIO_FILE}: there is no sound "${id}" in project/audio`)
  return { files, manifest: { version: 1, sounds, footsteps: settings.footsteps }, errors, warnings }
}
