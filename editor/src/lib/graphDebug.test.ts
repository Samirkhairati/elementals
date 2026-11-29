import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GameDebugStore, RECENT_MS, loadBreakpoints, parseSnapshot, toggleBreakpoints, viewForGraph } from './graphDebug'

const snap = (extra: Record<string, unknown> = {}) => ({ type: 'state', runs: [{ run: 1, owner: { map: 'demo', entity: 'e1', state: 0 }, common: null, nodes: ['a'] }], recent: ['a', 'b'], paused: null, breakpoints: [], ...extra })

function fakeSource() {
  return { onopen: null as (() => void) | null, onerror: null as (() => void) | null, onmessage: null as ((e: { data: string }) => void) | null, closed: false, readyState: 0, close() { this.closed = true } }
}

beforeEach(() => localStorage.clear())

describe('graph debugger: pure parts', () => {
  it('parseSnapshot keeps a state snapshot and drops anything else', () => {
    expect(parseSnapshot({ type: 'hello' })).toBeNull()
    expect(parseSnapshot('x')).toBeNull()
    const s = parseSnapshot({ ...snap(), recent: ['a', 3], paused: { run: 1, node: 'a', common: 'fn' } })!
    expect(s.recent).toEqual(['a'])
    expect(s.runs[0].owner).toEqual({ map: 'demo', entity: 'e1', state: 0 })
    expect(s.paused).toEqual({ run: 1, node: 'a', common: 'fn' })
  })

  it('viewForGraph keeps to the nodes of one graph', () => {
    const s = parseSnapshot(snap({ paused: { run: 1, node: 'a', common: null } }))
    const v = viewForGraph(s, new Set(['a', 'c']), new Map([['a', 100], ['c', -5000], ['zz', 100]]), 200)
    expect([...v.running]).toEqual(['a'])
    expect([...v.recent]).toEqual(['a'])
    expect(v.paused).toBe('a')
    expect(viewForGraph(s, new Set(['c']), new Map()).paused).toBeNull()
  })

  it('toggleBreakpoints adds all, or removes all when every one is set', () => {
    expect(toggleBreakpoints([], ['a', 'b'])).toEqual(['a', 'b'])
    expect(toggleBreakpoints(['a'], ['a', 'b'])).toEqual(['a', 'b'])
    expect(toggleBreakpoints(['a', 'b', 'c'], ['a', 'b'])).toEqual(['c'])
  })
})

describe('GameDebugStore', () => {
  it('connects on the first listener, sends the breakpoints when open, and takes snapshots', () => {
    const posts: Array<[string, unknown]> = []
    const src = fakeSource()
    let t = 1000
    const store = new GameDebugStore({ base: () => 'http://localhost:5175/', connect: () => src, post: (url, body) => posts.push([url, body]), now: () => t })
    expect(store.getState().status).toBe('unavailable')
    const stop = store.subscribe(() => {})
    expect(store.getState().status).toBe('connecting')
    store.setBreakpoints(['n1'])
    src.onopen?.()
    expect(posts.at(-1)).toEqual(['http://localhost:5175/__debug/command', { type: 'breakpoints', ids: ['n1'] }])
    src.onmessage?.({ data: JSON.stringify(snap()) })
    expect(store.getState().snapshot?.runs).toHaveLength(1)
    expect([...store.getState().recentAt.keys()]).toEqual(['a', 'b'])
    t += RECENT_MS + 1
    store.receive(snap({ recent: [] }))
    expect(store.getState().recentAt.size).toBe(0)
    store.continue()
    store.step()
    expect(posts.slice(-2).map(([, b]) => b)).toEqual([{ type: 'continue' }, { type: 'step' }])
    expect(loadBreakpoints()).toEqual(['n1'])
    stop()
    expect(src.closed).toBe(true)
    expect(store.getState().status).toBe('unavailable')
  })

  it('without a connection (no EventSource) commands go nowhere', () => {
    const posts: unknown[] = []
    const store = new GameDebugStore({ connect: () => null, post: (_u, b) => posts.push(b) })
    store.subscribe(() => {})
    store.toggleBreakpoints(['x'])
    expect(store.getState().breakpoints).toEqual(['x'])
    expect(posts).toEqual([])
  })
})

describe('GameDebugStore: reconnecting', () => {
  it('closes a failed connection and tries again later, waiting longer each time', () => {
    vi.useFakeTimers()
    try {
      const made: ReturnType<typeof fakeSource>[] = []
      const store = new GameDebugStore({ connect: () => (made.push(fakeSource()), made[made.length - 1]), post: () => {} })
      const stop = store.subscribe(() => {})
      made[0].onerror?.()
      expect(made[0].closed).toBe(true)
      expect(store.getState().status).toBe('connecting')
      vi.advanceTimersByTime(1999)
      expect(made).toHaveLength(1)
      vi.advanceTimersByTime(1)
      expect(made).toHaveLength(2)
      made[1].onerror?.()
      vi.advanceTimersByTime(2000)
      expect(made).toHaveLength(2) // now 4 s
      vi.advanceTimersByTime(2000)
      expect(made).toHaveLength(3)
      made[2].onopen?.()
      expect(store.getState().status).toBe('connected')
      stop()
      expect(made[2].closed).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})
