// The Monaco editor of a project script (loaded lazily by ScriptCodeEditor): TypeScript with the SDK's types, red underlines,
// completion and hover; Ctrl/Cmd+S saves; `line` reveals a line (an error's file:line from the game).

import { useEffect, useRef } from 'react'
import type * as Monaco from './monacoCore'
import { clampPosition, setupMonaco, syncScriptModels } from './monacoSetup'
import type { ScriptCodeEditorProps } from '../ScriptCodeEditor'

const themeOf = () => (document.documentElement.classList.contains('dark') || !document.documentElement.classList.contains('light') ? 'vs-dark' : 'vs')

export default function ScriptMonaco({ scriptId, value, files, onChange, onSave, line, label = 'Script source' }: ScriptCodeEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null)
  const monacoRef = useRef<typeof Monaco | null>(null)
  // The latest props for the editor's listeners (made once).
  const latest = useRef({ scriptId, onChange, onSave })
  latest.current = { scriptId, onChange, onSave }
  const filesRef = useRef(files)
  filesRef.current = files

  useEffect(() => {
    let disposed = false
    const disposables: Monaco.IDisposable[] = []
    void setupMonaco().then((m) => {
      if (disposed || !host.current) return
      monacoRef.current = m
      const model = syncScriptModels(m, filesRef.current, latest.current.scriptId)
      const ed = m.editor.create(host.current, {
        model,
        theme: themeOf(),
        automaticLayout: true,
        fontSize: 12,
        lineHeight: 20,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        tabSize: 2,
        insertSpaces: true,
        fixedOverflowWidgets: true,
        ariaLabel: label,
      })
      editor.current = ed
      ed.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, () => latest.current.onSave())
      disposables.push(
        ed.onDidChangeModelContent(() => {
          const v = ed.getValue()
          latest.current.onChange(v)
        }),
      )
    })
    return () => {
      disposed = true
      for (const d of disposables) d.dispose()
      editor.current?.dispose()
      editor.current = null
    }
    // made once; the props are read through refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The script shown, the others' texts, and the shown one's text when the page changed it (a reload after a save elsewhere).
  useEffect(() => {
    const m = monacoRef.current
    const ed = editor.current
    if (!m || !ed) return
    const model = syncScriptModels(m, files, scriptId)
    if (model && ed.getModel() !== model) ed.setModel(model)
    if (model && model.getValue() !== value) model.pushEditOperations([], [{ range: model.getFullModelRange(), text: value }], () => null)
  }, [scriptId, value, files])

  useEffect(() => {
    const ed = editor.current
    const model = ed?.getModel()
    if (!ed || !model || !line) return
    const pos = clampPosition(model, line)
    ed.revealLineInCenter(pos.lineNumber)
    ed.setPosition(pos)
    ed.focus()
  }, [line, scriptId])

  return <div ref={host} className="min-h-0 flex-1 overflow-hidden rounded border border-input/60" data-testid="script-monaco" />
}
