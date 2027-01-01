import { DIALOGUE_PLAYS, findSpeaker, speakerName, type Dialogue, type DialoguePlay } from '../../../../../shared/text/dialogues'
import { dialogueChoiceKey, dialogueLineKey, inlineKey, speakerKey } from '../../../../../shared/text/languages'
import { withChoices } from '@/lib/dialogueEdit'
import { useTextLanguage } from '@/lib/textLanguage'
import { editDialogue, useTexts } from '@/lib/textProject'
import { useState } from 'react'
import { CheckRow } from '../events/primitives'
import { ChoicesEditor } from '../events/RouteChoicesEditors'
import { InfoTip, SectionTitle } from '../ui/controls'
import { Select } from '../ui/fields'
import { LanguageSwitch } from './LanguageSwitch'
import { LinesEditor } from './LinesEditor'
import { TextBoxPreview } from './TextBoxPreview'
import { TextCodesTip } from './TextCodesTip'
import { TranslationField } from './TranslationField'

/**
 * A dialogue's lines, how it plays and its choices: the Database page and the Show Dialogue node both edit it here, so a change in
 * one shows in the other. `images` (the pictures of the graphics) adds the preview in the game's text box.
 */
export function DialogueEditor({ dialogue, images }: { dialogue: Dialogue; images?: Record<string, string> }) {
  const { speakers, translations } = useTexts()
  const language = useTextLanguage()
  const [picked, setPicked] = useState('')
  const change = (fn: (d: Dialogue) => Dialogue) => editDialogue(dialogue.id, fn)
  const line = dialogue.lines.find((l) => l.id === picked) ?? dialogue.lines[0]
  const speaker = line && findSpeaker(speakers, line.speaker)
  const table = language ? translations[language] : undefined
  const name = line ? speakerName(speakers, line.speaker) : ''
  return (
    <div className="flex flex-col gap-3" data-testid="dialogue-editor">
      <div className="flex flex-col gap-1">
        <SectionTitle info={<>Enter starts the next line, Shift+Enter breaks a line. A speaker can be one from Database › Speakers or any name.</>} actions={<LanguageSwitch />}>
          Lines
        </SectionTitle>
        <LinesEditor dialogue={dialogue} onChange={change} language={language} picked={images ? line?.id : undefined} onPick={setPicked} />
        <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
          Codes for names, values, colours and pauses <TextCodesTip />
        </div>
      </div>
      {images && line && (
        <TextBoxPreview
          key={line.id}
          text={table?.[dialogueLineKey(dialogue.id, line.id)]?.text ?? line.text}
          speaker={speaker}
          speakerText={table?.[speaker ? speakerKey(speaker.id) : inlineKey(name)]?.text ?? name}
          images={images}
        />
      )}
      {!language && dialogue.lines.length > 1 && (
        <div className="flex items-center gap-2">
          <span className="text-[11px]">Plays</span>
          <Select className="w-56" aria-label="How it plays" value={dialogue.play} options={DIALOGUE_PLAYS.map((p) => ({ value: p.value, label: p.label }))} onChange={(play) => change((d) => ({ ...d, play: play as DialoguePlay }))} />
          <InfoTip label="How it plays">
            <ul className="flex flex-col gap-1">
              {DIALOGUE_PLAYS.map((p) => (
                <li key={p.value}><b>{p.label}</b>: {p.info}</li>
              ))}
            </ul>
          </InfoTip>
        </div>
      )}
      {(!language || dialogue.choices.length > 0) && (
        <div className="flex flex-col gap-1">
          <SectionTitle info="Offered after the last line. Each one is an output of the Show Dialogue node, where the event goes on.">Choices</SectionTitle>
          {language ? (
            dialogue.choices.map((c, i) => (
              <div key={c.id} className="flex flex-col gap-1 px-1">
                <p className="px-2 text-xs text-muted-foreground">{c.label || '(empty)'}</p>
                {c.label && <TranslationField language={language} textKey={dialogueChoiceKey(dialogue.id, c.id)} source={c.label} value={table?.[dialogueChoiceKey(dialogue.id, c.id)]} label={`Choice ${i + 1}, translated`} />}
              </div>
            ))
          ) : (
            <>
              <ChoicesEditor options={dialogue.choices} branchCounts={{}} onChange={(choices) => change((d) => withChoices(d, choices))} />
              {dialogue.choices.length > 0 && <CheckRow checked={dialogue.cancel === true} onChange={(cancel) => change((d) => ({ ...d, cancel }))} label="The cancel key leaves the choices" help="Then Show Dialogue has one more output, Cancelled." />}
            </>
          )}
        </div>
      )}
    </div>
  )
}
