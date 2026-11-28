#!/usr/bin/env node
// Prints the metadata of the project's scripts as JSON: { scripts: [{ id, meta } | { id, error }] }. Writes nothing.
//   node scripts/script-meta.mjs [--dir <project dir>] [--scripts-dir <dir>]
// --dir: the project (default: $ELEMENTALS_PROJECT_DIR, else the repo's project/); its scripts are <dir>/scripts.
// --scripts-dir: read this folder of scripts instead. Needs Node 24 (it strips the types of the scripts itself).
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { readScriptMetadata, scriptsDirOf } from './lib/script-meta.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

let values
try {
  ;({ values } = parseArgs({ args: process.argv.slice(2), options: { dir: { type: 'string' }, 'scripts-dir': { type: 'string' } } }))
} catch (e) {
  process.stderr.write(`${e.message}\nUsage: node scripts/script-meta.mjs [--dir <project dir>] [--scripts-dir <dir>]\n`)
  process.exit(2)
}

// A script that logs while it is imported must not break the JSON on stdout.
console.log = (...args) => console.error(...args)

const projectDir = path.resolve(values.dir || process.env.ELEMENTALS_PROJECT_DIR || path.join(repoRoot, 'project'))
const scriptsDir = path.resolve(values['scripts-dir'] || scriptsDirOf(projectDir))
const result = await readScriptMetadata(scriptsDir)
process.stdout.write(JSON.stringify(result) + '\n')
