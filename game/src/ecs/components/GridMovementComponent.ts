import { Direction, MovementType } from "@/utils/Direction";
import { settingsStore } from "@/core/SettingsStore";

export interface GridMovementInit {
  speed?: number;
  direction?: Direction;
  /** Its AI keeps moving it while an event locks the player (Movement's "Moves during events"). */
  duringEvents?: boolean;
}

export class GridMovementComponent {
  public isMoving: boolean = false;
  public direction: Direction;
  public pendingDirection: Direction | null = null;
  public startX: number = 0;
  public startY: number = 0;
  public targetX: number = 0;
  public targetY: number = 0;
  public progress: number = 0; // 0 to 1
  public speed: number;
  public holdDuration: number = 0;
  public movementType: MovementType = MovementType.WALK;
  public readonly moveThreshold: number = settingsStore.movement.turnDelayMs;
  /** The tile it tried to step onto this frame and could not (something solid is there): On Bump reads it. */
  public bumped: { col: number; row: number } | null = null;
  /** It wanted to step and waits instead (a platform waiting for someone stepping on or off it): a route asks again. */
  public held = false;
  /** Its AI (wander, patrol, follow, platform) keeps moving it while an event locks the player; off = it waits. */
  public duringEvents: boolean;

  constructor(init?: GridMovementInit) {
    this.speed = init?.speed ?? settingsStore.movement.playerSpeed;
    this.direction = init?.direction ?? Direction.DOWN;
    this.duringEvents = init?.duringEvents ?? false;
  }
}

export const GridMovement = (props?: GridMovementInit) => new GridMovementComponent(props);
