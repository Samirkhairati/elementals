// The Scripts page: the project's TypeScript scripts (project/scripts) as a folder tree, a code editor with Save, what the
// selected script declares (properties, signals, methods, graph nodes, resource tables) or why it does not load, and its
// Autoload switch. Below the tree, the scripts the installed plugins ship, shown read-only (PluginScripts.tsx). Saving writes the file and the sync carries it into the game, which reloads it while it runs.

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ExternalLink, FilePlus, FolderPlus, RefreshCw, Save, Search, TriangleAlert, X } from 'lucide-react'
import { useViewActive } from '@/lib/viewActive'
import {
  ancestorFolders,
  buildScriptTree,
  joinScriptPath,
  scriptBaseName,
  scriptFolderOf,
  scriptIdProblem,
  uniqueScriptId,
  type ScriptTreeNode,
} from '@/lib/scriptEdit'
import {
  createScript,
  createScriptFolder,
  deleteScript,
  deleteScriptFolder,
  loadScriptProject,
  refreshScriptMeta,
  renameAutoload,
  renameScript,
  renameScriptFolder,
  saveScriptSource,
  setAutoload,
  setPackEnabled,
  setPackSetting,
  useScriptProject,
} from '@/scripts/scriptProject'
import { ScriptCodeEditor, preloadScriptEditor } from '@/scripts/ScriptCodeEditor'
import { useViewSearch } from '@/hooks/useViewSearch'
import { SCRIPT_TEMPLATES, scriptTemplate, templateFileId } from '../../../../../shared/script/templates'
import { isScriptTestId } from '../../../../../shared/script'
import { packIdOfScript, packScriptId } from '../../../../../shared/script/packs'
import { Select } from '../ui/fields'
import { DetailHeader, EmptyDetail } from '../database/parts'
import { EdButton, InfoTip } from '../ui/controls'
import { InlineConfirm } from '../ui/InlineConfirm'
import { NameDialog } from './NameDialog'
import { AutoloadSection, ErrorView, MetaView, PackSection } from './ScriptMetaPanel'
import { ScriptTree, readOpenFolders, writeOpenFolders } from './ScriptTree'
import { PluginScriptList, PluginScriptView, isPluginScriptId } from './PluginScripts'
import { KeepScroll } from '../ui/KeepScroll'

export interface ScriptsSearch {
  id?: string
  /** A line to show in the script (an error's file:line). */
  line?: number
}

type Prompt =
  | { kind: 'newScript'; folder: string }
  | { kind: 'newFolder'; folder: string }
  | { kind: 'rename'; node: ScriptTreeNode }
  | null

export function ScriptsPage() {
  const project = useScriptProject()
  const active = useViewActive()
  const search = useViewSearch<ScriptsSearch>('/scripts')
  const navigate = useNavigate()
  const selected = search.id ?? ''
  // The list highlights the picked script at once; its page (the code editor, the details) follows in a render of its own.
  const shown = useDeferredValue(selected)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Set<string>>(readOpenFolders)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [prompt, setPrompt] = useState<Prompt>(null)
  const [templateId, setTemplateId] = useState('basic')
  const [confirmDelete, setConfirmDelete] = useState<ScriptTreeNode | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => preloadScriptEditor(), [])

  // Shown again (the file may have been edited elsewhere): read the files and their details anew.
  const wasActive = useRef(active)
  useEffect(() => {
    if (active && !wasActive.current) void loadScriptProject(true)
    wasActive.current = active
  }, [active])

  const ids = useMemo(() => project.scripts.map((s) => s.id), [project.scripts])
  const current = project.scripts.find((s) => s.id === shown) ?? null
  const draft = current ? (drafts[current.id] ?? current.source) : ''
  const dirty = !!current && draft !== current.source
  const files = useMemo(() => project.scripts.map((s) => ({ id: s.id, source: drafts[s.id] ?? s.source })), [project.scripts, drafts])
  const dirtyIds = useMemo(() => new Set(project.scripts.filter((s) => drafts[s.id] !== undefined && drafts[s.id] !== s.source).map((s) => s.id)), [project.scripts, drafts])
  const tree = useMemo(() => buildScriptTree(ids, project.folders, query), [ids, project.folders, query])
  // The packs: folders whose pack.ts declares one (definePack), with whether each is on.
  const packs = useMemo(() => {
    const out = new Map<string, boolean>()
    for (const [id, i] of Object.entries(project.info)) {
      const packId = packIdOfScript(id)
      if (packId !== null && i.meta?.pack) out.set(packId, project.packs.packs[packId]?.enabled !== false)
    }
    return out
  }, [project.info, project.packs])
  const autoloadSet = useMemo(() => {
    const set = new Set(project.autoloads.map((a) => a.script))
    for (const [id, i] of Object.entries(project.info)) {
      const packId = packIdOfScript(id)
      if (packId !== null && i.meta?.pack && packs.get(packId)) for (const a of i.meta.pack.autoloads) set.add(packScriptId(packId, a.script))
    }
    return set
  }, [project.autoloads, project.info, packs])
  const errorSet = useMemo(() => new Set(Object.entries(project.info).filter(([, i]) => i.error).map(([id]) => id)), [project.info])
  const info = current ? project.info[current.id] : undefined
  const currentPack = current ? packIdOfScript(current.id) : null

  // A script picked from elsewhere (Open script on a node) shows its folders.
  useEffect(() => {
    if (!selected) return
    setOpen((cur) => {
      const missing = ancestorFolders(selected).filter((f) => !cur.has(f))
      if (missing.length === 0) return cur
      const next = new Set([...cur, ...missing])
      writeOpenFolders(next)
      return next
    })
  }, [selected])

  const pick = (id: string) => {
    setMessage(null)
    void navigate({ to: '/scripts', search: (id ? { id } : {}) as never })
  }
  const toggle = (folder: string) =>
    setOpen((cur) => {
      const next = new Set(cur)
      if (!next.delete(folder)) next.add(folder)
      writeOpenFolders(next)
      return next
    })
  const openFolder = (folder: string) =>
    setOpen((cur) => {
      if (!folder || cur.has(folder)) return cur
      const next = new Set([...cur, ...ancestorFolders(`${folder}/x`), folder])
      writeOpenFolders(next)
      return next
    })

  const save = async () => {
    if (!current || !dirty) return
    const error = await saveScriptSource(current.id, draft)
    setMessage(error)
    if (!error) setDrafts((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== current.id)))
  }

  const run = async (error: Promise<string | null>, then?: () => void) => {
    const e = await error
    setMessage(e)
    if (!e) then?.()
  }

  const selectedFolder = selected ? scriptFolderOf(selected) : ''

  const confirmPrompt = (value: string) => {
    const p = prompt
    setPrompt(null)
    if (!p) return
    if (p.kind === 'newScript') {
      const template = scriptTemplate(templateId)
      const id = templateFileId(template, joinScriptPath(p.folder, value))
      void run(createScript(id, template.source), () => {
        openFolder(p.folder)
        pick(id)
      })
    } else if (p.kind === 'newFolder') {
      const path = joinScriptPath(p.folder, value)
      void run(createScriptFolder(path), () => openFolder(path))
    } else if (p.node.kind === 'file') {
      const from = p.node.path
      void run(renameScript(from, value), () => {
        setDrafts((cur) => (cur[from] === undefined ? cur : { ...Object.fromEntries(Object.entries(cur).filter(([k]) => k !== from)), [value]: cur[from] }))
        if (selected === from) pick(value)
        else openFolder(scriptFolderOf(value))
      })
    } else {
      const from = p.node.path
      void run(renameScriptFolder(from, value), () => {
        setOpen((cur) => {
          const next = new Set([...cur].map((f) => (f === from || f.startsWith(`${from}/`) ? `${value}${f.slice(from.length)}` : f)))
          writeOpenFolders(next)
          return next
        })
        if (selected.startsWith(`${from}/`)) pick(`${value}${selected.slice(from.length)}`)
      })
    }
  }

  const remove = () => {
    const node = confirmDelete
    setConfirmDelete(null)
    if (!node) return
    if (node.kind === 'file') {
      void run(deleteScript(node.path), () => {
        setDrafts((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== node.path)))
        if (selected === node.path) pick('')
      })
    } else {
      void run(deleteScriptFolder(node.path), () => {
        if (selected.startsWith(`${node.path}/`)) pick('')
      })
    }
  }

  const promptProps = (() => {
    if (!prompt) return null
    if (prompt.kind === 'newScript')
      return {
        title: 'New script',
        description: prompt.folder ? <>In <code>{prompt.folder}</code>.</> : undefined,
        label: 'Script name',
        extra: (
          <>
            <label className="ed-label mt-2" htmlFor="script-template-field">Start from</label>
            <Select id="script-template-field" value={templateId} options={SCRIPT_TEMPLATES.map((t) => ({ value: t.id, label: t.label }))} onChange={setTemplateId} />
            <p className="text-ed-label text-muted-foreground" data-testid="template-description">{scriptTemplate(templateId).description}</p>
          </>
        ),
        initial: uniqueScriptId('new-script', ids.map((id) => (scriptFolderOf(id) === prompt.folder ? scriptBaseName(id) : ''))),
        confirmLabel: 'Create script',
        problem: (v: string) => scriptIdProblem(templateFileId(scriptTemplate(templateId), joinScriptPath(prompt.folder, v)), ids),
      }
    if (prompt.kind === 'newFolder')
      return {
        title: 'New folder',
        description: prompt.folder ? <>Inside <code>{prompt.folder}</code>.</> : undefined,
        label: 'Folder name',
        initial: 'new-folder',
        confirmLabel: 'Create folder',
        problem: (v: string) => scriptIdProblem(joinScriptPath(prompt.folder, v), project.folders),
      }
    const isFile = prompt.node.kind === 'file'
    return {
      title: isFile ? 'Rename or move script' : 'Rename or move folder',
      description: <>A path with folders: <code>puzzles/boulder</code> moves it into <code>puzzles</code>. References in maps keep the old id: update the Script component of nodes that use it.</>,
      label: isFile ? 'Script path' : 'Folder path',
      initial: prompt.node.path,
      confirmLabel: 'Rename',
      problem: (v: string) => scriptIdProblem(v, isFile ? ids : project.folders, prompt.node.path),
    }
  })()

  const canOpenExternal = typeof window !== 'undefined' && typeof window.electronAPI?.openScriptFile === 'function'
  const note = message ?? project.error

  return (
    <div className="flex h-full min-h-0" data-testid="scripts-page">
      <div className="flex w-72 shrink-0 flex-col border-r border-sidebar-border" data-testid="list-pane">
        <div className="flex shrink-0 items-center gap-1 border-b border-border p-2">
          <EdButton size="sm" onClick={() => setPrompt({ kind: 'newScript', folder: selectedFolder })}><FilePlus />New script</EdButton>
          <EdButton size="sm" onClick={() => setPrompt({ kind: 'newFolder', folder: selectedFolder })} title="New folder"><FolderPlus />Folder</EdButton>
        </div>
        <div className="relative shrink-0 border-b border-border p-2">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input className="ed-input w-full pl-7" aria-label="Search scripts" placeholder="Search scripts…" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && (
            <button type="button" className="ed-iconbtn absolute right-4 top-1/2 -translate-y-1/2" title="Clear the search" aria-label="Clear search" onClick={() => setQuery('')}><X /></button>
          )}
        </div>
        {note && !current && <p role="alert" className="px-2 pt-2 text-destructive">{note}</p>}
        {confirmDelete && (
          <div className="p-2">
            <InlineConfirm label={`Delete ${confirmDelete.path}?`} confirmLabel="Delete" onConfirm={remove} onCancel={() => setConfirmDelete(null)}>
              {confirmDelete.kind === 'file' ? <>Delete the script <b>{confirmDelete.path}</b>? Nodes that use it keep the id and show an error. This cannot be undone.</> : <>Delete the folder <b>{confirmDelete.path}</b> and every script in it? This cannot be undone.</>}
            </InlineConfirm>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {!project.loaded && <p className="ed-hint p-1">Loading…</p>}
          {project.loaded && ids.length === 0 && project.folders.length === 0 && <p className="ed-hint p-1">No scripts yet.</p>}
          {project.loaded && query && tree.children.length === 0 && <p className="ed-hint p-1">No script matches.</p>}
          <ScriptTree
            root={tree}
            selected={selected}
            open={open}
            forceOpen={!!query.trim()}
            autoloads={autoloadSet}
            packs={packs}
            errors={errorSet}
            dirty={dirtyIds}
            onToggle={toggle}
            onSelect={pick}
            onNewScript={(folder) => setPrompt({ kind: 'newScript', folder })}
            onNewFolder={(folder) => setPrompt({ kind: 'newFolder', folder })}
            onRename={(node) => setPrompt({ kind: 'rename', node })}
            onDelete={setConfirmDelete}
          />
          <PluginScriptList selected={selected} query={query} open={open} onToggle={toggle} onSelect={pick} />
        </div>
      </div>

      <div className="min-h-0 min-w-0 flex-1">
        {current ? (
          <div className="flex h-full min-h-0 flex-col gap-3 p-4" data-testid="script-editor">
            <DetailHeader
              title={scriptBaseName(current.id)}
              badges={
                <>
                  <InfoTip>
                    A script is TypeScript with no enums or namespaces. <code>defineScript</code>, <code>prop</code> and <code>defineResource</code> come from <code>&apos;elementals&apos;</code>.
                    Attach it to a node with Properties &gt; Add component &gt; Script. Ctrl/Cmd+S saves; the game reloads it while it runs.
                  </InfoTip>
                  {dirty && <span role="img" aria-label="Unsaved changes" title="Unsaved changes" className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />}
                </>
              }
              meta={<code>{current.id}</code>}
              actions={
                <>
                  {canOpenExternal && (
                    <EdButton size="sm" title="Open the file in your own editor" onClick={() => void run(window.electronAPI?.openScriptFile?.(current.id).then((r) => (r.success ? null : r.error)) ?? Promise.resolve(null))}>
                      <ExternalLink />Open in external editor
                    </EdButton>
                  )}
                  <EdButton variant="primary" size="sm" disabled={!dirty} onClick={() => void save()}><Save />Save</EdButton>
                </>
              }
            />
            {note && <p role="alert" className="text-destructive">{note}</p>}
            <div className="flex min-h-0 flex-1 gap-4">
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
                <ScriptCodeEditor
                  scriptId={current.id}
                  value={draft}
                  files={files}
                  line={search.line}
                  onChange={(v) => setDrafts((cur) => ({ ...cur, [current.id]: v }))}
                  onSave={() => void save()}
                />
              </div>
              <div className="flex w-[320px] shrink-0 flex-col gap-3 overflow-y-auto">
                <KeepScroll />
                {info?.error ? <ErrorView error={info.error} /> : null}
                {project.metaError && (
                  <p role="alert" className="flex gap-1.5 text-ed-label text-amber-400"><TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" />Script details unavailable: {project.metaError}</p>
                )}
                {isScriptTestId(current.id) ? (
                  <p className="flex items-center gap-1.5 text-ed-label" data-testid="script-test-note">
                    A test of the scripts, not part of the game.
                    <InfoTip>
                      <code>npm run scripts:test</code> runs every <code>*.test.ts</code> of project/scripts (so does <code>npm run verify</code>). It
                      imports <code>scriptTest</code>, <code>describe</code>, <code>it</code> and <code>expect</code> from <code>elementals/testing</code>; see
                      docs/game-runtime.md &quot;Testing scripts&quot;.
                    </InfoTip>
                  </p>
                ) : (
                  <>
                    {currentPack !== null && info?.meta?.pack && (
                      <PackSection
                        packId={currentPack}
                        meta={info.meta.pack}
                        state={project.packs.packs[currentPack]}
                        onEnable={(on) => void run(setPackEnabled(currentPack, on))}
                        onSetting={(name, value) => void run(setPackSetting(currentPack, name, value))}
                      />
                    )}
                    {info?.meta && !info.meta.pack && <MetaView meta={info.meta} />}
                    {!info && !project.metaError && <p className="ed-hint">{project.metaLoading ? 'Reading the script…' : 'Not read yet.'}</p>}
                    {dirty && info && <p className="ed-hint">Details are of the saved file.</p>}
                    {!info?.meta?.pack && <AutoloadSection script={current.id} autoloads={project.autoloads} onSet={(on) => void run(setAutoload(current.id, on))} onRename={(name) => renameAutoload(current.id, name)} />}
                  </>
                )}
                <div>
                  <EdButton size="sm" onClick={() => void refreshScriptMeta()} disabled={project.metaLoading}><RefreshCw />Read details again</EdButton>
                </div>
                {project.resourceProblems.map((p) => <p key={p} className="text-ed-label text-amber-400">{p}</p>)}
                {project.syncNote && <p className="ed-hint">Saved in the project. Not copied to the game: {project.syncNote}</p>}
              </div>
            </div>
          </div>
        ) : isPluginScriptId(shown) ? (
          <PluginScriptView id={shown} />
        ) : (
          <EmptyDetail>{shown ? `There is no script "${shown}".` : 'Pick a script on the left, or make a new one.'}</EmptyDetail>
        )}
      </div>

      {promptProps && <NameDialog open {...promptProps} onConfirm={confirmPrompt} onClose={() => setPrompt(null)} />}
    </div>
  )
}
