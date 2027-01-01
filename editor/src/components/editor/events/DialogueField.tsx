import { useMemo } from 'react'
import { ExternalLink } from 'lucide-react'
import { useTexts } from '@/lib/textProject'
import { dialogueUses, useTextDocuments } from '@/lib/textUses'
import { openDatabaseRecord } from '@/lib/openDatabase'
import { DialogueEditor } from '../text/DialogueEditor'
import { DialoguePicker } from './pickers'
import { IconButton } from './primitives'

/** Show Dialogue's field: which dialogue, and the dialogue itself, read and edited in place. */
export function DialogueField({ id, value, onChange }: { id: string; value: string; onChange: (dialogue: string) => void }) {
  const dialogue = useTexts().dialogues.find((d) => d.id === value)
  const documents = useTextDocuments()
  const places = useMemo(() => dialogueUses(documents).get(value) ?? [], [documents, value])
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1"><DialoguePicker id={id} value={value} onChange={onChange} /></div>
        {dialogue && (
          <IconButton title="Open it in Database › Dialogues (its name, folder and a preview)" onClick={() => openDatabaseRecord('dialogues', value)}>
            <ExternalLink className="h-3.5 w-3.5" />
          </IconButton>
        )}
      </div>
      {places.length > 1 && (
        <p className="text-[11px] text-amber-400" title={places.map((p) => p.label).join('\n')}>
          Played in {places.length} places: a change here changes them all.
        </p>
      )}
      {dialogue && <DialogueEditor key={dialogue.id} dialogue={dialogue} />}
    </div>
  )
}
