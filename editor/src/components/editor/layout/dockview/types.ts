export type PanelId =
  | 'maps'
  | 'layers'
  | 'canvas'
  | 'inspector'
  | 'images'
  | 'collision'
  | 'history'
  | 'tilesets'
  | 'preview'
  | 'activeSelection'
  | 'terrains'
  | 'patterns'
  | 'database';

export interface PanelInfo {
  id: PanelId;
  title: string;
  column: 'left' | 'center' | 'right';
  shortcut?: string;
  /** What has to be selected for it to show (the right column follows the selection); absent = it can always be there. */
  needs?: string;
}

export const ALL_PANELS: PanelInfo[] = [
  { id: 'maps', title: 'Scenes', column: 'left', shortcut: 'Alt+M' },
  { id: 'layers', title: 'Scene', column: 'left', shortcut: 'Alt+L' },
  { id: 'canvas', title: 'Canvas', column: 'center', shortcut: 'Alt+C' },
  { id: 'inspector', title: 'Properties', column: 'right' },
  { id: 'images', title: 'Graphics', column: 'right', needs: 'Select a Sprite' },
  { id: 'collision', title: 'Collision', column: 'right', needs: 'Select a StaticBody or an Area' },
  { id: 'tilesets', title: 'Tileset Browser', column: 'right', shortcut: 'Alt+T', needs: 'Select a TileMap and its Tiles tab' },
  { id: 'preview', title: 'Tileset', column: 'right', needs: 'Select a TileMap and its Tiles tab' },
  { id: 'activeSelection', title: 'Active Selection', column: 'right', needs: 'Select a TileMap and its Tiles tab' },
  { id: 'terrains', title: 'Terrains', column: 'right', needs: 'Select a TileMap and its Terrains tab' },
  { id: 'patterns', title: 'Patterns', column: 'right', needs: 'Select a TileMap and its Patterns tab' },
  // Opened on demand (menu / shortcut), not part of the default layout.
  { id: 'history', title: 'History', column: 'left', shortcut: 'Alt+H' },
  { id: 'database', title: 'Database', column: 'right', shortcut: 'Alt+D' },
];

/** Panels that exist in the default layout; the others are opened on demand. */
export const DEFAULT_PANEL_IDS: PanelId[] = ['maps', 'layers', 'canvas', 'tilesets', 'preview', 'activeSelection', 'terrains', 'patterns'];

export function getMapPanelId(folderPath: string | null, fileName: string): string {
  const folder = folderPath ? encodeURIComponent(folderPath) : '__root__';
  return `map:${folder}:${encodeURIComponent(fileName)}`;
}

export function isMapPanelId(id: string): boolean {
  return id.startsWith('map:');
}

export function parseMapPanelId(id: string): { folderPath: string | null; fileName: string } | null {
  if (!id.startsWith('map:')) return null;
  const rest = id.slice(4);
  const colonIndex = rest.indexOf(':');
  if (colonIndex === -1) return null;
  const folder = decodeURIComponent(rest.substring(0, colonIndex));
  const fileName = decodeURIComponent(rest.substring(colonIndex + 1));
  return {
    folderPath: folder === '__root__' ? null : folder,
    fileName,
  };
}

