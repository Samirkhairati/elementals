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
  /** The map's Light of the kind Sun as it is in the time profile shown, set by MapLighting; null = none shown. */
  node: LightProps | null = null;

  get hour(): number {
    return this.hourFor(this.node);
  }

  /** The hour with this sun on the map: its own while it holds one, else the clock's. */
  hourFor(node: LightProps | null): number {
    const held = node ? (node.clock ? undefined : node.hour) : this.map?.hour;
    return normalizeHour(this.script?.hour ?? held ?? this.current);
  }

  /** The hour of the day the time profiles go by, wherever a map's sun stands. */
  get clock(): number {
    return normalizeHour(this.script?.hour ?? this.current);
  }

  /** Anything not a number is noon; past 24 it starts again. While a map holds the hour this only shows afterwards. */
  set hour(hour: number) {
    this.current = normalizeHour(hour);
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
  settings(settings: SunSettings, node = this.node): SunSettings {
    return withOwnSun(node ? sunSettingsOf(settings, node) : withOwnSun(settings, this.map), this.script);
  }

  /** Where shadows fall now and how dark they are. */
  light(settings: SunSettings): SunLight {
    return sunAt(this.hour, this.settings(settings));
  }
}

export const sunState = new SunState();
