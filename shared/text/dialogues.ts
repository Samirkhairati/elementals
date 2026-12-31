// Dialogues: conversations stored by name (`project/dialogues/<id>.json`) and played by the Show Dialogue command, and the
// speakers they name (`project/speakers.json`). See docs/dialogues.md. Pure: no DOM or Node imports.

import type { ChoiceOption } from '../engine/types.ts'
import { isRecord } from '../engine/util.ts'

export interface DialogueLine {
  /** Never changes: the line's translations are kept by it. */
  id: string
  /** A speaker's id, or a name typed in; '' = nobody. */
  speaker: string
  text: string
}

/**
 * How it plays: every line in order; one line at random; one line each time, starting over after the last; one line each time,
 * staying at the last.
 */
export type DialoguePlay = 'all' | 'random' | 'next' | 'nextStay'

export const DIALOGUE_PLAYS: readonly { value: DialoguePlay; label: string; info: string }[] = [
  { value: 'all', label: 'All lines in order', info: 'A conversation.' },
  { value: 'random', label: 'One at random', info: 'Small talk: another line each time.' },
  { value: 'next', label: 'The next one each time', info: 'One line per talk, from the first again after the last.' },
  { value: 'nextStay', label: 'The next one, then the last', info: 'One line per talk; the last one repeats.' },
]

export interface Dialogue {
  version: 1
  /** Never changes: events, scripts and translations name it. */
  id: string
  name: string
  folder?: string
  play: DialoguePlay
  lines: DialogueLine[]
  /** Offered after the last line; each is an output of Show Dialogue. */
  choices: ChoiceOption[]
  /** The cancel key leaves the choices along the Cancelled output. */
  cancel?: boolean
}

export interface Speaker {
  id: string
  name: string
  folder?: string
  /** The name's colour, #rrggbb. */
  color?: string
  /** A graphic of the library (`portraits/oak.png`). */
  portrait?: string
}

/** The output of Show Dialogue for a cancelled choice. */
export const DIALOGUE_CANCEL = 'cancel'

const DIALOGUE_ID = /^[a-z0-9][a-z0-9_-]*$/
export const isDialogueId = (id: unknown): id is string => typeof id === 'string' && id.length <= 64 && DIALOGUE_ID.test(id)

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function folderOf(raw: unknown): { folder?: string } {
  const folder = str(raw)
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean)
    .join('/')
  return folder ? { folder } : {}
}

/** An id from a name: lower-case words joined by dashes, free among `taken`. */
export function textIdFor(name: string, taken: readonly string[], fallback = 'dialogue'): string {
  const base =
    name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56)
      .replace(/-+$/, '') || fallback
  if (!taken.includes(base)) return base
  let n = 2
  while (taken.includes(`${base}-${n}`)) n++
  return `${base}-${n}`
}

/** The first free `<prefix>N` id: a line's (`l3`) or a choice's (`c2`). Ids of removed lines may come back only at the end. */
export function nextPartId(prefix: string, taken: readonly string[]): string {
  let max = 0
  for (const id of taken) if (id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length))) max = Math.max(max, Number(id.slice(prefix.length)))
  return `${prefix}${max + 1}`
}

/** Cleans a dialogue file; null without a usable id. Never throws. */
export function normalizeDialogue(raw: unknown): Dialogue | null {
  if (!isRecord(raw) || !isDialogueId(raw.id)) return null
  const lines: DialogueLine[] = []
  const rawLines = (Array.isArray(raw.lines) ? raw.lines : []).filter(isRecord)
  for (const l of rawLines) {
    const known = [...lines.map((x) => x.id), ...rawLines.map((x) => str(x.id))]
    const id = str(l.id) && !lines.some((x) => x.id === l.id) ? str(l.id) : nextPartId('l', known)
    lines.push({ id, speaker: str(l.speaker).trim(), text: str(l.text) })
  }
  const choices: ChoiceOption[] = []
  const rawChoices = (Array.isArray(raw.choices) ? raw.choices : []).filter(isRecord)
  for (const c of rawChoices) {
    const known = [...choices.map((x) => x.id), ...rawChoices.map((x) => str(x.id))]
    const free = str(c.id) && c.id !== DIALOGUE_CANCEL && !choices.some((x) => x.id === c.id)
    choices.push({ id: free ? str(c.id) : nextPartId('c', known), label: str(c.label) })
  }
  return {
    version: 1,
    id: raw.id,
    name: str(raw.name).trim() || raw.id,
    ...folderOf(raw.folder),
    play: DIALOGUE_PLAYS.some((p) => p.value === raw.play) ? (raw.play as DialoguePlay) : 'all',
    lines,
    choices,
    ...(raw.cancel === true ? { cancel: true } : {}),
  }
}

/** Sorted by id, the first of two with one id. */
export function normalizeDialogues(raw: unknown): Dialogue[] {
  const out = new Map<string, Dialogue>()
  for (const r of Array.isArray(raw) ? raw : []) {
    const d = normalizeDialogue(r)
    if (d && !out.has(d.id)) out.set(d.id, d)
  }
  return [...out.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
}

/** Cleans `project/speakers.json` (`{ version: 1, speakers: [...] }`). Never throws. */
export function normalizeSpeakers(raw: unknown): Speaker[] {
  const out: Speaker[] = []
  for (const s of isRecord(raw) && Array.isArray(raw.speakers) ? raw.speakers : []) {
    if (!isRecord(s) || !isDialogueId(s.id) || out.some((o) => o.id === s.id)) continue
    const color = str(s.color).toLowerCase()
    out.push({
      id: s.id,
      name: str(s.name).trim() || s.id,
      ...folderOf(s.folder),
      ...(/^#[0-9a-f]{6}$/.test(color) ? { color } : {}),
      ...(str(s.portrait) ? { portrait: str(s.portrait) } : {}),
    })
  }
  return out
}

/** The speaker a line or a Show Text names, by id or by exactly its name; undefined for any other name. */
export const findSpeaker = (speakers: readonly Speaker[], ref: string): Speaker | undefined =>
  ref ? (speakers.find((s) => s.id === ref) ?? speakers.find((s) => s.name === ref)) : undefined

/** What is stored for a speaker typed in a field: the id of the one so named, else the text itself. */
export function speakerRef(speakers: readonly Speaker[], typed: string): string {
  const text = typed.trim()
  return (findSpeaker(speakers, text) ?? speakers.find((s) => s.name.toLowerCase() === text.toLowerCase()))?.id ?? text
}

export const speakerName = (speakers: readonly Speaker[], ref: string): string => findSpeaker(speakers, ref)?.name ?? ref

/** The lines to say this time. `turn`: how often it was played before by the same node (`next`, `nextStay`). */
export function linesToPlay(d: Pick<Dialogue, 'lines' | 'play'>, turn: number, random: () => number): DialogueLine[] {
  const n = d.lines.length
  if (d.play === 'all' || n <= 1) return d.lines
  const t = Math.max(0, Math.trunc(Number.isFinite(turn) ? turn : 0))
  const at = d.play === 'random' ? Math.min(n - 1, Math.floor(random() * n)) : d.play === 'next' ? t % n : Math.min(n - 1, t)
  return [d.lines[at]]
}

// ── the dialogues that are loaded ───────────────────────────────────────────────────────────────
// Show Dialogue's outputs are the choices of the dialogue it names, which are not in the node: the editor and the game put
// what they loaded here, the way the script conditions are (script/registry.ts), so the graph code can ask by id.

let loaded: ReadonlyMap<string, Dialogue> = new Map()

export function setLoadedDialogues(list: readonly Dialogue[]): void {
  loaded = new Map(list.map((d) => [d.id, d]))
}

export const loadedDialogue = (id: unknown): Dialogue | undefined => (typeof id === 'string' ? loaded.get(id) : undefined)
