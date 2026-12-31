// The whole of the game's sound over a real world: commands, scripts, music, zones, footsteps. Web Audio is test/fakeAudio.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanMapAudio } from "@shared/audio.ts";
import { defaultGameSettings } from "@shared/gameSettings.ts";
import { createDefaultComponent } from "@shared/engine/index.ts";
import { defineScript, type GameApi, type NodeRef } from "@shared/script/index.ts";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import type { Entity } from "@/ecs/Entity";
import { AnimatorComponent } from "@/ecs/components/AnimatorComponent";
import { heroDef } from "@/test/characters";
import { FakeContext, fakeSounds, settle } from "@/test/fakeAudio";
import { cmd } from "@/test/rig";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";
import { GameAudio, type AudioFrame } from "./GameAudio";
import { savedVolumes, setVolume } from "./volumes";
import { settingsStore, SettingsStore } from "@/core/SettingsStore";

const SOUNDS = {
  "sfx/door": { seconds: 2 },
  "sfx/alarm": { seconds: 1, loop: true },
  "sfx/bump": {},
  "ui/move": {},
  "world/fire": { seconds: 4 },
  "steps/grass": { seconds: 0.1 },
  "steps/stone": { seconds: 0.1 },
  "jingles/item": { seconds: 3 },
  "music/town": { seconds: 30 },
  "music/night": { seconds: 30 },
  "music/boss": { seconds: 30 },
  "ambience/wind": { seconds: 20 },
};

let rig: ScriptRig;
let context: FakeContext;
let audio: GameAudio;
let player: Entity;
let warnings: string[];
let settings = defaultGameSettings().sound;
let grabbed: { game: GameApi; node: NodeRef } | null = null;
const grab = defineScript({
  ready() {
    grabbed = { game: this.game, node: this.node };
  },
});

beforeEach(async () => {
  grabbed = null;
  settings = { ...defaultGameSettings().sound, master: 1, music: 1, sounds: 1, ambience: 1, voices: 1, steps: 0.5, bump: "sfx/bump", menuMove: "ui/move" };
  rig = makeScriptRig({ scripts: { "t/g": grab } });
  context = new FakeContext();
  const sounds = fakeSounds(SOUNDS, { kinds: { grass: ["steps/grass"] }, other: ["steps/stone"] });
  warnings = sounds.warnings;
  audio = new GameAudio({ context: context.asContext, manifest: sounds.manifest, ports: sounds.ports, settings: () => settings, setVolume: (what, v) => (settings = { ...settings, [what]: v }), random: () => 0.5 });
  rig.runtime.audio = audio;
  await audio.bank.preload();
  player = rig.addPlayer(10, 10);
  tick();
});
afterEach(() => rig.dispose());

function tick(over: Partial<AudioFrame> = {}, delta = 16): void {
  const t = rig.world.getComponent(player, TransformComponent)!;
  audio.update({ delta, map: "m", world: rig.world, around: [], player, view: { x: t.x, y: t.y, width: 640 }, isWall: () => false, groundAt: () => "", profile: null, ...over });
}
const moveTo = (col: number, row = 10) => Object.assign(rig.world.getComponent(player, TransformComponent)!, { x: col * 32 + 16, y: (row + 1) * 32 });

describe("the audio commands", () => {
  it("Play Sound: everywhere, or from a node with its distance and side", async () => {
    rig.add({ id: "door", col: 13, row: 10 });
    await rig.runCommands([cmd("playSound", { sound: "sfx/door", volume: 0.5, pitch: 2 })])!.done;
    expect(context.last("sfx/door")).toMatchObject({ volume: 0.5, pan: undefined, playbackRate: { value: 2 } });
    await rig.runCommands([cmd("playSound", { sound: "sfx/door", from: "node", target: { entity: "door" }, radius: 6 })])!.done;
    const far = context.last("sfx/door");
    expect(far.volume).toBeCloseTo((1 - (3 - 1.5) / 4.5) ** 2);
    expect(far.pan).toBeCloseTo((96 / 320) * 0.6);
    // it is followed while it plays
    moveTo(13);
    tick();
    expect([far.volume, far.pan]).toEqual([1, 0]);
  });

  it("Play Sound out of its reach plays nothing", async () => {
    rig.add({ id: "door", col: 40, row: 10 });
    await rig.runCommands([cmd("playSound", { sound: "sfx/door", from: "node", target: { entity: "door" }, wait: true })])!.done;
    expect(context.sources).toHaveLength(0);
  });

  it("waits for the end when asked, never for a sound that repeats", async () => {
    let done = false;
    void rig.runCommands([cmd("playSound", { sound: "sfx/door", wait: true })])!.done.then(() => (done = true));
    await rig.advance(32);
    expect(done).toBe(false);
    context.advance(2);
    await rig.advance(32);
    expect(done).toBe(true);
    await rig.runCommands([cmd("playSound", { sound: "sfx/alarm", wait: true })])!.done;
    expect(context.heard).toEqual(["sfx/alarm"]);
    await rig.runCommands([cmd("stopSound", { sound: "sfx/alarm", fadeMs: 0 })])!.done;
    context.advance(0.1);
    expect(context.heard).toEqual([]);
  });

  it("Play Music, Stop Music, Map Music, Play Ambience", async () => {
    audio.enterMap(cleanMapAudio({ music: "music/town", ambience: "ambience/wind" }));
    tick();
    await settle();
    expect(context.heard.sort()).toEqual(["ambience/wind", "music/town"]);
    const now = async (type: string, params = {}) => {
      await rig.runCommands([cmd(type, params)])!.done;
      await settle();
      context.advance(2);
      return context.heard.sort();
    };
    expect(await now("playMusic", { track: "music/boss" })).toEqual(["ambience/wind", "music/boss"]);
    expect(await now("stopMusic")).toEqual(["ambience/wind"]);
    expect(await now("playAmbience", { sound: "" })).toEqual([]);
    expect(await now("mapMusic")).toEqual([]); // the next frame starts it, by the time profile of then
    tick();
    await settle();
    expect(context.heard.sort()).toEqual(["ambience/wind", "music/town"]);
  });

  it("Play Jingle: the music rests for it and goes on where it was", async () => {
    audio.enterMap(cleanMapAudio({ music: "music/town" }));
    tick();
    await settle();
    context.advance(10);
    let done = false;
    void rig.runCommands([cmd("playJingle", { sound: "jingles/item" })])!.done.then(() => (done = true));
    await settle();
    context.advance(1);
    expect(context.heard).toEqual(["jingles/item"]);
    context.advance(2);
    await rig.advance(16);
    await settle();
    expect(done).toBe(true);
    expect(context.heard).toEqual(["music/town"]);
    expect(context.last("music/town").offset).toBeCloseTo(10);
  });

  it("Node Sound starts, stops and switches over a node's Sound", async () => {
    const fire = createDefaultComponent("Sound", { sound: "world/fire", playing: false });
    const e = rig.add({ id: "fire", col: 10, row: 10, components: { Sound: fire } });
    tick();
    expect(context.heard).toEqual([]);
    const run = async (mode: string) => {
      await rig.runCommands([cmd("nodeSound", { target: { entity: "fire" }, mode })])!.done;
      tick();
      context.advance(0.2);
      return context.heard;
    };
    expect(await run("start")).toEqual(["world/fire"]);
    expect(await run("toggle")).toEqual([]);
    expect(await run("toggle")).toEqual(["world/fire"]);
    expect(await run("stop")).toEqual([]);
    expect(audio.node(player, true)).toBe(false);
    expect(e).toBeDefined();
  });

  it("says once what is missing, and does without sound where there is none", async () => {
    await rig.runCommands([cmd("playSound", { sound: "nope" }), cmd("playSound", { sound: "nope" }), cmd("playMusic", { track: "nope" })])!.done;
    await settle();
    expect(warnings).toHaveLength(1);
    rig.runtime.audio = null;
    expect(await rig.runCommands([cmd("playSound", { sound: "sfx/door" }), cmd("playJingle", { sound: "sfx/door" })])!.done).toBe("completed");
    expect(rig.warnings.filter((w) => w.includes("has no sound"))).toHaveLength(2);
  });

  it("before the first key nothing is kept to play later, but the music begins", async () => {
    context.state = "suspended";
    audio.enterMap(cleanMapAudio({ music: "music/town" }));
    tick();
    await rig.runCommands([cmd("playSound", { sound: "sfx/door", wait: true }), cmd("playJingle", { sound: "jingles/item" })])!.done;
    await settle();
    expect(context.heard).toEqual(["music/town"]);
  });
});

describe("game.audio", () => {
  it("plays, stops and knows what is playing", async () => {
    rig.add({ id: "n", col: 10, row: 12, sprite: false, collider: false, script: { script: "t/g" } });
    await rig.frames(1);
    const { game, node } = grabbed!;
    const door = game.audio.play("sfx/door", { from: node });
    expect(door.playing).toBe(true);
    door.stop(0);
    expect(door.playing).toBe(false);
    await door.done;
    game.audio.play("sfx/door", { from: { col: 12, row: 9 } });
    expect(context.last("sfx/door").pan).toBeGreaterThan(0);
    game.audio.music("music/boss");
    expect(game.audio.currentMusic).toBe("music/boss");
    game.audio.music(null);
    expect(game.audio.currentMusic).toBeNull();
    game.audio.setVolume("music", 0.25);
    expect([game.audio.volume("music"), settings.music]).toEqual([0.25, 0.25]);
    expect(game.audio.node(node)).toBe(false);
    expect(game.audio.play("nope").playing).toBe(false);
  });

  it("muffles over time", () => {
    const cutoff = () => (audio.mixer as unknown as { tone: { frequency: { value: number } } }).tone.frequency.value;
    audio.muffle(1, 1000);
    tick({}, 500);
    tick({}, 500);
    const half = cutoff();
    tick({}, 500);
    expect(half).toBeLessThan(20000);
    expect(half).toBeGreaterThan(321);
    expect(cutoff()).toBeCloseTo(320);
    audio.muffle(0);
    audio.setMenuOpen(true);
    tick();
    expect(cutoff()).toBeLessThan(3000);
    settings = { ...settings, menuMuffle: false };
    tick();
    expect(cutoff()).toBe(20000);
  });
});

describe("the map", () => {
  it("another map with the same music does not start it again; one with none keeps it", async () => {
    for (const map of [{ music: "music/town" }, { music: "music/town", echo: "cave" }, undefined]) {
      audio.enterMap(cleanMapAudio(map));
      tick();
      await settle();
      context.advance(3);
    }
    expect(context.sources).toHaveLength(1);
    expect(audio.currentMusic).toBe("music/town");
  });

  it("goes by the time profile", async () => {
    audio.enterMap(cleanMapAudio({ music: "music/town", profiles: { night: { music: "music/night" } } }));
    tick();
    tick({ profile: "night" });
    expect(audio.currentMusic).toBe("music/night");
    tick();
    expect(audio.currentMusic).toBe("music/town");
  });

  it("Map's Music right after a change of the time profile starts the new profile's track alone", async () => {
    audio.enterMap(cleanMapAudio({ music: "music/town", profiles: { night: { music: "music/night" } } }));
    tick();
    audio.music("music/boss");
    await settle();
    const before = context.sources.length;
    audio.mapMusic(0); // an event set the profile to night in the same frame
    tick({ profile: "night" });
    await settle();
    expect(context.sources.slice(before).map((s) => s.buffer?.name)).toEqual(["music/night"]);
  });

  it("a looping sound an event started ends with its map, a door closing behind the player does not", async () => {
    audio.play("sfx/alarm");
    audio.play("sfx/door");
    audio.enterMap(undefined);
    context.advance(0.5);
    expect(context.heard).toEqual(["sfx/door"]);
  });

  it("a Sound Zone: its music while the player stands in its Area", async () => {
    rig.add({ id: "shop", col: 10, row: 10, sprite: false, collider: false, area: { width: 64, height: 64 }, components: { SoundZone: createDefaultComponent("SoundZone", { music: "music/boss", echo: "hall" }) } });
    audio.enterMap(cleanMapAudio({ music: "music/town" }));
    tick();
    expect(audio.currentMusic).toBe("music/boss");
    moveTo(14);
    tick();
    expect(audio.currentMusic).toBe("music/town");
  });

  it("the sounds of a connected map are heard over the border", () => {
    const next = makeScriptRig({});
    next.add({ id: "fire", col: 11, row: 10, components: { Sound: createDefaultComponent("Sound", { sound: "world/fire" }) } });
    tick({ around: [{ key: "next", world: next.world }] });
    expect(context.heard).toEqual(["world/fire"]);
    next.dispose();
  });
});

describe("the player", () => {
  function walk(ground: string, pixels = 128, over: Partial<AudioFrame> = {}) {
    const t = rig.world.getComponent(player, TransformComponent)!;
    for (let i = 0; i < pixels; i += 2) {
      t.x += 2;
      tick({ groundAt: () => ground, ...over });
      context.advance(0.016);
    }
  }

  it("makes the steps of the ground it walks on, the same everywhere", () => {
    walk("grass");
    expect(context.sources.map((s) => s.buffer?.name)).toEqual(["steps/grass", "steps/grass", "steps/grass", "steps/grass"]);
    expect(context.last("steps/grass")).toMatchObject({ volume: 0.5, pan: undefined });
    walk("path", 32);
    expect(context.last("steps/stone")).toBeDefined();
  });

  it("others are heard where they walk, unless that is off", () => {
    const npc = rig.add({ id: "npc", col: 12, row: 10, movement: { controller: "none" } });
    const t = rig.world.getComponent(npc, TransformComponent)!;
    const go = () => {
      for (let i = 0; i < 32; i++) {
        t.x += 2;
        tick();
      }
    };
    const animator = rig.world.getComponent(npc, AnimatorComponent)!;
    animator.def = null; // a cart: nothing walks in its pictures
    go();
    expect(context.sources).toHaveLength(0);
    animator.def = heroDef();
    go();
    expect(context.last("steps/stone").pan).toBeGreaterThan(0);
    const before = context.sources.length;
    settings = { ...settings, othersSteps: false };
    go();
    expect(context.sources).toHaveLength(before);
  });

  it("bumps now and then while it pushes against a wall", () => {
    const grid = rig.world.getComponent(player, GridMovementComponent)!;
    grid.bumped = { col: 11, row: 10 };
    for (let i = 0; i < 60; i++) tick(); // ~ 1 s
    expect(context.sources.filter((s) => s.buffer?.name === "sfx/bump")).toHaveLength(3);
  });
});

describe("menus, dialogues and animations", () => {
  it("the sound of a menu, none when none is set", () => {
    audio.cue("move");
    audio.cue("close");
    expect(context.heard).toEqual(["ui/move"]);
  });

  it("the music goes down in a dialogue and stays there between two boxes", () => {
    const duck = () => (audio.mixer as unknown as { duckGain: { gain: { value: number } } }).duckGain.gain.value;
    audio.setTalking(true);
    tick();
    expect(duck()).toBe(0.5);
    audio.setTalking(false);
    tick();
    expect(duck()).toBe(0.5);
    tick({}, 300);
    tick();
    expect(duck()).toBe(1);
  });

  it("a clip's sound plays on its frame, from who shows it", () => {
    const npc = rig.add({ id: "npc", col: 13, row: 10 });
    const sounds = [{ frame: 2, sound: "sfx/door", volume: 0.5 }];
    for (const frame of [0, 1, 2, 3]) audio.clipFrame(npc, sounds, frame);
    audio.clipFrame(npc, undefined, 2);
    expect(context.sources).toHaveLength(1);
    expect(context.last("sfx/door").pan).toBeGreaterThan(0);
  });

  it("the same sound at most as often as it may", () => {
    for (let i = 0; i < 9; i++) audio.play("sfx/door");
    context.advance(0.1);
    expect(context.heard).toHaveLength(4);
  });
});

describe("the player's volumes", () => {
  it("are kept over the project's; a damaged store is none", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(savedVolumes(store)).toEqual({});
    setVolume(settingsStore as SettingsStore, "music", 0.333, store);
    setVolume(settingsStore as SettingsStore, "master", 7, store);
    expect(settingsStore.sound).toMatchObject({ music: 0.33, master: 1 });
    expect(savedVolumes(store)).toEqual({ music: 0.33, master: 1 });
    kept.set("elementals.volumes", '{"music":5,"sounds":"x"');
    expect(savedVolumes(store)).toEqual({});
    settingsStore.applyGameSettings(null);
  });
});
