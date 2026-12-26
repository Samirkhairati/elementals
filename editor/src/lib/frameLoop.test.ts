import { describe, expect, it } from 'vitest'
import { startFrameLoop } from './frameLoop'

/** A fake display and timers: `run(ms, hz)` advances the clock, firing timers and, on each vsync at `hz`, frames. */
function fakeEnv() {
  let frames = new Map<number, (t: number) => void>()
  const timers = new Map<number, { at: number; cb: () => void }>()
  let next = 1
  let now = 0
  let lastVsync = 0
  const state = { hidden: false, focused: true, wakeups: 0 }
  return {
    state,
    env: {
      request: (cb: (t: number) => void) => {
        frames.set(next, cb)
        return next++
      },
      cancel: (id: number) => {
        frames.delete(id)
      },
      wait: (cb: () => void, ms: number) => {
        timers.set(next, { at: now + ms, cb })
        return next++
      },
      clearWait: (id: number) => {
        timers.delete(id)
      },
      hidden: () => state.hidden,
      focused: () => state.focused,
    },
    run(ms: number, hz: number) {
      const end = now + ms
      const period = 1000 / hz
      for (;;) {
        const vsync = lastVsync + period
        const timer = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0]
        if (timer && timer[1].at <= vsync) {
          if (timer[1].at > end) break
          now = timer[1].at
          timers.delete(timer[0])
          timer[1].cb()
          continue
        }
        if (vsync > end) break
        now = lastVsync = vsync
        const due = frames
        frames = new Map()
        state.wakeups += due.size
        for (const cb of due.values()) cb(now)
      }
      now = end
    },
    pending: () => frames.size + timers.size,
  }
}

describe('startFrameLoop', () => {
  it('caps a 165 Hz display to the asked rate', () => {
    const d = fakeEnv()
    let calls = 0
    startFrameLoop(() => calls++, { fps: 30 }, d.env)
    d.run(1000, 165)
    expect(calls).toBeGreaterThanOrEqual(28)
    expect(calls).toBeLessThanOrEqual(31)
  })

  it('still gets the full rate on a 60 Hz display', () => {
    const d = fakeEnv()
    let calls = 0
    startFrameLoop(() => calls++, { fps: 30 }, d.env)
    d.run(1000, 60)
    // every other frame, not every third (no frame is lost to timer jitter)
    expect(calls).toBeGreaterThanOrEqual(29)
    expect(calls).toBeLessThanOrEqual(31)
  })

  it('keeps its rate for a while without focus, then slows down, and stops while hidden', () => {
    const d = fakeEnv()
    let calls = 0
    startFrameLoop(() => calls++, { fps: 30, unfocusedFps: 5, graceMs: 2000 }, d.env)
    d.run(100, 120)
    d.state.focused = false
    calls = 0
    d.run(1000, 120)
    expect(calls).toBeGreaterThanOrEqual(28)
    d.run(1500, 120)
    calls = 0
    d.run(1000, 120)
    expect(calls).toBeLessThanOrEqual(6)
    calls = 0
    d.state.hidden = true
    d.run(1000, 120)
    expect(calls).toBe(0)
    d.state.hidden = false
    d.state.focused = true
    d.run(1000, 120)
    // a paused loop looks every quarter of a second whether it may go on
    expect(calls).toBeGreaterThanOrEqual(21)
  })

  it('pauses without focus when unfocusedFps is 0', () => {
    const d = fakeEnv()
    let calls = 0
    startFrameLoop(() => calls++, { unfocusedFps: 0, graceMs: 0 }, d.env)
    d.run(100, 60)
    calls = 0
    d.state.focused = false
    d.run(1000, 60)
    expect(calls).toBe(0)
  })

  it('sleeps between calls instead of waking on every display refresh', () => {
    const d = fakeEnv()
    startFrameLoop(() => {}, { fps: 30 }, d.env)
    d.run(1000, 165)
    expect(d.state.wakeups).toBeLessThan(45)
  })

  it('stop cancels the pending frame', () => {
    const d = fakeEnv()
    let calls = 0
    const stop = startFrameLoop(() => calls++, {}, d.env)
    d.run(200, 60)
    stop()
    const before = calls
    d.run(1000, 60)
    expect(calls).toBe(before)
    expect(d.pending()).toBe(0)
  })
})
