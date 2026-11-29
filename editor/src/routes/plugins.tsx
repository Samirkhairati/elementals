import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Bug, Puzzle, type LucideIcon } from 'lucide-react'
import { INSTALLED_PLUGINS, collectionKey, defaultPluginSettings, type PluginManifest, type PluginSettingValue } from '../../../shared/plugins'
import { Badge, Section, Toggle } from '@/components/editor/ui/controls'
import { setPluginEnabled, setPluginSetting, usePluginProject } from '@/plugins/pluginProject'
import { SettingRow } from './game-settings'

const ICONS: Record<string, LucideIcon> = { Bug, Puzzle }

/**
 * The plugins built into this editor and whether this project uses them (`project/plugins.json`). A plugin brings
 * event commands, conditions, Database tables and settings; switching it off hides them (data that uses them is kept).
 */
export function PluginsPage() {
  const { loaded, project, error, syncNote } = usePluginProject()
  const [blocked, setBlocked] = useState<{ id: string; by: string[] } | null>(null)

  const status = error
    ? { text: error, tone: 'text-destructive' }
    : syncNote
      ? { text: `Saved in the project. Not copied to the game: ${syncNote}`, tone: 'text-muted-foreground' }
      : { text: 'Changes are saved in the project and reach the game the next time it loads.', tone: 'text-muted-foreground' }

  return (
    <div className="mx-auto h-full w-full max-w-2xl overflow-y-auto p-12 pt-14 text-xs" data-testid="plugins-page">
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
              onToggle={(next) => {
                const by = setPluginEnabled(m.id, next)
                setBlocked(by.length > 0 ? { id: m.id, by } : null)
              }}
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

function PluginCard({ manifest: m, on, settings, blockedBy, onToggle }: { manifest: PluginManifest; on: boolean; settings: Record<string, PluginSettingValue>; blockedBy: string[] | null; onToggle: (on: boolean) => void }) {
  const Icon = (m.icon && ICONS[m.icon]) || Puzzle
  const commands = m.commands ?? []
  const planned = commands.filter((c) => c.status === 'planned').length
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
      <ul className="mt-3 space-y-1 text-muted-foreground" aria-label="What it adds">
        {commands.length > 0 ? (
          <li>
            <span className="text-foreground">Event commands:</span> {commands.map((c) => c.label).join(', ')}
            {planned > 0 ? ` (${planned} planned)` : ''}
          </li>
        ) : null}
        {m.conditions?.length ? (
          <li>
            <span className="text-foreground">Conditions:</span> {m.conditions.map((c) => c.label).join(', ')}
          </li>
        ) : null}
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
