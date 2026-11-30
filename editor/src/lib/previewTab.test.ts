import { beforeEach, describe, expect, it } from 'vitest'
import { previewTab } from './previewTab'

describe('previewTab', () => {
  beforeEach(() => previewTab.reset())

  it('holds one preview tab; the next one replaces it', () => {
    previewTab.set('map:a')
    previewTab.set('map:b')
    expect(previewTab.get()).toBe('map:b')
  })

  it('keeps a tab only when it is the preview', () => {
    previewTab.set('map:a')
    previewTab.keep('map:b')
    expect(previewTab.get()).toBe('map:a')
    previewTab.keep('map:a')
    expect(previewTab.get()).toBeNull()
  })

  it('forgets the preview when its tab closes, and tells listeners', () => {
    let calls = 0
    const off = previewTab.subscribe(() => calls++)
    previewTab.set('map:a')
    previewTab.closed('map:other')
    previewTab.closed('map:a')
    off()
    expect(previewTab.get()).toBeNull()
    expect(calls).toBe(2)
  })
})
