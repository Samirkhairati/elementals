// Tilesets, sprites and database are NOT listed here: they come from the generated manifests under
// public/data (sprites.json, tilesets.json, database.json), loaded by the Boot/Preloader scenes.
// Only the maps are discovered by the bundler (file base name = map id).

import { bootParams } from '@/core/bootParams';
import { withPlayMap, type MapEntry } from '@/world/startMap';

const mapFiles = import.meta.glob('../../public/data/maps/*.json');

// The map ids in a stable order (the first one is where the game starts without ?map=). The names shown in the map
// switcher come from the maps themselves (`mapTitle`, the name the editor shows). With ?scene=<id> the scene's play map is one
// of them too (world/startMap.ts).
export const MAPS: MapEntry[] = withPlayMap(
    Object.keys(mapFiles).map(path => {
        const key = path.split('/').pop()!.replace('.json', '');
        return { key, url: `data/maps/${key}.json` };
    }).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true, sensitivity: 'base' })),
    bootParams.scene,
);
