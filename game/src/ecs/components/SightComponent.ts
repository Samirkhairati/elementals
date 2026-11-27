/** Sees `range` tiles in the way the entity faces; the TriggerSystem sends `spotted` / `lost` when the player comes and goes. */
export class SightComponent {
  public range: number;
  /** Whether it saw the player at the last look. */
  public seeing = false;

  constructor(range = 4) {
    this.range = Math.max(1, Math.round(range));
  }
}
