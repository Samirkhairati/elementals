import { Scene } from "phaser";
import type { TilemapData } from "@/world/tilemap/interfaces";
import { TilesetManager } from "@/world/tilemap/TilesetManager";
import { LayerManager } from "@/world/tilemap/LayerManager";
import { GameLayer } from "@/world/tilemap/GameLayer";
import { MapTilemaps } from "@/world/tilemap/fineMaps";
import { layerDepth } from "@/ecs/depth";

export class PhaserTilemapAdapter {
  private scene: Scene;
  private maps: MapTilemaps | null = null;
  /** The drawn tile layers of the current map by name, whatever tilemap they sit in (world/tilemap/fineMaps.ts). */
  readonly tileLayers = new Map<string, Phaser.Tilemaps.TilemapLayer>();
  private tilesetManager: TilesetManager;
  private layerManager: LayerManager;

  constructor(
    scene: Scene,
    tilesetManager: TilesetManager,
    layerManager: LayerManager,
  ) {
    this.scene = scene;
    this.tilesetManager = tilesetManager;
    this.layerManager = layerManager;
  }

  /**
   * The core method linking the decoupled architecture into Phaser's tilemap system.
   *
   * @param mapKey The string key assigned to the mapped JSON data via Phaser loader.
   * @param mapData Expected to be normalized MapParser.parse() output or Phaser's MapData internally
   */
  createTilemapFromLoadedJson(
    mapKey: string,
    mapData: TilemapData,
  ): Phaser.Tilemaps.Tilemap {
    // Rely on Phaser for the core performance rendering pipeline
    // (TileMaps of 16 or 8 px cells get a tilemap of their own beside the map's)
    const maps = new MapTilemaps(this.scene, mapKey, mapData, this.tilesetManager);
    this.maps = maps;
    this.tileLayers.clear();

    // Iteratively build layers wrapped within the GameLayer structure
    // Tiled data layers dictate our rendering loops
    mapData.layers.forEach((layerData, topIndex) => {
      // By checking type we support extendibility (e.g object groups later)
      if (layerData.type === "tilelayer") {
        const phaserLayer = maps.createLayer(layerData);

        if (phaserLayer) {
          this.tileLayers.set(layerData.name, phaserLayer);
          phaserLayer.setAlpha(layerData.opacity ?? 1);
          // The collision layer is data for the CollisionSystem, never drawn.
          phaserLayer.setVisible(layerData.name !== "collision" && (layerData.visible ?? true));

          // Depth = the layer's `z` (0 without one); layers of the same z keep the editor's order (`layerDepth`).
          const zProp = layerData.properties?.find((p) => p.name === "z");
          phaserLayer.setDepth(layerDepth(typeof zProp?.value === "number" ? zProp.value : 0, topIndex));

          const gameLayer = new GameLayer(layerData.name, phaserLayer);
          this.layerManager.addLayer(layerData.name, gameLayer);
        } else {
          console.warn(
            `PhaserTilemapAdapter: Failed creating Phaser layer for '${layerData.name}'`,
          );
        }
      } else if (layerData.type === "objectgroup") {
        console.log(
          `PhaserTilemapAdapter: Identified object layer '${layerData.name}' - object spawning system pending implementation.`,
        );
      }
    });

    return maps.main;
  }

  getPhaserMap(): Phaser.Tilemaps.Tilemap | null {
    return this.maps?.main ?? null;
  }

  /** Destroys the current map's tilemaps and their layers. */
  destroyMap(): void {
    this.maps?.destroy();
    this.maps = null;
    this.tileLayers.clear();
  }
}
