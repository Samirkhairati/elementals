// The Script card of the Properties panel: pick a project script, then its exported properties as fields (from the metadata the
// editor read with scripts/script-meta.mjs). Open script jumps to the Scripts page; New script for this node makes one from the
// template and attaches it. A script that does not exist or does not load shows its problem right here.

import { VAR_TYPE_LABELS } from '../../../../../shared/engine/variables'
import { Fragment, useMemo } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { FilePlus, FileCode2, RotateCcw } from 'lucide-react'
import { isRecord } from '../../../../../shared/engine/util'
import { isScriptTestId } from '../../../../../shared/script'
import { NEW_SCRIPT_TEMPLATE, scriptIdFromName, uniqueScriptId } from '@/lib/scriptEdit'
import { createScript, metaOf, useScriptProject } from '@/scripts/scriptProject'
import type { PropBag } from '@/types/editor'
import { EdButton, Field, IconButton } from '../ui/controls'
import { EditorEventEnvProvider, useEventEnv } from '../events/eventEnv'
import { PickerField, type PickerItem } from '../events/pickers'
import { ErrorView } from '../scripts/ScriptMetaPanel'
import { PropControl, prettyName, propValue } from './ScriptPropControl'
import type { CustomEditorProps } from './customEditors'

/** The card's body (needs an event env around it, the script store, and what to do for Open script). */
export function ScriptCardBody({ entityId, value, onChange, onChangeMany, nodeName, openScript }: CustomEditorProps & { nodeName: string; openScript: (id: string) => void }) {
  const project = useScriptProject()
  const env = useEventEnv()
  const scriptId = typeof value.script === 'string' ? value.script : ''
  const stored = isRecord(value.props) ? value.props : {}
  const known = project.scripts.some((s) => s.id === scriptId)
  const info = scriptId ? project.info[scriptId] : undefined
  const meta = scriptId ? metaOf(scriptId, project) : null
  const items = useMemo<PickerItem[]>(
    () => project.scripts.filter((s) => !isScriptTestId(s.id) && project.info[s.id]?.meta?.script !== false).map((s) => ({ id: s.id, label: s.id.slice(s.id.lastIndexOf('/') + 1), sub: s.id.includes('/') ? s.id : undefined })),
    [project.scripts, project.info],
  )

  const setProp = (name: string, v: unknown) => onChange('props', { ...stored, [name]: v })
  const resetProp = (name: string) => onChange('props', Object.fromEntries(Object.entries(stored).filter(([k]) => k !== name)))
  const pick = (id: string) => onChangeMany({ script: id, props: {} } as PropBag)

  const createForNode = async () => {
    const id = uniqueScriptId(scriptIdFromName(nodeName), project.scripts.map((s) => s.id))
    const error = await createScript(id, NEW_SCRIPT_TEMPLATE)
    if (!error) pick(id)
  }

  return (
    <div className="flex flex-col gap-2" data-testid="script-editor-card">
      <Field label="Script" htmlFor={`script-${entityId}`}>
        <PickerField
          id={`script-${entityId}`}
          label="Choose a script"
          items={items}
          value={scriptId}
          onSelect={pick}
          placeholder="Choose a script…"
          emptyText="No script yet. Make one with New script for this node."
          clearLabel="None"
          onClear={() => pick('')}
          display={scriptId || undefined}
          invalid={!!scriptId && project.loaded && !known}
        />
      </Field>
      {scriptId && project.loaded && !known && (
        <p role="alert" className="text-ed-label text-destructive" data-testid="missing-script">
          Script &quot;{scriptId}&quot; does not exist (missing-script). Pick another, or make it on the Scripts page.
        </p>
      )}
      {known && info?.error && <ErrorView error={info.error} />}
      {known && project.metaError && !info && <p className="text-ed-label text-amber-400">Its properties cannot be read now: {project.metaError}</p>}
      {meta?.props.map((p) => {
        const current = propValue(p, stored)
        const changed = Object.hasOwn(stored, p.name)
        const missingNode = p.kind === 'node' && typeof current === 'string' && current !== '' && !env.entities.some((e) => e.id === current)
        return (
          <Fragment key={p.name}>
            <Field label={p.label ?? prettyName(p.name)} info={p.info} htmlFor={`script-${entityId}-${p.name}`}>
              {changed && (
                <IconButton title={`Reset ${p.label ?? prettyName(p.name)} to its default`} onClick={() => resetProp(p.name)}>
                  <RotateCcw />
                </IconButton>
              )}
              <PropControl id={`script-${entityId}-${p.name}`} def={p} value={current} onChange={(v) => setProp(p.name, v)} />
            </Field>
            {missingNode && (
              <p role="alert" className="text-ed-label text-amber-400" data-testid="missing-node">
                {p.label ?? prettyName(p.name)}: the node it names is not on this map (missing-node).
              </p>
            )}
          </Fragment>
        )
      })}
      {meta && meta.props.length === 0 && <p className="ed-hint">This script has no exported properties.</p>}
      {meta?.vars && meta.vars.length > 0 && (
        <Field label="Variables" info="Node variables the script declares (its vars): graphs read and set them like the node's own; a variable the node declares itself keeps its initial value.">
          <span className="truncate text-ed-label text-muted-foreground" data-testid="script-vars" title={meta.vars.map((v) => `${v.name} = ${JSON.stringify(v.initial)}${v.info ? ` (${v.info})` : ''}`).join('\n')}>
            {meta.vars.map((v) => `${v.name}: ${VAR_TYPE_LABELS[v.type].toLowerCase()}`).join(', ')}
          </span>
        </Field>
      )}
      <div className="flex flex-wrap gap-1.5">
        {known && (
          <EdButton size="sm" onClick={() => openScript(scriptId)}>
            <FileCode2 />Open script
          </EdButton>
        )}
        <EdButton size="sm" onClick={() => void createForNode()}>
          <FilePlus />New script for this node
        </EdButton>
      </div>
    </div>
  )
}

function ScriptWithRouter(props: CustomEditorProps) {
  const navigate = useNavigate()
  const env = useEventEnv()
  return <ScriptCardBody {...props} nodeName={env.entityName ?? ''} openScript={(id) => void navigate({ to: '/scripts', search: { id } as never })} />
}

/** Registered in `CUSTOM_EDITORS.Script`. */
export function ScriptComponentEditor(props: CustomEditorProps) {
  return (
    <EditorEventEnvProvider entityId={props.entityId}>
      <ScriptWithRouter {...props} />
    </EditorEventEnvProvider>
  )
}
