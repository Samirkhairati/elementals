// The preload runs as CommonJS inside the sandboxed preload loader (see sandbox note in main.ts).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer, webUtils } = require('electron');

/** Told after each call that may have changed the project's files (the undo history follows). */
const changeListeners = new Set<() => void>();
const READS = /^(get-|list-|pick-|ping$|read-|stage-|export-|open-|sync-)/;
async function invoke(channel: string, ...args: unknown[]): Promise<unknown> {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (!READS.test(channel)) changeListeners.forEach((l) => l());
  return result;
}

contextBridge.exposeInMainWorld('electronAPI', {
  ping: () => invoke('ping'),
  // Absolute path of a file dropped onto the window (File.path no longer exists in sandboxed renderers).
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  getTilesets: () => invoke('get-tilesets'),
  pickTilesetFile: () => invoke('pick-tileset-file'),
  importTileset: (source: string, name: string, folder: string | null, fileStem?: string) => invoke('import-tileset', source, name, folder, fileStem),
  createFolder: (parent: string | null, name: string) => invoke('create-folder', parent, name),
  renameFolder: (oldPath: string, newName: string) => invoke('rename-folder', oldPath, newName),
  renameTileset: (folder: string | null, file: string, newName: string) => invoke('rename-tileset', folder, file, newName),
  moveTileset: (file: string, oldFolder: string | null, newFolder: string | null) => invoke('move-tileset', file, oldFolder, newFolder),
  deleteFolder: (folderPath: string) => invoke('delete-folder', folderPath),
  renameTilesetFile: (folder: string | null, file: string, newStem: string) => invoke('rename-tileset-file', folder, file, newStem),
  saveTilesetAutotiles: (folder: string | null, file: string, autotiles: unknown[]) => invoke('save-tileset-autotiles', folder, file, autotiles),
  saveTilesetMeta: (folder: string | null, file: string, patch: unknown) => invoke('save-tileset-meta', folder, file, patch),
  getTilesetSettings: () => invoke('get-tileset-settings'),
  saveTilesetSettings: (settings: unknown) => invoke('save-tileset-settings', settings),
  deleteTileset: (folder: string | null, file: string) => invoke('delete-tileset', folder, file),
  moveTilesetFolder: (folderPath: string, newParent: string | null) => invoke('move-tileset-folder', folderPath, newParent),
  getMaps: () => invoke('get-maps'),
  createMap: (name: string, width: number, height: number, folderPath: string | null, pixelSize?: { width: number; height: number } | null) => invoke('create-map', name, width, height, folderPath, pixelSize ?? null),
  saveMap: (folderPath: string | null, fileName: string, mapData: unknown, quiet?: boolean) => invoke('save-map', folderPath, fileName, mapData, quiet),
  deleteMap: (folderPath: string | null, fileName: string) => invoke('delete-map', folderPath, fileName),
  createMapFolder: (parentPath: string | null, folderName: string) => invoke('create-map-folder', parentPath, folderName),
  deleteMapFolder: (folderPath: string) => invoke('delete-map-folder', folderPath),
  renameMapFolder: (oldPath: string, newName: string) => invoke('rename-map-folder', oldPath, newName),
  renameMap: (folderPath: string | null, fileName: string, newName: string) => invoke('rename-map', folderPath, fileName, newName),
  moveMap: (fileName: string, oldFolder: string | null, newFolder: string | null) => invoke('move-map', fileName, oldFolder, newFolder),
  exportMap: (jsonData: string, defaultName: string) => invoke('export-map', jsonData, defaultName),
  exportMapToGame: (fileName: string, json: string) => invoke('export-map-to-game', fileName, json),
  getCharacters: () => invoke('get-characters'),
  pickSpriteFile: () => invoke('pick-sprite-file'),
  pickImageFiles: () => invoke('pick-image-files'),
  pickImageFolder: () => invoke('pick-image-folder'),
  stageImage: (name: string, bytes: Uint8Array) => invoke('stage-image', name, bytes),
  saveCharacter: (id: string, def: unknown) => invoke('save-character', id, def),
  renameCharacter: (id: string, newId: string) => invoke('rename-character', id, newId),
  deleteCharacter: (id: string) => invoke('delete-character', id),
  beginBulkImport: () => invoke('begin-bulk-import'),
  endBulkImport: () => invoke('end-bulk-import'),
  syncGameAssets: () => invoke('sync-game-assets'),
  importGraphic: (sourcePath: string, graphicId: string) => invoke('import-graphic', sourcePath, graphicId),
  replaceGraphic: (sourcePath: string, graphicId: string) => invoke('replace-graphic', sourcePath, graphicId),
  renameGraphic: (id: string, newId: string) => invoke('rename-graphic', id, newId),
  deleteGraphic: (id: string) => invoke('delete-graphic', id),
  createGraphicFolder: (parentId: string | null, name: string) => invoke('create-graphic-folder', parentId, name),
  renameGraphicFolder: (folderId: string, newName: string) => invoke('rename-graphic-folder', folderId, newName),
  moveGraphicFolder: (folderId: string, newParentId: string | null) => invoke('move-graphic-folder', folderId, newParentId),
  deleteGraphicFolder: (folderId: string) => invoke('delete-graphic-folder', folderId),
  createCharacterFolder: (parentId: string | null, name: string) => invoke('create-character-folder', parentId, name),
  renameCharacterFolder: (folderId: string, newName: string) => invoke('rename-character-folder', folderId, newName),
  moveCharacterFolder: (folderId: string, newParentId: string | null) => invoke('move-character-folder', folderId, newParentId),
  deleteCharacterFolder: (folderId: string) => invoke('delete-character-folder', folderId),
  getDatabase: () => invoke('get-database'),
  saveDatabase: (database: unknown) => invoke('save-database', database),
  getGameSettings: () => invoke('get-game-settings'),
  saveGameSettings: (settings: unknown) => invoke('save-game-settings', settings),
  getLooks: () => invoke('get-looks'),
  saveLooks: (looks: unknown) => invoke('save-looks', looks),
  getAudio: () => invoke('get-audio'),
  readAudio: (id: string, ext?: string) => invoke('read-audio', id, ext),
  importAudio: (sourcePath: string, id: string) => invoke('import-audio', sourcePath, id),
  replaceAudio: (sourcePath: string, id: string) => invoke('replace-audio', sourcePath, id),
  renameAudio: (id: string, newId: string) => invoke('rename-audio', id, newId),
  deleteAudio: (id: string) => invoke('delete-audio', id),
  createAudioFolder: (parentId: string | null, name: string) => invoke('create-audio-folder', parentId, name),
  renameAudioFolder: (folderId: string, newName: string) => invoke('rename-audio-folder', folderId, newName),
  moveAudioFolder: (folderId: string, newParentId: string | null) => invoke('move-audio-folder', folderId, newParentId),
  deleteAudioFolder: (folderId: string) => invoke('delete-audio-folder', folderId),
  saveAudioSettings: (settings: unknown) => invoke('save-audio-settings', settings),
  pickAudioFiles: () => invoke('pick-audio-files'),
  pickAudioFolder: () => invoke('pick-audio-folder'),
  getMapGroups: () => invoke('get-map-groups'),
  saveMapGroups: (groups: unknown) => invoke('save-map-groups', groups),
  getTexts: () => invoke('get-texts'),
  saveDialogue: (dialogue: unknown) => invoke('save-dialogue', dialogue),
  deleteDialogue: (id: string) => invoke('delete-dialogue', id),
  saveSpeakers: (speakers: unknown) => invoke('save-speakers', speakers),
  saveTranslations: (language: string, translations: unknown) => invoke('save-translations', language, translations),
  getPluginProject: () => invoke('get-plugin-project'),
  savePluginProject: (project: unknown) => invoke('save-plugin-project', project),
  getPluginCollections: () => invoke('get-plugin-collections'),
  savePluginCollection: (pluginId: string, collectionId: string, file: unknown) => invoke('save-plugin-collection', pluginId, collectionId, file),
  getPrefabs: () => invoke('get-prefabs'),
  savePrefabs: (prefabs: unknown) => invoke('save-prefabs', prefabs),
  listScripts: () => invoke('list-scripts'),
  saveScript: (id: string, source: string) => invoke('save-script', id, source),
  createScript: (id: string, source: string) => invoke('create-script', id, source),
  deleteScript: (id: string) => invoke('delete-script', id),
  renameScript: (id: string, newId: string) => invoke('rename-script', id, newId),
  createScriptFolder: (folder: string) => invoke('create-script-folder', folder),
  renameScriptFolder: (folder: string, newFolder: string) => invoke('rename-script-folder', folder, newFolder),
  deleteScriptFolder: (folder: string) => invoke('delete-script-folder', folder),
  getScriptMeta: () => invoke('get-script-meta'),
  openScriptFile: (id: string) => invoke('open-script-file', id),
  getAutoloads: () => invoke('get-autoloads'),
  saveAutoloads: (autoloads: unknown) => invoke('save-autoloads', autoloads),
  getPacks: () => invoke('get-packs'),
  savePacks: (packs: unknown) => invoke('save-packs', packs),
  getResources: () => invoke('get-resources'),
  saveResource: (id: string, file: unknown) => invoke('save-resource', id, file),
  listScenes: () => invoke('list-scenes'),
  saveScene: (id: string, scene: unknown, quiet?: boolean) => invoke('save-scene', id, scene, quiet),
  deleteScene: (id: string) => invoke('delete-scene', id),
  renameScene: (from: string, to: string) => invoke('rename-scene', from, to),
  listShaders: () => invoke('list-shaders'),
  saveShader: (id: string, source: string) => invoke('save-shader', id, source),
  deleteShader: (id: string) => invoke('delete-shader', id),
  renameShader: (id: string, newId: string) => invoke('rename-shader', id, newId),
  getCommonEvents: () => invoke('get-common-events'),
  saveCommonEvent: (event: unknown) => invoke('save-common-event', event),
  deleteCommonEvent: (id: string) => invoke('delete-common-event', id),
  getHistory: () => invoke('get-history'),
  undoChange: (id?: number) => invoke('undo-change', id),
  redoChange: (id?: number) => invoke('redo-change', id),
  beginStep: (label?: string) => invoke('begin-step', label),
  endStep: () => invoke('end-step'),
  onProjectChange: (callback: () => void) => {
    changeListeners.add(callback);
    return () => changeListeners.delete(callback);
  },
  onTogglePanel: (callback: (panelId: string) => void) => {
    const handler = (_event: unknown, panelId: string) => callback(panelId);
    ipcRenderer.on('dockview-toggle-panel', handler);
    return () => ipcRenderer.removeListener('dockview-toggle-panel', handler);
  },
  onResetLayout: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('dockview-reset-layout', handler);
    return () => ipcRenderer.removeListener('dockview-reset-layout', handler);
  }
});

