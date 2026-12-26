// One animation loop for the editor's previews (animated looks on the canvas, sprite and GIF previews, the shader
// preview). requestAnimationFrame alone runs at the display's rate (120-165 Hz on ProMotion screens) and, in the dev
// Electron build, never slows down in the background (background throttling is off there, see electron/main.ts), so
// a preview left playing kept the GPU busy for hours. This loop caps the rate, slows down once the window has not had
// the focus for a while (someone typing in the window beside it still sees a smooth preview) and does nothing while the
// page is hidden.

export interface FrameLoopOptions {
  /** Calls per second at most while the window has focus. */
  fps?: number
  /** Calls per second at most once another window has had the focus for `graceMs` (0 = paused). */
  unfocusedFps?: number
  /** How long the full rate goes on without the focus. */
  graceMs?: number
}

export const PREVIEW_FPS = 30
export const UNFOCUSED_FPS = 8
export const UNFOCUSED_GRACE_MS = 10 * 60_000

interface FrameEnv {
  request: (cb: (t: number) => void) => number
  cancel: (id: number) => void
  wait: (cb: () => void, ms: number) => number
  clearWait: (id: number) => void
  hidden: () => boolean
  focused: () => boolean
}

/** How often a paused loop (hidden page, unfocused with unfocusedFps 0) looks whether it may run again. */
const PAUSED_CHECK_MS = 250

const browserEnv = (): FrameEnv | null =>
  typeof requestAnimationFrame === 'undefined'
    ? null
    : {
        request: (cb) => requestAnimationFrame(cb),
        cancel: (id) => cancelAnimationFrame(id),
        wait: (cb, ms) => window.setTimeout(cb, ms),
        clearWait: (id) => window.clearTimeout(id),
        hidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
        focused: () => typeof document === 'undefined' || document.hasFocus(),
      }

/**
 * Calls `onFrame(now)` at most `fps` times a second until the returned stop function is called. Between calls it
 * sleeps on a timer and only then asks for an animation frame, so the page is not woken on every display refresh.
 */
export function startFrameLoop(onFrame: (now: number) => void, options: FrameLoopOptions = {}, env: FrameEnv | null = browserEnv()): () => void {
  if (!env) return () => {}
  const fps = options.fps ?? PREVIEW_FPS
  const unfocusedFps = options.unfocusedFps ?? UNFOCUSED_FPS
  const graceMs = options.graceMs ?? UNFOCUSED_GRACE_MS
  /** When the window was last seen with the focus. */
  let focusedAt: number | null = null
  let frame = 0
  let timer = 0
  let stopped = false
  const schedule = (ms: number) => {
    timer = env.wait(() => {
      timer = 0
      if (!stopped) frame = env.request(tick)
    }, ms)
  }
  const tick = (now: number) => {
    frame = 0
    if (stopped) return
    if (focusedAt === null || env.focused()) focusedAt = now
    const rate = env.hidden() ? 0 : now - focusedAt <= graceMs ? fps : unfocusedFps
    if (rate <= 0) return schedule(PAUSED_CHECK_MS)
    onFrame(now)
    // sleep until just before the next call is due; the animation frame after it lines up with the display
    // (the 2 ms of slack keep a 60 Hz display at 30 calls for fps 30)
    schedule(1000 / rate - 2)
  }
  frame = env.request(tick)
  return () => {
    stopped = true
    if (frame) env.cancel(frame)
    if (timer) env.clearWait(timer)
  }
}
