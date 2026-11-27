import type { PathPoint } from "@shared/engine/index.ts";

export interface AIPatrolInit {
  path?: PathPoint[];
  mode?: "loop" | "pingpong";
  wait?: number;
  speed?: number;
}

/** Walks a path of points (tiles from the start tile): round and round, or there and back, waiting at each. */
export class AIPatrolComponent {
  public path: PathPoint[];
  public mode: "loop" | "pingpong";
  /** ms to wait at each point. */
  public wait: number;
  public speed: number;
  /** The start tile (set by AIPathSystem on the first update). */
  public home: { col: number; row: number } | null = null;
  /** Index into [start, ...path] of the point it walks to. */
  public index = 1;
  /** +1 forwards, -1 backwards (there and back). */
  public step = 1;
  /** ms left to wait before it walks on (also used to retry when the way is blocked). */
  public timer = 0;

  constructor(init?: AIPatrolInit) {
    this.path = init?.path ?? [];
    this.mode = init?.mode ?? "loop";
    this.wait = init?.wait ?? 1000;
    this.speed = init?.speed ?? 60;
  }
}
