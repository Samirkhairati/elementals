import { Scene } from "phaser";
import { GAME_CONSTANTS } from "@/constants/game";
import { settingsStore } from "@/core/SettingsStore";
import { gameData } from "@/data/gameData";
import {
  MapParser,
  TilesetManager,
  LayerManager,
  PhaserTilemapAdapter,
} from "@/world/tilemap";
import { CollisionSystem } from "@/world/CollisionSystem";
import { readCollisionShapes } from "@/world/collisionShapes";
import { readMapProps, type MapProps } from "@/world/mapProps";
import { readTerrain, type TerrainGrid } from "@/world/terrain";
import { readTileData, type TileDataGrid, type TileValue } from "@/world/tileData";
import { AnimatedTiles, applyTileTints, readTileAnimations, type TileLayerLike } from "@/world/tileLayers";
import { cameraBounds, cameraLimits } from "@shared/engine/camera.ts";

export class MapSystem {
  private scene: Scene;
  private layerManager: LayerManager;
  private tilesetManager: TilesetManager;
  private adapter: PhaserTilemapAdapter;
  private collisionSystem: CollisionSystem;
  private currentMap: Phaser.Tilemaps.Tilemap | null = null;
  private gridGraphics: Phaser.GameObjects.Graphics | null = null;
  private currentProps: MapProps | null = null;
  private currentTerrain: TerrainGrid = readTerrain(null);
  private currentTileData: TileDataGrid = readTileData(null);
  /** The map's animated tiles (Phaser does not play them). */
  private readonly animatedTiles = new AnimatedTiles();

  constructor(scene: Scene) {
    this.scene = scene;
    this.layerManager = new LayerManager();
    this.tilesetManager = new TilesetManager();
    this.collisionSystem = new CollisionSystem();
    this.adapter = new PhaserTilemapAdapter(this.scene, this.tilesetManager, this.layerManager);
    
    this.registerTilesets();
  }

  private registerTilesets() {
    // Tiled tileset name = Phaser texture key, for every tileset listed in data/tilesets.json
    gameData.tilesets.forEach(({ name }) => {
      this.tilesetManager.registerTileset(name, name);
    });
  }

  public loadMap(mapKey: string): Phaser.Tilemaps.Tilemap {
    // Cleanup old map
    this.adapter.destroyMap();

    const rawData = this.scene.cache.tilemap.get(mapKey).data;
    const parsedData = MapParser.parse(rawData);
    this.currentProps = readMapProps(rawData);

    this.currentMap = this.adapter.createTilemapFromLoadedJson(mapKey, parsedData);

    // The TileSet's tints and animations (world/tileLayers.ts).
    this.animatedTiles.clear();
    const animations = readTileAnimations(rawData);
    for (const layerData of parsedData.layers) {
      if (layerData.type !== "tilelayer" || layerData.name === "collision") continue;
      const layer = this.adapter.tileLayers.get(layerData.name) as unknown as TileLayerLike | undefined;
      if (!layer) continue;
      applyTileTints(layer, layerData.properties, layerData.width ?? 0);
      this.animatedTiles.track(layer, animations);
    }

    // Wire up collision system (the walkable area is the map's real size, which can be less than whole tiles)
    this.collisionSystem.setMap(this.currentMap, { width: this.currentProps.pixelWidth, height: this.currentProps.pixelHeight });

    this.collisionSystem.setShapes(readCollisionShapes(rawData));
    // The kinds of the old Terrain node, else the tiles' `ground` custom data (docs/tilesets.md).
    const nodeTerrain = readTerrain(rawData);
    const tileData = readTileData(rawData);
    this.currentTileData = tileData;
    this.currentTerrain = {
      kindAt: (col, row) => {
        const kind = nodeTerrain.kindAt(col, row);
        if (kind) return kind;
        const ground = tileData.valueAt(col, row, "ground");
        return typeof ground === "string" ? ground : "";
      },
    };

    this.updateWorldBounds();
    this.renderDebugGrid();

    return this.currentMap;
  }

  /** The map's size in pixels (null before a map is loaded). */
  public pixelSize(): { width: number; height: number } | null {
    if (!this.currentMap) return null;
    return { width: this.currentProps?.pixelWidth ?? this.currentMap.widthInPixels, height: this.currentProps?.pixelHeight ?? this.currentMap.heightInPixels };
  }

  private updateWorldBounds() {
    const size = this.pixelSize();
    if (!size) return;
    // A map smaller than the screen sits in the middle of it (the camera cannot scroll on that axis); the Game scene's
    // camera narrows this to a Camera's box and its zoom.
    const b = cameraBounds(cameraLimits(null, size), settingsStore.view);
    this.scene.cameras.main.setBounds(b.x, b.y, b.width, b.height);
  }

  /** Draws the debug grid or takes it away when the debug settings changed since. */
  public refreshDebugGrid() {
    if (this.wantsDebugGrid() !== (this.gridGraphics !== null)) this.renderDebugGrid();
  }

  private wantsDebugGrid(): boolean {
    return settingsStore.debug.enabled && settingsStore.debug.showGrid && this.currentMap !== null;
  }

  private renderDebugGrid() {
    this.gridGraphics?.destroy();
    this.gridGraphics = null;
    if (!this.wantsDebugGrid() || !this.currentMap) return;

    this.gridGraphics = this.scene.add.graphics();
    this.gridGraphics.setDepth(100);
    this.gridGraphics.lineStyle(1, 0xffffff, 0.1);
    
    const widthInPixels = this.currentMap.widthInPixels;
    const heightInPixels = this.currentMap.heightInPixels;
    const tileSize = GAME_CONSTANTS.TILE_SIZE;

    for (let x = 0; x <= widthInPixels; x += tileSize)
      this.gridGraphics.lineBetween(x, 0, x, heightInPixels);
    for (let y = 0; y <= heightInPixels; y += tileSize)
      this.gridGraphics.lineBetween(0, y, widthInPixels, y);
  }

  get map() { return this.currentMap; }
  /** The loaded map's tile layers by name (those of smaller cells sit in tilemaps of their own). */
  get tileLayers(): ReadonlyMap<string, Phaser.Tilemaps.TilemapLayer> { return this.adapter.tileLayers; }
  /** The loaded map's size in pixels and settings. */
  get props(): MapProps | null { return this.currentProps; }
  get collisions() { return this.collisionSystem; }
  /** The tilesets known to the game (the connected maps build their tile layers with them). */
  get tilesets(): TilesetManager { return this.tilesetManager; }
  /** The loaded map's terrain kinds (On Terrain). */
  get terrain(): TerrainGrid { return this.currentTerrain; }
  /** A custom data layer's value of the topmost tile at a cell (undefined = none). */
  tileData(col: number, row: number, name: string): TileValue | undefined { return this.currentTileData.valueAt(col, row, name); }
  /** Plays the animated tiles; the Game scene calls it every frame. */
  update(delta: number): void { this.animatedTiles.update(delta); }
}
