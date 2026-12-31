import { UserPlus } from 'lucide-react'
import { findSpeaker, speakerName, speakerRef } from '../../../../../shared/text/dialogues'
import { cn } from '@/lib/utils'
import { addSpeaker, useTexts } from '@/lib/textProject'
import { DraftText, IconButton } from '../events/primitives'

interface Props {
  id?: string
  /** A speaker's id, or a name typed in. */
  value: string
  onChange: (ref: string) => void
  className?: string
  'aria-label'?: string
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>
}

/** Who says it: a speaker of the project (offered while typing) or any other name, which can be made a speaker. */
export function SpeakerInput({ id, value, onChange, className, onKeyDown, ...rest }: Props) {
  const { speakers } = useTexts()
  const known = findSpeaker(speakers, value)
  return (
    <span className={cn('flex min-w-0 items-center gap-0.5', className)}>
      <DraftText
        id={id}
        aria-label={rest['aria-label'] ?? 'Speaker'}
        value={speakerName(speakers, value)}
        placeholder="Nobody"
        suggestions={speakers.map((s) => s.name)}
        onCommit={(typed) => onChange(speakerRef(speakers, typed))}
        onKeyDown={onKeyDown}
        style={known?.color ? { boxShadow: `inset 3px 0 ${known.color}` } : undefined}
      />
      {value !== '' && !known && (
        <IconButton title={`Add ${value} to the speakers (a colour, a portrait, translations)`} onClick={() => onChange(addSpeaker(value.replaceAll('/', ' ')))}>
          <UserPlus className="h-3.5 w-3.5" />
        </IconButton>
      )}
    </span>
  )
}
