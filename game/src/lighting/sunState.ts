// The hour of the day the shadows are drawn for: the game settings' hour at the start, then whatever scripts say
// (`game.sun.hour`; the clock autoload moves it every frame). Pure: SunShadows reads `light` when it draws.
import type { SunSettings } from "@shared/gameSettings.ts";
import { normalizeHour, sunAt, type SunLight } from "@shared/sun.ts";

export class SunState {
  private current = 12;

  get hour(): number {
    return this.current;
  }

  /** Anything not a number is noon; past 24 it starts again. */
  set hour(hour: number) {
    this.current = normalizeHour(hour);
  }

  /** Where shadows fall now and how dark they are. */
  light(settings: SunSettings): SunLight {
    return sunAt(this.current, settings);
  }
}

export const sunState = new SunState();
