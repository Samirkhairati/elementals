// The art of the map's bridges: the export marks the tile layers and pictures inside a Bridge node with its id (`bridge`). What
// passes under a bridge is drawn below the lowest of them (ecs/bridges.ts `depthUnderBridges`).

import type { World } from "@/ecs/World";
import { BridgeComponent } from "@/ecs/components/BridgeComponent";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { LEVEL_DEPTH } from "@/ecs/bridges";
import { isRecord, rawLayers, tiledProps } from "./tiledRaw";

interface Drawn {
  depth?: number;
  setDepth(depth: number): unknown;
}

/** The art of a map that may be on a bridge. */
export interface BridgeArt {
  tileLayers: ReadonlyMap<string, Drawn>;
  pictures: readonly { image: Drawn; def: { bridge?: string; ySort: boolean } }[];
}

/** Tells every bridge of a loaded map how deep its deck lies, and lifts the art of the higher ones over the lower ones'. */
export function layBridges(world: World, raw: unknown, art: BridgeArt): void {
  const bridges = world.view(BridgeComponent, EntityInfoComponent);
  if (bridges.length === 0) return;
  const parts = new Map<string, Drawn[]>();
  const add = (id: unknown, part: Drawn | undefined) => {
    if (typeof id === "string" && id !== "" && part) parts.set(id, [...(parts.get(id) ?? []), part]);
  };
  for (const layer of rawLayers(raw)) if (isRecord(layer) && layer.type === "tilelayer" && typeof layer.name === "string") add(tiledProps(layer).bridge, art.tileLayers.get(layer.name));
  for (const { image, def } of art.pictures) if (!def.ySort) add(def.bridge, image);
  for (const [, bridge, info] of bridges) {
    let lowest: number | null = null;
    for (const part of parts.get(info.editorId ?? "") ?? []) {
      const depth = (part.depth ?? 0) + (bridge.props.level - 1) * LEVEL_DEPTH;
      if (depth !== part.depth) part.setDepth(depth);
      lowest = Math.min(lowest ?? depth, depth);
    }
    bridge.deckDepth = lowest;
  }
}
