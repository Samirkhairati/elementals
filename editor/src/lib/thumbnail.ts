// Small copies of big pictures for lists: a folder of tilesets or maps drew every row with the full picture (megabytes of data
// URL, decoded at its full size for a 26 px box), which held up opening the folder. The copy is made off the main thread, once
// per picture and size; until it is there the row shows its empty box.

import { useEffect, useState } from 'react'

/** Pictures with a data URL up to this long are drawn as they are: small enough to need no copy. */
const SMALL_URL = 48 * 1024
/** How many copies are kept, oldest first out. */
const KEEP = 400
/** Copies being made at the same time. */
const AT_ONCE = 3

/** picture URL -> box size -> the copy's URL. */
const made = new Map<string, Map<number, string>>()
const waiting = new Map<string, Map<number, Promise<string>>>()
let running = 0
const queue: (() => void)[] = []

const canCopy = () => typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function'

const next = () => {
  running--
  queue.shift()?.()
}
const slot = () =>
  new Promise<void>((resolve) => {
    const start = () => {
      running++
      resolve()
    }
    if (running < AT_ONCE) start()
    else queue.push(start)
  })

async function copy(url: string, box: number): Promise<string> {
  await slot()
  try {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob())
    const scale = Math.min(1, box / Math.max(bitmap.width, bitmap.height))
    if (scale === 1) {
      bitmap.close()
      return url
    }
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
    const ctx = canvas.getContext('2d')
    if (!ctx) return url
    ctx.imageSmoothingQuality = 'medium'
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return URL.createObjectURL(await canvas.convertToBlob())
  } catch {
    return url // not something we can copy: the picture itself
  } finally {
    next()
  }
}

function remember(url: string, box: number, thumb: string): void {
  const sizes = made.get(url) ?? new Map<number, string>()
  sizes.set(box, thumb)
  made.delete(url)
  made.set(url, sizes)
  if (made.size <= KEEP) return
  const [oldest, old] = made.entries().next().value!
  made.delete(oldest)
  for (const t of old.values()) if (t.startsWith('blob:')) URL.revokeObjectURL(t)
}

function thumbnailOf(url: string, box: number): Promise<string> {
  const known = waiting.get(url)?.get(box)
  if (known) return known
  const job = copy(url, box).then((thumb) => {
    remember(url, box, thumb)
    const jobs = waiting.get(url)
    jobs?.delete(box)
    if (jobs?.size === 0) waiting.delete(url)
    return thumb
  })
  waiting.set(url, (waiting.get(url) ?? new Map<number, Promise<string>>()).set(box, job))
  return job
}

/** The URL to draw picture `url` with in a box of `size` CSS pixels: a small copy for a big picture (undefined until it is made), else `url`. */
export function useThumbnail(url: string | undefined, size: number): string | undefined {
  const plain = !url || url.length <= SMALL_URL || !canCopy()
  const box = Math.ceil(size * Math.min(3, Math.max(2, globalThis.devicePixelRatio || 1)))
  const ready = plain ? url : made.get(url)?.get(box)
  const [, redraw] = useState(0)
  useEffect(() => {
    if (plain || ready !== undefined) return
    let live = true
    void thumbnailOf(url, box).then(() => {
      if (live) redraw((n) => n + 1)
    })
    return () => {
      live = false
    }
  }, [url, box, plain, ready])
  return ready
}
