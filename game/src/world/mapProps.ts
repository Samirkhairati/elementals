// What a map says about itself beyond its layers (Tiled map properties written by shared/mapExport.ts): its real size
// in pixels when it is not a whole number of tiles, and its settings (the player's draw depth, which is also the
// depth y-sorted pictures sort at). Pure, so it is tested without Phaser.

import { mapPixelSize } from "@shared/mapSize.ts";
import { cleanMapAudio, type MapAudio } from "@shared/audio.ts";
import type { SunOverride } from "@shared/script/types.ts";
import { cleanMapSun } from "@shared/sun.ts";
import { GAME_CONSTANTS } from "@/constants/game";
import { finiteOrUndefined as num, isRecord, tiledProps } from "./tiledRaw";

export interface MapProps {
  /** The map's size in pixels (camera bounds, walkable area). */
  pixelWidth: number;
  pixelHeight: number;
  /** Draw depth of the player and of y-sorted pictures. */
  playerZ: number;
  /** The map's own light; absent = the game settings'. */
  sun?: SunOverride;
  /** Its music, ambience and echo. */
  audio?: MapAudio;
}

/** A property the exporter writes as JSON, cleaned. */
function fromJson<T>(value: unknown, clean: (raw: unknown) => T | undefined): T | undefined {
  if (typeof value !== "string") return undefined;
  try {
    return clean(JSON.parse(value));
  } catch {
    return undefined;
  }
}

/** The map's name as the editor shows it (the `name` property the exporter writes), else its id (the file name). */
export function mapTitle(raw: unknown, id: string): string {
  const name = tiledProps(raw).name;
  return typeof name === "string" && name.trim() ? name.trim() : id;
}

export function readMapProps(raw: unknown): MapProps {
  const map = isRecord(raw) ? raw : {};
  const props = tiledProps(map);
  const width = num(map.width) ?? 1;
  const height = num(map.height) ?? 1;
  const size = mapPixelSize({ width, height, pixelWidth: num(props.pixelWidth), pixelHeight: num(props.pixelHeight) });
  const sun = fromJson(props.sun, cleanMapSun);
  const audio = fromJson(props.audio, cleanMapAudio);
  return { pixelWidth: size.width, pixelHeight: size.height, playerZ: num(props.playerZ) ?? GAME_CONSTANTS.PLAYER_DEPTH, ...(sun ? { sun } : {}), ...(audio ? { audio } : {}) };
}
