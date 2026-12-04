// Another view asks the Map Editor to open a scene or level (Map Groups' Open map). The editor listens for the `open-scene`
// window event while it is mounted; a request made before it ever was (the first visit) waits here until it mounts.

let pending: string | null = null

/** Opens the scene `id` in the Map Editor (now if it is mounted, else as soon as it is). Show the editor too. */
export function requestOpenScene(id: string): void {
  pending = id
  window.dispatchEvent(new CustomEvent('open-scene', { detail: { id } }))
}

/** The request not handled yet, and forgets it. */
export function takeOpenSceneRequest(): string | null {
  const id = pending
  pending = null
  return id
}
