/**
 * `window.electronAPI` for a plain browser (dev only, installed by main.tsx when Electron's preload is absent).
 * Every call is forwarded to the Vite dev server's project API (editor/vite-plugin-project-api.ts), which runs
 * the same stores as the Electron main process against the real project files. See docs/editor-harness.md.
 */

import { AUDIO_EXTENSIONS } from '../../../shared/audio'

type ElectronAPI = Window['electronAPI']
type Result = { success: boolean; error?: string; [key: string]: unknown }

export const API_BASE = '/__api/'

/** POST one channel call; transport failures become `{ success: false, error }` like store failures. */
export async function callChannel(channel: string, ...args: unknown[]): Promise<Result> {
  try {
    const response = await fetch(`${API_BASE}${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ args }),
    })
    const body: unknown = await response.json().catch(() => null)
    if (body && typeof body === 'object' && 'success' in body) return body as Result
    return { success: false, error: `Project API answered ${response.status} for "${channel}"` }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) }
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}

/** Upload `bytes` to the harness; the returned `sourcePath` is what `importTileset` / `importSprite` accept. */
export function stageUpload(name: string, bytes: Uint8Array): Promise<Result> {
  return callChannel('stage-upload', name, bytesToBase64(bytes))
}

/** Stand-in for the native "open file" dialog: a file input, then stage the chosen PNG. */
function pickPng(): Promise<Result> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.png,image/png'
    input.addEventListener('cancel', () => resolve({ success: false, canceled: true }))
    input.addEventListener('change', async () => {
      const file = input.files?.[0]
      if (!file) return resolve({ success: false, canceled: true })
      resolve(await stageUpload(file.name, new Uint8Array(await file.arrayBuffer())))
    })
    input.click()
  })
}

const IMAGE_KINDS = ['png', 'gif'] as const
const AUDIO_KINDS = AUDIO_EXTENSIONS
const kindOf = (name: string, kinds: readonly string[]) => kinds.find((k) => name.toLowerCase().endsWith(`.${k}`))

/** Stand-in for the native multi-select dialog: a `multiple` file input, then stage every chosen file. */
function pickFiles(kinds: readonly string[]): Promise<Result> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = kinds.map((k) => `.${k}`).join(',')
    input.addEventListener('cancel', () => resolve({ success: false, canceled: true }))
    input.addEventListener('change', async () => {
      const chosen = Array.from(input.files ?? [])
      if (chosen.length === 0) return resolve({ success: false, canceled: true })
      const files: { sourcePath: string; defaultName: string; ext: string; previewUrl: string }[] = []
      for (const file of chosen) {
        const staged = await stageUpload(file.name, new Uint8Array(await file.arrayBuffer()))
        if (!staged.success || typeof staged.sourcePath !== 'string') return resolve({ success: false, error: String(staged.error ?? `Could not read ${file.name}`) })
        files.push({ sourcePath: staged.sourcePath, defaultName: file.name.replace(/\.[^.]+$/, ''), ext: kindOf(file.name, kinds) ?? kinds[0], previewUrl: URL.createObjectURL(file) })
      }
      resolve({ success: true, files })
    })
    input.click()
  })
}

/** Stand-in for the native folder picker: a `webkitdirectory` input, then stage every file of these kinds below the chosen folder. */
function pickFolder(kinds: readonly string[], what: string): Promise<Result> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.webkitdirectory = true
    input.addEventListener('cancel', () => resolve({ success: false, canceled: true }))
    input.addEventListener('change', async () => {
      const all = Array.from(input.files ?? [])
      const chosen = all.filter((f) => kindOf(f.name, kinds) && !/(^|\/)\./.test(f.webkitRelativePath))
      if (all.length === 0) return resolve({ success: false, canceled: true })
      if (chosen.length === 0) return resolve({ success: false, error: `That folder has no ${what} in it.` })
      const files: { sourcePath: string; dir: string; defaultName: string; ext: string; previewUrl: string }[] = []
      for (const file of chosen) {
        const staged = await stageUpload(file.name, new Uint8Array(await file.arrayBuffer()))
        if (!staged.success || typeof staged.sourcePath !== 'string') return resolve({ success: false, error: String(staged.error ?? `Could not read ${file.name}`) })
        const relative = file.webkitRelativePath || file.name
        files.push({ sourcePath: staged.sourcePath, dir: relative.includes('/') ? relative.slice(0, relative.lastIndexOf('/')) : '', defaultName: file.name.replace(/\.[^.]+$/, ''), ext: kindOf(file.name, kinds) ?? kinds[0], previewUrl: URL.createObjectURL(file) })
      }
      resolve({ success: true, files, skipped: all.length - chosen.length, truncated: false })
    })
    input.click()
  })
}

function download(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Told after each call that may have changed the project's files, like the preload's. */
const changeListeners = new Set<() => void>()
const READS = /^(get-|list-|stage-|export-|sync-)/
const c: typeof callChannel = async (channel, ...args) => {
  const result = await callChannel(channel, ...args)
  if (!READS.test(channel)) changeListeners.forEach((l) => l())
  return result
}

export function createBrowserElectronApi(): ElectronAPI {
  const api = {
    ping: async () => undefined,
    // tilesets
    getTilesets: () => c('get-tilesets'),
    pickTilesetFile: () => pickPng(),
    importTileset: (sourcePath: string, name: string, folderPath: string | null, fileStem?: string) => c('import-tileset', sourcePath, name, folderPath, fileStem),
    createFolder: (parent: string | null, name: string) => c('create-folder', parent, name),
    renameFolder: (oldPath: string, newName: string) => c('rename-folder', oldPath, newName),
    renameTileset: (folder: string | null, file: string, newName: string) => c('rename-tileset', folder, file, newName),
    moveTileset: (file: string, oldFolder: string | null, newFolder: string | null) => c('move-tileset', file, oldFolder, newFolder),
    deleteFolder: (folderPath: string) => c('delete-folder', folderPath),
    renameTilesetFile: (folder: string | null, file: string, newStem: string) => c('rename-tileset-file', folder, file, newStem),
    saveTilesetAutotiles: (folder: string | null, file: string, autotiles: unknown[]) => c('save-tileset-autotiles', folder, file, autotiles),
    saveTilesetMeta: (folder: string | null, file: string, patch: unknown) => c('save-tileset-meta', folder, file, patch),
    getTilesetSettings: () => c('get-tileset-settings'),
    saveTilesetSettings: (settings: unknown) => c('save-tileset-settings', settings),
    deleteTileset: (folder: string | null, file: string) => c('delete-tileset', folder, file),
    moveTilesetFolder: (folderPath: string, newParent: string | null) => c('move-tileset-folder', folderPath, newParent),
    // maps
    getMaps: () => c('get-maps'),
    createMap: (name: string, width: number, height: number, folderPath: string | null, pixelSize?: { width: number; height: number } | null) => c('create-map', name, width, height, folderPath, pixelSize ?? null),
    saveMap: (folderPath: string | null, fileName: string, mapData: unknown, quiet?: boolean) => c('save-map', folderPath, fileName, mapData, quiet),
    deleteMap: (folderPath: string | null, fileName: string) => c('delete-map', folderPath, fileName),
    createMapFolder: (parent: string | null, name: string) => c('create-map-folder', parent, name),
    deleteMapFolder: (folderPath: string) => c('delete-map-folder', folderPath),
    renameMapFolder: (oldPath: string, newName: string) => c('rename-map-folder', oldPath, newName),
    renameMap: (folder: string | null, file: string, newName: string) => c('rename-map', folder, file, newName),
    moveMap: (file: string, oldFolder: string | null, newFolder: string | null) => c('move-map', file, oldFolder, newFolder),
    exportMap: async (jsonData: string, defaultName: string) => {
      const result = await c('export-map', jsonData, defaultName)
      if (result.success && typeof result.json === 'string') download(String(result.fileName ?? defaultName), result.json)
      return { success: result.success, error: result.error }
    },
    exportMapToGame: (fileName: string, json: string) => c('export-map-to-game', fileName, json),
    // sprites + database
    getPathForFile: async (file: File) => {
      const staged = await stageUpload(file.name, new Uint8Array(await file.arrayBuffer()))
      if (!staged.success || typeof staged.sourcePath !== 'string') throw new Error(staged.error ?? 'Could not stage the dropped file')
      return staged.sourcePath
    },
    getCharacters: () => c('get-characters'),
    pickSpriteFile: () => pickPng(),
    pickImageFiles: () => pickFiles(IMAGE_KINDS),
    pickImageFolder: () => pickFolder(IMAGE_KINDS, 'PNG or GIF images'),
    stageImage: (name: string, bytes: Uint8Array) => stageUpload(name, bytes),
    saveCharacter: (id: string, def: unknown) => c('save-character', id, def),
    renameCharacter: (id: string, newId: string) => c('rename-character', id, newId),
    deleteCharacter: (id: string) => c('delete-character', id),
    beginBulkImport: () => c('begin-bulk-import'),
    endBulkImport: () => c('end-bulk-import'),
    syncGameAssets: () => c('sync-game-assets'),
    importGraphic: (sourcePath: string, graphicId: string) => c('import-graphic', sourcePath, graphicId),
    replaceGraphic: (sourcePath: string, graphicId: string) => c('replace-graphic', sourcePath, graphicId),
    renameGraphic: (id: string, newId: string) => c('rename-graphic', id, newId),
    deleteGraphic: (id: string) => c('delete-graphic', id),
    createGraphicFolder: (parentId: string | null, name: string) => c('create-graphic-folder', parentId, name),
    renameGraphicFolder: (folderId: string, newName: string) => c('rename-graphic-folder', folderId, newName),
    moveGraphicFolder: (folderId: string, newParentId: string | null) => c('move-graphic-folder', folderId, newParentId),
    deleteGraphicFolder: (folderId: string) => c('delete-graphic-folder', folderId),
    createCharacterFolder: (parentId: string | null, name: string) => c('create-character-folder', parentId, name),
    renameCharacterFolder: (folderId: string, newName: string) => c('rename-character-folder', folderId, newName),
    moveCharacterFolder: (folderId: string, newParentId: string | null) => c('move-character-folder', folderId, newParentId),
    deleteCharacterFolder: (folderId: string) => c('delete-character-folder', folderId),
    getDatabase: () => c('get-database'),
    saveDatabase: (database: unknown) => c('save-database', database),
    getGameSettings: () => c('get-game-settings'),
    saveGameSettings: (settings: unknown) => c('save-game-settings', settings),
    getLooks: () => c('get-looks'),
    saveLooks: (looks: unknown) => c('save-looks', looks),
    getAudio: () => c('get-audio'),
    readAudio: (id: string, ext?: string) => c('read-audio', id, ext),
    importAudio: (sourcePath: string, id: string) => c('import-audio', sourcePath, id),
    replaceAudio: (sourcePath: string, id: string) => c('replace-audio', sourcePath, id),
    renameAudio: (id: string, newId: string) => c('rename-audio', id, newId),
    deleteAudio: (id: string) => c('delete-audio', id),
    createAudioFolder: (parentId: string | null, name: string) => c('create-audio-folder', parentId, name),
    renameAudioFolder: (folderId: string, newName: string) => c('rename-audio-folder', folderId, newName),
    moveAudioFolder: (folderId: string, newParentId: string | null) => c('move-audio-folder', folderId, newParentId),
    deleteAudioFolder: (folderId: string) => c('delete-audio-folder', folderId),
    saveAudioSettings: (settings: unknown) => c('save-audio-settings', settings),
    pickAudioFiles: () => pickFiles(AUDIO_KINDS),
    pickAudioFolder: () => pickFolder(AUDIO_KINDS, 'sounds'),
    getMapGroups: () => c('get-map-groups'),
    saveMapGroups: (groups: unknown) => c('save-map-groups', groups),
    getTexts: () => c('get-texts'),
    saveDialogue: (dialogue: unknown) => c('save-dialogue', dialogue),
    deleteDialogue: (id: string) => c('delete-dialogue', id),
    saveSpeakers: (speakers: unknown) => c('save-speakers', speakers),
    saveTranslations: (language: string, translations: unknown) => c('save-translations', language, translations),
    getPluginProject: () => c('get-plugin-project'),
    savePluginProject: (project: unknown) => c('save-plugin-project', project),
    getPluginCollections: () => c('get-plugin-collections'),
    savePluginCollection: (pluginId: string, collectionId: string, file: unknown) => c('save-plugin-collection', pluginId, collectionId, file),
    getPrefabs: () => c('get-prefabs'),
    savePrefabs: (prefabs: unknown) => c('save-prefabs', prefabs),
    listScripts: () => c('list-scripts'),
    saveScript: (id: string, source: string) => c('save-script', id, source),
    createScript: (id: string, source: string) => c('create-script', id, source),
    deleteScript: (id: string) => c('delete-script', id),
    renameScript: (id: string, newId: string) => c('rename-script', id, newId),
    createScriptFolder: (folder: string) => c('create-script-folder', folder),
    renameScriptFolder: (folder: string, newFolder: string) => c('rename-script-folder', folder, newFolder),
    deleteScriptFolder: (folder: string) => c('delete-script-folder', folder),
    getScriptMeta: () => c('get-script-meta'),
    // There is no desktop to open a file in from a browser (the Scripts page hides the button).
    openScriptFile: undefined,
    getAutoloads: () => c('get-autoloads'),
    saveAutoloads: (autoloads: unknown) => c('save-autoloads', autoloads),
    getPacks: () => c('get-packs'),
    savePacks: (packs: unknown) => c('save-packs', packs),
    getResources: () => c('get-resources'),
    saveResource: (id: string, file: unknown) => c('save-resource', id, file),
    listScenes: () => c('list-scenes'),
    saveScene: (id: string, scene: unknown, quiet?: boolean) => c('save-scene', id, scene, quiet),
    deleteScene: (id: string) => c('delete-scene', id),
    renameScene: (from: string, to: string) => c('rename-scene', from, to),
    listShaders: () => c('list-shaders'),
    saveShader: (id: string, source: string) => c('save-shader', id, source),
    deleteShader: (id: string) => c('delete-shader', id),
    renameShader: (id: string, newId: string) => c('rename-shader', id, newId),
    getCommonEvents: () => c('get-common-events'),
    saveCommonEvent: (event: unknown) => c('save-common-event', event),
    deleteCommonEvent: (id: string) => c('delete-common-event', id),
    // the undo history of the project's files
    getHistory: () => c('get-history'),
    undoChange: (id?: number) => c('undo-change', id),
    redoChange: (id?: number) => c('redo-change', id),
    beginStep: (label?: string) => c('begin-step', label),
    endStep: () => c('end-step'),
    onProjectChange: (callback: () => void) => {
      changeListeners.add(callback)
      return () => changeListeners.delete(callback)
    },
    // There is no native menu in a browser.
    onTogglePanel: () => () => {},
    onResetLayout: () => () => {},
  }
  return api as unknown as ElectronAPI
}

/** Install the shim as `window.electronAPI` (no-op when one already exists). Also exposes QA helpers. */
export function installBrowserElectronApi(): void {
  if (window.electronAPI) return
  window.electronAPI = createBrowserElectronApi()
  ;(window as unknown as { __elementalsHarness: unknown }).__elementalsHarness = {
    call: callChannel,
    stageUpload,
  }
  console.info('[harness] window.electronAPI is served by the Vite dev server (/__api), project files are real.')
}
