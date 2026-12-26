import { describe, expect, it } from 'vitest'
import { silhouetteRuns } from './silhouette'

const read = (rows: string[]) => (x: number, y: number) => (rows[y][x] === '#' ? 255 : 0)

describe('silhouetteRuns', () => {
  it('is the filled runs of each row', () => {
    expect(silhouetteRuns(read(['.##.#', '.....', '#####']), 5, 3, 1)).toEqual([
      { x: 1, y: 0, w: 2, h: 1 },
      { x: 4, y: 0, w: 1, h: 1 },
      { x: 0, y: 2, w: 5, h: 1 },
    ])
  })

  it('a cell counts when any pixel of it is filled, and the last cells are cut at the edge', () => {
    expect(silhouetteRuns(read(['#....', '.....', '....#']), 5, 3, 2)).toEqual([
      { x: 0, y: 0, w: 2, h: 2 },
      { x: 4, y: 2, w: 1, h: 1 },
    ])
  })

  it('nothing in it is nothing to hit', () => {
    expect(silhouetteRuns(() => 10, 4, 4, 2)).toEqual([])
  })
})
