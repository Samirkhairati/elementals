import { GAME_CONSTANTS } from "@/constants/game";
import { EventBus, Events } from "@/utils/EventBus";
import {
  defaultGameSettings,
  normalizeGameSettings,
  viewSizeForTiles,
  type CameraSettings,
  type ControlsSettings,
  type DisplaySettings,
  type GameSettings,
  type MovementSettings,
  type PlayerSettings,
  type SoundSettings,
  type SunSettings,
  type TextSettings,
} from "@shared/gameSettings.ts";
import type { UiSettings } from "@shared/uiTheme.ts";

export type { CameraSettings, ControlsSettings, DisplaySettings, MovementSettings, PlayerSettings, SoundSettings };

/** What debug mode shows (`?debug=1`, or the game menu's Debug page): nothing while `enabled` is off. */
export interface DebugSettings {
  enabled: boolean;
  showKeys: boolean;
  showCoords: boolean;
  /** The tile grid over the map. */
  showGrid: boolean;
  /** Outlines of the bodies and Areas of entities with events. */
  showEvents: boolean;
  showFPS: boolean;
  /** The scripts that take the most time per frame (scripting/timings.ts). */
  showScriptTimes: boolean;
}

export interface GameSettingsState {
  tileBasedMovement: boolean;
  renderScale: number;
  debug: DebugSettings;
  /** From the project's game settings (project/game-settings.json -> data/settings.json). */
  display: DisplaySettings;
  camera: CameraSettings;
  movement: MovementSettings;
  player: PlayerSettings;
  /** Sun and shadows (Game Settings › Sun and shadows). */
  sun: SunSettings;
  /** Volumes (with the player's own over the project's, audio/volumes.ts), footsteps, the menu's sounds. */
  sound: SoundSettings;
  /** The Input Map (Game Settings › Controls). */
  controls: ControlsSettings;
  /** The languages (Game Settings › Languages). */
  text: TextSettings;
  /** The windows' theme and the project's own ones (Game Settings › Windows). */
  ui: UiSettings;
}

type Listener = (state: Readonly<GameSettingsState>) => void;

export class SettingsStore {
  private static instance: SettingsStore;

  private _state: GameSettingsState = {
    tileBasedMovement: defaultGameSettings().movement.tileBased,
    renderScale: 1,
    debug: {
      enabled: false,
      showKeys: true,
      showCoords: true,
      showGrid: true,
      showEvents: true,
      showFPS: true,
      showScriptTimes: true,
    },
    display: defaultGameSettings().display,
    camera: defaultGameSettings().camera,
    movement: defaultGameSettings().movement,
    player: defaultGameSettings().player,
    sun: defaultGameSettings().sun,
    sound: defaultGameSettings().sound,
    controls: defaultGameSettings().controls,
    text: defaultGameSettings().text,
    ui: defaultGameSettings().ui,
  };

  private listeners: Set<Listener> = new Set();

  public static getInstance(): SettingsStore {
    if (!SettingsStore.instance) {
      SettingsStore.instance = new SettingsStore();
    }
    return SettingsStore.instance;
  }

  public get state(): Readonly<GameSettingsState> {
    return this._state;
  }

  public get tileBasedMovement(): boolean {
    return this._state.tileBasedMovement;
  }

  public set tileBasedMovement(value: boolean) {
    if (this._state.tileBasedMovement !== value) {
      this._state.tileBasedMovement = value;
      EventBus.emit(Events.MOVEMENT_MODE_CHANGED, value);
      this.notify();
    }
  }

  public toggleTileBasedMovement(): boolean {
    this.tileBasedMovement = !this._state.tileBasedMovement;
    return this._state.tileBasedMovement;
  }

  public get renderScale(): number {
    return this._state.renderScale;
  }

  public setRenderScale(newScale: number): void {
    const oldScale = this._state.renderScale;
    if (oldScale !== newScale) {
      this._state.renderScale = newScale;
      EventBus.emit(Events.RENDER_SCALE_CHANGED, newScale, oldScale);
      this.notify();
    }
  }

  public get debug(): Readonly<DebugSettings> {
    return this._state.debug;
  }

  public setDebug(patch: Partial<DebugSettings>): void {
    this._state.debug = { ...this._state.debug, ...patch };
    this.notify();
  }

  public setDebugEnabled(enabled: boolean): void {
    this.setDebug({ enabled });
  }

  public get display(): Readonly<DisplaySettings> {
    return this._state.display;
  }

  /** Changes how the game is shown for this session (the menu's Settings page); the project's settings stay as they are. */
  public setDisplay(patch: Partial<DisplaySettings>): void {
    this._state.display = { ...this._state.display, ...patch };
    this.notify();
  }

  public get camera(): Readonly<CameraSettings> {
    return this._state.camera;
  }

  public get movement(): Readonly<MovementSettings> {
    return this._state.movement;
  }

  /** Who the player is: the scene it is made from (Game Settings › Player). */
  public get player(): Readonly<PlayerSettings> {
    return this._state.player;
  }

  public get sun(): Readonly<SunSettings> {
    return this._state.sun;
  }

  public get sound(): Readonly<SoundSettings> {
    return this._state.sound;
  }

  /** Changes the volumes for this player (kept by audio/volumes.ts); the project's settings stay as they are. */
  public setSound(patch: Partial<SoundSettings>): void {
    this._state.sound = { ...this._state.sound, ...patch };
    this.notify();
  }

  /** The view in world pixels (16:9) for the current "tiles across" setting. */
  public get view(): { width: number; height: number; tilesX: number; tilesY: number } {
    const { width, height } = viewSizeForTiles(this._state.display.visibleTilesX, GAME_CONSTANTS.TILE_SIZE);
    return { width, height, tilesX: width / GAME_CONSTANTS.TILE_SIZE, tilesY: height / GAME_CONSTANTS.TILE_SIZE };
  }

  /** Takes the project's game settings (cleaned: anything missing or out of range falls back). Called once, before the game scene starts. */
  public applyGameSettings(raw: unknown): GameSettings {
    const settings = normalizeGameSettings(raw);
    this._state.display = settings.display;
    this._state.camera = settings.camera;
    this._state.movement = settings.movement;
    this._state.player = settings.player;
    this._state.sun = settings.sun;
    this._state.sound = settings.sound;
    this._state.controls = settings.controls;
    this._state.text = settings.text;
    this._state.ui = settings.ui;
    this._state.tileBasedMovement = settings.movement.tileBased;
    this.notify();
    return settings;
  }

  /** The languages of the game. */
  public get text(): Readonly<TextSettings> {
    return this._state.text;
  }

  /** How the windows look (ui/theme.ts uses it). */
  public get ui(): Readonly<UiSettings> {
    return this._state.ui;
  }

  /** The Input Map: the actions and their keys (input/keys.ts reads it). */
  public get controls(): Readonly<ControlsSettings> {
    return this._state.controls;
  }

  /** Takes only the Input Map of the project's settings (the scripts' test worlds: the rest stays as the rig wants it). */
  public applyControls(raw: unknown): void {
    this._state.controls = normalizeGameSettings({ controls: raw }).controls;
    this.notify();
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this._state);
    }
  }
}

export const settingsStore = SettingsStore.getInstance();
