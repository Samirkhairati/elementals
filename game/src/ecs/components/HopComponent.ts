/**
 * A character on its way from one place to another in one go: hopping over a ledge or off a bridge, or climbing a wall (the
 * MovementSystem starts and runs it, nothing else moves it meanwhile). Its Transform slides along the ground; the sprite is lifted by the arc (`SpriteComponent.lift`).
 */
export class HopComponent {
  public elapsed = 0;
  public readonly fromX: number;
  public readonly fromY: number;
  public readonly toX: number;
  public readonly toY: number;
  public readonly ms: number;
  /** How high the arc is in the middle, in pixels (0 = it climbs). */
  public readonly height: number;
  /** The movement mode whose animation bindings play meanwhile (`jump`, `climb`). */
  public readonly mode: string;
  /** The clip that plays instead of them, when it was given one. */
  public clip = "";
  /** Where the last frame put it: standing anywhere else, something moved it away (a warp) and the hop is over. */
  public lastX: number;
  public lastY: number;

  constructor(fromX: number, fromY: number, toX: number, toY: number, ms: number, height: number, mode: string) {
    this.fromX = this.lastX = fromX;
    this.fromY = this.lastY = fromY;
    this.toX = toX;
    this.toY = toY;
    this.ms = ms;
    this.height = height;
    this.mode = mode;
  }
}
