/**
 * A character in the air: it hops from one place to another over a ledge (the MovementSystem starts and runs it, nothing else
 * moves it meanwhile). Its Transform slides along the ground; the sprite is lifted by the arc (`SpriteComponent.lift`).
 */
export class HopComponent {
  public elapsed = 0;
  public readonly fromX: number;
  public readonly fromY: number;
  public readonly toX: number;
  public readonly toY: number;
  public readonly ms: number;
  /** How high the arc is in the middle, in pixels. */
  public readonly height: number;
  /** Where the last frame put it: standing anywhere else, something moved it away (a warp) and the hop is over. */
  public lastX: number;
  public lastY: number;

  constructor(fromX: number, fromY: number, toX: number, toY: number, ms: number, height: number) {
    this.fromX = this.lastX = fromX;
    this.fromY = this.lastY = fromY;
    this.toX = toX;
    this.toY = toY;
    this.ms = ms;
    this.height = height;
  }
}
