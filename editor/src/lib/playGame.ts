// Play (docs/scripting-v2-plan.md S5): the top toolbar's Play button opens the game on what the editor shows: a scene on its play
// map (`?scene=<id>`, which the asset sync writes for every scene, shared/mapScene.ts `playMapOfScene`), a map on itself
// (`?map=<id>`, exported to the game first). The game runs on its own dev server (`npm run dev` starts both; its port comes in as
// VITE_GAME_PORT, else the one beside the editor's); Electron opens the page in the user's browser (electron/main.ts).

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}

/** What to play: a scene of the library or a game map. */
export type PlayTarget = { scene: string } | { map: string }

/** The game's address (the dev server beside the editor's). */
export function gameBaseUrl(port: string | undefined = env.VITE_GAME_PORT, editorPort: string | undefined = typeof window !== 'undefined' ? window.location.port : undefined): string {
  const fallback = editorPort && /^\d+$/.test(editorPort) ? String(Number(editorPort) + 1) : '5175'
  return `http://localhost:${port && /^\d+$/.test(port) ? port : fallback}/`
}

/** The game's address for a target. */
export function gameUrl(target: PlayTarget, base = gameBaseUrl()): string {
  const params = new URLSearchParams('scene' in target ? { scene: target.scene } : { map: target.map })
  return `${base}?${params.toString()}`
}
