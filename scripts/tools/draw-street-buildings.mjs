// Draws the street houses as transparent pictures, `<name>-clean.png`.
// node scripts/tools/draw-street-buildings.mjs [name...] [--out <dir>]   (default: all of them, into project/graphics/images/city-exports/new-buildings/other)
import { drawBuildings } from './drawBuildings.mjs'
import * as aToE from './street/houses-a-e.mjs'
import * as fToJ from './street/houses-f-j.mjs'

drawBuildings({ ...aToE, ...fToJ }, 'other')
