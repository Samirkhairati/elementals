import { coerceVarValue, defaultVarValue, isVarPosition, sameVarValue, varItemOf, varValueText, type GameDatabase, type SelfSwitchKey, type StageDef, type VarDecl, type VarRef, type VarValue } from "@shared/engine/index.ts";
import { EventBus, Events } from "@/utils/EventBus";

export type FlagChange =
  | { kind: "switch"; id: string; value: boolean }
  | { kind: "variable"; id: string; value: number }
  /** `value` is the id of the stage value now current. */
  | { kind: "stage"; id: string; value: string }
  | { kind: "selfSwitch"; id: string; value: boolean }
  /** A node, map or game text variable; `id` is its key (`<mapId>/<entityId>/<name>`, `<mapId>/<name>`, `text:<name>`). */
  | { kind: "var"; id: string; value: VarValue }
  | { kind: "reset"; id: "" };

/** Serialisable snapshot (JSON-safe) for a future save system. */
export interface GameFlagsSnapshot {
  switches: Record<string, boolean>;
  variables: Record<string, number>;
  /** Stage id -> id of its current value. Missing in snapshots written before stages existed. */
  stages: Record<string, string>;
  /** Keys are `<mapId>/<entityId>/<key>` (key = a local flag name, classically A-D). */
  selfSwitches: Record<string, boolean>;
  /** Node variables that are not bools, `<mapId>/<entityId>/<name>` -> value. */
  nodeVars?: Record<string, VarValue>;
  /** Map variables, `<mapId>/<name>` -> value. */
  mapVars?: Record<string, VarValue>;
  /** Game text variables, name -> value. */
  texts?: Record<string, string>;
  /** How often each node played a dialogue that says another line each time, `<mapId>/<entityId>/<dialogueId>` -> times. */
  dialogues?: Record<string, number>;
}

/** What GameFlags needs from the database. */
type FlagsDatabase = Pick<GameDatabase, "switches" | "variables"> & Pick<Partial<GameDatabase>, "texts"> & { stages?: StageDef[] };

export function selfSwitchKey(mapId: string, entityId: string, key: SelfSwitchKey): string {
  return `${mapId}/${entityId}/${key}`;
}

type Listener = (change: FlagChange) => void;

/**
 * Global event state: switches (booleans), variables (numbers), stages (progress through ordered named
 * values) and per-event local flags (self switches).
 *
 *  - initialised from the database manifest (switches false, variables and stages at their `initial`);
 *  - unknown ids are tolerated (switch false / variable 0 until set); a stage the database does not
 *    know has no value and ignores writes, as does an unknown value of a known stage;
 *  - every change notifies subscribers and emits `Events.FLAGS_CHANGED` on the EventBus;
 *    unchanged writes are silent;
 *  - self switches belong to `mapId/entityId` and survive map switches; `reset()` clears everything.
 */
export class GameFlags {
  private switches = new Map<string, boolean>();
  private variables = new Map<string, number>();
  private stages = new Map<string, string>();
  private selfSwitches = new Map<string, boolean>();
  private nodeVars = new Map<string, VarValue>();
  private mapVars = new Map<string, VarValue>();
  private texts = new Map<string, string>();
  private dialogues = new Map<string, number>();
  /** Declared initial values of node and map variables (`declare`), by key; they are not saved. */
  private initials = new Map<string, VarValue>();
  /** The values a declared enum variable may hold, by the same key. */
  private enums = new Map<string, readonly string[]>();
  private listeners = new Set<Listener>();
  private database: FlagsDatabase = { switches: [], variables: [], stages: [] };

  constructor(database?: FlagsDatabase) {
    this.reset(database, false);
  }

  /** Back to the initial values (of `database` when given, else of the last one used). */
  public reset(database?: FlagsDatabase, notify = true): void {
    if (database) this.database = database;
    this.switches.clear();
    this.variables.clear();
    this.stages.clear();
    this.selfSwitches.clear();
    this.nodeVars.clear();
    this.mapVars.clear();
    this.texts.clear();
    this.dialogues.clear();
    for (const t of this.database.texts ?? []) this.texts.set(t.id, t.initial);
    for (const s of this.database.switches) this.switches.set(s.id, false);
    for (const v of this.database.variables) this.variables.set(v.id, v.initial);
    for (const st of this.database.stages ?? []) {
      const start = st.values.some((v) => v.id === st.initial) ? st.initial : st.values[0]?.id;
      if (start !== undefined) this.stages.set(st.id, start);
    }
    if (notify) this.emit({ kind: "reset", id: "" });
  }

  // ── stages ────────────────────────────────────────────────────────────────────────────────────

  private stageDef(id: string): StageDef | undefined {
    return this.database.stages?.find((s) => s.id === id);
  }

  public hasStage(id: string): boolean {
    return this.stageDef(id) !== undefined;
  }

  /** Id of the stage's current value; "" for an unknown stage. */
  public getStage(id: string): string {
    return this.stages.get(id) ?? "";
  }

  /** Position of the current value inside the stage's value list; -1 for an unknown stage. */
  public stageIndex(id: string): number {
    const def = this.stageDef(id);
    return def ? def.values.findIndex((v) => v.id === this.getStage(id)) : -1;
  }

  /** Position of `valueId` inside the stage, -1 when the stage or the value is unknown. */
  public stageValueIndex(id: string, valueId: string): number {
    return this.stageDef(id)?.values.findIndex((v) => v.id === valueId) ?? -1;
  }

  /** Moves the stage to `valueId`. Unknown stage or value: ignored, returns false. */
  public setStage(id: string, valueId: string): boolean {
    if (this.stageValueIndex(id, valueId) < 0) return false;
    if (this.getStage(id) === valueId) return true;
    this.stages.set(id, valueId);
    this.emit({ kind: "stage", id, value: valueId });
    return true;
  }

  /** Moves the stage to its next value (the last value stays last). Returns false for an unknown stage. */
  public advanceStage(id: string): boolean {
    const def = this.stageDef(id);
    if (!def) return false;
    const next = def.values[Math.min(this.stageIndex(id) + 1, def.values.length - 1)];
    return this.setStage(id, next.id);
  }

  // ── global switches / variables ───────────────────────────────────────────────────────────────

  public getSwitch(id: string): boolean {
    return this.switches.get(id) ?? false;
  }

  public setSwitch(id: string, value: boolean): void {
    if (this.getSwitch(id) === value) return;
    this.switches.set(id, value);
    this.emit({ kind: "switch", id, value });
  }

  public getVariable(id: string): number {
    return this.variables.get(id) ?? 0;
  }

  public setVariable(id: string, value: number): void {
    if (!Number.isFinite(value)) return;
    if (this.getVariable(id) === value) return;
    this.variables.set(id, value);
    this.emit({ kind: "variable", id, value });
  }

  public hasSwitch(id: string): boolean {
    return this.switches.has(id);
  }

  public hasVariable(id: string): boolean {
    return this.variables.has(id);
  }

  /**
   * A game variable as a text code shows it (`{var:coins}`), by id or by its name in the database: a text, a number, the name of a
   * stage's value, on / off. Undefined when there is none.
   */
  public textOf(name: string): string | undefined {
    const db = this.database;
    const wanted = name.toLowerCase();
    const idIn = (list: readonly { id: string; name: string }[] | undefined) => (list?.find((d) => d.id === name) ?? list?.find((d) => d.name.toLowerCase() === wanted))?.id;
    const text = this.texts.get(idIn(db.texts) ?? name);
    if (text !== undefined) return text;
    const variable = this.variables.get(idIn(db.variables) ?? name);
    if (variable !== undefined) return varValueText(variable);
    const stage = this.stageDef(idIn(db.stages) ?? name);
    if (stage) return stage.values.find((v) => v.id === this.getStage(stage.id))?.name ?? "";
    const flag = this.switches.get(idIn(db.switches) ?? name);
    return flag === undefined ? undefined : varValueText(flag);
  }

  /** How often `key` played its dialogue before; with `count` this time is counted. */
  public takeDialogueTurn(key: string, count: boolean): number {
    const turn = this.dialogues.get(key) ?? 0;
    if (count) this.dialogues.set(key, turn + 1);
    return turn;
  }

  // ── self switches ─────────────────────────────────────────────────────────────────────────────

  public getSelfSwitch(mapId: string, entityId: string, key: SelfSwitchKey): boolean {
    const k = selfSwitchKey(mapId, entityId, key);
    return this.selfSwitches.get(k) ?? this.initials.get(k) === true;
  }

  public setSelfSwitch(mapId: string, entityId: string, key: SelfSwitchKey, value: boolean): void {
    const k = selfSwitchKey(mapId, entityId, key);
    if (this.getSelfSwitch(mapId, entityId, key) === value) return;
    // Back at its initial value it is forgotten (the initial is the declaration's, not the save's).
    if (value === (this.initials.get(k) === true)) this.selfSwitches.delete(k);
    else this.selfSwitches.set(k, value);
    this.emit({ kind: "selfSwitch", id: k, value });
  }

  // ── typed variables (docs/scenes-and-scripting-plan.md "Variables") ───────────────────────────

  /**
   * The initial values of the variables a node (`entityId`) or the map (`entityId` null) declares. Values already set
   * keep theirs; declaring again replaces the initials (a map entered again), unless `keep`.
   */
  public declare(mapId: string, entityId: string | null, decls: readonly VarDecl[] | undefined, options: { keep?: boolean } = {}): void {
    for (const d of decls ?? []) {
      const key = entityId === null ? `${mapId}/${d.name}` : selfSwitchKey(mapId, entityId, d.name);
      // `keep`: a declaration that does not replace one already made (a script's vars under the node's own).
      if (options.keep && this.initials.has(key)) continue;
      this.initials.set(key, coerceVarValue(d.type, d.initial));
      if (d.type === "enum") this.enums.set(key, d.options ?? []);
      else this.enums.delete(key);
    }
  }

  /**
   * The values an enum variable may hold, from its declaration (undefined when it was not declared as an enum: an event may
   * use a name nothing declares).
   */
  public enumOptions(ref: VarRef, mapId: string, entityId: string): readonly string[] | undefined {
    if (ref.scope === "game") return undefined;
    return this.enums.get(ref.scope === "map" ? `${mapId}/${ref.name}` : selfSwitchKey(mapId, ref.node || entityId, ref.name));
  }

  /** The value of a variable; `mapId` / `entityId` say whose "self" and "map" it is. Unknown ones have their type's default. */
  public getVar(ref: VarRef, mapId: string, entityId: string): VarValue {
    switch (ref.scope) {
      case "game":
        if (ref.type === "bool") return this.getSwitch(ref.name);
        if (ref.type === "number") return this.getVariable(ref.name);
        if (ref.type === "stage") return this.getStage(ref.name);
        return this.texts.get(ref.name) ?? "";
      case "map": {
        const key = `${mapId}/${ref.name}`;
        return this.fit(ref, this.mapVars.get(key) ?? this.initials.get(key));
      }
      default: {
        const owner = ref.node || entityId;
        if (ref.type === "bool") return this.getSelfSwitch(mapId, owner, ref.name);
        const key = selfSwitchKey(mapId, owner, ref.name);
        return this.fit(ref, this.nodeVars.get(key) ?? this.initials.get(key));
      }
    }
  }

  /**
   * The value a node or map variable holds right now, or undefined when nothing was set or declared for that name (the type is
   * not known here: scripts read variables by name only).
   */
  public peekVar(scope: "node" | "map", mapId: string, ownerId: string, name: string): VarValue | undefined {
    if (scope === "map") {
      const key = `${mapId}/${name}`;
      return this.mapVars.get(key) ?? this.initials.get(key);
    }
    const key = selfSwitchKey(mapId, ownerId, name);
    return this.nodeVars.get(key) ?? this.selfSwitches.get(key) ?? this.initials.get(key);
  }

  /**
   * Writes a variable (the value is made to fit its type). A game stage takes a value id of that stage (false and
   * unchanged when it has no such value); everything else always succeeds.
   */
  public setVar(ref: VarRef, mapId: string, entityId: string, value: VarValue): boolean {
    const v = coerceVarValue(ref.type, value);
    switch (ref.scope) {
      case "game":
        if (ref.type === "bool") this.setSwitch(ref.name, v === true);
        else if (ref.type === "number") this.setVariable(ref.name, v as number);
        else if (ref.type === "stage") return this.setStage(ref.name, v as string);
        else if (this.texts.get(ref.name) !== v) {
          this.texts.set(ref.name, v as string);
          this.emit({ kind: "var", id: `text:${ref.name}`, value: v });
        }
        return true;
      case "map":
        return this.store(this.mapVars, `${mapId}/${ref.name}`, ref, v);
      default: {
        const owner = ref.node || entityId;
        if (ref.type === "bool") {
          this.setSelfSwitch(mapId, owner, ref.name, v === true);
          return true;
        }
        return this.store(this.nodeVars, selfSwitchKey(mapId, owner, ref.name), ref, v);
      }
    }
  }

  private fit(ref: VarRef, value: VarValue | undefined): VarValue {
    return value === undefined ? defaultVarValue(ref.type) : coerceVarValue(ref.type, value);
  }

  private store(map: Map<string, VarValue>, key: string, ref: VarRef, value: VarValue): boolean {
    if (sameVarValue(this.fit(ref, map.get(key) ?? this.initials.get(key)), value)) return true;
    map.set(key, value);
    this.emit({ kind: "var", id: key, value });
    return true;
  }

  // ── persistence ───────────────────────────────────────────────────────────────────────────────

  public toJSON(): GameFlagsSnapshot {
    return {
      switches: Object.fromEntries(this.switches),
      variables: Object.fromEntries(this.variables),
      stages: Object.fromEntries(this.stages),
      selfSwitches: Object.fromEntries(this.selfSwitches),
      nodeVars: Object.fromEntries(this.nodeVars),
      mapVars: Object.fromEntries(this.mapVars),
      texts: Object.fromEntries(this.texts),
      ...(this.dialogues.size > 0 ? { dialogues: Object.fromEntries(this.dialogues) } : {}),
    };
  }

  /** Restores a snapshot (values for ids the database does not list are kept too). */
  public load(snapshot: Partial<GameFlagsSnapshot> | null | undefined): void {
    this.reset(undefined, false);
    for (const [k, v] of Object.entries(snapshot?.switches ?? {})) if (typeof v === "boolean") this.switches.set(k, v);
    for (const [k, v] of Object.entries(snapshot?.variables ?? {})) if (typeof v === "number" && Number.isFinite(v)) this.variables.set(k, v);
    // A saved value the database no longer has keeps the stage's initial value.
    for (const [k, v] of Object.entries(snapshot?.stages ?? {})) if (typeof v === "string" && this.stageValueIndex(k, v) >= 0) this.stages.set(k, v);
    for (const [k, v] of Object.entries(snapshot?.selfSwitches ?? {})) if (typeof v === "boolean") this.selfSwitches.set(k, v);
    const value = (v: unknown): v is VarValue => varItemOf(v) !== undefined || (Array.isArray(v) && v.every((i) => varItemOf(i) !== undefined)) || isVarPosition(v);
    for (const [k, v] of Object.entries(snapshot?.nodeVars ?? {})) if (value(v)) this.nodeVars.set(k, v);
    for (const [k, v] of Object.entries(snapshot?.mapVars ?? {})) if (value(v)) this.mapVars.set(k, v);
    for (const [k, v] of Object.entries(snapshot?.texts ?? {})) if (typeof v === "string") this.texts.set(k, v);
    for (const [k, v] of Object.entries(snapshot?.dialogues ?? {})) if (typeof v === "number" && Number.isInteger(v) && v > 0) this.dialogues.set(k, v);
    this.emit({ kind: "reset", id: "" });
  }

  // ── notifications ─────────────────────────────────────────────────────────────────────────────

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: FlagChange): void {
    for (const l of [...this.listeners]) l(change);
    EventBus.emit(Events.FLAGS_CHANGED, change);
  }
}
