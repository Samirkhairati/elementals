import type { CommonEvent } from '../../../shared/engine/common';
import type { CharacterDef } from '../../../shared/engine/characters';
import type { CharacterInfo, GraphicInfo } from '../../../shared/engine/graphics';
import type { GameDatabase } from '../../../shared/engine/types';
import type { MapData } from './editor';

/** One file of project/audio; a sound may have several, one per format. */
export interface AudioFileInfo {
  id: string;
  ext: string;
  bytes: number;
  mtimeMs: number;
}

/** Result of every project-data call: `success: false` carries a readable `error`. */
type IpcFailure = { success: false; error: string; canceled?: boolean };

interface TilesetData {
  name: string;
  fileName: string;
  folderPath: string | null;
  dataUrl: string;
  width?: number;
  height?: number;
  /** The metadata's autotile sets as stored; clean them with `cleanAutotileSets` (shared/autotile.ts). */
  autotiles?: unknown[];
  /** How its picture is cut and its tiles' data, as stored; clean them with `cleanTilesetMeta` (shared/tileset.ts). */
  atlas?: unknown;
  tiles?: unknown;
  cellSizes?: unknown[];
}

interface ElectronAPI {
  ping: () => Promise<void>;
  getTilesets: () => Promise<{ success: boolean; folders?: string[]; tilesets?: TilesetData[]; warnings?: { file: string; error: string }[]; error?: string }>;
  pickTilesetFile: () => Promise<{ success: boolean; canceled?: boolean; sourcePath?: string; defaultName?: string; error?: string }>;
  importTileset: (sourcePath: string, name: string, folderPath: string | null, fileStem?: string) => Promise<{ success: boolean; tileset?: TilesetData; error?: string }>;
  createFolder: (parentPath: string | null, folderName: string) => Promise<{ success: boolean; folderPath?: string; error?: string }>;
  renameFolder: (oldFolderPath: string, newFolderName: string) => Promise<{ success: boolean; newFolderPath?: string; error?: string }>;
  renameTileset: (folderPath: string | null, fileName: string, newName: string) => Promise<{ success: boolean; error?: string }>;
  moveTileset: (fileName: string, oldFolder: string | null, newFolder: string | null) => Promise<{ success: boolean; error?: string }>;
  deleteFolder: (folderPath: string) => Promise<{ success: boolean; error?: string }>;
  renameTilesetFile: (folderPath: string | null, fileName: string, newStem: string) => Promise<{ success: boolean; fileName?: string; error?: string }>;
  /** Stores the tileset's autotile sets in its metadata file (docs/tilesets.md). */
  saveTilesetAutotiles: (folderPath: string | null, fileName: string, autotiles: unknown[]) => Promise<{ success: boolean; error?: string }>;
  /** Stores a tileset's autotile sets, atlas, tiles' data and cell sizes (only the keys given; null takes one out; docs/tilesets.md). */
  saveTilesetMeta: (folderPath: string | null, fileName: string, patch: { autotiles?: unknown[] | null; atlas?: unknown; tiles?: unknown; cellSizes?: unknown[] | null }) => Promise<{ success: boolean; error?: string; assets?: { written: number; skipped?: string } }>;
  /** project/tileset-settings.json: custom data layers and patterns (null = none yet). */
  getTilesetSettings: () => Promise<({ success: true; settings: unknown | null }) | IpcFailure>;
  saveTilesetSettings: (settings: unknown) => Promise<({ success: true; settings: unknown }) | IpcFailure>;
  deleteTileset: (folderPath: string | null, fileName: string) => Promise<{ success: boolean; error?: string }>;
  moveTilesetFolder: (folderPath: string, newParent: string | null) => Promise<{ success: boolean; newFolderPath?: string; error?: string }>;
  getMaps: () => Promise<{ success: boolean; folders?: string[]; maps?: MapData[]; warnings?: { file: string; error: string }[]; error?: string }>;
  createMap: (name: string, width: number, height: number, folderPath: string | null, pixelSize?: { width: number; height: number } | null) => Promise<{ success: boolean; map?: MapData; error?: string }>;
  saveMap: (folderPath: string | null, fileName: string, mapData: MapData, quiet?: boolean) => Promise<{ success: boolean; error?: string }>;
  deleteMap: (folderPath: string | null, fileName: string) => Promise<{ success: boolean; error?: string }>;
  createMapFolder: (parentPath: string | null, folderName: string) => Promise<{ success: boolean; folderPath?: string; error?: string }>;
  deleteMapFolder: (folderPath: string) => Promise<{ success: boolean; error?: string }>;
  renameMapFolder: (oldPath: string, newName: string) => Promise<{ success: boolean; newFolderPath?: string; error?: string }>;
  renameMap: (folderPath: string | null, fileName: string, newName: string) => Promise<{ success: boolean; error?: string }>;
  moveMap: (fileName: string, oldFolder: string | null, newFolder: string | null) => Promise<{ success: boolean; error?: string }>;
  exportMap: (jsonData: string, defaultName: string) => Promise<{ success: boolean; canceled?: boolean; filePath?: string; error?: string }>;
  /** Writes the converted map straight into the game's maps folder (no dialog). `fileName` is the editor map file name. */
  exportMapToGame: (fileName: string, json: string) => Promise<({ success: true; id: string; filePath: string; changed: boolean; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  /** Absolute path of a dropped file. The browser harness stages the bytes and returns the staged path. */
  getPathForFile: (file: File) => string | Promise<string>;
  getCharacters: () => Promise<({ success: true; characters: CharacterInfo[]; graphics: GraphicInfo[]; images: Record<string, string>; folders: string[]; graphicFolders: string[]; warnings: { file: string; error: string }[] }) | IpcFailure>;
  /** Native multi-select picker for PNGs; every file carries a data/blob URL to preview it by (empty when too big). */
  pickImageFiles: () => Promise<({ success: true; files: { sourcePath: string; defaultName: string; ext?: 'png' | 'gif'; previewUrl: string }[] }) | IpcFailure>;
  /** Native folder picker: every PNG below the chosen folder (nested folders included), each with its folder (`Trees/oak`, starting at the chosen one). */
  pickImageFolder: () => Promise<({ success: true; files: { sourcePath: string; dir: string; defaultName: string; ext: 'png' | 'gif'; previewUrl: string }[]; skipped: number; truncated: boolean }) | IpcFailure>;
  /** project/audio: its files and folders, and project/audio.json as stored (null = none yet). */
  getAudio: () => Promise<({ success: true; files: AudioFileInfo[]; folders: string[]; settings: unknown | null; warnings: { file: string; error: string }[] }) | IpcFailure>;
  readAudio: (id: string, ext?: string) => Promise<({ success: true; base64: string; mime: string }) | IpcFailure>;
  importAudio: (sourcePath: string, id: string) => Promise<({ success: true; id: string }) | IpcFailure>;
  /** Another file in a sound's place; its name stays. */
  replaceAudio: (sourcePath: string, id: string) => Promise<({ success: true; id: string }) | IpcFailure>;
  renameAudio: (id: string, newId: string) => Promise<({ success: true; id: string }) | IpcFailure>;
  deleteAudio: (id: string) => Promise<({ success: true }) | IpcFailure>;
  createAudioFolder: (parentId: string | null, name: string) => Promise<({ success: true; folderId: string }) | IpcFailure>;
  renameAudioFolder: (folderId: string, newName: string) => Promise<({ success: true; folderId: string }) | IpcFailure>;
  moveAudioFolder: (folderId: string, newParentId: string | null) => Promise<({ success: true; folderId: string }) | IpcFailure>;
  deleteAudioFolder: (folderId: string) => Promise<({ success: true }) | IpcFailure>;
  saveAudioSettings: (settings: unknown) => Promise<({ success: true; settings: unknown }) | IpcFailure>;
  pickAudioFiles: () => Promise<({ success: true; files: { sourcePath: string; defaultName: string; ext: string; previewUrl: string }[] }) | IpcFailure>;
  pickAudioFolder: () => Promise<({ success: true; files: { sourcePath: string; dir: string; defaultName: string; ext: string; previewUrl: string }[]; skipped: number; truncated: boolean }) | IpcFailure>;
  /** Writes a picture that only exists in memory (pasted) to a temp file and returns its path, so it can be imported. */
  stageImage: (name: string, bytes: Uint8Array) => Promise<({ success: true; sourcePath: string }) | IpcFailure>;
  pickSpriteFile: () => Promise<({ success: true; sourcePath: string; defaultName: string }) | IpcFailure>;
  saveCharacter: (id: string, def: CharacterDef) => Promise<({ success: true; character: CharacterInfo }) | IpcFailure>;
  renameCharacter: (id: string, newId: string) => Promise<({ success: true; id: string }) | IpcFailure>;
  deleteCharacter: (id: string) => Promise<({ success: true }) | IpcFailure>;
  /** Hold the game-asset sync back while many pictures go in; `endBulkImport` runs it once. */
  beginBulkImport: () => Promise<{ success: boolean }>;
  endBulkImport: () => Promise<{ success: boolean }>;
  /** Runs the game-asset sync now (Play: a scene's play map must be in the game before it opens). */
  syncGameAssets: () => Promise<({ success: true; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  importGraphic: (sourcePath: string, graphicId: string) => Promise<({ success: true; graphic: GraphicInfo; image: string }) | IpcFailure>;
  /** Puts a PNG in the place of an existing graphic (same id). */
  replaceGraphic: (sourcePath: string, graphicId: string) => Promise<({ success: true; graphic: GraphicInfo; image: string; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  renameGraphic: (id: string, newId: string) => Promise<({ success: true; id: string }) | IpcFailure>;
  deleteGraphic: (id: string) => Promise<({ success: true }) | IpcFailure>;
  createGraphicFolder: (parentId: string | null, name: string) => Promise<({ success: true; folderId: string }) | IpcFailure>;
  renameGraphicFolder: (folderId: string, newName: string) => Promise<({ success: true; folderId: string }) | IpcFailure>;
  moveGraphicFolder: (folderId: string, newParentId: string | null) => Promise<({ success: true; folderId: string }) | IpcFailure>;
  deleteGraphicFolder: (folderId: string) => Promise<({ success: true }) | IpcFailure>;
  createCharacterFolder: (parentId: string | null, name: string) => Promise<({ success: true; folderId: string }) | IpcFailure>;
  renameCharacterFolder: (folderId: string, newName: string) => Promise<({ success: true; folderId: string }) | IpcFailure>;
  moveCharacterFolder: (folderId: string, newParentId: string | null) => Promise<({ success: true; folderId: string }) | IpcFailure>;
  deleteCharacterFolder: (folderId: string) => Promise<({ success: true }) | IpcFailure>;
  getDatabase: () => Promise<({ success: true; database: GameDatabase }) | IpcFailure>;
  saveDatabase: (database: GameDatabase) => Promise<({ success: true; database: GameDatabase }) | IpcFailure>;
  getGameSettings: () => Promise<({ success: true; settings: unknown | null }) | IpcFailure>;
  saveGameSettings: (settings: unknown) => Promise<({ success: true; settings: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  getLooks: () => Promise<({ success: true; looks: unknown | null }) | IpcFailure>;
  saveLooks: (looks: unknown) => Promise<({ success: true; looks: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  getMapGroups: () => Promise<({ success: true; groups: unknown | null }) | IpcFailure>;
  saveMapGroups: (groups: unknown) => Promise<({ success: true; groups: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  /** Dialogues, speakers and translations as stored (docs/dialogues.md). */
  getTexts: () => Promise<({ success: true; dialogues: unknown[]; speakers: unknown | null; translations: Record<string, unknown>; warnings: { file: string; error: string }[] }) | IpcFailure>;
  saveDialogue: (dialogue: unknown) => Promise<({ success: true; dialogue: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  deleteDialogue: (id: string) => Promise<({ success: true; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  saveSpeakers: (speakers: unknown) => Promise<({ success: true; speakers: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  saveTranslations: (language: string, translations: unknown) => Promise<({ success: true; translations: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  getPluginProject: () => Promise<({ success: true; project: unknown | null }) | IpcFailure>;
  savePluginProject: (project: unknown) => Promise<({ success: true; project: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  getPluginCollections: () => Promise<({ success: true; collections: Record<string, unknown>; warnings: { file: string; error: string }[] }) | IpcFailure>;
  savePluginCollection: (pluginId: string, collectionId: string, file: unknown) => Promise<({ success: true; file: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  getPrefabs: () => Promise<({ success: true; prefabs: unknown | null }) | IpcFailure>;
  savePrefabs: (prefabs: unknown) => Promise<({ success: true; prefabs: unknown }) | IpcFailure>;
  listScripts: () => Promise<({ success: true; scripts: { id: string; source: string }[]; folders: string[] }) | IpcFailure>;
  saveScript: (id: string, source: string) => Promise<({ success: true; script: { id: string; source: string }; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  createScript: (id: string, source: string) => Promise<({ success: true; script: { id: string; source: string }; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  deleteScript: (id: string) => Promise<({ success: true; id: string; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  renameScript: (id: string, newId: string) => Promise<({ success: true; id: string; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  createScriptFolder: (folder: string) => Promise<({ success: true; folder: string }) | IpcFailure>;
  renameScriptFolder: (folder: string, newFolder: string) => Promise<({ success: true; folder: string; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  deleteScriptFolder: (folder: string) => Promise<({ success: true; folder: string; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  /** What every script declares (props, signals, methods, graph nodes, resources) or why it does not load; read by a child Node 24. */
  getScriptMeta: () => Promise<({ success: true; scripts: { id: string; meta?: unknown; error?: string }[] }) | IpcFailure>;
  /** Opens the script's file in the author's own editor (desktop only: absent in the browser harness). */
  openScriptFile: ((id: string) => Promise<({ success: true }) | IpcFailure>) | undefined;
  getAutoloads: () => Promise<({ success: true; autoloads: unknown | null }) | IpcFailure>;
  saveAutoloads: (autoloads: unknown) => Promise<({ success: true; autoloads: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  getPacks: () => Promise<({ success: true; packs: unknown | null }) | IpcFailure>;
  savePacks: (packs: unknown) => Promise<({ success: true; packs: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  getResources: () => Promise<({ success: true; resources: Record<string, unknown>; warnings: { file: string; error: string }[] }) | IpcFailure>;
  saveResource: (id: string, file: unknown) => Promise<({ success: true; file: unknown; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  /** Every project/scenes/**.json: its id (the path without .json) and the raw file. */
  listScenes: () => Promise<({ success: true; scenes: { id: string; scene: unknown }[]; warnings: { file: string; error: string }[] }) | IpcFailure>;
  /** `quiet`: the editor keeps the undo step itself (the autosave of an open map or scene). */
  saveScene: (id: string, scene: unknown, quiet?: boolean) => Promise<({ success: true; id: string }) | IpcFailure>;
  deleteScene: (id: string) => Promise<({ success: true; id: string }) | IpcFailure>;
  renameScene: (from: string, to: string) => Promise<({ success: true; from: string; to: string }) | IpcFailure>;
  listShaders: () => Promise<({ success: true; shaders: { id: string; source: string }[] }) | IpcFailure>;
  saveShader: (id: string, source: string) => Promise<({ success: true; shader: { id: string; source: string }; assets?: { written: number; skipped?: string } }) | IpcFailure>;
  deleteShader: (id: string) => Promise<({ success: true; id: string }) | IpcFailure>;
  renameShader: (id: string, newId: string) => Promise<({ success: true; id: string }) | IpcFailure>;
  getCommonEvents: () => Promise<({ success: true; events: CommonEvent[]; warnings: { file: string; error: string }[] }) | IpcFailure>;
  saveCommonEvent: (event: CommonEvent) => Promise<({ success: true; event: CommonEvent }) | IpcFailure>;
  deleteCommonEvent: (id: string) => Promise<({ success: true }) | IpcFailure>;
  /** The undo history of the project's files (electron/ipc/journal.ts); missing in an older main process. */
  getHistory?: () => Promise<({ success: true; steps: { id: number; at: number; label: string; undone: boolean }[] }) | IpcFailure>;
  undoChange?: (id?: number) => Promise<({ success: true; step: { id: number; label: string }; paths: string[] }) | IpcFailure>;
  redoChange?: (id?: number) => Promise<({ success: true; step: { id: number; label: string }; paths: string[] }) | IpcFailure>;
  beginStep?: (label?: string) => Promise<{ success: boolean }>;
  endStep?: () => Promise<{ success: boolean }>;
  onProjectChange?: (callback: () => void) => () => void;
  onTogglePanel?: (callback: (panelId: string) => void) => () => void;
  onResetLayout?: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

export {};
