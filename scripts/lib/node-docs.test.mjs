import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { NODE_REFERENCE_DOC, nodeReferenceMarkdown } from './node-docs.mjs'

test('docs/node-reference.md is current (run npm run docs:nodes after changing node types, components, event nodes or plugins)', () => {
  assert.equal(fs.readFileSync(NODE_REFERENCE_DOC, 'utf8'), nodeReferenceMarkdown())
})

test('it lists every node type with its help, the components, the event nodes and what each plugin adds', () => {
  const doc = nodeReferenceMarkdown()
  for (const heading of ['## Node types', '## Components', '## Event nodes', '## Plugin: Creatures (`creatures`)', '## Plugin: Ambience (`ambience`)']) assert.ok(doc.includes(heading), heading)
  assert.match(doc, /\| Area \| `area` \| .+ \| Interact, Enter, Exit/)
  assert.match(doc, /### On Interact \(`onInteract`\)/)
  assert.match(doc, /- \*\*Fireflies\*\* \(`ambience.fireflies`, 4 × 3 tiles\)/)
  assert.match(doc, /- \*\*Skittish\*\* \(`ambience.skittish`\)/)
  assert.match(doc, /- \*\*On Wild Encounter\*\* \(`creatures.onWildEncounter`\)/)
  assert.match(doc, /- `ambience.daycycle` runs `ambience:daycycle`/)
  assert.ok(!/\| {2}\|/.test(doc), 'no empty cells')
})
