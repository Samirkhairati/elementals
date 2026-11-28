#!/usr/bin/env node
// npm run scripts:check: type-checks project/scripts/**/*.ts against the SDK and applies the guard rails (scripts/lib/script-check.mjs).
// Exits 1 when there is an error. Options: --dir <project> (default ./project), --json.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkScripts, formatProblems } from './lib/script-check.mjs'
import { scriptsDirOf } from './lib/script-meta.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const dirAt = args.indexOf('--dir')
const projectDir = dirAt >= 0 && args[dirAt + 1] ? path.resolve(args[dirAt + 1]) : path.join(REPO_ROOT, 'project')

let result
try {
  result = checkScripts(scriptsDirOf(projectDir), { baseDir: process.cwd() })
} catch (err) {
  console.error(`scripts:check: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(2)
}
const errors = result.problems.filter((p) => p.severity === 'error').length
if (args.includes('--json')) console.log(JSON.stringify(result, null, 2))
else {
  if (result.problems.length > 0) console.log(formatProblems(result.problems))
  console.log(`scripts:check: ${result.files.length} script file${result.files.length === 1 ? '' : 's'}, ${errors} error${errors === 1 ? '' : 's'}, ${result.problems.length - errors} warning${result.problems.length - errors === 1 ? '' : 's'}`)
}
process.exit(errors > 0 ? 1 : 0)
