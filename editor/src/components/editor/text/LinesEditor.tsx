import { useEffect, useMemo, useRef, useState } from 'react'
import { GripVertical, Plus, Trash2 } from 'lucide-react'
import type { Dialogue } from '../../../../../shared/text/dialogues'
import { findSpeaker, speakerName } from '../../../../../shared/text/dialogues'
import { dialogueLineKey } from '../../../../../shared/text/languages'
import { insertLine, moveLine, patchLine, removeLine } from '@/lib/dialogueEdit'
import { layOutText, previewValues, useGameFont } from '@/lib/gameText'
import { useGamePlayerName, useGameUiTheme } from '@/lib/gameView'
import { useTexts } from '@/lib/textProject'
import { cn } from '@/lib/utils'
import { Badge } from '../ui/controls'
import { IconButton, SmallButton } from '../events/primitives'
import { GrowingText } from './GrowingText'
import { SpeakerInput } from './SpeakerInput'
import { TranslationField } from './TranslationField'

interface Props {
  dialogue: Dialogue
  onChange: (change: (d: Dialogue) => Dialogue) => void
  /** The language they are translated into; '' = the lines themselves are edited. */
  language: string
  /** The line last worked on (the preview shows it). */
  picked?: string
  onPick?: (line: string) => void
}

/**
 * The lines of a dialogue: who says what. Enter in a text starts the next line, Shift+Enter breaks the line, Backspace in an empty
 * one takes it out; the grip drags it elsewhere. In another language only the texts are written, next to the originals.
 */
export function LinesEditor({ dialogue, onChange, language, picked, onPick }: Props) {
  const { speakers, translations } = useTexts()
  const ready = useGameFont()
  const player = useGamePlayerName()
  const theme = useGameUiTheme()
  const root = useRef<HTMLOListElement>(null)
  /** The line to put the cursor in once it is there. */
  const focusNext = useRef<string | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  /** Where a dragged line would go: before this one. */
  const [drop, setDrop] = useState<number | null>(null)
  const { lines } = dialogue

  useEffect(() => {
    if (!focusNext.current) return
    const field = root.current?.querySelector<HTMLTextAreaElement>(`[data-line="${focusNext.current}"] textarea`)
    if (!field) return
    focusNext.current = null
    field.focus()
    field.setSelectionRange(field.value.length, field.value.length)
  }, [lines])

  const add = (after: number) => {
    const { id } = insertLine(dialogue, after)
    focusNext.current = id
    onChange((d) => insertLine(d, after).dialogue)
    onPick?.(id)
  }
  const pages = useMemo(
    () => lines.map((l) => layOutText(l.text, previewValues(player), !!findSpeaker(speakers, l.speaker)?.portrait, theme).pages.length),
    [lines, speakers, player, theme, ready], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return (
    <div className="flex flex-col gap-1.5" data-testid="lines-editor">
      <ol
        ref={root}
        className="flex flex-col"
        onDragOver={(e) => {
          if (!dragged) return
          e.preventDefault()
          const rows = [...e.currentTarget.children]
          const at = rows.findIndex((r) => {
            const b = r.getBoundingClientRect()
            return e.clientY < b.top + b.height / 2
          })
          setDrop(at < 0 ? rows.length : at)
        }}
        onDrop={(e) => {
          e.preventDefault()
          if (dragged && drop !== null) onChange((d) => moveLine(d, dragged, drop))
        }}
      >
        {lines.map((l, i) => (
          <li
            key={l.id}
            data-line={l.id}
            data-picked={picked === l.id ? 'true' : undefined}
            onFocus={() => onPick?.(l.id)}
            className={cn(
              'group grid grid-cols-[14px_minmax(80px,24%)_minmax(0,1fr)_24px] items-start gap-x-1 rounded border-y-2 border-transparent px-1 py-0.5 data-[picked=true]:bg-accent/50',
              dragged === l.id && 'opacity-40',
              drop === i && 'border-t-primary',
              drop === lines.length && i === lines.length - 1 && 'border-b-primary',
            )}
          >
            {language ? (
              <>
                <span />
                <span className="truncate pt-1.5 text-[11px] text-muted-foreground" title={speakerName(speakers, l.speaker)}>{speakerName(speakers, l.speaker)}</span>
                <div className="flex min-w-0 flex-col gap-1 pb-1">
                  <p className="whitespace-pre-wrap break-words px-2 pt-1 text-xs text-muted-foreground">{l.text || '(empty)'}</p>
                  {l.text && <TranslationField language={language} textKey={dialogueLineKey(dialogue.id, l.id)} source={l.text} value={translations[language]?.[dialogueLineKey(dialogue.id, l.id)]} label={`Line ${i + 1}, translated`} />}
                </div>
                <span />
              </>
            ) : (
              <>
                <span
                  draggable
                  title="Drag to another place"
                  className="flex h-7 cursor-grab items-center text-muted-foreground/60 hover:text-foreground"
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', l.text)
                    const row = e.currentTarget.closest('li')
                    if (row) e.dataTransfer.setDragImage(row, 8, 14)
                    setDragged(l.id)
                  }}
                  onDragEnd={() => {
                    setDragged(null)
                    setDrop(null)
                  }}
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </span>
                <SpeakerInput aria-label={`Line ${i + 1} speaker`} value={l.speaker} onChange={(speaker) => onChange((d) => patchLine(d, l.id, { speaker }))} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <GrowingText
                    aria-label={`Line ${i + 1} text`}
                    value={l.text}
                    placeholder="What is said… (Enter: next line)"
                    onChange={(e) => {
                      const text = e.target.value
                      onChange((d) => patchLine(d, l.id, { text }))
                    }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return
                      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
                        e.preventDefault()
                        add(i)
                      } else if (e.key === 'Backspace' && l.text === '' && lines.length > 1) {
                        e.preventDefault()
                        focusNext.current = lines[i === 0 ? 1 : i - 1].id
                        onPick?.(focusNext.current)
                        onChange((d) => removeLine(d, l.id))
                      }
                    }}
                  />
                  {pages[i] > 1 && (
                    <span>
                      <Badge tone="warn" title="It does not fit in one text box: the player reads it in several, one after the other">{pages[i]} boxes</Badge>
                    </span>
                  )}
                </div>
                <IconButton title={`Remove line ${i + 1}`} danger className="mt-0.5 opacity-0 focus:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100" onClick={() => onChange((d) => removeLine(d, l.id))}>
                  <Trash2 className="h-3 w-3" />
                </IconButton>
              </>
            )}
          </li>
        ))}
      </ol>
      {!language && (
        <SmallButton className="self-start" onClick={() => add(lines.length - 1)}>
          <Plus className="h-3 w-3" /> Add line
        </SmallButton>
      )}
    </div>
  )
}
