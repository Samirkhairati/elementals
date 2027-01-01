// The dock panels the author closed: a saved layout without a panel gets the ones that came with a newer editor, but never one
// that was closed on purpose. Kept per browser.

const KEY = 'elementals.editor.closedPanels'

function read(): Set<string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

export const wasClosed = (id: string): boolean => read().has(id)

export function noteClosed(id: string, closed: boolean): void {
  const ids = read()
  if (ids.has(id) === closed) return
  if (closed) ids.add(id)
  else ids.delete(id)
  try {
    localStorage.setItem(KEY, JSON.stringify([...ids]))
  } catch {
    // storage blocked: the panel may come back after a reload
  }
}
