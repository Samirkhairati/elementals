// The editor's end of the graph debugger (docs/phase5-plan.md E3, docs/game-runtime.md "Graph debugger"). The game sends
// snapshots of its event runs to a relay on its own dev server; the editor listens there (server-sent events at
// `<game>/__debug/stream`) and posts commands (`<game>/__debug/command`: breakpoints, continue, step). One connection serves
// the whole editor (`gameDebugStore`), opened when the first event editor shows and closed when the last one goes. Breakpoints
// are node ids, kept in localStorage (not in the map: they are a working aid, not data) and sent to the game on every change
// and on connecting. The pure parts (parsing, the per-graph view, toggling) are exported for tests.

import { useSyncExternalStore } from 'react'
import { gameBaseUrl } from './playGame'

export interface DebugRunOwner {
  map: string
  entity: string
  state?: number
}

export interface DebugSnapshot {
  type: 'state'
  runs: Array<{ run: number; owner?: DebugRunOwner; common: string | null; nodes: string[] }>
  recent: string[]
  paused: { run: number; node: string; owner?: DebugRunOwner; common: string | null } | null
  breakpoints: string[]
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function ownerOf(v: unknown): DebugRunOwner | undefined {
  if (!isRecord(v) || typeof v.map !== 'string' || typeof v.entity !== 'string') return undefined
  return { map: v.map, entity: v.entity, ...(typeof v.state === 'number' ? { state: v.state } : {}) }
}

/** A snapshot from the relay, cleaned; null for anything else (the game's hello, junk). */
export function parseSnapshot(data: unknown): DebugSnapshot | null {
  if (!isRecord(data) || data.type !== 'state') return null
  const runs = Array.isArray(data.runs)
    ? data.runs.filter(isRecord).map((r) => {
        const owner = ownerOf(r.owner)
        return { run: typeof r.run === 'number' ? r.run : 0, ...(owner ? { owner } : {}), common: typeof r.common === 'string' ? r.common : null, nodes: strings(r.nodes) }
      })
    : []
  let paused: DebugSnapshot['paused'] = null
  if (isRecord(data.paused) && typeof data.paused.node === 'string') {
    const owner = ownerOf(data.paused.owner)
    paused = { run: typeof data.paused.run === 'number' ? data.paused.run : 0, node: data.paused.node, ...(owner ? { owner } : {}), common: typeof data.paused.common === 'string' ? data.paused.common : null }
  }
  return { type: 'state', runs, recent: strings(data.recent), paused, breakpoints: strings(data.breakpoints) }
}

/** How long a node that ran stays marked, ms. */
export const RECENT_MS = 1200

/** What one graph shows: its nodes a run is on, the ones passed lately, and the one held at a breakpoint. Without `now` every
 *  node in `recentAt` counts as recent (the store drops old ones itself). */
export function viewForGraph(snapshot: DebugSnapshot | null, nodeIds: ReadonlySet<string>, recentAt: ReadonlyMap<string, number>, now = Infinity) {
  const running = new Set<string>()
  for (const r of snapshot?.runs ?? []) for (const n of r.nodes) if (nodeIds.has(n)) running.add(n)
  const recent = new Set<string>()
  for (const [n, at] of recentAt) if (nodeIds.has(n) && (now === Infinity || now - at < RECENT_MS)) recent.add(n)
  const paused = snapshot?.paused && nodeIds.has(snapshot.paused.node) ? snapshot.paused.node : null
  return { running, recent, paused }
}

/** Breakpoints after toggling `ids`: all set already -> removed, else all added. */
export function toggleBreakpoints(current: readonly string[], ids: readonly string[]): string[] {
  if (ids.length === 0) return [...current]
  const all = ids.every((id) => current.includes(id))
  return all ? current.filter((id) => !ids.includes(id)) : [...current, ...ids.filter((id) => !current.includes(id))]
}

const STORAGE_KEY = 'elementals.graphDebugger.breakpoints'

export function loadBreakpoints(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): string[] {
  try {
    return strings(JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]'))
  } catch {
    return []
  }
}

function saveBreakpoints(ids: readonly string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // Private mode or no storage: breakpoints last until the editor reloads.
  }
}

const RETRY_FIRST_MS = 2000
const RETRY_MAX_MS = 30000

export type DebugStatus = 'unavailable' | 'connecting' | 'connected'

export interface GameDebugState {
  status: DebugStatus
  /** The last snapshot from the game (null until one came). */
  snapshot: DebugSnapshot | null
  /** When each node last ran (ms, `Date.now`). */
  recentAt: ReadonlyMap<string, number>
  breakpoints: readonly string[]
}

type EventSourceLike = { onopen: (() => void) | null; onerror: (() => void) | null; onmessage: ((e: { data: string }) => void) | null; close: () => void; readyState: number }

export interface GameDebugStoreOptions {
  base?: () => string
  /** Makes the connection; default `new EventSource(url)` (none in tests or old browsers). */
  connect?: (url: string) => EventSourceLike | null
  post?: (url: string, body: unknown) => void
  now?: () => number
}

export class GameDebugStore {
  private state: GameDebugState
  private readonly listeners = new Set<() => void>()
  private source: EventSourceLike | null = null
  private fadeTimer: ReturnType<typeof setTimeout> | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private retryMs = RETRY_FIRST_MS
  private readonly options: Required<GameDebugStoreOptions>

  constructor(options: GameDebugStoreOptions = {}) {
    this.options = {
      base: options.base ?? (() => gameBaseUrl()),
      connect: options.connect ?? ((url) => (typeof EventSource === 'undefined' ? null : (new EventSource(url) as unknown as EventSourceLike))),
      post: options.post ?? ((url, body) => void fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {})),
      now: options.now ?? (() => Date.now()),
    }
    this.state = { status: 'unavailable', snapshot: null, recentAt: new Map(), breakpoints: loadBreakpoints() }
  }

  public getState = (): GameDebugState => this.state

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    if (this.listeners.size === 1) this.open()
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) this.close()
    }
  }

  public toggleBreakpoints(ids: readonly string[]): void {
    this.setBreakpoints(toggleBreakpoints(this.state.breakpoints, ids))
  }

  public setBreakpoints(ids: readonly string[]): void {
    saveBreakpoints(ids)
    this.set({ breakpoints: [...ids] })
    this.command({ type: 'breakpoints', ids: [...ids] })
  }

  public continue(): void {
    this.command({ type: 'continue' })
  }

  public step(): void {
    this.command({ type: 'step' })
  }

  /** Feeds one message from the relay (the connection does this; tests call it). */
  public receive(data: unknown): void {
    const snapshot = parseSnapshot(data)
    if (!snapshot) return
    const now = this.options.now()
    const recentAt = new Map([...this.state.recentAt].filter(([, at]) => now - at < RECENT_MS))
    for (const n of snapshot.recent) recentAt.set(n, now)
    this.set({ snapshot, recentAt, status: 'connected' })
    this.scheduleFade()
  }

  private command(body: unknown): void {
    if (this.state.status === 'unavailable') return
    this.options.post(`${this.options.base()}__debug/command`, body)
  }

  private open(): void {
    const source = this.options.connect(`${this.options.base()}__debug/stream`)
    if (!source) return
    this.source = source
    this.set({ status: 'connecting' })
    source.onopen = () => {
      this.retryMs = RETRY_FIRST_MS
      this.set({ status: 'connected' })
      this.command({ type: 'breakpoints', ids: [...this.state.breakpoints] })
    }
    // The game is out of reach: try again later, waiting longer each time (EventSource's own retry every few seconds fills the
    // console with errors while the game is not running).
    source.onerror = () => {
      source.close()
      if (this.source !== source) return
      this.source = null
      this.set({ status: 'connecting', snapshot: null })
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null
        if (this.listeners.size > 0) this.open()
      }, this.retryMs)
      this.retryMs = Math.min(RETRY_MAX_MS, this.retryMs * 2)
    }
    source.onmessage = (e) => {
      try {
        this.receive(JSON.parse(e.data))
      } catch {
        // Not JSON: ignore.
      }
    }
  }

  private close(): void {
    this.source?.close()
    this.source = null
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
    this.retryMs = RETRY_FIRST_MS
    if (this.fadeTimer) clearTimeout(this.fadeTimer)
    this.fadeTimer = null
    this.set({ status: 'unavailable', snapshot: null, recentAt: new Map() })
  }

  // Nodes stop being "recent" after a while even when no new snapshot comes.
  private scheduleFade(): void {
    if (this.fadeTimer || this.state.recentAt.size === 0) return
    this.fadeTimer = setTimeout(() => {
      this.fadeTimer = null
      const now = this.options.now()
      this.set({ recentAt: new Map([...this.state.recentAt].filter(([, at]) => now - at < RECENT_MS)) })
      this.scheduleFade()
    }, RECENT_MS)
  }

  private set(patch: Partial<GameDebugState>): void {
    this.state = { ...this.state, ...patch }
    for (const l of this.listeners) l()
  }
}

/** The one connection of this editor window. */
export const gameDebugStore = new GameDebugStore()

export function useGameDebug(store: GameDebugStore = gameDebugStore): GameDebugState {
  return useSyncExternalStore(store.subscribe, store.getState)
}
