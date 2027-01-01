import { beforeEach, describe, expect, it, vi } from 'vitest'
import { graphicActions } from './graphicActions'
import { buildProjectReferences } from '@/lib/referenceIndex'
import type { DatabaseData } from './useDatabaseData'

const moved = vi.hoisted(() => ({ portraits: vi.fn(), themes: vi.fn() }))
vi.mock('@/lib/textProject', () => ({ movePortraits: moved.portraits }))
vi.mock('@/lib/gameView', () => ({ moveThemePictures: moved.themes }))
vi.mock('./mapIo', () => ({ saveMapFile: vi.fn() }))

function rig(renamed: { ok: true } | { ok: false; error: string } = { ok: true }) {
  const data = {
    sprites: { graphics: [{ id: 'ui/window.png' }], graphicFolders: ['ui', 'skins'], characters: {}, renameGraphic: vi.fn(async () => renamed), moveGraphicFolder: vi.fn(async () => renamed) },
    documents: [],
    refs: buildProjectReferences([], []),
    reload: vi.fn(async () => {}),
  }
  return { data, actions: graphicActions(data as unknown as DatabaseData) }
}

describe('a renamed picture', () => {
  beforeEach(() => {
    moved.portraits.mockReset()
    moved.themes.mockReset().mockResolvedValue('')
  })

  it('is followed by the speakers and the themes of the windows', async () => {
    const { data, actions } = rig()
    expect((await actions.rename('ui/window.png', 'skins/window.png')).ok).toBe(true)
    const change = [{ from: 'ui/window.png', to: 'skins/window.png' }]
    expect(moved.portraits).toHaveBeenCalledWith(change)
    expect(moved.themes).toHaveBeenCalledWith(change)
    expect(data.reload).toHaveBeenCalled()
  })

  it('with its folder too', async () => {
    await rig().actions.changeFolder('ui', 'skins/ui')
    expect(moved.themes).toHaveBeenCalledWith([{ from: 'ui/window.png', to: 'skins/ui/window.png' }])
  })

  it('leaves them alone when the file could not be renamed, and says when the themes could not be saved', async () => {
    expect((await rig({ ok: false, error: 'busy' }).actions.rename('ui/window.png', 'ui/box.png')).error).toBe('busy')
    expect(moved.themes).not.toHaveBeenCalled()
    moved.themes.mockResolvedValue('disk full')
    const r = await rig().actions.rename('ui/window.png', 'ui/box.png')
    expect(r.ok).toBe(false)
    expect(r.error).toContain('disk full')
  })
})
