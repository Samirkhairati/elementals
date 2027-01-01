import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { plainText } from '../../../../../shared/text/codes'
import type { Speaker } from '../../../../../shared/text/dialogues'
import { layOutText, previewValues, useGameFont } from '@/lib/gameText'
import { useGamePlayerName, useGameUiTheme } from '@/lib/gameView'
import { IconButton } from '../events/primitives'
import { DialogueView, stageBox, UiStage } from './UiStage'

const WIDTH = 460

/** A text as the game's box shows it, in the game's theme: the speaker's name and portrait, colours, line breaks and pages. */
export function TextBoxPreview({ text, speaker, speakerText, images }: { text: string; speaker?: Speaker; /** The name to show (translated, or typed in). */ speakerText: string; images: Record<string, string> }) {
  const ready = useGameFont()
  const player = useGamePlayerName()
  const theme = useGameUiTheme()
  const url = speaker?.portrait ? images[speaker.portrait] : undefined
  // (measured again when the font is there)
  const laid = useMemo(() => layOutText(text, previewValues(player), !!url, theme), [text, player, url, theme, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPage] = useState(0)
  const page = Math.min(picked, laid.pages.length - 1)
  const box = stageBox(theme)

  return (
    <div className="flex flex-col gap-1" data-testid="text-box-preview">
      <UiStage theme={theme} images={images} shownWidth={WIDTH} top={box.y - box.line * 2} label="How the game shows it">
        <DialogueView theme={theme} page={laid.pages[page]} colors={laid.marks[page]?.colors} speaker={plainText(speakerText, previewValues(player))} speakerColor={speaker?.color} portrait={url} more={page < laid.pages.length - 1} />
      </UiStage>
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
