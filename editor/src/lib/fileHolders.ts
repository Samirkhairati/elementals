// The common events and the game settings are held in the state of whichever views are open (each saves its own edits). Something
// that rewrites those files itself (a renamed sound) first has every holder write what it still has, then has them read again,
// so none of them writes the old content back later.

export type HeldFile = 'common-events' | 'game-settings'

export interface FileHolder {
  flush: () => Promise<void>
  reload: () => Promise<void>
}

const holders: Record<HeldFile, Set<FileHolder>> = { 'common-events': new Set(), 'game-settings': new Set() }

/** Registers a view's copy; call the result when the view goes. */
export function registerFileHolder(file: HeldFile, holder: FileHolder): () => void {
  holders[file].add(holder)
  return () => holders[file].delete(holder)
}

export async function flushHolders(file: HeldFile): Promise<void> {
  await Promise.all([...holders[file]].map((h) => h.flush()))
}

export async function reloadHolders(file: HeldFile): Promise<void> {
  await Promise.all([...holders[file]].map((h) => h.reload()))
}
