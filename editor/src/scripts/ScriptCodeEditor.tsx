// The code editor of the Scripts page: Monaco with the SDK's types (scripts/monaco/), loaded on first use. Tests and hosts where
// Monaco cannot start get the plain text area the shader editor uses (same label, Ctrl/Cmd+S saves).

import { Component, lazy, Suspense, useRef, type ReactNode } from 'react'
import { CodeEditor } from '@/components/editor/database/ShadersPage'

export interface ScriptCodeEditorProps {
  scriptId: string
  value: string
  /** Every project script with its current text (drafts included), so imports between them resolve. */
  files: readonly { id: string; source: string }[]
  onChange: (v: string) => void
  onSave: () => void
  /** A line to show (1-based), e.g. where an error happened. */
  line?: number
  label?: string
}

const loadMonaco = () => import('./monaco/ScriptMonaco')
const ScriptMonaco = lazy(loadMonaco)

/** Monaco is not used under test (jsdom has no workers or layout). */
const MONACO_OK = import.meta.env.MODE !== 'test'

/** Fetches the code editor while the page is idle, so the first script picked does not wait for it. Returns the way to call it off. */
export function preloadScriptEditor(): (() => void) | undefined {
  if (!MONACO_OK || typeof requestIdleCallback === 'undefined') return undefined
  const id = requestIdleCallback(() => void loadMonaco().catch(() => {}), { timeout: 2000 })
  return () => cancelIdleCallback(id)
}

class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.warn('[Scripts] the code editor could not start; using the plain one', error)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function ScriptCodeEditor(props: ScriptCodeEditorProps) {
  const area = useRef<HTMLTextAreaElement>(null)
  const plain = <CodeEditor label={props.label ?? 'Script source'} value={props.value} onChange={props.onChange} onSave={props.onSave} area={area} />
  if (!MONACO_OK) return plain
  return (
    <Fallback fallback={plain}>
      <Suspense fallback={plain}>
        <ScriptMonaco {...props} />
      </Suspense>
    </Fallback>
  )
}
