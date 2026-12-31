// Everything the event editor needs to know about the rest of the editor (switches, maps, sprites,
// entities ...), gathered into one plain object. The real editor builds it from the editor context;
// tests (and any other host) can provide their own through <EventEnvProvider>.

import type { FunctionParam } from '../../../../../shared/engine/common'
import type { PinType } from '../../../../../shared/engine/types'
import type { Dialogue, Speaker } from '../../../../../shared/text/dialogues'
import { useTexts } from '@/lib/textProject'
import { nodeVarsWithScripts } from '@/lib/scriptVars'
import { useSceneLibrary } from '@/lib/sceneLibrary'
import React, { createContext, useContext, useMemo } from 'react'
import type { CallableMethod, SpriteAssetInfo, SpriteKind, StageDef, SwitchDef, VariableDef } from '../../../../../shared/engine/types'
import type { MapData, TilesetData } from '@/types/editor'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'
import { knownSignals, signalAreasOf } from '../../../../../shared/engine/signals'
import { groupsInTree } from '@/lib/sceneOps'
import { terrainKindNames } from '../../../../../shared/terrain'
import { usePluginProject } from '@/plugins/pluginProject'
import { scriptIds as allScriptIds, useScriptProject } from '@/scripts/scriptProject'
import type { VarDecl } from '../../../../../shared/engine/variables'
import { walk } from '../../../../../shared/sceneTree'
import { mapSceneMapId } from '../../../../../shared/mapScene'
import { sceneAsMap } from '@/lib/sceneDocument'
import { useGameInputMap, useGamePlayerScene } from '@/lib/gameView'
import { playerComponentsOf } from '../../../../../shared/playerScene'

/** The values the tilesets' tiles (and their alternatives) give the `ground` custom data layer. */
function groundValues(tilesets: readonly TilesetData[] | undefined): string[] {
  const out = new Set<string>()
  for (const ts of tilesets ?? []) {
    for (const t of Object.values(ts.tiles ?? {})) {
      for (const d of [t.data, ...(t.alternatives ?? []).map((a) => a.data)]) if (typeof d?.ground === 'string' && d.ground) out.add(d.ground)
    }
  }
  return [...out]
}

export interface EventEnv {
  /** Editor id of the entity that owns the event ("this event"). */
  entityId: string
  switches: SwitchDef[]
  variables: VariableDef[]
  stages: StageDef[]
  /** Maps of the project; `id` is the file name without `.json`. The size is what a warp is checked against. */
  maps: { id: string; name: string; width?: number; height?: number }[]
  /** What the warp tile picker needs to draw a map; hosts without it (tests) show no preview. */
  mapPreview?: { getMap: (id: string) => MapData | undefined; tilesets: TilesetData[]; /** Sprites and pictures by `imagePickKey`, so placed pictures are drawn. */ spriteAssets?: Record<string, SpriteAssetInfo> }
  sprites: { id: string; name: string; kind: SpriteKind }[]
  /** The project's dialogues and speakers (Show Dialogue, who says a text); undefined = not known, nothing is flagged missing. */
  dialogues?: readonly Dialogue[]
  speakers?: readonly Speaker[]
  /** Common events of the project (`callCommonEvent` targets). */
  commonEvents?: { id: string; name: string; params?: FunctionParam[]; returns?: PinType }[]
  /** Signal names known on the active map (built-in, sent and heard); without it the pickers offer the built-in ones. */
  signals?: string[]
  /** Entities of the active map (the owner included; pickers leave it out). */
  /**
   * The map's entities; `components` = the kinds of components each has (a target picker may want only Cameras); `at` = its
   * tile ("(12, 5)"), which tells two of the same name apart in the pickers.
   */
  entities: { id: string; name: string; components?: readonly string[]; at?: string }[]
  /** The component kinds of the player (from Game Settings › Player scene); undefined = not known, the player is always offered. */
  playerComponents?: readonly string[]
  /** The actions of the Input Map (Game Settings › Controls), for On Input; undefined = not known, nothing is flagged. */
  inputActions?: readonly string[]
  /** Variables declared on the nodes of the active map, by entity id (Node scope). */
  nodeVars?: Record<string, VarDecl[]>
  /** The project's scenes (Spawn Scene); undefined = not known (nothing is flagged missing). */
  scenes?: { id: string; name: string }[]
  /** Declares a variable on a node of the map (a self switch named in the event editor shows in its Variables card). */
  declareNodeVar?: (nodeId: string, decl: VarDecl) => void
  /** Variables the active map declares (Map scope). */
  mapVars?: VarDecl[]
  /** Areas that send their own body signals (a Node's several Areas, or one of tiles / shapes), by node id. */
  signalAreas?: { id: string; name: string; entityId: string }[]
  /** The owner's Areas that have their own id (a Node with several); an event node's `area` picks one of them. */
  areas?: { id: string; name: string }[]
  /** Whether the owner has an Area at all (event nodes about places need one); undefined = not checked. */
  hasArea?: boolean
  /** Whether the owner has a Sight (On Spotted warns without one). */
  hasSight?: boolean
  /** Groups used on the active map (offered by the group pickers). */
  groups?: string[]
  /** The terrain kinds the map's Terrain node names (On Terrain). */
  terrainKinds?: string[]
  /** Gives the owner an Area (the shape of its StaticBody, or one tile): the "needs an Area" fix. */
  addArea?: () => void
  /** Creates a global switch / variable and returns its id ('' when the database is not loaded yet). */
  addSwitch: (name: string) => string
  addVariable: (name: string) => string
  /** Creates a global stage (with two default values) and returns its id. */
  addStage: (name: string) => string
  getSpriteAsset: (id: string) => SpriteAssetInfo | undefined
  /** Animations of a sprite (character) with whether they repeat; undefined when the sprite is unknown or the host has none. */
  characterClips?: (id: string) => { id: string; loop: boolean }[] | undefined
  /** Sprite of each entity of the active map by editor id (the owner included). */
  entityCharacters?: Record<string, string>
  /** Editor-wide undo/redo (the dialog is modal, so it offers its own buttons). */
  undo?: () => void
  redo?: () => void
  canUndo?: boolean
  canRedo?: boolean
  /** Entity name for the dialog title. */
  entityName?: string
  /**
   * The project's plugins: which are on and the records of their collections (`<pluginId>.<collectionId>`). Without it
   * (tests, hosts that have none) every installed plugin is offered and plugin references are not checked.
   */
  plugins?: { enabled: readonly string[]; records: Record<string, readonly { id: string; name: string }[]> }
  /** Ids of the project's scripts: a script graph node or condition of a script that is gone is reported (`missing-script`). Without it nothing about scripts is checked. */
  scriptIds?: readonly string[]
  /** The script of each entity's Script component by editor id (Call Script offers that script's methods). */
  entityScripts?: Record<string, string>
  /** The methods of each script whose details are known, and the autoloads: Call Script's method and values are checked against them. */
  scriptCalls?: { methods: Record<string, readonly CallableMethod[]>; autoloads: readonly { name: string; script: string }[] }
}

const EventEnvContext = createContext<EventEnv | null>(null)

export function EventEnvProvider({ value, children }: { value: EventEnv; children: React.ReactNode }) {
  return <EventEnvContext.Provider value={value}>{children}</EventEnvContext.Provider>
}

export function useEventEnv(): EventEnv {
  const env = useContext(EventEnvContext)
  if (!env) throw new Error('useEventEnv must be used inside an EventEnvProvider')
  return env
}

/** The tile of an anchor (bottom-centre of its tile, map pixels) as "(col, row)". */
export function tileText(x: number, y: number): string {
  return `(${Math.floor(x / 32)}, ${Math.ceil(y / 32) - 1})`
}

/**
 * A node's name in a plain list: its name, with its tile when another node of the list has the same name (two "Sign"s);
 * nameless ones show their id.
 */
export function entityLabel(e: { id: string; name: string; at?: string }, all: readonly { id: string; name: string }[]): string {
  const name = e.name || e.id
  const twin = all.some((o) => o.id !== e.id && (o.name || o.id) === name)
  return twin ? `${name} ${e.at ?? `· ${e.id}`}` : name
}

/** Map id = file name without its extension (what `warp.map` stores). */
export function mapIdOf(fileName: string): string {
  return fileName.replace(/\.json$/i, '')
}

const selectEnvInputs = (c: EditorContextValue) => ({
  switches: c.switches,
  variables: c.variables,
  stages: c.stages,
  maps: c.maps,
  tilesets: c.tilesets,
  spriteAssets: c.spriteAssets,
  entities: c.entities,
  nodes: c.activeMap?.nodes,
  mapVars: c.activeMap?.vars,
  addAreaOf: c.addAreaOf,
  editNode: c.editNode,
  commonEvents: c.commonEvents,
  spriteList: c.spriteList,
  getSpriteAsset: c.getSpriteAsset,
  getCharacter: c.getCharacter,
  addSwitch: c.addSwitch,
  addVariable: c.addVariable,
  addStage: c.addStage,
  handleUndo: c.handleUndo,
  handleRedo: c.handleRedo,
  historyIndex: c.historyIndex,
  historyLength: c.historyLength,
})

/**
 * Provides an EventEnv built from the editor context to its children. Falls back to an env supplied by a
 * parent <EventEnvProvider> (tests) so the editor can be rendered without the whole editor around it.
 */
export function EditorEventEnvProvider({ entityId, children }: { entityId: string; children: React.ReactNode }) {
  const injected = useContext(EventEnvContext)
  if (injected) return <>{children}</>
  return <ContextBackedEnv entityId={entityId}>{children}</ContextBackedEnv>
}

function ContextBackedEnv({ entityId, children }: { entityId: string; children: React.ReactNode }) {
  const c = useEditorSelector(selectEnvInputs)
  const { project, records } = usePluginProject()
  const scripts = useScriptProject()
  const sceneLibrary = useSceneLibrary()
  const texts = useTexts()
  const playerSceneId = useGamePlayerScene()
  const inputMap = useGameInputMap()
  const inputActions = useMemo(() => inputMap?.map((a) => a.name), [inputMap])
  // What the player is made of (a scene of the library; '' = the built-in player, which has no Camera).
  const playerComponents = useMemo(
    () => (playerSceneId === '' ? [] : sceneLibrary.loaded ? playerComponentsOf(sceneLibrary.entries.find((e) => e.id === playerSceneId)?.file) : undefined),
    [playerSceneId, sceneLibrary.loaded, sceneLibrary.entries],
  )
  const sceneList = useMemo(() => (sceneLibrary.loaded ? sceneLibrary.entries.map((e) => ({ id: e.id, name: e.name })) : undefined), [sceneLibrary.loaded, sceneLibrary.entries])
  // Map scenes are game maps too (shared/mapScene.ts): a warp can go to one.
  const mapScenes = useMemo(
    () => sceneLibrary.entries.flatMap((e) => (e.source === 'file' && e.file.level ? [{ id: mapSceneMapId(e.id), name: e.name, sceneId: e.id, file: e.file }] : [])),
    [sceneLibrary.entries],
  )
  const scriptIds = useMemo(() => (scripts.metaLoaded ? allScriptIds(scripts) : undefined), [scripts])
  const scriptCalls = useMemo<EventEnv['scriptCalls']>(() => {
    if (!scripts.metaLoaded) return undefined
    const methods: Record<string, readonly CallableMethod[]> = {}
    for (const [id, info] of Object.entries(scripts.info)) if (info?.meta) methods[id] = info.meta.methods
    return { methods, autoloads: scripts.autoloads }
  }, [scripts.metaLoaded, scripts.info, scripts.autoloads])
  // The signals the map's scripts declare (On Signal offers them too).
  const scriptSignalNames = useMemo(
    () => c.entities.flatMap((e) => (typeof e.components.Script?.script === 'string' ? (scripts.info[e.components.Script.script as string]?.meta?.signals ?? []) : [])),
    [c.entities, scripts.info],
  )
  const env = useMemo<EventEnv>(() => {
    const owner = c.entities.find((e) => e.id === entityId)
    return {
      entityId,
      entityName: c.entities.find((e) => e.id === entityId)?.name,
      switches: c.switches,
      variables: c.variables,
      stages: c.stages,
      maps: [
        ...c.maps.map((m) => ({ id: mapIdOf(m.fileName), name: m.name || mapIdOf(m.fileName), width: m.width, height: m.height })),
        ...mapScenes.filter((s) => !c.maps.some((m) => mapIdOf(m.fileName) === s.id)).map((s) => ({ id: s.id, name: `${s.name} (map scene)`, width: s.file.level?.width, height: s.file.level?.height })),
      ],
      mapPreview: {
        getMap: (id) => {
          const map = c.maps.find((m) => mapIdOf(m.fileName) === id)
          if (map) return map
          const scene = mapScenes.find((s) => s.id === id)
          return scene ? sceneAsMap(scene.sceneId, scene.file) : undefined
        },
        tilesets: c.tilesets,
        spriteAssets: c.spriteAssets,
      },
      sprites: c.spriteList.map((s) => ({ id: s.id, name: s.meta.name || s.id, kind: s.meta.kind })),
      entities: c.entities.map((e) => ({ id: e.id, name: e.name, components: Object.keys(e.components), at: tileText(e.x, e.y) })),
      ...(playerComponents ? { playerComponents } : {}),
      ...(inputActions ? { inputActions } : {}),
      signalAreas: c.entities.flatMap((e) => signalAreasOf(e.components).map((a) => ({ ...a, entityId: e.id }))),
      signals: [...new Set([...knownSignals(c.entities), ...scriptSignalNames])],
      areas: owner ? signalAreasOf(owner.components) : [],
      hasArea: owner ? !!owner.components.Area : undefined,
      hasSight: owner ? !!owner.components.Sight : undefined,
      groups: c.nodes ? groupsInTree(c.nodes) : [],
      // The old Terrain node's kinds and the tiles' `ground` custom data (docs/tilesets.md).
      terrainKinds: [...new Set([...(c.nodes ? terrainKindNames(c.nodes) : []), ...groundValues(c.tilesets)])].sort((a, b) => a.localeCompare(b)),
      nodeVars: nodeVarsWithScripts(
        Object.fromEntries(walk(c.nodes ?? []).flatMap(({ node }) => (node.type === 'entity' && node.vars?.length ? [[node.id, node.vars]] : []))),
        c.entities,
        scripts.info,
      ),
      mapVars: c.mapVars,
      declareNodeVar: (nodeId, decl) => {
        const node = walk(c.nodes ?? []).find(({ node }) => node.id === nodeId)?.node
        if (!node || node.type !== 'entity' || node.vars?.some((d) => d.name === decl.name)) return
        c.editNode(nodeId, { vars: [...(node.vars ?? []), decl] })
      },
      addArea: () => c.addAreaOf(entityId),
      commonEvents: (c.commonEvents ?? []).map((e) => ({ id: e.id, name: e.name, ...(e.params ? { params: e.params } : {}), ...(e.returns ? { returns: e.returns } : {}) })),
      scenes: sceneList,
      ...(texts.loaded ? { dialogues: texts.dialogues, speakers: texts.speakers } : {}),
      addSwitch: (name) => c.addSwitch(name),
      addVariable: (name) => c.addVariable(name),
      addStage: (name) => c.addStage(name),
      getSpriteAsset: (id) => c.getSpriteAsset(id),
      characterClips: (id) => {
        const def = c.getCharacter(id)?.def
        return def ? Object.entries(def.clips).map(([clip, d]) => ({ id: clip, loop: d.loop })) : undefined
      },
      entityCharacters: Object.fromEntries(c.entities.flatMap((e) => (typeof e.components.Sprite?.asset === 'string' && e.components.Sprite.asset ? [[e.id, e.components.Sprite.asset as string]] : []))),
      undo: c.handleUndo,
      redo: c.handleRedo,
      canUndo: c.historyIndex > 0,
      canRedo: c.historyIndex < c.historyLength - 1,
      plugins: { enabled: project.enabled, records },
      scriptIds,
      scriptCalls,
      entityScripts: Object.fromEntries(c.entities.flatMap((e) => (typeof e.components.Script?.script === 'string' && e.components.Script.script ? [[e.id, e.components.Script.script as string]] : []))),
    }
  }, [entityId, c, project.enabled, records, scriptIds, scriptCalls, scriptSignalNames, scripts.info, sceneList, mapScenes, playerComponents, inputActions, texts.loaded, texts.dialogues, texts.speakers])
  return <EventEnvContext.Provider value={env}>{children}</EventEnvContext.Provider>
}
