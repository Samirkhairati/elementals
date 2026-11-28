// Tilesets, sprites and database are NOT listed here: they come from the generated manifests under
// public/data (sprites.json, tilesets.json, database.json), loaded by the Boot/Preloader scenes.
// Only the maps are discovered by the bundler (file base name = map id).

const mapFiles = import.meta.glob('../../public/data/maps/*.json');

// The map ids in a stable order (the first one is where the game starts without ?map=). The names shown in the map
// switcher come from the maps themselves (`mapTitle`, the name the editor shows).
export const MAPS = Object.keys(mapFiles).map(path => {
    const key = path.split('/').pop()!.replace('.json', '');
    return { key };
}).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true, sensitivity: 'base' }));
