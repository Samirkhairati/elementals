import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { plainText } from '../../../../../shared/text/codes'
import type { Speaker } from '../../../../../shared/text/dialogues'
import { dialogueTextArea, FONT_DESIGN_SIZE } from '../../../../../shared/text/layout'
import { prepareCanvas } from '@/lib/canvas2d'
import { GAME_FONT, layOutText, letterAdvance, previewValues, TEXT_BOX, textWidth, useGameFont } from '@/lib/gameText'
import { useGamePlayerName } from '@/lib/gameView'
import { IconButton } from '../events/primitives'

// The game's panel colours (game/src/components/dialoguePanel.ts).
const INK = '#1f2433'
const PAPER = '#fffaf0'
const PAPER_EDGE = '#d8c9a0'
const PLATE = '#ffd978'

const WIDTH = 460
const MARGIN = 14
const scale = (WIDTH - MARGIN * 2) / TEXT_BOX.w
const PLATE_H = TEXT_BOX.line + 12
const HEIGHT = Math.round((TEXT_BOX.h + PLATE_H - 10) * scale + MARGIN * 2)

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number, fill: string) {
  const box = (dx: number, dy: number, inset: number, r: number) => {
    ctx.beginPath()
    ctx.roundRect(x + dx + inset, y + dy + inset, w - inset * 2, h - inset * 2, r)
  }
  ctx.fillStyle = 'rgba(0,0,0,0.2)'
  box(1, 6, 0, radius)
  ctx.fill()
  ctx.fillStyle = fill
  box(0, 0, 0, radius)
  ctx.fill()
  ctx.strokeStyle = PAPER_EDGE
  ctx.lineWidth = 2
  box(0, 0, 7, Math.max(2, radius - 6))
  ctx.stroke()
  ctx.strokeStyle = INK
  ctx.lineWidth = 4
  box(0, 0, 0, radius)
  ctx.stroke()
}

/** A text as the game's box shows it: the speaker's name and portrait, colours, line breaks and pages. */
export function TextBoxPreview({ text, speaker, speakerText, images }: { text: string; speaker?: Speaker; /** The name to show (translated, or typed in). */ speakerText: string; images: Record<string, string> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const ready = useGameFont()
  const player = useGamePlayerName()
  const url = speaker?.portrait ? images[speaker.portrait] : undefined
  const [picture, setPicture] = useState<{ url: string; image: HTMLImageElement } | null>(null)
  useEffect(() => {
    if (!url) return
    const image = new Image()
    let alive = true
    image.onload = () => alive && setPicture({ url, image })
    image.src = url
    return () => {
      alive = false
    }
  }, [url])
  // (measured again when the font is there)
  const laid = useMemo(() => layOutText(text, previewValues(player), !!url), [text, player, url, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPage] = useState(0)
  const page = Math.min(picked, laid.pages.length - 1)
  const name = plainText(speakerText, previewValues(player))

  useEffect(() => {
    const ctx = canvas.current && prepareCanvas(canvas.current, WIDTH, HEIGHT)
    if (!ctx) return
    ctx.translate(MARGIN, MARGIN)
    ctx.scale(scale, scale)
    ctx.translate(0, PLATE_H - 10)
    const { line, w, h } = TEXT_BOX
    panel(ctx, 0, 0, w, h, 18, PAPER)
    ctx.textBaseline = 'alphabetic'
    ctx.font = `${line}px ${GAME_FONT}, monospace`
    const px = line / FONT_DESIGN_SIZE
    const write = (s: string, x: number, y: number, colorAt: (i: number) => string) => {
      let left = x
      for (let i = 0; i < s.length; i++) {
        ctx.fillStyle = 'rgba(31,36,51,0.22)'
        ctx.fillText(s[i], left + px, y + 13 * px)
        ctx.fillStyle = colorAt(i)
        ctx.fillText(s[i], left, y + 12 * px)
        left += letterAdvance(s[i]) * px
      }
    }
    if (name) {
      const inset = Math.round(TEXT_BOX.padding * 1.3)
      panel(ctx, 20, 10 - PLATE_H, textWidth(name) + inset * 1.4, PLATE_H, 12, speaker?.color ? PAPER : PLATE)
      write(name, 20 + inset * 0.7, 16 - PLATE_H, () => speaker?.color ?? INK)
    }
    const area = dialogueTextArea(TEXT_BOX, !!url)
    if (area.portrait && picture?.url === url) {
      const { x, y, size } = area.portrait
      const { naturalWidth: pw, naturalHeight: ph } = picture!.image
      const zoom = size / Math.max(1, pw, ph)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(picture!.image, x + (size - pw * zoom) / 2, y + (size - ph * zoom) / 2, pw * zoom, ph * zoom)
    }
    let at = 0
    const colors = laid.marks[page]?.colors ?? []
    laid.pages[page].split('\n').forEach((row, i) => {
      const from = at
      write(row, area.left, area.top + i * line, (k) => colors.find((c) => from + k >= c.start && from + k < c.start + c.length)?.color ?? INK)
      at += row.length + 1
    })
    // the arrow (more to come) or the square (the last page)
    const s = line / 5
    const [cx, cy] = [w - line * 0.75, h - line * 0.7]
    ctx.fillStyle = INK
    ctx.beginPath()
    if (page < laid.pages.length - 1) {
      ctx.moveTo(cx - s, cy - s * 0.65)
      ctx.lineTo(cx + s, cy - s * 0.65)
      ctx.lineTo(cx, cy + s * 0.7)
    } else ctx.roundRect(cx - s * 0.65, cy - s * 0.65, s * 1.3, s * 1.3, s * 0.3)
    ctx.fill()
  }, [laid, page, name, speaker?.color, url, picture, ready])

  return (
    <div className="flex flex-col gap-1" data-testid="text-box-preview">
      <canvas ref={canvas} role="img" aria-label="How the game shows it" className="max-w-full rounded border border-border bg-[#6f9a6a]" style={{ width: WIDTH, aspectRatio: `${WIDTH} / ${HEIGHT}` }} />
      <div className="flex h-6 items-center gap-1 text-[11px] text-muted-foreground">
        {laid.pages.length > 1 && (
          <>
            <IconButton title="Page before" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft className="h-3.5 w-3.5" /></IconButton>
            <span className="ed-mono">{page + 1} / {laid.pages.length}</span>
            <IconButton title="Next page" disabled={page >= laid.pages.length - 1} onClick={() => setPage(page + 1)}><ChevronRight className="h-3.5 w-3.5" /></IconButton>
            <span className="text-amber-400">Too long for one box: the player presses the action key {laid.pages.length} times.</span>
          </>
        )}
      </div>
    </div>
  )
}
