import { Scene } from "phaser";
import { anchorToTile, commandsToGraph, createCommand, isRecord, normalizeVarDecls, tileToAnchor, type EngineEntity } from "@shared/engine/index.ts";
import { GAME_CONSTANTS } from "@/constants/game";
import { settingsStore } from "@/core/SettingsStore";
import { gameState } from "@/core/GameState";
import { bootParams } from "@/core/bootParams";
import { GraphDebugger } from "@/events/debugger";
import { linkDebugger, type HotChannel } from "@/events/debugLink";
import { MapSystem } from "@/world/MapSystem";
import { ImageLayerRenderer } from "@/world/imageLayers";
import { ConnectedMaps, type Crossing } from "@/world/connectedMaps";
import { AttachedImagesSystem } from "@/world/attachedImages";
import { ParentFollowSystem } from "@/ecs/systems/ParentFollowSystem";
import { followLerp, snapToScreenPixel } from "@/world/cameraFollow";
import { CameraController, cameraWorldOf, type CameraFrame } from "@/world/CameraController";
import { cameraBounds, cameraLimits } from "@shared/engine/camera.ts";
import type { CameraProps } from "@shared/engine/types.ts";
import { MapLighting } from "@/lighting/MapLighting";
import { Scatter, type MapScatter } from "@/scatter/Scatter";
import { sunState } from "@/lighting/sunState";
import { GameAudio, savedVolumes, setVolume, type UiCue } from "@/audio";
import { readAudioManifest } from "@shared/audio.ts";
import { InputManager } from "@/components/InputManager";
import { MAPS } from "@/constants/assets";
import { playStartOf, startMapKey } from "@/world/startMap";
import { resolveMapKey } from "@/data/mapIds";
import { EventBus, Events } from "@/utils/EventBus";
import { Direction } from "@/utils/Direction";
import { gameData } from "@/data/gameData";
import { spriteRegistry } from "@/data/spriteRegistry";
import { CharacterLoader } from "@/sprites/characterLoader";
import { phaserLoaderPort } from "@/sprites/phaserLoaderPort";
import { charactersForMap } from "@/sprites/preloadSets";
import {
  World,
  SpatialSystem,
  InputSystem,
  MovementSystem,
  AIWanderSystem,
  AIPathSystem,
  EmoteSystem,
  PlatformSystem,
  RouteSystem,
  AnimationSystem,
  RenderBridgeSystem,
  spriteBox,
  hydrateMapEntities,
  spawnPlayer,
  type Entity,
  type SpawnAt,
} from "@/ecs";
import { legacyInteractableEntities } from "@/ecs/legacyInteractables";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { EmoteBubbles } from "@/components/EmoteBubbles";
import { AnimatorComponent } from "@/ecs/components/AnimatorComponent";
import { ColliderComponent } from "@/ecs/components/ColliderComponent";
import { AreaComponent } from "@/ecs/components/AreaComponent";
import { EventComponent } from "@/ecs/components/EventComponent";
import { debugAvailable, debugView, type DebugView } from "@/core/debugView";
import { applyFrameRateLimit, type LimitableLoop } from "@/core/frameRate";
import { debugPage, mapsPage, savePage, settingsPage } from "@/menu/pages";
import { gameMenu } from "@/menu/registry";
import { gameTexts } from "@/text/GameTexts";
import { uiTheme } from "@/ui/theme";
import { pickLanguage } from "@/text/language";
import { mapTitle, readMapProps } from "@/world/mapProps";
import { dashes, entityColliderView, mapColliderView, rectCorners, type ColliderKind, type ColliderView } from "@/world/colliderView";
import { ToolView } from "@/world/toolView";
import { shadowPicturesOf } from "@/world/stillMap";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { HopComponent } from "@/ecs/components/HopComponent";
import { BridgeComponent, LevelComponent } from "@/ecs/components/BridgeComponent";
import { BridgeSystem } from "@/ecs/systems/BridgeSystem";
import { standsIn } from "@shared/engine/traversal.ts";
import { bridgeOf, decksOf, depthUnderBridges } from "@/ecs/bridges";
import { layBridges } from "@/world/bridgeDecks";
import { FreeMovementComponent } from "@/ecs/components/FreeMovementComponent";
import { setEntityFacing } from "@/sprites/spriteState";
import { EventRuntime } from "@/events/EventRuntime";
import { TriggerSystem } from "@/events/TriggerSystem";
import { BusEventUI } from "@/events/BusEventUI";
import { openScriptMenu } from "@/ui/scriptMenu";
import { screenFx } from "@/ui/screenFx";
import { CameraEffects } from "@/events/CameraEffects";
import type { MapService, SaveService, WarpRequest } from "@/events/types";
import { LookRuntime } from "@/look/LookRuntime";
import { lookState } from "@/look/lookState";
import { CLOCK_PROFILE } from "@shared/timeProfiles.ts";
import { mapLook, readLooksFile, startProfile, tileLayerLooks } from "@/look/readLooks";
import { loadedShaders } from "@/look/shaderManifest";
import { MANIFEST_KEYS } from "@/data/gameData";
import { INSTALLED_PLUGINS } from "@shared/plugins/index.ts";
import { GAME_PLUGINS, PluginHost, eventBusPort, phaserScenes } from "@/plugins";
import { ScriptHost, readAutoloads, readResourceIndex, readResourceRecords } from "@/scripting";
import { readGamePacks } from "@shared/script/packs.ts";
import { projectRegistry } from "@/scripting/projectScripts";
import { resourceKey, sceneKey } from "@/data/gameData";
import { SceneSpawner, readSceneFile } from "@/world/sceneSpawner";
import { pickedPlayerScene, playerSceneCharacters } from "@/world/playerScene";
import { GameSaves, type SavedPlayer } from "@/core/saveGame";
import { getEntityFacing } from "@/sprites/spriteState";

const FADE_MS = 250;
/** How long the light and the look of a connected map take to come in once the player is on it. */
const CROSS_FADE_MS = 1500;

/** Handle exposed on `window.__game` (dev server or `?debug=1`) for console experiments and browser tests. */
export interface GameDebugHandle {
  scene: Game;
  world: World;
  runtime: EventRuntime;
  triggers: TriggerSystem;
  plugins: PluginHost;
  scripts: ScriptHost;
  /** The graph debugger: breakpoints by node id, continue / step, snapshots. */
  debugger: GraphDebugger;
  /** The game's sound (null without Web Audio). */
  audio: GameAudio | null;
  /** What debug mode draws on top: `debug.colliders = true` shows the collider view (also F2). */
  debug: DebugView;
  spawn(defs: unknown[]): Entity[];
  switchMap(mapId: string, spawn?: SpawnAt): void;
  saves: GameSaves;
}

/** Where a warp request puts the player: its tile, plus the exact pixel for a free warp. */
function spawnAt(request: WarpRequest): SpawnAt {
  if (!request.free) return { col: request.x, row: request.y, facing: request.facing };
  return { ...anchorToTile(request.x, request.y), anchor: { x: request.x, y: request.y }, facing: request.facing };
}

export class Game extends Scene {
  private mapSystem!: MapSystem;
  private imageLayers!: ImageLayerRenderer;
  /** What grows on the map and the ones around it, and the current map's part of it. */
  private scatter!: Scatter;
  private plants: MapScatter | null = null;
  /** The maps of the current map's group that touch it, drawn past its edges; walking onto one crosses into it. */
  private connected!: ConnectedMaps;
  /** A crossing into a connected map is under way (see crossInto). */
  private crossing = false;
  /** The runtime's `revision` the maps around were last drawn for. */
  private shownRevision = 0;
  private inputManager!: InputManager;
  private world!: World;
  private spatialSystem!: SpatialSystem;
  private inputSystem!: InputSystem;
  private movementSystem!: MovementSystem;
  private aiWanderSystem!: AIWanderSystem;
  private routeSystem!: RouteSystem;
  private animationSystem!: AnimationSystem;
  private renderBridgeSystem!: RenderBridgeSystem;
  private triggerSystem!: TriggerSystem;
  private runtime!: EventRuntime;
  private readonly graphDebugger = new GraphDebugger();
  private cameraEffects!: CameraEffects;
  private playerEntity?: Entity;
  /** The player scene last said to be missing (said once). */
  private missingPlayerScene = "";
  /** What the camera looks at and how (the map's Camera, else the player; camera commands and `game.camera` move it). */
  private cameraControl!: CameraController;
  /** The point the Phaser camera follows (the controller's look, set every frame). */
  private readonly followPoint = { x: 0, y: 0 };
  private hasFollowPoint = false;
  /** The zoom that fits the view into the window (the controller's zoom multiplies it). */
  private baseZoom = 1;
  /** The middle of the view when the running glide started (see updateCameraLag). */
  private panStart: { x: number; y: number } | null = null;
  /** The zoom and limits the camera's bounds were last made for (see applyCameraView). */
  private appliedView: { zoom: number; limits: CameraProps | null | undefined; map: string } = { zoom: Number.NaN, limits: undefined, map: "" };
  /** The eased camera position before it is put on the screen-pixel grid (see updateCameraLag). */
  private smoothScroll = { x: 0, y: 0 };
  private currentMapKey = "";
  private characters!: CharacterLoader;
  /** What the debug mode draws, out of reach of the map's light and looks. */
  private tools!: ToolView;
  private debugGraphics?: Phaser.GameObjects.Graphics;
  /** Takes down what `create` hooked up outside the scene (menu pages, listeners). */
  private readonly disposers: Array<() => void> = [];
  /** The menu is taking the player to another map (see travelTo). */
  private travelling = false;
  /** The collider view (debug, F2): made the first time it is switched on. */
  private colliderGraphics?: Phaser.GameObjects.Graphics;
  /** The map's walls for the collider view, made once per map. */
  private mapColliders?: { map: string; view: ColliderView };
  /** Colour grading, masks and shaders of the map, its layers and pictures (null with `?look=off`). */
  private looks: LookRuntime | null = null;
  /** Shadows, lamps and god rays (lighting/). */
  private lighting: MapLighting | null = null;
  /** Music, ambience and every sound (audio/); null where the browser has no Web Audio. */
  private audio: GameAudio | null = null;
  /** The project's enabled plugins (game/src/plugins): their commands, conditions, systems and hooks. */
  private gamePlugins!: PluginHost;
  /** The project's scripts (game/src/scripting): one instance per node with a Script, and the autoloads. */
  private scripts!: ScriptHost;
  /** Saved games (core/saveGame.ts): Save Game / Load Game and the scripts' `game.save` / `game.load`. */
  private saves!: GameSaves;

  constructor() {
    super("Game");
  }

  create() {
    this.mapSystem = new MapSystem(this);
    this.tools = new ToolView(this, GAME_CONSTANTS.TILE_SIZE);
    this.imageLayers = new ImageLayerRenderer(this, spriteRegistry);
    this.scatter = new Scatter(this);
    this.connected = new ConnectedMaps(this, {
      scatter: this.scatter,
      tilesets: this.mapSystem.tilesets,
      sprites: spriteRegistry,
      pictures: this.imageLayers,
      states: (key, raw, world) => {
        this.declareVars(key, raw);
        return this.runtime.statesOf(world, key);
      },
    });
    this.connected.setGroups(this.cache.json.get(MANIFEST_KEYS.mapGroups));
    this.inputManager = new InputManager(this);
    this.cameraEffects = new CameraEffects(this);

    // Initialize ECS World and Systems
    this.world = new World();
    this.spatialSystem = new SpatialSystem(this.mapSystem.collisions);
    this.inputSystem = new InputSystem();
    this.movementSystem = new MovementSystem(this.spatialSystem);
    this.aiWanderSystem = new AIWanderSystem(this.spatialSystem);
    this.routeSystem = new RouteSystem();
    this.animationSystem = new AnimationSystem();
    this.renderBridgeSystem = new RenderBridgeSystem(this, this.imageLayers.ySort);
    this.characters = new CharacterLoader(spriteRegistry, phaserLoaderPort(this));

    // The time profile: the clock's, or the one asked for (`?look=`), for the light too; and the pipelines that grade the map
    const looksFile = readLooksFile(this.cache.json.get(MANIFEST_KEYS.looks));
    const looksOff = bootParams.look === "off" && !looksFile.profiles.some((p) => p.id === "off");
    const wanted = looksOff ? null : bootParams.look;
    lookState.reset(startProfile(looksFile, wanted));
    lookState.schedule(looksFile.profiles);
    if (wanted && lookState.profile === wanted) void lookState.setProfile(wanted);
    if (!looksOff) {
      this.looks = new LookRuntime(this, loadedShaders(this.cache.json.get(MANIFEST_KEYS.shaders), (key) => this.cache.text.get(key)));
    }

    // The light of the map, at the settings' hour until a script (the clock) moves the sun
    sunState.hour = settingsStore.sun.startHour;
    lookState.setHour(sunState.clock);
    this.lighting = new MapLighting(this, {
      pictures: () => shadowPicturesOf(this.imageLayers),
      spriteOf: (entity) => this.renderBridgeSystem.getSprite(entity),
    });

    this.audio = this.makeAudio();

    // Event runtime: state/states/interpreters + the system that decides when they start
    const maps: MapService = {
      hasMap: (id) => this.mapKeyFor(id) !== undefined,
      warp: (request) => this.warpPlayer(request),
      tileData: (col, row, name) => this.mapSystem.tileData(col, row, name),
    };
    this.runtime = new EventRuntime({
      world: this.world,
      sprites: spriteRegistry,
      ui: new BusEventUI(this.cameraEffects, screenFx, openScriptMenu),
      maps,
      database: gameData.database,
      commonEvent: (id) => gameData.common.get(id),
      ensureCharacter: (id) => void this.characters.ensure([id]),
    });
    this.runtime.ops.setStepQuery(this.spatialSystem);
    this.cameraControl = new CameraController(cameraWorldOf(this.world, () => this.playerEntity));
    this.runtime.camera = this.cameraControl;
    this.runtime.audio = this.audio;
    // Scenes at runtime (Spawn Scene, game.spawn): a copy of what data/scenes/<id>.json lists, its characters loaded first.
    this.runtime.scenes = new SceneSpawner({
      world: this.world,
      scene: (id) => readSceneFile(this.cache.json.get(sceneKey(id)))?.entities,
      hydrate: (defs) => hydrateMapEntities(this.world, defs).entities,
      ensureCharacters: (ids) => this.characters.ensure(ids),
      placed: (defs) => {
        for (const def of defs) this.runtime.flags.declare(this.currentMapKey, def.id, normalizeVarDecls((def as { vars?: unknown }).vars));
        this.runtime.markDirty();
      },
      editorIdOf: (entity) => this.runtime.editorIdOf(entity),
      warn: (m) => console.warn(m),
    });
    // The graph debugger (events/debugger.ts): on the dev server it talks to the editor; with ?debug=1 the console drives it.
    if (import.meta.env.DEV || bootParams.debug) {
      this.runtime.debugger = this.graphDebugger;
      linkDebugger(this.graphDebugger, import.meta.hot as HotChannel | undefined);
    }
    this.triggerSystem = new TriggerSystem(this.runtime);
    // `playerNear` with a line of sight: a tile hides the player when something solid stands on its centre.
    this.triggerSystem.setSightBlocker((col, row, ignore) => !this.spatialSystem.isWalkable((col + 0.5) * GAME_CONSTANTS.TILE_SIZE, (row + 0.5) * GAME_CONSTANTS.TILE_SIZE, ignore));
    this.triggerSystem.setSightWalls((x, y) => this.spatialSystem.isWall(x, y));
    this.triggerSystem.setTerrain((col, row) => this.mapSystem.terrain.kindAt(col, row));
    this.triggerSystem.attach();
    // Climbable walls: the player's need a switch, or the action key.
    this.triggerSystem.onUnusedAction = (world, player) => void this.movementSystem.climbByAction(world, player);
    this.movementSystem.climbRules = {
      allowed: ({ needs }) => needs === "" || this.runtime.flags.getSwitch(needs),
      refused: (wall, player, { otherwise }) => {
        if (otherwise.trim() !== "") void this.runtime.runGraph(commandsToGraph([createCommand("showText", { text: otherwise })]), wall, { other: player, blocking: true });
      },
    };

    this.world.addSystem(this.spatialSystem);
    this.world.addSystem(this.inputSystem);
    this.world.addSystem(this.aiWanderSystem);
    this.world.addSystem(new AIPathSystem(this.spatialSystem));
    this.world.addSystem(this.routeSystem);
    this.world.addSystem(this.movementSystem);
    // Platforms carry who stands on them (after movement, before entities inside entities follow theirs).
    this.world.addSystem(new PlatformSystem());
    // Entities and pictures inside an entity travel with it (moved after movement, drawn after the bridge).
    this.world.addSystem(new ParentFollowSystem());
    // Who is on which bridge, once everyone has moved.
    this.world.addSystem(new BridgeSystem());
    this.world.addSystem(this.triggerSystem);
    this.world.addSystem(this.animationSystem);
    this.world.addSystem(this.renderBridgeSystem);
    this.world.addSystem(
      new EmoteSystem(
        new EmoteBubbles(this, (e) => this.renderBridgeSystem.getSprite(e), (e) => {
          const t = this.world.getComponent(e, TransformComponent);
          return t ? { x: t.x, y: t.y } : undefined;
        }),
      ),
    );
    this.world.addSystem(new AttachedImagesSystem({ items: () => this.imageLayers.items, spriteDepth: (e) => this.renderBridgeSystem.getSprite(e)?.depth, sortDepth: (d, y, box) => this.imageLayers.ySort.entityDepth(d, y, box), underBridges: (e, depth) => this.underBridges(e, depth) }));

    // Plugins: after the engine's systems and before the first map, so their handlers and systems see it load.
    this.gamePlugins = new PluginHost({ manifests: INSTALLED_PLUGINS, plugins: GAME_PLUGINS, bundle: this.cache.json.get(MANIFEST_KEYS.plugins), texts: gameTexts });
    this.gamePlugins.activate({ world: this.world, runtime: this.runtime, scenes: phaserScenes(this), bus: eventBusPort, triggers: this.triggerSystem, spatial: this.spatialSystem, graphics: () => this.add.graphics(), menu: gameMenu });

    // Scripts: after the plugins, before the first map, so the autoloads exist and the scripts of the map start with it.
    this.spatialSystem.setTerrain((col, row) => this.mapSystem.terrain.kindAt(col, row));
    const savesPort: SaveService = {
      save: (slot) => this.saves.save(slot),
      load: (slot) => this.saves.load(slot),
      exists: (slot) => this.saves.exists(slot),
    };
    const resources = new Map(readResourceIndex(this.cache.json.get(MANIFEST_KEYS.resources)).map((id) => [id, readResourceRecords(this.cache.json.get(resourceKey(id)))] as const));
    this.scripts = new ScriptHost({
      world: this.world,
      runtime: this.runtime,
      registry: projectRegistry,
      triggers: this.triggerSystem,
      terrainAt: (col, row) => this.mapSystem.terrain.kindAt(col, row),
      tileData: (col, row, name) => this.mapSystem.tileData(col, row, name),
      resources,
      autoloads: readAutoloads(this.cache.json.get(MANIFEST_KEYS.autoloads)),
      packs: readGamePacks(this.cache.json.get(MANIFEST_KEYS.packs)),
      saves: savesPort,
      plugins: this.gamePlugins,
    });
    this.gamePlugins.connectScripts(this.scripts);
    this.saves = new GameSaves({
      map: () => this.currentMapKey,
      player: () => {
        const player = this.playerEntity;
        const t = player === undefined ? undefined : this.world.getComponent(player, TransformComponent);
        // In the air over a ledge: where it lands.
        const hop = player === undefined ? undefined : this.world.getComponent(player, HopComponent);
        const on = player === undefined || hop ? null : bridgeOf(this.world, player);
        const level = on === null ? 0 : (this.world.getComponent(on, BridgeComponent)?.props.level ?? 0);
        const onBridges = this.world.query(BridgeComponent).length > 0;
        return player === undefined || !t ? null : { x: hop?.toX ?? t.x, y: hop?.toY ?? t.y, facing: getEntityFacing(this.world, player) ?? "down", ...(onBridges ? { level } : {}) };
      },
      flags: { toJSON: () => this.runtime.flags.toJSON(), reset: () => this.runtime.flags.reset(), load: (snap) => this.runtime.flags.load(snap) },
      inventory: this.runtime.inventory,
      appearance: this.runtime.appearance,
      plugins: this.gamePlugins,
      scripts: this.scripts,
      resolveMap: (id) => this.mapKeyFor(id),
      enterMap: (mapKey, at) => this.enterSavedMap(mapKey, at),
    });
    this.runtime.saves = savesPort;
    this.scripts.activate();
    this.world.addSystem(this.scripts.system);

    // Wire up events
    this.travelTo = this.travelTo.bind(this);
    this.handleResize = this.handleResize.bind(this);

    EventBus.on(Events.MAP_SWITCH_REQUEST, this.travelTo);
    this.scale.on('resize', this.handleResize);

    // Calculate initial scale before loading map and spawning player
    this.handleResize({ width: this.scale.width, height: this.scale.height });
    this.installScreenPixelRounding();

    // Initial map load (?map=<id> picks another one, ?scene=<id> plays a scene on its play map: world/startMap.ts)
    const start = startMapKey(MAPS, bootParams);
    if (start.warning) console.warn(`[Game] ${start.warning}`);
    let startKey = start.key;
    if (bootParams.scene && !this.cache.tilemap.get(startKey)) {
      startKey = MAPS[0].key;
      console.warn(`[Game] ?scene=${bootParams.scene}: the game has no play map of it (run npm run assets:sync), starting on "${startKey}"`);
    }
    this.switchMap(startKey, playStartOf(this.cache.tilemap.get(startKey)?.data));

    // Pointer / touch: tap an event next to the player. While a dialogue, choice menu or event is up the
    // HUD handles taps itself (it turns them into the action key).
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (gameState.isInputLocked || this.runtime.isBlocking || this.playerEntity === undefined) return;
      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      if (!worldPoint) return;
      const col = Math.floor(worldPoint.x / GAME_CONSTANTS.TILE_SIZE);
      const row = Math.floor(worldPoint.y / GAME_CONSTANTS.TILE_SIZE);
      const handled = this.triggerSystem.tryActionAt(this.world, this.playerEntity, { col, row });
      if (!handled) {
        const pos = gameState.playerPosition;
        if (Math.abs(pos.gridX - col) + Math.abs(pos.gridY - row) <= 1) this.triggerSystem.requestAction();
      }
    });

    // The menu's pages, then the UI scene that shows it
    this.addMenuPages();
    this.scene.launch("UIScene");

    this.exposeDebugHandle();
    this.events.on('destroy', this.cleanup, this);
  }

  /** The mixer on Phaser's audio context, which waits for the first key or click and rests while the window is in the background. */
  private makeAudio(): GameAudio | null {
    const context = "context" in this.sound ? (this.sound.context as AudioContext) : null;
    if (!context) return null;
    settingsStore.setSound(savedVolumes());
    const probe = document.createElement("audio");
    const audio = new GameAudio({
      context,
      manifest: readAudioManifest(this.cache.json.get(MANIFEST_KEYS.audio)),
      ports: {
        fetch: async (url) => {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`${response.status}`);
          return response.arrayBuffer();
        },
        decode: (data) => context.decodeAudioData(data),
        canPlay: (mime) => probe.canPlayType(mime) !== "",
        warn: (m) => console.warn(m),
      },
      settings: () => settingsStore.sound,
      setVolume: (what, volume) => setVolume(settingsStore, what, volume),
    });
    void audio.bank.preload();
    this.renderBridgeSystem.frameShown = (entity, clip, frame) => audio.clipFrame(entity, this.world.getComponent(entity, AnimatorComponent)?.def?.clips[clip]?.sounds, frame);
    const on = <A extends unknown[]>(event: string, run: (...args: A) => void) => {
      EventBus.on(event, run);
      this.disposers.push(() => void EventBus.off(event, run));
    };
    on(Events.UI_CUE, (cue: UiCue) => audio.cue(cue));
    on(Events.MENU_OPEN, (open: boolean) => audio.setMenuOpen(open));
    for (const event of [Events.SHOW_DIALOGUE, Events.SHOW_CHOICES]) on(event, () => audio.setTalking(true));
    for (const event of [Events.DIALOGUE_CLOSED, Events.CHOICE_SELECTED, Events.HIDE_CHOICES]) on(event, () => audio.setTalking(false));
    return audio;
  }

  private updateAudio(delta: number): void {
    if (!this.audio) return;
    const { x, y, width } = this.cameras.main.worldView;
    this.audio.update({
      delta,
      map: this.currentMapKey,
      world: this.world,
      around: this.connected.still,
      player: this.playerEntity,
      view: { x: x + width / 2, y: y + this.cameras.main.worldView.height / 2, width },
      // Past the edge of the map nothing is known of the walls: what sounds in a connected map is heard.
      isWall: (px, py) => !this.mapSystem.collisions.isOutside(px, py) && this.spatialSystem.isWall(px, py),
      groundAt: (col, row) => this.mapSystem.terrain.kindAt(col, row),
      profile: lookState.profile,
    });
  }

  /** The core's pages of the game menu (menu/pages.ts); plugins add theirs through their `menu`. */
  private addMenuPages() {
    const raw = (key: string) => this.cache.tilemap.get(key)?.data;
    const mapName = (id: string) => mapTitle(raw(this.mapKeyFor(id) ?? id), id);
    const maps = MAPS.map(({ key }) => {
      const data = raw(key);
      const props = data ? readMapProps(data) : null;
      const tiles = (pixels: number) => Math.ceil(pixels / GAME_CONSTANTS.TILE_SIZE);
      return { key, name: mapName(key), size: props && { width: tiles(props.pixelWidth), height: tiles(props.pixelHeight) } };
    });
    const go = (key: string) => void EventBus.emit(Events.MAP_SWITCH_REQUEST, key);
    let maxFps = bootParams.maxFps ?? settingsStore.display.maxFps;
    const profiles = readLooksFile(this.cache.json.get(MANIFEST_KEYS.looks)).profiles;
    const pages = [
      mapsPage({ maps, current: () => this.currentMapKey, go }),
      savePage({ saves: this.saves, mapName }),
      settingsPage({
        store: settingsStore,
        volume: this.audio && { get: (what) => settingsStore.sound[what], set: (what, volume) => setVolume(settingsStore, what, volume) },
        refreshView: () => this.handleResize({ width: this.scale.width, height: this.scale.height }),
        frameRate: {
          get: () => maxFps,
          set: (fps) => {
            maxFps = fps;
            applyFrameRateLimit(this.game.loop as unknown as LimitableLoop, fps);
          },
        },
        language: { list: gameTexts.languages, get: () => gameTexts.language, set: (id) => void pickLanguage(gameTexts, id) },
        theme: { list: () => uiTheme.choices, get: () => uiTheme.current.id, set: (id) => void uiTheme.pick(id) },
        fullscreen: this.scale.fullscreen.available
          ? { get: () => this.scale.isFullscreen, set: (on) => (on ? this.scale.startFullscreen() : this.scale.stopFullscreen()) }
          : null,
      }),
      debugPage({
        available: debugAvailable(),
        store: settingsStore,
        view: debugView,
        profiles: { list: profiles, get: () => (lookState.followsClock ? CLOCK_PROFILE : lookState.profile), set: (id) => void (id === CLOCK_PROFILE ? lookState.followClock(400) : lookState.setProfile(id, 400)) },
        reloadMap: () => go(this.currentMapKey),
      }),
    ];
    for (const page of pages) this.disposers.push(gameMenu.register(page));
  }

  private handleResize(gameSize: { width: number; height: number }) {
    const { width: visibleWidth, height: visibleHeight } = settingsStore.view;
    const { integerScaling, pixelSnapping } = settingsStore.display;

    // Fit the view into the window. Any zoom keeps movement smooth; whole-number zoom keeps every pixel the same size.
    let zoom = Math.min(gameSize.width / visibleWidth, gameSize.height / visibleHeight);
    if (integerScaling) zoom = Math.max(1, Math.floor(zoom));

    const viewportWidth = Math.floor(visibleWidth * zoom);
    const viewportHeight = Math.floor(visibleHeight * zoom);
    const viewportX = Math.floor((gameSize.width - viewportWidth) / 2);
    const viewportY = Math.floor((gameSize.height - viewportHeight) / 2);

    const cam = this.cameras.main;
    cam.setViewport(viewportX, viewportY, viewportWidth, viewportHeight);
    this.baseZoom = zoom;
    cam.setZoom(zoom * (this.cameraControl?.frame.zoom ?? 1));
    cam.setRoundPixels(pixelSnapping);

    settingsStore.setRenderScale(zoom);
  }

  private cleanup() {
      EventBus.off(Events.MAP_SWITCH_REQUEST, this.travelTo);
      for (const dispose of this.disposers.splice(0)) dispose();
      this.scale.off('resize', this.handleResize);
      this.input.off('pointerdown');
      this.triggerSystem?.detach();
      this.gamePlugins?.destroy();
      this.scripts?.destroy();
      this.runtime?.destroy();
      this.world?.destroy();
      this.looks?.destroy();
      this.lighting?.destroy();
      this.audio?.destroy();
      this.connected?.clear();
      this.scatter?.destroy();
      this.plants = null;
      const w = window as unknown as { __game?: GameDebugHandle };
      if (w.__game?.scene === this) delete w.__game;
  }

  /**
   * Loads a map and places the player: at the map centre by default, on a tile for warps.
   * Everything event-related of the old map is cancelled first; global switches/variables and self
   * switches persist, the new map's events pick their states from them.
   */
  private switchMap(mapKey: string, spawn?: SpawnAt) {
    if (!MAPS.some((m) => m.key === mapKey)) {
      console.warn(`[Game] unknown map "${mapKey}"`);
      return;
    }
    this.runtime.cancelAll();
    // Characters of this map that are not loaded yet (a warp waits for them before getting here).
    void this.characters.ensure(this.charactersOf(mapKey));

    const map = this.mapSystem.loadMap(mapKey);
    const rawMapData = this.cache.tilemap.get(mapKey)?.data;
    this.currentMapKey = mapKey;
    // Pictures and sprites placed on the map's image layers (the old map's are destroyed first). Y-sorted ones draw
    // among the characters, at the player's depth.
    const mapProps = this.mapSystem.props;
    this.plants?.destroy();
    this.plants = this.scatter.add(rawMapData);
    if (!this.crossing) this.scatter.reset();
    this.imageLayers.show(rawMapData, { ySortDepth: mapProps?.playerZ, guests: this.plants.guests });
    sunState.enterMap(mapProps?.sun);
    this.audio?.enterMap(mapProps?.audio);
    this.lighting?.mapEntered();
    this.showLooks(map, rawMapData);

    this.spatialSystem.setMap(map);
    this.spatialSystem.tileMoves = this.mapSystem.tileMoves;

    // Clear ECS world on map transition
    this.world.clear();
    gameState.setInputLocked(false);
    this.cameraEffects.reset();

    // Spawn the player (map centre by default), then the editor-placed entities and the entities
    // converted from legacy `interactables` object layers.
    const tileSize = GAME_CONSTANTS.TILE_SIZE;
    // The player is made from the player scene (Game Settings › Player scene), else the built-in one.
    const spawned = spawnPlayer(this.world, map, tileSize, spawn, mapProps?.playerZ, this.playerScene());
    this.playerEntity = spawned.entity;
    const entityDefs = [
      ...(Array.isArray(rawMapData?.entities) ? rawMapData.entities : []),
      ...legacyInteractableEntities(rawMapData),
    ];
    hydrateMapEntities(this.world, entityDefs);
    layBridges(this.world, rawMapData, { tileLayers: this.mapSystem.tileLayers, pictures: this.imageLayers.items });
    this.enterConnectedMaps(mapKey, mapProps?.playerZ);
    // The variables the map and its nodes declare start at their initial values (values already set keep theirs).
    this.declareVars(mapKey, { vars: rawMapData?.vars, entities: [...spawned.defs, ...entityDefs] });

    // Events of the new map: states, then no touch event fires for the tile we arrive on.
    this.runtime.onMapLoaded(mapKey);
    this.gamePlugins.onMapLoaded(mapKey, rawMapData);
    this.triggerSystem.resetTouchState(this.world);
    this.triggerSystem.onMapEntered(this.world);

    // Tick world with 0 delta to instantiate sprites on the render bridge immediately
    this.world.update(0);

    // The camera starts on the map's Camera (else the player's body, 24 px above the feet); update() sets how fast it
    // catches up. Without snapping, updateCameraLag moves the camera itself so it can stay on the screen-pixel grid.
    this.cameraControl.clear();
    if (settingsStore.display.pixelSnapping) this.cameras.main.startFollow(this.followPoint, true, 1, 1, 0, 0);
    else this.cameras.main.stopFollow();
    // Warps jump the camera instead of gliding across the new map. loadMap set the map's own bounds, so they are made again
    // (also for the same map loaded again, with its connected maps).
    this.appliedView.map = "";
    this.cutCamera();

    // Ensure player position is synced to GameState on spawn
    gameState.updatePlayerPosition(
      spawned.x,
      spawned.y,
      Math.floor(spawned.x / tileSize),
      Math.floor((spawned.y - 1) / tileSize),
      (spawn?.facing as Direction | undefined) ?? Direction.DOWN
    );
  }

  /**
   * The current map's connected neighbours (its map group): drawn past its edges, and the player may step onto them. Their
   * pictures need their characters: ones not loaded yet are loaded and the neighbours built again.
   */
  private enterConnectedMaps(mapKey: string, playerZ: number | undefined): void {
    const exists = (key: string) => MAPS.some((m) => m.key === key);
    // Maps near enough to come into view: the view's size (at zoom 1) in tiles, around the map.
    const view = settingsStore.view;
    const margin = { x: Math.ceil(view.width / GAME_CONSTANTS.TILE_SIZE), y: Math.ceil(view.height / GAME_CONSTANTS.TILE_SIZE) };
    this.connected.enter(mapKey, exists, playerZ, margin);
    const player = this.playerEntity;
    const connected = this.connected;
    this.spatialSystem.setBeyond(player !== undefined && connected.connections.length > 0 ? { who: player, walkable: (x, y) => connected.walkableBeyond(x, y, (px, py) => this.mapSystem.collisions.isWalkable(px, py)) } : null);
    const missing = [...new Set(connected.neighbourKeys.flatMap((k) => this.charactersOf(k)))].filter((id) => !this.characters.has(id));
    if (missing.length === 0) return;
    void this.characters.ensure(missing).then(() => {
      if (this.currentMapKey === mapKey && !this.crossing) connected.enter(mapKey, exists, playerZ, margin);
    });
  }

  /** The variables a map and its nodes declare start at their initial values (values already set keep theirs). */
  private declareVars(mapKey: string, raw: unknown): void {
    const map = isRecord(raw) ? raw : {};
    this.runtime.flags.declare(mapKey, null, normalizeVarDecls(map.vars));
    for (const def of Array.isArray(map.entities) ? map.entities : []) {
      if (isRecord(def) && typeof def.id === "string") this.runtime.flags.declare(mapKey, def.id, normalizeVarDecls(def.vars));
    }
  }

  /** The entities of the maps around: they stand still, but look as the game's state says. */
  private updateConnectedMaps(delta: number): void {
    const { revision } = this.runtime;
    this.connected?.update(delta, revision !== this.shownRevision);
    this.shownRevision = revision;
  }

  /** Where the player stands (the tile it is stepping from while it moves), to tell whether it is past the map's edge. */
  private playerFooting(): { x: number; y: number } | null {
    const player = this.playerEntity;
    const t = player === undefined ? undefined : this.world.getComponent(player, TransformComponent);
    if (player === undefined || !t) return null;
    const grid = this.world.getComponent(player, GridMovementComponent);
    return grid?.isMoving ? { x: grid.startX, y: grid.startY } : { x: t.x, y: t.y };
  }

  /** Every frame: the player stands past a connected edge = cross into that map. */
  private checkCrossing(): void {
    if (this.crossing || this.connected.connections.length === 0) return;
    const at = this.playerFooting();
    if (!at || !this.mapSystem.collisions.isOutside(at.x, at.y)) return;
    const crossing = this.connected.crossingAt(at.x, at.y);
    if (crossing) void this.crossInto(crossing.map);
  }

  /**
   * Seamless crossing (docs/map-connections-plan.md): the old map's On Map Leave runs, then the neighbour becomes the live
   * map with the player (its step under way, its facing) and the camera moved by the offset between the two maps, so
   * nothing on screen jumps. No fade; input stays on unless a leave event locks it.
   */
  private async crossInto(mapKey: string): Promise<void> {
    this.crossing = true;
    try {
      await this.runtime.runMapLeave();
      await this.characters.ensure(this.charactersOf(mapKey));
      // Read again: the player may have walked on (or back) while the leave events ran.
      const at = this.playerFooting();
      const crossing: Crossing | null = at ? this.connected.crossingAt(at.x, at.y) : null;
      const player = this.playerEntity;
      if (!at || !crossing || crossing.map !== mapKey || player === undefined) return;
      const ox = crossing.dx * GAME_CONSTANTS.TILE_SIZE;
      const oy = crossing.dy * GAME_CONSTANTS.TILE_SIZE;
      const t = this.world.getComponent(player, TransformComponent);
      const grid = this.world.getComponent(player, GridMovementComponent);
      const step = grid ? { ...grid } : null;
      const freeNow = this.world.getComponent(player, FreeMovementComponent);
      const free = freeNow ? { direction: freeNow.direction, isRunning: freeNow.isRunning, movementType: freeNow.movementType } : null;
      const pos = t ? { x: t.x, y: t.y } : at;
      const cam = this.cameras.main;
      const view = { scrollX: cam.scrollX, scrollY: cam.scrollY, smooth: { ...this.smoothScroll }, follow: { ...this.followPoint } };
      const facing = (freeNow?.isMoving ? freeNow.direction : step?.direction) ?? gameState.playerPosition.direction;

      // The light and the look of the map come in over the ones shown now.
      this.lighting?.crossing(CROSS_FADE_MS);
      this.looks?.crossing(ox, oy, CROSS_FADE_MS);
      this.scatter.crossed(ox, oy);
      this.switchMap(mapKey, { ...anchorToTile(crossing.x, crossing.y), anchor: { x: crossing.x, y: crossing.y }, facing });

      // The player goes on as it was, in the new map's pixels.
      const next = this.playerEntity;
      const nt = next === undefined ? undefined : this.world.getComponent(next, TransformComponent);
      if (nt) {
        nt.x = pos.x - ox;
        nt.y = pos.y - oy;
      }
      const ng = next === undefined ? undefined : this.world.getComponent(next, GridMovementComponent);
      if (ng && step) {
        ng.isMoving = step.isMoving;
        ng.direction = step.direction;
        ng.pendingDirection = step.pendingDirection;
        ng.startX = step.startX - ox;
        ng.startY = step.startY - oy;
        ng.targetX = step.targetX - ox;
        ng.targetY = step.targetY - oy;
        ng.progress = step.progress;
        ng.holdDuration = step.holdDuration;
        ng.movementType = step.movementType;
      }
      const nf = next === undefined ? undefined : this.world.getComponent(next, FreeMovementComponent);
      if (nf && free) Object.assign(nf, free);
      // The camera where it was, in the new map's pixels.
      cam.setScroll(view.scrollX - ox, view.scrollY - oy);
      this.smoothScroll.x = view.smooth.x - ox;
      this.smoothScroll.y = view.smooth.y - oy;
      this.followPoint.x = view.follow.x - ox;
      this.followPoint.y = view.follow.y - oy;
    } finally {
      this.crossing = false;
    }
  }

  /** Where there is ground, in map pixels: the map and the ones connected to it. */
  private grounds(): { x: number; y: number; width: number; height: number }[] {
    const size = this.mapSystem.pixelSize();
    return [...(size ? [{ x: 0, y: 0, width: size.width, height: size.height }] : []), ...this.connected.grounds];
  }

  /** The looks of the map just loaded: its own, its tile layers' and its pictures'. */
  private showLooks(map: Phaser.Tilemaps.Tilemap, raw: unknown): void {
    if (!this.looks) return;
    const byName = tileLayerLooks(raw);
    const tileLayers = [...this.mapSystem.tileLayers].flatMap(([name, layer]) => {
      const look = byName.get(name);
      return look ? [{ layer, look }] : [];
    });
    const pictures = this.imageLayers.items.flatMap(({ image, def }) => (def.look || def.layerLook ? [{ image: image as unknown as Phaser.GameObjects.Image, look: def.look, layerLook: def.layerLook }] : []));
    const props = this.mapSystem.props;
    this.looks.showMap({ look: mapLook(raw), size: { w: props?.pixelWidth ?? map.widthInPixels, h: props?.pixelHeight ?? map.heightInPixels }, tileLayers, pictures });
  }

  /** Game map key for an id as the editor stores it (file name) or as exported (see data/mapIds.ts). */
  private mapKeyFor(id: string): string | undefined {
    return resolveMapKey(MAPS.map((m) => m.key), id);
  }

  /** Everything a map needs on screen: the player (and its scene's), its entities' characters and the saved appearance overrides. */
  private charactersOf(mapKey: string): string[] {
    return charactersForMap(this.cache.tilemap.get(mapKey)?.data, [...this.runtime.appearance.assets(), ...playerSceneCharacters(this.playerScene())]);
  }

  /** The entities of the player scene (data/scenes/<id>.json), or null for the built-in player. */
  private playerScene(): readonly EngineEntity[] | null {
    return pickedPlayerScene(settingsStore.player.scene, (id) => readSceneFile(this.cache.json.get(sceneKey(id)))?.entities, (id) => {
      if (this.missingPlayerScene === id) return;
      this.missingPlayerScene = id;
      console.warn(`[Game] the player scene "${id}" is not in the game (is it saved in project/scenes and synced?); the built-in player stands in`);
    });
  }

  /** `warp` command: same map = move the player, other map = load it (this cancels the running events). */
  private async warpPlayer(request: WarpRequest): Promise<void> {
    const never = new AbortController().signal;
    const spawn = spawnAt(request);
    const mapKey = this.mapKeyFor(request.map);
    if (!mapKey) {
      console.warn(`[Game] warp: unknown map "${request.map}"`);
      return;
    }

    // Leaving for another map: the `mapLeave` states of this one run first, before the screen fades.
    if (mapKey !== this.currentMapKey) await this.runtime.runMapLeave();

    if (request.fade) await this.cameraEffects.fade("out", FADE_MS, never);

    if (mapKey === this.currentMapKey && this.playerEntity !== undefined) {
      this.teleportPlayer(spawn);
    } else {
      await this.characters.ensure(this.charactersOf(mapKey));
      this.switchMap(mapKey, spawn);
    }

    // After a fade (ours or an earlier fadeScreen command) the new map fades in.
    if (this.cameraEffects.faded) void this.cameraEffects.fade("in", FADE_MS, never);
    if (screenFx.covered) void screenFx.wipe("in", "fade", FADE_MS, "#000000");
  }

  /** The menu's Maps page: the map from its start, faded like a warp. Whatever ran on the old one is cancelled (no On Map Leave). */
  private async travelTo(mapKey: string): Promise<void> {
    if (this.travelling || !MAPS.some((m) => m.key === mapKey)) return;
    this.travelling = true;
    const release = gameState.lockInput("travel");
    const never = new AbortController().signal;
    try {
      await this.cameraEffects.fade("out", FADE_MS, never);
      await this.characters.ensure(this.charactersOf(mapKey));
      this.switchMap(mapKey, playStartOf(this.cache.tilemap.get(mapKey)?.data));
      void this.cameraEffects.fade("in", FADE_MS, never);
    } finally {
      release();
      this.travelling = false;
    }
  }

  /** A loaded game's map: faded like a warp, the player on the saved pixel facing as saved. */
  private async enterSavedMap(mapKey: string, at: SavedPlayer): Promise<void> {
    const never = new AbortController().signal;
    await this.cameraEffects.fade("out", FADE_MS, never);
    await this.characters.ensure(this.charactersOf(mapKey));
    const tileSize = GAME_CONSTANTS.TILE_SIZE;
    const facing = (["down", "up", "left", "right"] as const).find((f) => f === at.facing);
    this.switchMap(mapKey, { col: Math.floor(at.x / tileSize), row: Math.floor((at.y - 1) / tileSize), anchor: { x: at.x, y: at.y }, ...(facing ? { facing } : {}) });
    this.putOnLevel(at.level);
    void this.cameraEffects.fade("in", FADE_MS, never);
  }

  /** The player as saved: on the ground or on the bridge of that height (a save from before bridges: on the one that is there). */
  private putOnLevel(level: number | undefined): void {
    const own = this.playerEntity === undefined ? undefined : this.world.getComponent(this.playerEntity, LevelComponent);
    if (!own || level === undefined) return;
    own.bridge = level === 0 ? null : (decksOf(this.world).find((d) => d.level === level && standsIn(d, own.lastX, own.lastY))?.entity ?? null);
  }

  /** The depth of a picture of `entity` once the bridges it is under are counted. */
  private underBridges(entity: Entity, depth: number): number {
    const t = this.world.getComponent(entity, TransformComponent);
    const sprite = this.renderBridgeSystem.getSprite(entity);
    return t ? depthUnderBridges(this.world, decksOf(this.world), entity, t, depth, sprite && spriteBox(sprite)) : depth;
  }

  /** Same-map warp: moves the player to a tile without reloading the map (NPCs keep their state). */
  private teleportPlayer(spawn: SpawnAt) {
    const player = this.playerEntity;
    if (player === undefined) return;
    const { x, y } = spawn.anchor ?? tileToAnchor(spawn.col, spawn.row);
    const transform = this.world.getComponent(player, TransformComponent);
    if (!transform) return;
    transform.x = x;
    transform.y = y;
    const grid = this.world.getComponent(player, GridMovementComponent);
    if (grid) {
      grid.isMoving = false;
      grid.pendingDirection = null;
      grid.progress = 0;
    }
    if (spawn.facing) setEntityFacing(this.world, player, spawn.facing);
    const tileSize = GAME_CONSTANTS.TILE_SIZE;
    gameState.updatePlayerPosition(x, y, Math.floor(x / tileSize), Math.floor((y - 1) / tileSize), (spawn.facing as Direction | undefined) ?? gameState.playerPosition.direction);
    this.triggerSystem.resetTouchState(this.world);
    this.cutCamera();
  }

  /** Puts the camera where it looks now, without gliding (a map is entered, the player is moved on it). */
  private cutCamera() {
    const frame = this.cameraControl.update(0);
    this.applyCameraView(frame);
    if (!frame.look) return;
    this.followPoint.x = frame.look.x;
    this.followPoint.y = frame.look.y;
    this.hasFollowPoint = true;
    this.panStart = null;
    this.cameras.main.useBounds = true;
    this.cameras.main.centerOn(frame.look.x, frame.look.y);
    this.syncSmoothScroll();
  }

  /** The controller's zoom on top of the fitted one, and bounds for its limits (the map, or a Camera's box) at that zoom. */
  private applyCameraView(frame: CameraFrame) {
    const cam = this.cameras.main;
    const zoom = this.baseZoom * frame.zoom;
    if (Math.abs(cam.zoom - zoom) > 1e-9) cam.setZoom(zoom);
    const applied = this.appliedView;
    if (applied.zoom === frame.zoom && applied.limits === frame.limits && applied.map === this.currentMapKey) return;
    const size = this.mapSystem.pixelSize();
    if (!size) return;
    const view = settingsStore.view;
    // The map's own limits take in its connected neighbours (a Camera's box stays as it is).
    const own = cameraLimits(frame.limits, size, GAME_CONSTANTS.TILE_SIZE);
    const wholeMap = own.x === 0 && own.y === 0 && own.width === size.width && own.height === size.height;
    const limits = (wholeMap && this.connected.viewBox()) || own;
    const b = cameraBounds(limits, { width: view.width / frame.zoom, height: view.height / frame.zoom });
    cam.setBounds(b.x, b.y, b.width, b.height);
    this.appliedView = { zoom: frame.zoom, limits: frame.limits, map: this.currentMapKey };
  }

  /**
   * Camera follow: it covers the same share of the gap whatever the frame rate (so 60 and 144 Hz look alike).
   * `followLag` is the time it takes to close most of the gap; 0 pins the camera to the player.
   */
  private updateCameraLag(delta: number) {
    const cam = this.cameras.main;
    const frame = this.cameraControl.update(delta);
    // Where a glide starts: read before the new limits are set (Phaser's setBounds pulls the scroll inside them at once).
    if (frame.pan && !this.panStart) this.panStart = { x: cam.scrollX + cam.width * cam.originX, y: cam.scrollY + cam.height * cam.originY };
    this.applyCameraView(frame);
    if (frame.pan && this.panStart) {
      // A glide (follow / pan / reset over ms): from the middle of the view as it was to the new target kept inside the
      // new limits at this zoom, so the view never jumps to a clamped spot first and catches up after.
      const end = this.clampedCentre(frame.pan.destination);
      // Both ends are inside their limits; the way between them is not limited (the old and new limits may differ).
      cam.useBounds = false;
      this.followPoint.x = this.panStart.x + (end.x - this.panStart.x) * frame.pan.t;
      this.followPoint.y = this.panStart.y + (end.y - this.panStart.y) * frame.pan.t;
      this.hasFollowPoint = true;
    } else {
      if (this.panStart) {
        this.panStart = null;
        cam.useBounds = true;
      }
      if (frame.look) {
        this.followPoint.x = frame.look.x;
        this.followPoint.y = frame.look.y;
        this.hasFollowPoint = true;
      }
    }
    if (!this.hasFollowPoint) return;
    const target = this.followPoint;
    const lag = frame.lag ?? settingsStore.camera.followLag;
    const dt = Math.min(delta, 100) / 1000;
    if (!settingsStore.display.pixelSnapping) {
      this.followOnScreenGrid(target, dt, lag);
      return;
    }
    // Where Phaser's follow wants the scroll to be (see Camera.preRender), to know how far the camera still has to go.
    const wantX = target.x - cam.followOffset.x - cam.width * cam.originX;
    const wantY = target.y - cam.followOffset.y - cam.height * cam.originY;
    cam.setLerp(
      followLerp(Math.abs(wantX - cam.scrollX), dt, lag, cam.zoom),
      followLerp(Math.abs(wantY - cam.scrollY), dt, lag, cam.zoom)
    );
  }

  /**
   * Smooth follow for the default (no snapping) mode. At a zoom that is not a whole number, a camera at any position
   * draws source pixels at uneven widths that change with every sub-pixel step, so the picture shimmers while it moves.
   * The eased position is kept apart, and the camera is put on the nearest screen pixel, so every frame is a whole-pixel
   * shift of the last one.
   */
  private followOnScreenGrid(target: { x: number; y: number }, dt: number, lag: number) {
    const cam = this.cameras.main;
    const wantX = target.x - cam.width * cam.originX;
    const wantY = target.y - cam.height * cam.originY;
    // The eased position follows the target itself and only what is shown is kept inside the limits: when the limits
    // move (a zoom, another Camera's box) the view moves with them at once instead of easing after them.
    const s = this.smoothScroll;
    s.x += (wantX - s.x) * followLerp(Math.abs(wantX - s.x), dt, lag, cam.zoom);
    s.y += (wantY - s.y) * followLerp(Math.abs(wantY - s.y), dt, lag, cam.zoom);
    const x = cam.useBounds ? cam.clampX(s.x) : s.x;
    const y = cam.useBounds ? cam.clampY(s.y) : s.y;
    cam.setScroll(snapToScreenPixel(x, cam.zoom), snapToScreenPixel(y, cam.zoom));
  }

  /** A world point as the middle of the view kept inside the camera's bounds at its zoom. */
  private clampedCentre(point: { x: number; y: number }) {
    const cam = this.cameras.main;
    const ox = cam.width * cam.originX;
    const oy = cam.height * cam.originY;
    // (the bounds are kept while a glide turns them off, see updateCameraLag; none set yet = no limits)
    if (cam.getBounds().width <= 0) return { x: point.x, y: point.y };
    return { x: cam.clampX(point.x - ox) + ox, y: cam.clampY(point.y - oy) + oy };
  }

  private syncSmoothScroll() {
    this.smoothScroll.x = this.cameras.main.scrollX;
    this.smoothScroll.y = this.cameras.main.scrollY;
  }

  /**
   * Phaser floors the camera scroll to whole world pixels whenever `roundPixels` is on, which at a non-whole zoom is a
   * coarser and uneven grid than the screen's. Without snapping the scroll is left alone while the frame is set up (it is
   * already on the screen grid, see followOnScreenGrid) and only the drawn corners of tiles and sprites are rounded to
   * screen pixels afterwards.
   */
  private installScreenPixelRounding() {
    const cam = this.cameras.main;
    const preRender = cam.preRender.bind(cam);
    cam.preRender = () => {
      if (settingsStore.display.pixelSnapping) return preRender();
      cam.roundPixels = false;
      preRender();
      cam.roundPixels = true;
    };
  }

  /**
   * Bodies and Areas of event entities, in the editor's colours: a solid body red, an Area blue (its painted tiles one by
   * one), grey while the entity has no active state. Left out while the collider view (F2), which shows all of it, is on.
   */
  private redrawDebugOverlay() {
    const { enabled, showEvents } = settingsStore.debug;
    this.debugGraphics?.clear();
    if (!enabled || !showEvents || debugView.colliders) return;
    const g = (this.debugGraphics ??= this.tools.drawing(1));
    const ts = GAME_CONSTANTS.TILE_SIZE;
    const box = (t: TransformComponent, b: { width: number; height: number; offsetX: number; offsetY: number }) =>
      g.strokeRect(t.x + b.offsetX - b.width / 2, t.y + b.offsetY - b.height, b.width, b.height);
    for (const [entity, transform, ev] of this.world.view(TransformComponent, EventComponent)) {
      const active = !!ev.state;
      const collider = this.world.getComponent(entity, ColliderComponent);
      if (collider?.isSolid) {
        g.lineStyle(2, active ? 0xf87171 : 0x888888, 0.8);
        box(transform, collider);
      }
      const area = this.world.getComponent(entity, AreaComponent);
      if (!area) continue;
      g.lineStyle(2, active ? 0x38bdf8 : 0x888888, 0.8);
      if (area.areas.length === 0) {
        box(transform, area);
        continue;
      }
      const col = Math.floor(transform.x / ts);
      const row = Math.floor((transform.y - 1) / ts);
      for (const a of area.areas) {
        for (const [dc, dr] of a.cells) g.strokeRect((col + dc) * ts + 2, (row + dr) * ts + 2, ts - 4, ts - 4);
        for (const shape of a.shapes) {
          const pts = shape.points.map((p) => ({ x: transform.x + p.x, y: transform.y + p.y }));
          if (pts.length > 1) g.strokePoints(pts, shape.closed);
        }
      }
    }
  }

  /**
   * The collider view (debug mode, F2 or `__game.debug.colliders`): the map's walls (collision tiles and shapes) red, its
   * edge grey, bodies orange and filled (the player's too; a non-solid one dashed; what a walking character collides by), for
   * a walking character without a body box its tile dashed pink and its feet box yellow, Areas blue. Drawn in
   * map pixels above the map, every frame (movers, tweens, platforms); nothing is made or drawn while it is off.
   */
  private drawColliders() {
    if (!debugView.colliders || !settingsStore.debug.enabled) {
      if (this.colliderGraphics?.visible) this.colliderGraphics.clear().setVisible(false);
      return;
    }
    const g = (this.colliderGraphics ??= this.tools.drawing(2));
    g.clear().setVisible(true);
    const ts = GAME_CONSTANTS.TILE_SIZE;
    if (this.mapColliders?.map !== this.currentMapKey) {
      const c = this.mapSystem.collisions;
      this.mapColliders = { map: this.currentMapKey, view: mapColliderView({ tileSize: ts, grid: c.collisionGrid, isWall: (col, row) => c.collisionTileAt(col, row), shapes: c.staticShapes, bounds: c.bounds }) };
    }
    const colours: Record<ColliderKind, number> = { wall: 0xef4444, edge: 0x9ca3af, body: 0xf97316, character: 0xe879f9, feet: 0xfacc15, area: 0x38bdf8, climb: 0xa78bfa, "bridge-end": 0x22c55e, "bridge-rail": 0xef4444, "bridge-drop": 0xf97316 };
    const px = 1.5 / this.cameras.main.zoom; // about a screen pixel and a half at any zoom
    const draw = (view: ColliderView) => {
      for (const r of view.rects) {
        const colour = colours[r.kind];
        if (r.kind === "wall" || r.kind === "area") {
          g.fillStyle(colour, r.kind === "wall" ? 0.3 : 0.18);
          g.fillRect(r.left, r.top, r.width, r.height);
        }
        if (r.kind === "body") {
          g.fillStyle(colour, r.solid ? 0.35 : 0.12);
          g.fillRect(r.left, r.top, r.width, r.height);
        }
        g.lineStyle(r.kind === "body" ? px * 1.5 : px, colour, r.solid ? 0.95 : 0.6);
        if (r.kind === "character") this.strokeDashed(g, rectCorners(r), true, px);
        else if (r.solid) g.strokeRect(r.left, r.top, r.width, r.height);
        else this.strokeDashed(g, rectCorners(r), true, px);
      }
      for (const l of view.lines) {
        const colour = colours[l.kind];
        if (l.closed && l.solid) {
          g.fillStyle(colour, l.kind === "area" ? 0.18 : 0.3);
          g.fillPoints(l.points, true);
        }
        g.lineStyle(px * (l.closed ? 1 : 2), colour, l.solid ? 0.95 : 0.6);
        if (l.solid) g.strokePoints(l.points, l.closed);
        else this.strokeDashed(g, l.points, l.closed, px);
      }
    };
    draw(this.mapColliders.view);
    draw(entityColliderView(this.world, ts));
  }

  private strokeDashed(g: Phaser.GameObjects.Graphics, points: readonly { x: number; y: number }[], closed: boolean, px: number) {
    const n = closed ? points.length : points.length - 1;
    for (let i = 0; i < n; i++) {
      for (const [a, b] of dashes(points[i], points[(i + 1) % points.length], 4 * px, 3 * px)) g.lineBetween(a.x, a.y, b.x, b.y);
    }
  }

  private exposeDebugHandle() {
    if (!import.meta.env.DEV && !bootParams.debug) return;
    const handle: GameDebugHandle = {
      scene: this,
      world: this.world,
      runtime: this.runtime,
      triggers: this.triggerSystem,
      plugins: this.gamePlugins,
      scripts: this.scripts,
      debugger: this.graphDebugger,
      audio: this.audio,
      debug: debugView,
      spawn: (defs) => {
        const result = hydrateMapEntities(this.world, defs);
        this.runtime.markDirty();
        this.runtime.states.refreshAll();
        this.world.update(0);
        return result.entities;
      },
      switchMap: (mapId, spawn) => this.switchMap(mapId, spawn),
      saves: this.saves,
    };
    (window as unknown as { __game?: GameDebugHandle }).__game = handle;
  }

  update(_time: number, delta: number) {
    this.inputManager?.update();
    const input = this.inputManager?.getSnapshot();
    if (input) {
      this.inputSystem?.setSnapshot(input);
    }
    this.world?.update(delta);
    if (this.connected) this.checkCrossing();
    this.updateConnectedMaps(delta);
    this.gamePlugins?.update(delta);
    this.mapSystem?.update(delta);
    this.updateCameraLag(delta);
    this.updateAudio(delta);
    lookState.setHour(sunState.clock);
    lookState.update(delta);
    this.looks?.update(delta);
    if (this.world) this.scatter.update(this.world, this.connected.origin, delta);
    if (this.world) this.lighting?.update(this.world, { grounds: this.grounds(), maps: this.connected.still.map((m) => ({ key: m.key, world: m.world, ...m.drawn })), plants: this.scatter.shadows(), coverAt: (x, y) => this.scatter.coverAt(x, y), origin: this.connected.origin });
    this.redrawDebugOverlay();
    this.drawColliders();
    const { enabled, showGrid } = settingsStore.debug;
    this.tools.update(enabled && showGrid ? this.mapSystem.pixelSize() : null);
  }
}
