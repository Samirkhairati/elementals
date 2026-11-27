/** One problem a script ran into (an error thrown in a lifecycle method, a method, a command ...). */
export interface ScriptProblem {
  /** The script's id. */
  script: string;
  /** Where it happened (`process`, `method goTo`, `command door`). */
  where: string;
  message: string;
  /** How many times it happened (it is logged the first time only). */
  count: number;
}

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
      this.problems.set(key, { script, where, message, count: 1 });
      this.log(`[Script] ${script}: ${where} failed: ${message}`);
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
