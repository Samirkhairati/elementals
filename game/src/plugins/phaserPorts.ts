import type { Scene } from "phaser";
import { gameState } from "@/core/GameState";
import { captureWhilePaused } from "@/input/keyCapture";
import { EventBus } from "@/utils/EventBus";
import type { PluginBus, PluginScenes } from "./types";

/**
 * Plugin scenes on top of the map scene `host`: added at run time (the game config only knows the core scenes), run
 * over the paused map with input locked, and resolved with what the scene passes to `data.finish`.
 */
/** A scene added as `{ load }`: its class is imported when it first runs. */
const isLazyScene = (scene: unknown): scene is { load: () => Promise<unknown> } => typeof scene === "object" && scene !== null && typeof (scene as { load?: unknown }).load === "function";

export function phaserScenes(host: Scene): PluginScenes {
  const lazy = new Map<string, () => Promise<unknown>>();
  return {
    add(key, scene) {
      if (host.scene.manager.keys[key] || lazy.has(key)) return;
      if (isLazyScene(scene)) lazy.set(key, scene.load);
      else host.scene.manager.add(key, scene as Phaser.Types.Scenes.SceneType, false);
    },
    async run(key, data = {}, signal) {
      const load = lazy.get(key);
      if (load && !host.scene.manager.keys[key]) host.scene.manager.add(key, (await load()) as Phaser.Types.Scenes.SceneType, false);
      if (!host.scene.manager.keys[key]) throw new Error(`no scene "${key}" was added`);
      if (signal?.aborted) return undefined;
      return new Promise((resolve) => {
        const release = gameState.lockInput(`scene:${key}`);
        const endKeys = captureWhilePaused();
        let done = false;
        const finish = (result?: unknown) => {
          if (done) return;
          done = true;
          host.scene.stop(key);
          host.scene.resume();
          endKeys();
          release();
          resolve(result);
        };
        signal?.addEventListener("abort", () => finish(undefined), { once: true });
        host.scene.pause();
        host.scene.launch(key, { ...data, finish });
      });
    },
  };
}

/** The game's EventBus for plugins. */
export const eventBusPort: PluginBus = {
  on(event, listener) {
    EventBus.on(event, listener);
    return () => void EventBus.off(event, listener);
  },
  emit(event, ...args) {
    EventBus.emit(event, ...args);
  },
};
