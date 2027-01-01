import { Scene } from "phaser";
import { MANIFEST_KEYS, MANIFEST_URLS } from "@/data/gameData";
import { closeTileSeams } from "@/world/tilemap/tileSeams";

export class Boot extends Scene {
  constructor() {
    super("Boot");
  }

  init() {
    if (this.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) closeTileSeams(this.renderer);
  }

  preload() {
    // The Boot scene loads the generated manifests (written by `npm run assets:sync`); the Preloader
    // then queues every texture they describe.
    this.load.setPath("");
    this.load.json(MANIFEST_KEYS.characters, MANIFEST_URLS.characters);
    this.load.json(MANIFEST_KEYS.database, MANIFEST_URLS.database);
    this.load.json(MANIFEST_KEYS.tilesets, MANIFEST_URLS.tilesets);
    this.load.json(MANIFEST_KEYS.common, MANIFEST_URLS.common);
    this.load.json(MANIFEST_KEYS.settings, MANIFEST_URLS.settings);
    this.load.json(MANIFEST_KEYS.looks, MANIFEST_URLS.looks);
    this.load.json(MANIFEST_KEYS.shaders, MANIFEST_URLS.shaders);
    // The enabled plugins with their settings and records (a missing file = the plugins that are on by default)
    this.load.json(MANIFEST_KEYS.plugins, MANIFEST_URLS.plugins);
    // The scripts that live for the whole game, and which resource tables there are (their records load in the Preloader)
    this.load.json(MANIFEST_KEYS.autoloads, MANIFEST_URLS.autoloads);
    // The script packs with their settings (their autoloads are in the autoloads already)
    this.load.json(MANIFEST_KEYS.packs, MANIFEST_URLS.packs);
    this.load.json(MANIFEST_KEYS.resources, MANIFEST_URLS.resources);
    // The scenes the game can spawn (each one's entities load in the Preloader)
    this.load.json(MANIFEST_KEYS.scenes, MANIFEST_URLS.scenes);
    // The map groups: which maps touch, for walking from one into the next (world/connectedMaps.ts)
    this.load.json(MANIFEST_KEYS.mapGroups, MANIFEST_URLS.mapGroups);
    // Every sound and what the project says about it (audio/; the files load when they are needed)
    this.load.json(MANIFEST_KEYS.audio, MANIFEST_URLS.audio);
    // The dialogues and speakers (the translations load with the language, text/language.ts)
    this.load.json(MANIFEST_KEYS.texts, MANIFEST_URLS.texts);
    this.load.on("loaderror", (file: { key: string; url: string }) => {
      console.error(`[Boot] failed to load "${file.key}" (${file.url})`);
    });
  }

  create() {
    this.scene.start("Preloader");
  }
}
