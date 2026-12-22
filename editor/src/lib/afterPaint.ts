// "Show the click first, then do the work": a pick that redraws a lot (selecting a node, opening a map, changing the tool)
// runs right after the browser painted the highlighted row or button. See hooks/usePick.

type Schedule = (work: () => void) => () => void

/** After the next frame is on screen; at once-ish when the window draws no frames (hidden). Returns a cancel. */
const nextPaint: Schedule = (work) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const frame = requestAnimationFrame(() => {
    clearTimeout(timer)
    timer = setTimeout(work, 0)
  })
  timer = setTimeout(() => {
    cancelAnimationFrame(frame)
    work()
  }, 100)
  return () => {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }
}

let schedule = nextPaint

/** Runs `work` once the current changes are painted; the returned function cancels it. */
export const afterPaint: Schedule = (work) => schedule(work)

/** Tests have no paint to wait for (test/setup.ts runs the work at once); null restores the real one. */
export function setPaintSchedule(next: Schedule | null): void {
  schedule = next ?? nextPaint
}
