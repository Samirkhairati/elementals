/** Sees `range` tiles in the way the entity faces; the TriggerSystem sends `spotted` / `lost` when the player comes and goes. */
export class SightComponent {
  public range: number;
  /** `line`: straight ahead only; `cone`: one tile wider on each side per tile further away. */
  public shape: "line" | "cone";
  /** Whether it saw the player at the last look. */
  public seeing = false;

  constructor(range = 4, shape: "line" | "cone" = "line") {
    this.range = Math.max(1, Math.round(range));
    this.shape = shape === "cone" ? "cone" : "line";
  }
}
