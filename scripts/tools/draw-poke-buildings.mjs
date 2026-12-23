// Draws the poke buildings as transparent pictures, `<name>-clean.png`.
// node scripts/tools/draw-poke-buildings.mjs [name...] [--out <dir>]   (default: all of them, into project/graphics/images/city-exports/new-buildings/poke)
import { drawBuildings } from './drawBuildings.mjs'
import { centre } from './poke/centre.mjs'
import { berry } from './poke/berry.mjs'
import { care } from './poke/care.mjs'
import { gym } from './poke/gym.mjs'
import { lab } from './poke/lab.mjs'
import { mart } from './poke/mart.mjs'

drawBuildings({ centre, mart, care, berry, lab, gym }, 'poke')
