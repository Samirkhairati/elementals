import { useEffect, useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { EdButton, IconButton, InfoTip, TextField } from '@/components/editor/ui/controls'
import { BUILT_IN_ACTION_INFO, actionLabel, isBuiltInAction, keyLabel, keyName, type InputAction } from '../../../../shared/inputMap'
import { actionNameProblem, addAction, addKey, removeAction, removeKey, renameAction, sharedWith } from '@/lib/inputMapEdit'

/**
 * Game Settings › Controls: the Input Map. One row per action with its keys; + records the next key pressed (any key, Escape
 * too; a click anywhere stops), a key's x removes it. The built-in actions are fixed, the author's own can be renamed and removed.
 */
export function InputMapEditor({ actions, onChange, info }: { actions: readonly InputAction[]; onChange: (next: InputAction[]) => void; info?: string }) {
  const [recording, setRecording] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  const commit = (next: readonly InputAction[]) => {
    if (next !== actions) onChange([...next])
  }

  useEffect(() => {
    if (!recording) return
    const onKey = (e: KeyboardEvent) => {
      // Every key is a game key here (Escape is cancel's), so the editor's shortcuts must not see it.
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat) return
      setRecording(null)
      commit(addKey(actions, recording, keyName(e.key)))
    }
    const stop = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('[data-recording="true"]')) setRecording(null)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('mousedown', stop, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('mousedown', stop, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, actions])

  const add = () => {
    const why = actionNameProblem(actions, draft)
    setProblem(draft.trim() ? why : null)
    if (why) return
    commit(addAction(actions, draft))
    setDraft('')
  }

  return (
    <div className="space-y-1" data-testid="input-map">
      <ul className="divide-y rounded-md border">
        {actions.map((a) => {
          const builtIn = isBuiltInAction(a.name)
          return (
            <li key={a.name} className="flex items-center gap-2 px-2 py-1" data-testid={`input-action-${a.name}`}>
              <span className="flex w-40 shrink-0 items-center gap-1">
                {builtIn ? (
                  <>
                    <span className="font-medium">{actionLabel(a.name)}</span>
                    <InfoTip label={`About ${a.name}`}>
                      <code>{a.name}</code>: {BUILT_IN_ACTION_INFO[a.name as keyof typeof BUILT_IN_ACTION_INFO]}
                    </InfoTip>
                  </>
                ) : (
                  <TextField
                    aria-label={`Name of ${a.name}`}
                    className="h-6 font-mono"
                    value={a.name}
                    onCommit={(text) => commit(renameAction(actions, a.name, text))}
                  />
                )}
              </span>
              <span className="flex flex-1 flex-wrap items-center gap-1">
                {a.keys.length === 0 ? <span className="text-muted-foreground">No keys</span> : null}
                {a.keys.map((k) => {
                  const also = sharedWith(actions, a.name, k)
                  return (
                    <kbd
                      key={k}
                      className="inline-flex items-center gap-1 rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]"
                      title={also.length ? `${k}, also presses ${also.join(', ')}` : k}
                    >
                      {keyLabel(k)}
                      <button type="button" aria-label={`Remove ${k} from ${a.name}`} title="Remove this key" onClick={() => commit(removeKey(actions, a.name, k))}>
                        <X className="h-3 w-3 opacity-60 hover:opacity-100" />
                      </button>
                    </kbd>
                  )
                })}
                <EdButton
                  size="sm"
                  data-recording={recording === a.name ? 'true' : undefined}
                  data-active={recording === a.name}
                  aria-label={`Add a key to ${a.name}`}
                  title="Press the key to add (any key, Escape too); click anywhere to stop"
                  onClick={() => setRecording(recording === a.name ? null : a.name)}
                >
                  {recording === a.name ? 'Press a key…' : <Plus />}
                </EdButton>
              </span>
              {builtIn ? null : (
                <IconButton tone="danger" aria-label={`Remove the action ${a.name}`} title="Remove this action" onClick={() => commit(removeAction(actions, a.name))}>
                  <Trash2 />
                </IconButton>
              )}
            </li>
          )
        })}
      </ul>
      <form
        className="flex items-center gap-2 pt-1"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <input
          type="text"
          aria-label="New action name"
          className="ed-input h-6 w-40 font-mono"
          placeholder="new action (jump)"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            setProblem(null)
          }}
        />
        <EdButton type="submit" size="sm">
          <Plus /> Add action
        </EdButton>
        {info ? <InfoTip label="About the Input Map">{info}</InfoTip> : null}
      </form>
      {problem ? (
        <p className="text-destructive" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  )
}
