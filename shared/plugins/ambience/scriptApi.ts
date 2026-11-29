// What the Ambience plugin gives scripts: `this.game.plugin('ambience')`. Types only; the game side is
// game/src/plugins/ambience. Pure.

/** `this.game.plugin('ambience')`. */
export interface AmbienceScriptApi {
  /** Whether it is night. */
  isNight(): boolean;
  /**
   * Makes it night or day: the event nodes On Nightfall / On Daybreak start, conditions are checked again and the fireflies
   * that only fly at night come out or go. Nothing happens when it already is.
   */
  setNight(night: boolean): void;
  /** The plugin's Day length setting, in seconds (half a day and half a night). */
  dayLength(): number;
}
