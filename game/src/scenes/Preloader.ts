import { Scene } from "phaser";
import { MAPS } from "@/constants/assets";
import { startMapKey } from "@/world/startMap";
import { MANIFEST_KEYS, resourceKey, resourceUrl, sceneKey, sceneUrl, setGameCommonEvents, setGameDatabase, setGameTilesets } from "@/data/gameData";
import { readSceneFile, readSceneIndex } from "@/world/sceneSpawner";
import { pickedPlayerScene, playerSceneCharacters } from "@/world/playerScene";
import { readResourceIndex } from "@/scripting/data";
import { spriteRegistry } from "@/data/spriteRegistry";
import { CharacterLoader } from "@/sprites/characterLoader";
import { phaserLoaderPort } from "@/sprites/phaserLoaderPort";
import { charactersForMap } from "@/sprites/preloadSets";
import { imagePictureIds, pictureTextureKey, pictureUrl } from "@/world/imageLayers";
import { bootParams } from "@/core/bootParams";
import { settingsStore } from "@/core/SettingsStore";
import { applyFrameRateLimit, type LimitableLoop } from "@/core/frameRate";
import { addUiFont } from "@/ui/font";
import { uiTheme } from "@/ui/theme";
import { gameTexts } from "@/text/GameTexts";
import { startLanguage } from "@/text/language";
import { readShaderManifest, shaderTextKey } from "@/look/shaderManifest";
import { scatterPictures } from "@shared/scatter/exported.ts";

export class Preloader extends Scene {
  constructor() {
    super("Preloader");
  }

  init() {
    this.cameras.main.setBackgroundColor(0xffffff);
  }

  preload() {
    // Manifests (already in the cache, loaded by Boot)
    const loaded = spriteRegistry.load(this.cache.json.get(MANIFEST_KEYS.characters));
    for (const s of loaded.skipped) console.warn(`[Preloader] character "${s.id}" skipped: ${s.reason}`);
    if (loaded.loaded.length === 0) console.warn("[Preloader] no characters in data/characters.json (run `npm run assets:sync`)");
    // Game settings (view size, camera, movement); a missing or damaged file means the defaults
    settingsStore.applyGameSettings(this.cache.json.get(MANIFEST_KEYS.settings));
    applyFrameRateLimit(this.game.loop as unknown as LimitableLoop, bootParams.maxFps ?? settingsStore.display.maxFps);
    setGameDatabase(this.cache.json.get(MANIFEST_KEYS.database));
    setGameCommonEvents(this.cache.json.get(MANIFEST_KEYS.common));
    gameTexts.load(this.cache.json.get(MANIFEST_KEYS.texts));
    gameTexts.setLanguages(settingsStore.text.languages);
    const tilesets = setGameTilesets(this.cache.json.get(MANIFEST_KEYS.tilesets));

    this.load.on("loaderror", (file: { key: string; url: string }) => {
      console.error(`[Preloader] failed to load "${file.key}" (${file.url})`);
    });

    // Character sheets are not queued here: only the characters of the first map load before the game starts
    // (create below); the others load per map or when an event first swaps to them (CharacterLoader).
    this.load.setPath("");

    // Tilesets (Tiled tileset name = texture key)
    for (const tileset of tilesets) this.load.image(tileset.name, tileset.file);

    // User shaders of looks (sources; the Game scene registers their pipelines)
    for (const shader of readShaderManifest(this.cache.json.get(MANIFEST_KEYS.shaders))) this.load.text(shaderTextKey(shader.id), shader.file);

    // Records of the resource tables scripts read (game.resources)
    for (const id of readResourceIndex(this.cache.json.get(MANIFEST_KEYS.resources))) this.load.json(resourceKey(id), resourceUrl(id));

    // What each scene spawns (Spawn Scene, game.spawn)
    for (const id of readSceneIndex(this.cache.json.get(MANIFEST_KEYS.scenes))) this.load.json(sceneKey(id), sceneUrl(id));

    // Maps
    this.load.setPath("");
    MAPS.forEach((map) => {
      this.load.tilemapTiledJSON(map.key, map.url);
    });
  }

  async create() {
    const wanted = startMapKey(MAPS, bootParams).key;
    const first = this.cache.tilemap.get(wanted) ? wanted : MAPS[0].key;
    const raw = this.cache.tilemap.get(first)?.data;
    await uiTheme.start(settingsStore.ui);
    await Promise.all([this.loadPictures(), addUiFont(this), startLanguage(gameTexts, bootParams.language)]);
    // The player scene's characters too (Game Settings › Player scene); the scenes are loaded by now.
    const player = pickedPlayerScene(settingsStore.player.scene, (id) => readSceneFile(this.cache.json.get(sceneKey(id)))?.entities);
    await new CharacterLoader(spriteRegistry, phaserLoaderPort(this)).ensure(charactersForMap(raw, playerSceneCharacters(player)));
    this.scene.start("Game");
  }

  /** The pictures placed on image layers and scattered, one texture per file for every map (crops are frames of it, see world/imageLayers.ts). */
  private loadPictures(): Promise<void> {
    const ids = new Set<string>();
    for (const map of MAPS) {
      const raw = this.cache.tilemap.get(map.key)?.data;
      for (const id of [...imagePictureIds(raw), ...scatterPictures(raw).graphics]) ids.add(id);
    }
    const missing = [...ids].filter((id) => !this.textures.exists(pictureTextureKey(id)));
    if (missing.length === 0) return Promise.resolve();
    this.load.setPath("");
    for (const id of missing) this.load.image(pictureTextureKey(id), pictureUrl(id));
    return new Promise((resolve) => {
      this.load.once("complete", () => resolve());
      this.load.start();
    });
  }
}
