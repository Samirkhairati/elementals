// The script SDK: what a project script imports as 'elementals' (`defineScript`, `prop`, `defineResource` and the types of
// NodeRef and the game API). Resolved by a Vite alias in the game, a Node resolve hook in scripts/script-meta.mjs and
// `project/scripts/tsconfig.json` in the author's IDE. See docs/scenes-and-scripting-plan.md "Phase 4".
export * from './types.ts';
export * from './sdk.ts';
export * from './graph.ts';
export * from './registry.ts';
