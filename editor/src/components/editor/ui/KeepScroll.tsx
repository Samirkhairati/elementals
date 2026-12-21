import { useEffect, useLayoutEffect, useRef } from 'react'
import { settleScroll } from '@/lib/keepScroll'

/**
 * The first child of a scrolling panel whose contents change with the selection: keeps the panel where it is scrolled to
 * when they get shorter (`lib/keepScroll.ts`), before the browser paints. It takes no space itself; the room it needs is
 * an invisible pixel placed past the contents. `page` names what the panel shows when that can change altogether (a tab):
 * another page starts at the top.
 */
export function KeepScroll({ page }: { page?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const shown = useRef(page)
  const forget = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    if (shown.current === page) return
    shown.current = page
    const pixel = ref.current
    if (!pixel?.parentElement) return
    pixel.style.display = 'none'
    pixel.parentElement.scrollTop = 0
    forget.current?.()
  }, [page])
  useEffect(() => {
    const pixel = ref.current
    const panel = pixel?.parentElement
    if (!pixel || !panel || typeof ResizeObserver === 'undefined') return
    if (getComputedStyle(panel).position === 'static') panel.style.position = 'relative'

    const contentHeight = () => {
      if (pixel.style.display === 'none') return panel.scrollHeight
      // the pixel is part of scrollHeight: measure the other children
      const from = panel.getBoundingClientRect().top + panel.clientTop - panel.scrollTop
      let bottom = 0
      for (const child of panel.children) if (child !== pixel) bottom = Math.max(bottom, child.getBoundingClientRect().bottom - from)
      return Math.max(panel.clientHeight, bottom + (parseFloat(getComputedStyle(panel).paddingBottom) || 0))
    }
    let last = { top: panel.scrollTop, content: contentHeight() }
    forget.current = () => {
      last = { top: 0, content: contentHeight() }
    }
    const settle = () => {
      const view = panel.clientHeight
      if (view === 0) return // hidden: nothing to keep, and nothing to learn
      const content = contentHeight()
      const { top, end } = settleScroll(last, { top: panel.scrollTop, content }, view)
      pixel.style.display = end ? 'block' : 'none'
      if (end) pixel.style.top = `${end - 1}px`
      if (Math.abs(panel.scrollTop - top) >= 1) panel.scrollTop = top
      last = { top: panel.scrollTop, content }
    }

    const sizes = new ResizeObserver(settle)
    const watch = () => {
      sizes.disconnect()
      sizes.observe(panel)
      for (const child of panel.children) if (child !== pixel) sizes.observe(child)
    }
    watch()
    const children = new MutationObserver(watch)
    children.observe(panel, { childList: true })
    panel.addEventListener('scroll', settle, { passive: true })
    return () => {
      sizes.disconnect()
      children.disconnect()
      panel.removeEventListener('scroll', settle)
    }
  }, [])
  return <div ref={ref} aria-hidden data-keep-scroll="" className="pointer-events-none invisible absolute left-0 h-px w-px" style={{ display: 'none' }} />
}
