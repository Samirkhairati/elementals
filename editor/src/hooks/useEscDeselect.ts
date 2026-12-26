import { useEffect, useRef } from 'react'
import { isTypingTarget } from '@/lib/shortcuts'
import { useViewActiveRef } from '@/lib/viewActive'

/** Where Esc is not about the map: an open dialog or menu, and the panels with things of their own to leave. */
const ELSEWHERE = '[role="dialog"], [role="alertdialog"], [role="menu"], [data-testid="event-editor-panel"]'

/**
 * Esc lets go of what is selected on the map, when it means nothing else at that moment. Whatever else answers Esc comes first
 * (placing a sprite, a half-drawn shape, an open menu, a field): `busy` says whether one of those is going on, asked before any of them has
 * heard the key.
 */
export function useEscDeselect({ busy, deselect }: { busy: () => boolean; deselect: () => void }): void {
  const latest = useRef({ busy, deselect })
  latest.current = { busy, deselect }
  const shown = useViewActiveRef()
  useEffect(() => {
    let wasBusy = false
    // The last thing pressed was in one of those panels: the keyboard is theirs, wherever the focus is.
    let elsewhere = false
    const press = (e: PointerEvent) => {
      elsewhere = e.target instanceof Element && e.target.closest(ELSEWHERE) !== null
    }
    const before = (e: KeyboardEvent) => {
      if (e.key === 'Escape') wasBusy = latest.current.busy() || document.querySelector('[role="menu"], [role="dialog"], [role="alertdialog"]') !== null
    }
    const after = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || wasBusy || elsewhere || !shown.current) return
      if (isTypingTarget(e.target) || (e.target instanceof Element && e.target.closest(ELSEWHERE))) return
      latest.current.deselect()
    }
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('keydown', before, true)
    window.addEventListener('keydown', after)
    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('keydown', before, true)
      window.removeEventListener('keydown', after)
    }
  }, [shown])
}
