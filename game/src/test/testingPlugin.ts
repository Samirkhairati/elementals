// The game part of the test-only plugin (shared/plugins/testing): the least each extension point can do. Tests swap it in with
//   vi.mock("@/plugins/installed", () => import("@/test/testingPlugin"))
import { TESTING_SCRIPTS } from "@shared/plugins/testing/scripts.ts";
import { System } from "@/ecs/System";
import type { World } from "@/ecs/World";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { creaturesGamePlugin } from "@/plugins/creatures";
import type { GamePlugin } from "@/plugins/types";

export class RunnerComponent {
  public readonly range: number;
  constructor(props: Record<string, unknown>) {
    this.range = typeof props.range === "number" ? props.range : 2;
  }
}

/** Moves every runner one pixel to the right per frame. */
class RunnerSystem extends System {
  public priority = 250;
  public update(world: World): void {
    for (const [, transform] of world.view(TransformComponent, RunnerComponent)) transform.x += 1;
  }
}

export interface TestingApi {
  readonly on: boolean;
  setOn(on: boolean): void;
}

export const testingGamePlugin: GamePlugin = {
  id: "testing",
  scripts: TESTING_SCRIPTS,
  activate(ctx) {
    let on = ctx.settings.startOn === true;
    const setOn = (value: boolean) => {
      if (value === on) return;
      on = value;
      ctx.fireEventNode(on ? "testing.onStart" : "testing.onStop");
      ctx.refreshStates();
    };
    const api: TestingApi = {
      get on() {
        return on;
      },
      setOn,
    };
    ctx.provide("switch", api);
    return {
      controllers: { "testing.runner": (props) => [new RunnerComponent(props)] },
      systems: [new RunnerSystem()],
      nodes: {
        "testing.sparks": ({ node, parent, graphics }) => {
          const g = graphics();
          const start = parent ? ctx.world.getComponent(parent, TransformComponent) : undefined;
          const offset = start ? node.x - start.x : 0;
          return {
            update() {
              const t = parent ? ctx.world.getComponent(parent, TransformComponent) : undefined;
              g?.clear();
              for (let i = 0; i < Number(node.props.count); i++) {
                g?.fillStyle(0xff0000, 1);
                g?.fillCircle((t ? t.x + offset : node.x) + i, node.y, 2);
              }
            },
          };
        },
      },
      commands: { "testing.setOn": (node) => setOn(node.params.on !== false) },
      conditions: { "testing.isOn": (condition) => on === (condition.on !== false) },
      scriptApi: { isOn: () => on },
      save: () => ({ on }),
      load: (state) => {
        on = (state as { on?: unknown } | null)?.on === true;
      },
    };
  },
};

export const GAME_PLUGINS: readonly GamePlugin[] = [creaturesGamePlugin, testingGamePlugin];
