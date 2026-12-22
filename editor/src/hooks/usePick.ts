import { useCallback, useEffect, useRef, useState } from 'react'
import { afterPaint } from '@/lib/afterPaint'

/**
 * A pick that is highlighted at once while the work it starts (selecting a node, opening a map) runs after the paint.
 *
 * `current` is what is really picked. `shown` is what to highlight: the clicked value until `current` changes, or until the
 * work is over without changing it (a map that could not be opened). A second pick before the first one started replaces it.
 */
export function usePick<T>(current: T): { shown: T; pick: (value: T, work: () => unknown) => void } {
  const [picking, setPicking] = useState<{ value: T; from: T } | null>(null)
  const currentRef = useRef(current)
  currentRef.current = current
  const cancel = useRef<(() => void) | undefined>(undefined)
  useEffect(() => () => cancel.current?.(), [])

  const pick = useCallback((value: T, work: () => unknown) => {
    cancel.current?.()
    const mine = { value, from: currentRef.current }
    const done = () => void afterPaint(() => setPicking((p) => (p === mine ? null : p)))
    setPicking(mine)
    cancel.current = afterPaint(() => {
      cancel.current = undefined
      const result = work()
      if (result instanceof Promise) void result.finally(done)
      else done()
    })
  }, [])

  return { shown: picking && Object.is(picking.from, current) ? picking.value : current, pick }
}
