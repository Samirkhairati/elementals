import { describe, expect, it } from 'vitest'
import { noteMapWrittenElsewhere, takeMapsWrittenElsewhere } from './externalMapWrites'
import { mapKey } from './saveQueue'

describe('externalMapWrites', () => {
  it('hands the written maps over once', () => {
    noteMapWrittenElsewhere({ folderPath: null, fileName: 'city.json' })
    noteMapWrittenElsewhere({ folderPath: 'towns', fileName: 'neo.json' })
    expect([...takeMapsWrittenElsewhere()].sort()).toEqual([mapKey({ folderPath: null, fileName: 'city.json' }), mapKey({ folderPath: 'towns', fileName: 'neo.json' })].sort())
    expect(takeMapsWrittenElsewhere().size).toBe(0)
  })
})
