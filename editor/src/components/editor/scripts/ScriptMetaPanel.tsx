// What a script declares, as the editor read it (scripts/script-meta.mjs in a child Node): its exported properties, signals,
// methods, graph nodes and resource tables, or the error that stops it from loading; plus the Autoload switch with its name.

import { useState } from 'react'
import { RotateCcw, TriangleAlert } from 'lucide-react'
import type { PackMeta, PropMeta, ScriptMeta } from '../../../../../shared/script'
import { packSettings, type PackState } from '../../../../../shared/script/packs'
import { autoloadNameProblem, type AutoloadEntry } from '@/lib/scriptEdit'
import { Badge, Field, IconButton, InfoTip, TextField, Toggle } from '../ui/controls'
import { DetailSection } from '../database/parts'
import { PropControl, prettyName } from '../inspector/ScriptPropControl'

function Row({ name, sub, title }: { name: string; sub?: string; title?: string }) {
  return (
    <li className="flex min-w-0 items-baseline gap-2" title={title}>
      <code className="ed-mono shrink-0 text-[11px]">{name}</code>
      {sub && <span className="truncate text-[11px] text-muted-foreground">{sub}</span>}
    </li>
  )
}

function Group({ title, count, info, children }: { title: string; count: number; info?: React.ReactNode; children: React.ReactNode }) {
  if (count === 0) return null
  return (
    <DetailSection title={title} count={count} actions={info ? <InfoTip>{info}</InfoTip> : undefined}>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </DetailSection>
  )
}

const show = (v: unknown): string => (typeof v === 'string' ? JSON.stringify(v) : String(v))

export function MetaView({ meta }: { meta: ScriptMeta }) {
  const none = meta.props.length + meta.signals.length + meta.methods.length + meta.commands.length + meta.conditions.length + meta.events.length + meta.resources.length === 0
  return (
    <div className="flex flex-col gap-3" data-testid="script-meta">
      {!meta.script && <p className="ed-hint">This file declares no script (no default export of <code>defineScript</code>); only its other exports count.</p>}
      {none && <p className="ed-hint">Nothing declared yet.</p>}
      <Group title="Properties" count={meta.props.length} info="Exported properties become fields of the Script component; the script reads them as this.props.<name>.">
        {meta.props.map((p) => <Row key={p.name} name={p.name} sub={`${p.kind}, default ${show(p.default)}`} title={p.info} />)}
      </Group>
      <Group title="Signals" count={meta.signals.length} info="Signals the script sends; the Signals card of a node connects events to them.">
        {meta.signals.map((s) => {
          const data = meta.signalData?.find((d) => d.name === s)?.data ?? []
          return <Row key={s} name={s} sub={data.length > 0 ? data.map((d) => `${d.name}: ${d.kind}`).join(', ') : undefined} />
        })}
      </Group>
      <Group title="Methods" count={meta.methods.length} info="What the Call Script command and other scripts can call.">
        {meta.methods.map((m) => (
          <Row key={m.name} name={`${m.name}(${m.fields ? m.fields.map((f) => `${f.key}: ${f.kind}`).join(', ') : m.params.join(', ')})`} sub={m.fields ? 'declared params' : undefined} title={m.description} />
        ))}
      </Group>
      <Group title="Commands" count={meta.commands.length} info="Graph actions the script adds to the event palette.">
        {meta.commands.map((c) => <Row key={c.name} name={c.name} sub={c.label} title={c.description} />)}
      </Group>
      <Group title="Conditions" count={meta.conditions.length} info="Conditions the script adds to the condition menu.">
        {meta.conditions.map((c) => <Row key={c.name} name={c.name} sub={c.label} title={c.description} />)}
      </Group>
      <Group title="Event nodes" count={meta.events.length} info="Event nodes (When ...) the script adds to the event palette; it fires them with game.fire.">
        {meta.events.map((c) => <Row key={c.name} name={c.name} sub={c.label} title={c.description} />)}
      </Group>
      <Group title="Resource tables" count={meta.resources.length} info="Tables of typed records shown on the Database page.">
        {meta.resources.map((r) => <Row key={r.id} name={r.id} sub={r.label} />)}
      </Group>
    </div>
  )
}

export function AutoloadSection({ script, autoloads, onSet, onRename }: { script: string; autoloads: readonly AutoloadEntry[]; onSet: (on: boolean) => void; onRename: (name: string) => Promise<string | null> }) {
  const entry = autoloads.find((a) => a.script === script)
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const name = draft ?? entry?.name ?? ''
  const commit = async () => {
    if (draft === null || !entry) return
    const clean = draft.trim()
    const problem = clean === entry.name ? null : autoloadNameProblem(clean, autoloads.filter((a) => a.script !== script).map((a) => a.name))
    if (problem) return setError(problem)
    setError(null)
    if (clean !== entry.name) setError(await onRename(clean))
    setDraft(null)
  }
  return (
    <DetailSection
      title="Autoload"
      actions={<InfoTip>An autoload script lives for the whole game with no node: other scripts reach it with game.autoload(&apos;name&apos;) and graphs with Call Script&apos;s Autoload field. Saved in project/autoloads.json.</InfoTip>}
    >
      <div className="flex items-center gap-2">
        <Toggle aria-label="Autoload" checked={!!entry} onChange={onSet} />
        {entry && (
          <input
            aria-label="Autoload name"
            className="ed-input min-w-0 flex-1"
            value={name}
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => void commit()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void commit()
              if (e.key === 'Escape') {
                setDraft(null)
                setError(null)
              }
            }}
          />
        )}
        {!entry && <Badge>off</Badge>}
      </div>
      {error && <p role="alert" className="text-ed-label text-destructive">{error}</p>}
    </DetailSection>
  )
}

export function ErrorView({ error }: { error: string }) {
  return (
    <div role="alert" className="flex gap-1.5 rounded border border-red-500/40 bg-red-500/10 p-2 font-mono text-[11px] text-red-400" data-testid="script-error">
      <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" />
      <span className="whitespace-pre-wrap break-words">{error}</span>
    </div>
  )
}

/** A setting's field on the Scripts page: like a Script property's, but a node or group is typed as a name (there is no map here). */
function SettingControl({ def, value, onChange, id }: { def: PropMeta; value: unknown; onChange: (v: unknown) => void; id: string }) {
  if (def.kind === 'node' || def.kind === 'group') return <TextField id={id} aria-label={def.label ?? prettyName(def.name)} value={typeof value === 'string' ? value : ''} onCommit={onChange} />
  return <PropControl id={id} def={def} value={value} onChange={onChange} />
}

/** A script pack (its folder's pack.ts): Enabled, its settings and the autoloads it runs (stored in project/packs.json). */
export function PackSection({ packId, meta, state, onEnable, onSetting }: {
  packId: string
  meta: PackMeta
  state: PackState | undefined
  onEnable: (on: boolean) => void
  onSetting: (name: string, value: unknown) => void
}) {
  const enabled = state?.enabled !== false
  const stored = state?.settings ?? {}
  const values = packSettings(meta.settings, stored)
  return (
    <DetailSection
      title="Script pack"
      actions={
        <InfoTip>
          A folder of scripts with a pack.ts (definePack). Scripts read its settings with game.pack(&apos;{packId}&apos;).settings; its autoloads run while it is
          enabled. Saved in project/packs.json.
        </InfoTip>
      }
    >
      <div className="flex flex-col gap-2" data-testid="pack-section">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate font-medium">{meta.name || packId}</span>
          <code className="ed-mono text-[11px] text-muted-foreground">{packId}</code>
        </div>
        {meta.description && <p className="text-ed-label text-muted-foreground">{meta.description}</p>}
        <div className="flex items-center gap-2">
          <Toggle aria-label="Pack enabled" checked={enabled} onChange={onEnable} />
          <span className="text-ed-label">{enabled ? 'Enabled' : 'Off'}</span>
        </div>
        {meta.settings.map((def) => {
          const id = `pack-${packId}-${def.name}`
          const label = def.label ?? prettyName(def.name)
          return (
            <Field key={def.name} label={label} info={def.info} htmlFor={id}>
              {Object.hasOwn(stored, def.name) && (
                <IconButton title={`Reset ${label} to its default`} onClick={() => onSetting(def.name, undefined)}>
                  <RotateCcw />
                </IconButton>
              )}
              <SettingControl id={id} def={def} value={values[def.name]} onChange={(v) => onSetting(def.name, v)} />
            </Field>
          )
        })}
        {meta.autoloads.length > 0 && (
          <ul className="flex flex-col gap-0.5" aria-label="Pack autoloads">
            {meta.autoloads.map((a) => (
              <Row key={a.name} name={a.name} sub={`${packId}/${a.script.replace(/^\.\//, '')}${enabled ? '' : ' (off)'}`} title="An autoload of the pack: runs while the pack is enabled" />
            ))}
          </ul>
        )}
      </div>
    </DetailSection>
  )
}
