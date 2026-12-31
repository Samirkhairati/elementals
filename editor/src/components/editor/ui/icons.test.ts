// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ICONS } from './icons'

const SCENES = path.resolve(__dirname, '../../../../../project/scenes')

describe('ICONS', () => {
  it('has every icon the project scenes name (a missing one is drawn as a box)', () => {
    const missing = (fs.readdirSync(SCENES, { recursive: true }) as string[])
      .filter((f) => f.endsWith('.json'))
      .map((f) => ({ f, icon: (JSON.parse(fs.readFileSync(path.join(SCENES, f), 'utf8')) as { icon?: string }).icon }))
      .filter(({ icon }) => icon && !ICONS[icon])
    expect(missing).toEqual([])
  })
})
