import { isScriptDef, moduleMetadata, type ResourceDef, type ScriptDef, type ScriptMeta } from "@shared/script/index.ts";

/** The id of a script file below `project-scripts/`: the path without `.ts` (`demo/elevator`). */
export function scriptIdOfPath(path: string): string {
  const at = path.indexOf("project-scripts/");
  return (at >= 0 ? path.slice(at + "project-scripts/".length) : path).replace(/\.ts$/, "");
}

/** The ids and definitions of the scripts in a set of imported modules (`import.meta.glob` result, by file path). */
export function definitionsOf(modules: Record<string, unknown>): { scripts: Map<string, ScriptDef>; resources: Map<string, ResourceDef> } {
  const scripts = new Map<string, ScriptDef>();
  const resources = new Map<string, ResourceDef>();
  for (const [path, mod] of Object.entries(modules)) {
    if (mod === null || typeof mod !== "object") continue;
    const id = scriptIdOfPath(path);
    const bag = mod as Record<string, unknown>;
    if (isScriptDef(bag.default)) scripts.set(id, bag.default);
    for (const r of moduleMetadata(bag).resources) resources.set(r.id, r);
  }
  return { scripts, resources };
}

/**
 * The script definitions the game knows by id. The project's own are put in from `project-scripts/` (projectScripts.ts); a
 * hot reload replaces them and the listeners (the script host) swap the code of live instances. Tests register their own.
 */
export class ScriptRegistry {
  private scripts = new Map<string, ScriptDef>();
  private resourceDefs = new Map<string, ResourceDef>();
  private readonly metas = new Map<ScriptDef, ScriptMeta>();
  private readonly listeners = new Set<() => void>();

  public register(id: string, def: ScriptDef): void {
    this.scripts.set(id, def);
    this.notify();
  }

  /** Replaces everything (a hot reload or the first load). */
  public replaceAll(scripts: Map<string, ScriptDef>, resources: Map<string, ResourceDef> = new Map()): void {
    this.scripts = new Map(scripts);
    this.resourceDefs = new Map(resources);
    this.notify();
  }

  public get(id: string): ScriptDef | undefined {
    return this.scripts.get(id);
  }

  public ids(): string[] {
    return [...this.scripts.keys()];
  }

  public resources(): ResourceDef[] {
    return [...this.resourceDefs.values()];
  }

  /** The JSON-safe description of a script (cached per definition). */
  public metaOf(def: ScriptDef): ScriptMeta {
    let meta = this.metas.get(def);
    if (!meta) {
      meta = moduleMetadata({ default: def });
      this.metas.set(def, meta);
    }
    return meta;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of [...this.listeners]) l();
  }
}

/** The registry the game runs with. */
export const projectRegistry = new ScriptRegistry();
