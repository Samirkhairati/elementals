// The scripts the installed plugins ship (`<pluginId>:<name>`, shared/plugins/<id>/scripts.ts) on the Scripts page: listed
// under the project's own, and shown read-only (the plugin's source file, scrolled to the script, and what it declares). They
// are the plugin's code, compiled into the editor and the game, so they change with the plugin, not here.

import { useEffect, useMemo, useRef } from 'react'
import { Puzzle } from 'lucide-react'
import { INSTALLED_PLUGINS } from '../../../../../shared/plugins/installed'
import { pluginOfScript } from '../../../../../shared/plugins/scripts'
import { pluginScriptIds, pluginScriptInfo } from '@/scripts/scriptProject'
import { cn } from '@/lib/utils'
import { DetailHeader } from '../database/parts'
import { InfoTip } from '../ui/controls'
import { PluginsDivider, Tree, TreeFolder, TreeItem } from '../ui/tree'
import { AutoBadge, ScriptIcon } from './ScriptTree'
import { ErrorView, MetaView } from './ScriptMetaPanel'
import { KeepScroll } from '../ui/KeepScroll'

/** The source files of the plugins' scripts, by plugin id (read as text when the editor is built). */
const SOURCES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../../../../../shared/plugins/*/scripts.ts', { query: '?raw', import: 'default', eager: true })).map(([path, text]) => [
    path.split('/').at(-2) ?? '',
    text,
  ]),
)

/** Where a plugin's scripts live in the repository. */
export const pluginScriptsFile = (pluginId: string): string => `shared/plugins/${pluginId}/scripts.ts`

const nameOf = (id: string): string => id.slice(id.indexOf(':') + 1)
const pluginName = (pluginId: string): string => INSTALLED_PLUGINS.find((p) => p.id === pluginId)?.name ?? pluginId

/** The autoload of its plugin that runs a script, if one does (`weather.clock`). */
function autoloadOf(scriptId: string): string | undefined {
  const plugin = pluginOfScript(scriptId)
  return INSTALLED_PLUGINS.find((p) => p.id === plugin)?.autoloads?.find((a) => a.script === nameOf(scriptId))?.name
}

/** The 0-based line where a script's definition starts in its plugin's file (`export const <name> =`), or 0. */
export function definitionLine(source: string, name: string): number {
  const at = source.split('\n').findIndex((l) => new RegExp(`^export\\s+const\\s+${name.replace(/[^\w$]/g, '')}\\b`).test(l))
  return Math.max(0, at)
}

/** Whether a script id is one a plugin ships. */
export const isPluginScriptId = (id: string): boolean => pluginOfScript(id) !== null

/**
 * The plugins' scripts under the project's tree, after the Plugins line: a folder per plugin (opened and closed like the
 * project's folders, `open` / `onToggle` with `plugin:<id>` keys), matching `query` when given.
 */
export function PluginScriptList({ selected, query, open, onToggle, onSelect }: { selected: string; query: string; open: ReadonlySet<string>; onToggle: (key: string) => void; onSelect: (id: string) => void }) {
  const q = query.trim().toLowerCase()
  const byPlugin = useMemo(() => {
    const out = new Map<string, string[]>()
    for (const id of pluginScriptIds()) {
      if (q && !id.toLowerCase().includes(q) && !pluginName(pluginOfScript(id) ?? '').toLowerCase().includes(q)) continue
      const plugin = pluginOfScript(id) ?? ''
      out.set(plugin, [...(out.get(plugin) ?? []), id])
    }
    return out
  }, [q])
  // The plugin of the script that is open shows it.
  const openPlugin = pluginOfScript(selected)
  if (byPlugin.size === 0) return null
  return (
    <section aria-label="Plugin scripts" className="mt-2" data-testid="plugin-scripts">
      <PluginsDivider
        className="mb-1 px-1"
        info={
          <InfoTip label="About plugin scripts">
            Scripts that come with the installed plugins (Plugins page). They are part of the plugin&apos;s code, so they are shown here read-only:
            attach one with Properties › Add component › Script, call it with Call Script, or copy what you need into a script of your own.
          </InfoTip>
        }
      />
      <Tree label="Plugin scripts">
        {[...byPlugin].map(([plugin, ids]) => (
          <TreeFolder
            key={plugin}
            name={pluginName(plugin)}
            label={`${pluginName(plugin)} plugin`}
            depth={0}
            open={!!q || open.has(`plugin:${plugin}`) || openPlugin === plugin}
            onToggle={() => onToggle(`plugin:${plugin}`)}
            count={ids.length}
            icon={<Puzzle className="h-3.5 w-3.5 shrink-0 text-lime-400" />}
          >
            {ids.map((id) => (
              <TreeItem
                key={id}
                name={nameOf(id)}
                depth={1}
                selected={id === selected}
                title={id}
                icon={<ScriptIcon />}
                badges={autoloadOf(id) && <AutoBadge title={`Runs as the plugin's autoload ${autoloadOf(id)}`} />}
                onClick={() => onSelect(id)}
              />
            ))}
          </TreeFolder>
        ))}
      </Tree>
    </section>
  )
}

/** A plugin's script, read-only: its plugin's source file scrolled to it, and what it declares. */
export function PluginScriptView({ id }: { id: string }) {
  const plugin = pluginOfScript(id) ?? ''
  const name = nameOf(id)
  const source = SOURCES[plugin] ?? ''
  const info = pluginScriptInfo()[id]
  const autoload = autoloadOf(id)
  const start = definitionLine(source, name)
  const listRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    // a few lines above it, so its doc comment shows too
    const row = listRef.current?.children[Math.max(0, start - 5)] as HTMLElement | undefined
    const box = listRef.current?.parentElement
    if (row && box) box.scrollTop = row.offsetTop - box.offsetTop
  }, [id, start])
  const lines = source.split('\n')
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4" data-testid="plugin-script-view">
      <DetailHeader
        title={name}
        badges={
          <>
            <span className="ed-badge">{pluginName(plugin)} plugin</span>
            <span className="ed-badge">read-only</span>
            <InfoTip>
              This script ships with the {pluginName(plugin)} plugin; its code is <code>{pluginScriptsFile(plugin)}</code> in the repository, built into
              the editor and the game. It works like your own scripts (same SDK); it reaches its plugin with <code>this.game.plugin(&apos;{plugin}&apos;)</code>.
              {autoload ? <> While the plugin is on it runs for the whole game as the autoload <code>{autoload}</code>.</> : null}
            </InfoTip>
          </>
        }
        meta={<code>{id}</code>}
      />
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="min-h-0 min-w-0 flex-1 overflow-auto rounded border border-input/60 bg-background/50 font-mono text-[12px] leading-5" data-testid="plugin-script-source">
          {source ? (
            <ol ref={listRef} aria-label={`${pluginScriptsFile(plugin)} (read-only)`} className="min-w-max py-1">
              {lines.map((line, i) => (
                <li key={i} className={cn('flex whitespace-pre', i >= start && i < start + 1 && 'bg-primary/10')}>
                  <span aria-hidden className="w-10 shrink-0 select-none px-1 text-right text-muted-foreground/70">{i + 1}</span>
                  <span className="select-text pl-2 pr-4">{line || ' '}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="p-3 text-muted-foreground">The source of this plugin&apos;s scripts is not available.</p>
          )}
        </div>
        <div className="flex w-[320px] shrink-0 flex-col gap-3 overflow-y-auto overscroll-contain">
          <KeepScroll />
          {info?.error ? <ErrorView error={info.error} /> : null}
          {info?.meta && <MetaView meta={info.meta} />}
        </div>
      </div>
    </div>
  )
}
