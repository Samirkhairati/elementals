// The game's sound (docs/audio.md): what plays, from where, and why. The Game scene makes one, tells it which map is entered
// and updates it every frame; the audio commands, `game.audio` and the plugins reach it as the runtime's AudioService.

import { defaultSoundDef, type AudioManifest, type MapAudio, type SoundGroup } from "@shared/audio.ts";
import { DEFAULT_SOUND, EAR_HEIGHT, fieldOfArea, isInField, type SoundPoint } from "@shared/engine/sound.ts";
import type { CharacterDef, ClipSound } from "@shared/engine/characters.ts";
import type { SoundSettings } from "@shared/gameSettings.ts";
import { AreaComponent } from "@/ecs/components/AreaComponent";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { FreeMovementComponent } from "@/ecs/components/FreeMovementComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { PlatformComponent } from "@/ecs/components/PlatformComponent";
import { PlayerControlComponent } from "@/ecs/components/PlayerControlComponent";
import { AnimatorComponent } from "@/ecs/components/AnimatorComponent";
import { SoundComponent, SoundZoneComponent } from "@/ecs/components/SoundComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import type { Entity } from "@/ecs/Entity";
import { entityShown } from "@/ecs/systems/ParentFollowSystem";
import type { World } from "@/ecs/World";
import type { AudioService, PlayingSound, PlaySoundOptions } from "@/events/types";
import { Footsteps } from "./footsteps";
import { Mixer, type Bus, type Voice } from "./mixer";
import { SoundBank, type SoundBankPorts } from "./soundBank";
import { Soundscape } from "./soundscape";
import { TrackPlayer } from "./TrackPlayer";
import { placeSound, WorldSounds, type Hearing, type WorldSound } from "./worldSounds";

/** The sounds of menus and the dialogue box (Game Settings › Sound). */
export type UiCue = "text" | "move" | "pick" | "close";
const CUE_SETTING = { text: "text", move: "menuMove", pick: "menuPick", close: "menuClose" } as const;

const ENTER_FADE = 800;
const PROFILE_FADE = 2500;
/** An effect that is not loaded yet still plays when it is there within this time (ms); later it would only confuse. */
const LATE = 350;
const JINGLE_LATE = 4000;
/** Sounds started by events and the engine that play at once; one more stops the oldest. */
const MAX_VOICES = 32;
const MENU_MUFFLE = 0.55;
/** A dialogue that goes on with the next box does not let the music up in between. */
const TALK_HOLD = 250;
/** How far footsteps and the sounds of an animation are heard (tiles). */
const STEPS_REACH = { inner: 1, outer: 8, walls: true };
const CLIP_REACH = { inner: 2, outer: 11, walls: true };
const BUMP_EVERY = 450;

const OVER: PlayingSound = { playing: false, done: Promise.resolve(), stop: () => {} };

export interface GameAudioOptions {
  context: BaseAudioContext;
  manifest: AudioManifest;
  ports: SoundBankPorts;
  settings: () => Readonly<SoundSettings>;
  setVolume: (what: SoundGroup | "master", volume: number) => void;
  random?: () => number;
}

/** What the Game scene knows each frame. */
export interface AudioFrame {
  delta: number;
  /** The running map's key and world, and those of the maps around it (in the running map's pixels). */
  map: string;
  world: World;
  around: readonly { key: string; world: World }[];
  player: Entity | undefined;
  /** The middle of the view and its width, in map pixels. */
  view: { x: number; y: number; width: number };
  isWall(x: number, y: number): boolean;
  groundAt(col: number, row: number): string;
  profile: string | null;
}

interface Started {
  id: string;
  voice: Voice;
  bus: Bus;
  volume: number;
  /** Where it comes from; an entity is followed. */
  from: Entity | SoundPoint | null;
  reach: { inner: number; outer: number; walls: boolean };
  /** Play Sound started it: Stop Sound stops it, a looping one ends with its map. */
  byEvent: boolean;
}

/** Whether a character has an animation for walking, in any movement mode. */
const walks = (def: CharacterDef | null | undefined): boolean => Object.keys(def?.bindings ?? {}).some((key) => key === "walk" || key.endsWith(".walk"));

export class GameAudio implements AudioService {
  readonly mixer: Mixer;
  readonly bank: SoundBank;
  readonly world: WorldSounds;
  private readonly context: BaseAudioContext;
  private readonly settings: () => Readonly<SoundSettings>;
  private readonly saveVolume: GameAudioOptions["setVolume"];
  private readonly random: () => number;
  private readonly musicPlayer: TrackPlayer;
  private readonly ambiencePlayer: TrackPlayer;
  private readonly scape = new Soundscape();
  private readonly steps: Footsteps;
  private readonly started: Started[] = [];
  private frame: AudioFrame | null = null;
  private hearing: Hearing | null = null;
  /** How fast the next change of track fades, when something asked for it. */
  private fade: number | null = null;
  private profile: string | null | undefined = undefined;
  private menuOpen = false;
  private talking = false;
  private talkLeft = 0;
  private muffled = { from: 0, to: 0, ms: 0, at: 0 };
  private bumpLeft = 0;
  private wasBumped = false;

  constructor(options: GameAudioOptions) {
    this.context = options.context;
    this.settings = options.settings;
    this.saveVolume = options.setVolume;
    this.random = options.random ?? Math.random;
    this.mixer = new Mixer(options.context);
    this.bank = new SoundBank(options.manifest, options.ports);
    this.world = new WorldSounds(this.mixer, this.bank, this.random);
    this.musicPlayer = new TrackPlayer(this.mixer, this.bank, "music");
    this.ambiencePlayer = new TrackPlayer(this.mixer, this.bank, "ambience");
    this.steps = new Footsteps(options.manifest.footsteps, this.random);
    this.applyVolumes();
  }

  // ── AudioService ────────────────────────────────────────────────────────────────────────────

  has(sound: string): boolean {
    return this.bank.entry(sound) !== undefined;
  }

  loops(sound: string): boolean {
    return this.bank.entry(sound)?.loop ?? false;
  }

  play(sound: string, options: PlaySoundOptions = {}): PlayingSound {
    const from = options.from ?? null;
    const reach = { inner: Math.min(DEFAULT_SOUND.inner, options.radius ?? 12), outer: Math.max(0.5, options.radius ?? 12), walls: true };
    return this.start(sound, { volume: options.volume ?? 1, pitch: options.pitch ?? 1, from, reach, byEvent: true });
  }

  stop(sound: string, fadeMs = 100): void {
    for (const s of this.started) if (s.byEvent && (sound === "" || s.id === sound)) s.voice.stop(fadeMs);
  }

  music(track: string, fadeMs = 500): void {
    this.known(track);
    this.scape.askMusic(track);
    this.fade = fadeMs;
    this.applyTracks();
  }

  ambience(sound: string, fadeMs = 1000): void {
    this.known(sound);
    this.scape.askAmbience(sound);
    this.fade = fadeMs;
    this.applyTracks();
  }

  mapMusic(fadeMs = 500): void {
    this.scape.askMusic(undefined);
    this.scape.askAmbience(undefined);
    // From the next update on: an event may have changed the time profile just before, which only the next frame knows.
    this.fade = fadeMs;
  }

  async jingle(sound: string): Promise<void> {
    if (!this.known(sound) || !this.running) return;
    const resume = this.musicPlayer.hold(80);
    try {
      await this.start(sound, { volume: 1, pitch: 1, from: null, bus: "music", loop: false, late: JINGLE_LATE, byEvent: false }).done;
    } finally {
      resume(600);
    }
  }

  node(entity: Entity, on?: boolean): boolean {
    const sound = this.frame?.world.getComponent(entity, SoundComponent);
    if (!sound) return false;
    // One that plays once is started again; there is nothing to switch off.
    const start = on ?? (sound.props.mode === "once" || !sound.playing);
    if (start && (!sound.playing || sound.props.mode === "once")) sound.starts++;
    sound.playing = start;
    return true;
  }

  muffle(amount: number, ms = 0): void {
    this.muffled = { from: this.scriptMuffle, to: Math.max(0, Math.min(1, amount)), ms, at: 0 };
  }

  volume(what: SoundGroup | "master"): number {
    return this.settings()[what];
  }

  setVolume(what: SoundGroup | "master", volume: number): void {
    this.saveVolume(what, volume);
  }

  get currentMusic(): string {
    return this.musicPlayer.wanted;
  }

  // ── what the game tells it ──────────────────────────────────────────────────────────────────

  /** The browser lets a page make sound once the player has clicked or pressed a key. */
  get running(): boolean {
    return this.context.state === "running";
  }

  enterMap(audio: MapAudio | undefined): void {
    this.scape.enterMap(audio);
    this.fade = ENTER_FADE;
    for (const s of this.started) {
      // The entity it came from is gone with its map: the sound ends where it was.
      s.from = null;
      if (s.byEvent && s.voice.playing && this.loops(s.id)) s.voice.stop(300);
    }
  }

  cue(cue: UiCue): void {
    const sound = this.settings()[CUE_SETTING[cue]];
    if (sound) this.start(sound, { volume: 1, pitch: 1, from: null, bus: "ui", loop: false, byEvent: false });
  }

  setMenuOpen(open: boolean): void {
    this.menuOpen = open;
  }

  /** A dialogue box or a choice is open. */
  setTalking(talking: boolean): void {
    if (this.talking && !talking) this.talkLeft = TALK_HOLD;
    this.talking = talking;
  }

  /** A sprite of the running map showed this frame of its clip. */
  clipFrame(entity: Entity, sounds: readonly ClipSound[] | undefined, frame: number): void {
    for (const s of sounds ?? []) if (s.frame === frame) this.start(s.sound, { volume: s.volume ?? 1, pitch: 1, from: entity, reach: CLIP_REACH, loop: false, byEvent: false });
  }

  update(frame: AudioFrame): void {
    this.frame = frame;
    const settings = this.settings();
    this.applyVolumes();
    const feet = this.feetOf(frame);
    this.hearing = { ear: { x: feet.x, y: feet.y - EAR_HEIGHT }, viewX: frame.view.x, halfView: frame.view.width / 2, pan: settings.pan, isWall: frame.isWall };

    this.applyTracks();
    this.world.update(this.sounds(frame), this.hearing);
    this.placeStarted(this.hearing);
    this.footsteps(frame, settings);
    this.bump(frame, settings);

    this.talkLeft = Math.max(0, this.talkLeft - frame.delta);
    this.mixer.duck(this.talking || this.talkLeft > 0 ? settings.duck : 1);
    this.muffled.at += frame.delta;
  }

  destroy(): void {
    for (const s of this.started) s.voice.stop(0);
    this.world.destroy();
    this.musicPlayer.destroy();
    this.ambiencePlayer.destroy();
    this.mixer.destroy();
  }

  // ── inside ──────────────────────────────────────────────────────────────────────────────────

  private get scriptMuffle(): number {
    const { from, to, ms, at } = this.muffled;
    return ms <= 0 ? to : from + (to - from) * Math.min(1, at / ms);
  }

  private feetOf(frame: AudioFrame): SoundPoint {
    const t = frame.player === undefined ? undefined : frame.world.getComponent(frame.player, TransformComponent);
    return t ? { x: t.x, y: t.y } : { x: frame.view.x, y: frame.view.y + EAR_HEIGHT };
  }

  private known(sound: string): boolean {
    if (sound === "" || this.has(sound)) return sound !== "";
    void this.bank.load(sound); // says once that it is missing
    return false;
  }

  private applyVolumes(): void {
    const s = this.settings();
    for (const key of ["master", "music", "sounds", "ambience", "voices"] as const) this.mixer.setVolume(key, s[key]);
  }

  /** Music, ambience, echo and muffling as they should be now. */
  private applyTracks(): void {
    const { frame } = this;
    if (!frame) return;
    const now = this.scape.now(frame.profile, this.zones(frame));
    const fade = this.fade ?? (this.profile !== frame.profile ? PROFILE_FADE : ENTER_FADE);
    this.fade = null;
    this.profile = frame.profile;
    this.musicPlayer.play(now.music, fade);
    this.ambiencePlayer.play(now.ambience, fade);
    this.mixer.echo(now.echo, now.echoAmount);
    this.mixer.muffle(Math.max(now.muffle, this.scriptMuffle, this.menuOpen && this.settings().menuMuffle ? MENU_MUFFLE : 0));
  }

  private zones(frame: AudioFrame) {
    const feet = this.feetOf(frame);
    return frame.world.view(TransformComponent, SoundZoneComponent, AreaComponent).flatMap(([entity, t, zone, area]) =>
      // the feet stand on the bottom edge of their tile: a little above it is inside it
      entityShown(frame.world, entity) && isInField(fieldOfArea(area, t), { x: feet.x - t.x, y: feet.y - 4 - t.y }) ? [zone.props] : [],
    );
  }

  private sounds(frame: AudioFrame): WorldSound[] {
    return [{ key: frame.map, world: frame.world }, ...frame.around].flatMap(({ key, world }) =>
      world.view(TransformComponent, SoundComponent).map(([entity, t, sound]) => {
        const area = sound.props.from === "area" ? world.getComponent(entity, AreaComponent) : undefined;
        return {
          key: `${key}/${world.getComponent(entity, EntityInfoComponent)?.editorId || `#${entity}`}`,
          props: sound.props,
          x: t.x,
          y: t.y,
          field: area ? fieldOfArea(area, t) : null,
          playing: sound.playing && entityShown(world, entity),
          starts: sound.starts,
        };
      }),
    );
  }

  private pointOf(from: Entity | SoundPoint): SoundPoint | null {
    if (typeof from !== "number") return from;
    const t = this.frame?.world.getComponent(from, TransformComponent);
    return t ? { x: t.x, y: t.y - EAR_HEIGHT } : null;
  }

  /** Starts a sound now, or when it is loaded if that is soon. */
  private start(
    sound: string,
    o: { volume: number; pitch: number; from: Entity | SoundPoint | null; reach?: Started["reach"]; bus?: Bus; loop?: boolean; late?: number; byEvent: boolean },
  ): PlayingSound {
    // While the browser still holds sound back nothing is kept for later: it would all play at once.
    if (!this.known(sound) || !this.running) return OVER;
    const entry = this.bank.entry(sound) ?? { ...defaultSoundDef(sound), id: sound };
    const reach = o.reach ?? { inner: 0, outer: 1, walls: false };
    const loop = o.loop ?? entry.loop;
    const begin = (buffer: AudioBuffer): Voice | null => {
      const placed = this.heard(o.from, reach);
      if (placed && placed.volume === 0 && !loop) return null; // too far away to be heard
      this.makeRoom(sound, entry.limit);
      const volume = o.volume * entry.volume;
      const voice = this.mixer.play(buffer, {
        bus: o.bus ?? entry.group,
        rate: Math.max(0.05, o.pitch * (1 + (this.random() * 2 - 1) * entry.pitchVary)),
        loop: loop ? { start: entry.loopStart, end: entry.loopEnd } : null,
        volume: volume * (placed?.volume ?? 1),
        ...(placed ? { placed: true, pan: placed.pan, wall: placed.wall } : {}),
      });
      this.started.push({ id: sound, voice, bus: o.bus ?? entry.group, volume, from: o.from, reach, byEvent: o.byEvent });
      return voice;
    };
    const ready = this.bank.ready(sound);
    if (ready) return begin(ready) ?? OVER;

    const asked = performance.now();
    let voice: Voice | null = null;
    let stopped = false;
    let waiting = true;
    const done = this.bank.load(sound).then((buffer) => {
      waiting = false;
      if (!buffer || stopped || (!loop && performance.now() - asked > (o.late ?? LATE))) return;
      voice = begin(buffer);
      return voice?.done;
    });
    return {
      get playing() {
        return waiting ? !stopped : (voice?.playing ?? false);
      },
      done,
      stop: (ms = 0) => {
        stopped = true;
        voice?.stop(ms);
      },
    };
  }

  /** How something from there is heard; null = the same everywhere. */
  private heard(from: Entity | SoundPoint | null, reach: Started["reach"]) {
    const at = from === null ? null : this.pointOf(from);
    return at && this.hearing ? placeSound(at, this.hearing, reach) : null;
  }

  private makeRoom(sound: string, limit: number): void {
    const playing = this.started.filter((s) => s.voice.playing);
    this.started.splice(0, this.started.length, ...playing);
    const same = playing.filter((s) => s.id === sound);
    for (const s of same.slice(0, Math.max(0, same.length - limit + 1))) s.voice.stop(0);
    for (const s of playing.slice(0, Math.max(0, playing.length - MAX_VOICES + 1))) s.voice.stop(0);
  }

  private placeStarted(hearing: Hearing): void {
    for (const s of this.started) {
      if (s.from === null || !s.voice.playing) continue;
      const at = this.pointOf(s.from);
      if (!at) {
        s.from = null; // the entity is gone: it stays where it was
        continue;
      }
      const placed = placeSound(at, hearing, s.reach);
      s.voice.volume = s.volume * placed.volume;
      s.voice.pan = placed.pan;
      s.voice.wall = placed.wall;
    }
  }

  private footsteps(frame: AudioFrame, settings: Readonly<SoundSettings>): void {
    if (settings.steps <= 0) return;
    const walkers = frame.world.view(TransformComponent, GridMovementComponent).flatMap(([entity, t]) => {
      const isPlayer = entity === frame.player;
      if (!isPlayer && !settings.othersSteps) return [];
      if (frame.world.getComponent(entity, PlatformComponent) || !entityShown(frame.world, entity)) return [];
      // A cart or a pushed boulder has no feet: what steps has a walking animation.
      if (!isPlayer && !walks(frame.world.getComponent(entity, AnimatorComponent)?.def)) return [];
      return [{ key: isPlayer ? "player" : String(entity), entity, x: t.x, y: t.y }];
    });
    const tile = 32;
    for (const { walker, sound } of this.steps.update(walkers, (x, y) => frame.groundAt(Math.floor(x / tile), Math.floor((y - 1) / tile)), frame.delta)) {
      const { entity } = walker as (typeof walkers)[number];
      const own = entity === frame.player;
      this.start(sound, { volume: settings.steps, pitch: 1, from: own ? null : entity, reach: STEPS_REACH, loop: false, byEvent: false });
    }
  }

  private bump(frame: AudioFrame, settings: Readonly<SoundSettings>): void {
    this.bumpLeft -= frame.delta;
    if (frame.player === undefined || !settings.bump) return;
    const { world, player } = frame;
    if (!world.getComponent(player, PlayerControlComponent)) return;
    const bumped = !!(world.getComponent(player, GridMovementComponent)?.bumped ?? world.getComponent(player, FreeMovementComponent)?.bumped);
    if (bumped && this.bumpLeft <= 0) {
      this.start(settings.bump, { volume: 1, pitch: 1, from: null, loop: false, byEvent: false });
      this.bumpLeft = BUMP_EVERY;
    } else if (!bumped && this.wasBumped) this.bumpLeft = Math.min(this.bumpLeft, 120);
    this.wasBumped = bumped;
  }
}
