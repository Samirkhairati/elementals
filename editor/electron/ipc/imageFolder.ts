import fs from 'fs';
import path from 'path';

/** The kinds of file a folder import takes: pictures, or sounds (AUDIO_EXTENSIONS of audioStore.ts). */
export const IMAGE_KINDS = ['png', 'gif'] as const;

export interface FolderImage<K extends string = 'png' | 'gif'> {
  sourcePath: string;
  /** Folder the file sits in, relative to the folder's parent and starting with the folder's own name (`Trees/oak`). */
  dir: string;
  /** File name without its extension. */
  defaultName: string;
  /** Which kind of file it is. */
  ext: K;
}

export interface FolderScan<K extends string = 'png' | 'gif'> {
  files: FolderImage<K>[];
  /** Files that were left out because they are of another kind. */
  skipped: number;
  /** Stopped early because the folder held more than `maxFiles` pictures or went deeper than `maxDepth`. */
  truncated: boolean;
}

export const MAX_FOLDER_IMAGES = 5000;
export const MAX_FOLDER_DEPTH = 12;

/**
 * Every file of the given kinds (PNG and GIF) below `root`, nested folders included, in a stable order (by name).
 * Hidden entries and symbolic links are ignored, so a scan can neither leave the folder nor loop.
 */
export function scanFolder<K extends string>(root: string, kinds: readonly K[], maxFiles = MAX_FOLDER_IMAGES, maxDepth = MAX_FOLDER_DEPTH): FolderScan<K> {
  const result: FolderScan<K> = { files: [], skipped: 0, truncated: false };
  const top = path.basename(root);
  const walk = (dir: string, relative: string, depth: number): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth >= maxDepth) result.truncated = true;
        else walk(full, `${relative}/${entry.name}`, depth + 1);
      } else if (entry.isFile()) {
        const ext = kinds.find((k) => entry.name.toLowerCase().endsWith(`.${k}`));
        if (!ext) result.skipped++;
        else if (result.files.length >= maxFiles) result.truncated = true;
        else result.files.push({ sourcePath: full, dir: relative, defaultName: path.parse(entry.name).name, ext });
      }
    }
  };
  walk(root, top, 0);
  return result;
}

export const scanImageFolder = (root: string, maxFiles?: number, maxDepth?: number): FolderScan => scanFolder(root, IMAGE_KINDS, maxFiles, maxDepth);
