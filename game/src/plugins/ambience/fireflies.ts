// The Fireflies node type of the Ambience plugin (`ambience.fireflies`): a swarm that drifts inside the node's box and
// glows on and off. `FireflySwarm` is the pure model (seeded, so a map looks the same each time); `makeFireflies` draws it
// with the Graphics the host gives and follows the entity it sits in.
import type { Entity } from "@/ecs/Entity";
import type { World } from "@/ecs/World";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import type { PluginNodeContext, PluginNodeInstance } from "../types";

export interface Firefly {
  /** Position inside the box (from its top-left), pixels. */
  x: number;
  y: number;
  /** Heading, radians. */
  heading: number;
  /** Glow phase, radians. */
  phase: number;
}

/** A small seeded random (mulberry32), so the same node gives the same swarm. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number from a string (the node's id), for the seed. */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface SwarmOptions {
  count: number;
  width: number;
  height: number;
  /** Pixels per second. */
  speed: number;
  seed: number;
}

/** The fireflies of one node: they wander (a slowly turning heading) and turn back at the box's edges. */
export class FireflySwarm {
  public readonly flies: Firefly[];
  private readonly options: SwarmOptions;
  private readonly random: () => number;

  constructor(options: SwarmOptions) {
    this.options = { ...options, count: Math.max(0, Math.min(200, Math.floor(options.count))), width: Math.max(1, options.width), height: Math.max(1, options.height) };
    this.random = seededRandom(options.seed);
    this.flies = Array.from({ length: this.options.count }, () => ({
      x: this.random() * this.options.width,
      y: this.random() * this.options.height,
      heading: this.random() * Math.PI * 2,
      phase: this.random() * Math.PI * 2,
    }));
  }

  /** Moves every fly on by `deltaMs`; they always stay inside the box. */
  step(deltaMs: number): void {
    const dt = Math.max(0, Math.min(deltaMs, 100)) / 1000;
    const { width, height, speed } = this.options;
    for (const f of this.flies) {
      f.heading += (this.random() - 0.5) * 4 * dt;
      f.x += Math.cos(f.heading) * speed * dt;
      f.y += Math.sin(f.heading) * speed * dt;
      if (f.x < 0 || f.x > width) {
        f.x = Math.max(0, Math.min(width, f.x));
        f.heading = Math.PI - f.heading;
      }
      if (f.y < 0 || f.y > height) {
        f.y = Math.max(0, Math.min(height, f.y));
        f.heading = -f.heading;
      }
      f.phase += dt * 3;
    }
  }

  /** How bright a fly glows now, 0.15..1. */
  static glow(f: Firefly): number {
    return 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(f.phase));
  }
}

/** Above the map and the characters, below the HUD (its own scene). */
export const FIREFLY_DEPTH = 50_000;

const colorOf = (value: unknown): number => {
  const m = typeof value === "string" ? /^#?([0-9a-f]{6})$/i.exec(value.trim()) : null;
  return m ? parseInt(m[1], 16) : 0xfde68a;
};

/** Makes a Fireflies node: draws its swarm each frame, only while `shown()` (night, for a night-only one). */
export function makeFireflies(ctx: PluginNodeContext, world: World, shown: (nightOnly: boolean) => boolean): PluginNodeInstance {
  const { node } = ctx;
  const props = node.props;
  const nightOnly = props.nightOnly !== false;
  const swarm = new FireflySwarm({
    count: typeof props.count === "number" ? props.count : 10,
    width: node.width,
    height: node.height,
    speed: typeof props.speed === "number" ? props.speed : 18,
    seed: hashSeed(node.id),
  });
  const color = colorOf(props.color);
  const g = ctx.graphics();
  g?.setDepth(FIREFLY_DEPTH);
  // Inside an entity it keeps the offset from the entity's anchor it had when the map loaded.
  const parent: Entity | null = ctx.parent;
  const start = parent ? world.getComponent(parent, TransformComponent) : undefined;
  const dx = start ? node.x - start.x : 0;
  const dy = start ? node.y - start.y : 0;
  return {
    update(delta) {
      const visible = node.visible && shown(nightOnly);
      g?.setVisible(visible);
      if (!visible || !g) return;
      swarm.step(delta);
      const t = parent ? world.getComponent(parent, TransformComponent) : undefined;
      const ax = t ? t.x + dx : node.x;
      const ay = t ? t.y + dy : node.y;
      const left = ax - node.width / 2;
      const top = ay - node.height;
      g.clear();
      for (const f of swarm.flies) {
        const a = FireflySwarm.glow(f);
        g.fillStyle(color, a * 0.25);
        g.fillCircle(left + f.x, top + f.y, 4);
        g.fillStyle(color, a);
        g.fillCircle(left + f.x, top + f.y, 1.5);
      }
    },
  };
}
