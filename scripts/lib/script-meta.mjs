// Library behind scripts/script-meta.mjs: reads the metadata of the project's scripts (`project/scripts/**/*.ts`) by importing
// them in Node 24 (types stripped natively) with `elementals` resolved to the SDK in shared/script. Writes nothing.
//
// The editor runs the CLI in a child process (like the asset sync) and caches the result per file; the asset sync runs it to
// clean the records of resource tables. Scripts are executed when imported: only the project's own are ever read.
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { moduleMetadata } from '../../shared/script/sdk.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..')
export const SDK_ENTRY = path.join(REPO_ROOT, 'shared', 'script', 'index.ts')
/** What a test of the scripts imports as 'elementals/testing' (the contract; the game's test runner gives it its bodies). */
export const SDK_TESTING_ENTRY = path.join(REPO_ROOT, 'shared', 'script', 'testing.ts')
export const SCRIPT_META_CLI = path.join(REPO_ROOT, 'scripts', 'script-meta.mjs')

const posix = (p) => p.split(path.sep).join('/')

let hooked = false

/** Makes `import 'elementals'` mean the SDK (once per process). */
export function installSdkResolver() {
  if (hooked) return
  hooked = true
  const sdk = pathToFileURL(SDK_ENTRY).href
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'elementals') return { url: sdk, shortCircuit: true }
      return nextResolve(specifier, context)
    },
  })
}

/** A test of the project's scripts (`*.test.ts`, run by `npm run scripts:test`): not a script, never bundled. */
export const isScriptTestFile = (file) => file.endsWith('.test.ts')

/**
 * The `.ts` files below a directory (sorted, dot entries and `.d.ts` skipped), absolute. Tests (`*.test.ts`) only with
 * `{ tests: true }` (the type check reads them, the sync and the metadata do not).
 */
export function listScriptFiles(dir, { tests = false } = {}) {
  const out = []
  const walk = (d) => {
    let entries
    try {
      entries = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const full = path.join(d, e.name)
      if (e.isDirectory()) walk(full)
      else if (e.isFile() && e.name.endsWith('.ts') && !e.name.endsWith('.d.ts') && (tests || !isScriptTestFile(e.name))) out.push(full)
    }
  }
  walk(dir)
  return out
}

/** `demo/elevator` for `<dir>/demo/elevator.ts`. */
export const scriptIdOf = (dir, file) => posix(path.relative(dir, file)).replace(/\.ts$/, '')

/** The scripts directory of a project directory. */
export const scriptsDirOf = (projectDir) => path.join(projectDir, 'scripts')

/**
 * Imports every script below `scriptsDir` and describes it: `[{ id, meta }]`, or `{ id, error }` for a file that cannot be
 * imported (a syntax error, an enum, a missing import, a throw at the top level).
 */
export async function readScriptMetadata(scriptsDir) {
  installSdkResolver()
  const scripts = []
  for (const file of listScriptFiles(scriptsDir)) {
    const id = scriptIdOf(scriptsDir, file)
    try {
      const mod = await import(pathToFileURL(file).href)
      scripts.push({ id, meta: moduleMetadata(mod) })
    } catch (err) {
      scripts.push({ id, error: err instanceof Error ? err.message : String(err) })
    }
  }
  return { scripts }
}

/**
 * Runs the CLI as a child process and parses its JSON; null with a reason when it fails. Used by the asset sync (which is
 * synchronous); the editor spawns the same CLI itself.
 */
export function readScriptMetadataSync(projectDir, { timeoutMs = 60_000 } = {}) {
  const result = spawnSync(process.execPath, [SCRIPT_META_CLI, '--dir', projectDir], { encoding: 'utf8', timeout: timeoutMs })
  if (result.error) return { data: null, reason: result.error.message }
  if (result.status !== 0) return { data: null, reason: (result.stderr || `exit code ${result.status}`).trim() }
  try {
    return { data: JSON.parse(result.stdout), reason: '' }
  } catch (e) {
    return { data: null, reason: `not valid JSON: ${e.message}` }
  }
}

/** The resource tables the scripts declare, by id (the first declaration wins). */
export function resourceDefsOf(metadata) {
  const defs = new Map()
  for (const s of metadata?.scripts ?? []) for (const r of s.meta?.resources ?? []) if (!defs.has(r.id)) defs.set(r.id, r)
  return defs
}
