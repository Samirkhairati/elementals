import { useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Bug, Puzzle, Sparkles, type LucideIcon } from 'lucide-react'
import { INSTALLED_PLUGINS, collectionKey, defaultPluginSettings, withPluginEnabled, type PluginManifest, type PluginSettingValue } from '../../../shared/plugins'
import { Badge, Section, Toggle } from '@/components/editor/ui/controls'
import { getPluginProjectState, setPluginEnabled, setPluginSetting, usePluginProject } from '@/plugins/pluginProject'
import { findPluginUsage, loadUsageSources, type PluginUse } from '@/plugins/pluginUsage'
import { InlineConfirm } from '@/components/editor/ui/InlineConfirm'
import { SettingRow } from './game-settings'
import { pluginContents } from '@/plugins/pluginContents'
import { pluginScriptIds } from '@/scripts/scriptProject'
import { KeepScroll } from '@/components/editor/ui/KeepScroll'

const ICONS: Record<string, LucideIcon> = { Bug, Puzzle, Sparkles }

/**
 * The plugins built into this editor and whether this project uses them (`project/plugins.json`). A plugin brings
 * event commands, conditions, Database tables and settings; switching it off hides them (data that uses them is kept).
 * Switching off a plugin the project uses (maps, scenes, common events...) asks first and lists what stops working.
 */
export function PluginsPage() {
  const { loaded, project, error, syncNote } = usePluginProject()
  const [blocked, setBlocked] = useState<{ id: string; by: string[] } | null>(null)
  // Switching a plugin off: its usage is being looked up, then the places that use it wait for a confirm.
  const [checking, setChecking] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ id: string; uses: PluginUse[] } | null>(null)
  const request = useRef(0)

  const toggle = async (m: PluginManifest, next: boolean) => {
    const ask = ++request.current
    setConfirm(null)
    setBlocked(null)
    if (next) {
      setChecking(null)
      setPluginEnabled(m.id, true)
      return
    }
    const { blockedBy } = withPluginEnabled(getPluginProjectState().project, INSTALLED_PLUGINS, m.id, false)
    if (blockedBy?.length) {
      setBlocked({ id: m.id, by: blockedBy })
      return
    }
    setChecking(m.id)
    const uses = findPluginUsage(m, await loadUsageSources().catch(() => []), pluginScriptIds([m.id]))
    if (ask !== request.current) return
    setChecking(null)
    if (uses.length > 0) setConfirm({ id: m.id, uses })
    else switchOff(m.id)
  }
  const switchOff = (id: string) => {
    setConfirm(null)
    const by = setPluginEnabled(id, false)
    setBlocked(by.length > 0 ? { id, by } : null)
  }

  const status = error
    ? { text: error, tone: 'text-destructive' }
    : syncNote
      ? { text: `Saved in the project. Not copied to the game: ${syncNote}`, tone: 'text-muted-foreground' }
      : { text: 'Changes are saved in the project and reach the game the next time it loads.', tone: 'text-muted-foreground' }

  return (
    <div className="mx-auto h-full w-full max-w-2xl overflow-y-auto overscroll-contain p-12 pt-14 text-xs" data-testid="plugins-page">
      <KeepScroll />
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">Plugins</h1>
        <p className="text-muted-foreground">Game systems this project uses.</p>
      </div>
      {!loaded ? <p className="text-muted-foreground">Loading…</p> : null}
      <div className="space-y-4" style={{ ['--label-w' as string]: '14rem' }}>
        {INSTALLED_PLUGINS.map((m) => {
          const on = project.enabled.includes(m.id)
          return (
            <PluginCard
              key={m.id}
              manifest={m}
              on={on}
              settings={project.settings[m.id] ?? defaultPluginSettings(m)}
              blockedBy={blocked?.id === m.id ? blocked.by : null}
              checking={checking === m.id}
              uses={confirm?.id === m.id ? confirm.uses : null}
              onToggle={(next) => void toggle(m, next)}
              onSwitchOff={() => switchOff(m.id)}
              onKeep={() => setConfirm(null)}
            />
          )
        })}
        {INSTALLED_PLUGINS.length === 0 ? <p className="text-muted-foreground">No plugins are built into this editor.</p> : null}
      </div>
      <p className={`mt-4 ${status.tone}`} role="status" data-testid="plugins-status">
        {status.text}
      </p>
    </div>
  )
}

function nameOf(id: string): string {
  return INSTALLED_PLUGINS.find((p) => p.id === id)?.name ?? id
}

/** The most places the warning lists; the rest are counted. */
const MAX_PLACES = 8

function PluginCard({
  manifest: m,
  on,
  settings,
  blockedBy,
  checking,
  uses,
  onToggle,
  onSwitchOff,
  onKeep,
}: {
  manifest: PluginManifest
  on: boolean
  settings: Record<string, PluginSettingValue>
  blockedBy: string[] | null
  /** Looking up what uses it before switching it off. */
  checking: boolean
  /** The places that use it, waiting for the author to switch it off anyway or keep it. */
  uses: PluginUse[] | null
  onToggle: (on: boolean) => void
  onSwitchOff: () => void
  onKeep: () => void
}) {
  const Icon = (m.icon && ICONS[m.icon]) || Puzzle
  return (
    <section className="rounded-lg border border-border bg-card/40 p-4" data-testid={`plugin-${m.id}`} aria-label={`${m.name} plugin`}>
      <header className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-lime-400" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">{m.name}</h2>
            <span className="ed-mono text-muted-foreground">v{m.version}</span>
            {m.dependsOn?.length ? <Badge title="Switched on with it">Needs {m.dependsOn.map(nameOf).join(', ')}</Badge> : null}
          </div>
          <p className="text-muted-foreground">{m.description}</p>
        </div>
        <Toggle aria-label={`Use the ${m.name} plugin`} checked={on} onChange={onToggle} />
      </header>
      {blockedBy ? (
        <p className="mt-2 text-amber-400" role="alert">
          {blockedBy.map(nameOf).join(', ')} need{blockedBy.length === 1 ? 's' : ''} it: switch {blockedBy.length === 1 ? 'that' : 'those'} off first.
        </p>
      ) : null}
      {checking ? <p className="mt-2 text-muted-foreground" role="status">Checking what uses it…</p> : null}
      {uses ? (
        <InlineConfirm label={`Switch ${m.name} off?`} confirmLabel="Switch off anyway" onConfirm={onSwitchOff} onCancel={onKeep} className="mt-2">
          <p className="text-amber-300">
            Used in {uses.length} place{uses.length === 1 ? '' : 's'}. While {m.name} is off, these stop working in the game. Nothing is deleted:
            switching it back on brings them back.
          </p>
          <ul className="mt-1 space-y-0.5 text-muted-foreground" aria-label={`What uses ${m.name}`}>
            {uses.slice(0, MAX_PLACES).map((u) => (
              <li key={u.place}>
                <span className="text-foreground">{u.place}:</span> {u.things.join(', ')}
              </li>
            ))}
            {uses.length > MAX_PLACES ? <li>and {uses.length - MAX_PLACES} more</li> : null}
          </ul>
        </InlineConfirm>
      ) : null}
      <ul className="mt-3 space-y-1 text-muted-foreground" aria-label="What it adds">
        {pluginContents(m, pluginScriptIds([m.id])).map((row) => (
          <li key={row.label}>
            <span className="text-foreground">{row.label}:</span> {row.items.join(', ')}
          </li>
        ))}
        {m.collections?.length ? (
          <li>
            <span className="text-foreground">Database:</span>{' '}
            {m.collections.map((c, i) => (
              <span key={c.id}>
                {i > 0 ? ', ' : ''}
                {on ? (
                  <Link to="/database" search={{ table: collectionKey(m.id, c.id) } as never} className="underline-offset-2 hover:underline">
                    {c.label}
                  </Link>
                ) : (
                  c.label
                )}
              </span>
            ))}
          </li>
        ) : null}
      </ul>
      {on && m.settings?.length ? (
        <div className="mt-3">
          <Section openKey={`plugins.settings.${m.id}`} title="Settings">
            <div className="space-y-1">
              {m.settings.map((field) => (
                <SettingRow key={field.key} field={field} value={settings[field.key] ?? field.default} onChange={(value) => setPluginSetting(m.id, field.key, value)} />
              ))}
            </div>
          </Section>
        </div>
      ) : null}
    </section>
  )
}
