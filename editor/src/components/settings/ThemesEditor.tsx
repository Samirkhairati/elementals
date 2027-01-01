import { useState } from 'react'
import { Copy, Trash2, X } from 'lucide-react'
import { EdButton, Field, FieldRow, IconButton, NumberField, Section, TextField, Toggle } from '@/components/editor/ui/controls'
import { ColorField, Select } from '@/components/editor/ui/fields'
import { InlineConfirm } from '@/components/editor/ui/InlineConfirm'
import { GraphicField } from '@/components/editor/database/characters/GraphicField'
import { DialogueView, stageBox, stageSize, UiStage, UiWindow } from '@/components/editor/text/UiStage'
import { useSpriteAssets, type UseSpriteAssets } from '@/hooks/useSpriteAssets'
import { copyTheme, frameKindOf, pictureFrame, plainFrameOf, withFrame } from '@/lib/uiThemeEdit'
import { allThemes, CLASSIC_THEME, FRAME_SLOTS, themeById, type CutFrame, type FrameSlot, type PlainFrame, type Sides, type UiColors, type UiFrame, type UiLayout, type UiTheme } from '../../../../shared/uiTheme'

const COLORS: { key: keyof UiColors; label: string; info?: string }[] = [
  { key: 'ink', label: 'Text and outlines' },
  { key: 'paper', label: 'Paper' },
  { key: 'paperEdge', label: 'Lines', info: 'Lines between parts, and the foot of the game menu.' },
  { key: 'plate', label: 'Picked row', info: 'Also the plate with a speaker’s name, when it is plain.' },
  { key: 'muted', label: 'Quiet text' },
  { key: 'textShadow', label: 'Shadow of letters' },
]
const SLOTS: Record<FrameSlot, string> = { window: 'Menus', dialogue: 'Dialogue box', plate: 'Name plate', choice: 'Choices', toast: 'Messages', battler: 'HP windows' }
const SIDES: { key: keyof Sides; label: string }[] = [{ key: 'top', label: 'Top' }, { key: 'right', label: 'Right' }, { key: 'bottom', label: 'Bottom' }, { key: 'left', label: 'Left' }]

/** Game Settings › Windows: the project's themes, each with a preview of the game's windows in it. */
export function ThemesEditor({ themes, used, info, onChange, onUse }: { themes: readonly UiTheme[]; /** The theme the game starts with. */ used: string; info?: string; onChange: (next: UiTheme[]) => void; onUse: (id: string) => void }) {
  const sprites = useSpriteAssets()
  const [picked, setPicked] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const theme = themeById({ themes: [...themes] }, picked ?? used)
  const own = theme.id !== CLASSIC_THEME.id
  const edit = (next: UiTheme) => onChange(themes.map((t) => (t.id === theme.id ? next : t)))
  const copy = () => {
    const made = copyTheme(theme, themes)
    onChange([...themes, made])
    setPicked(made.id)
  }
  const remove = () => {
    setRemoving(false)
    onChange(themes.filter((t) => t.id !== theme.id))
    if (used === theme.id) onUse(CLASSIC_THEME.id)
    setPicked(CLASSIC_THEME.id)
  }

  return (
    <div className="space-y-2" data-testid="themes">
      <Field label="Look at and change" info={info} htmlFor="edited-theme">
        <Select
          id="edited-theme"
          className="w-48"
          value={theme.id}
          options={allThemes({ themes: [...themes] }).map((t) => ({ value: t.id, label: t.name }))}
          onChange={(id) => {
            setPicked(id)
            setRemoving(false)
          }}
        />
        <EdButton size="sm" onClick={copy} title="A new theme that starts as this one"><Copy /> Copy</EdButton>
        {own && (
          <IconButton tone="danger" aria-label={`Delete ${theme.name}`} title="Delete this theme" onClick={() => setRemoving(true)}>
            <Trash2 />
          </IconButton>
        )}
      </Field>
      {removing && (
        <InlineConfirm label={`Delete ${theme.name}?`} confirmLabel="Delete" onConfirm={remove} onCancel={() => setRemoving(false)}>
          {used === theme.id ? 'The game uses this theme; it goes back to Classic. ' : ''}Its pictures stay in the library.
        </InlineConfirm>
      )}
      <ThemePreview theme={theme} images={sprites.images} />
      {own ? <ThemeForm key={theme.id} theme={theme} sprites={sprites} onChange={edit} /> : <p className="text-muted-foreground">Classic stays as it is. Copy it to make a theme of your own.</p>}
    </div>
  )
}

/** Every kind of window at once, as the game draws it. */
function ThemePreview({ theme, images }: { theme: UiTheme; images: Record<string, string> }) {
  const box = stageBox(theme)
  const rows = (labels: string[]) => (
    <div className="ui-list" style={{ ['--columns' as string]: 1 }}>
      {labels.map((label, i) => (
        <div key={label} className={i === 0 ? 'ui-row is-picked' : 'ui-row'}>
          <i className="ui-cursor" />
          <span className="ui-row-label">{label}</span>
        </div>
      ))}
    </div>
  )
  return (
    <UiStage theme={theme} images={images} shownWidth={548} label={`The windows of ${theme.name}`}>
      <UiWindow frame="battler" className="ui-battler is-foe">
        <div className="ui-battler-name">Sproutle  Lv4</div>
        <div className="ui-gauge" data-state="half"><i style={{ transform: 'scaleX(0.45)' }} /></div>
      </UiWindow>
      <UiWindow frame="toast" className="ui-toast" style={{ position: 'absolute', top: 24, right: 40 }}>You found a Potion!</UiWindow>
      <UiWindow frame="window" style={{ position: 'absolute', left: 80, top: 250, width: 300 }}>{rows(['Maps', 'Save'])}</UiWindow>
      <UiWindow frame="choice" className="ui-choices" style={{ right: stageSize.width - box.x - box.w, bottom: stageSize.height - box.y + 12 }}>{rows(['Yes', 'No, thank you'])}</UiWindow>
      <DialogueView theme={theme} speaker="Rowan" page={['Welcome! This is how a text looks', 'in the windows of this theme.'].slice(0, theme.layout.lines).join('\n')} more />
    </UiStage>
  )
}

function ThemeForm({ theme, sprites, onChange }: { theme: UiTheme; sprites: UseSpriteAssets; onChange: (next: UiTheme) => void }) {
  const color = (key: keyof UiColors, value: string) => onChange({ ...theme, colors: { ...theme.colors, [key]: value } })
  const layout = (patch: Partial<UiLayout>) => onChange({ ...theme, layout: { ...theme.layout, ...patch } })
  const arrow = (key: 'cursorPicture' | 'morePicture', label: string, info: string) => (
    <Field label={label} info={info}>
      <GraphicField aria-label={label} placeholder="Drawn in the text colour" value={theme[key] ?? ''} onChange={(id) => onChange({ ...theme, [key]: id })} graphics={sprites.graphics} images={sprites.images} missing={!sprites.loading && !!theme[key] && !sprites.images[theme[key]]} />
      {theme[key] && (
        <IconButton aria-label={`No picture: ${label}`} title="No picture" onClick={() => onChange({ ...theme, [key]: undefined })}>
          <X />
        </IconButton>
      )}
    </Field>
  )
  return (
    <div className="space-y-2">
      <Field label="Name" htmlFor="theme-name">
        <TextField id="theme-name" aria-label="Theme name" className="w-48" value={theme.name} onCommit={(name) => name.trim() && onChange({ ...theme, name: name.trim() })} />
      </Field>
      <Section title="Colours" openKey="uiTheme.colors">
        {COLORS.map(({ key, label, info }) => (
          <Field key={key} label={label} info={info}>
            {/* (a shadow may be see-through: its last two digits stay) */}
            <ColorField aria-label={label} className="w-32" value={theme.colors[key].slice(0, 7)} onChange={(value) => value && color(key, value + theme.colors[key].slice(7))} />
          </Field>
        ))}
      </Section>
      <Section title="Layout" openKey="uiTheme.layout">
        <Field label="Lines in the dialogue box">
          <NumberField aria-label="Lines in the dialogue box" size="sm" min={1} max={6} value={theme.layout.lines} onCommit={(lines) => layout({ lines })} />
        </Field>
        <Field label="Dialogue box">
          <Select aria-label="Dialogue box" className="w-48" value={theme.layout.dialogue} options={[{ value: 'text', label: 'As wide as reads well' }, { value: 'screen', label: 'The whole screen' }]} onChange={(dialogue) => layout({ dialogue })} />
        </Field>
        <Field label="Letters appear" info="Milliseconds from one letter to the next. 0 shows a page at once; the action key always brings the whole page.">
          <NumberField aria-label="Letters appear" size="sm" min={0} max={500} step={5} unit="ms" value={theme.layout.letterMs} onCommit={(letterMs) => layout({ letterMs })} />
        </Field>
        <Field label="Picked row">
          <Select aria-label="Mark of the picked row" className="w-48" value={theme.layout.cursor} options={[{ value: 'bar', label: 'A coloured bar' }, { value: 'arrow', label: 'An arrow alone' }]} onChange={(cursor) => layout({ cursor })} />
        </Field>
        <Field label="Game menu">
          <Select aria-label="Game menu" className="w-48" value={theme.layout.menu} options={[{ value: 'center', label: 'A window in the middle' }, { value: 'side', label: 'A list at the right' }]} onChange={(menu) => layout({ menu })} />
        </Field>
        {arrow('cursorPicture', 'Arrow beside the picked row', 'A small picture. One pixel of it is one pixel of the game’s font.')}
        {arrow('morePicture', 'Arrow under a text that goes on', 'A small picture. One pixel of it is one pixel of the game’s font.')}
      </Section>
      {FRAME_SLOTS.map((slot) => (
        <FrameSection key={slot} theme={theme} slot={slot} sprites={sprites} onChange={(frame) => onChange(withFrame(theme, slot, frame))} />
      ))}
    </div>
  )
}

type Kind = UiFrame['kind'] | 'same'
const KINDS: Record<Kind, string> = { same: 'Like Menus', plain: 'Plain colours', cut: 'Picture cut in nine', whole: 'Whole picture' }

function FrameSection({ theme, slot, sprites, onChange }: { theme: UiTheme; slot: FrameSlot; sprites: UseSpriteAssets; onChange: (frame: UiFrame | null) => void }) {
  /** A kind that needs a picture, until one is chosen. */
  const [wanted, setWanted] = useState<'cut' | 'whole' | null>(null)
  const frame = theme.frames[slot]
  const kind: Kind = wanted ?? frameKindOf(theme, slot)
  const choose = (next: Kind) => {
    setWanted(null)
    if (next === 'same') return onChange(null)
    if (next === 'plain') return onChange(plainFrameOf(theme))
    const graphic = frame && frame.kind !== 'plain' && sprites.graphics.find((g) => g.id === frame.picture)
    if (graphic) onChange(pictureFrame(next, graphic, frame))
    else setWanted(next)
  }
  const pickPicture = (id: string) => {
    const graphic = sprites.graphics.find((g) => g.id === id)
    if (!graphic || (kind !== 'cut' && kind !== 'whole')) return
    onChange(pictureFrame(kind, graphic, frame))
    setWanted(null)
  }
  const current = wanted ? undefined : frame
  const picture = current && current.kind !== 'plain' ? current.picture : ''
  return (
    <Section title={SLOTS[slot]} summary={KINDS[kind]} openKey={`uiTheme.${slot}`}>
      <Field label="Frame" info="Plain is drawn from colours. A picture cut in nine keeps its corners and stretches the rest, so it fits any size. A whole picture is shown as it is and gives the window its size.">
        <Select aria-label={`Frame of ${SLOTS[slot]}`} className="w-48" value={kind} options={(Object.keys(KINDS) as Kind[]).filter((k) => slot !== 'window' || k !== 'same').map((k) => ({ value: k, label: KINDS[k] }))} onChange={choose} />
      </Field>
      {(kind === 'cut' || kind === 'whole') && (
        <Field label="Picture">
          <GraphicField aria-label={`Picture of ${SLOTS[slot]}`} value={picture} onChange={pickPicture} graphics={sprites.graphics} images={sprites.images} missing={!sprites.loading && !!picture && !sprites.images[picture]} />
        </Field>
      )}
      {current?.kind === 'plain' && <PlainFields frame={current} onChange={onChange} />}
      {current?.kind === 'cut' && (
        <>
          <CutPicture frame={current} url={sprites.images[current.picture]} />
          <SidesField label="Cut from each side" info="In pixels of the picture. The lines over it show where." value={current.cut} onChange={(cut) => onChange({ ...current, cut })} />
          <Field label="Repeat the middle" info="Repeats the edges and the middle instead of stretching them, for a pattern.">
            <Toggle aria-label="Repeat the middle" checked={current.repeat} onChange={(repeat) => onChange({ ...current, repeat })} />
          </Field>
        </>
      )}
      {current?.kind === 'whole' && (
        <Field label="Size" info="In pixels of the game’s font. The picture’s own size is the sharpest.">
          <NumberField aria-label="Width" size="sm" min={1} max={1024} value={current.width} onCommit={(width) => onChange({ ...current, width })} />
          <NumberField aria-label="Height" size="sm" min={1} max={1024} value={current.height} onCommit={(height) => onChange({ ...current, height })} />
        </Field>
      )}
      {current && current.kind !== 'plain' && <SidesField label="Room inside" info="From the window’s edge to what is in it, in pixels of the game’s font." value={current.padding} onChange={(padding) => onChange({ ...current, padding })} />}
    </Section>
  )
}

function PlainFields({ frame, onChange }: { frame: PlainFrame; onChange: (frame: PlainFrame) => void }) {
  return (
    <>
      <Field label="Fill"><ColorField aria-label="Fill" className="w-32" value={frame.fill} onChange={(fill) => fill && onChange({ ...frame, fill })} /></Field>
      <Field label="Outline">
        <ColorField aria-label="Outline" className="w-32" value={frame.border} onChange={(border) => border && onChange({ ...frame, border })} />
        <NumberField aria-label="Outline width" size="sm" min={0} max={16} unit="px" value={frame.borderWidth} onCommit={(borderWidth) => onChange({ ...frame, borderWidth })} />
      </Field>
      <Field label="Inner line"><ColorField aria-label="Inner line" className="w-32" allowEmpty value={frame.inner} onChange={(inner) => onChange({ ...frame, inner })} /></Field>
      <Field label="Corners"><NumberField aria-label="Corners" size="sm" min={0} max={64} unit="px" value={frame.radius} onCommit={(radius) => onChange({ ...frame, radius })} /></Field>
      <Field label="Shadow"><Toggle aria-label="Shadow" checked={frame.shadow} onChange={(shadow) => onChange({ ...frame, shadow })} /></Field>
    </>
  )
}

function SidesField({ label, info, value, onChange }: { label: string; info: string; value: Sides; onChange: (value: Sides) => void }) {
  return (
    <Field label={label} info={info}>
      <FieldRow>
        {SIDES.map((side) => (
          <span key={side.key} title={side.label}>
            <NumberField aria-label={`${label}: ${side.label}`} size="xs" min={0} max={256} value={value[side.key]} onCommit={(n) => onChange({ ...value, [side.key]: n })} />
          </span>
        ))}
      </FieldRow>
    </Field>
  )
}

/** The picture, large, with a line where each cut goes. */
function CutPicture({ frame, url }: { frame: CutFrame; url?: string }) {
  const [size, setSize] = useState<{ url: string; width: number; height: number } | null>(null)
  if (!url) return null
  const zoom = size?.url === url ? Math.max(1, Math.floor(144 / Math.max(size.width, size.height))) : 1
  const [w, h] = size?.url === url ? [size.width * zoom, size.height * zoom] : [0, 0]
  const line = 'absolute bg-fuchsia-500'
  return (
    <div className="flex justify-end">
      <div className="relative" style={w ? { width: w, height: h } : undefined} data-testid="cut-picture">
        <img src={url} alt="" className="block size-full [image-rendering:pixelated]" onLoad={(e) => setSize({ url, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} />
        {w > 0 && (
          <>
            <i className={`${line} inset-x-0 h-0.5`} style={{ top: frame.cut.top * zoom - 1 }} />
            <i className={`${line} inset-x-0 h-0.5`} style={{ bottom: frame.cut.bottom * zoom - 1 }} />
            <i className={`${line} inset-y-0 w-0.5`} style={{ left: frame.cut.left * zoom - 1 }} />
            <i className={`${line} inset-y-0 w-0.5`} style={{ right: frame.cut.right * zoom - 1 }} />
          </>
        )}
      </div>
    </div>
  )
}
