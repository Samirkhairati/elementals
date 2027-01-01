import { memo } from 'react'
import { missingCodes } from '../../../../../shared/text/codes'
import { translationStatus, type Translation } from '../../../../../shared/text/languages'
import { translateText } from '@/lib/textProject'
import { Badge } from '../ui/controls'
import { SmallButton } from '../events/primitives'
import { GrowingText } from './GrowingText'

interface Props {
  language: string
  textKey: string
  source: string
  value: Translation | undefined
  /** The accessible name: what is translated. */
  label: string
}

/** The translation of one text: written into the Translations table as it is typed, with what may be wrong with it under it. */
export const TranslationField = memo(function TranslationField({ language, textKey, source, value, label }: Props) {
  const entry = { key: textKey, source }
  const text = value?.text ?? ''
  const check = translationStatus(entry, value) === 'check'
  const lost = text ? missingCodes(source, text) : []
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <GrowingText aria-label={label} value={text} placeholder={source} onChange={(e) => translateText(language, entry, e.target.value)} />
      {check && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <Badge tone="warn">Check again</Badge>
          <span className="min-w-0 break-words">The original changed{value?.from ? `. It was “${value.from}”` : ''}.</span>
          <SmallButton className="h-6" title="The translation still fits the new original" onClick={() => translateText(language, entry, text)}>Still right</SmallButton>
        </div>
      )}
      {lost.length > 0 && <p className="text-[11px] text-amber-400">Missing from the original: {lost.join(' ')}</p>}
    </div>
  )
})
