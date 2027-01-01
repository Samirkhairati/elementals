// Picking a sound of the project (Database › Audio) and hearing it: the one field every place uses that takes a sound (event
// nodes, components, script properties, the Level card, animations, game settings).

import { useEffect, useMemo } from 'react'
import { LoaderCircle, Play, Square, VolumeX } from 'lucide-react'
import { cn } from '@/lib/utils'
import { folderOfId, leafOfId } from '@/lib/assetOps'
import { useAudioProject } from '@/lib/audioProject'
import { getPreview, stopPreview, togglePreview, useSoundPreview } from '@/lib/soundPreview'
import { PickerField, type PickerItem } from '../events/pickers'
import { IconButton } from '../ui/controls'

const icon = (id: string, preview: ReturnType<typeof useSoundPreview>) => (preview.id !== id ? <Play /> : preview.loading ? <LoaderCircle className="animate-spin" /> : <Square />)
const titleOf = (id: string, preview: ReturnType<typeof useSoundPreview>) => (preview.error?.id === id ? preview.error.text : preview.id === id ? 'Stop' : `Play ${leafOfId(id)}`)

/** Plays or stops a sound. */
export function PlayButton({ id, className, disabled }: { id: string; className?: string; disabled?: boolean }) {
  const preview = useSoundPreview()
  // What a field played does not go on once the field is gone (another node was picked).
  useEffect(() => () => { if (getPreview().id === id) stopPreview() }, [id])
  return (
    <IconButton className={cn('shrink-0', className)} aria-label={titleOf(id, preview)} title={titleOf(id, preview)} active={preview.id === id} tone={preview.error?.id === id ? 'danger' : undefined} disabled={disabled || !id} onClick={(e) => { e.stopPropagation(); togglePreview(id) }}>
      {icon(id, preview)}
    </IconButton>
  )
}

/** The same inside a row that is a button itself (a list's option): the mouse plays, the row keeps its click. */
export function PlayDot({ id, className }: { id: string; className?: string }) {
  const preview = useSoundPreview()
  return (
    <span
      role="img"
      aria-label={titleOf(id, preview)}
      title={titleOf(id, preview)}
      className={cn('ed-iconbtn h-5 w-5 shrink-0 [&>svg]:h-3 [&>svg]:w-3', className)}
      data-active={preview.id === id ? 'true' : undefined}
      data-tone={preview.error?.id === id ? 'danger' : undefined}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); togglePreview(id) }}
    >
      {icon(id, preview)}
    </span>
  )
}

/** The value of the row Silence (no sound has a name like it). */
export const SILENCE = ':silence'

interface Props {
  value: string
  onChange: (id: string) => void
  id?: string
  /** What it is for ("Music"), read out and as the title of the list. */
  label?: string
  placeholder?: string
  /** Offers a first row that takes the sound away. */
  clearLabel?: string
  /** Offers the row Silence, whose value is `SILENCE`: not the same as nothing picked. */
  silence?: boolean
  disabled?: boolean
  /** Folders listed first (`music`): where the sounds of this kind usually are. */
  first?: readonly string[]
}

export function SoundPicker({ value, onChange, id, label = 'Choose a sound', placeholder = 'Choose a sound…', clearLabel, silence, disabled, first }: Props) {
  const { sounds, loaded, error } = useAudioProject()
  const { items, groups } = useMemo(() => {
    const items: PickerItem[] = sounds.map((s) => ({ id: s.id, label: leafOfId(s.id), group: folderOfId(s.id), keywords: s.id, trailing: <PlayDot id={s.id} /> }))
    const rank = (folder: string) => (first?.some((f) => folder === f || folder.startsWith(`${f}/`)) ? 0 : 1)
    const folders = [...new Set(items.map((i) => i.group ?? ''))].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
    if (silence) items.unshift({ id: SILENCE, label: 'Silence', group: SILENCE, keywords: 'none off quiet', leading: <VolumeX className="h-3.5 w-3.5" /> })
    return { items, groups: [...(silence ? [{ id: SILENCE, label: 'No sound' }] : []), ...folders.map((f) => ({ id: f, label: f || 'Top level' }))] }
  }, [sounds, first, silence])
  const missing = value !== '' && value !== SILENCE && loaded && !error && !sounds.some((s) => s.id === value)
  return (
    <div className="flex w-full min-w-0 items-center gap-1">
      <PickerField
        id={id}
        label={label}
        disabled={disabled}
        items={items}
        groups={groups}
        value={value}
        onSelect={onChange}
        placeholder={placeholder}
        emptyText="No sounds yet. Import some in Database › Audio."
        display={value === SILENCE ? 'Silence' : value ? (missing ? `Missing: ${value}` : value) : undefined}
        invalid={missing}
        title={missing ? `There is no sound “${value}” (Database › Audio)` : value || undefined}
        {...(clearLabel ? { clearLabel, onClear: () => onChange('') } : {})}
      />
      <PlayButton id={value} disabled={disabled || missing || value === SILENCE} />
    </div>
  )
}
