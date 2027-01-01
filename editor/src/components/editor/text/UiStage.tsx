import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import uiCss from '../../../../../game/src/ui/ui.css?raw'
import { dialogueBoxMetrics, dialogueStyleOf, dialogueTextArea, FONT_DESIGN_SIZE } from '../../../../../shared/text/layout'
import { textRuns } from '../../../../../shared/text/runs'
import { themePictures, withoutMissingPictures, type UiTheme } from '../../../../../shared/uiTheme'
import { themeCss, type ThemePicture } from '../../../../../shared/uiThemeCss'
import { GAME_FONT, useGameFont } from '@/lib/gameText'

/** The screen the previews show: the usual shape, at the size the game's view has on most windows. */
const SCREEN = { width: 1280, height: 720 }

// The game's own sheet, with the editor's name for its font; what slides in there stands still here.
const SHEET = `${uiCss.replaceAll('GameFont', GAME_FONT)}\n.ui-layer { pointer-events: none !important; } .ui-dialogue-box { animation: none !important; }`

/** The theme's pictures, once the browser has them. */
function usePictures(theme: UiTheme, images: Record<string, string>): ReadonlyMap<string, ThemePicture> {
  const [loaded, setLoaded] = useState<ReadonlyMap<string, ThemePicture>>(new Map())
  const wanted = themePictures(theme).filter((id) => images[id] && loaded.get(id)?.url !== images[id])
  const key = wanted.join('|')
  useEffect(() => {
    let alive = true
    for (const id of wanted) {
      const image = new Image()
      image.onload = () => alive && setLoaded((all) => new Map(all).set(id, { url: images[id], width: image.naturalWidth, height: image.naturalHeight }))
      image.src = images[id]
    }
    return () => {
      alive = false
    }
  }, [key, images]) // eslint-disable-line react-hooks/exhaustive-deps
  return loaded
}

/**
 * The game's windows in the editor, drawn by the game's own style sheets (game/src/ui/ui.css and the theme's) in a tree of their own,
 * so neither side's styles reach the other. Shows the screen from `top` down, `shownWidth` pixels wide.
 */
export function UiStage({ theme, images, shownWidth, top = 0, label, children }: { theme: UiTheme; images: Record<string, string>; shownWidth: number; top?: number; label: string; children: ReactNode }) {
  useGameFont()
  const pictures = usePictures(theme, images)
  const [root, setRoot] = useState<ShadowRoot | null>(null)
  const css = useMemo(() => themeCss(withoutMissingPictures(theme, (id) => pictures.has(id)), pictures), [theme, pictures])
  const scale = shownWidth / SCREEN.width
  const px = dialogueBoxMetrics(SCREEN.width, SCREEN.height).line / FONT_DESIGN_SIZE
  return (
    <div role="img" aria-label={label} className="relative max-w-full overflow-hidden rounded border border-border bg-[#6f9a6a]" style={{ width: shownWidth, height: (SCREEN.height - top) * scale }}>
      <div
        ref={(host) => {
          if (host) setRoot(host.shadowRoot ?? host.attachShadow({ mode: 'open' }))
        }}
        // (will-change: drawn at full size and then shrunk, so no lines show where the parts of a frame meet)
        style={{ position: 'absolute', width: SCREEN.width, height: SCREEN.height, transformOrigin: '0 0', willChange: 'transform', transform: `scale(${scale}) translateY(${-top}px)` }}
      />
      {root &&
        createPortal(
          <>
            <style>{`${SHEET}\n${css}`}</style>
            <div className="ui-layer" data-cursor={theme.layout.cursor} data-menu={theme.layout.menu} style={{ ['--px' as string]: `${px}px` }}>
              {children}
            </div>
          </>,
          root,
        )}
    </div>
  )
}

export const stageBox = (theme: UiTheme) => dialogueBoxMetrics(SCREEN.width, SCREEN.height, dialogueStyleOf(theme))
export const stageSize = SCREEN

/** A window of a kind, as the game's `uiWindow` makes it. */
export function UiWindow({ frame, className = '', style, children }: { frame: string; className?: string; style?: React.CSSProperties; children?: ReactNode }) {
  return (
    <div className={`ui-frame ui-text ${className}`} data-frame={frame} style={style}>
      {children}
    </div>
  )
}

/** One page in the dialogue box, as the game's DialogueHUD lays it out. */
export function DialogueView({ theme, page, colors = [], speaker, speakerColor = '', portrait, more }: { theme: UiTheme; page: string; colors?: readonly { start: number; length: number; color: string }[]; speaker: string; speakerColor?: string; /** Its url. */ portrait?: string; /** More pages follow. */ more: boolean }) {
  const m = stageBox(theme)
  const area = dialogueTextArea(m, !!portrait)
  return (
    <UiWindow frame="dialogue" className="ui-dialogue-box" style={{ left: m.x, top: m.y, width: m.w, height: m.h }}>
      {area.portrait && <img className="ui-portrait" alt="" src={portrait} style={{ left: area.portrait.x, top: area.portrait.y, width: area.portrait.size, height: area.portrait.size }} />}
      <div className="ui-dialogue-text" style={{ left: area.left, top: area.top }}>
        {textRuns(page, colors, page.length).map((run, i) => (
          <span key={i} style={run.color ? { color: run.color } : undefined}>
            {run.text}
          </span>
        ))}
      </div>
      <i className={more ? 'ui-more' : 'ui-more is-last'} />
      {speaker && (
        <UiWindow frame="plate" className="ui-plate" style={speakerColor ? { color: speakerColor, ['--fill' as string]: 'var(--paper)' } : undefined}>
          {speaker}
        </UiWindow>
      )}
    </UiWindow>
  )
}
