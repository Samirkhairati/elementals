import type { Scene } from "phaser";
import { gameState } from "@/core/GameState";
import { EventBus } from "@/utils/EventBus";
import type { PluginBus, PluginScenes } from "./types";

/**
 * Plugin scenes on top of the map scene `host`: added at run time (the game config only knows the core scenes), run
 * over the paused map with input locked, and resolved with what the scene passes to `data.finish`.
 */
export function phaserScenes(host: Scene): PluginScenes {
  return {
    add(key, scene) {
      if (host.scene.manager.keys[key]) return;
      host.scene.manager.add(key, scene as Phaser.Types.Scenes.SceneType, false);
    },
    run(key, data = {}, signal) {
      if (!host.scene.manager.keys[key]) return Promise.reject(new Error(`no scene "${key}" was added`));
      return new Promise((resolve) => {
        const release = gameState.lockInput(`scene:${key}`);
        let done = false;
        const finish = (result?: unknown) => {
          if (done) return;
          done = true;
          host.scene.stop(key);
          host.scene.resume();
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
