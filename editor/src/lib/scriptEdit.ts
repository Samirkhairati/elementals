// Pure helpers of the Scripts page: ids, the starter template, the folder tree and the autoload names.

/** Mirrors `isValidScriptId` in electron/ipc/scriptStore.ts: segments of letters, digits, `-` and `_` joined with `/`. */
const SEGMENT = '[A-Za-z0-9][A-Za-z0-9_-]*'
const ID = new RegExp(`^${SEGMENT}(/${SEGMENT})*$`)
export const isValidScriptId = (id: string): boolean => id.length <= 120 && ID.test(id)

/** What is wrong with a typed script id or folder path, or null. */
export function scriptIdProblem(id: string, existing: readonly string[], current?: string): string | null {
  if (!id) return 'Type a name.'
  if (!isValidScriptId(id)) return 'Use letters, digits, - and _ (folders with /).'
  if (id !== current && existing.includes(id)) return `"${id}" already exists.`
  return null
}

/** `base`, or `base-2`, `base-3`... when taken. */
export function uniqueScriptId(base: string, existing: readonly string[]): string {
  if (!existing.includes(base)) return base
  let n = 2
  while (existing.includes(`${base}-${n}`)) n++
  return `${base}-${n}`
}

/** The last segment of an id or folder path. */
export const scriptBaseName = (id: string): string => id.slice(id.lastIndexOf('/') + 1)

/** The folder an id sits in (`''` for the top). */
export const scriptFolderOf = (id: string): string => (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '')

/** `a/b` joined with `c` is `a/b/c`; an empty folder is the top. */
export const joinScriptPath = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name)

/** An id from a node's name (`Lift 2` is `lift-2`), for "New script for this node". */
export function scriptIdFromName(name: string): string {
  const base = name.trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return base || 'new-script'
}

export const NEW_SCRIPT_TEMPLATE = `// A script runs on a node (Properties > Add component > Script) or, listed as an autoload, for the whole game.
// Ctrl/Cmd+S saves it; the game reloads it while it runs.
import { defineScript, prop } from 'elementals'

export default defineScript({
  // Exported properties: fields in the Script component, read as this.props.<name>.
  props: {
    greeting: prop.text('Hello!', { info: 'What this node says when the game starts.' }),
  },

  // Signals this script sends (this.node.emit('done')); events can listen to them.
  signals: ['done'],

  // The instance's own storage (this.state), kept when the script is hot-reloaded.
  state: () => ({ frames: 0 }),

  // Every node of the map exists. It may wait.
  async ready() {
    await this.node.say(this.props.greeting)
  },

  // Every frame while the game runs (dt in milliseconds).
  process(dt) {
    this.state.frames++
  },

  // Called from an event graph (the Call Script command) or from other scripts.
  methods: {
    async greet(times: number) {
      for (let i = 0; i < times; i++) await this.node.say(this.props.greeting)
      this.node.emit('done')
    },
  },
})
`

export interface ScriptTreeNode {
  kind: 'folder' | 'file'
  name: string
  /** Folder path or script id. */
  path: string
  children: ScriptTreeNode[]
}

/** The folder tree of the scripts matching `query` (id substring, case-insensitive), folders first; empty folders are kept unless a query is typed. */
export function buildScriptTree(scripts: readonly string[], folders: readonly string[], query = ''): ScriptTreeNode {
  const q = query.trim().toLowerCase()
  const root: ScriptTreeNode = { kind: 'folder', name: '', path: '', children: [] }
  const folderNode = (path: string): ScriptTreeNode => {
    let node = root
    const parts = path.split('/')
    parts.forEach((name, i) => {
      const at = parts.slice(0, i + 1).join('/')
      let next = node.children.find((c) => c.kind === 'folder' && c.path === at)
      if (!next) {
        next = { kind: 'folder', name, path: at, children: [] }
        node.children.push(next)
      }
      node = next
    })
    return node
  }
  if (!q) for (const f of folders) folderNode(f)
  for (const id of scripts) {
    if (q && !id.toLowerCase().includes(q)) continue
    const parent = id.includes('/') ? folderNode(scriptFolderOf(id)) : root
    parent.children.push({ kind: 'file', name: scriptBaseName(id), path: id, children: [] })
  }
  const sort = (n: ScriptTreeNode) => {
    n.children.sort((a, b) => (a.kind !== b.kind ? (a.kind === 'folder' ? -1 : 1) : a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    n.children.forEach(sort)
  }
  sort(root)
  return root
}

/** Every folder path that holds `path` (`a/b/c` is `a`, `a/b`), for opening a script's folders. */
export function ancestorFolders(path: string): string[] {
  const parts = path.split('/').slice(0, -1)
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'))
}

export interface AutoloadEntry {
  name: string
  script: string
}

const AUTOLOAD_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

/** What is wrong with an autoload name, or null. */
export function autoloadNameProblem(name: string, taken: readonly string[]): string | null {
  if (!name) return 'Type a name.'
  if (!AUTOLOAD_NAME.test(name)) return 'Use letters, digits and _ (not starting with a digit).'
  if (taken.includes(name)) return `"${name}" is used by another autoload.`
  return null
}

/** A free autoload name from a script id (`autoload/clock` is `clock`). */
export function defaultAutoloadName(scriptId: string, taken: readonly string[]): string {
  const base = scriptBaseName(scriptId).replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'autoload'
  if (!taken.includes(base)) return base
  let n = 2
  while (taken.includes(`${base}${n}`)) n++
  return `${base}${n}`
}

/** The autoload list with `script` switched on (named `name`) or off. */
export function withAutoload(list: readonly AutoloadEntry[], script: string, on: boolean, name?: string): AutoloadEntry[] {
  const rest = list.filter((a) => a.script !== script)
  if (!on) return rest
  const taken = rest.map((a) => a.name)
  return [...rest, { name: name ?? defaultAutoloadName(script, taken), script }]
}

/** The autoload list after a script is renamed (its entry follows it). */
export function autoloadsAfterRename(list: readonly AutoloadEntry[], from: string, to: string): AutoloadEntry[] {
  return list.map((a) => (a.script === from ? { ...a, script: to } : a))
}

/** The autoload list without the entries of scripts that are gone (a folder rename or delete). */
export function autoloadsWithout(list: readonly AutoloadEntry[], gone: (script: string) => boolean): AutoloadEntry[] {
  return list.filter((a) => !gone(a.script))
}

/** The list with the autoload of `script` renamed. */
export function renamedAutoload(list: readonly AutoloadEntry[], script: string, name: string): AutoloadEntry[] {
  return list.map((a) => (a.script === script ? { ...a, name } : a))
}
