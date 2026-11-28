// docs/script-api.md is generated from the SDK's sources (npm run scripts:docs) and must be current.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { SCRIPT_API_DOC, scriptApiMarkdown } from './script-docs.mjs'

test('docs/script-api.md is current (run npm run scripts:docs after changing shared/script)', () => {
  assert.equal(fs.readFileSync(SCRIPT_API_DOC, 'utf8'), scriptApiMarkdown())
})

test('it lists the functions and every interface with its documented members', () => {
  const doc = scriptApiMarkdown()
  for (const heading of ['### `defineScript`', '### `prop`', '### `NodeRef`', '### `GameApi`', '## The script']) assert.ok(doc.includes(heading), heading)
  assert.match(doc, /\| `log\(\.\.\.values: unknown\[\]\): void` \| Writes a line to the script log/)
  assert.match(doc, /\| `prop\.node\(def = '', options\?: PropOptions\): PropDef<string, 'node'>` \| Another node of the map/)
})
