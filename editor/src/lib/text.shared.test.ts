import { afterEach, describe, expect, it } from 'vitest'
import { codesIn, missingCodes, readTextCodes, variablesIn, type CodeValues } from '../../../shared/text/codes'
import { marksOfPages, paginateLines, wrapWords } from '../../../shared/text/layout'
import { linesToPlay, normalizeDialogue, normalizeSpeakers, setLoadedDialogues, speakerRef, textIdFor, type Dialogue } from '../../../shared/text/dialogues'
import { carryTranslation, dialogueLineKey, inlineKey, normalizeLanguages, normalizeTranslations, translationsFile, translationStatus, withTranslation } from '../../../shared/text/languages'
import { collectTexts, isTranslatable, textsToTranslate, type TextInput } from '../../../shared/text/collect'
import { importTranslations, parseCsv, translationsToCsv } from '../../../shared/text/csv'
import { connect, createGraphNode, getPortDefs, validateGraph } from '../../../shared/engine/graph'
import { normalizeGameSettings } from '../../../shared/gameSettings'

const values: CodeValues = { player: 'Ada', variable: (n) => (n === 'coins' ? '12' : undefined) }

describe('text codes', () => {
  it('puts values in and leaves what it does not know', () => {
    expect(readTextCodes('Hi {player}, {var:coins} coins.', values).text).toBe('Hi Ada, 12 coins.')
    expect(readTextCodes('{a} {nope:1} {var:gone} {color:nope}', values).text).toBe('{a} {nope:1} {var:gone} {color:nope}')
    expect(readTextCodes('{{player}', values).text).toBe('{player}')
  })
  it('never reads codes inside a value', () => {
    expect(readTextCodes('{player}', { ...values, player: '{var:coins}' }).text).toBe('{var:coins}')
  })
  it('counts colours and pauses in letters', () => {
    const r = readTextCodes('A {color:red}big dog{/color}!{pause:300} Ok', values)
    expect(r.text).toBe('A big dog! Ok')
    expect(r.colors).toEqual([{ start: 1, end: 7, color: '#c8323c' }])
    expect(r.pauses).toEqual([{ at: 8, ms: 300 }])
  })
  it('lists the codes and what a translation lost', () => {
    expect(codesIn('{Player} {var: coins }{pause:5}')).toEqual(['{player}', '{var:coins}'])
    expect(variablesIn('{var:a}{var:a}{var:b}')).toEqual(['a', 'b'])
    expect(missingCodes('{player} has {var:coins} {color:red}x{/color}', '{var:coins} da')).toEqual(['{player}'])
  })
})

describe('pages', () => {
  const measure = (s: string) => s.length
  it('wraps at spaces, cuts long words and splits into pages', () => {
    expect(wrapWords('one two three', 7, measure)).toBe('one two\nthree')
    expect(wrapWords('abcdefghij', 4, measure)).toBe('abcd\nefgh\nij')
    expect(paginateLines('a\nb\nc\nd', 3)).toEqual(['a\nb\nc', 'd'])
  })
  it('puts colours and pauses on their pages', () => {
    const { text, colors, pauses } = readTextCodes('ab {color:blue}cd ef{/color}{pause:100} gh', values)
    const pages = paginateLines(wrapWords(text, 5, measure), 1)
    expect(pages).toEqual(['ab cd', 'ef gh'])
    expect(marksOfPages(pages, colors, pauses)).toEqual([
      { colors: [{ start: 3, length: 2, color: '#2b62c4' }], pauses: [] },
      { colors: [{ start: 0, length: 2, color: '#2b62c4' }], pauses: [{ at: 2, ms: 100 }] },
    ])
  })
})

const talk: Dialogue = {
  version: 1,
  id: 'intro',
  name: 'Intro',
  folder: 'route-1',
  play: 'all',
  lines: [
    { id: 'l1', speaker: 'oak', text: 'Hello {player}!' },
    { id: 'l2', speaker: 'Kid', text: '...' },
  ],
  choices: [
    { id: 'c1', label: 'Yes' },
    { id: 'c2', label: 'No' },
  ],
  cancel: true,
}

describe('dialogues', () => {
  afterEach(() => setLoadedDialogues([]))
  it('cleans what it reads and gives every part an id of its own', () => {
    const d = normalizeDialogue({ id: 'x', folder: ' a / b ', play: 'odd', lines: [{ text: 'a' }, { id: 'l1', text: 'b' }, { id: 'l1' }], choices: [{ id: 'cancel', label: 'C' }] })
    expect(d).toMatchObject({ name: 'x', folder: 'a/b', play: 'all' })
    expect(d?.lines.map((l) => l.id)).toEqual(['l2', 'l1', 'l3'])
    expect(d?.choices).toEqual([{ id: 'c1', label: 'C' }])
    expect(normalizeDialogue({ id: '../x' })).toBeNull()
  })
  it('names ids and speakers', () => {
    expect(textIdFor('Élan vital!', ['elan-vital'])).toBe('elan-vital-2')
    const speakers = normalizeSpeakers({ speakers: [{ id: 'oak', name: 'Prof. Oak', color: '#ABCDEF' }, { id: 'oak' }] })
    expect(speakers).toEqual([{ id: 'oak', name: 'Prof. Oak', color: '#abcdef' }])
    expect(speakerRef(speakers, 'prof. oak')).toBe('oak')
    expect(speakerRef(speakers, ' Kid ')).toBe('Kid')
  })
  it('picks the line of this time', () => {
    const lines = ['a', 'b', 'c'].map((id) => ({ id, speaker: '', text: id }))
    const at = (play: Dialogue['play'], turn: number, r = 0) => linesToPlay({ lines, play }, turn, () => r).map((l) => l.id).join('')
    expect([at('all', 0), at('random', 0, 0.99), at('next', 4), at('nextStay', 9)]).toEqual(['abc', 'c', 'b', 'c'])
  })
  it('gives Show Dialogue an output per choice', () => {
    const node = createGraphNode('showDialogue', { id: 'd', params: { dialogue: 'intro' } })
    expect(getPortDefs(node).map((p) => p.id)).toEqual(['next'])
    setLoadedDialogues([talk])
    expect(getPortDefs(node).map((p) => p.label)).toEqual(['Yes', 'No', 'Cancelled'])
    const graph = connect({ nodes: [createGraphNode('onInteract', { id: 'e' }), node], frames: [] }, 'e', 'next', 'd')
    expect(validateGraph(graph, { dialogueIds: ['intro'] })).toEqual([])
    expect(validateGraph(graph, { dialogueIds: [] }).map((i) => i.code)).toEqual(['dangling-dialogue'])
  })
})

describe('translations', () => {
  const line = { key: dialogueLineKey('intro', 'l1'), source: 'Hello!' }
  it('knows what is missing, done or made for other words', () => {
    const done = withTranslation({}, line, 'Hallo!')
    expect(translationStatus(line, undefined)).toBe('missing')
    expect(translationStatus(line, done[line.key])).toBe('done')
    expect(translationStatus({ ...line, source: 'Hello there!' }, done[line.key])).toBe('check')
    expect(withTranslation(done, line, '')).toEqual({})
  })
  it('takes the translation of a text along when its words or its note change', () => {
    const before = withTranslation({}, { key: 'Hi', source: 'Hi' }, 'Hallo')
    const after = carryTranslation(before, 'Hi', 'Hi there')
    expect(translationStatus({ key: 'Hi there', source: 'Hi there' }, after['Hi there'])).toBe('check')
    expect(after.Hi).toEqual({ text: 'Hallo' })
    const noted = carryTranslation(before, 'Hi', inlineKey('Hi', 'casual'))
    expect(translationStatus({ key: inlineKey('Hi', 'casual'), source: 'Hi' }, noted[inlineKey('Hi', 'casual')])).toBe('done')
  })
  it('round-trips its file', () => {
    const t = withTranslation(withTranslation({}, line, 'Hallo!'), { key: 'B', source: 'B' }, 'Be')
    expect(normalizeTranslations(JSON.parse(JSON.stringify(translationsFile(t))))).toEqual(t)
  })
  it('cleans the languages', () => {
    expect(normalizeLanguages([{ id: 'DE' }, { id: 'de', name: 'x' }, { id: '../x' }])).toEqual([{ id: 'de', name: 'de' }])
    expect(normalizeGameSettings({}).text.languages).toEqual([{ id: 'en', name: 'English' }])
    expect(normalizeGameSettings({ player: { name: '  Red  ' } }).player.name).toBe('Red')
  })
})

const showText = (text: string, extra: Record<string, unknown> = {}) => ({ id: 'n', type: 'showText', params: { speaker: '', text, ...extra }, out: {} })
const input: TextInput = {
  dialogues: [talk],
  speakers: [{ id: 'oak', name: 'Prof. Oak' }],
  documents: [
    { name: 'Town', data: { nodes: [{ type: 'entity', name: 'Boy', components: { Event: { states: [{ graph: { nodes: [showText('Hi', { speaker: 'Boy' }), showText('Hi', { context: 'casual' }), showText({ $var: 'x' } as unknown as string)] } }] } } }] } },
    { name: 'Cave', data: { graph: { nodes: [showText('Hi', { speaker: 'oak' }), { id: 'c', type: 'showChoices', params: { options: [{ id: 'a', label: 'Go' }] } }] } } },
  ],
  collections: [{ key: 'creatures.species', label: 'Species', fields: [{ key: 'description', label: 'Description', kind: 'textarea' }, { key: 'ground', label: 'Ground', kind: 'text' }], records: [{ id: 'x', name: 'Xeno', description: 'A beast', ground: 'grass' }] }],
  pluginTexts: [{ id: 'creatures', name: 'Creatures', texts: { won: 'You won!' } }],
}

describe('the texts of a project', () => {
  const entries = collectTexts(input)
  it('finds each once, with its places', () => {
    const row = (key: string) => entries.find((e) => e.key === key)
    expect(row('Hi')?.places.map((p) => p.label)).toEqual(['Town › Boy', 'Cave'])
    expect(row(inlineKey('Hi', 'casual'))).toMatchObject({ source: 'Hi', note: 'casual' })
    expect(row('Boy')).toMatchObject({ group: 'events' })
    expect(row('oak')).toBeUndefined()
    expect(row('Go')).toBeDefined()
    expect(entries.filter((e) => e.group === 'dialogues').map((e) => e.source)).toEqual(['Hello {player}!', 'Yes', 'No'])
    expect(entries.filter((e) => e.group === 'database').map((e) => e.source)).toEqual(['Xeno', 'A beast'])
  })
  it('leaves out what has no words', () => {
    expect(['...', '{player}!', '12', 'Ä'].map(isTranslatable)).toEqual([false, false, false, true])
  })
  it("asks the author's language for the game's own words only", () => {
    const de = { id: 'de', name: 'Deutsch' }
    const en = { id: 'en', name: 'English' }
    expect(textsToTranslate(entries, 'en', [en, de])).toEqual([])
    expect(textsToTranslate(entries, 'de', [en, de])).toHaveLength(entries.length)
    expect(textsToTranslate(entries, 'de', [de, en]).every((e) => e.builtIn)).toBe(true)
    expect(textsToTranslate(entries, 'en', [de, en]).some((e) => e.builtIn)).toBe(false)
  })
  it('goes through a CSV and back', () => {
    const de = { id: 'de', name: 'Deutsch' }
    const odd = 'Er sagte: "Hallo, {player}"\nund ging'
    const t = withTranslation(withTranslation({}, entries[0], odd), { key: inlineKey('Hi', 'casual'), source: 'Hi' }, 'Na')
    const csv = translationsToCsv(entries, de, t)
    expect(importTranslations(csv, de, entries, {})).toEqual({ translations: t, changed: 2, unknown: 0 })
    expect(importTranslations(csv, de, entries, t).changed).toBe(0)
    // the original changed since the table was made
    const newer = entries.map((e) => (e === entries[0] ? { ...e, source: 'Hey!' } : e))
    expect(translationStatus(newer[0], importTranslations(csv, de, newer, {}).translations[newer[0].key])).toBe('check')
    expect(importTranslations('original;de\nGone;Weg\nGo;Los', de, entries, {})).toMatchObject({ changed: 1, unknown: 1 })
    expect(importTranslations('a,b\n1,2', de, entries, {}).error).toContain('original')
    expect(parseCsv('a\tb\r\n"x\ty"\tz')).toEqual([['a', 'b'], ['x\ty', 'z']])
  })
  it('reads back every text it writes, the words of the game menu too', () => {
    const de = { id: 'de', name: 'Deutsch' }
    const entries = collectTexts({ documents: [], dialogues: [], speakers: [], collections: [], pluginTexts: [] })
    expect(entries.length).toBeGreaterThan(10)
    const all = Object.fromEntries(entries.map((e) => [e.key, { text: `${e.source} (de)` }]))
    expect(importTranslations(translationsToCsv(entries, de, all), de, entries, {})).toMatchObject({ changed: entries.length, unknown: 0 })
  })
})
