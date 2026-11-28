#!/usr/bin/env node
// npm run scripts:docs: writes docs/script-api.md from the SDK's sources (scripts/lib/script-docs.mjs). --check: exit 1 when it is out of date.
import fs from 'node:fs'
import { SCRIPT_API_DOC, scriptApiMarkdown } from './lib/script-docs.mjs'
import { atomicWriteFile } from './lib/atomicWrite.mjs'

const text = scriptApiMarkdown()
const current = fs.existsSync(SCRIPT_API_DOC) ? fs.readFileSync(SCRIPT_API_DOC, 'utf8') : ''
if (process.argv.includes('--check')) {
  if (current !== text) {
    console.error('docs/script-api.md is out of date: run npm run scripts:docs')
    process.exit(1)
  }
  console.log('docs/script-api.md is current')
} else if (current === text) console.log('docs/script-api.md is current')
else {
  atomicWriteFile(SCRIPT_API_DOC, text)
  console.log('wrote docs/script-api.md')
}
