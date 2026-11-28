/** One problem a script ran into (an error thrown in a lifecycle method, a method, a command ...). */
export interface ScriptProblem {
  /** The script's id. */
  script: string;
  /** Where it happened (`process`, `method goTo`, `command door`). */
  where: string;
  message: string;
  /** How many times it happened (it is logged the first time only). */
  count: number;
  /** The line of the script it happened at, when the stack names one (dev: scripts keep their lines, see vite-plugin-script-lines.ts). */
  at?: ScriptLocation;
}

/** A place in a project script: `demo/elevator` line 14, column 22. */
export interface ScriptLocation {
  file: string;
  line: number;
  col: number;
}

const STACK_LINE = /project[-/]scripts\/([^?:)\s]+?)\.ts(?:\?[^:)\s]*)?:(\d+):(\d+)/;

/** The first place in a project script an error's stack names (null when there is none: a production build, a thrown string). */
export function scriptLocationOf(error: unknown): ScriptLocation | null {
  const stack = error instanceof Error && typeof error.stack === "string" ? error.stack : "";
  const m = STACK_LINE.exec(stack);
  return m ? { file: m[1], line: Number(m[2]), col: Number(m[3]) } : null;
}

/** `demo/elevator.ts:14:22`. */
export const formatLocation = (at: ScriptLocation): string => `${at.file}.ts:${at.line}:${at.col}`;

const MAX_LISTED = 20;

/**
 * Every script error of the running game: caught per call (the instance goes on), logged to the console once per kind and kept
 * here for the debug HUD (components/DebugHUD.ts) to list.
 */
export class ScriptErrors {
  private readonly problems = new Map<string, ScriptProblem>();
  private readonly listeners = new Set<() => void>();
  /** Where the first report of a problem goes (default: the console). */
  public log: (message: string) => void = (m) => console.error(m);

  public report(script: string, where: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    const key = `${script}|${where}|${message}`;
    const known = this.problems.get(key);
    if (known) {
      known.count++;
    } else {
      const at = scriptLocationOf(error);
      this.problems.set(key, { script, where, message, count: 1, ...(at ? { at } : {}) });
      this.log(`[Script] ${script}: ${where} failed: ${message}${at ? ` (${formatLocation(at)})` : ""}`);
      while (this.problems.size > MAX_LISTED) this.problems.delete(this.problems.keys().next().value as string);
    }
    for (const l of [...this.listeners]) l();
  }

  /** The problems, oldest first. */
  public list(): ScriptProblem[] {
    return [...this.problems.values()];
  }

  public clear(): void {
    this.problems.clear();
    for (const l of [...this.listeners]) l();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** The game's one list of script errors. */
export const scriptErrors = new ScriptErrors();

/** One line a script wrote with `game.log` / `this.log`. */
export interface ScriptLogLine {
  /** The script's id (and the node's id after a colon, for a node script). */
  source: string;
  text: string;
  /** Game time in ms (performance.now when there is no game clock). */
  time: number;
}

const MAX_LOG = 50;

/** What scripts logged (newest last): the console gets each line, the debug HUD the last few. */
export class ScriptLogs {
  private readonly lines: ScriptLogLine[] = [];
  private readonly listeners = new Set<() => void>();
  public out: (message: string) => void = (m) => console.info(m);

  public add(source: string, values: readonly unknown[]): void {
    const text = values.map(formatLogValue).join(" ");
    this.lines.push({ source, text, time: typeof performance !== "undefined" ? performance.now() : Date.now() });
    if (this.lines.length > MAX_LOG) this.lines.splice(0, this.lines.length - MAX_LOG);
    this.out(`[Script log] ${source}: ${text}`);
    for (const l of [...this.listeners]) l();
  }

  public list(): ScriptLogLine[] {
    return [...this.lines];
  }

  public clear(): void {
    this.lines.length = 0;
    for (const l of [...this.listeners]) l();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** A logged value as text: strings as they are, a node by its id, the rest as JSON (or String when it cannot be). */
export function formatLogValue(v: unknown): string {
  if (typeof v === "string") return v;
  if (v === undefined) return "undefined";
  if (typeof v === "function") return "[function]";
  if (v !== null && typeof v === "object" && "id" in v && "alive" in v) return `<node ${String((v as { id: unknown }).id)}>`;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

/** The game's one script log. */
export const scriptLogs = new ScriptLogs();
