#!/usr/bin/env node
// npm run starter -- --out <dir> [--project <dir>] [--start <map id>] [--dry-run]: writes a clean copy of the project (the
// start map, every map reachable from it by warps, the data they use, no backups) with a README on how to open it.
// See scripts/lib/starter.mjs.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { planStarter, writeStarter } from './lib/starter.mjs'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const value = (flag) => {
  const i = args.indexOf(flag)
  return i >= 0 ? args[i + 1] : undefined
}
const out = value('--out')
const projectDir = path.resolve(value('--project') ?? process.env.ELEMENTALS_PROJECT_DIR ?? path.join(REPO, 'project'))
const dryRun = args.includes('--dry-run')
if (!out && !dryRun) {
  console.error('usage: npm run starter -- --out <dir> [--project <dir>] [--start <map id>] [--dry-run]')
  process.exit(2)
}
const plan = planStarter(projectDir, { start: value('--start') })
if (!plan.maps.length) {
  console.error(`no map "${plan.start}" in ${projectDir}`)
  process.exit(1)
}
console.log(`start map: ${plan.start}`)
console.log(`maps (${plan.maps.length}): ${plan.maps.map((m) => m.id).join(', ')}`)
if (plan.scenes.length > 0) console.log(`map scenes: ${plan.scenes.join(', ')}`)
if (plan.left.length > 0) console.log(`left out (not reachable): ${plan.left.join(', ')}`)
if (plan.missing.length > 0) console.log(`warps to maps that do not exist: ${plan.missing.join(', ')}`)
if (dryRun) {
  console.log(`${plan.files.length} file(s) would be copied`)
} else {
  try {
    const { written } = writeStarter(projectDir, out, plan)
    console.log(`wrote ${written} file(s) to ${path.resolve(out)}`)
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}
