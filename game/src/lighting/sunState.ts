// The hour of the day the shadows are drawn for: the game settings' hour at the start, then whatever scripts say
// (`game.sun.hour`; the clock autoload moves it every frame). A map may have a sun of its own (a Light node of the kind Sun; older
// maps: their settings), and a script another one over it (`game.sun.use`). Pure: MapLighting reads `light` when it draws.
import type { SunSettings } from "@shared/gameSettings.ts";
import type { LightProps } from "@shared/engine/types.ts";
import { sunSettingsOf } from "@shared/light/frame.ts";
import type { SunOverride } from "@shared/script/types.ts";
import { cleanMapSun, normalizeHour, sunAt, withOwnSun, type SunLight } from "@shared/sun.ts";

export class SunState {
  private current = 12;
  private map: SunOverride | null = null;
  private script: SunOverride | null = null;
  /** The map's Light of the kind Sun, set by MapLighting; null = none shown. */
  node: LightProps | null = null;

  get hour(): number {
    const held = this.node ? (this.node.clock ? undefined : this.node.hour) : this.map?.hour;
    return normalizeHour(this.script?.hour ?? held ?? this.current);
  }

  /** Anything not a number is noon; past 24 it starts again. While a map holds the hour this only shows afterwards. */
  set hour(hour: number) {
    this.current = normalizeHour(hour);
  }

  /** The hour on a map with this sun: its own while it holds one, else the clock's. */
  hourOn(node: LightProps | null): number {
    return normalizeHour(node && !node.clock ? node.hour : this.current);
  }

  /** A map was entered: its own light (none = the game settings'), without what the last map's scripts said. */
  enterMap(light: SunOverride | undefined): void {
    this.map = light ?? null;
    this.script = null;
    this.node = null;
  }

  /** A script's light on top of the map's; null = the map's again. */
  use(light: SunOverride | null): void {
    this.script = light && (cleanMapSun(light) ?? null);
  }

  /** The game settings with the map's own light. */
  settings(settings: SunSettings): SunSettings {
    return withOwnSun(this.node ? sunSettingsOf(settings, this.node) : withOwnSun(settings, this.map), this.script);
  }

  /** Where shadows fall now and how dark they are. */
  light(settings: SunSettings): SunLight {
    return sunAt(this.hour, this.settings(settings));
  }
}

export const sunState = new SunState();
