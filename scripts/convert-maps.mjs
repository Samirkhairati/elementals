#!/usr/bin/env node
// Convert maps to scenes (docs/scenes-and-maps-plan.md phase 4): every map of project/maps becomes a level scene under
// project/scenes/maps/, keeping its game id. A dry run unless --write; --only <game id or path> converts one; --project <dir>.
// Never run with an editor open on the project. All logic lives in scripts/lib/convertMaps.mjs.
import { runCli } from './lib/convertMaps.mjs'

process.exitCode = runCli(process.argv.slice(2))
