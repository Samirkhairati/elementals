#!/usr/bin/env node
// npm run docs:nodes: writes docs/node-reference.md from the node types, components, event nodes and installed plugins
// (scripts/lib/node-docs.mjs). --check: exit 1 when it is out of date.
import fs from 'node:fs'
import { NODE_REFERENCE_DOC, nodeReferenceMarkdown } from './lib/node-docs.mjs'
import { atomicWriteFile } from './lib/atomicWrite.mjs'

const text = nodeReferenceMarkdown()
const current = fs.existsSync(NODE_REFERENCE_DOC) ? fs.readFileSync(NODE_REFERENCE_DOC, 'utf8') : ''
if (process.argv.includes('--check')) {
  if (current !== text) {
    console.error('docs/node-reference.md is out of date: run npm run docs:nodes')
    process.exit(1)
  }
  console.log('docs/node-reference.md is current')
} else if (current === text) console.log('docs/node-reference.md is current')
else {
  atomicWriteFile(NODE_REFERENCE_DOC, text)
  console.log('wrote docs/node-reference.md')
}
